
import { parseBodyKeywords } from './public/naver-checklist.js';

const TONE_RULES = Object.freeze({
  friendly: '친근한 존댓말: ~했어요, ~더라고요처럼 편하게 이야기한다. 웃음 표현과 이모지는 과하게 쓰지 않는다.',
  calm: '담백한 기록체: ~했습니다, ~이었습니다처럼 차분한 존댓말로 쓴다. 이모지와 웃음 표현을 넣지 않는다.',
  concise: '짧고 핵심적인 존댓말: 한 문장에 한 가지 내용만 간결하게 쓴다. 이모지와 웃음 표현을 넣지 않으며 분량을 억지로 늘리지 않는다.'
});
export function normalizeTone(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TONE_RULES, value) ? value : 'friendly';
}
export function toneInstruction(value) {
  return '선택한 말투 규칙(앞의 예시 문체와 다르면 이 규칙을 우선): ' + TONE_RULES[normalizeTone(value)] + ' 말투만 바꾸고 사용자 입력의 사실·맛 평가·동행인·재방문 의향은 바꾸거나 추가하지 않는다.';
}

export function validatePlaceUrl(raw) {
  const url = new URL(raw);
  const hosts = ['naver.me', 'map.naver.com', 'place.naver.com', 'm.place.naver.com', 'pcmap.place.naver.com'];
  if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('네이버 지도·플레이스의 HTTPS 주소를 넣어주세요.');
  }
  return url;
}

export function createAiLimiter({dailyLimit=100,minuteLimit=10,concurrency=2,now=Date.now}={}) {
  let day='', count=0, active=0, recent=[];
  return {
    acquire() {
      const time=now();const today=new Date(time).toISOString().slice(0,10);
      if(today!==day) { day=today;count=0; }
      recent=recent.filter(t=>time-t<60000);
      if(count>=dailyLimit) throw new Error('오늘의 AI 작성 횟수를 모두 사용했어요. 방문 메모 모드는 계속 이용할 수 있어요.');
      if(active>=concurrency || recent.length>=minuteLimit) throw new Error('현재 AI 작성 요청이 많아요. 잠시 뒤 다시 시도해주세요.');
      active++;count++;recent.push(time);let released=false;
      return ()=>{if(!released){active--;released=true;}};
    }
  };
}

export function validateDraft(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('입력 형식이 올바르지 않습니다.');
  const limits = { name: 100, region: 100, url: 2048, address: 500, hours: 500, parking: 500, menu: 2000, visit: 3000, good: 4000, bad: 2000, companion: 100, disclosure: 200, keywords: 500, bodyKeywords: 500, mainKey: 60, subKey: 60, relatedKey: 60, highlight: 300, relatedUrl: 2048 };
  const out = {};
  for (const [key, limit] of Object.entries(limits)) {
    out[key] = typeof data[key] === 'string' ? data[key].trim() : '';
    if (out[key].length > limit) throw new Error('입력 내용이 너무 깁니다: ' + key);
  }
  out.bodyKeywords = parseBodyKeywords(out.bodyKeywords);
  if (!out.name) throw new Error('가게 이름을 입력해주세요.');
  if (!out.good && !out.visit) throw new Error('방문 계기나 좋았던 점을 한 가지 이상 적어주세요.');
  out.template = data.template === 'calm' ? 'calm' : 'warm';
  out.tone = normalizeTone(data.tone);
  if (out.relatedUrl) {
    let url; try { url=new URL(out.relatedUrl); } catch { throw new Error('관련 글은 네이버 블로그의 HTTPS 주소로 입력해주세요.'); }
    if(url.protocol!=='https:' || !['blog.naver.com','m.blog.naver.com'].includes(url.hostname) || url.username || url.password || (url.port && url.port!=='443')) throw new Error('관련 글은 네이버 블로그의 HTTPS 주소로 입력해주세요.');
    out.relatedUrl=url.href;
  }
  const photos = Array.isArray(data.photos) ? data.photos : [];
  if (photos.length > 50) throw new Error('사진은 최대 50장까지 넣을 수 있어요.');
  out.photos = photos.map(p => {
    const caption = typeof p.caption === 'string' ? p.caption.trim().slice(0, 500) : '';
    const image = typeof p.image === 'string' ? p.image : '';
    if (image && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 2500000)) throw new Error('지원하지 않는 사진 형식 또는 크기입니다.');
    return { caption, image };
  });
  return out;
}

