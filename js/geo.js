import{land}from'./util.js';
import{_,lang}from'./lang.js';
import{isToll,isMain}from'./tolls.js';
const rad=Math.PI/180;
export const dist=(a,b)=>{const x=(b[0]-a[0])*rad*Math.cos((a[1]+b[1])/2*rad),y=(b[1]-a[1])*rad;return Math.hypot(x,y)*6371};
async function getJSON(url,opt={},ms=60000){
  const a=new AbortController(),t=setTimeout(()=>a.abort(),ms);
  try{
    const r=await fetch(url,{...opt,signal:a.signal}),j=await r.json().catch(()=>null);
    if(!r.ok||!j)throw Object.assign(new Error('http '+r.status),{status:r.status,body:j});
    return j;
  }finally{clearTimeout(t)}
}
export const why=e=>e.status===429?_('Сервіс маршрутів перевантажений. Спробуйте за хвилину.'):e.name==='AbortError'?_('Сервіс не відповів вчасно. Спробуйте ще раз.'):navigator.onLine===false?_('Немає інтернету.'):_('Сервіс не відповідає. Спробуйте ще раз за хвилину.');

/* ---------- cities ---------- */
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/ґ/g,'г').replace(/[іїыйи]/g,'и').replace(/[єёэ]/g,'е').replace(/[ьъ'’ʼ]/g,'').replace(/[- ]+/g,' ').replace(/(ив|ев|ов)$/,'ив').trim();
const cities=fetch('cities.txt').then(r=>r.text()).then(t=>t.trim().split('\n').map(l=>{const[n,cc,lat,lon,a]=l.split('|'),al=a?a.split(','):[];return{n,cc,lat:+lat,lon:+lon,al,keys:[n,...al].map(norm)}})).catch(()=>[]);
export async function find(q){
  const k=norm(q),raw=k.replace(/ив$/,''),a=[],b=[];if(k.length<2)return[];
  for(const c of await cities){
    if(c.keys.includes(k))a.push(c);
    else if(c.keys.some(x=>x.startsWith(k)||raw.length>3&&x.startsWith(raw)))b.push(c);
  }
  const l=a.concat(b).slice(0,6).map(c=>{const label=nameOf(c),alt=lang==='en'?c.al[0]:c.n;return{label,sub:(alt&&alt!==label?alt+', ':'')+land(c.cc),lat:c.lat,lon:c.lon}});
  if(l.length)return l;
  const j=await getJSON('https://photon.komoot.io/api/?limit=6&q='+encodeURIComponent(q),{},15000),seen=new Set();
  return j.features.map(f=>{const p=f.properties,label=p.name||[p.street,p.housenumber].filter(Boolean).join(' ');
    return{label,sub:[p.city,p.state,p.country].filter(Boolean).join(', '),lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]}})
    .filter(x=>x.label&&!seen.has(x.label+x.sub)&&seen.add(x.label+x.sub));
}
const nameOf=c=>lang==='en'?c.n:c.al[0]||c.n;
// City name in the current interface language for a stop saved earlier
export async function rename(stops){
  const l=await cities;let n=0;
  for(const s of stops){const c=s&&l.find(c=>c.lat===s.lat&&c.lon===s.lon);if(c&&nameOf(c)!==s.label){s.label=nameOf(c);n++}}
  return n>0;
}
export async function nearCity(lat,lon){
  let m=1e9,k;for(const c of await cities){if(Math.abs(c.lat-lat)>1||Math.abs(c.lon-lon)>1.5)continue;const d=dist([lon,lat],[c.lon,c.lat]);if(d<m){m=d;k=c}}
  const n=k&&nameOf(k);return!k?`${lat.toFixed(3)}, ${lon.toFixed(3)}`:m<4?n:`${n}, ${Math.round(m)} ${_('км від центру')}`;
}

/* ---------- route ---------- */
const post=(path,b)=>getJSON('https://valhalla1.openstreetmap.de/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':'truck-route-calculator'},body:JSON.stringify(b)});
function decode(s){
  const out=[];let i=0,la=0,lo=0;
  const next=()=>{let r=0,sh=0,b;do{b=s.charCodeAt(i++)-63;r|=(b&31)<<sh;sh+=5}while(b>=32);return r&1?~(r>>1):r>>1};
  while(i<s.length){la+=next();lo+=next();out.push([lo/1e6,la/1e6])}
  return out;
}
function encode(pts){
  let la=0,lo=0,s='';
  const put=v=>{v=v<0?~(v<<1):v<<1;while(v>=32){s+=String.fromCharCode((32|v&31)+63);v>>=5}s+=String.fromCharCode(v+63)};
  for(const p of pts){const y=Math.round(p[1]*1e6),x=Math.round(p[0]*1e6);put(y-la);put(x-lo);la=y;lo=x}
  return s;
}
// Walks the route road by road: country, road number, tolls, border crossings
async function trace(s,costing_options,base,cuts){
  const out=[],d=[0];for(let i=1;i<s.length;i++)d.push(d[i-1]+dist(s[i-1],s[i]));
  // The service takes up to 16000 points and 1000 km, so a long route is split at its turns
  const fits=(i,k)=>k-i<12000&&d[k]-d[i]<900;
  for(let i=0,end;i<s.length-1;i=end){
    end=fits(i,s.length-1)?s.length-1:cuts.filter(c=>c>i&&fits(i,c)).pop();if(!end)throw Error('trace');
    const j=await post('trace_attributes',{encoded_polyline:encode(s.slice(i,end+1)),shape_match:'edge_walk',costing:'truck',costing_options,
      filters:{action:'include',attributes:['edge.toll','edge.names','edge.road_class','edge.begin_shape_index','edge.end_shape_index','node.type','node.admin_index','admin.country_code']}});
    for(const e of j.edges)out.push({a:base+i+e.begin_shape_index,b:base+i+e.end_shape_index,toll:!!e.toll,road:e.road_class,names:e.names||[],cc:j.admins?.[e.end_node?.admin_index]?.country_code,type:e.end_node?.type});
  }
  return out;
}
async function analyse(trip,opt){
  const pts=[],edges=[];let traced=true;
  for(const leg of trip.legs){
    const base=pts.length,s=decode(leg.shape);for(const p of s)pts.push(p);
    try{for(const e of await trace(s,opt,base,leg.maneuvers.map(m=>m.begin_shape_index)))edges.push(e)}catch{traced=false}
  }
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+dist(pts[i-1],pts[i]));
  const by={},runs=[],marks=[];let cc='';
  for(const e of edges){
    if(e.cc&&e.cc!==cc){if(cc)marks.push({k:'border',at:pts[e.a],km:cum[e.a],t:`${land(cc)} → ${land(e.cc)}`});cc=e.cc}
    const l=cum[e.b]-cum[e.a],toll=isToll(cc,e),x=by[cc]??={km:0,main:0,other:0};
    x.km+=l;
    if(toll){x[isMain(e)?'main':'other']+=l;const r=runs.at(-1);if(r&&cum[e.a]-cum[r[1]]<2)r[1]=e.b;else runs.push([e.a,e.b])}
    if(e.type==='toll_booth'&&!marks.some(m=>m.k==='toll'&&cum[e.b]-m.km<1))marks.push({k:'toll',at:pts[e.b],km:cum[e.b],t:_('Пункт оплати проїзду')});
  }
  return{pts,cum,by,runs,marks,traced,km:trip.summary.length,sec:trip.summary.time};
}
// The service refuses routes over 1500 km in a straight line, counted along all stops
const MAX=1450,xy=s=>[s.lon,s.lat],gap=(a,b)=>dist(xy(a),xy(b)),noWay=e=>e.status===400;
const RADII=[0,3000,15000]; // a stop may be off the roads open to trucks, so the search area grows
async function direct(stops,options,alternates){
  for(const r of RADII)try{
    const j=await post('route',{locations:stops.map(s=>({lat:s.lat,lon:s.lon,type:'break',...(r?{radius:r}:{})})),costing:'truck',costing_options:options,units:'kilometers',...(alternates&&stops.length===2?{alternates}:{})});
    return{trips:[j.trip,...(j.alternates||[]).map(a=>a.trip)],outskirts:r>0};
  }catch(e){if(!noWay(e)||e.body?.error_code===154||r===RADII.at(-1))throw e}
}
const join=l=>({trips:[{legs:l.flatMap(x=>x.trips[0].legs),summary:{length:l.reduce((s,x)=>s+x.trips[0].summary.length,0),time:l.reduce((s,x)=>s+x.trips[0].summary.time,0)}}],outskirts:l.some(x=>x.outskirts)});
// Big cities on the way that can split a long leg in two
async function hubs(a,b){
  const D=gap(a,b),out=[];
  for(const c of await cities){ // sorted by population
    const x=gap(a,c),y=gap(c,b);
    if(['RU','BY'].includes(c.cc)||x>1400||x<Math.min(500,D*.25)||(D<2600&&y>1400)||x+y>D*1.07||out.some(o=>gap(o,c)<200))continue;
    if(out.push(c)===(D<2600?4:2))break; // very long legs are split again, so fewer tries
  }
  return out;
}
// Point of the route at a given distance from its start (from its end if negative)
function pointAt(trip,km){
  const p=trip.legs.flatMap(l=>decode(l.shape));if(km<0){p.reverse();km=-km}
  let d=0,i=1;while(i<p.length-1&&(d+=dist(p[i-1],p[i]))<km)i++;
  return{lon:p[i][0],lat:p[i][1]};
}
// One leg of any length: up to `n` ways through different cities, fastest first
async function leg(a,b,options,n){
  if(gap(a,b)<=MAX)return[await direct([a,b],options)];
  const l=[];let err;
  for(const c of await hubs(a,b))try{
    const[x,[y]]=await Promise.all([direct([a,c],options),leg(c,b,options,1)]);l.push({x,y,t:x.trips[0].summary.time+y.trips[0].summary.time});
  }catch(e){if(!noWay(e))throw e;if(err&&!l.length)throw e;err=e}
  if(!l.length)throw err||Object.assign(Error('far'),{status:400});
  l.sort((p,q)=>p.t-q.t);
  const out=[];
  for(const{x,y}of l.slice(0,n)){
    // The city only shows the direction: pass it by without driving into the centre
    try{
      const p=pointAt(x.trips[0],-Math.min(80,x.trips[0].summary.length/3)),q=pointAt(y.trips[0],Math.min(80,y.trips[0].summary.length/3));
      const[h,m,[t]]=await Promise.all([direct([a,p],options),direct([p,q],options),leg(q,b,options,1)]),s=join([h,m,t]),w=join([x,y]);
      out.push(s.trips[0].summary.time<w.trips[0].summary.time?s:w);
    }catch(e){if(!noWay(e))throw e;out.push(join([x,y]))}
  }
  return out;
}
async function ways(stops,options,n){
  const legs=stops.slice(1).map((s,i)=>[stops[i],s]);
  if(legs.reduce((s,l)=>s+gap(...l),0)<=MAX)return[await direct(stops,options,n-1)];
  if(legs.length===1)return leg(...legs[0],options,n);
  const l=[];for(const[a,b]of legs)l.push((await leg(a,b,options,1))[0]);
  return[join(l)];
}
// Says what exactly stops the truck: a size limit or a pair of stops
async function blame(stops,opt){
  for(let i=1;i<stops.length;i++){
    if(stops.length===2&&gap(...stops)>MAX)return{pair:stops}; // too many requests to look further
    const pair=[stops[i-1],stops[i]],ok=async o=>{try{await leg(...pair,{truck:{...opt.truck,...o}},1);return true}catch(e){if(!noWay(e))throw e;return false}};
    if(await ok({}))continue;
    for(const[k,v]of[['height',3],['weight',12],['length',8]])if(opt.truck[k]>v&&await ok({[k]:v}))return{pair,limit:k};
    return{pair};
  }
}
export async function routes(stops,car,mode){
  const opt=x=>({truck:{height:car.height,weight:car.weight,length:car.length,axle_count:car.axles,...x}});
  const F={use_tolls:.5},E={use_tolls:0},raw=[];
  try{for(const w of await ways(stops,opt(F),mode==='fast'?1:2))for(const t of w.trips)raw.push([t,F,w.outskirts])}
  catch(e){if(noWay(e))e.blame=await blame(stops,opt(F)).catch(()=>null);throw e}
  const far=stops.slice(1).reduce((s,x,i)=>s+gap(stops[i],x),0)>MAX;
  if(mode!=='fast'&&!far)try{const w=(await ways(stops,opt(E),1))[0];raw.push([w.trips[0],E,w.outskirts])}catch{}
  const out=[];
  for(const[t,x,outskirts]of raw){
    if(out.some(o=>Math.abs(o.km-t.summary.length)<2&&Math.abs(o.sec-t.summary.time)<240))continue; // same way
    out.push({...await analyse(t,opt(x)),outskirts});
  }
  return out;
}

