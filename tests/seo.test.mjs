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