// Search phrases do not establish venue policies or amenities.
export function keywordContext(d) {
  const notes = [d.visit, d.good, d.bad, d.highlight, ...d.photos.map(p => p.caption)].join('\n');
  const evidence = [notes, d.parking, d.hours, d.menu, d.companion].join('\n');
  const compact = evidence.replace(/\s/g, '');
  const amenities = /24시간|연중무휴|예약|배달|포장|단체석|반려동물|유아의자|아기의자|룸식당|놀이방|무한리필/g;
  const bodyKeywords = d.bodyKeywords.filter(word => {
    const term = word.replace(/\s/g, '');
    if (term.includes('주차')) {
      if (!/주차|발렛|발레파킹/.test(compact)) return false;
      if (/무료|공짜/.test(term) && ![d.parking, ...notes.split(/[.?!\n]/).filter(line => line.includes('주차'))]
        .some(line => /무료|공짜|무상/.test(line) && !/유료|불가|아니|아님|아닌|없|안\s*돼|안\s*됨|안\s*되|모르|미확인|확인\s*필요|[?？]/.test(line))) return false;
    }
    return (term.match(amenities) || []).every(item => compact.includes(item));
  });
  const sparse = notes.replace(/\s/g, '').length < 400 && d.photos.filter(p => p.image).length < 5;
  return { bodyKeywords, sparse };
}

export function placeInfoRows(d) {
  let url='';
  if(d.url) try { url=validatePlaceUrl(d.url).href; } catch {}
  return [['가게 이름',d.name],['주소',d.address],['영업시간',d.hours],['주차',d.parking],['주문 메뉴·가격',d.menu],['네이버 플레이스',url]].filter(([,value])=>value);
}

