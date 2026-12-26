import {mergeClips,openClip,loadMedia,narrationText} from './clips.js';
import { short, balance, factRows, menuLabel, themes } from './carousel.js';
import { seriesLabel } from './series.js';
import { mp4 } from './mp4.js';
import {fps,clipTime,soundWindows,ambience,combine} from './reel-audio.js';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function timeline(data,seconds){
  if(![15,30].includes(seconds)||!data.photos.length) throw new Error('릴스에 넣을 사진을 선택해 주세요.');
  const end=Boolean(data.info) && factRows(data.facts).length>0;
  const n=data.photos.length, cap=seconds===15?7:13;
  const media=data.photos;
  const size=Math.min(n,cap);
  const picked=new Set(Array.from({length:size},(_,i)=>Math.round(i*(n-1)/Math.max(1,size-1))));
  if(media.some(p=>p.video)&&![...picked].some(i=>media[i].video)){
    picked.delete([...picked][1]);picked.add(media.findIndex(p=>p.video));
  }
  const indices=[...picked].sort((a,b)=>a-b);
  const target=Math.max(size,(seconds===15?3:6)-Number(end));
  const shots=[];
  for(let i=0;i<size;i++){
    const photo=data.photos[indices[i]];
    const cuts=Math.round((i+1)*target/size)-Math.round(i*target/size);
    for(let j=0;j<cuts;j++){
      const cover=shots.length===0;
      const showCaption=j===0 || (i===0&&j===1&&photo.copy!==data.hook);
      const copy=cover ? (data.hook||photo.copy||data.fallback||'') : (showCaption ? photo.copy : '');
      const close=cuts>1 && j%2===0 && !(cuts%2 && j===cuts-1);
      shots.push({photo,copy,cover,close,cut:j});
    }
  }
  if(end) shots.push({photo:data.photos[0],info:true});
  const total=seconds*fps;
  const hold=end ? Math.min(6*fps,Math.max(4*fps,Math.round(total/shots.length))) : 0;
  const count=shots.length-Number(end);
  const cut=i=>i>count?total:Math.round((total-hold)*i/count);
  let origin=0;
  return shots.map((shot,i)=>{
    if(!shot.cut)origin=cut(i);
    return {...shot,origin,start:cut(i),end:cut(i+1)};
  });
}

function drawFitted(ctx,img,w,h,fill,zoom,shift){
  const iw=img.videoWidth||img.width,ih=img.videoHeight||img.height;
  const scale=(fill?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih))*zoom;
  const dw=iw*scale,dh=ih*scale;
  ctx.drawImage(img,(w-dw)/2+Math.max(0,dw-w)*shift,(h-dh)/2,dw,dh);
}
function canvas(w,h){
  const el=document.createElement('canvas');
  el.width=w; el.height=h;
  return el;
}
const font=(size,weight=800)=>weight+' '+size+'px Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
function caption(data,shot,w,h){
  const layer=canvas(w,h),ctx=layer.getContext('2d');
  ctx.scale(w/540,h/960);
  const {accent,ink,paper}=themes[data.style]||themes.local;
  const fill=(color,x,y,width,height,r=0)=>{
    ctx.fillStyle=color;
    ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fill();
  };
  const fit=(str,size,max)=>{
    ctx.font=font(size);
    return Math.min(size,Math.floor(size*max/Math.max(1,ctx.measureText(str).width)));
  };
  const label=(str,x,y,size,color,max=436)=>{
    if(!str)return;
    ctx.font=font(fit(str,size,max));ctx.fillStyle=color;ctx.fillText(str,x,y);
  };
  const shade=ctx.createLinearGradient(0,0,0,960);
  for(const [offset,opacity] of [[0,.73],[.19,.42],[.38,0],[.49,0],[.73,.78],[1,.94]])
    shade.addColorStop(offset,'rgba(8,10,9,'+opacity+')');
  fill(shade,0,0,540,960);
  if(data.brand) {
    fill(accent,36,116,6,24,3);
    label('영스트릿',52,137,23,'white',100);
    label(data.series?seriesLabel(data.facts.region):data.facts.region,158,136,17,'white',290);
  } else if(data.facts.region) label(data.facts.region,36,136,21,'white');
  if(data.narrated) label('AI 내레이션',36,98,14,'white',180);
  if(data.disclosure) {
    const rows=balance(data.disclosure,false);
    for(const [i,line] of rows.entries()) label(line,36,172+i*21,16,'white',431);
  }
  if(shot.info){
    const rows=factRows(data.facts);
    const y=673-rows.length*65;
    fill(paper,27,y-73,438,rows.length*65+144,14);
    label(data.name||'방문 정보',46,y-23,32,ink,397);
    for(const [i,row] of rows.entries()){
      const top=y+i*65;
      fill(ink+'30',46,top,398,1);
      label(row.label,46,top+29,17,ink,83);
      const lines=balance(row.value,false,2);
      lines.forEach((line,j)=>label(line,143,top+28+j*23,21,ink,304));
    }
    if(data.ending){
      fill(ink,44,675,405,51,8);
      label(data.ending,58,708,20,paper,373);
    }
  }else{
    const lines=balance(shot.copy||'',shot.cover);
    const size=Math.min(shot.cover?51:36,...lines.map(s=>fit(s,shot.cover?51:36,423)));
    const bottom=713,top=bottom-Math.max(0,lines.length-1)*size*1.22-size;
    const note=shot.copy===data.name?'':data.name||menuLabel(data.facts.menu);
    if(note){
      ctx.font=font(fit(note,19,390));
      fill(accent,36,top-48,Math.min(416,ctx.measureText(note).width+26),34,17);
      label(note,49,top-24,19,ink,390);
    }
    ctx.shadowColor='rgba(0,0,0,.64)';ctx.shadowBlur=w/90;
    lines.forEach((s,i)=>label(s,36,bottom-(lines.length-i-1)*size*1.22,size,
      shot.cover&&i===lines.length-1?accent:'white',423));
  }
  return layer;
}

