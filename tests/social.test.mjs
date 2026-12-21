import { test } from 'node:test';
import assert from 'node:assert/strict';
import { socialDrafts,validateDraft } from '../lib.mjs';

test('channel drafts use supplied impressions and preserve disclosure',()=>{
 const d=validateDraft({name:'테스트 식당',region:'성수',visit:'점심에 갔어요.',good:'바삭했어요.',disclosure:'식사를 제공받았습니다.'});
 const posts=socialDrafts(d,{instagram:'사진 속 식탁',threads:d.disclosure+'\n\n점심 이야기'});
 for(const key of ['instagram','carrot','threads']){
  assert.ok(posts[key].startsWith(d.disclosure));
  assert.equal(posts[key].split(d.disclosure).length,2);
 }
 assert.match(posts.carrotTitle,/성수/);
 assert.match(posts.carrot,/바삭했어요/);
 assert.match(posts.instagram,/사진 속 식탁/);
});
test('memo drafts work without user credentials',()=>{
 const posts=socialDrafts(validateDraft({name:'카페',visit:'우연히 들렀어요.'}));
 assert.match(posts.instagram,/#카페/);
 assert.equal(Object.values(posts).length,4);
 assert.ok(Object.values(posts).every(t=>t&&!t.includes('undefined')));
});
