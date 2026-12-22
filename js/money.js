// Money: the chosen currency, sums in fields and on the screen, the highest figures allowed
import{_}from'./lang.js';
import{num,typed,fmt,dot}from'./util.js';
import{db}from'./store.js';
import{INFO}from'./fuel.js';

export const eur=()=>num(db.set.eur)||INFO.eur;
// Money is stored in hryvnia, or as typed with a "€" at the end, so switching the currency never rounds it
const CUR='myway-cur';
export let cur='uah';try{if(localStorage.getItem(CUR)==='eur')cur='eur'}catch{}
export function setCur(c){cur=c;try{localStorage.setItem(CUR,c)}catch{}}
export const val=(s,rate=eur())=>{const t=String(s??'').trim();return t.endsWith('€')?num(t.slice(0,-1))*rate:num(t)};
export const unit=()=>cur==='eur'?'€':_('грн'),un=s=>cur==='eur'?s.replace(/грн|UAH/,'€'):s;
export const cash=(n,rate=eur(),d=0)=>fmt(cur==='eur'?n/rate:n,cur==='eur'?2:d),uah=(n,d)=>cash(n,eur(),d)+' '+unit();
export const put=s=>cur==='eur'&&String(s).trim()?typed(s)+'€':typed(s);
export function field(s){
  const t=String(s??'').trim(),e=t.endsWith('€');if(!t||e===(cur==='eur'))return dot(e?t.slice(0,-1):t);
  const n=val(t);if(Number.isNaN(n))return t.replace('€','');const x=cur==='eur'?n/eur():n;return dot(String(+x.toFixed(x<10?3:2)));
}
export const MONEY=['price','pay','toll'];
// The highest figures of a trip, money in hryvnia. Anything above is a typing mistake
export const MAX={km:1e5,empty:1e5,cargo:200,price:1e3,pay:1e7,toll:1e7,sum:1e7,litres:1e5,days:366};
export const tooBig=(k,money=MONEY.includes(k)||k==='sum',rate=eur())=>`${_('Завелике число. Найбільше значення:')} ${fmt(Math.floor(money&&cur==='eur'?MAX[k]/rate:MAX[k]))}.`;