async function prepare(data,shot,w,h) {
  const img=shot.photo.video?await openClip(shot.photo.src):new Image();
  if(!shot.photo.video){img.src=shot.photo.src;await img.decode();}
  const backdrop=canvas(90,160),ctx=backdrop.getContext('2d');
  ctx.translate(-16,-16);ctx.filter='blur(7px)';
  drawFitted(ctx,img,122,192,true,1,0);
  return {img,backdrop,layer:caption(data,shot,w,h)};
}
async function positionFrame(scene,shot,f){
  if(!shot.photo.video)return;
  const v=scene.img,time=clipTime(shot,f);
  if(Math.abs(v.currentTime-time)>.004)await loadMedia(v,'seeked',()=>{v.currentTime=time;});
}
function releaseScene(scene){
  scene.layer.width=0;
  if(scene.img.videoWidth){scene.img.removeAttribute('src');scene.img.load();}
}
function render(ctx,data,scene,shot,i,frame,total){
  const {width:w,height:h}=ctx.canvas;
  const p=(frame-shot.start)/(shot.end-shot.start);
  const smooth=.5-.5*Math.cos(Math.PI*p);
  const t=i%2===0?smooth:1-smooth;
  ctx.fillStyle='#141915';ctx.fillRect(0,0,w,h);
  ctx.globalAlpha=.68;ctx.drawImage(scene.backdrop,0,0,w,h);ctx.globalAlpha=1;
  const fill=data.mode==='crop' || shot.info || shot.close;
  drawFitted(ctx,scene.img,w,h,fill,fill?1+.10*t:.94+.06*t,fill?(t-.5)*.14:0);
  ctx.drawImage(scene.layer,0,0);
  ctx.fillStyle=(themes[data.style]||themes.local).accent;
  ctx.fillRect(w*.068,h*.801,w*.78*(frame+1)/total,Math.max(3,w*.004));
  const edge=Math.min(frame-shot.start,shot.end-frame-1);
  if(edge<5 && (i!==0||p>.5) && frame<total-5){
    ctx.fillStyle='rgba(10,12,10,'+(.48*(1-edge/5))+')';
    ctx.fillRect(0,0,w,h);
  }
}
async function videoConfig(){
  if(!window.VideoEncoder || !window.VideoFrame)return null;
  for(const [width,height] of [[1080,1920],[720,1280]]){
    const conf={width,height,codec:'avc1.420028',latencyMode:'realtime',framerate:fps,
      bitrate:width===1080?6500000:4000000,avc:{format:'avc'}};
    try{if((await VideoEncoder.isConfigSupported(conf)).supported)return conf;}catch{}
  }
  return null;
}
async function encode(data,seconds,signal,progress,conf){
  const {width,height}=conf;
  const target=canvas(width,height),ctx=target.getContext('2d',{alpha:false});
  const shots=timeline(data,seconds),samples=[];
  let config,error;
  const encoder=new VideoEncoder({
    output(chunk,meta){
      if(meta?.decoderConfig?.description)config=meta.decoderConfig.description;
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      samples.push({key:chunk.type==='key',time:chunk.timestamp,data:bytes});
    },error(e){error=e;}
  });
  const total=seconds*fps;
  try{
    encoder.configure(conf);
    for(const [i,shot] of shots.entries()){
      const scene=await prepare(data,shot,width,height);
      try{
        for(let f=shot.start;f<shot.end;f++){
          signal.throwIfAborted();
          if(error)throw error;
          if(f%6===0){progress(f/total);await wait(1);}
          while(encoder.encodeQueueSize>4 && !error){signal.throwIfAborted();await wait(8);}
          await positionFrame(scene,shot,f);
          render(ctx,data,scene,shot,i,f,total);
          const frame=new VideoFrame(target,{timestamp:Math.round(1e6*f/fps),duration:Math.round(1e6/fps)});
          try{encoder.encode(frame,{keyFrame:f===shot.start||f%(fps*2)===0});}finally{frame.close();}
        }
      }finally{releaseScene(scene);}
    }
    await encoder.flush();
    if(samples.length!==total)throw new Error('프레임 누락');
    return mp4({width,height,fps,config,samples,audio:data.audio});
  }finally{
    if(encoder.state!=='closed')encoder.close();
    target.width=0;
  }
}

