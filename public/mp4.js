// One progressive AVC video track, constant frame rate, no B frames or audio.
// All samples follow the moov box in one chunk, so playback can start immediately.
const bytes = (...v) => new Uint8Array(v);
const zeros = size => new Uint8Array(size);
const u32 = n => bytes(n>>>24,n>>>16,n>>>8,n);
const u16 = n => bytes(n>>>8,n);
const ascii = value => new TextEncoder().encode(value);
function join(parts){
  const out=new Uint8Array(parts.reduce((n,v)=>n+v.length,0));
  let offset=0;
  for(const v of parts){out.set(v,offset);offset+=v.length;}
  return out;
}
function box(name,...parts){
  return join([u32(8+parts.reduce((n,v)=>n+v.length,0)),ascii(name),...parts]);
}
const full=(name,flags,...parts)=>box(name,u32(flags),...parts);
export function mp4({width,height,fps,config,samples}){
  const n=samples.length;
  if(!n || !config?.byteLength || !samples[0].key ||
    samples.some((s,i)=>i && s.time<=samples[i-1].time)) throw new Error('영상 프레임 순서를 확인하지 못했어요.');
  const ftyp=box('ftyp',ascii('isom'),u32(512),ascii('isomiso2avc1mp41'));
  const matrix=join([u32(65536),zeros(12),u32(65536),zeros(12),u32(1<<30)]);
  const clock=join([zeros(8),u32(fps),u32(n)]);
  const mvhd=full('mvhd',0,clock,u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(2));
  const tkhd=full('tkhd',7,zeros(8),u32(1),zeros(4),u32(n),zeros(16),matrix,u32(width*65536),u32(height*65536));
  const mdhd=full('mdhd',0,clock,u16(0x55c4),zeros(2));
  const hdlr=full('hdlr',0,zeros(4),ascii('vide'),zeros(12),ascii('VideoHandler'),bytes(0));
  const vmhd=full('vmhd',1,zeros(8));
  const dinf=box('dinf',full('dref',0,u32(1),full('url ',1)));
  const avc1=box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),
    u32(72<<16),u32(72<<16),zeros(4),u16(1),zeros(32),u16(24),u16(65535),box('avcC',new Uint8Array(config)));
  const stsd=full('stsd',0,u32(1),avc1);
  const stts=full('stts',0,u32(1),u32(n),u32(1));
  const keys=samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]);
  const stss=full('stss',0,u32(keys.length),...keys);
  const stsc=full('stsc',0,u32(1),u32(1),u32(n),u32(1));
  const stsz=full('stsz',0,u32(0),u32(n),...samples.map(s=>u32(s.data.length)));
  function movie(offset){
    const stbl=box('stbl',stsd,stts,stss,stsc,stsz,full('stco',0,u32(1),u32(offset)));
    return box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,stbl))));
  }
  const size=samples.reduce((n,s)=>n+s.data.length,8);
  return new Blob([ftyp,movie(ftyp.length+movie(0).length+8),u32(size),ascii('mdat'),...samples.map(s=>s.data)],{type:'video/mp4'});
}
