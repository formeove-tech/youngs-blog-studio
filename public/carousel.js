// The same text rules apply to generated covers, saved drafts and the editor.
export const angles = ['고민','궁금증','의외의 발견','경험','방문 상황'];
const segmenter = new Intl.Segmenter('ko',{granularity:'grapheme'});
const units = value => Array.from(segmenter.segment(value),s=>s.segment);
const text = value => typeof value === 'string' ? value.slice(0,600).trim() : '';
export const countCopy = value => units(value.replace(/[\r\n]/g,'')).length;
export const short = (value,max=48) => {
  const chars = units(text(value).replace(/\s+/g,' '));
  return chars.length>max ? chars.slice(0,max-1).join('')+'…' : chars.join('');
};

export function balance(value, cover) {
  const raw = text(value).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if (raw.length>=2 && raw.length<=3 && raw.every(s=>countCopy(s)<=(cover?15:20))) return raw;
  const chars = units(raw.join(' '));
  const rows = Math.min(3, Math.max(cover ? 2 : 1, Math.ceil(chars.length/(cover?11:16))));
  const lines = [];
  for(let n=rows;n>1 && chars.length>1;n--){
    const goal = Math.round(chars.length/n);
    const cuts = chars.flatMap((s,i)=>s===' ' && i>0 && Math.abs(i-goal)<=Math.min(3,goal/2)?[i]:[]);
    cuts.sort((a,b)=>Math.abs(a-goal)-Math.abs(b-goal));
    const end = cuts[0] ?? goal;
    lines.push(chars.splice(0,end).join('').trim());
    if(chars[0]===' ') chars.shift();
  }
  return [...lines,chars.join('').trim()].filter(Boolean);
}

