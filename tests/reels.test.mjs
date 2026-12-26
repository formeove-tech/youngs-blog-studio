import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {timeline} from '../public/reels.js';
import {weeklyConfig, applyWeekly, seriesLabel} from '../public/series.js';
import {mp4} from '../public/mp4.js';
const config=JSON.parse(await readFile(new URL('../weekly.json',import.meta.url),'utf8'));
test('주간 자료의 날짜, 허용한 스타일·관점, 서로 다른 출처를 검증한다',()=>{
  assert.deepEqual(weeklyConfig(config),config);
  assert.equal(new Date(config.date).toISOString().slice(0,10),config.date);
  assert.equal(weeklyConfig({...config,angle:'무조건 추천'}),null);
  assert.equal(weeklyConfig({...config,style:'constructor'}),null);
  assert.equal(weeklyConfig({...config,sources:[config.sources[0],config.sources[0]]}),null);
  assert.equal(weeklyConfig({...config,sources:[config.sources[0],{account:'a',post:'<script>'}]}),null);
});
test('지역을 단정하지 않으며 주간 기준은 점수가 비슷한 후보에만 적용한다',()=>{
  for(const region of ['광주','목포','남악','부산 서면','제주','경기 광주'])
    assert.ok(seriesLabel(region).endsWith(region));
  assert.equal(seriesLabel(''),'전국 한 끼');
  const plan=score=>({facts:{},hook:'첫 번째',hooks:[{angle:'경험',copy:'첫 번째',score:90},{angle:config.angle,copy:'두 번째',score}]});
  assert.equal(applyWeekly(plan(85),config).hook,'첫 번째');
  assert.equal(applyWeekly(plan(86),config).hook,'두 번째');
  assert.equal(applyWeekly(plan(88),{...config,style:'price'}).style,'local');
  assert.equal(applyWeekly(null,config),null);
});
test('릴스는 선택한 순서와 양끝 사진을 지키고 15초 또는 30초를 빈 프레임 없이 채운다',()=>{
  for(const seconds of [15,30])for(const n of [1,2,4,7,8,15,50])for(const info of [true,false]){
    const photos=Array.from({length:n},(_,i)=>({src:String(i),copy:String(i)}));
    const shots=timeline({photos,hook:'직접 편집',facts:{menu:'커피'},info},seconds);
    assert.equal(shots[0].start,0);
    assert.equal(shots[0].copy,'직접 편집');
    assert.equal(shots.at(-1).end,seconds*30);
    assert.equal(!!shots.at(-1).info,info);
    const seen=[...new Set(shots.filter(s=>!s.info).map(s=>Number(s.photo.src)))];
    assert.equal(seen.length,Math.min(n,seconds===15?7:13));
    assert.equal(seen[0],0);
    assert.equal(seen.at(-1),n-1);
    assert.deepEqual(seen,[...seen].sort((a,b)=>a-b));
    shots.forEach((s,i)=>{assert.ok(s.start<s.end);if(i)assert.equal(shots[i-1].end,s.start);});
    if(n===1)assert.ok(shots.some(s=>s.close)&&shots.some(s=>!s.close&&!s.info));
  }
  assert.throws(()=>timeline({photos:[]},30));
});
test('MP4의 메타데이터와 표본 위치를 기록하고 순서가 잘못된 프레임은 거부한다',async()=>{
  const args={width:1080,height:1920,fps:30,config:new Uint8Array([1,2]),samples:[{time:0,key:true,data:new Uint8Array([4,5,6])}]};
  const file=mp4(args),buf=Buffer.from(await file.arrayBuffer());
  assert.equal(file.type,'video/mp4');
  assert.ok(buf.indexOf('moov')<buf.indexOf('mdat'));
  assert.equal(buf.readUInt32BE(buf.indexOf('stco')+12),buf.indexOf('mdat')+4);
  assert.throws(()=>mp4({...args,samples:args.samples.concat(args.samples)}));
});
