import { reelEditor } from './reels.js';
import { overlay, countCopy, short, factFields, factRows, visitFacts, angles } from './carousel.js';
import { createZip } from './export.js';

export const formats = {
  instagram: {label:'인스타그램', width:3200, height:4000, ratio:'4:5'},
  carrot: {label:'당근', width:4000, height:4000, ratio:'1:1'},
  threads: {label:'스레드', width:4000, height:3000, ratio:'4:3'}
};
const originals = new WeakMap();
const times=new WeakMap();
export function bindOriginal(img, file, time) {
  times.set(img,time??file?.lastModified);
  if (file) originals.set(img, file);
}

export function placement(w, h, width, height, fill) {
  if (!(w > 0 && h > 0)) throw new Error('사진을 읽지 못했어요.');
  const scale = fill ? Math.max(width / w, height / h) : Math.min(width / w, height / h);
  const dw = Math.round(w * scale), dh = Math.round(h * scale);
  return [Math.floor((width-dw)/2), Math.floor((height-dh)/2), dw, dh];
}

function paint(canvas, img, format, mode, preview = false, card) {
  const factor = preview ? 0.16 : 1;
  const width = canvas.width = format.width * factor;
  const height = canvas.height = format.height * factor;
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('사진을 처리할 공간이 부족해요. 다른 탭을 닫고 다시 시도해 주세요.');
  const w = img.naturalWidth, h = img.naturalHeight;
  const rect = placement(w, h, width, height, mode === 'crop');
  if (card?.info) {
    const frame = factRows(card.facts).length;
    const band = height*(frame===4 ? .295 : frame===3 ? .386 : .467);
    ctx.drawImage(img,...placement(w,h,width,band,true));
    overlay(ctx,width,card);
    return;
  }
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
  if (card) overlay(ctx,width,card);
}