const limits = [25,20,20,20,15];
export function rankHooks(items) {
  if(!Array.isArray(items)) return [];
  const seen = new Set(), hooks = [];
  items.slice(0,5).forEach((item,i)=>{
    const copy = text(item?.copy).normalize('NFC');
    const key = copy.replace(/\s/g,'');
    if (seen.has(key) || countCopy(key)<4 || countCopy(copy)>30 || /[#@]|https?:|\p{Extended_Pictographic}/u.test(copy)) return;
    const lines = balance(copy,true);
    if(lines.length<2 || countCopy(lines.join('\n'))>30) return;
    seen.add(key);
    const total = limits.reduce((sum,max,j)=>{
      const n = item?.scores?.[j];
      return sum + (Number.isInteger(n) && n>=0 && n<=max ? n : 0);
    },0);
    // Generic diary phrases should not outrank a specific observation.
    const generic = /소소한행복|한잔의여유|힐링타임|특별한하루|다녀왔어요|먹어봤어요|방문후기|한잔이야기/.test(key);
    const score = Math.max(0,total - (generic ? 15 : 0));
    hooks.push({angle:angles[i],copy:lines.join('\n'),score});
  });
  return hooks.sort((a,b)=>b.score-a.score || countCopy(a.copy)-countCopy(b.copy));
}

export function carouselPlan(d,ai,sections=[]) {
  const count = d.photos.length;
  if (!count) return null;
  const valid = index => Number.isInteger(index) && index>=0 && index<count;
  const order = Array.from({length:count},(_,i)=>i);
  const scenes = Array.isArray(ai?.scenes) && ai.scenes.length===count ? ai.scenes : [];
  const notes = [d.name,d.visit,d.menu,d.good,d.bad,d.highlight].join(' ').normalize('NFC');
  const eligible = order.filter(i=>{
    if (scenes[i]?.kind!=='other' || text(d.photos[i].caption)) return true;
    const subject = text(scenes[i].subject).normalize('NFC');
    return subject.length>=2 && notes.includes(subject);
  });
  const dishes = eligible.filter(i=>d.photos[i].image && ['food','drink'].includes(scenes[i]?.kind));
  const suggested = valid(ai?.cover) && d.photos[ai.cover].image ? ai.cover : null;
  const pool = dishes.length ? dishes : eligible.filter(i=>d.photos[i].image);
  const cover = !scenes.length || pool.includes(suggested) ? suggested : pool[0] ?? null;
  const reason = cover===null ? '' : cover===suggested ? short(ai.reason,64)
    : dishes.length ? '음식이나 음료가 보이는 사진을 우선했어요.' : '방문 기록과 연결되는 사진이에요.';
  const hooks = rankHooks(ai?.hooks);
  const topic = short(d.menu?.replace(/\s*\d[\d,]*\s*원/g,'').split(/[,·\n]/)[0]?.trim() || d.name,14);
  const fallback = topic+'\n'+(d.menu?'어떤 맛이었을까요?':'어떤 곳이었을까요?');
  const cards = new Map();
  for (const card of Array.isArray(ai?.cards)?ai.cards:[]) {
    if(eligible.includes(card?.photoIndex) && !cards.has(card.photoIndex) && text(card.copy)) {
      cards.set(card.photoIndex,short(card.copy));
    }
  }
  const selected = [...new Set([cover,...cards.keys()].filter(i=>i!==null))];
  if (!selected.length) selected.push(...eligible.slice(0,8));
  selected.splice(8);
  const lines = order.map(i=>{
    if (!eligible.includes(i)) return '';
    const section = sections.find(s=>s.photoIndex===i);
    return cards.get(i) || short(d.photos[i].caption || section?.caption || (cover===null ? section?.text : ''));
  });
  const unused = [d.visit,d.menu,d.good,d.bad,d.highlight].map(v=>short(v)).filter(v=>v && !lines.includes(v));
  for(const i of order) {
    if(!scenes.length && cover===null && i !== 0 && !lines[i]) lines[i] = unused.shift() || '';
  }
  return {name:short(d.name,24),cover,reason,hooks,
    hook:hooks[0]?.copy || fallback,selected,lines,ending:'다음 방문을 위해 저장해 두세요'};
}

export function overlay(ctx, width, card) {
  const {page,total,name,copy,ending} = card;
  const cover = page===1, last = page===total && total>1;
  const lines = balance(copy,cover);
  const palette = ['#fffaf1','#ffda76'];
  ctx.save();
  ctx.scale(width/800,width/800);
  const font = size => '800 '+size+'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif';
  function fit(strings,size,maxWidth){
    ctx.font=font(size);
    const widest=Math.max(1,...strings.map(s=>ctx.measureText(s).width));
    const result=Math.min(size,Math.floor(size*maxWidth/widest));
    ctx.font=font(result);
    return result;
  }
  const size = fit(lines,cover?84:59,684);
  const spacing = size*1.22;
  const bottom = last && ending ? 800 : 857;
  const top = bottom - Math.max(0,lines.length-1)*spacing - size;
  const shadow=ctx.createLinearGradient(0,Math.max(0,top-138),0,1000);
  shadow.addColorStop(0,'rgba(14,17,15,0)');
  shadow.addColorStop(.45,'rgba(14,17,15,.69)');
  shadow.addColorStop(1,'rgba(6,12,10,.95)');
  ctx.fillStyle=shadow;
  ctx.fillRect(0,0,800,1000);
  const shade=ctx.createLinearGradient(0,0,0,180);
  shade.addColorStop(0,'rgba(0,0,0,.64)');
  shade.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,800,180);
  ctx.fillStyle=palette[1];
  ctx.fillRect(54,58,8,29);
  ctx.fillStyle=palette[0];
  fit([name],27,504);
  ctx.fillText(name,78,83);
  ctx.textAlign='right';
  ctx.font=font(25);
  ctx.fillText(String(page).padStart(2,'0')+'  /  '+String(total).padStart(2,'0'),746,83);
  ctx.textAlign='left';
  ctx.shadowColor='rgba(0,0,0,.48)';
  ctx.shadowBlur=width/100;
  ctx.font=font(size);
  lines.forEach((line,i)=>{
    ctx.fillStyle=cover && i===lines.length-1 ? palette[1] : palette[0];
    ctx.fillText(line,54,bottom-(lines.length-1-i)*spacing);
  });
  if(last && ending) {
    ctx.fillStyle=palette[1];
    fit([ending],32,680);
    ctx.fillText(ending,54,870);
  }
  ctx.shadowBlur=0;
  ctx.fillStyle='rgba(255,255,255,.3)';
  ctx.fillRect(54,928,692,4);
  ctx.fillStyle=palette[1];
  ctx.fillRect(54,928,692*page/total,4);
  ctx.restore();
}
