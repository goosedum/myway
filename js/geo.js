import{land}from'./util.js';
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
export const why=e=>e.status===429?'Сервіс маршрутів перевантажений. Спробуйте за хвилину.':e.name==='AbortError'?'Сервіс не відповів вчасно. Спробуйте ще раз.':navigator.onLine===false?'Немає інтернету.':'Сервіс не відповідає. Спробуйте ще раз за хвилину.';

/* ---------- міста ---------- */
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/ґ/g,'г').replace(/[іїыйи]/g,'и').replace(/[єёэ]/g,'е').replace(/[ьъ'’ʼ]/g,'').replace(/[- ]+/g,' ').replace(/(ив|ев|ов)$/,'ив').trim();
const cities=fetch('cities.txt').then(r=>r.text()).then(t=>t.trim().split('\n').map(l=>{const[n,cc,lat,lon,a]=l.split('|'),al=a?a.split(','):[];return{n,cc,lat:+lat,lon:+lon,al,keys:[n,...al].map(norm)}})).catch(()=>[]);
export async function find(q){
  const k=norm(q),raw=k.replace(/ив$/,''),a=[],b=[];if(k.length<2)return[];
  for(const c of await cities){
    if(c.keys.includes(k))a.push(c);
    else if(c.keys.some(x=>x.startsWith(k)||raw.length>3&&x.startsWith(raw)))b.push(c);
  }
  const l=a.concat(b).slice(0,6).map(c=>{const label=c.al[0]||c.n;return{label,sub:(c.al[0]?c.n+', ':'')+land(c.cc),lat:c.lat,lon:c.lon}});
  if(l.length)return l;
  const j=await getJSON('https://photon.komoot.io/api/?limit=6&q='+encodeURIComponent(q),{},15000),seen=new Set();
  return j.features.map(f=>{const p=f.properties,label=p.name||[p.street,p.housenumber].filter(Boolean).join(' ');
    return{label,sub:[p.city,p.state,p.country].filter(Boolean).join(', '),lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]}})
    .filter(x=>x.label&&!seen.has(x.label+x.sub)&&seen.add(x.label+x.sub));
}
export async function nearCity(lat,lon){
  let m=1e9,k;for(const c of await cities){if(Math.abs(c.lat-lat)>1||Math.abs(c.lon-lon)>1.5)continue;const d=dist([lon,lat],[c.lon,c.lat]);if(d<m){m=d;k=c}}
  const n=k&&(k.al[0]||k.n);return!k?`${lat.toFixed(3)}, ${lon.toFixed(3)}`:m<4?n:`${n}, ${Math.round(m)} км від центру`;
}

/* ---------- маршрут ---------- */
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
// Проходить маршрут дорога за дорогою: країна, номер дороги, оплата, пункти пропуску
async function trace(s,costing_options,base,cuts){
  const out=[],d=[0];for(let i=1;i<s.length;i++)d.push(d[i-1]+dist(s[i-1],s[i]));
  // Сервіс приймає до 16000 точок і 1000 км, тому довгий маршрут ділимо на поворотах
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
    if(e.type==='toll_booth'&&!marks.some(m=>m.k==='toll'&&cum[e.b]-m.km<1))marks.push({k:'toll',at:pts[e.b],km:cum[e.b],t:'Пункт оплати проїзду'});
  }
  return{pts,cum,by,runs,marks,traced,km:trip.summary.length,sec:trip.summary.time};
}
export async function routes(stops,car,mode){
  const opt=x=>({truck:{height:car.height,weight:car.weight,length:car.length,axle_count:car.axles,...x}});
  const ask=async(x,alternates)=>{
    const body=r=>({locations:stops.map(s=>({lat:s.lat,lon:s.lon,type:'break',...(r?{radius:r}:{})})),costing:'truck',costing_options:opt(x),units:'kilometers',...(alternates&&stops.length===2?{alternates}:{})});
    try{return[await post('route',body(0)),false]}catch(e){if(e.status!==400)throw e;return[await post('route',body(3000)),true]}
  };
  const F={use_tolls:.5},E={use_tolls:0};
  const[j,outskirts]=await ask(F,mode==='fast'?0:1);
  const raw=[[j.trip,F],...(j.alternates||[]).map(a=>[a.trip,F])];
  if(mode!=='fast'){try{raw.push([(await ask(E))[0].trip,E])}catch{}}
  const out=[];
  for(const[t,x]of raw){
    if(out.some(o=>Math.abs(o.km-t.summary.length)<2&&Math.abs(o.sec-t.summary.time)<240))continue; // той самий шлях
    out.push({...await analyse(t,opt(x)),outskirts});
  }
  return out;
}

/* ---------- позначки вздовж маршруту ---------- */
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
    if(g.government==='customs'){k='customs';t=name||'Митниця'}
    else if(g.amenity==='parking'){k='parking';t=name||'Стоянка для вантажівок'}
    else if(g.amenity==='fuel'){k='fuel';t=name||'Заправка для вантажівок'}
    else{
      const h=parseFloat(g.maxheight),w=parseFloat(g.maxweight),x=[];
      if(h&&h<=car.height+.3)x.push(`висота до ${h} м`);if(w&&w<car.weight)x.push(`маса до ${w} т`);
      if(!x.length)continue;k='limit';t='Обмеження: '+x.join(', ');
    }
    let m=1e9,i=0;
    for(let n=1;n<r.pts.length;n++){const c=r.pts[n];if(Math.abs(c[1]-at[1])>.1||Math.abs(c[0]-at[0])>.2)continue;const d=segDist(at,r.pts[n-1],c);if(d<m){m=d;i=n}}
    if(m>(k==='limit'?.03:3.2)||out.some(o=>o.k===k&&dist(o.at,at)<(k==='customs'?1:.3)))continue;
    out.push({k,at,km:r.cum[i],t});
  }
  return out.sort((a,b)=>a.km-b.km);
}
