import{land,fmt}from'./util.js';
import{_,lang}from'./lang.js';
import{isToll,isMain,guess}from'./tolls.js';
const rad=Math.PI/180;
export const dist=(a,b)=>{const x=(b[0]-a[0])*rad*Math.cos((a[1]+b[1])/2*rad),y=(b[1]-a[1])*rad;return Math.hypot(x,y)*6371};
async function getJSON(url,opt={},ms=60000,sig){
  const a=new AbortController(),t=setTimeout(()=>a.abort(),ms),stop=()=>a.abort();sig?.addEventListener('abort',stop);
  try{
    const r=await fetch(url,{...opt,signal:a.signal}).catch(e=>{throw e.name==='AbortError'?e:Object.assign(e,{lost:true})}),j=await r.json().catch(()=>null);
    if(!r.ok||!j)throw Object.assign(new Error('http '+r.status),{status:r.status,body:j});
    return j;
  }finally{clearTimeout(t);sig?.removeEventListener('abort',stop)}
}
export const why=e=>!e.status&&!e.lost&&e.name!=='AbortError'?(console.error(e),_('Не вдалося порахувати маршрут. Оновіть сторінку й спробуйте ще раз.')):e.status===429?_('Сервіс маршрутів перевантажений. Спробуйте за хвилину.'):e.name==='AbortError'?_('Сервіс не відповів вчасно. Спробуйте ще раз.'):navigator.onLine===false?_('Немає інтернету.'):_('Сервіси маршрутів зараз не приймають запити. Спробуйте ще раз за кілька хвилин або впишіть відстань самі.');

