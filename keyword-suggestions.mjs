import { createHmac } from 'node:crypto';

const compact = text => text.replace(/\s/g, '').toLowerCase();
const dishes = /국밥|닭도리탕|닭볶음탕|닭발|보쌈|족발|삼겹살|갈비|한우|고기집|카페|커피|베이커리|빵집|피자|파스타|타코|초밥|돈까스|돈카츠|냉면|칼국수|국수|횟집|해장국|순두부|치킨|햄버거|브런치|곱창|마라탕|떡볶이|김밥|샤브샤브|쌀국수/;
const suffixes = new Set(['','집','맛집','맛집추천','추천','후기','메뉴','가격','메뉴판','메뉴추천','점심','저녁','혼밥','맛집점심','맛집저녁','카페']);
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';

function searchTerms({name, region, menu}) {
  const place = clean(name);
  let area = clean(region);
  if (!place || !area || [place, area].some(s => s.length > 100 || /https?:|@|\d{7}/i.test(s))) {
    throw new Error('가게 이름과 지역을 확인해 주세요.');
  }
  area = area.replace(/^(?:전라남도|전라북도|전북특별자치도|경상[남북]도|충청[남북]도|경기도|강원특별자치도|전남|전북|경남|경북|충남|충북|경기|강원) /, '')
    .replace(/특별자치시|특별시|광역시/g,'').replace(/^([가-힣]{2,})시(?= |$)/,'$1');
  const food = (clean(menu).slice(0,80) + ' ' + place).match(dishes)?.[0];
  const brand = place.replace(/\s+\S+점$/, '').trim() || place;
  const local = compact(place).includes(compact(area)) ? place : area + ' ' + brand;
  const seeds = [...new Set([local, food && area + ' ' + food, area + ' 맛집', brand].filter(Boolean))];
  return {seeds, brand, area};
}

async function autocomplete(term, request) {
  const url = new URL('https://ac.search.naver.com/nx/ac');
  url.search = new URLSearchParams({st:'100', r_format:'json', r_enc:'UTF-8', q_enc:'UTF-8', q:term});
  const response = await request(url, {signal:AbortSignal.timeout(5500), redirect:'error'});
  if (!response.ok) throw new Error('자동완성 응답 오류');
  const list = (await response.json()).items?.[0];
  if (!Array.isArray(list)) throw new Error('자동완성 형식 오류');
  return list.slice(0,10).map(row => clean(row?.[0])).filter(Boolean);
}

async function monthly(terms, request, env) {
  const {NAVER_AD_API_KEY:key, NAVER_AD_SECRET_KEY:secret, NAVER_AD_CUSTOMER_ID:id} = env;
  if (!key || !secret || !id) return [];
  const timestamp = String(Date.now());
  const path = '/keywordstool';
  const signature = createHmac('sha256',secret).update(timestamp+'.GET.'+path).digest('base64');
  const url = new URL(path, 'https://api.searchad.naver.com');
  url.search = new URLSearchParams({hintKeywords:terms.map(compact).join(','),showDetail:'1',includeHintKeywords:'1'});
  const res = await request(url, {headers:{'X-Timestamp':timestamp,'X-API-KEY':key,'X-Customer':id,'X-Signature':signature},
    redirect:'error',signal:AbortSignal.timeout(5500)});
  if (!res.ok) return [];
  const list = (await res.json()).keywordList;
  if (!Array.isArray(list)) return [];
  return list.flatMap(({relKeyword,monthlyPcQcCnt:pc,monthlyMobileQcCnt:mobile}) => {
    if (![pc,mobile].every(n => /^\d+$/.test(String(n)))) return [];
    const volume = Number(pc) + Number(mobile);
    return volume > 0 ? [{word:clean(relKeyword),volume}] : [];
  });
}

export function createSuggestions({request=fetch,env=process.env,now=Date.now}={}) {
  const cache = new Map();
  let recent = [];
  async function lookup({seeds,brand,area}) {
    const [lists,volumes] = await Promise.all([
      Promise.allSettled(seeds.map(term => autocomplete(term,request))),
      monthly(seeds,request,env).catch(()=>[])
    ]);
    const candidates = new Map();
    function add(word, volume) {
      const key = compact(word);
      if (!key || word.length > 50 || !/^[\p{L}\p{N} &·.'-]+$/u.test(word)) return;
      const seed = seeds.find(s => key.startsWith(compact(s)) && suffixes.has(key.slice(compact(s).length)));
      if (!seed) return;
      // A brand alone can match other branches. Only keep its exact name.
      if (seed === brand && key !== compact(brand) && !key.includes(compact(area))) return;
      const previous = candidates.get(key);
      if (!previous || volume) {
        const suffix = word.slice(compact(seed).length);
        const spaced = (seed + (suffix === '집' ? '' : ' ') + suffix).trim();
        const display = previous?.word || (volume && !word.includes(' ') ? spaced : word);
        candidates.set(key,{word:display,...(volume ? {volume} : {})});
      }
    }
    for (let i=0;i<10;i++) for (const list of lists) {
      if (list.value?.[i]) add(list.value[i]);
    }
    for (const {word,volume} of volumes) add(word,volume);
    if (!candidates.size && lists.every(l=>l.status==='rejected')) throw new Error('네이버 검색어를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
    return [...candidates.values()].sort((a,b)=>(b.volume||0)-(a.volume||0)).slice(0,8);
  }
  return async input => {
    const terms = searchTerms(input || {});
    const key = JSON.stringify(terms);
    const time = now();
    if (cache.get(key)?.until > time) return cache.get(key).result;
    recent = recent.filter(t=>time-t<60000);
    if (recent.length >= 30) throw new Error('검색어 조회가 많아요. 잠시 후 다시 시도해 주세요.');
    recent.push(time);
    const result = lookup(terms);
    cache.set(key,{result,until:time+15*60*1000});
    if (cache.size>200) cache.delete(cache.keys().next().value);
    try {
      const words = await result;
      if (!words.length) cache.delete(key);
      return words;
    }
    catch(err) {cache.delete(key);throw err;}
  };
}