/* ---------- markers along the route ---------- */
function segDist(p,a,b){
  const k=Math.cos(p[1]*rad),ax=(a[0]-p[0])*k,ay=a[1]-p[1],dx=(b[0]-a[0])*k,dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l)):0;
  return Math.hypot(ax+t*dx,ay+t*dy)*rad*6371;
}
function simplify(pts,tol){
  const keep=new Uint8Array(pts.length);keep[0]=keep[pts.length-1]=1;const st=[[0,pts.length-1]];
  while(st.length){const[a,b]=st.pop();let m=0,k=-1;for(let i=a+1;i<b;i++){const d=segDist(pts[i],pts[a],pts[b]);if(d>m){m=d;k=i}}if(m>tol){keep[k]=1;st.push([a,k],[k,b])}}
  return pts.filter((_,i)=>keep[i]);
}
export async function places(r,car){
  const line=simplify(r.pts,.15).map(p=>p[1].toFixed(4)+','+p[0].toFixed(4)).join(','),a=m=>`(around:${m},${line})`,hgv='[hgv~"^(yes|designated|only)$"]';
  const q=`[out:json][timeout:90];(nwr[government=customs]${a(3000)};nwr[amenity=parking]${hgv}${a(1500)};nwr[amenity=fuel]${hgv}${a(1500)};nwr[amenity=fuel]["fuel:HGV_diesel"=yes]${a(1500)};);out center tags;way[highway][~"^(maxheight|maxweight)$"~"^[0-9]"]${a(200)};out center tags;`;
  const j=await getJSON('https://overpass.private.coffee/api/interpreter',{method:'POST',body:new URLSearchParams({data:q})},100000);
  if(!j.elements||j.remark)throw Error('places');
  const out=[];
  for(const e of j.elements){
    const g=e.tags||{},at=e.center?[e.center.lon,e.center.lat]:[e.lon,e.lat],name=g['name:uk']||g.name||g.operator||g.brand;let k,t;
    if(g.government==='customs'){k='customs';t=name||_('Митниця')}
    else if(g.amenity==='parking'){k='parking';t=name||_('Стоянка для вантажівок')}
    else if(g.amenity==='fuel'){k='fuel';t=name||_('Заправка для вантажівок')}
    else{
      const h=parseFloat(g.maxheight),w=parseFloat(g.maxweight),x=[];
      if(h&&h<=car.height+.3)x.push(`${_('висота до')} ${h} ${_('м')}`);if(w&&w<car.weight)x.push(`${_('маса до')} ${w} ${_('т')}`);
      if(!x.length)continue;k='limit';t=`${_('Обмеження:')} `+x.join(', ');
    }
    let m=1e9,i=0;
    for(let n=1;n<r.pts.length;n++){const c=r.pts[n];if(Math.abs(c[1]-at[1])>.1||Math.abs(c[0]-at[0])>.2)continue;const d=segDist(at,r.pts[n-1],c);if(d<m){m=d;i=n}}
    if(m>(k==='limit'?.03:3.2)||out.some(o=>o.k===k&&dist(o.at,at)<(k==='customs'?1:.3)))continue;
    out.push({k,at,km:r.cum[i],t});
  }
  return out.sort((a,b)=>a.km-b.km);
}
