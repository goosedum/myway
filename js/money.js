// Money: the chosen currency, sums in fields and on the screen, the highest figures allowed
import{_}from'./lang.js';
import{num,typed,fmt,dot}from'./util.js';
import{db}from'./store.js';
import{INFO}from'./fuel.js';

const SIGN={uah:'',eur:'€',usd:'$'};
export const eur=()=>num(db.set.eur)||INFO.eur,usd=()=>num(db.set.usd)||INFO.usd;
// Hryvnias for one unit of each currency: today, and on the day of a trip or an expense, which keep the rates of their own day
export const course=()=>({uah:1,eur:eur(),usd:usd()}),courseOf=x=>({uah:1,eur:x.eur||eur(),usd:x.usd||usd()});
// Money is stored in hryvnia, or as typed with a "€" or "$" at the end, so switching the currency never rounds it
const CUR='myway-cur';
export let cur='uah';try{const c=localStorage.getItem(CUR);if(SIGN[c])cur=c}catch{}
export function setCur(c){cur=c;try{localStorage.setItem(CUR,c)}catch{}}
const split=s=>{const t=String(s??'').trim(),c=t.endsWith('€')?'eur':t.endsWith('$')?'usd':'uah';return[c==='uah'?t:t.slice(0,-1).trim(),c]};
export const val=(s,r=course())=>{const[n,c]=split(s);return num(n)*r[c]};
export const unit=()=>SIGN[cur]||_('грн'),un=s=>cur==='uah'?s:s.replace(/грн|UAH/,()=>SIGN[cur]);
export const cash=(n,r=course(),d=0)=>fmt(n/r[cur],cur==='uah'?d:2),uah=(n,d)=>cash(n,course(),d)+' '+unit();
// A sign typed by the user stays, whatever currency is chosen
export const put=s=>{const[t,c]=split(s);return t?typed(t)+SIGN[c==='uah'?cur:c]:typed(s)};
export function field(s){
  const[t,c]=split(s);if(!t||c===cur)return dot(t);
  const n=val(s);if(Number.isNaN(n))return t;const x=n/course()[cur];return dot(String(+x.toFixed(x<10?3:2)));
}
export const MONEY=['price','pay','toll'];
// The highest figures of a trip, money in hryvnia. Anything above is a typing mistake
export const MAX={km:1e5,empty:1e5,cargo:200,price:1e3,pay:1e7,toll:1e7,sum:1e7,litres:1e5,days:366};
export const tooBig=(k,money=MONEY.includes(k)||k==='sum',r=course())=>`${_('Завелике число. Найбільше значення:')} ${fmt(Math.floor(money?MAX[k]/r[cur]:MAX[k]))}.`;