// Older mobile browsers with native MP4 recording can still export in real time.
async function record(data,seconds,signal,progress){
  if(data.audio) throw new Error('이 기기에서는 음성 포함 MP4를 만들 수 없어요. 최신 Chrome에서 다시 시도해 주세요.');
  const mime=['video/mp4;codecs=avc1.42E028','video/mp4'].find(type=>window.MediaRecorder?.isTypeSupported(type));
  if(!mime || !HTMLCanvasElement.prototype.captureStream)
    throw new Error('이 브라우저에서 MP4를 만들 수 없어요. 최신 Chrome 또는 Safari로 열어 주세요.');
  const w=720,h=1280,target=canvas(w,h),ctx=target.getContext('2d',{alpha:false});
  const shots=timeline(data,seconds),total=seconds*fps;
  const stream=target.captureStream(fps);
  let recorder;
  try{
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4500000});
    let error;
    const parts=[];
    const done=new Promise(resolve=>{
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
      recorder.onerror=e=>{error=e.error||new Error('녹화 실패');resolve();};
      recorder.onstop=resolve;
    });
    let scene=await prepare(data,shots[0],w,h);
    render(ctx,data,scene,shots[0],0,0,total);
    recorder.start();
    const start=performance.now();
    for(const [i,shot] of shots.entries()){
      if(i) scene=await prepare(data,shot,w,h);
      if(shot.photo.video){
        await positionFrame(scene,shot,shot.start);
        if(!shot.info){scene.img.loop=true;await scene.img.play();}
      }
      let prev=-1;
      while(true){
        signal.throwIfAborted();
        if(error)throw error;
        if(document.hidden)throw new Error('녹화 중에는 이 화면을 열어 두세요. 다시 시도해 주세요.');
        const f=Math.floor((performance.now()-start)*fps/1000);
        if(f>=shot.end)break;
        if(f!==prev){render(ctx,data,scene,shot,i,f,total);progress(f/total);prev=f;}
        await wait(10);
      }
      releaseScene(scene);
    }
    recorder.stop();await done;
    if(error||!parts.length)throw new Error('영상을 저장하지 못했어요.');
    return new Blob(parts,{type:'video/mp4'});
  }finally{
    if(recorder?.state==='recording')recorder.stop();
    stream.getTracks().forEach(t=>t.stop());
    target.width=0;
  }
}

