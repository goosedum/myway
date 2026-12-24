// A copy of the data in a file on the computer, because clearing the browser deletes everything.
// Chrome and Edge can rewrite the chosen file after every change; other browsers only get a reminder to download it.
import{db,broken,valid}from'./store.js';
import{today,dated}from'./util.js';
const AT='myway-copy',WEEK=6048e5;
export const able='showSaveFilePicker'in window;
// state: off, on, ask (the browser wants permission again), lost (cannot write), other (the file has data, the site has none)
export const copy={state:'off',name:'',at:0};
let file=null,last='',timer,job=Promise.resolve(),tell=()=>{};
try{copy.at=+localStorage.getItem(AT)||0}catch{}
export const empty=(d=db)=>!d.trips?.length&&!d.trucks?.length&&!d.drivers?.length&&!d.customers?.length;
export const stale=()=>Date.now()-copy.at>WEEK;
export function mark(){copy.at=Date.now();try{localStorage.setItem(AT,copy.at)}catch{}tell()}
const set=s=>{copy.state=s;tell()};
// The browser keeps the permission to the file only in IndexedDB
const box=(mode,f)=>new Promise((ok,no)=>{
  const r=indexedDB.open('myway-copy',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=()=>no(r.error);
  r.onsuccess=()=>{const d=r.result,t=d.transaction('s',mode),q=f(t.objectStore('s'));t.oncomplete=()=>{d.close();ok(q.result)};t.onabort=t.onerror=()=>{d.close();no(t.error)}};
});
const inFile=async()=>{try{return JSON.parse(await(await file.getFile()).text())}catch{return null}};

/* The data as they were at the end of a day: of the last seven days with changes, and of today. They are kept in IndexedDB next to the permission
   to the file and are written into that same file, so a copy connected before needs nothing new.
   An entry is {day, at, data}; the day is written down, or another time zone would move it. kept: these data were replaced by restored ones, a later change of the day must not overwrite them */
const DAYS=7,dayOf=e=>dated(e.day)?e.day:today(new Date(e.at)),good=e=>e?.at>0&&e.at<864e13&&valid(e.data)&&!empty(e.data);
let days=[],noted='';
export const text=()=>JSON.stringify({...db,days});
// The route being counted is not compared: it changes by itself with the diesel price
const body=d=>JSON.stringify({...d,calc:0});
function tidy(l){
  const out=[],has=new Map(l.map(e=>[e,body(e.data)])),same=(a,b)=>has.get(a)===has.get(b);
  for(const e of[...l].sort((a,b)=>a.at-b.at)){
    const p=out.at(-1),now=p&&dayOf(p)===dayOf(e);
    if(e.kept?out.some(x=>x.kept&&same(x,e)&&dayOf(x)===dayOf(e)):p&&same(p,e)&&!now)continue;
    if(now&&!p.kept)out.pop();out.push(e);
  }
  const t=today(),old=[...new Set(out.map(dayOf))].filter(d=>d<t).slice(-DAYS);
  return out.filter(e=>dayOf(e)>=t||old.includes(dayOf(e)));
}
// The days in memory count too: a browser without free space reads the store but does not write to it
const hist=f=>box('readwrite',s=>{const q=s.get('days');q.onsuccess=()=>s.put(days=tidy(f([...(q.result||[]).filter(good),...days])),'days');return q}).catch(()=>{days=tidy(f(days))});
async function note(kept){
  const b=today()+body(db);if(broken||empty()||!kept&&b===noted)return;
  noted=kept?'':b;const e={day:today(),at:Date.now(),data:structuredClone({...db}),...kept&&{kept}};await hist(l=>[...l,e]);
}
export const keepNow=()=>note(true);
// Days from a file that are not known here. at: when the file was written; one without days, from before they were added, is a day itself
export function adopt({days:l,...data},at){
  const add=(Array.isArray(l)?l:at?[{at,data,...empty()&&{kept:true}}]:[]).filter(good);
  return hist(x=>[...add.filter(e=>!x.some(y=>dayOf(y)===dayOf(e))),...x]);
}
// Opening a file can be taken back, its days then go too
export const hold=()=>{const was=days;return()=>hist(()=>was)};
// Newest first. Replaced data that are the same as those of some day are not shown twice
export function past(){
  const has=new Set(days.filter(e=>!e.kept).map(e=>body(e.data)));
  return days.filter(e=>e.kept?!has.has(body(e.data)):dayOf(e)<today()).map(e=>({...e,day:dayOf(e)})).reverse();
}

async function write(){
  if(broken)return;const f=file;
  try{
    const may=f&&await f.queryPermission({mode:'readwrite'})==='granted';
    // The file still has the data of the day it was last written
    if(may&&!last){const d=await inFile();if(valid(d))await adopt(d,(await f.getFile()).lastModified)}
    await note();
    if(!f)return tell();
    if(!may)return set('ask');
    const t=JSON.stringify(db);if(t===last&&copy.state==='on')return;
    // After the browser was cleared the site is empty: the copy must survive that
    if(empty()){const d=await inFile();if(d&&!empty(d))return set('other')}
    const w=await f.createWritable();await w.write(text());await w.close();if(f!==file)return;last=t;copy.state='on';mark();
  }catch(e){console.error(e);if(f&&f===file)set('lost')}
}
addEventListener('storage',()=>noted=''); // another tab may have written this day
const queue=()=>job=job.then(write);
export function changed(){clearTimeout(timer);timer=setTimeout(queue,1200);if(!file)tell()}
addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);queue()}else tell()}); // seen again, perhaps on another day
export async function start(f){
  tell=f;tell();await hist(l=>l);tell();
  if(able)try{file=await box('readonly',s=>s.get('file'))||null}catch{}
  if(file)copy.name=file.name;await queue();
}
// Returns false if the user closed the window without choosing
export async function choose(){
  let f;try{f=await showSaveFilePicker({id:'myway',suggestedName:'myway-copy.json',types:[{description:'MyWay',accept:{'application/json':['.json']}}]})}catch(e){if(e.name==='AbortError')return false;throw e}
  file=f;last='';copy.name=f.name;await box('readwrite',s=>s.put(f,'file')).catch(()=>{});await queue();return copy.state==='on';
}
export async function resume(){if(await file.requestPermission({mode:'readwrite'})==='granted')await queue();return copy.state==='on'}
export async function stop(){file=null;last='';clearTimeout(timer);await box('readwrite',s=>s.delete('file')).catch(()=>{});set('off')}
export const fromFile=()=>inFile();