async function jpeg(node, format, mode, card) {
  const file = originals.get(node);
  const url = file && URL.createObjectURL(file);
  const img = new Image();
  const canvas = document.createElement('canvas');
  try {
    img.src = url || node.src;
    await img.decode();
    paint(canvas, img, format, mode, false, card);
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

const infoSlide = Symbol('visit information');
export function slidesFor(selected,deck) {
  return selected.length && deck?.enabled && deck.info ? [...selected,infoSlide] : selected;
}
export function socialPhotoEditor(article, toast) {
  const images = () => [...article.querySelectorAll('img')];
  let draft, channel, nodes = [], choices, job, revision = 0;
  let deck;
  const resetVideo=reelEditor('social-reel',()=>{
    const state=choices.instagram;
    const photos=selectedPhotos(images(),state).map(node=>({src:node.src,time:times.get(node),copy:deck.enabled?deck.lines.get(node)||'':''}));
    return {
      photos,mode:state.mode,name:deck.enabled?deck.name:'',facts:deck.enabled?{...deck.facts}:visitFacts(),
      style:deck.style,series:deck.series,brand:deck.enabled && deck.brand,info:deck.enabled && deck.info,
      hook:deck.enabled?deck.hook:'',ending:deck.ending,disclosure:article.querySelector('.post-disclosure')?.textContent||''
    };
  });
  function reset() {
    resetVideo();
    $('reel-script').value='';
    deck = null;
    choices = Object.fromEntries(keys.map(key => [key,{mode:'fit',skip:new Set(),first:null,current:null}]));
  }
  reset();
  function setupDeck(plan, list, restored = false) {
    if (!plan || !list.length) return;
    const recommended = Number.isInteger(plan.cover) ? list[plan.cover] : null;
    const hooks = Array.isArray(plan.hooks) ? plan.hooks.slice(0,5)
      .filter(h=>typeof h?.copy==='string' && h.copy.length<=100 && countCopy(h.copy)<=30)
      .map(h=>({angle:short(h.angle,10),copy:h.copy})) : [];
    deck = {
      enabled:plan.enabled !== false, name:short(plan.name,32), recommended,
      reason:short(plan.reason,64), hooks,
      hook:typeof plan.hook==='string' ? plan.hook.slice(0,90) : '',
      ending:short(plan.ending,32), facts:visitFacts(plan.facts),
      style:['taste','price'].includes(plan.style)?plan.style:'local',
      brand:plan.brand ?? !restored, info:plan.info ?? (!restored && factRows(visitFacts(plan.facts)).length>0),
      custom:!!plan.custom,series:plan.series ?? !restored,
      lines:new Map(list.map((node,i)=>[node,typeof plan.lines?.[i]==='string'?plan.lines[i].slice(0,120):'']))
    };
    if (restored) return;
    const state = choices.instagram;
    state.first = recommended || list[plan.selected?.[0] ?? 0] || null;
    if (plan.selected?.length===0) state.first = null;
    if (Array.isArray(plan.selected)) state.skip = new Set(list.filter((node,i)=>node!==state.first && !plan.selected.includes(i)));
  }
  function cardFor(node, selected) {
    if (!deck?.enabled) return null;
    const pages = slidesFor(selected,deck);
    const page = pages.indexOf(node)+1;
    if (!page) return null;
    return {page,total:pages.length,name:deck.name,brand:deck.brand,series:deck.series,style:deck.style,
      facts:{...deck.facts},info:node===infoSlide,copy:page===1?deck.hook:deck.lines.get(node)||'',ending:deck.ending};
  }
  function save() {
    const list = images();
    return Object.fromEntries(keys.map(key => {
      const {mode,skip,first} = choices[key];
      const item = {mode,skip:list.flatMap((n,i)=>skip.has(n)?[i]:[]),first:list.indexOf(first)};
      if (key==='instagram' && deck) {
        const {enabled,name,reason,hooks,hook,ending,style,brand,info,facts,custom,series} = deck;
        item.deck = {enabled,name,reason,hooks,hook,ending,style,brand,info,facts,custom,series,cover:list.indexOf(deck.recommended),lines:list.map(n=>deck.lines.get(n)||'')};
      }
      return [key,item];
    }));
  }
  function restore(saved) {
    const list = images();
    reset();
    for (const key of keys) {
      const item = saved?.[key], state = choices[key];
      if (!item) continue;
      if (key==='instagram') setupDeck(item.deck,list,true);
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
      setupDeck(draft?.carousel,images());
    }
    channel = key;
    revision++;
    nodes = draft ? images() : [];
    if (!deck && nodes.length && key==='instagram') {
      const name = short(article.querySelector('.post-table td')?.textContent || '오늘의 방문기',14);
      setupDeck({name,enabled:draft.mode!=='restored',hook:name+'\n어떤 맛이었을까요?',lines:nodes.map(n=>short(n.nextElementSibling?.matches('.photo-caption')?n.nextElementSibling.textContent:''))}, nodes, true);
    }
    $('strip').replaceChildren();
    $('photos').hidden = !draft || key === 'blog';
    if ($('photos').hidden) { $('preview').width = 0; return; }
    const format = formats[key], state = choices[key];
    $('photo-name').textContent = format.label+' 사진';
    $('photo-size').textContent = format.ratio+' · '+format.width+' × '+format.height+'px';
    $('photo-empty').hidden = !!nodes.length;
    $('photo-editor').hidden = !nodes.length;
    if (!nodes.length) return;
    document.getElementById('social-reel-panel').hidden=key!=='instagram'||!deck;
    $('ig').hidden = key!=='instagram' || !deck;
    if (!$('ig').hidden) {
      $('hooks').replaceChildren(new Option('직접 작성',''));
      for (const [i,h] of deck.hooks.entries()) {
        const label = (i===0?'추천 · ':'') + short(h.angle,10)+'  '+h.copy.replace(/\n/g,' ');
        $('hooks').add(new Option(label,String(i)));
      }
    }
    if (key==='instagram') {
      const tile=document.createElement('button');
      tile.type='button'; tile.id='social-info-tile'; tile.textContent='매장 정보';
      tile.onclick=()=>{state.current=infoSlide;refresh();};
      $('strip').append(tile);
    }
    if (!nodes.includes(state.current) && state.current!==infoSlide) state.current = nodes.includes(state.first) ? state.first : nodes[0];
    nodes.forEach((img,i)=>{
      const button = document.createElement('button');
      button.type = 'button';
      const thumb = new Image();
      thumb.src = img.src;
      thumb.alt = '';
      button.append(thumb,document.createElement('span'));
      button.onclick = () => { state.current = img; refresh(); };
      $('strip').insertBefore(button,$('info-tile'));
    });
    refresh();
  }
  function showCardControls(node, selected) {
    const ig = channel==='instagram' && deck;
    const card = ig && cardFor(node,selected);
    $('edit').hidden = !card;
    $('selection').hidden = $('fit').hidden = !!card?.info;
    $('jpg').textContent = card ? '이 카드 JPG ↓' : '이 사진 JPG ↓';
    if (!ig) return;
    $('cards').checked = deck.enabled;
    $('brand').checked = deck.brand;
    $('series').checked = deck.series;
    $('series').disabled = !deck.brand;
    $('info').checked = deck.info;
    $('info').disabled = !selected.length;
    $('style').value = deck.style;
    $('card-settings').hidden = !deck.enabled;
    $('recommend').hidden = !deck.recommended || selected[0]===deck.recommended;
    const source = deck.recommended ? 'AI 추천 · '+(nodes.indexOf(deck.recommended)+1)+'번 사진  '+deck.reason
      : selected.length ? '선택한 첫 사진을 표지로 사용해요.' : '표지로 쓸 사진을 선택해 주세요.';
    $('reason').textContent = source + (deck.hooks.length?'':' 표지 문구는 직접 수정할 수 있어요.');
    if (selected.length<nodes.length) $('reason').textContent += ' 제외된 사진은 아래에서 다시 선택할 수 있어요.';
    if(deck.info && factRows(deck.facts).some(r=>r.clipped)) $('reason').textContent += ' 매장 정보에 긴 항목이 있어요. 마지막 장에서 확인해 주세요.';
    const index = deck.hooks.findIndex(h=>h.copy===deck.hook);
    $('hooks').value = index<0?'':String(index);
    $('hooks').disabled = !selected.length;
    if (!card) return;
    $('text-edit').hidden = card.info;
    $('fact-edit').hidden = !card.info;
    if (card.info) {
      for(const [key] of [['shop'],...factFields]) {
        const field=$(key);
        if(document.activeElement!==field) field.value=key==='shop'?deck.name:deck.facts[key];
      }
      const clipped=factRows(deck.facts).filter(r=>r.clipped).map(r=>r.label);
      $('fact-warning').textContent=clipped.length ? clipped.join(', ')+' 항목이 길어 일부만 표시됩니다. 짧게 수정해 주세요.' : '';
    }
    $('copy-label').textContent = card.page===1?'표지 훅 수정':card.page+'장 문구 수정';
    if ($('copy').value !== card.copy) $('copy').value = card.copy;
    $('copy').maxLength = card.page===1?32:50;
    $('end-wrap').hidden = card.total===1 || card.page!==card.total;
    if ($('ending').value !== deck.ending) $('ending').value = deck.ending;
    updateCounter(card);
  }
  function updateCounter(card) {
    const max = card.page===1?30:48;
    const n = countCopy(card.copy);
    $('copy-help').textContent = n+' / '+max+'자 · '+(card.page===1?'줄바꿈은 글자 수에서 빼요.':'이 사진에 어울리는 한 문장을 적어 주세요.');
  }
  async function refresh() {
    const token = ++revision;
    const state = choices[channel], format = formats[channel];
    const selected = selectedPhotos(nodes,state);
    const pages=channel==='instagram'?slidesFor(selected,deck):selected;
    const hasInfo=pages.length>selected.length;
    if(state.current===infoSlide && !hasInfo) state.current=selected[0]||nodes[0];
    const node = state.current, index = node===infoSlide ? nodes.length : nodes.indexOf(node);
    if ($('info-tile')) {
      $('info-tile').hidden=!hasInfo;
      $('info-tile').setAttribute('aria-pressed',String(node===infoSlide));
    }
    const card = channel==='instagram' && cardFor(node,selected);
    showCardControls(node,selected);
    $('position').textContent = card ? (card.page===1?'표지':card.info?'매장 정보':'카드')+' '+card.page+' / '+card.total : (index+1)+' / '+nodes.length+'장'+(state.skip.has(node)?' · 제외':'');
    $('fit').value = state.mode;
    $('include').checked = !state.skip.has(node);
    $('cover').disabled = selected[0] === node;
    $('cover').textContent = selected[0] === node ? '첫 장 ✓' : '첫 장으로';
    $('select-all').textContent = selected.length === nodes.length ? '전체 해제' : '전체 선택';
    $('prev').disabled = $('next').disabled = nodes.length < 2 && !hasInfo;
    $('zip').textContent = (channel==='instagram' && deck?.enabled ? '글+카드 ' : draft.social ? '글+사진 ' : '사진 ')+pages.length+'장 ZIP ↓';
    $('all').textContent = '세 채널 '+(draft.social ? '글+사진' : '사진')+' 한 번에 저장 ↓';
    $('zip').disabled = !!job || !selected.length;
    $('jpg').disabled = !!job;
    $('all').disabled = !!job || !keys.some(k=>selectedPhotos(nodes,choices[k]).length);
    $('source').textContent = nodes.some(n=>!originals.has(n))
      ? '불러온 사진은 HTML에 저장된 크기에서 확대해요. 원본보다 선명해지지는 않아요.'
      : '원본 파일로 만들려면 페이지를 닫기 전에 저장해 주세요. 저장한 사진은 각 앱에 직접 올리면 돼요.';
    for (const [i,button] of [...$('strip').children].slice(0,nodes.length).entries()) {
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
      const photo=node===infoSlide?selected[0]:node;
      if (!photo.naturalWidth) await photo.decode();
      if (token === revision) paint($('preview'),photo,format,state.mode,true,card);
    } catch {
      if (token === revision) toast('이 사진을 미리 볼 수 없어요.',true);
    }
  }
  for (const [id,step] of [['prev',-1],['next',1]]) $(id).onclick = () => {
    const state = choices[channel];
    const selected = selectedPhotos(nodes,state);
    const pages=slidesFor(selected,deck);
    const order = channel==='instagram' && deck?.enabled && pages.length>1 && pages.includes(state.current) ? pages : nodes;
    state.current = order[(order.indexOf(state.current)+step+order.length)%order.length];
    refresh();
  };
  for(const key of ['cards','series','brand','info','style','shop',...factFields.map(([k])=>k),'hooks','copy','ending','fit','include','recommend','select-all','cover']){
    const control=$(key);
    control.addEventListener(control.tagName==='BUTTON'?'click':'input',()=>{
      if(channel==='instagram')resetVideo();
    });
  }
  $('cards').onchange = e => { deck.enabled=e.target.checked; refresh(); };
  $('series').onchange = e => {deck.series=e.target.checked;refresh();};
  $('brand').onchange = e => { deck.brand=e.target.checked;refresh(); };
  $('info').onchange = e => {
    deck.info=e.target.checked;
    const state=choices.instagram;
    state.current=deck.info ? infoSlide : selectedPhotos(nodes,state)[0]||nodes[0];
    refresh();
  };
  $('style').onchange = e => {
    deck.style=e.target.value;
    const preferred=deck.style==='taste'?[angles[3],angles[2],angles[1]]:deck.style==='price'?[angles[4]]:[];
    if(!deck.custom) deck.hook=deck.hooks.find(h=>preferred.includes(h.angle))?.copy||deck.hooks[0]?.copy||deck.hook;
    const state=choices.instagram;
    state.current=selectedPhotos(nodes,state)[0]||nodes[0];
    refresh();
  };
  for(const [key] of [['shop'],...factFields]) {
    $(key).oninput=e=>{
      if (key==='shop') deck.name=e.target.value.trim();
      else deck.facts[key]=e.target.value.trim();
      refresh();
    };
  }
  $('recommend').onclick = () => {
    const state = choices.instagram;
    state.current = state.first = deck.recommended;
    state.skip.delete(state.first);
    refresh();
  };
  $('hooks').onchange = e => {
    const first = selectedPhotos(nodes,choices.instagram)[0];
    if (!first) return;
    const custom = e.target.value==='';
    deck.custom=true;
    if (!custom) deck.hook=deck.hooks[Number(e.target.value)].copy;
    choices.instagram.current=first;
    refresh();
    if (custom) { $('hooks').value=''; $('copy').focus(); $('copy').select(); }
  };
  $('copy').oninput = e => {
    if (e.isComposing) return;
    const state = choices.instagram;
    const card = cardFor(state.current,selectedPhotos(nodes,state));
    if (!card) return;
    const field = e.target, max = card.page===1?30:48;
    let value = field.value;
    if (countCopy(value)>max) {
      const chars = Array.from(value);
      while(countCopy(chars.join(''))>max) chars.pop();
      field.value = value = chars.join('');
    }
    if (card.page===1) { deck.hook=value; deck.custom=true; }
    else deck.lines.set(state.current,value);
    refresh();
  };
  $('copy').oncompositionend = () => $('copy').dispatchEvent(new Event('input'));
  $('ending').oninput = e => {
    if (!e.isComposing) { deck.ending=e.target.value; refresh(); }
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
    const list = (kind==='all'?keys:[channel]).map(key=>{
      const selected = selectedPhotos(nodes,choices[key]);
      const photos = single ? [choices[key].current] : key==='instagram' ? slidesFor(selected,deck) : selected;
      const cards = key==='instagram' ? new Map(photos.map(n=>[n,cardFor(n,selected)])) : null;
      return {key, cards, photos, first:selected[0], mode:choices[key].mode,
        text:draft.social?.[key], title:key==='carrot'?draft.social?.carrotTitle:null};
    });
    const total = list.reduce((n,c)=>n+c.photos.length,0);
    if (!total) return;
    job = {cancelled:false};
    $('progress').hidden = false;
    refresh();
    let done = 0;
    try {
      const archive = createZip();
      for (const {key,mode,photos,text,title,cards,first} of list) {
        const prefix = kind==='all'?key+'/':'';
        if (text) archive.add(prefix+'post.txt',new TextEncoder().encode(text));
        if (title) archive.add(prefix+'title.txt',new TextEncoder().encode(title));
        for (const [i,node] of photos.entries()) {
          if (job.cancelled) return;
          $('progress').firstChild.textContent = formats[key].label+' 사진 준비 중 · '+(done+1)+' / '+total;
          const card = cards?.get(node);
          const blob = await jpeg(node===infoSlide?first:node,formats[key],mode,card);
          if (job.cancelled) return;
          if (single) {
            download(blob,key+'-'+two(card?.page ?? nodes.indexOf(node)+1)+'.jpg');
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
  return {show,save,restore,clearReel:resetVideo};
}
