import { createZip } from './export.js';

export const formats = {
  instagram: {label:'인스타그램', width:3200, height:4000, ratio:'4:5'},
  carrot: {label:'당근', width:4000, height:4000, ratio:'1:1'},
  threads: {label:'스레드', width:4000, height:3000, ratio:'4:3'}
};
const originals = new WeakMap();
export function bindOriginal(img, file) {
  if (file) originals.set(img, file);
}

export function placement(w, h, width, height, fill) {
  if (!(w > 0 && h > 0)) throw new Error('사진을 읽지 못했어요.');
  const scale = fill ? Math.max(width / w, height / h) : Math.min(width / w, height / h);
  const dw = Math.round(w * scale), dh = Math.round(h * scale);
  return [Math.floor((width-dw)/2), Math.floor((height-dh)/2), dw, dh];
}

function paint(canvas, img, format, mode, preview = false) {
  const factor = preview ? 0.16 : 1;
  const width = canvas.width = format.width * factor;
  const height = canvas.height = format.height * factor;
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('사진을 처리할 공간이 부족해요. 다른 탭을 닫고 다시 시도해 주세요.');
  const w = img.naturalWidth, h = img.naturalHeight;
  const rect = placement(w, h, width, height, mode === 'crop');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  if (rect[2] < width || rect[3] < height) {
    // Soften the edges on a small canvas to avoid a second full-size bitmap.
    const backdrop = document.createElement('canvas');
    backdrop.width = format.width / 20;
    backdrop.height = format.height / 20;
    const bg = backdrop.getContext('2d');
    bg.fillStyle = '#f4f1ea';
    bg.fillRect(0, 0, backdrop.width, backdrop.height);
    bg.filter = 'blur(10px)';
    bg.translate(-25,-25);
    bg.drawImage(img,...placement(w,h,backdrop.width+50,backdrop.height+50,true));
    ctx.drawImage(backdrop,0,0,width,height);
    ctx.fillStyle = 'rgba(20,18,12,0.16)';
    ctx.fillRect(0,0,width,height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(...rect);
  ctx.drawImage(img,...rect);
}

async function jpeg(node, format, mode) {
  const file = originals.get(node);
  const url = file && URL.createObjectURL(file);
  const img = new Image();
  const canvas = document.createElement('canvas');
  try {
    img.src = url || node.src;
    await img.decode();
    paint(canvas, img, format, mode);
    return await new Promise((resolve,reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('사진 저장에 실패했어요. 한 장씩 저장해 주세요.'));
    }, 'image/jpeg', 0.92));
  } finally {
    canvas.width = canvas.height = 0;
    if (url) URL.revokeObjectURL(url);
    img.removeAttribute('src');
  }
}

export function selectedPhotos(nodes, choices) {
  const included = nodes.filter(node => !choices.skip.has(node));
  if (!included.includes(choices.first)) return included;
  return [choices.first, ...included.filter(node => node !== choices.first)];
}

function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
const two = n => String(n).padStart(2,'0');
const keys = Object.keys(formats);
const $ = id => document.getElementById('social-'+id);

