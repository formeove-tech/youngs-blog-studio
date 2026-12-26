import {test} from 'node:test';
import assert from 'node:assert/strict';
import {soundWindows,layClip,mixTracks,clipTime,sampleRate} from '../public/reel-audio.js';
import {timeline} from '../public/reels.js';

const clip={video:true,duration:3.06,start:1,copy:'한 그릇'};
test('video trim, loop and the mixed audio use the same timeline across repeated shots',()=>{
  for(const seconds of [15,30]){
    const shots=timeline({photos:[clip],info:true,facts:{region:'목포'}},seconds);
    const [w]=soundWindows(shots);
    assert.equal(w.start,0);
    assert.equal(w.end,shots.at(-1).start);
    const room=new Float32Array(seconds*sampleRate);
    const source=Float32Array.from({length:sampleRate*2},(_,i)=>i/sampleRate);
    assert.equal(layClip(room,w,source),true);
    for(const s of shots){
      for(let i=s.start;i<s.end;i++){
        const time=clipTime(s,i)-1;
        if(time>.02&&time<1.98)assert.ok(Math.abs(time-room[i*800])<.00001);
        if(s.info)assert.equal(room[i*800],0);
      }
    }
  }
});
test('skip muted clips and stills, leave silent audio silent, prevent spill at both cut edges',()=>{
  const shots=timeline({photos:[{},{...clip,silent:true},clip,{}]},15);
  const windows=soundWindows(shots);
  assert.equal(windows.length,1);
  const [w]=windows,room=new Float32Array(15*sampleRate);
  const source=new Float32Array(2400);
  assert.equal(layClip(room,w,source),false);
  layClip(room,w,source.fill(1));
  assert.equal(room[w.start*800-1],0);
  assert.equal(room[w.start*800+400],1);
  assert.equal(room[w.end*800],0);
  assert.equal(room[w.end*800-1],0);
});
test('reduce background under speech, recover after a pause and cap peaks',()=>{
  const room=new Float32Array(3*sampleRate).fill(.5);
  const voice=new Float32Array(room.length);
  voice.fill(.25,sampleRate,2*sampleRate);
  const output=mixTracks(room,voice,80);
  assert.ok(Math.abs(output[0]-.4)<.001);
  assert.ok(Math.abs(output[36000]-(.25+.4*.23))<.001);
  assert.ok(output[71000]>.39);
  assert.equal(mixTracks(room,voice,0)[36000],.25);
  assert.equal(mixTracks(room,null,100)[36000],.5);
  assert.ok(mixTracks(room,voice.fill(1),100).every(v=>Math.abs(v)<=1));
});
