// A frame is exactly 800 samples. The video renderer uses these same boundaries.
export const sampleRate=24000;
export const fps=30;
export const clipSpan=c=>Math.max(.1,c.duration-(c.start||0)-.06);
export const clipTime=(shot,frame)=>(shot.photo.start||0)+(shot.info?0:
  ((frame-(shot.origin??shot.start))/fps)%clipSpan(shot.photo));

export function soundWindows(shots){
  const windows=[];
  for(const s of shots){
    if(s.info||!s.photo.video||s.photo.silent)continue;
    const last=windows.at(-1);
    if(last?.clip===s.photo&&last.end===s.start)last.end=s.end;
    else windows.push({clip:s.photo,start:s.start,end:s.end});
  }
  return windows;
}

// Short lookahead protects the first syllable. Hold the gain through speech pauses.
export function mixTracks(room,voice,level){
  const result=new Float32Array(room.length);
  const step=sampleRate/100, gain=Math.max(0,Math.min(100,level))/100;
  const active=new Uint8Array(Math.ceil(room.length/step));
  if(voice){
    for(let i=0;i<voice.length;i+=step){
      let energy=0;
      for(let j=i;j<Math.min(i+step,voice.length);j++)energy+=voice[j]*voice[j];
      if(energy/step>.00012)active.fill(1,Math.max(0,i/step-5),i/step+16);
    }
  }
  let ratio=1;
  for(let i=0;i<room.length;i++){
    const speaking=active[Math.floor(i/step)];
    ratio+=((speaking ? .23 : 1)-ratio)/(speaking?320:3300);
    const x=room[i]*gain*ratio+(voice?.[i]||0);
    result[i]=Math.sign(x)*Math.min(.99,Math.abs(x));
  }
  return result;
}

let library;
async function codec(){
  if(!library)library=Promise.all([import('/media-core.js'),import('/media-aac.js')])
    .then(([m,ext])=>{ext.registerAacEncoder();return m;})
    .catch(()=>{library=null;throw new Error('현장음 도구를 불러오지 못했어요. 연결을 확인하거나 현장음을 0%로 바꿔 주세요.');});
  return library;
}

// Only decode packets that appear on the timeline. Never upload the recording.
async function readRange(m,file,start,length,signal){
  const input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(file)});
  try{
    const track=await input.getPrimaryAudioTrack();
    if(!track)return null;
    const sink=new m.AudioBufferSink(track);
    const ctx=new OfflineAudioContext(1,Math.ceil(length*sampleRate),sampleRate);
    const from=Math.max(0,start-.1);
    let seen=false;
    for await(const {buffer,timestamp,duration} of sink.buffers(from,start+length)){
      signal.throwIfAborted();
      if(timestamp+duration<=start)continue;
      const source=ctx.createBufferSource();
      source.buffer=buffer;source.connect(ctx.destination);
      source.start(Math.max(0,timestamp-start),Math.max(0,start-timestamp));
      seen=true;
    }
    if(!seen)return null;
    return (await ctx.startRendering()).getChannelData(0);
  }finally{input.dispose();}
}

export function layClip(room,window,samples){
  const from=window.start*(sampleRate/fps),to=window.end*(sampleRate/fps);
  const span=samples.length;
  if(!span)return false;
  let audible=false;
  for(let i=from;i<to;i++){
    const j=(i-from)%span;
    const fade=Math.min(1,j/160,(span-1-j)/160,(to-i-1)/240);
    room[i]=samples[j]*fade;
    if(Math.abs(room[i])>.0003)audible=true;
  }
  return audible;
}

export async function ambience(windows,seconds,signal){
  const m=await codec();
  const room=new Float32Array(seconds*sampleRate);
  let used=0;
  for(const window of windows){
    signal.throwIfAborted();
    const c=window.clip,length=Math.min(clipSpan(c),(window.end-window.start)/fps);
    let samples;
    try{
      samples=await readRange(m,c.file,c.start,length,signal);
    }catch{
      signal.throwIfAborted();
      // Small MOV files may be playable by the device but lack a WebCodecs decoder.
      try{
        if(c.file.size>32*1024*1024||c.duration>90)throw Error();
        const ctx=new OfflineAudioContext(1,1,sampleRate);
        const buffer=await ctx.decodeAudioData(await c.file.arrayBuffer());
        samples=new Float32Array(Math.ceil(length*sampleRate));
        for(let n=0;n<buffer.numberOfChannels;n++){
          const channel=buffer.getChannelData(n),offset=Math.round(c.start*sampleRate);
          for(let i=0;i<samples.length;i++)samples[i]+=(channel[offset+i]||0)/buffer.numberOfChannels;
        }
      }catch{throw new Error(c.name+' 현장음을 읽지 못했어요. 해당 영상에서 소리를 끄거나 AAC 음성이 있는 MP4로 바꿔 주세요.');}
    }
    if(samples&&layClip(room,window,samples))used++;
  }
  return {room,used};
}

export async function combine(room,voice,level,signal){
  const m=await codec();
  let spoken;
  if(voice){
    // The server's AAC has one frame of encoder delay, as in the MP4 edit list.
    spoken=await readRange(m,new Blob([voice],{type:'audio/aac'}),1024/sampleRate,room.length/sampleRate,signal);
    if(!spoken)throw new Error('내레이션을 읽지 못했어요. 현장음을 0%로 설정한 뒤 다시 만들어 주세요.');
  }
  const pcm=mixTracks(room,spoken,level);
  signal.throwIfAborted();
  const buffer=new AudioBuffer({sampleRate,numberOfChannels:1,length:pcm.length});
  buffer.copyToChannel(pcm,0);
  const target=new m.BufferTarget();
  const output=new m.Output({target,format:new m.AdtsOutputFormat()});
  const source=new m.AudioBufferSource({codec:'aac',bitrate:80000});
  output.addAudioTrack(source);
  await output.start();
  try{
    await source.add(buffer);
    signal.throwIfAborted();
    await output.finalize();
    return new Uint8Array(target.buffer);
  }catch(error){await output.cancel().catch(()=>{});throw error;}
}
