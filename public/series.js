import { angles, short } from './carousel.js';

export const styles = {local:'동네 맛집형',taste:'한 입 집중형',price:'메뉴 정보형'};
export const series = '전국 한 끼';
export function seriesLabel(region) {
  return [series,short(region,18)].filter(Boolean).join('  /  ');
}
export function weeklyConfig(config) {
  if(!config || !angles.includes(config.angle) || typeof config.style!=='string'|| !Object.hasOwn(styles,config.style)
    || typeof config.date!=='string'|| !/^\d{4}-\d{2}-\d{2}$/.test(config.date) || !Number.isFinite(Date.parse(config.date))||new Date(config.date).toISOString().slice(0,10)!==config.date
    || !Array.isArray(config.sources) || config.sources.length<2 || config.sources.length>8) return null;
  const sources=[];
  for(const source of config.sources){
    if(typeof source?.account!=='string'||typeof source.post!=='string'||
      !/^[a-zA-Z0-9_.]{1,30}$/.test(source.account)||!/^[a-zA-Z0-9_-]{6,24}$/.test(source.post))return null;
    sources.push({account:source.account,post:source.post});
  }
  if(new Set(sources.map(s=>s.account.toLowerCase())).size<2 || new Set(sources.map(s=>s.post)).size!==sources.length) return null;
  return {date:config.date,style:config.style,angle:config.angle,sources};
}
export function applyWeekly(plan,weekly) {
  if(!plan||!weekly) return plan;
  const best=plan.hooks[0], preferred=plan.hooks.find(h=>h.angle===weekly.angle);
  if(preferred && preferred.score>=best.score-4) {
    plan.hooks=[preferred,...plan.hooks.filter(h=>h!==preferred)];
    plan.hook=preferred.copy;
  }
  plan.style=weekly.style==='price'&&!plan.facts.menu?'local':weekly.style;
  return plan;
}
