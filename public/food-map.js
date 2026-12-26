const key='youngstreet-visits-v1';
const field=id=>document.getElementById(id);
const clean=(value,max=100)=>typeof value==='string'?value.trim().slice(0,max):'';
export function validPoint(item){
  return Number.isFinite(item?.lat)&&Number.isFinite(item?.lng)&&item.lat>=32&&item.lat<=40&&item.lng>=123&&item.lng<=133;
}
export function makeVisit(data,point){
  const name=clean(data.name);
  if(!name)throw new Error('가게 이름을 먼저 적어 주세요.');
  const entry={name,region:clean(data.region),address:clean(data.address,500),menu:clean(data.menu,500),
    date:clean(data.date,10)||new Date(Date.now()+9*3600000).toISOString().slice(0,10)};
  if(validPoint(point))Object.assign(entry,{lat:point.lat,lng:point.lng});
  return entry;
}
export function mergeVisits(old,items){
  const id=x=>[x.name,x.address||x.region].join('|').replace(/\s/g,'').toLowerCase();
  const list=new Map(old.map(x=>[id(x),x]));
  for(const entry of items){
    const prev=list.get(id(entry));
    const merged={...prev,...entry};
    if(prev&&!entry.menu)merged.menu=prev.menu;
    if(prev&&!entry.region)merged.region=prev.region;
    list.set(id(entry),merged);
  }
  return [...list.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
export function isGwangju(address='',region=''){
  const combined=(address+' '+region).trim();
  if(/경기(?:도)?\s*광주/.test(combined))return false;
  const district=/전남광주통합특별시\s*([가-힣]+(?:시|군|구))(?=\s|$)/.exec(combined);
  if(district)return /^(동구|서구|남구|북구|광산구)$/.test(district[1]);
  return /(^|\s)광주(광역시|시|\s|$)/.test(combined.replaceAll('전남광주통합특별시',''));
}
export function filterVisits(list,term,area){
  return list.filter(v=>{
    const location=v.region+' '+v.address;
    if(area==='미지정'&&validPoint(v))return false;
    if(area==='광주'&&!isGwangju(v.address,v.region))return false;
    if(['목포','남악'].includes(area)&&!location.includes(area))return false;
    if(term.trim()==='광주')return isGwangju(v.address,v.region);
    return [v.name,v.menu,location].join(' ').toLowerCase().includes(term.trim().toLowerCase());
  });
}
function asset(css,hash){
  const node=document.createElement(css?'link':'script');
  node.integrity='sha256-'+hash;node.crossOrigin='anonymous';
  const url='https://unpkg.com/leaflet@1.9.4/dist/leaflet.'+(css?'css':'js');
  if(css){node.rel='stylesheet';node.href=url;}else node.src=url;
  return new Promise((resolve,reject)=>{node.onload=resolve;node.onerror=reject;document.head.append(node);});
}
function button(text,action){
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;return b;
}
export function initMap(form,getPoint){
  const dialog=field('visit-map'),message=field('map-message'),choices=field('map-results');
  let list=[],map,layer,loading,area='전국',pinning=null,current=null;
  const show=text=>{message.textContent=text;};
  function read(){
    try{list=JSON.parse(localStorage.getItem(key)||'[]').map(v=>makeVisit(v,v));}
    catch{show('이 브라우저에서 저장 기록을 읽을 수 없어요.');}
  }
  function save(next){
    try{localStorage.setItem(key,JSON.stringify(next));list=next;render();return true;}
    catch{show('저장 공간을 확인해 주세요. 기록을 저장하지 못했습니다.');return false;}
  }
  function focus(v){
    if(!map||!validPoint(v))return;
    map.setView([v.lat,v.lng],16);
    field('map-view').scrollIntoView({block:'nearest'});
  }
  function render(fit=false){
    const matches=filterVisits(list,field('map-query').value,area);
    const places=matches.filter(validPoint);
    field('visit-total').textContent=list.length;
    field('map-count').textContent='총 '+list.length+'곳 · 검색 결과 '+matches.length+'곳 · 핀 '+places.length+'개';
    const panel=field('map-list');panel.replaceChildren();
    layer?.clearLayers();
    if(!matches.length)panel.textContent=list.length?'조건에 맞는 기록이 없어요.':'가게 이름을 입력한 뒤 지도에 저장해 보세요.';
    for(const v of matches){
      const row=document.createElement('article');
      const title=document.createElement('strong');title.textContent=v.name;
      const detail=document.createElement('p');
      detail.textContent=[v.region,v.address,v.menu,'기록일 '+v.date].filter(Boolean).join(' · ');
      const nav=document.createElement('a');
      nav.href='https://map.naver.com/p/search/'+encodeURIComponent((v.address||v.region)+' '+v.name);
      nav.target='_blank';nav.rel='noopener noreferrer';nav.textContent='네이버 지도 ↗';
      row.append(title,detail,nav);
      if(validPoint(v)){
        row.append(button('핀 보기',()=>focus(v)));
        if(map){
          const mark=L.circleMarker([v.lat,v.lng],{radius:9,color:'#fff',weight:3,fillColor:'#145e46',fillOpacity:1}).addTo(layer);
          const label=document.createElement('strong');label.textContent=v.name;
          mark.bindPopup(label);
        }
      }else row.append(button('위치 찾기',()=>lookup(v)));
      row.append(button(validPoint(v)?'핀 수정':'직접 지정',()=>{
        if(!map)return show('지도 연결을 확인해 주세요.');
        pinning=v;focus(v);show(v.name+' 위치를 지도에서 눌러 주세요.');field('map-view').scrollIntoView({block:'nearest'});
      }));
      row.append(button('삭제',()=>{
        if(confirm(v.name+' 기록을 삭제할까요?')){
          pinning=null;choices.replaceChildren();
          if(save(list.filter(item=>item!==v)))show('기록을 삭제했어요.');
        }
      }));
      panel.append(row);
    }
    if(map&&fit){
      if(places.length) map.fitBounds(places.map(v=>[v.lat,v.lng]),{padding:[28,28],maxZoom:15});
      else map.setView([36,127.7],6);
    }
  }
  async function ensureMap(){
    if(map){map.invalidateSize();render(true);return;}
    try{
      loading??=Promise.all([asset(true,'p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='),asset(false,'20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=')]);
      await loading;
      if(map||!dialog.open)return;
      map=L.map('map-view',{scrollWheelZoom:false}).setView([36,127.7],6);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{referrerPolicy:'origin',maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
      layer=L.layerGroup().addTo(map);
      map.on('click',e=>{
        if(!pinning||!validPoint(e.latlng))return;
        const v=pinning;pinning=null;
        if(save(mergeVisits(list,[makeVisit(v,e.latlng)])))show(v.name+' 위치를 기록했어요.');
      });
      render(true);
    }catch{loading=null;show('지도를 불러오지 못했어요. 목록과 네이버 지도 링크는 사용할 수 있어요.');}
  }
  function open(){
    field('map-query').value='';area='전국';
    for(const chip of field('map-areas').children)chip.setAttribute('aria-pressed',String(chip.textContent===area));
    read();dialog.showModal();render();ensureMap();
  }
  async function findPlaces(name,region,address=''){
    const response=await fetch('/api/map-search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,region,address})});
    if(!response.ok)throw new Error();
    return (await response.json()).places.filter(validPoint);
  }
  async function lookup(v){
    const token=current={};pinning=null;choices.replaceChildren();show('인허가 자료에서 같은 상호를 찾고 있어요.');
    try{
      const region=v.region.startsWith('전남광주통합특별시 ')?v.region.split(' ')[1]:v.region.split(' ')[0];
      let candidates=await findPlaces(v.name,region);
      if(region&&!candidates.length&&current===token)candidates=await findPlaces(v.name,'');
      if(current!==token||!list.includes(v))return;
      if(!candidates.length)return show('일치하는 매장이 없어요. 목록에서 직접 지정을 눌러 위치를 표시해 주세요.');
      show('인허가 자료의 후보입니다. 실제 다녀온 지점을 선택해 주세요.');
      for(const place of candidates){
        choices.append(button(place.name+' · '+place.address,()=>{
          const updated=makeVisit({...v,address:place.address||v.address,region:v.region||place.region},place);
          if(!list.includes(v))return;
          if(save(mergeVisits(list.filter(item=>item!==v),[updated]))){
            if(field('name').value.trim()===v.name&&field('address').value.trim()===v.address&&field('region').value.trim()===v.region){
              field('address').value=updated.address;
              field('region').value=updated.region;
            }
            choices.replaceChildren();show(v.name+' 위치를 지정했어요.');focus(updated);
          }
        }));
      }
    }catch{if(token===current)show('위치 검색을 완료하지 못했어요. 목록에서 직접 지정할 수 있어요.');}
  }
  function store(data){
    const point=getPoint(data);
    const v=makeVisit(data,point);
    read();
    const next=mergeVisits(list,[v]);
    const saved=next.find(item=>item.name===v.name&&item.address===v.address&&(v.address||item.region===v.region));
    if(save(next))return saved;
  }
  field('map-open').onclick=open;
  dialog.onclose=()=>{current=null;pinning=null;choices.replaceChildren();show('');};
  field('map-close').onclick=()=>dialog.close();
  field('map-add').onclick=()=>{
    try{
      const data=Object.fromEntries(new FormData(form));
      const v=store(data);if(!v)return;
      open();const entry=list.find(x=>x.name===v.name&&x.address===v.address&&x.region===v.region);
      if(validPoint(entry)){show(v.name+' 기록을 저장했어요.');focus(entry);}
      else if(entry)lookup(entry);
    }catch(e){field('map-feedback').textContent=e.message;}
  };
  field('map-query').oninput=()=>render(true);
  for(const label of ['전국','광주','목포','남악','미지정']){
    const b=button(label,()=>{
      area=label;for(const chip of field('map-areas').children)chip.setAttribute('aria-pressed',String(chip===b));render(true);
    });
    b.setAttribute('aria-pressed',String(area===label));field('map-areas').append(b);
  }
  field('map-backup').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(list)],{type:'application/json'}));
    a.download='youngstreet-visits.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  field('map-import').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      if(f.size>4e6)throw new Error();
      const items=JSON.parse(await f.text());
      if(!Array.isArray(items)||items.length>5000)throw new Error();
      const next=mergeVisits(items.map(v=>makeVisit(v,v)),list);
      if(save(next)){show('기존 기록을 유지하고 백업을 합쳤어요.');render(true);}
    }catch{show('백업 파일을 확인해 주세요.');}
  };
  read();render();
  return async data=>{
    if(!field('map-auto').checked||!clean(data.name))return;
    const saved=store(data);
    field('map-feedback').textContent=saved?('이 브라우저에 저장했어요. '+(validPoint(saved)?'':'지도에서 위치를 지정할 수 있어요.')):'지도 저장 공간을 확인해 주세요.';
    if(!saved?.address||validPoint(saved)||saved.name.length<2)return;
    try{
      const exact=await findPlaces(saved.name,'',saved.address);
      if(exact.length!==1||pinning||choices.childElementCount)return;
      if(!dialog.open)read();
      const entry=list.find(x=>x.name===saved.name&&x.address===saved.address);
      if(entry&&!validPoint(entry)&&save(mergeVisits(list,[makeVisit(entry,exact[0])]))){
        if(dialog.open)render(true);
        if(field('name').value.trim()===entry.name)field('map-feedback').textContent='이 브라우저에 매장 위치까지 저장했어요.';
      }
    }catch{/* The entry remains available for manual placement. */}
  };
}
