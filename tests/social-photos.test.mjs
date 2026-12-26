import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formats, placement, selectedPhotos } from '../public/social-photos.js';
import { createZip, zipFiles } from '../public/export.js';

test('채널별 사진은 긴 변 4000px로 전체 보기와 가운데 채우기를 지원한다',()=>{
  for(const {width,height,ratio} of Object.values(formats)){
    const [w,h]=ratio.split(':').map(Number);
    assert.equal(width/height,w/h);
    assert.equal(Math.max(width,height),4000);
    for (const [x,y] of [[320,480],[1200,400],[600,600],[4000,3000]]) {
      const [left,top,dw,dh]=placement(x,y,width,height,false);
      assert.ok(left>=0 && top>=0 && dw<=width && dh<=height);
      assert.ok(dw===width||dh===height);
      const [a,b,c,d]=placement(x,y,width,height,true);
      assert.ok(a<=0&&b<=0&&c>=width&&d>=height);
      assert.ok(Math.abs(2*a+c-width)<=1 && Math.abs(2*b+d-height)<=1);
    }
  }
  assert.throws(()=>placement(0,1,10,10,true));
});

test('채널 첫 장과 제외 사진이 달라도 나머지는 블로그 순서를 따른다',()=>{
  const nodes = [1,2,3,4];
  assert.deepEqual(selectedPhotos(nodes,{skip:new Set([2]),first:4}),[4,1,3]);
  assert.deepEqual(selectedPhotos(nodes,{skip:new Set([2,4]),first:4}),[1,3]);
  assert.deepEqual(selectedPhotos(nodes,{skip:new Set(nodes),first:2}),[]);
  assert.deepEqual(nodes,[1,2,3,4]);
});

test('사진 Blob을 순차적으로 담은 채널별 폴더 ZIP이 일반 ZIP과 일치한다',async()=>{
  const files=['instagram/01.jpg','carrot/title.txt','threads/post.txt'].map((name,i)=>({name,bytes:new TextEncoder().encode('방문기 '+i)}));
  const archive=createZip();
  for (const file of files) archive.add(file.name,file.bytes,new Blob([file.bytes]));
  assert.deepEqual(await archive.finish().arrayBuffer(),await zipFiles(files).arrayBuffer());
});
