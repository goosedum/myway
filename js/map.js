import{$,esc,fmt}from'./util.js';
import{_,lang}from'./lang.js';
import{TRUCK}from'./truck.js';
export const KINDS={toll:{n:_('Платні дороги'),c:'#c2185b'},border:{n:_('Кордони'),c:'#1d4ed8'},customs:{n:_('Митниці'),c:'#6d28d9'},parking:{n:_('Стоянки для вантажівок'),c:'#0e7490'},fuel:{n:_('Заправки для вантажівок'),c:'#a16207'},limit:{n:_('Обмеження висоти й маси'),c:'#b91c1c'}};
const on=Object.fromEntries(Object.keys(KINDS).map(k=>[k,true]));
let map,ready=false,ends=[],pins=[],popup,cb,last=null,lastMarks=[],lastStops=[],lines=0;
$('layers').lastElementChild.innerHTML=Object.entries(KINDS).map(([k,v])=>`<label><input type="checkbox" id="ly-${k}" data-k="${k}" checked><i style="background:${v.c}"></i>${v.n}</label>`).join('')+`<label id="ly-gps" hidden><input type="checkbox" data-k="gps" checked><span class="gpsicon">${TRUCK}</span>${_('Мої фури зараз')}</label><p class="mut" id="lnote"></p>`;
on.gps=true;
$('layers').onchange=e=>{on[e.target.dataset.k]=e.target.checked;if(e.target.dataset.k==='gps')return drawFleet();marks(lastMarks);tolls()};
export const note=t=>$('lnote').textContent=t;
const broken=t=>{const p=document.createElement('p');p.className='none';p.textContent=t;$('map').replaceChildren(p)};
export function start(c){
  cb=c;
  if(!window.maplibregl)return broken(_('Карта не завантажилась. Оновіть сторінку. Розрахунок працює і без карти.'));
  try{map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/positron',center:[24,50.3],zoom:4.3,attributionControl:{compact:false},dragRotate:false,pitchWithRotate:false})}
  catch{map=null;return broken(_('Браузер не може показати карту: увімкніть апаратне прискорення (WebGL) у його налаштуваннях. Розрахунок працює і без карти.'))}
  map.addControl(new maplibregl.NavigationControl({showCompass:false}));
  map.touchZoomRotate.disableRotation();
  let bad=0;map.on('error',()=>{if(!ready&&++bad===1)setTimeout(()=>{if(!ready)$('hint').textContent=_('Карта ще не завантажилась. Перевірте інтернет і оновіть сторінку.')},4000)});
  // The chosen route can be dragged onto another road
  const grab=e=>last&&ready&&e.originalEvent.target===map.getCanvas()&&map.getLayer('r'+last[1])&&map.queryRenderedFeatures([[e.point.x-6,e.point.y-6],[e.point.x+6,e.point.y+6]],{layers:['r'+last[1]]}).length>0;
  let from=null,ghost=null;
  map.on('mousedown',e=>{if(e.originalEvent.button===0&&grab(e)){e.preventDefault();from=e}});
  map.on('mousemove',e=>{
    if(!from){const g=grab(e),c=map.getCanvas();c.style.cursor=g?'grab':'';c.title=g?_('Лінію маршруту на карті можна перетягнути мишею на іншу дорогу.'):'';return}
    if(!ghost&&e.point.dist(from.point)<6)return;
    if(!ghost){const b=document.createElement('i');b.className='ghost';ghost=new maplibregl.Marker({element:b}).setLngLat(e.lngLat).addTo(map);popup?.remove()}
    ghost.setLngLat(e.lngLat);
  });
  addEventListener('mouseup',e=>{
    if(!from)return;const a=from.lngLat,g=ghost;from=ghost=null;if(!g)return;
    const p=g.getLngLat();g.remove();cb.via(p.lat,p.lng,[a.lng,a.lat]);
  });
  map.on('click',e=>{if(e.originalEvent.detail<2&&!e.originalEvent.target.closest('button'))cb.click(e.lngLat.lat,e.lngLat.lng)});
  map.on('style.load',()=>{
    for(const l of map.getStyle().layers)if(l.type==='symbol'&&JSON.stringify(l.layout?.['text-field']||'').includes('name'))map.setLayoutProperty(l.id,'text-field',['coalesce',['get','name:'+lang],['get','name']]);
    if(map.getLayer('water'))map.setPaintProperty('water','fill-color','#c9dfe8');
    if(map.getLayer('background'))map.setPaintProperty('background','background-color','#f7f7f4');
    ready=true;if(last)draw(...last,true);
  });
  map.on('zoomend',drawFleet);
  stops(lastStops);marks(lastMarks);drawFleet();
}
export const say=html=>{if(last)last[2]=html;popup?.setHTML(html)};
export const resize=()=>map?.resize();
export function stops(l){
  lastStops=l;if(!map)return;
  ends.forEach(m=>m.remove());ends=[];
  l.forEach((s,i)=>{if(!s)return;const b=document.createElement('button');b.type='button';b.className='mk'+(i?'':' a');b.textContent=String.fromCharCode(65+i);b.setAttribute('aria-label',s.label);b.title=s.label;
    const m=new maplibregl.Marker({element:b,draggable:true}).setLngLat([s.lon,s.lat]).addTo(map);m.on('dragend',()=>{const p=m.getLngLat();cb.drag(i,p.lat,p.lng)});ends.push(m)});
  if(!last){const k=l.filter(Boolean);if(k.length===1)map.easeTo({center:[k[0].lon,k[0].lat],zoom:Math.max(map.getZoom(),5.5)});else if(k.length>1){const b=new maplibregl.LngLatBounds();k.forEach(s=>b.extend([s.lon,s.lat]));map.fitBounds(b,{padding:90,maxZoom:9})}}
}
export function marks(l){
  lastMarks=l;if(!map)return;pins.forEach(m=>m.remove());pins=[];
  for(const p of l){if(!on[p.k])continue;const b=document.createElement('button');b.type='button';b.className='pin';b.style.background=KINDS[p.k].c;b.setAttribute('aria-label',p.t);if(p.plain){b.classList.add('plain');b.style.color=KINDS[p.k].c}
    pins.push(new maplibregl.Marker({element:b}).setLngLat(p.at).setPopup(new maplibregl.Popup({offset:10}).setHTML(`${esc(p.t)}<br><span class="mut">${p.plain?'':KINDS[p.k].n+', '}${fmt(p.km)} ${_('км від початку')}</span>`)).addTo(map))}
}
/* The user's trucks: {id, name, at, course, kind, text}. Those that would cover each other share one mark with all the names */
let fleet=[],carts=[],card=null,shownId=null,single=false;
const inside=g=>g.map(u=>`<p><b>${esc(u.name)}</b><br>${esc(u.text)}</p>`).join('');
function drawFleet(){
  if(!map)return;carts.forEach(m=>m.remove());carts=[];const groups=[];
  if(on.gps)for(const u of fleet){const p=map.project(u.at),g=groups.find(g=>Math.abs(g.p.x-p.x)<100&&Math.abs(g.p.y-p.y)<36);g?g.push(u):groups.push(Object.assign([u],{p}))}
  for(const g of groups){
    const b=document.createElement('button'),k=['go','stand','old'].find(k=>g.some(u=>u.kind===k)),one=g.length===1&&k==='go';
    b.type='button';b.className='cart '+k;
    // A moving truck looks the way it goes, and the arrow shows the exact direction
    b.innerHTML=`<i${one&&g[0].course%360<180?' class="right"':''}>${TRUCK}${one?`<em><svg viewBox="0 0 12 12" style="transform:rotate(${Math.round(g[0].course)}deg)"><path d="M6 1 10 11 6 8.500 2 11z"/></svg></em>`:g.length>1?`<em>${g.length}</em>`:''}</i><span>${g.map(u=>esc(u.name)).join('<br>')}</span>`;
    b.setAttribute('aria-label',g.map(u=>`${u.name}: ${u.text}`).join('. '));b.onclick=()=>setTimeout(openCard,0,g); // later than the map gets the same click, which closes the cards
    carts.push(new maplibregl.Marker({element:b,anchor:'left',offset:[-26,0]}).setLngLat(g[0].at).addTo(map));
  }
  const g=shownId!=null&&groups.find(g=>g.some(u=>u.id===shownId));if(g)card.setLngLat(g[0].at).setHTML(inside(g));else card?.remove();
}
function openCard(g){
  card?.remove();card=new maplibregl.Popup({offset:20,className:'cartcard'}).setLngLat(g[0].at).setHTML(inside(g)).addTo(map);
  shownId=g[0].id;card.on('close',()=>shownId=null);
}
// `only`: this is the truck of the opened trip, so the map must show it together with the route, and nothing may cover it
export function trucks(l,known,only){fleet=l;single=only;$('ly-gps').hidden=!known;drawFleet()}
export function look(id){
  const u=fleet.find(u=>u.id===id);if(!u||!map)return;
  if(!on.gps)on.gps=$('ly-gps').firstElementChild.checked=true;
  map.jumpTo({center:u.at,zoom:Math.max(map.getZoom(),13)});drawFleet();openCard([u]);
}
const geo=c=>({type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:c}});
export function clear(){
  last=null;popup?.remove();marks([]);if(!ready)return;
  for(const id of['tolls',...Array.from({length:lines},(_,i)=>['r'+i,'c'+i]).flat()]){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id)}lines=0;
}
function tolls(){if(ready&&map.getLayer('tolls'))map.setLayoutProperty('tolls','visibility',on.toll?'visible':'none')}
export function draw(vs,sel,html,fit,redo){
  const keep=lastMarks;if(!redo)clear();last=[vs,sel,html,fit];if(!redo)lastMarks=keep;if(!ready)return;
  const add=(id,c,w,color,op=1,dash)=>{map.addSource(id,{type:'geojson',data:geo(c)});map.addLayer({id,type:'line',source:id,layout:{'line-join':'round','line-cap':dash?'butt':'round'},paint:{'line-color':color,'line-width':w,'line-opacity':op,...(dash?{'line-dasharray':dash}:{})}})};
  lines=vs.length;
  for(const i of[...vs.keys()].sort((a,b)=>(a===sel)-(b===sel))){add('c'+i,[vs[i].pts],i===sel?9:7,'#fff');add('r'+i,[vs[i].pts],i===sel?6:4,vs[i].color,i===sel?1:.75)}
  const v=vs[sel];add('tolls',v.runs.map(([a,b])=>v.pts.slice(a,b+1)),3,KINDS.toll.c,1,[2,1.2]);tolls();
  const mid=v.pts[Math.max(0,v.cum.findIndex(x=>x>=v.cum.at(-1)/2))];
  popup=null;if(!single)popup=new maplibregl.Popup({closeOnClick:false,focusAfterOpen:false}).setLngLat(mid).setHTML(html).addTo(map);
  if(fit){const b=new maplibregl.LngLatBounds();vs.forEach(x=>x.pts.forEach(p=>b.extend(p)));if(single)fleet.forEach(u=>b.extend(u.at));const h=$('map').clientHeight;map.fitBounds(b,{padding:{top:64,left:50,right:60,bottom:Math.min(h*.6,$('variants').offsetHeight+34)},duration:0})}
}