export function reelEditor(id,getData){
  const el=key=>document.getElementById(id+'-'+key);
  let job,url,lastSpeech;
  const level=el('volume');
  function describe(){
    const on=el('voice').value!=='off';
    el('speech').hidden=!on;
    el('level').textContent=level.value+'%';
    el('mix-note').textContent=Number(level.value)
      ?(on?'말할 때는 현장음이 작아지고, 말이 끝나면 다시 커져요.':'동영상의 현장음만 들어가요. 0%로 내리면 무음입니다.')
      :(on?'내레이션만 들어가요.':'소리 없이 저장합니다.');
  }
  function invalidate(){
    reset();describe();
  }
  function reset(){
    job?.abort();
    if(url){
      el('video').pause();el('video').removeAttribute('src');el('video').load();
      URL.revokeObjectURL(url);url=null;
      el('save').removeAttribute('href');
    }
    el('result').hidden=true;
    el('status').textContent='';
  }
  async function create(seconds){
    if(job)return;
    reset();
    const data=getData();
    if(data?.photos) data.photos=mergeClips(data.photos,undefined,id==='social-reel');
    if(data?.error){el('status').textContent=data.error;return;}
    if(!data?.photos?.length){
      el('status').textContent='사진이나 동영상을 먼저 넣어 주세요.';return;
    }
    const control=job=new AbortController(),signal=control.signal;
    const style=el('voice').value,volume=Number(level.value);
    const windows=volume?soundWindows(timeline(data,seconds)):[];
    const script=el('script').value.trim()||narrationText(data,seconds);
    const key=JSON.stringify([style,seconds,script]);
    let reused=false,used=0;
    const limit=seconds===15?7:13;
    const subset=data.photos.length>limit?' · '+data.photos.length+'개 중 '+limit+'개 사용':'';
    const progress=p=>{
      el('progress').value=p;
      el('status').textContent=seconds+'초 영상 만드는 중 · '+Math.floor(p*100)+'%';
    };
    el('busy').hidden=false;
    el('15').disabled=el('30').disabled=true;
    progress(0);
    try{
      const conf=await videoConfig();
      signal.throwIfAborted();
      if((windows.length||style!=='off')&&!conf)
        throw new Error('소리를 넣으려면 최신 Chrome에서 열어 주세요. 내레이션을 끄고 현장음을 0%로 설정하면 무음으로 만들 수 있어요.');
      if(style!=='off'&&script.length>seconds*6)throw new Error('대본을 '+(seconds*6)+'자 이내로 줄여 주세요.');
      let room,voice;
      if(windows.length){
        el('status').textContent='선택한 장면의 현장음을 확인하고 있어요…';
        ({room,used}=await ambience(windows,seconds,signal));
      }
      signal.throwIfAborted();
      if(style!=='off'){
        reused=lastSpeech?.key===key;
        if(!reused){
          el('status').textContent='AI 내레이션을 만들고 있어요…';
          const response=await fetch('/api/narration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({style,script,seconds}),signal});
          if(!response.ok)throw new Error((await response.json()).error||'음성을 만들지 못했어요.');
          const bytes=new Uint8Array(await response.arrayBuffer());
          signal.throwIfAborted();
          lastSpeech={key,bytes};
        }
        voice=lastSpeech.bytes;
        data.narrated=true;
      }
      if(used)el('status').textContent='화면에 맞춰 소리를 조절하고 있어요…';
      if(used){
        try{data.audio=await combine(room,voice,volume,signal);}
        catch{throw new Error('이 기기에서 소리를 합치지 못했어요. 현장음을 0%로 내린 뒤 다시 만들어 주세요.');}
      }else data.audio=voice;
      signal.throwIfAborted();
      let blob;
      if(conf){
        try{blob=await encode(data,seconds,signal,progress,conf);}catch(e){
          signal.throwIfAborted();
          if(data.audio||!window.MediaRecorder)throw e;
        }
      }
      if(!blob)blob=await record(data,seconds,signal,progress);
      signal.throwIfAborted();
      url=URL.createObjectURL(blob);
      el('video').muted=!data.audio;
      el('video').src=url;
      el('save').href=url;
      el('save').download='youngstreet-'+seconds+'s.mp4';
      el('result').hidden=false;
      const tracks=[voice&&(reused?'내레이션 재사용':'AI 내레이션'),used&&'현장음 '+volume+'%'].filter(Boolean);
      const warning=windows.length>used?' · 소리 없는 영상 '+(windows.length-used)+'개':'';
      el('status').textContent=seconds+'초 MP4 완성 · '+(blob.size/1e6).toFixed(1)+' MB · '+(tracks.join(' + ')||'무음')+subset+warning;
    }catch(e){
      el('status').textContent=signal.aborted?'제작을 취소했어요.':(e.message||'영상 제작에 실패했어요.');
    }finally{
      el('busy').hidden=true;
      el('15').disabled=el('30').disabled=false;
      job=null;
    }
  }
  el('voice').onchange=invalidate;
  level.oninput=invalidate;
  el('script').oninput=reset;
  describe();
  document.getElementById('reset').addEventListener('click',()=>{lastSpeech=null;});
  document.getElementById('restore-file').addEventListener('change',()=>{lastSpeech=null;});
  for(const length of [15,30]){
    el('text'+length).onclick=()=>{
      const data=getData();
      if(!data?.photos)return;
      data.photos=mergeClips(data.photos,undefined,id==='social-reel');
      reset();el('script').value=narrationText(data,length);
    };
  }
  el('stop').onclick=()=>job?.abort();
  for(const seconds of [15,30])el(seconds).onclick=()=>create(seconds);
  return reset;
}
