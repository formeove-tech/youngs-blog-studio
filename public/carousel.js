// The same text rules apply to generated covers, saved drafts and the editor.
export const angles = ['지역과 메뉴','조합과 순서','의외의 발견','한 입의 맛','가격과 상황'];
const segmenter = new Intl.Segmenter('ko',{granularity:'grapheme'});
const units = value => Array.from(segmenter.segment(value),s=>s.segment);
const text = value => typeof value === 'string' ? value.slice(0,600).trim() : '';
export const countCopy = value => units(value.replace(/[\r\n]/g,'')).length;
export const short = (value,max=48) => {
  const chars = units(text(value).replace(/\s+/g,' '));
  return chars.length>max ? chars.slice(0,max-1).join('')+'…' : chars.join('');
};

export function balance(value, cover, maxRows=3) {
  const raw = text(value).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if (raw.length>=2 && raw.length<=3 && raw.every(s=>countCopy(s)<=(cover?15:20))) return raw;
  const chars = units(raw.join(' '));
  const rows = Math.min(maxRows, Math.max(cover ? 2 : 1, Math.ceil(chars.length/(cover?11:16))));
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
export function rankHooks(items, evidence) {
  if(!Array.isArray(items)) return [];
  const seen = new Set(), hooks = [];
  items.slice(0,5).forEach((item,i)=>{
    const copy = text(item?.copy).normalize('NFC');
    const key = copy.replace(/\s/g,'');
    if (seen.has(key) || countCopy(key)<4 || countCopy(copy)>30 || /[#@]|https?:|\p{Extended_Pictographic}/u.test(copy)) return;
    if (evidence && !numbersMatch(copy,evidence)) return;
    const lines = balance(copy,true);
    if(lines.length<2 || countCopy(lines.join('\n'))>30) return;
    seen.add(key);
    const total = limits.reduce((sum,max,j)=>{
      const n = item?.scores?.[j];
      return sum + (Number.isInteger(n) && n>=0 && n<=max ? n : 0);
    },0);
    // Generic diary phrases should not outrank a specific observation.
    const generic = /소소한행복|한잔의여유|힐링타임|특별한하루|다녀왔어요|먹어봤어요|방문후기|한잔이야기|고민해보셨나요|에대해[.?!]?$|어떤맛일까요/.test(key);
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
  const facts = visitFacts(d);
  const evidence = [notes, d.region, ...d.photos.map(p=>p.caption)].join(' ');
  const hooks = rankHooks(ai?.hooks,evidence);
  const topic = short(d.menu?.replace(/\s*\d[\d,]*\s*원/g,'').split(/[,·\n]/)[0]?.trim() || d.name,14);
  const fallback = topic+'\n'+(d.menu?'어떤 맛이었을까요?':'어떤 곳이었을까요?');
  const cards = new Map();
  for (const card of Array.isArray(ai?.cards)?ai.cards:[]) {
    if(eligible.includes(card?.photoIndex) && !cards.has(card.photoIndex) && text(card.copy) && numbersMatch(card.copy,evidence)) {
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
  return {name:short(d.name,32),facts,cover,reason,hooks,
    hook:hooks[0]?.copy || fallback,selected,lines,ending:'다음 방문을 위해 저장해 두세요'};
}

// Compare complete numeric tokens. A menu price cannot be inferred from a street number.
function numbersMatch(copy, evidence) {
  const tokens = s => s.replace(/(\d),(?=\d{3})/g,'$1').match(/\d+(?:\.\d+)?(?:\s*(?:만\s*원|천\s*원|원|인분|시간|분|명|개|년|%))?/g)?.map(t=>t.replace(/\s/g,'')) || [];
  const known = new Set(tokens(evidence));
  return tokens(copy).every(t=>known.has(t));
}

export const factFields = [
  ['region','지역',18], ['address','위치',36], ['hours','영업시간',38],
  ['menu','메뉴·가격',40], ['parking','주차',34]
];
export function visitFacts(input={}) {
  return Object.fromEntries(factFields.map(([k])=>[k,text(input?.[k]).replace(/\s*\n+\s*/g,' · ').replace(/\s+/g,' ')]));
}
export function factRows(facts) {
  return factFields.filter(([k])=>facts[k] && (k!=='region'||!facts.address))
    .map(([key,label,max])=>({label,value:short(facts[key],max),clipped:countCopy(facts[key])>max}));
}
export function menuLabel(menu) {
  const first = text(menu).split(/\s*[·;\n]|,(?!\d{3})/)[0].trim();
  return first && countCopy(first)<=22 ? first : '';
}

export const themes = {
  local: {accent:'#ffda67',ink:'#202118',paper:'#fff9eb'},
  taste: {accent:'#ff6244',ink:'#30201c',paper:'#fff6e9'},
  price: {accent:'#bded91',ink:'#0a372b',paper:'#f6faed'}
};
export function overlay(ctx, width, card) {
  const {page,total,name,copy,ending,facts=visitFacts(),style,info,brand} = card;
  const cover = page===1, last = page===total && total>1;
  const {accent,paper,ink} = themes[style] || themes.local;
  ctx.save();
  ctx.scale(width/800,width/800);
  const font = (size,weight=800) => weight+' '+size+'px Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
  function fit(strings,size,maxWidth,weight=800){
    ctx.font=font(size,weight);
    const widest=Math.max(1,...strings.map(s=>ctx.measureText(s).width));
    const result=Math.min(size,Math.floor(size*maxWidth/widest));
    ctx.font=font(result,weight);
    return result;
  }
  function label(str,x,y,size,max,color,weight=800){
    fit([str],size,max,weight);
    ctx.fillStyle=color;
    ctx.fillText(str,x,y);
  }
  function box(x,y,w,h,color,r=0) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }
  function fade(from,to,a,b){
    const gradient=ctx.createLinearGradient(0,from,0,to);
    gradient.addColorStop(0,a); gradient.addColorStop(1,b);
    box(0,from,800,to-from,gradient);
  }
  fade(0,212,'rgba(0,0,0,.77)','rgba(0,0,0,0)');
  if(brand) {
    // A bowl whose stem and rim form the Y of Young Street.
    ctx.save();
    ctx.translate(52,46);
    box(0,0,56,56,accent,16);
    ctx.strokeStyle=ink; ctx.lineWidth=5; ctx.lineCap='round';
    ctx.beginPath();
    ctx.moveTo(13,18); ctx.quadraticCurveTo(29,48,43,18);
    ctx.moveTo(28,33); ctx.lineTo(28,42);
    ctx.moveTo(20,42); ctx.lineTo(36,42);
    ctx.moveTo(12,17); ctx.lineTo(44,17); ctx.stroke();
    ctx.restore();
    label('영스트릿',122,88,36,193,'#fff',900);
    if(card.series) label('전국 한 끼',283,85,25,210,accent);
  }
  ctx.textAlign='right';
  label(String(page).padStart(2,'0')+'  /  '+String(total).padStart(2,'0'),748,85,28,160,'#fff');
  ctx.textAlign='left';
  if(info) {
    const rows=factRows(facts);
    const start=rows.length===4 ? 295 : rows.length===3 ? 386 : 467;
    box(0,start,800,1000-start,paper);
    box(0,start,800,9,accent);
    label('방문 정보',54,start+65,27,240,ink);
    label(name,52,start+137,57,696,ink,900);
    const space=Math.min(144,(864-start-172)/Math.max(1,rows.length));
    rows.forEach(({label:title,value},i)=>{
      const y=start+169+space*i;
      box(54,y,692,2,ink+'38');
      label(title,54,y+45,26,142,ink);
      ctx.font=font(34,700);
      const parts=ctx.measureText(value).width>528 ? balance(value,false,2) : [value];
      const size=fit(parts,34,528,700);
      ctx.fillStyle=ink;
      parts.forEach((part,j)=>ctx.fillText(part,217,y+44+j*Math.min(37,size*1.15)));
    });
    if(ending) {
      box(52,879,696,76,ink,12);
      ctx.textAlign='center';
      label(ending,400,929,31,636,paper);
    }
  } else {
    const lines = balance(copy,cover);
    const bottom = last && ending ? 797 : 865;
    const size = fit(lines,cover?88:61,694,900);
    const spacing = size*1.18;
    const top = bottom - Math.max(0,lines.length-1)*spacing - size;
    const region = short(facts.region,16);
    const menu = menuLabel(facts.menu);
    const price = menu.match(/[0-9,]+\s*원/)?.[0];
    const repeated = price ? copy.replace(/[\s,]/g,'').includes(price.replace(/[\s,]/g,'')) : copy.includes(menu);
    const badge = style==='price' && menu && !repeated ? menu : (region && !name.includes(region) ? region+'  ·  '+name : name);
    if(style==='taste'){
      fade(Math.max(120,top-225),top-76,'rgba(10,5,0,0)','rgba(10,5,0,.69)');
      box(0,top-76,800,1076-top,'rgba(10,5,0,.69)');
      box(53,top-60,9,34,accent);
      label(badge,78,top-32,28,664,paper);
    } else {
      const base=style==='price'?ink:'rgba(8,12,10,.88)';
      fade(Math.max(130,top-278),top+50,'rgba(0,0,0,0)',base);
      box(0,top+50,800,950-top,base);
      fit([badge],29,634);
      box(53,top-75,ctx.measureText(badge).width+48,55,accent,style==='price'?7:28);
      ctx.fillStyle=ink;ctx.fillText(badge,77,top-37);
    }
    ctx.shadowColor='rgba(0,0,0,.4)'; ctx.shadowBlur=width/110;
    ctx.font=font(size,900);
    lines.forEach((line,i)=>{
      ctx.fillStyle=cover && i===lines.length-1 && style!=='taste' ? accent : '#fff';
      ctx.fillText(line,52,bottom-(lines.length-1-i)*spacing);
    });
    ctx.shadowBlur=0;
    if(last && ending) label(ending,54,873,32,680,style==='taste'?paper:accent);
    box(54,924,692,5,'rgba(255,255,255,.3)');
    box(54,924,692*page/total,5,accent);
  }
  ctx.restore();
}
