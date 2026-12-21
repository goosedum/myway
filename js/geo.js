import{land,fmt}from'./util.js';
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
  for(const s of stops)if(s&&/, \d+ (км від центру|km from the centre)$/.test(s.label)){const l=await nearCity(s.lat,s.lon);if(l!==s.label){s.label=l;n++}}
  return n>0;
}
export async function nearCity(lat,lon){
  let m=1e9,k;for(const c of await cities){if(Math.abs(c.lat-lat)>1||Math.abs(c.lon-lon)>1.5)continue;const d=dist([lon,lat],[c.lon,c.lat]);if(d<m){m=d;k=c}}
  const n=k&&nameOf(k);return!k?`${lat.toFixed(3)}, ${lon.toFixed(3)}`:m<4?n:`${n}, ${Math.round(m)} ${_('км від центру')}`;
}

/* ---------- route ---------- */
// The service lets trucks go faster than 80 km/h, the usual limit for them in Europe. Its own `top_speed`
// setting makes it avoid motorways, so the time is corrected here, for each section of the way.
const SPEED=80;
function limit(t){
  for(const l of t.legs){for(const m of l.maneuvers)m.time=Math.max(m.time,m.length/SPEED*3600);l.summary.time=l.maneuvers.reduce((s,m)=>s+m.time,0)}
  t.summary.time=t.legs.reduce((s,l)=>s+l.summary.time,0);
}
const post=async(path,b)=>{
  const j=await ask(path,b);
  if(path==='route'&&b.costing==='truck')for(const t of[j.trip,...(j.alternates||[]).map(a=>a.trip)])limit(t);
  return j;
};
// Up to 4 requests at once; if the service asks to slow down, wait a second and try again
let active=0;const queue=[];
async function ask(path,b){
  if(active>=4)await new Promise(go=>queue.push(go));else active++;
  try{for(let k=0;;k++)try{return await send(path,b)}catch(e){if(e.status!==429||k>2)throw e;await new Promise(go=>setTimeout(go,1100*(k+1)))}}
  finally{if(queue.length)queue.shift()();else active--}
}
const send=(path,b)=>getJSON('https://valhalla1.openstreetmap.de/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':'truck-route-calculator'},body:JSON.stringify(b)});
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
async function trace(s,costing_options,base,cuts,led){
  const out=[],d=[0];for(let i=1;i<s.length;i++)d.push(d[i-1]+dist(s[i-1],s[i]));
  // The service takes up to 16000 points and 1000 km, so a long route is split at its turns
  const fits=(i,k)=>k-i<12000&&d[k]-d[i]<900;
  const parts=[];
  for(let i=0,end;i<s.length-1;i=end){
    end=fits(i,s.length-1)?s.length-1:cuts.filter(c=>c>i&&fits(i,c)).pop();if(!end)throw Error('trace');
    parts.push([i,end]);
  }
  for(const l of await Promise.all(parts.map(async([i,end])=>{
    const found=[];
    const match=(from,to,shape_match)=>post('trace_attributes',{encoded_polyline:encode(s.slice(from,to+1)),shape_match,costing:'truck',costing_options,
      filters:{action:'include',attributes:[...(shape_match==='edge_walk'?[]:['shape']),'edge.toll','edge.names','edge.road_class','edge.begin_shape_index','edge.end_shape_index','node.type','node.admin_index','admin.country_code']}});
    const put=(i,j)=>{for(const e of j.edges)found.push({a:base+Math.min(i+e.begin_shape_index,s.length-1),b:base+Math.min(i+e.end_shape_index,s.length-1),toll:!!e.toll,road:e.road_class,names:e.names||[],cc:j.admins?.[e.end_node?.admin_index]?.country_code,type:e.end_node?.type})};
    try{if(led)throw{status:400};put(i,await match(i,end,'edge_walk'))}
    catch(e){
      if(!noWay(e))throw e;
      // A way led along points cannot always be walked exactly; the looser match takes up to 200 km at once
      const cut=[i];for(let k=i+1;k<=end;k++)if(k===end||d[k]-d[cut.at(-1)]>170)cut.push(k);
      const l=await Promise.all(cut.slice(1).map((k,n)=>match(cut[n],k,'map_snap')));l.forEach((j,n)=>{
        // Here the points are numbered along the matched line, so find ours at the same distance
        const p=decode(j.shape),m=[0];for(let k=1;k<p.length;k++)m.push(m[k-1]+dist(p[k-1],p[k]));
        const a=cut[n],b=cut[n+1],f=(d[b]-d[a])/(m.at(-1)||1);let k=a;const own=x=>{while(k<b&&d[k]-d[a]<m[x]*f-.001)k++;return k-a};
        for(const e of j.edges){e.begin_shape_index=own(e.begin_shape_index);e.end_shape_index=own(e.end_shape_index)}
        put(a,j);
      });
    }
    return found;
  })))for(const e of l)out.push(e);
  return out;
}
async function analyse(trip,opt){
  const pts=[],edges=[];let traced=true;
  const legs=await Promise.all(trip.legs.map(leg=>{
    const base=pts.length,s=decode(leg.shape);for(const p of s)pts.push(p);
    return trace(s,opt,base,leg.maneuvers.map(m=>m.begin_shape_index),leg.led).catch(()=>null);
  }));
  for(const l of legs)if(l)for(const e of l)edges.push(e);else traced=false;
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
// On long distances the service looks only at major roads and can miss a shorter way (Lviv - Odesa went
// through Zhytomyr instead of Vinnytsia). So the ways found for a car are tried for the truck as well:
// the truck is led along points of the car route, and the results are compared.
async function along(shape,a,b,options){
  const pts=[a],d=[0];for(let i=1;i<shape.length;i++)d.push(d[i-1]+dist(shape[i-1],shape[i]));
  const all=d.at(-1),n=Math.max(1,Math.min(23,Math.round(all/70)));
  for(let k=1,i=0;k<=n;k++){while(d[i]<all*k/(n+1))i++;pts.push({lon:shape[i][0],lat:shape[i][1]})}
  pts.push(b);
  const parts=[];for(let i=0;i<pts.length-1;i+=8)parts.push(pts.slice(i,i+9)); // the service takes up to 10 points at once
  return join(await Promise.all(parts.map(async p=>({trips:[(await post('route',{locations:p.map((s,i)=>({lat:s.lat,lon:s.lon,type:i&&i<p.length-1?'through':'break'})),costing:'truck',costing_options:options,units:'kilometers'})).trip],outskirts:false}))).then(l=>{for(const x of l)for(const g of x.trips[0].legs)g.led=true;return l}));
}
const secs=w=>w.trips[0].summary.time,kms=w=>w.trips[0].summary.length;
let onFirst=()=>{}; // shows a way as soon as one is known, while the others are still being compared
async function best(a,b,options){
  const car=gap(a,b)<100?null:post('route',{locations:[a,b].map(s=>({lat:s.lat,lon:s.lon,radius:1000})),costing:'auto',units:'kilometers',alternates:1}).catch(()=>null);
  const d=await direct([a,b],options,2);onFirst(d.trips[0]);
  const c=await car,l=d.trips.map(t=>({trips:[t],outskirts:d.outskirts}));
  // Where the city centre is closed to trucks, the ends are moved as in the direct answer
  const p=decode(d.trips[0].legs[0].shape),end=(s,q)=>d.outskirts?{lon:q[0],lat:q[1]}:s;
  const other=c?[c.trip,...(c.alternates||[]).map(x=>x.trip)].filter(t=>!l.some(w=>Math.abs(kms(w)-t.summary.length)<2)):[];
  for(const w of await Promise.all(other.map(t=>along(decode(t.legs[0].shape),end(a,p[0]),end(b,p.at(-1)),options).catch(e=>{if(!noWay(e))throw e}))))if(w)l.push({...w,outskirts:d.outskirts});
  l.sort((p,q)=>secs(p)-secs(q));
  return l.filter((w,i)=>!l.slice(0,i).some(o=>kms(o)<=kms(w)*1.01)||i<2&&secs(w)<secs(l[0])*1.15);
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
  if(gap(a,b)<=MAX)return n>1?best(a,b,options):[(await best(a,b,options))[0]];
  const l=[];let err;
  await Promise.all((await hubs(a,b)).map(async c=>{try{
    const[x,[y]]=await Promise.all([direct([a,c],options),gap(c,b)<=MAX?[await direct([c,b],options)]:leg(c,b,options,1)]);l.push({x,y,t:x.trips[0].summary.time+y.trips[0].summary.time});
  }catch(e){if(!noWay(e))throw e;err=e}}));
  if(!l.length)throw err||Object.assign(Error('far'),{status:400});
  l.sort((p,q)=>p.t-q.t);onFirst(join([l[0].x,l[0].y]).trips[0]);
  return Promise.all(l.slice(0,n).map(async({x,y},i)=>{
    // The fastest way is searched for in detail, the second one only roughly, to save time
    const part=async(p,q)=>i&&gap(p,q)<=MAX?direct([p,q],options):(await leg(p,q,options,1))[0];
    // The city only shows the direction: pass it by without driving into the centre
    try{
      const p=pointAt(x.trips[0],-Math.min(80,x.trips[0].summary.length/3)),q=pointAt(y.trips[0],Math.min(80,y.trips[0].summary.length/3));
      const[h,m,t]=await Promise.all([part(a,p),part(p,q),part(q,b)]),s=join([h,m,t]),w=join([x,y]);
      return s.trips[0].summary.time<w.trips[0].summary.time?s:w;
    }catch(e){if(!noWay(e))throw e;return join([x,y])}
  }));
}
async function ways(stops,options,n){
  if(stops.length===2)return leg(...stops,options,n);
  return[join((await Promise.all(stops.slice(1).map((s,i)=>leg(stops[i],s,options,1)))).map(l=>l[0]))];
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
// Routes already calculated are kept in the browser for a week. Raise VERSION when their contents change
const VERSION=1,WEEK=6048e5,STORE='myway-routes';
async function recall(key){
  try{const c=await caches.open(STORE),r=await c.match(key);if(!r)return;const j=await r.json();if(Date.now()-j.at<WEEK)return j.out;c.delete(key)}catch{}
}
async function remember(key,out){
  try{const c=await caches.open(STORE);await c.put(key,new Response(JSON.stringify({at:Date.now(),out})));const k=await c.keys();for(const x of k.slice(0,-30))c.delete(x)}catch{}
}
export async function routes(stops,car,mode,first=()=>{}){
  const key='route?'+encodeURIComponent(JSON.stringify([VERSION,lang,mode==='fast',stops.map(s=>[s.lat,s.lon]),car.height,car.weight,car.length,car.axles])),old=await recall(key);
  if(old)return old;
  const opt=x=>({truck:{height:car.height,weight:car.weight,length:car.length,axle_count:car.axles,...x}});
  const F={use_tolls:.5},E={use_tolls:0},raw=[];let free=null,shown=false;
  const far=stops.slice(1).reduce((s,x,i)=>s+gap(stops[i],x),0)>MAX;
  if(mode!=='fast'&&!far)free=direct(stops,opt(E)).catch(()=>null);
  onFirst=t=>{
    if(shown||stops.length>2)return;const pts=[].concat(...t.legs.map(l=>decode(l.shape)));
    if(dist(pts[0],xy(stops[0]))>25||dist(pts.at(-1),xy(stops[1]))>25)return; // only a part of a long trip
    shown=true;const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+dist(pts[i-1],pts[i]));
    first({pts,cum,runs:[],km:t.summary.length,sec:t.summary.time});
  };
  try{for(const w of await ways(stops,opt(F),mode==='fast'?1:2))for(const t of w.trips)raw.push([t,F,w.outskirts])}
  catch(e){if(noWay(e))e.blame=await blame(stops,opt(F)).catch(()=>null);throw e}
  finally{onFirst=()=>{}}
  const w=await free;if(w)raw.push([w.trips[0],E,w.outskirts]);
  const use=[];
  for(const x of raw){
    const t=x[0].summary;
    if(raw.some(([o])=>o!==x[0]&&o.summary.time*1.3<t.time))continue; // too slow to be useful
    if(use.some(([o])=>Math.abs(o.summary.length-t.length)<2&&Math.abs(o.summary.time-t.time)<240))continue; // same way
    use.push(x);
  }
  const out=await Promise.all(use.map(async([t,x,outskirts])=>({...await analyse(t,opt(x)),outskirts})));
  if(out.every(v=>v.traced))remember(key,out);
  return out;
}

/* ---------- markers along the route ---------- */
export function segDist(p,a,b){
  const k=Math.cos(p[1]*rad),ax=(a[0]-p[0])*k,ay=a[1]-p[1],dx=(b[0]-a[0])*k,dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l)):0;
  return Math.hypot(ax+t*dx,ay+t*dy)*rad*6371;
}
// Truck places and limits come with the site: data/places is rebuilt monthly by .github/workflows/places.yml
const cells=new Map(),getCell=k=>{if(!cells.has(k))cells.set(k,getJSON(`data/places/${k}.json`,{},30000).catch(e=>{cells.delete(k);throw e}));return cells.get(k)};
const PLACE={c:['customs',3,()=>_('Митниця')],p:['parking',1.5,()=>_('Стоянка для вантажівок')],f:['fuel',1.5,()=>_('Заправка для вантажівок')],l:['limit',.02]};
export async function places(r,car){
  const have=new Set((await getCell('index')).cells),need=new Set(),STEP=.05,grid=new Map(),line=[];
  // Points of the route in a grid of about 5 km, to compare each place only with the road next to it
  for(let i=1;i<r.pts.length;i++){
    const[x0,y0]=r.pts[i-1],[x1,y1]=r.pts[i],n=Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))/STEP)||1;
    for(let k=0;k<=n;k++){const x=x0+(x1-x0)*k/n,y=y0+(y1-y0)*k/n,g=Math.floor(y/STEP)+'_'+Math.floor(x/STEP);let l=grid.get(g);if(!l)grid.set(g,l=[]);if(l.at(-1)!==i)l.push(i);
      for(const dy of[-.05,.05])for(const dx of[-.08,.08])need.add(Math.floor((y+dy)/5)*5+'_'+Math.floor((x+dx)/5)*5)}
  }
  const out=[];
  for(const cell of await Promise.all([...need].filter(k=>have.has(k)).map(getCell)))for(const[c,lat,lon,v]of cell){
    const[k,max,name]=PLACE[c],at=[lon,lat],gy=Math.floor(lat/STEP),gx=Math.floor(lon/STEP);let m=1e9,i=0;
    for(let y=gy-1;y<=gy+1;y++)for(let x=gx-1;x<=gx+1;x++)for(const n of grid.get(y+'_'+x)||[]){const d=segDist(at,r.pts[n-1],r.pts[n]);if(d<m){m=d;i=n}}
    if(m>max)continue;
    let t=v||name?.();
    if(k==='limit'){
      const[h,w]=v,x=[];if(h&&h<=car.height+.3)x.push(`${_('висота до')} ${fmt(h,2)} ${_('м')}`);if(w&&w<car.weight)x.push(`${_('маса до')} ${fmt(w,1)} ${_('т')}`);
      if(!x.length)continue;t=`${_('Обмеження:')} `+x.join(', ');
    }
    if(out.some(o=>o.k===k&&dist(o.at,at)<(k==='customs'?1:.3)))continue;
    out.push({k,at,km:r.cum[i],t});
  }
  return out.sort((a,b)=>a.km-b.km);
}