export function socialPhotoEditor(article, toast) {
  const images = () => [...article.querySelectorAll('img')];
  let draft, channel, nodes = [], choices, job, revision = 0;
  function reset() {
    choices = Object.fromEntries(keys.map(key => [key,{mode:'fit',skip:new Set(),first:null,current:null}]));
  }
  reset();
  function save() {
    const list = images();
    return Object.fromEntries(keys.map(key => {
      const {mode,skip,first} = choices[key];
      return [key,{mode,skip:list.flatMap((n,i)=>skip.has(n)?[i]:[]),first:list.indexOf(first)}];
    }));
  }
  function restore(saved) {
    const list = images();
    reset();
    for (const key of keys) {
      const item = saved?.[key], state = choices[key];
      if (!item) continue;
      if (item.mode === 'crop') state.mode = 'crop';
      if (Array.isArray(item.skip)) list.forEach((n,i)=>{ if (item.skip.includes(i)) state.skip.add(n); });
      if (Number.isInteger(item.first)) state.first = list[item.first] || null;
    }
  }
  function show(key, nextDraft) {
    if (draft !== nextDraft) {
      if (job) job.cancelled = true;
      reset();
      draft = nextDraft;
    }
    channel = key;
    revision++;
    nodes = draft ? images() : [];
    $('strip').replaceChildren();
    $('photos').hidden = !draft || key === 'blog';
    if ($('photos').hidden) { $('preview').width = 0; return; }
    const format = formats[key], state = choices[key];
    $('photo-name').textContent = format.label+' 사진';
    $('photo-size').textContent = format.ratio+' · '+format.width+' × '+format.height+'px';
    $('photo-empty').hidden = !!nodes.length;
    $('photo-editor').hidden = !nodes.length;
    if (!nodes.length) return;
    if (!nodes.includes(state.current)) state.current = nodes.includes(state.first) ? state.first : nodes[0];
    nodes.forEach((img,i)=>{
      const button = document.createElement('button');
      button.type = 'button';
      const thumb = new Image();
      thumb.src = img.src;
      thumb.alt = '';
      button.append(thumb,document.createElement('span'));
      button.onclick = () => { state.current = img; refresh(); };
      $('strip').append(button);
    });
    refresh();
  }
  async function refresh() {
    const token = ++revision;
    const state = choices[channel], format = formats[channel];
    const node = state.current, index = nodes.indexOf(node);
    const selected = selectedPhotos(nodes,state);
    $('position').textContent = (index+1)+' / '+nodes.length+'장';
    $('fit').value = state.mode;
    $('include').checked = !state.skip.has(node);
    $('cover').disabled = selected[0] === node;
    $('cover').textContent = selected[0] === node ? '첫 장 ✓' : '첫 장으로';
    $('select-all').textContent = selected.length === nodes.length ? '전체 해제' : '전체 선택';
    $('prev').disabled = $('next').disabled = nodes.length < 2;
    $('zip').textContent = (draft.social ? '글+사진 ' : '사진 ')+selected.length+'장 ZIP ↓';
    $('all').textContent = '세 채널 '+(draft.social ? '글+사진' : '사진')+' 한 번에 저장 ↓';
    $('zip').disabled = !!job || !selected.length;
    $('jpg').disabled = !!job;
    $('all').disabled = !!job || !keys.some(k=>selectedPhotos(nodes,choices[k]).length);
    $('source').textContent = nodes.some(n=>!originals.has(n))
      ? '불러온 사진은 HTML에 저장된 크기에서 확대해요. 원본보다 선명해지지는 않아요.'
      : '원본 파일로 만들려면 페이지를 닫기 전에 저장해 주세요. 저장한 사진은 각 앱에 직접 올리면 돼요.';
    for (const [i,button] of [...$('strip').children].entries()) {
      const order = selected.indexOf(nodes[i]);
      button.classList.toggle('skipped',order < 0);
      button.setAttribute('aria-pressed',String(index === i));
      button.setAttribute('aria-label',(i+1)+'번 사진, '+(order<0?'제외':(order+1)+'번째로 저장'));
      button.lastChild.textContent = order<0?'–':two(order+1);
    }
    const strip = $('strip'), active = strip.children[index];
    const left = active.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (left < 0 || left + active.offsetWidth > strip.clientWidth) strip.scrollLeft += left - strip.clientWidth/2 + active.offsetWidth/2;
    $('preview').width = 0;
    try {
      if (!node.naturalWidth) await node.decode();
      if (token === revision) paint($('preview'),node,format,state.mode,true);
    } catch {
      if (token === revision) toast('이 사진을 미리 볼 수 없어요.',true);
    }
  }
  for (const [id,step] of [['prev',-1],['next',1]]) $(id).onclick = () => {
    const state = choices[channel];
    state.current = nodes[(nodes.indexOf(state.current)+step+nodes.length)%nodes.length];
    refresh();
  };
  $('fit').onchange = e => { choices[channel].mode = e.target.value; refresh(); };
  $('include').onchange = e => {
    const state = choices[channel];
    if (e.target.checked) state.skip.delete(state.current);
    else state.skip.add(state.current);
    refresh();
  };
  $('select-all').onclick = () => {
    const state = choices[channel];
    state.skip = new Set(state.skip.size ? [] : nodes);
    refresh();
  };
  $('cover').onclick = () => {
    const state = choices[channel];
    state.first = state.current;
    state.skip.delete(state.current);
    refresh();
  };
  $('stop').onclick = () => { if (job) job.cancelled = true; };
  async function write(kind) {
    if (job || !nodes.length) return;
    const single = kind === 'jpg';
    const list = (kind==='all'?keys:[channel]).map(key=>({
      key, mode:choices[key].mode, photos:single?[choices[key].current]:selectedPhotos(nodes,choices[key]),
      text:draft.social?.[key], title:key==='carrot'?draft.social?.carrotTitle:null
    }));
    const total = list.reduce((n,c)=>n+c.photos.length,0);
    if (!total) return;
    job = {cancelled:false};
    $('progress').hidden = false;
    refresh();
    let done = 0;
    try {
      const archive = createZip();
      for (const {key,mode,photos,text,title} of list) {
        const prefix = kind==='all'?key+'/':'';
        if (text) archive.add(prefix+'post.txt',new TextEncoder().encode(text));
        if (title) archive.add(prefix+'title.txt',new TextEncoder().encode(title));
        for (const [i,node] of photos.entries()) {
          if (job.cancelled) return;
          $('progress').firstChild.textContent = formats[key].label+' 사진 준비 중 · '+(done+1)+' / '+total;
          const blob = await jpeg(node,formats[key],mode);
          if (job.cancelled) return;
          if (single) {
            download(blob,key+'-'+two(nodes.indexOf(node)+1)+'.jpg');
            return;
          }
          archive.add(prefix+two(i+1)+'.jpg',new Uint8Array(await blob.arrayBuffer()),blob);
          done++;
        }
      }
      if (!job.cancelled) download(archive.finish(),'youngs-'+(kind==='all'?'social':list[0].key)+'.zip');
    } catch {
      toast('사진을 저장하지 못했어요. 사진 수를 줄이거나 한 장씩 저장해 주세요.',true);
    } finally {
      job = null;
      $('progress').hidden = true;
      if (!$('photos').hidden && nodes.length) refresh();
    }
  }
  for (const kind of ['jpg','zip','all']) $(kind).onclick = () => write(kind);
  return {show,save,restore};
}
