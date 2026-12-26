import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateDraft,validateResult,memoDraft,finishSeo,reviseText,draftLength} from '../lib.mjs';
import {evaluateChecklist,checklistItems,readiness,searchStats} from '../public/naver-checklist.js';

test('50 photos survive the AI response and length edit in order',()=>{
  const photos=Array.from({length:50},(_,i)=>({caption:'사진'+i}));
  const input=validateDraft({name:'예시 식당',visit:'점심에 갔어요.',photos});
  const original=validateResult({titles:['제목'],sections:photos.map((p,photoIndex)=>({...p,photoIndex,text:'장면'}))},50);
  assert.equal(original.sections[49].caption,'사진49');
  const revised=reviseText(original,Array.from({length:25},(_,i)=>i+'가'.repeat(100)));
  assert.deepEqual(revised.sections.map(s=>s.photoIndex),photos.map((_,i)=>i));
  assert.ok(draftLength(revised)>=2000&&draftLength(revised)<=2500);
  assert.equal(memoDraft(input).sections.length,50);
  assert.throws(()=>validateDraft({...input,photos:photos.concat({})}),/50장/);
});
test('draft scores count only relevant checks and enforce both length limits',()=>{
  for(const n of [1999,2000,2500,2501]){
    const checks=evaluateChecklist({body:'가 \n'.repeat(n)});
    assert.equal(checks.body.done,n>=2000&&n<=2500);
  }
  const checks=evaluateChecklist({title:'제목',body:'나'.repeat(2500)});
  const excluded=new Set(checklistItems.map(([k])=>k).filter(k=>!['title','body','photos','spelling'].includes(k)));
  assert.deepEqual(readiness(checks,new Set(['spelling']),excluded),{done:3,total:4,score:75});
});
test('all 30 titles use chosen keywords and counts exclude spaces',()=>{
  const input=validateDraft({name:'테스트',mainKey:'서울 맛집',subKey:'성수 카페',relatedKey:'성수 데이트',visit:'방문'});
  const d=finishSeo(memoDraft(input),input);
  assert.equal(new Set(d.titles).size,30);
  assert.ok(d.titles.every(t=>d.seo.every(w=>t.includes(w))));
  assert.deepEqual(searchStats('성수 카페 '+ '가 '.repeat(296)+'성수 카페','',d.seo).details[1].gaps,[300]);
});

test('supplement only relevant sections, preserve photos and reject duplicates',async()=>{
 const {addDetails}=await import('../lib.mjs');
 const r={intro:'도입',closing:'마무리',sections:[{photoIndex:0,text:'가'.repeat(1620)}]};
 const p=Array.from({length:12},(_,i)=>({after:0,text:String(i)+'나'.repeat(95)}));
 const result=addDetails(r,[p[0],{after:99,text:'잘못된 문단'},...p]);
 assert.ok(draftLength(result)>=2000&&draftLength(result)<=2500);
 assert.equal(result.sections.length,1);assert.equal(result.sections[0].photoIndex,0);
 assert.equal(result.sections[0].text.split(p[0].text).length,2);
 assert.equal(r.sections[0].text.length,1620);
});

test('본문 키워드는 표현 단위로 정리하고 메모, 검색어, 제목, 태그를 바꾸지 않는다',()=>{
  const input={name:'동네식당',visit:'점심에 다녀왔어요.',keywords:'기존태그'};
  const original=validateDraft(input);
  const next=validateDraft({...input,bodyKeywords:' #순천  점심,  돼지국밥\n순천 점심，#들깨가루,, '});
  assert.deepEqual(original.bodyKeywords,[]);
  assert.deepEqual(next.bodyKeywords,['순천 점심','돼지국밥','들깨가루']);
  const before=finishSeo(memoDraft(original),original);
  const after=finishSeo(memoDraft(next),next);
  assert.deepEqual(after.bodyKeywords,next.bodyKeywords);
  assert.deepEqual({...after,bodyKeywords:[]},before);
  assert.throws(()=>validateDraft({...input,bodyKeywords:'가'.repeat(501)}),/너무 깁니다/);
});

test('본문 표현은 문단 안에서만 세고 미사용과 반복을 구분한다',async()=>{
  const {bodyKeywordCounts}=await import('../public/naver-checklist.js');
  assert.deepEqual(bodyKeywordCounts(['순천  점심으로 국밥을 먹었어요. 순천','점심 국밥'],['순천 점심','국밥','들깨가루']),[
    {word:'순천 점심',count:1},{word:'국밥',count:2},{word:'들깨가루',count:0}
  ]);
});

test('키워드만으로 주차와 편의시설을 단정하지 않고 보충 문단의 반복을 줄인다',async()=>{
  const {keywordContext,addDetails}=await import('../lib.mjs');
  const d=validateDraft({name:'국밥집',visit:'혼자 점심을 먹었어요.',bodyKeywords:'점심 한 끼, 무료주차, 단체석, 24시간'});
  assert.deepEqual(keywordContext(d),{bodyKeywords:['점심 한 끼'],sparse:true});
  for (const parking of ['주차 무료 아님', '주차 무료인지 모르겠어요', '주차 무료?', '유료주차', '무료 주차 불가']) {
    assert.deepEqual(keywordContext({...d, parking}).bodyKeywords, ['점심 한 끼']);
  }
  assert.deepEqual(keywordContext({...d,parking:'두 시간 무료 주차',hours:'24시간'}).bodyKeywords,['점심 한 끼','무료주차','24시간']);
  const r={intro:'점심 한 끼',sections:[{text:'국밥이에요.'}],closing:''};
  const result=addDetails(r,['점심 한 끼였어요.','깍두기와 깍두기','깍두기도 먹었어요.','깍두기예요.'].map(text=>({text,after:0})),['점심 한 끼','깍두기']);
  assert.equal(result.sections[0].text,'국밥이에요.\n\n깍두기도 먹었어요.');
});