export function memoDraft(d) {
  const name = d.name;
  const region = d.region ? d.region + ' ' : '';
  const info = [['주소', d.address], ['영업시간', d.hours], ['주차', d.parking], ['주문 메뉴·가격', d.menu]].filter(([,v]) => v).map(([k,v]) => k + ' : ' + v).join('\n');
  const photos = d.photos.map((p, i) => ({ photoIndex: i, heading: '', text: p.caption || '' }));
  const tags = [...new Set([d.region && d.region.replace(/\s/g, '') + '맛집', name.replace(/[^\p{L}\p{N}]/gu, ''), ...d.keywords.split(/[,#\n]+/).map(x => x.replace(/\s/g, ''))].filter(Boolean))].slice(0, 20);
  return {
    titles: [`${region}${name} 방문 후기`, `${region}${name}｜직접 다녀온 솔직 후기`, `${name}, ${d.menu ? d.menu.split(/[\n,]/)[0].slice(0,25) + ' 먹고 온 이야기' : '다녀온 이야기'}`],
    intro: d.visit || `${d.companion ? d.companion + ' 함께 ' : ''}${name}에 ${d.tone === 'calm' ? '다녀왔습니다.' : '다녀왔어요.'}`,
    info,
    infoRows: placeInfoRows(d),
    relatedUrl: d.relatedUrl || '',
    template: d.template || 'warm',
    pullQuote: d.highlight || '',
    sections: [...photos, ...(d.good ? [{ photoIndex: null, heading: '기억에 남았던 점', text: d.good }] : []), ...(d.bad ? [{ photoIndex: null, heading: '조금 아쉬웠던 점', text: d.bad }] : [])],
    closing: d.tone === 'calm' ? `${name} 방문 기록을 마칩니다.` : d.tone === 'concise' ? `${name} 방문 후기예요.` : `${name}에서의 이야기는 여기까지 남겨둘게요 :)`,
    tone: normalizeTone(d.tone),
    hashtags: tags.map(t => '#' + t).join(' '),
    disclosure: d.disclosure,
    mode: 'memo'
  };
}

export function validateResult(r, photoCount) {
  if (!r || !Array.isArray(r.titles) || r.titles.length < 1 || !Array.isArray(r.sections)) throw new Error('AI 응답 형식을 읽지 못했어요. 다시 시도해주세요.');
  const string = (x, max = 20000) => typeof x === 'string' ? x.slice(0,max) : '';
  const sections = r.sections.slice(0,80).map(s => ({ heading: string(s.heading,200), text: string(s.text), caption: string(s.caption,160), photoIndex: Number.isInteger(s.photoIndex) && s.photoIndex >= 0 && s.photoIndex < photoCount ? s.photoIndex : null }));
  const linkedPhotos = new Map();
  for (const section of sections) {
    if (section.photoIndex === null) continue;
    if (linkedPhotos.has(section.photoIndex)) section.photoIndex = null;
    else linkedPhotos.set(section.photoIndex, section);
  }
  const orderedPhotos = Array.from({ length: photoCount }, (_, photoIndex) =>
    linkedPhotos.get(photoIndex) ?? { photoIndex, heading: '', text: '' });
  const linkedIndexes = [...linkedPhotos.keys()].sort((a, b) => a - b);
  let nextPhoto = 0;
  let nextLinked = 0;
  const orderedSections = sections.flatMap(section => {
    if (section.photoIndex === null) return [section];
    // Keep unlinked text in place and add omitted photos before the next linked photo.
    const start = nextPhoto;
    nextPhoto = linkedIndexes[nextLinked++] + 1;
    return orderedPhotos.slice(start, nextPhoto);
  });
  orderedSections.push(...orderedPhotos.slice(nextPhoto));
  return { titles:r.titles.slice(0,3).map(t=>string(t,200)), intro:string(r.intro), info:string(r.info), pullQuote:string(r.pullQuote,300), sections:orderedSections, closing:string(r.closing), hashtags:string(r.hashtags,2000), mode:'ai' };
}

// Public venue details verified against the Naver Place screen on 2026-11-11.
export function verifiedPlace(raw) {
  const url = validatePlaceUrl(raw);
  const path = url.pathname.replace(/\/$/, '');
  const shortLink = url.hostname === 'naver.me' && path === '/FEgq4aSn';
  const mapLink = url.hostname === 'map.naver.com' && /^\/(?:p\/)?entry\/place\/1780441433$/.test(path);
  const detailLink = ['m.place.naver.com','pcmap.place.naver.com','place.naver.com'].includes(url.hostname) &&
    /^\/restaurant\/1780441433(?:\/home)?$/.test(path);
  if (!shortLink && !mapLink && !detailLink) return null;
  return {
    name: '감탄커피앤베이커리 잠실점',
    address: '서울 송파구 올림픽로35가길 11 111호 감탄커피',
    url: 'https://naver.me/FEgq4aSn',
    source: '네이버 플레이스 확인 정보 (2026-11-11)'
  };
}

export function socialDrafts(d, ai = {}) {
  const field = (key, max) => typeof ai?.[key] === 'string' ? ai[key].trim().slice(0, max) : '';
  const join = (...parts) => parts.filter(Boolean).join('\n\n');
  const where = [d.region, d.name].filter(Boolean).join(' · ');
  const tags = [...new Set([d.region, d.name, ...d.keywords.split(/[,#\n]/)].map(t=>t.replace(/[^가-힣a-zA-Z0-9]/g,'')).filter(Boolean))].slice(0,5).map(t=>'#'+t).join(' ');
  const highlight = d.highlight || d.good || d.visit;
  const lead = d.disclosure;
  function body(text) {
    return lead && !text.startsWith(lead) ? join(lead,text) : text;
  }
  const brief = highlight.length <= 235 ? highlight : highlight.slice(0,232)+'…';
  return {
    instagram: body(field('instagram', 2100) || join(where,d.visit,d.menu,d.good,d.bad,tags)),
    carrotTitle: field('carrotTitle', 65) || (where+' 방문 후기').slice(0,65),
    carrot: body(field('carrot', 1800) || join(where+' 다녀온 이야기 남겨요.',d.visit,d.menu,d.good,d.bad,d.parking && '주차 · '+d.parking,'이 근처에서 기억에 남는 곳이 있다면 알려 주세요.')),
    threads: body(field('threads', 450) || join(where, brief, '여러분은 어떤 순간에 그 가게가 다시 생각나세요?'))
  };
}
export function seoFor(d){
  const menu=d.menu.split(/[,·\n\/]/)[0].replace(/\s*\d[\d,]*\s*원.*$/,'').trim().slice(0,22);
  const main=d.mainKey||d.name;
  const sub=d.subKey||[d.region,menu||'방문 후기'].filter(Boolean).join(' ');
  const related=d.relatedKey||d.keywords.split(/[,#\n]/).map(s=>s.trim()).find(Boolean)||[d.region,d.name].filter(Boolean).join(' ');
  return [main,sub,related];
}
export function finishSeo(result,d){
  const seo=seoFor(d);
  const unique=[...new Set([...seo,d.name])].filter(w=>!seo.some(t=>w!==t&&t.includes(w)));
  const phrase=unique.join(' · ');
  const labels=['직접 다녀온 이야기','내가 기억하고 싶은 순간','방문 전에 궁금했던 것들','사진으로 남긴 하루','다녀와서 남기는 솔직한 기록','첫인상부터 돌아보는 방문기','그날 가장 기억에 남은 점','가기 전에 읽어볼 후기','한눈에 보는 방문 포인트','직접 보고 느낀 점','나의 하루 기록','방문 전 참고할 이야기','그날의 분위기를 돌아보며','짧은 메모에서 시작한 후기','어떤 곳이었을까'];
  if(d.menu)labels.unshift('주문한 메뉴와 방문 소감');
  if(d.bad)labels.unshift('좋았던 점과 아쉬웠던 점');
  if(d.parking)labels.unshift('방문 전에 확인한 주차 정보');
  const titles=[...result.titles.filter(t=>t.trim()).map(t=>[...unique.filter(w=>!t.includes(w)),t].join(' · ')),...labels.flatMap(t=>[phrase+' | '+t,t+' · '+phrase])];
  const tags=[...new Set([...result.hashtags.split(/\s+/).filter(w=>w.startsWith('#')),...seo.map(w=>'#'+w.replace(/[^\p{L}\p{N}]/gu,''))])].filter(w=>w.length>1).slice(0,12);
  return {...result,seo,bodyKeywords:d.bodyKeywords,titles:[...new Set(titles)].slice(0,30),hashtags:tags.join(' ')};
}
export function draftLength(r){
  const text=[r.intro,r.pullQuote,r.infoRows?.length?'방문 전에 알아두면 좋은 것들':'',...(r.infoRows||[]).flat(),...r.sections.flatMap(s=>[s.heading,s.caption,s.text]),r.template==='calm'?'짧은 총평':'이날의 기록을 마치며',r.closing,r.relatedUrl?'함께 읽으면 좋은 방문기':''];
  return text.join('').replace(/\s/g,'').length;
}
export function reviseText(r,paragraphs){
  if(!Array.isArray(paragraphs))return r;
  const blocks=paragraphs.filter(p=>typeof p==='string'&&p.trim()).map(p=>p.trim());
  const next={...r,sections:r.sections.map(s=>({...s,text:''}))};
  const fixed=draftLength(next);
  const distance=n=>Math.max(0,2000-n,n-2500);
  if(!blocks.length||fixed>=2500)return r;
  const selected=[];
  let n=fixed;
  for(const p of blocks){
    const len=p.replace(/\s/g,'').length;
    if(n+len>2500)continue;
    selected.push(p);n+=len;
    if(n>=2240)break;
  }
  if(distance(n)>=distance(draftLength(r)))return r;
  while(next.sections.length<selected.length)next.sections.push({photoIndex:null,heading:'',caption:'',text:''});
  selected.forEach((text,i)=>{next.sections[Math.floor(i*next.sections.length/selected.length)].text=text;});
  return next;
}

export function addDetails(draft,additions,keywords=[]){
  const r={...draft,sections:draft.sections.map(s=>({...s}))};
  if(!r.sections.length)r.sections.push({heading:'',text:'',caption:'',photoIndex:null});
  const seen=new Set([r.intro,r.closing,...r.sections.map(s=>s.text)].map(s=>s?.trim()));
  const used = new Set(keywords.filter(word => [...seen].some(text => text?.includes(word))));
  let count=draftLength(r);
  for(const part of additions){
    if(count>=2220)break;
    const text=typeof part?.text==='string'?part.text.trim():'';
    if(!text||seen.has(text)||!Number.isInteger(part.after)||!r.sections[part.after]) continue;
    const length=text.replace(/\s/g,'').length;
    if(count+length>2500)continue;
    const matches = keywords.filter(word => text.includes(word));
    if (matches.some(word => used.has(word) || text.split(word).length > 2)) continue;
    matches.forEach(word => used.add(word));
    const s=r.sections[part.after];
    s.text=[s.text,text].filter(Boolean).join('\n\n');
    count+=length;seen.add(text);
  }
  return r;
}