/* ---------- cities ---------- */
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/ґ/g,'г').replace(/[іїыйи]/g,'и').replace(/[єёэ]/g,'е').replace(/[ьъ'’ʼ]/g,'').replace(/[- ]+/g,' ').replace(/(ив|ев|ов)$/,'ив').trim();
const cities=fetch('cities.txt').then(r=>r.text()).then(t=>t.trim().split('\n').map(l=>{const[n,cc,lat,lon,a]=l.split('|'),al=a?a.split(','):[];return{n,cc,lat:+lat,lon:+lon,al,keys:[n,...al].map(norm)}}).filter(c=>!/\d/.test(c.n))).catch(()=>[]);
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
// GeoNames lists city districts as cities (Lyon 04, Sector 3); they are left out above, and older saved ones renamed
const DISTRICT=/^(Lyon|Paris|Marseille|Sector|Zürich) .*\d/;
// City name in the current interface language for a stop saved earlier
export async function rename(stops){
  const l=await cities;let n=0;
  for(const s of stops){const c=s&&l.find(c=>c.lat===s.lat&&c.lon===s.lon);if(c&&nameOf(c)!==s.label){s.label=nameOf(c);n++}}
  for(const s of stops)if(s&&(/, \d+ (км від центру|km from the centre)$/.test(s.label)||DISTRICT.test(s.label))){const l=await nearCity(s.lat,s.lon);if(l!==s.label){s.label=l;n++}}
  return n>0;
}
// The list is sorted by population, so a big city wins over its suburbs
export async function nearCity(lat,lon){
  let m=1e9,k;for(const c of await cities){if(Math.abs(c.lat-lat)>1||Math.abs(c.lon-lon)>1.5)continue;const d=dist([lon,lat],[c.lon,c.lat]);if(d<m){m=d;k=c}if(d<5)break}
  const n=k&&nameOf(k);return!k?`${lat.toFixed(3)}, ${lon.toFixed(3)}`:m<5?n:`${n}, ${Math.round(m)} ${_('км від центру')}`;
}

/* ---------- route ---------- */
// The service lets trucks go faster than 80 km/h, the usual limit for them in Europe. Its own `top_speed`
// setting makes it avoid motorways, so the time is corrected here, for each section of the way.
const SPEED=80;
function limit(t){
  for(const l of t.legs){for(const m of l.maneuvers)m.time=Math.max(m.time,m.length/SPEED*3600);l.summary.time=l.maneuvers.reduce((s,m)=>s+m.time,0)}
  t.summary.time=t.legs.reduce((s,l)=>s+l.summary.time,0);
}
/* ---------- requests to the route service ---------- */
// The service is free and shared: it allows one request a second, and refuses when there are more.
// So requests go out one by one, and after a refusal everything waits and the request is repeated.
// A refusal comes without the headers a page needs to read it, so it looks like a lost connection.
// The server may also stop accepting connections from this network at all. Then it is left alone for a while,
// and the spare service gives the way instead.
const HOST='https://valhalla1.openstreetmap.de/',SHUT='myway-shut',REST=15*6e4,EVERY=1050,PAUSE=[2,5,10,15],nap=s=>new Promise(go=>setTimeout(go,s*1000));
let turn=Promise.resolve(),pause=0,run=new AbortController(),onWait=()=>{};
const refused=e=>e.status===429||e.status>=500||e.lost||e.name==='AbortError';
// Stops the search in progress, so that its remaining requests are not sent
export function cancel(){run.abort();run=new AbortController()}
// Waits for the turn of a request; one that is `off` by then takes no time from the others
const slot=(off=()=>false)=>{const t=turn;let free;turn=new Promise(go=>free=go);return t.then(async()=>{while(!off()&&pause>Date.now())await nap(Math.min(1,(pause-Date.now())/1000));off()?free():setTimeout(free,EVERY)})};
let shutAt=0;try{shutAt=+localStorage.getItem(SHUT)||0}catch{}
const shut=()=>{const d=Date.now()-shutAt;return d>=0&&d<REST};
const closed=()=>Object.assign(Error('shut'),{lost:true,shut:true});
// Is it one refused request or no connection at all? In the first case the server still answers something
async function knock(sig){
  const a=new AbortController(),t=setTimeout(()=>a.abort(),8000);
  try{await fetch(HOST+'status',{mode:'no-cors',cache:'no-store',signal:a.signal});return true}catch{return false}finally{clearTimeout(t);sig.throwIfAborted()}
}
async function post(path,b,sig,tries=PAUSE.length){
  for(let k=0;;k++){
    sig.throwIfAborted();await slot(()=>sig.aborted||shut());sig.throwIfAborted();if(shut())throw closed();
    try{
      const j=await getJSON(HOST+path,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':'truck-route-calculator'},body:JSON.stringify(b)},40000,sig);
      if(path==='route'&&b.costing==='truck')for(const t of[j.trip,...(j.alternates||[]).map(a=>a.trip)])limit(t);
      return j;
    }catch(e){
      sig.throwIfAborted();if(!refused(e)||navigator.onLine===false)throw e;
      if(e.lost&&!await knock(sig)){if(navigator.onLine===false)throw e;shutAt=Date.now();try{localStorage.setItem(SHUT,shutAt)}catch{}throw closed()}
      if(k>=tries)throw e;
      pause=Math.max(pause,Date.now()+PAUSE[k]*1000);onWait(PAUSE[k]);
    }
  }
}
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
// Walks the route road by road: country, road number, tolls, border crossings.
// `cuts` are the turns, where a long route may be split; `ends` are the stops
async function trace(s,costing_options,cuts,ends,sig){
  const d=[0];for(let i=1;i<s.length;i++)d.push(d[i-1]+dist(s[i-1],s[i]));
  // The service takes up to 16000 points and 1000 km
  const fits=(i,k)=>k-i<12000&&d[k]-d[i]<900,parts=[];
  for(let i=0,end;i<s.length-1;i=end){
    end=fits(i,s.length-1)?s.length-1:cuts.filter(c=>c>i&&fits(i,c)).pop();if(!end)throw Error('trace');
    parts.push([i,end]);
  }
  const match=(from,to,shape_match)=>post('trace_attributes',{encoded_polyline:encode(s.slice(from,to+1)),shape_match,costing:'truck',costing_options,
    filters:{action:'include',attributes:[...(shape_match==='edge_walk'?[]:['shape']),'edge.toll','edge.names','edge.road_class','edge.begin_shape_index','edge.end_shape_index','node.type','node.admin_index','admin.country_code']}},sig,2);
  const read=(i,j)=>j.edges.map(e=>({a:Math.min(i+e.begin_shape_index,s.length-1),b:Math.min(i+e.end_shape_index,s.length-1),toll:!!e.toll,road:e.road_class,names:e.names||[],cc:j.admins?.[e.end_node?.admin_index]?.country_code,type:e.end_node?.type}));
  const walk=async(i,end)=>{
    try{return read(i,await match(i,end,'edge_walk'))}catch(e){if(!noWay(e))throw e}
    // The way may turn round at a stop, which cannot be walked in one go
    const at=[i,...ends.filter(c=>c>i&&c<end),end];
    if(at.length>2)return(await Promise.all(at.slice(1).map((c,n)=>walk(at[n],c)))).flat();
    // The looser match takes up to 200 km at once
    const cut=[i];for(let k=i+1;k<=end;k++)if(k===end||d[k]-d[cut.at(-1)]>170)cut.push(k);
    return(await Promise.all(cut.slice(1).map(async(b,n)=>{
      // Here the points are numbered along the matched line, so find ours at the same distance
      const a=cut[n],j=await match(a,b,'map_snap'),p=decode(j.shape),m=[0];for(let k=1;k<p.length;k++)m.push(m[k-1]+dist(p[k-1],p[k]));
      const f=(d[b]-d[a])/(m.at(-1)||1);let k=a;const own=x=>{while(k<b&&d[k]-d[a]<m[x]*f-.001)k++;return k-a};
      for(const e of j.edges){e.begin_shape_index=own(e.begin_shape_index);e.end_shape_index=own(e.end_shape_index)}
      return read(a,j);
    }))).flat();
  };
  return(await Promise.all(parts.map(p=>walk(...p)))).flat();
}
// All points of a trip in one line, with its turns and stops. Repeated points would make the exact match fail
function line(trip){
  const pts=[],cuts=[],ends=[];
  for(const l of trip.legs){
    const at=[];for(const p of decode(l.shape)){const o=pts.at(-1);if(!o||o[0]!==p[0]||o[1]!==p[1])pts.push(p);at.push(pts.length-1)}
    for(const m of l.maneuvers)cuts.push(at[m.begin_shape_index]);ends.push(pts.length-1);
  }
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+dist(pts[i-1],pts[i]));
  return{pts,cum,cuts,ends};
}
async function analyse(trip,opt,sig){
  const{pts,cum,cuts,ends}=line(trip);let edges=[],traced=true;
  try{edges=await trace(pts,opt,cuts,ends,sig)}catch{sig.throwIfAborted();traced=false}
  return{pts,cum,...tally(edges,pts,cum),traced,km:trip.summary.length,sec:trip.summary.time};
}
// Kilometres by country, toll sections and marks
function tally(edges,pts,cum){
  const by={},runs=[],marks=[];let cc='';
  for(const e of edges){
    if(e.cc&&e.cc!==cc){if(cc)marks.push({k:'border',at:pts[e.a],km:cum[e.a],t:`${land(cc)} → ${land(e.cc)}`});cc=e.cc}
    const l=cum[e.b]-cum[e.a],toll=isToll(cc,e),x=by[cc]??={km:0,main:0,other:0};
    x.km+=l;
    if(toll){x[isMain(e)?'main':'other']+=l;const r=runs.at(-1);if(r&&cum[e.a]-cum[r[1]]<2)r[1]=e.b;else runs.push([e.a,e.b])}
    if(e.type==='toll_booth'&&!marks.some(m=>m.k==='toll'&&cum[e.b]-m.km<1))marks.push({k:'toll',at:pts[e.b],km:cum[e.b],t:_('Пункт оплати проїзду')});
  }
  return{by,runs,marks};
}
/* ---------- no way through Belarus and Russia ---------- */
// Fewer kilometres inside than this mean only that the outline is not exact next to the border
const BAN=10;
// Points of the line that lie in these countries, or null if it does not go through them
async function banned(pts,cum){
  const far=await outlines(),out=[];let last=0,km=0;
  for(let i=1;i<pts.length;i++){if(cum[i]-last<2&&i<pts.length-1)continue;if(far.some(o=>inside(pts[i],o))){km+=cum[i]-last;out.push(i)}last=cum[i]}
  return km>BAN?out:null;
}
// The way round goes along expressways in the east of Poland: past Lublin (S17) and past Suwałki (S61).
// The points lie on the carriageway of their own direction, so that the way does not turn back
const ROUND={north:[[22.461192,51.288932],[22.876883,54.020212]],south:[[22.546844,51.298241],[22.876658,54.020326]]};
function around(stops,pts,bad){
  const at=[0];
  for(let i=1;i<stops.length-1;i++){let m=1e9,k=at.at(-1);for(let n=k;n<pts.length;n++){const d=dist(pts[n],xy(stops[i]));if(d<m){m=d;k=n}}at.push(k)}
  at.push(pts.length-1);
  return stops.flatMap((s,i)=>{
    const b=stops[i+1];if(!b||!bad.some(n=>n>at[i]&&n<=at[i+1]))return[s];
    const up=b.lat>s.lat,p=ROUND[up?'north':'south'],l=[];
    if(Math.min(s.lat,b.lat)<51.9)l.push(p[0]);if(Math.max(s.lat,b.lat)>54.1)l.push(p[1]);if(!up)l.reverse();
    return[s,...l.map(([lon,lat])=>({lon,lat,hub:true}))];
  });
}
const forbid=()=>Object.assign(Error('banned'),{status:400,banned:true});
// Runs a search and drops the ways through these countries. If none is left, searches once more with the points of the way round
async function allowed(stops,go){
  const of=w=>w.pts?w:line(w.t),clear=async l=>{const o=[];for(const w of l){const{pts,cum}=of(w);if(!await banned(pts,cum))o.push(w)}return o};
  const l=await go(stops),ok=await clear(l);if(ok.length)return ok;
  const{pts,cum}=of(l[0]),s=around(stops,pts,await banned(pts,cum));if(s.length===stops.length)throw forbid();
  const again=await clear(await go(s).catch(e=>{if(!noWay(e))throw e;return[]}));if(!again.length)throw forbid();
  return again;
}
// Country of a point
export async function landAt(lat,lon){
  const far=await outlines(),o=far.find(o=>[[0,0],[.04,0],[-.04,0],[0,.025],[0,-.025]].every(([x,y])=>far.some(q=>q.cc===o.cc&&inside([lon+x,lat+y],q))));if(o)return o.cc;
  let m=1e9,cc='';for(const c of await cities){if(Math.abs(c.lat-lat)>1||Math.abs(c.lon-lon)>1.5)continue;const d=dist([lon,lat],[c.lon,c.lat]);if(d<m){m=d;cc=c.cc}}
  return cc;
}
/* ---------- spare service ---------- */
// The open car service gives a way of any length in one request. It knows nothing of truck limits, countries and tolls:
// the country is that of the nearest city (see `landsAt`), and toll roads are told by their numbers. Such a way is marked `rough`.
async function spare(stops,sig){
  await slot(()=>sig.aborted);sig.throwIfAborted();
  const at=stops.map(s=>s.lon.toFixed(5)+','+s.lat.toFixed(5)).join(';');
  const j=await getJSON(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${at}?overview=false&geometries=polyline6&steps=true${stops.length===2?'&alternatives=2':''}`,{},40000,sig);
  return Promise.all(j.routes.map(async r=>{
    const pts=[],steps=[];let sec=0;
    for(const s of r.legs.flatMap(l=>l.steps)){
      const a=Math.max(0,pts.length-1);for(const p of decode(s.geometry)){const o=pts.at(-1);if(!o||o[0]!==p[0]||o[1]!==p[1])pts.push(p)}
      steps.push({a,b:pts.length-1,names:(s.ref||'').split(';').map(x=>x.trim()).filter(Boolean)});sec+=Math.max(s.duration,s.distance/1000/SPEED*3600);
    }
    const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+dist(pts[i-1],pts[i]));
    const lands=await landsAt(pts,cum),edges=[];
    for(const s of steps)for(const l of lands){const a=Math.max(s.a,l.a),b=Math.min(s.b,l.b);if(b>a)edges.push({a,b,cc:l.cc,names:s.names,...guess(l.cc,s.names)})}
    const t=tally(edges,pts,cum);
    return{pts,cum,...t,marks:[],traced:true,rough:true,km:r.distance/1000,sec};
  }));
}
// Belarus and the Russian regions next to our roads are not in the list of cities, so their outlines come from
// data/bounds.json: the program never leads through them, see `allowed`
let bounds;
const outlines=()=>bounds??=getJSON('data/bounds.json',{},15000).then(j=>Object.entries(j).flatMap(([cc,l])=>l.map(p=>({cc,p,x0:Math.min(...p.map(q=>q[0])),x1:Math.max(...p.map(q=>q[0])),y0:Math.min(...p.map(q=>q[1])),y1:Math.max(...p.map(q=>q[1]))})))).catch(e=>{bounds=undefined;throw e});
function inside([x,y],o){
  if(x<o.x0||x>o.x1||y<o.y0||y>o.y1)return false;let r=false;
  for(let i=0,j=o.p.length-1;i<o.p.length;j=i++){const[a,b]=o.p[i],[c,d]=o.p[j];if(b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a)r=!r}
  return r;
}
// Parts of the line by country
async function landsAt(pts,cum){
  const[l,far]=await Promise.all([cities,outlines()]),out=[];
  for(let i=0,last=-9;i<pts.length;i++){
    if(cum[i]-last<3&&i<pts.length-1)continue;last=cum[i];
    let m=1e9,cc=far.find(o=>inside(pts[i],o))?.cc;if(!cc)for(const c of l){if(Math.abs(c.lat-pts[i][1])>1||Math.abs(c.lon-pts[i][0])>1.5)continue;const d=dist(pts[i],[c.lon,c.lat]);if(d<m){m=d;cc=c.cc}}
    const o=out.at(-1);cc??=o?.cc;if(!cc)continue;if(o?.cc===cc)o.b=i;else out.push({cc,a:o?o.b:0,b:i});
  }
  // A few kilometres of another country in the middle: only its city is near, the road does not go there
  for(let i=1;i<out.length-1;i++)if(out[i-1].cc===out[i+1].cc&&cum[out[i].b]-cum[out[i].a]<20){out[i-1].b=out[i+1].b;out.splice(i,2);i--}
  return out;
}
// The service refuses truck routes over 1500 km in a straight line, counted along all stops
const MAX=1450,xy=s=>[s.lon,s.lat],gap=(a,b)=>dist(xy(a),xy(b)),noWay=e=>e.status===400,span=l=>l.slice(1).reduce((s,x,i)=>s+gap(l[i],x),0);
const RADII=[0,3000,15000]; // a stop may be off the roads open to trucks, so the search area grows
const secs=t=>t.summary.time,kms=t=>t.summary.length;
async function direct(stops,options,sig,{alternates,radii=RADII,tries}={}){
  for(const r of radii)try{
    const j=await post('route',{locations:stops.map(s=>({lat:s.lat,lon:s.lon,type:s.type||'break',...(r&&s.type!=='through'?{radius:r}:{})})),costing:'truck',costing_options:options,units:'kilometers',...(alternates&&stops.length===2?{alternates}:{})},sig,tries);
    return{trips:[j.trip,...(j.alternates||[]).map(a=>a.trip)],outskirts:r>0};
  }catch(e){if(!noWay(e)||e.body?.error_code===154||r===radii.at(-1))throw e}
}
// On long distances the service looks only at major roads and can miss a shorter way (Lviv - Odesa went
// through Zhytomyr instead of Vinnytsia). So the way found for a car is tried for the truck as well: the truck
// is led along points of the car route. Returns those points in parts of one request each, up to 10 points.
function guide(trip,stops){
  // A city added only to split the way is passed by, without driving into it
  const hubs=stops.filter(s=>s.hub),total=kms(trip),legs=trip.legs.length;let parts=Math.ceil(total/1200);while(parts*9-legs<3)parts++;
  const step=total/(parts*9-legs),pts=[{...stops[0],km:0}];let base=0;
  trip.legs.forEach((l,n)=>{
    const p=decode(l.shape),d=[0];for(let i=1;i<p.length;i++)d.push(d[i-1]+dist(p[i-1],p[i]));
    const k=Math.floor(d.at(-1)/step);
    for(let m=1,i=0;m<=k;m++){while(d[i]<d.at(-1)*m/(k+1))i++;const q={lon:p[i][0],lat:p[i][1],type:'through',km:base+d[i]};if(!hubs.some(h=>gap(h,q)<40))pts.push(q)}
    base+=d.at(-1);if(!stops[n+1].hub)pts.push({...stops[n+1],km:base});
  });
  const out=[[pts[0]]];
  pts.slice(1).forEach((p,i,l)=>{
    const c=out.at(-1);c.push(p);
    if(i<l.length-1&&(c.length===10||l[i+1].km-c[0].km>1350)){const q={...p,type:'break'};c[c.length-1]=q;out.push([q])}
  });
  return out;
}
const join=l=>({legs:l.flatMap(t=>t.legs),summary:{length:l.reduce((s,t)=>s+kms(t),0),time:l.reduce((s,t)=>s+secs(t),0)}});
const byCar=async(stops,sig,tries)=>{const j=await post('route',{locations:stops.map(s=>({lat:s.lat,lon:s.lon,radius:1000})),costing:'auto',units:'kilometers',...(stops.length===2?{alternates:1}:{})},sig,tries);return[j.trip,...(j.alternates||[]).map(a=>a.trip)].map(t=>({t,stops}))};
// Big cities on the way that can split a long leg in two
async function hubs(a,b){
  const D=gap(a,b),out=[];
  for(const c of await cities){ // sorted by population
    const x=gap(a,c),y=gap(c,b);
    if(['RU','BY'].includes(c.cc)||x>MAX-50||x<Math.min(500,D*.25)||(D<2600&&y>MAX-50)||x+y>D*1.07||out.some(o=>gap(o,c)<200))continue;
    if(out.push({...c,hub:true})===2)break;
  }
  return out;
}
const chain=l=>({t:join(l.map(x=>x.t)),stops:l.flatMap((x,i)=>i?x.stops.slice(1):x.stops)});
// Car routes of any length: a trip over the limit goes in several requests, a long leg through a city on the way
async function byCarFar(stops,sig){
  if(span(stops)<=MAX)return byCar(stops,sig);
  if(stops.length>2){
    const l=[];for(let i=0,k;i<stops.length-1;i=k){k=i+1;while(k<stops.length-1&&span(stops.slice(i,k+2))<=MAX)k++;l.push(stops.slice(i,k+1))}
    return[chain((await Promise.all(l.map(g=>byCarFar(g,sig)))).map(w=>w[0]))];
  }
  const[a,b]=stops,l=(await Promise.all((await hubs(a,b)).map(async c=>{try{return chain((await Promise.all([byCar([a,c],sig),byCarFar([c,b],sig)])).map(w=>w[0]))}catch(e){if(!noWay(e))throw e}}))).filter(Boolean);
  if(!l.length)throw Object.assign(Error('far'),{status:400});
  return l.sort((p,q)=>secs(p.t)-secs(q.t));
}
const legal=async t=>{const{pts,cum}=line(t);return!await banned(pts,cum)};
// Finds ways for the truck. `first` gets one as soon as it is known. After that a failure only means fewer ways
// to compare: `lost` is called and the search goes on.
async function ways(stops,opt,more,sig,first,lost){
  const extra=p=>p.catch(e=>{sig.throwIfAborted();if(!noWay(e))lost();return null}),out=[],F=opt({use_tolls:.5});
  if(span(stops)<=MAX&&!stops.some(s=>s.hub)){
    const d=await direct(stops,F,sig,{alternates:2}),t=d.trips[0];await first(t);
    for(const x of d.trips)out.push({t:x,outskirts:d.outskirts});
    // Where a stop is closed to trucks, it is moved as in the direct answer
    const at=stops;let ends=at;
    if(d.outskirts){const p=t.legs.map(l=>decode(l.shape));ends=at.map((s,i)=>{const q=i?p[i-1].at(-1):p[0][0];return{lon:q[0],lat:q[1]}})}
    const[car,free]=await Promise.all([span(stops)<100?null:extra(byCar(stops,sig,1)),more?extra(direct(stops,opt({use_tolls:0}),sig,{tries:1})):null]);
    if(free)out.push({t:free.trips[0],outskirts:free.outskirts,free:true});
    const open=[];for(const c of car||[])if(await legal(c.t))open.push(c.t);
    const other=open.filter((x,i,l)=>!d.trips.concat(l.slice(0,i)).some(w=>Math.abs(kms(w)-kms(x))<2));
    for(const l of await Promise.all(other.map(x=>extra(Promise.all(guide(x,ends).map(p=>direct(p,F,sig,{radii:[0],tries:1})))))))if(l)out.push({t:join(l.map(x=>x.trips[0])),outskirts:d.outskirts});
    return out;
  }
  // Too long for one request: the car route shows where to split the way
  const all=await byCarFar(stops,sig),cars=[];for(const c of all)if(await legal(c.t))cars.push(c);
  if(!cars.length)return all.map(c=>({t:c.t})); // the search is repeated with a way round
  const plain=(p,o)=>direct(p.filter(x=>x.type!=='through'),F,sig,o);
  const parts=guide(cars[0].t,cars[0].stops),l=await Promise.all(parts.map(async p=>{try{return await direct(p,F,sig)}catch(e){if(!noWay(e))throw e;return plain(p)}}));
  const whole=l=>({t:join(l.map(x=>x.trips[0])),outskirts:l.some(x=>x.outskirts)});
  await first(whole(l).t);
  const[l2,other]=await Promise.all([Promise.all(parts.map(p=>extra(plain(p,{tries:1})))),
    more&&cars[1]&&Math.abs(kms(cars[1].t)-kms(cars[0].t))>=2?extra(Promise.all(guide(cars[1].t,cars[1].stops).map(p=>direct(p,F,sig,{tries:1})))):null]);
  const best=[];for(const[i,x]of l.entries()){const y=l2[i];best.push(y&&secs(y.trips[0])<secs(x.trips[0])&&await legal(y.trips[0])?y:x)}
  out.push(whole(best));
  if(other)out.push(whole(other));
  return out;
}
// Says what exactly stops the truck: a size limit or a pair of stops
async function blame(stops,opt,sig){
  for(let i=1;i<stops.length;i++){
    const pair=[stops[i-1],stops[i]];if(gap(...pair)>MAX){if(stops.length===2)return{pair};continue}
    const ok=async o=>{try{await direct(pair,opt(o),sig,{radii:RADII.slice(-1),tries:1});return true}catch(e){if(!noWay(e))throw e;return false}};
    if(stops.length>2&&await ok({}))continue;
    const t=opt({}).truck;for(const[k,v]of[['height',3],['weight',12],['length',8]])if(t[k]>v&&await ok({[k]:v}))return{pair,limit:k};
    return{pair};
  }
}
// Routes already calculated are kept in the browser for a week. Raise VERSION when their contents change
const VERSION=3,WEEK=6048e5,STORE='myway-routes';
async function recall(key){
  try{const c=await caches.open(STORE),r=await c.match(key);if(!r)return;const j=await r.json();if(Date.now()-j.at<WEEK)return j.out;c.delete(key)}catch{}
}
async function remember(key,out){
  try{const c=await caches.open(STORE);await c.put(key,new Response(JSON.stringify({at:Date.now(),out})));const k=await c.keys();for(const x of k.slice(0,-30))c.delete(x)}catch{}
}
export async function routes(stops,car,mode,first=()=>{},slow=()=>{}){
  cancel();const sig=run.signal;onWait=s=>{if(!sig.aborted)slow(s)};
  const key='route?'+encodeURIComponent(JSON.stringify([VERSION,lang,mode==='fast',stops.map(s=>[s.lat,s.lon]),car.height,car.weight,car.length,car.axles])),old=await recall(key);
  if(old)return old;
  const opt=x=>({truck:{height:car.height,weight:car.weight,length:car.length,axle_count:car.axles,...x}});
  let whole=true,l;
  for(const s of stops)if(['BY','RU'].includes(await landAt(s.lat,s.lon)))throw forbid();
  const instead=async e=>{
    if(!refused(e)||navigator.onLine===false)throw e;
    try{return await allowed(stops,s=>spare(s,sig))}catch(x){sig.throwIfAborted();throw noWay(x)?x:e}
  };
  if(shut())return instead(closed());
  const show=async t=>{const{pts,cum}=line(t);if(await banned(pts,cum))return;sig.throwIfAborted();first({pts,cum,runs:[],km:kms(t),sec:secs(t)})};
  try{l=await allowed(stops,s=>ways(s,opt,mode!=='fast',sig,show,()=>whole=false))}
  catch(e){sig.throwIfAborted();if(!noWay(e))return instead(e);if(!e.banned)e.blame=await blame(stops,opt,sig).catch(()=>null);throw e}
  l.sort((p,q)=>secs(p.t)-secs(q.t));
  const use=[];
  for(const w of l){
    if(secs(w.t)>secs(l[0].t)*1.3)continue; // too slow to be useful
    if(use.some(o=>Math.abs(kms(o.t)-kms(w.t))<2&&Math.abs(secs(o.t)-secs(w.t))<240))continue; // same way
    if(!w.free&&use.some(o=>kms(o.t)<=kms(w.t)*1.01))continue; // slower and not shorter
    use.push(w);
  }
  // Each way takes more requests, so only the fastest, the toll-free and the next one are looked at closely
  const keep=mode==='fast'?use.slice(0,1):use.filter((w,i)=>i<2||w.free);
  const out=await Promise.all(keep.map(async w=>({...await analyse(w.t,opt({use_tolls:w.free?0:.5}),sig),outskirts:w.outskirts})));
  if(whole&&out.every(v=>v.traced))remember(key,out);
  return out;
}

/* ---------- markers along the route ---------- */
export function segDist(p,a,b){
  const k=Math.cos(p[1]*rad),ax=(a[0]-p[0])*k,ay=a[1]-p[1],dx=(b[0]-a[0])*k,dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l)):0;
  return Math.hypot(ax+t*dx,ay+t*dy)*rad*6371;
}
// Truck places and limits come with the site: data/places is rebuilt monthly by .github/workflows/places.yml
const cells=new Map(),getCell=k=>{if(!cells.has(k))cells.set(k,getJSON(`data/places/${k}.json`,{},30000).catch(e=>{cells.delete(k);throw e}));return cells.get(k)};
const PLACE={c:['customs',3,()=>_('Митниця')],p:['parking',1.5,()=>_('Стоянка для вантажівок')],f:['fuel',1.5,()=>_('Заправка для вантажівок')],l:['limit',.02],g:['fuel',.3]};
// g: ordinary fuel stations, collected where those for trucks are rarely marked. Only the ones right by the road are shown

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
    if(!PLACE[c])continue;const[k,max,name]=PLACE[c],at=[lon,lat],gy=Math.floor(lat/STEP),gx=Math.floor(lon/STEP);let m=1e9,i=0;
    for(let y=gy-1;y<=gy+1;y++)for(let x=gx-1;x<=gx+1;x++)for(const n of grid.get(y+'_'+x)||[]){const d=segDist(at,r.pts[n-1],r.pts[n]);if(d<m){m=d;i=n}}
    if(m>max)continue;
    let t=v||name?.();
    if(k==='limit'){
      const[h,w]=v,x=[];if(h&&h<=car.height+.3)x.push(`${_('висота до')} ${fmt(h,2)} ${_('м')}`);if(w&&w<car.weight)x.push(`${_('маса до')} ${fmt(w,1)} ${_('т')}`);
      if(!x.length)continue;t=`${_('Обмеження:')} `+x.join(', ');
    }
    if(c==='g')t=(v?v+'. ':'')+_('Звичайна заправка: перевірте, чи заїде фура.');
    if(out.some(o=>o.k===k&&dist(o.at,at)<(k==='customs'?1:.3)))continue;
    out.push({k,at,km:r.cum[i],t,...(c==='g'?{plain:true}:{})});
  }
  return out.sort((a,b)=>a.km-b.km);
}
