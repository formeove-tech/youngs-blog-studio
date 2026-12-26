import test from 'node:test';
import assert from 'node:assert/strict';
import {makeVisit,mergeVisits,filterVisits,validPoint} from '../public/food-map.js';
import {mergeClips,narrationText} from '../public/clips.js';
import {mp4,parseAAC} from '../public/mp4.js';
import {speechRequest} from '../narration.mjs';
import {timeline} from '../public/reels.js';

test('clips follow file times or manual placement without reordering the article',()=>{
  const p=[{time:4},{time:7}];
  const c=[{time:1,after:'auto'},{time:5,after:'auto'},{time:9,after:'0'}];
  assert.deepEqual(mergeClips(p,c).map(x=>x.time),[1,9,4,5,7]);
  assert.deepEqual(mergeClips(p,c.slice(0,2),true).map(x=>x.time),[4,1,5,7]);
  assert.equal(p.length,2);
  const photos=Array.from({length:50},(_,i)=>({video:i===2}));
  const shots=timeline({photos},15);
  assert.ok(shots.some(s=>s.photo.video));
  assert.equal(shots.length,7);
  assert.equal(shots.at(-1).end,450);
});
test('narration is editable, bounded and uses supplied facts',()=>{
  const data={name:'골목커피',facts:{region:'남악',menu:'아메리카노'},hook:'골목커피',photos:[{copy:'첫 번째 잔'}]};
  const text=narrationText(data,15);
  assert.match(text,/남악 골목커피/);
  assert.ok(text.length<=52);
  assert.equal(text.match(/골목커피/g).length,1);
  const input={style:'dry',script:text,seconds:15};
  assert.equal(speechRequest(input).messages.at(-1).content,text);
  for(const bad of [{style:'__proto__'},{script:'가'.repeat(91)},{seconds:31},{script:''}])
    assert.throws(()=>speechRequest({...input,...bad}));
  assert.notEqual(speechRequest(input).audio.voice,speechRequest({...input,style:'calm'}).audio.voice);
});
test('AAC frames are validated and only voiced MP4s carry a sound track',async()=>{
  const audio=Uint8Array.of(255,241,88,64,1,31,252,10);
  assert.equal(parseAAC(audio)[0][0],10);
  assert.throws(()=>parseAAC(audio.slice(0,-1)));
  assert.throws(()=>parseAAC([]));
  const args={width:1080,height:1920,fps:30,config:Uint8Array.of(1),samples:[{time:0,key:true,data:Uint8Array.of(10)}]};
  assert.match(await mp4({...args,audio}).text(),/mp4a/);
  assert.doesNotMatch(await mp4(args).text(),/mp4a/);
});
test('revisits keep pins and separate branches, regional lists and unlocated entries',()=>{
  const v=makeVisit({name:'가게',region:'광주',address:'광주광역시 서구',menu:'국밥'},{lat:35,lng:127});
  const next=mergeVisits([v],[makeVisit({...v,menu:''}),makeVisit({...v,address:'경기도 광주시'}),makeVisit({name:'토스트',region:'남악'})]);
  assert.equal(next.length,3);
  assert.equal(filterVisits(next,'국밥','광주').length,1);
  assert.equal(filterVisits(next,'','광주').length,1);
  assert.equal(filterVisits(next,'','미지정').length,2);
  assert.equal(filterVisits(next,'','남악').length,1);
  assert.equal(validPoint({lat:0,lng:0}),false);
  assert.throws(()=>makeVisit({name:' '}));
});

test('광주 필터는 통합 주소의 광주 5개 구만 포함하며 목포, 남악, 경기 광주를 구분한다',()=>{
  const entries=['전남광주통합특별시 광산구','전남광주통합특별시 목포시','전남광주통합특별시 무안군 삼향읍 남악리','경기도 광주시','광주광역시 북구'].map(address=>makeVisit({name:'테스트',address}));
  assert.deepEqual(filterVisits(entries,'','광주'),[entries[0],entries[4]]);
  assert.deepEqual(filterVisits(entries,'광주','전국'),[entries[0],entries[4]]);
  assert.deepEqual(filterVisits(entries,'','목포'),[entries[1]]);
  assert.deepEqual(filterVisits(entries,'','남악'),[entries[2]]);
});
