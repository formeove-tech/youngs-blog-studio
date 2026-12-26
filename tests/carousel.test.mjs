import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance, countCopy, rankHooks, carouselPlan } from '../public/carousel.js';
import { selectedPhotos } from '../public/social-photos.js';

const d={name:'동네 커피',menu:'커피 4,000원',visit:'점심에 들렀어요.',good:'향이 고소했어요.',
  photos:Array.from({length:12},(_,i)=>({caption:'사진 '+i,image:'image'}))};
test('훅은 줄바꿈을 제외한 30자 안에서 중복과 부적합한 표현을 제외하고 점수순으로 고른다',()=>{
  const hooks=rankHooks([
    {copy:'점심 먹고 마신 커피 한 잔',scores:[20,12,18,19,14]},
    {copy:'점심 먹고 마신\n커피 한 잔',scores:[25,20,20,20,15]},
    {copy:'커피가 식으니\n뭐가 달라졌을까요?',scores:[25,20,20,20,15]},
    {copy:'#태그는 제외해요'}, {copy:'가'.repeat(31)}]);
  assert.deepEqual(hooks.map(h=>h.score),[100,83]);
  assert.equal(hooks[0].angle,'의외의 발견');
  assert.equal(countCopy('가 나\n다!'),5);
  for(const hook of hooks)assert.ok([2,3].includes(hook.copy.split('\n').length));
  assert.equal(balance('가'.repeat(30),true).length,3);
});
test('대표 사진을 먼저 보여주고 나머지 사진 문구와 시간순을 유지한다',()=>{
  const ai={cover:7,reason:'선명한 커피 사진',cards:[{photoIndex:7,copy:'음료'},{photoIndex:9,copy:'마지막'},{photoIndex:0,copy:'입구'},{photoIndex:0,copy:'중복'},{photoIndex:28,copy:'잘못된 번호'}]};
  const plan=carouselPlan(d,ai);
  assert.equal(plan.cover,7);
  const shown=selectedPhotos(d.photos,{skip:new Set(d.photos.filter((n,i)=>!plan.selected.includes(i))),first:d.photos[plan.cover]});
  assert.deepEqual(shown.map(n=>plan.lines[d.photos.indexOf(n)]),['음료','입구','마지막']);
  assert.equal(d.photos[0].caption,'사진 0');
});
test('추천 누락과 메모 모드에는 8장 이하의 기본 표지를 쓰고 사진 없는 글도 처리한다',()=>{
  const plan=carouselPlan(d,{cover:-1,reason:'잘못된 추천',hooks:[null]});
  assert.equal(plan.cover,null);
  assert.equal(plan.reason,'');
  assert.equal(plan.selected.length,8);
  assert.equal(plan.hook,'커피\n어떤 맛이었을까요?');
  assert.equal(carouselPlan({...d,photos:[]}),null);
  assert.equal(carouselPlan({...d,photos:[{image:''}]},{cover:0}).cover,null);
});
test('일반적인 감상보다 구체적인 훅을 우선하고 AI가 제외한 사진을 다시 넣지 않는다',()=>{
  const plan=carouselPlan({...d,photos:d.photos.slice(0,3)},{
    cover:1,hooks:[
      {copy:'커피 한 잔의 여유를 즐겨봤어요',scores:[24,19,19,18,15]},
      {copy:'커피가 식으니 무슨 맛이 났을까요?',scores:[21,19,17,16,14]}
    ],cards:[{photoIndex:1,copy:'따뜻한 커피 한 잔'},{photoIndex:0,copy:'커피가 식을수록 부드러워졌어요.'}]
  });
  assert.match(plan.hook,/식으니/);
  assert.deepEqual(plan.selected,[1,0]);
});
test('메모에서 언급한 소재는 남기고 관련 없는 사진은 표지와 카드에서 제외한다',()=>{
  const visit={...d,visit:'벽돌 무늬가 눈에 띄었어요.',photos:Array.from({length:3},()=>({image:'photo',caption:''}))};
  const ai={cover:2,reason:'무관한 추천',scenes:[{subject:'벽돌',kind:'other'},{subject:'커피',kind:'drink'},{subject:'로켓',kind:'other'}],
    cards:[{photoIndex:0,copy:'벽돌 무늬'},{photoIndex:1,copy:'커피'},{photoIndex:2,copy:'가게 앞 풍경'}]};
  const plan=carouselPlan(visit,ai,[{photoIndex:2,caption:'잘못된 설명'}]);
  assert.equal(plan.cover,1);
  assert.deepEqual(plan.selected,[1,0]);
  assert.equal(plan.lines[2],'');
  assert.doesNotMatch(plan.reason,/무관한/);
  visit.photos[2].caption='옆 건물의 전시물이었어요';
  assert.deepEqual(carouselPlan(visit,ai).selected,[1,0,2]);
  const noMatch=carouselPlan({...visit,photos:[visit.photos[1]]},{cover:0,scenes:[ai.scenes[2]]});
  assert.deepEqual(noMatch.selected,[]);
  assert.equal(noMatch.cover,null);
});
