// Expenses of a truck, mostly repairs: the window with the list, its period and order, adding and correcting
import{_}from'./lang.js';
import{$,esc,uid,dot,dmy,today,dated,SPAN,spanOf}from'./util.js';
import{db}from'./store.js';
import{cur,course,courseOf,val,put,cash,unit,MAX,tooBig}from'./money.js';

/* A truck keeps its expenses in `costs`: {id, date, name, sum in hryvnia, eur and usd: the rates when it was entered}.
   They belong to the truck and are not counted in the profit of its trips. */
// The most frequent repairs by the statistics of roadside and warranty repairs, tyres and brakes first
const USUAL=[_('Шини'),_('Гальма'),_('Масло й фільтри'),_('Електрика'),_('Акумулятор'),_('Двигун'),_('Система AdBlue'),_('Охолодження'),_('Зчеплення'),_('Ходова'),_('Пневмоподушки'),_('Причіп')];
const AZ=new Intl.Collator('uk',{numeric:true}).compare;
const BY={date:(a,b)=>a.date.localeCompare(b.date),name:(a,b)=>AZ(a.name,b.name),sum:(a,b)=>a.sum-b.sum};
let on; // from the main script: say, keep
let truck='',key='date',dir=-1,editing='',added=''; // ids of the truck, of the expense being corrected and of the one just saved
const F={from:'',to:''};
const its=(id=truck)=>db.trucks.find(t=>t.id===id),typing=()=>!$('cost').hidden;
const figure=c=>dot(String(+(c.sum/courseOf(c)[cur]).toFixed(2)));

export function start(o){on=o;$('c-usual').innerHTML=USUAL.map(n=>`<button type="button">${n}</button>`).join('')}
export function show(id){truck=id;key='date';dir=-1;F.from=F.to=added='';close();$('costs').showModal();draw();$('addCost').focus()}
export function draw(){
  if(!$('costs').open)return;const t=its();if(!t)return $('costs').close(); // deleted in another window
  const all=t.costs||[],l=all.filter(c=>(!F.from||c.date>=F.from)&&(!F.to||c.date<=F.to)).reverse().sort((a,b)=>BY[key](a,b)*dir||BY.date(b,a));
  $('costsWho').textContent=[t.name,t.make].filter(Boolean).join(', ');
  $('c-filter').hidden=typing()||!all.length;$('c-from').value=F.from;$('c-to').value=F.to;$('c-span').value=spanOf(F.from,F.to);
  const head=(k,n,r='')=>`<th${r} aria-sort="${k===key?dir>0?'ascending':'descending':'none'}"><button data-by="${k}">${n}${k===key?dir>0?' ↑':' ↓':''}</button></th>`;
  $('c-list').innerHTML=l.length?`<table><thead><tr>${head('date',_('Дата'))}${head('name',_('Назва'))}${head('sum',`${_('Ціна')}, ${unit()}`,' class="r"')}<th></th></tr></thead><tbody>${l.map(c=>`<tr${c.id===added?' class="lit"':''}><td class="nw">${dmy(c.date)}</td><td>${esc(c.name)}</td><td class="r">${cash(c.sum,courseOf(c),2)}</td><td class="r"><button data-fix="${esc(c.id)}">${_('Редагувати')}</button> <button data-cut="${esc(c.id)}">${_('Видалити')}</button></td></tr>`).join('')}</tbody></table>`
    :`<div class="none"><p>${all.length?_('За цей період витрат немає.'):_('Витрат ще немає. Додайте першу.')}</p></div>`;
  // Every expense counts in euros and dollars at its own rate
  const r=course(),sum=l.reduce((s,c)=>s+c.sum/courseOf(c)[cur]*r[cur],0);
  $('c-total').innerHTML=l.length?`${F.from||F.to?_('Разом за період'):_('Разом')}: <b>${cash(sum,r,2)} ${unit()}</b> <small>${_('витрат:')} ${l.length}</small>`:'';
}
/* ---------- adding and correcting ---------- */
function open(c){
  editing=c?.id||'';$('c-date').value=c?.date||today();$('c-name').value=c?.name||'';$('c-sum').value=c?figure(c):'';$('c-err').textContent='';
  // Names typed before are offered again, for any truck
  $('c-names').innerHTML=[...new Set(db.trucks.flatMap(t=>t.costs||[]).map(x=>x.name))].filter(n=>!USUAL.includes(n)).sort(AZ).map(n=>`<option value="${esc(n)}">`).join('');
  $('cost').hidden=false;$('addCost').hidden=$('costsX').hidden=true;draw();$('c-name').focus();
}
function close(){$('cost').hidden=true;$('addCost').hidden=$('costsX').hidden=false}
const leave=()=>{close();draw();$('addCost').focus()};
$('addCost').onclick=()=>open();$('c-no').onclick=leave;$('costsX').onclick=()=>$('costs').close();
$('costs').addEventListener('cancel',e=>{if(typing()){e.preventDefault();leave()}}); // Esc leaves the entry first, then the window
$('c-usual').onclick=e=>{const b=e.target.closest('button');if(b){$('c-name').value=b.textContent;$('c-sum').focus()}};
$('cost').onsubmit=e=>{
  e.preventDefault();const t=its();if(!t)return draw();
  const date=$('c-date').value,name=$('c-name').value.trim().replace(/\s+/g,' '),raw=$('c-sum').value.trim(),fail=(k,s)=>{$('c-err').textContent=s;$(k).focus()};
  if(!dated(date))return fail('c-date',_('Вкажіть дату витрати.'));
  if(!name)return fail('c-name',_('Впишіть назву або виберіть її нижче.'));
  // An untouched price is kept as it is, without rounding
  const old=t.costs?.find(c=>c.id===editing),r=old?courseOf(old):course(),sum=old&&raw===figure(old)?old.sum:val(put(raw),r);
  if(!raw||Number.isNaN(sum))return fail('c-sum',_('Вкажіть ціну числом, не менше нуля.'));
  if(sum>MAX.sum)return fail('c-sum',tooBig('sum',true,r));
  const o=old||{id:uid()};Object.assign(o,{date,name,sum,eur:r.eur,usd:r.usd});if(!old)(t.costs??=[]).push(o);
  if(F.from&&date<F.from||F.to&&date>F.to)F.from=F.to=''; // the saved expense must be seen
  added=o.id;on.keep();leave();$('c-list').querySelector('.lit').scrollIntoView({block:'nearest'});
};
$('c-list').onclick=e=>{
  const d=e.target.closest('button')?.dataset,l=its()?.costs;if(!d||!l)return;added='';
  if(d.by){if(key===d.by)dir=-dir;else{key=d.by;dir=key==='name'?1:-1}draw();$('c-list').querySelector(`[data-by=${key}]`).focus()}
  if(d.fix)open(l.find(c=>c.id===d.fix));
  if(d.cut){
    const id=truck,at=l.findIndex(c=>c.id===d.cut),[c]=l.splice(at,1);close();on.keep();draw();
    on.say(`${_('Видалено')}: ${c.name}, ${cash(c.sum,courseOf(c),2)} ${unit()}.`,()=>{const t=its(id);if(!t)return;(t.costs??=[]).splice(at,0,c);on.keep();draw()});
  }
};
$('c-filter').onchange=e=>{
  const k=e.target.id.slice(2),v=e.target.value;added='';
  if(k==='span'){if(v==='own')return $('c-from').focus();[F.from,F.to]=SPAN[v]()}else F[k]=v;
  draw();
};
