import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSuggestions} from '../keyword-suggestions.mjs';

const input = {name:'동네국밥 목포점', region:'전라남도 목포시', menu:'돼지국밥 9000원',visit:'보내지 않을 내용'};
const env = {NAVER_AD_API_KEY:'test-key', NAVER_AD_SECRET_KEY:'test-secret', NAVER_AD_CUSTOMER_ID:'1'};
const auto = words => Response.json({items:[words.map(word=>[word])]});

test('실제 자동완성에 있는 지역·상호 후보만 표시하고 다른 지점과 중복을 뺀다',async()=>{
  const queries = [];
  const suggest = createSuggestions({env:{},request:async(url,opts)=>{
    assert.equal(url.host,'ac.search.naver.com');
    assert.equal(opts.headers,undefined);
    queries.push(url.searchParams.get('q'));
    return auto(['목포 국밥 맛집','목포국밥맛집','동네국밥','동네국밥 광주점','목포 국밥 내돈내산','목포 국밥백서','제주 맛집']);
  }});
  const [a,b]=await Promise.all([suggest(input),suggest(input)]);
  assert.deepEqual(queries,['동네국밥 목포점','목포 국밥','목포 맛집','동네국밥']);
  assert.deepEqual(a,[{word:'목포 국밥 맛집'},{word:'동네국밥'}]);
  assert.deepEqual(a,b);
  await assert.rejects(suggest({...input,region:''}),/지역/);
});
test('PC와 모바일 값이 모두 확인된 검색어만 합산하여 내림차순으로 추천한다',async()=>{
  const suggest = createSuggestions({env,request:async(url,opts)=>{
    if (url.host==='ac.search.naver.com') return auto(['목포 국밥 맛집','목포 국밥','목포 맛집']);
    assert.equal(url.host,'api.searchad.naver.com');
    assert.equal(url.pathname,'/keywordstool');
    assert.equal(opts.headers['X-API-KEY'],'test-key');
    assert.ok(opts.headers['X-Signature']);
    assert.equal(url.searchParams.get('hintKeywords'),'동네국밥목포점,목포국밥,목포맛집,동네국밥');
    return Response.json({keywordList:[
      {relKeyword:'목포국밥',monthlyPcQcCnt:'< 10',monthlyMobileQcCnt:800},
      {relKeyword:'목포국밥맛집',monthlyPcQcCnt:110,monthlyMobileQcCnt:'440'},
      {relKeyword:'목포맛집',monthlyPcQcCnt:330,monthlyMobileQcCnt:800},
      {relKeyword:'목포국밥집',monthlyPcQcCnt:40,monthlyMobileQcCnt:70},
      {relKeyword:'서울맛집',monthlyPcQcCnt:999,monthlyMobileQcCnt:999}
    ]});
  }});
  assert.deepEqual(await suggest(input),[{word:'목포 맛집',volume:1130},{word:'목포 국밥 맛집',volume:550},{word:'목포 국밥집',volume:110},{word:'목포 국밥'}]);
});
test('인증 실패 시 자동완성만 보여 주고 전체 장애 시 가짜 추천어를 만들지 않는다',async()=>{
  let down = true;
  const suggest = createSuggestions({env,request:async url=>{
    if (down || url.host==='api.searchad.naver.com') throw Error('private service details');
    return auto(['목포 국밥']);
  }});
  await assert.rejects(suggest(input),/다시 시도/);
  down=false;
  assert.deepEqual(await suggest(input),[{word:'목포 국밥'}]);
});
