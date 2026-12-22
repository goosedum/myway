// A copy of the data in a file on the computer, because clearing the browser deletes everything.
// Chrome and Edge can rewrite the chosen file after every change; other browsers only get a reminder to download it.
import{db,broken}from'./store.js';
const AT='myway-copy',WEEK=6048e5;
export const able='showSaveFilePicker'in window;
// state: off, on, ask (the browser wants permission again), lost (cannot write), other (the file has data, the site has none)
export const copy={state:'off',name:'',at:0};
let file=null,last='',timer,job=Promise.resolve(),tell=()=>{};
try{copy.at=+localStorage.getItem(AT)||0}catch{}
export const empty=(d=db)=>!d.trips?.length&&!d.trucks?.length&&!d.drivers?.length&&!d.customers?.length;
export const stale=()=>Date.now()-copy.at>WEEK;
export const text=()=>JSON.stringify(db,null,2);
export function mark(){copy.at=Date.now();try{localStorage.setItem(AT,copy.at)}catch{}tell()}
const set=s=>{copy.state=s;tell()};
// The browser keeps the permission to the file only in IndexedDB
const box=(mode,f)=>new Promise((ok,no)=>{
  const r=indexedDB.open('myway-copy',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=()=>no(r.error);
  r.onsuccess=()=>{const d=r.result,t=d.transaction('s',mode),q=f(t.objectStore('s'));t.oncomplete=()=>{d.close();ok(q.result)};t.onabort=t.onerror=()=>{d.close();no(t.error)}};
});
const inFile=async()=>{try{return JSON.parse(await(await file.getFile()).text())}catch{return null}};
async function write(){
  if(!file||broken)return;
  try{
    if(await file.queryPermission({mode:'readwrite'})!=='granted')return set('ask');
    const t=text();if(t===last&&copy.state==='on')return;
    // After the browser was cleared the site is empty: the copy must survive that
    if(empty()){const d=await inFile();if(d&&!empty(d))return set('other')}
    const w=await file.createWritable();await w.write(t);await w.close();last=t;copy.state='on';mark();
  }catch(e){console.error(e);set('lost')}
}
const queue=()=>job=job.then(write);
export function changed(){if(file){clearTimeout(timer);timer=setTimeout(queue,1200)}else tell()}
addEventListener('visibilitychange',()=>{if(document.hidden&&file){clearTimeout(timer);queue()}});
export async function start(f){
  tell=f;tell();if(!able)return;
  try{file=await box('readonly',s=>s.get('file'))||null}catch{}
  if(file){copy.name=file.name;await queue()}
}
// Returns false if the user closed the window without choosing
export async function choose(){
  let f;try{f=await showSaveFilePicker({id:'myway',suggestedName:'myway-copy.json',types:[{description:'MyWay',accept:{'application/json':['.json']}}]})}catch(e){if(e.name==='AbortError')return false;throw e}
  file=f;last='';copy.name=f.name;await box('readwrite',s=>s.put(f,'file')).catch(()=>{});await queue();return copy.state==='on';
}
export async function resume(){if(await file.requestPermission({mode:'readwrite'})==='granted')await queue();return copy.state==='on'}
export async function stop(){file=null;last='';clearTimeout(timer);await box('readwrite',s=>s.delete('file')).catch(()=>{});set('off')}
export const fromFile=()=>inFile();
