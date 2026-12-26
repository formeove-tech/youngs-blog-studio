import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import net from 'node:net';

test('공유 서버는 사용자 키를 무시하고 서버 키를 사용하며 키를 응답에 노출하지 않는다',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'youngs-api-test-'));
 const socket=net.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
 const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 const fixture=path.join(dir,'mock.mjs');
 await writeFile(fixture,`globalThis.fetch=async(url,options)=>{
  if(url!=='https://api.openai.com/v1/chat/completions') throw new Error('Unexpected network call');
  if(options.headers.Authorization!=='Bearer test-server-only-key') throw new Error('Server key not used');
  const body=JSON.parse(options.body);
  if(body.messages[0].content.startsWith('네이버 플레이스')) {
   if(!body.messages[1].content[0].image_url.url.startsWith('data:image/png;base64,')) throw new Error('Image missing');
   return Response.json({choices:[{message:{content:JSON.stringify({name:'캡처 가게',address:'확인된 주소',hours:'',parking:'',extra:'버릴 필드'})}}]});
  }
  const system=body.messages[0].content;
  const message=body.messages[1].content;
  const input=JSON.parse(typeof message==='string'?message:message[0].text);
  if(input.name==='표지 테스트'){
   const format=body.response_format.json_schema;
   const spec=format?.schema.properties.carousel;
   if(!format?.strict || !format.schema.required.includes('carousel') || !spec.required.includes('cover') ||
     spec.properties.scenes.minItems!==2 || spec.properties.scenes.maxItems!==2 ||
     spec.properties.hooks.minItems!==5 || spec.properties.hooks.maxItems!==5 ||
     spec.properties.cover.enum.join(',')!=='0,1' || !system.includes('먹음직스러운')) throw Error('Missing carousel requirements');
   const hooks=['커피 한 잔 고르기 어렵죠?','이 커피의 향은 어땠을까요?','식으니 더 부드러웠어요','고소한 향이 남았어요','점심 먹고 커피 한 잔'].map((copy,i)=>({copy,scores:[20+i,15,15,15,10]}));
   return Response.json({choices:[{message:{content:JSON.stringify({titles:['커피'],sections:[],carousel:{scenes:[{subject:'로켓',kind:'other'},{subject:'커피',kind:'drink'}],cover:1,reason:'커피가 또렷해요',hooks,cards:[{photoIndex:0,copy:'들어가는 길'},{photoIndex:1,copy:'따뜻한 커피'}]}})}}]});
  }
  if(input.name==='키워드 테스트'){
   if(!system.includes('bodyKeywords')||system.includes('들깨가루')||input.bodyKeywords.join('|')!=='들깨가루|돼지국밥') throw new Error('Keyword context missing or misplaced');
   const reply=record=>Response.json({choices:[{message:{content:JSON.stringify(record)}}]});
   if(system.includes('아직 나오지 않은 표현')) return reply({addition1:{after:0,text:'들깨가루를 넣었어요.'}});
   if(system.includes('줄인 뒤에도')) return reply({paragraphs:['들깨가루를 넣은 돼지국밥을 먹었어요.'+'가'.repeat(2070)]});
   if(input.tone==='concise'){
    if(system.includes('2000~2500자')) throw new Error('Forced length');
    return reply({titles:['제목'],sections:[{text:'돼지국밥에 들깨가루를 넣었어요.'}],hashtags:''});
   }
   if(!system.includes('본문용 표현 목록')) throw new Error('Instruction missing');
   return reply({titles:['제목'],sections:[{text:'돼지국밥을 먹었어요.'+'나'.repeat(input.tone==='calm'?2600:0)}],hashtags:''});
  }
  if(!body.messages[0].content.includes('일상 방문기형')) throw new Error('Style missing');
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({titles:['테스트 방문기'],intro:'메모로 쓴 방문기예요.',sections:[],closing:'잘 다녀왔어요.',hashtags:'#테스트'})}}]}),{headers:{'Content-Type':'application/json'}});
 };`);
 const child=spawn(process.execPath,['--import',pathToFileURL(fixture).href,'server.mjs'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,PORT:String(port),HOST:'127.0.0.1',PUBLIC_ORIGIN:'https://studio.example.com',BLOG_WRITER_API_KEY:'test-server-only-key'},stdio:'ignore'});
 const base=`http://127.0.0.1:${port}`;
 try {
  let ready=false;
  for(let i=0;i<60;i++) {try {const r=await fetch(base+'/api/health');if(r.ok){ready=true;break;}}catch{} await new Promise(resolve=>setTimeout(resolve,50));}
  assert.ok(ready,'server started');
  const weekly=await (await fetch(base+'/api/weekly')).json();
  assert.ok(weekly.sources.length>=2);
  for(const file of ['series.js','reels.js','mp4.js']){
    const module=await fetch(base+'/'+file);
    assert.equal(module.status,200);
    assert.match(module.headers.get('content-type'),/javascript/);
  }
  const health=await (await fetch(base+'/api/health')).json();assert.equal(health.aiConfigured,true);assert.equal(Object.keys(health).length,2);
  const r=await fetch(base+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://studio.example.com'},body:JSON.stringify({name:'테스트',visit:'방문했어요.',mode:'ai',apiKey:'test-client-key-ignored'})});
  assert.equal(r.status,200);const text=await r.text();assert.doesNotMatch(text,/test-server-only-key|test-client-key-ignored/);assert.equal(JSON.parse(text).mode,'ai');
  const cardResponse=await fetch(base+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    name:'표지 테스트',mode:'ai',visit:'점심 후 커피를 마셨어요.',bodyKeywords:'커피',photos:[{image:'data:image/png;base64,AA=='},{image:'data:image/jpeg;base64,AA=='}]
  })});
  assert.equal(cardResponse.status,200);
  const {carousel,sections}=await cardResponse.json();
  assert.equal(carousel.cover,1);
  assert.deepEqual(carousel.selected,[1]);
  assert.equal(carousel.hooks.length,5);
  assert.equal(carousel.hook,carousel.hooks[0].copy);
  assert.deepEqual(sections.map(s=>s.photoIndex),[0,1]);
  for(const tone of ['friendly','calm','concise']){
   const resp=await fetch(base+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    name:'키워드 테스트',visit:'국밥에 들깨를 넣었어요.'.repeat(tone==='concise'?1:45),mode:'ai',tone,bodyKeywords:'들깨가루, 돼지국밥, 들깨가루, 무료주차'
   })});
   assert.equal(resp.status,200);
   const article=await resp.json();
   assert.deepEqual(article.bodyKeywords,['들깨가루','돼지국밥','무료주차']);
   assert.match(article.sections[0].text,/들깨가루/);
   assert.match(article.sections[0].text,/돼지국밥/);
  }
  const place=await fetch(base+'/api/place',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://naver.me/FEgq4aSn'})});
  assert.equal(place.status,200);
  const venue=await place.json();
  assert.equal(venue.name,'감탄커피앤베이커리 잠실점');
  assert.match(venue.address,/올림픽로35가길 11/);
  const unknown=await fetch(base+'/api/place',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://naver.me/another'})});
  assert.notEqual(unknown.status,200);
  const screenshot=await fetch(base+'/api/place-image',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://studio.example.com'},body:JSON.stringify({image:'data:image/png;base64,AA=='})});
  assert.equal(screenshot.status,200);
  assert.deepEqual(await screenshot.json(),{name:'캡처 가게',address:'확인된 주소',hours:'',parking:''});
  const invalid=await fetch(base+'/api/place-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:'https://example.com/a.png'})});
  assert.equal(invalid.status,400);
  const forbidden=await fetch(base+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://other.example.com'},body:'{}'});assert.equal(forbidden.status,403);
 } finally {child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));await rm(dir,{recursive:true,force:true});}
});

