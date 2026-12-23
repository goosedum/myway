/* Where the trucks are now. The positions come from Wialon, the program behind the trackers: the browser asks the site of the user's own GPS service.
   Such a site answers other sites only through its page post.html, opened here in a hidden frame.
   The password is typed on the site of the service. MyWay gets a key for watching and keeps it apart from the other data, so it is never in the copy in a file. */
import{_,lang}from'./lang.js';
import{fmt,hm,inDays}from'./util.js';
const KEY='myway-gps',EVERY=3e4,WAIT=2e4;
// state: off, wait (the login window is open), start (no answer yet), on, lost (the service does not answer), over (the key does not work any more)
export const gps={state:'off',host:'',units:[],at:0};
let token='',sid='',frame=null,ready=null,win=null,busy=false,n=0,timer,look,tell=()=>{};
const asks=new Map(),site=()=>'https://'+gps.host;
const set=s=>{gps.state=s;tell()};
// Accepts an address copied from the browser as well as a bare name
export function hostOf(s){
  try{const t=s.trim(),u=new URL(/^https?:\/\//i.test(t)?t:'https://'+t);return u.hostname.includes('.')?u.protocol==='http:'?u.hostname:u.host:''}catch{return''}
}

/* ---------- requests ---------- */
function drop(){frame?.remove();frame=ready=null}
function bridge(){
  return ready??=new Promise(ok=>{
    frame=document.createElement('iframe');frame.hidden=true;frame.referrerPolicy='origin'; // post.html answers only the site named as the referrer
    const url=site()+'/wialon/post.html';frame.onload=()=>ok(url);frame.src=url;document.body.append(frame);
  });
}
const call=(svc,params)=>new Promise((ok,no)=>{
  const id=++n,t=setTimeout(()=>{asks.delete(id);drop();no(new Error('No answer from '+gps.host))},WAIT);
  asks.set(id,r=>{clearTimeout(t);asks.delete(id);ok(r)});
  bridge().then(source=>frame?.contentWindow?.postMessage(JSON.stringify({id,source,url:'/wialon/ajax.html?svc='+svc,params:`params=${encodeURIComponent(JSON.stringify(params))}&sid=${sid}`}),site()));
});
addEventListener('message',e=>{
  if(!gps.host||e.origin!==site()||typeof e.data!=='string')return;
  if(gps.state==='wait'){const k=/^access_token=([0-9a-z]{72})$/i.exec(e.data);if(k)begin(k[1]);return}
  if(!frame||e.source!==frame.contentWindow)return;
  let r;try{r=JSON.parse(e.data)}catch{return}
  asks.get(r.id)?.(r.error?{error:-1}:r.text||{error:-1});
});
// 1: the name, 1024: the last position
const list=()=>call('core/search_items',{spec:{itemsType:'avl_unit',propName:'sys_name',propValueMask:'*',sortType:'sys_name'},force:1,flags:1025,from:0,to:0});
const unit=({id,nm,pos:p})=>({id,name:String(nm),at:p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?[p.x,p.y]:null,speed:+p?.s||0,course:+p?.c||0,time:+p?.t||0});
async function update(){
  clearTimeout(timer);if(!token||busy||document.hidden)return;
  busy=true;const key=token;let state='lost';
  try{
    let r=sid?await list():{error:1};
    // 1: the session is over, it lasts five minutes without requests
    if(r.error===1&&key===token){sid='';const l=await call('token/login',{token});if(l.eid&&key===token){sid=l.eid;r=await list()}else r={error:l.error,login:true}}
    if(Array.isArray(r.items)){if(key===token){gps.units=r.items.map(unit);gps.at=Date.now()}state='on'}
    else if(r.login&&[4,7,8].includes(r.error))state='over';
  }catch(e){console.error(e)}
  busy=false;if(key!==token)return update();
  if(state==='over'){gps.units=[];token='';write()}else timer=setTimeout(update,state==='on'?EVERY:2*EVERY);
  set(state);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-gps.at>EVERY)update()});

/* ---------- connection ---------- */
function write(){try{gps.host?localStorage.setItem(KEY,JSON.stringify({host:gps.host,token})):localStorage.removeItem(KEY)}catch{}}
function read(){
  let d;try{d=JSON.parse(localStorage.getItem(KEY))}catch{}
  drop();sid='';gps.units=[];gps.at=0;gps.host=hostOf(d?.host||'');token=gps.host&&d.token||'';
  set(token?'start':gps.host?'over':'off');update();
}
function begin(k){clearInterval(look);win?.close();win=null;token=k;sid='';write();set('start');update()}
// Opens the login page of the service. Returns false if the browser did not let the window open
export function connect(host){
  drop();gps.host=host;
  win=open(`${site()}/login.html?${new URLSearchParams({client_id:'MyWay',access_type:256,activation_time:0,duration:0,lang,redirect_uri:site()+'/post_token.html'})}`,'myway-gps','width=520,height=680');
  if(!win){cancel();return false}
  clearInterval(look);look=setInterval(()=>{if(win?.closed){clearInterval(look);setTimeout(()=>{if(gps.state==='wait')cancel()},1000)}},500);
  set('wait');return true;
}
export function cancel(){clearInterval(look);win?.close();win=null;read()}
export function stop(){try{localStorage.removeItem(KEY)}catch{}read()}
addEventListener('storage',e=>{if(e.key===KEY&&gps.state!=='wait')read()});
export function start(f){tell=f;read()}

/* ---------- which tracker is in which truck, and what it says ---------- */
// Number plates are typed in Cyrillic and in Latin letters that look the same
const LOOK={А:'A',В:'B',С:'C',Е:'E',Н:'H',І:'I',К:'K',М:'M',О:'O',Р:'P',Т:'T',Х:'X'};
const plate=s=>/[A-Z]{2}\d{4}[A-Z]{2}/.exec(String(s??'').toUpperCase().replace(/[А-ЯІ]/g,c=>LOOK[c]||c).replace(/[\s-]/g,''))?.[0];
export function unitOf(t){
  if(t.unit)return gps.units.find(u=>String(u.id)===String(t.unit));
  const p=plate(t.name)||plate(t.make);return p&&gps.units.find(u=>plate(u.name)===p);
}
export function now(u){
  if(!u.at)return{kind:'old',text:_('координат ще немає')};
  const s=Math.max(0,Date.now()/1000-u.time),ago=s<864e2?hm(s):inDays(Math.floor(s/864e2)),fast=u.speed>2;
  if(fast&&s>=600)return{kind:'old',text:`${_('немає сигналу')} ${ago}`};
  return{kind:fast?'go':s>216e2?'old':'stand',text:`${fast?`${_('їде')} ${fmt(u.speed)} ${_('км/год')}`:_('стоїть')}, ${_('сигнал')} ${s<90?_('щойно'):`${ago} ${_('тому')}`}`};
}
