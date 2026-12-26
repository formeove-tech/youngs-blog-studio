import {short,menuLabel} from './carousel.js';
const clips=[];
export function loadMedia(video,event,action){
  return new Promise((resolve,reject)=>{
    const finish=e=>{
      clearTimeout(timer);
      video.removeEventListener(event,finish);
      video.removeEventListener('error',finish);
      if(e?.type===event)resolve();
      else reject(new Error('영상을 읽을 수 없어요. H.264 형식의 MP4 파일을 사용해 주세요.'));
    };
    const timer=setTimeout(finish,12000);
    video.addEventListener(event,finish);
    video.addEventListener('error',finish);
    action();
  });
}
export async function openClip(src){
  const v=document.createElement('video');
  v.muted=true;v.playsInline=true;v.preload='auto';
  await loadMedia(v,'loadeddata',()=>{v.src=src;});
  if(!Number.isFinite(v.duration)||v.duration<.15||!v.videoWidth)throw new Error('영상 길이나 화면을 확인할 수 없어요.');
  return v;
}
export function mergeClips(photos,items=clips,cover=false){
  const result=[...photos];
  const additions=items.map((c,i)=>{
    const pos=c.after==='auto'?photos.filter(p=>p.time!=null && p.time<=c.time).length:Number(c.after);
    return {pos:Math.min(photos.length,Math.max(cover&&photos.length&&c.after==='auto'?1:0,pos)),i,c};
  }).sort((a,b)=>a.pos-b.pos||a.c.time-b.c.time||a.i-b.i);
  additions.forEach(({pos,c},i)=>result.splice(pos+i,0,{...c,video:true}));
  return result;
}
export function narrationText(data,seconds){
  const limit=seconds===15?52:111;
  const facts=data.facts;
  const place=[facts.region,data.name].filter(Boolean).join(' ');
  const menu=menuLabel(facts.menu);
  const intro=place?'오늘은 '+place+'에 다녀왔어요.':'';
  const hook=[data.name,menu,place].includes(data.hook)?'':data.hook;
  const parts=[hook,intro,menu?'주문한 메뉴는 '+menu+'.':'',data.note,...data.photos.map(p=>p.copy),data.ending];
  const result=[];
  for(const item of parts){
    if(!item)continue;
    const line=item.replace(/\s+/g,' ').trim().split(/(?<=[.!?。])\s/)[0];
    if(!line||result.some(r=>r.includes(line)))continue;
    const sentence=line+(/[.!?。]$/.test(line)?'':'.');
    if([...result,sentence].join(' ').length<=limit)result.push(sentence);
  }
  return result.join(' ')||'영스트릿, 전국 한 끼. 오늘은 이 장면부터 보여드릴게요.';
}
export function clipEditor(countPhotos,changed){
  const el=id=>document.getElementById('clip-'+id);
  function render(){
    el('list').replaceChildren();
    const count=countPhotos();
    for(const c of clips){
      const row=document.createElement('div'),v=document.createElement('video'),controls=document.createElement('div');
      v.src=c.src;v.preload='metadata';v.muted=true;v.playsInline=true;v.controls=true;
      const label=document.createElement('strong');label.textContent=c.name+' · '+c.duration.toFixed(1)+'초';
      const position=document.createElement('select');
      position.setAttribute('aria-label','영상 위치');
      position.add(new Option('자동 · 파일 시간순','auto'));
      for(let i=0;i<=count;i++)position.add(new Option(i?'사진 '+i+'장 뒤':'맨 앞',String(i)));
      if(c.after!=='auto')c.after=String(Math.min(count,Number(c.after)));
      position.value=c.after;
      position.onchange=()=>{c.after=position.value;changed();};
      const start=document.createElement('button');
      start.type='button';start.textContent='시작 '+c.start.toFixed(1)+'초 · 현재 화면으로 변경';
      start.onclick=()=>{
        v.pause();c.start=Math.max(0,Math.min(v.currentTime,c.duration-.15));
        start.textContent='시작 '+c.start.toFixed(1)+'초 · 현재 화면으로 변경';changed();
      };
      const input=document.createElement('input');
      input.placeholder='영상에 넣을 한 줄';input.maxLength=48;input.value=c.copy;
      input.oninput=()=>{c.copy=short(input.value);changed();};
      const remove=document.createElement('button');
      remove.type='button';remove.textContent='영상 삭제';
      remove.onclick=()=>{URL.revokeObjectURL(c.src);clips.splice(clips.indexOf(c),1);changed();render();};
      const mute=document.createElement('button');
      mute.type='button';mute.className='clip-sound';
      const update=()=>{
        mute.textContent=c.silent?'현장음 꺼짐':'현장음 켜짐';
        mute.setAttribute('aria-pressed',String(!c.silent));
        mute.setAttribute('aria-label',c.name+' 현장음');
      };
      mute.onclick=()=>{c.silent=!c.silent;v.muted=c.silent;update();changed();};
      update();
      controls.append(label,position,start,input,mute,remove);row.append(v,controls);el('list').append(row);
    }
    for(const id of ['quick','social-reel'])document.getElementById(id+'-room').hidden=!clips.length;
    el('count').textContent=clips.length?'동영상 '+clips.length+'개':'동영상 추가';
  }
  let generation=0;
  async function add(files){
    const token=generation;
    const errors=[];
    el('status').textContent='동영상을 확인하고 있어요.';
    for(const file of files){
      if(clips.length>=13){errors.push('동영상은 최대 13개까지 추가할 수 있어요.');break;}
      const src=URL.createObjectURL(file);
      try{
        const v=await openClip(src);
        const duration=v.duration;
        v.removeAttribute('src');v.load();
        if(token!==generation){URL.revokeObjectURL(src);return;}
        clips.push({file,silent:false,name:file.name,src,duration,start:0,time:file.lastModified,after:'auto',copy:''});
      }catch(e){URL.revokeObjectURL(src);errors.push(file.name+' · '+e.message);}
    }
    el('status').textContent=errors.join(' ');changed();render();
  }
  el('files').onchange=e=>{add([...e.target.files]);e.target.value='';};
  function reset(){
    generation++;for(const c of clips)URL.revokeObjectURL(c.src);
    clips.length=0;el('status').textContent='';render();
    for(const id of ['quick','social-reel']){
      document.getElementById(id+'-script').value='';
      const level=document.getElementById(id+'-volume');
      level.value='55';level.dispatchEvent(new Event('input'));
    }
  }
  return {add,reset,render,get count(){return clips.length;}};
}
