// Customers: the trips made for each of them, the papers sent both ways, the payment and the archive
import{_}from'./lang.js';
import{$,esc,dmy,today}from'./util.js';
import{db}from'./store.js';
import{slide,stuck}from'./motion.js';

/* A trip has three marks: sent (our papers went to the customer), got (theirs went to us) and paid.
   A mark is {at: when it was set, ttn: number of the parcel, '' if skipped}; no mark means not done.
   With all three the trip is ready, and three days after the last one it moves to the customer's archive. */
const STEPS=['sent','got','paid'],REST=3*864e5;
const TEXT={
  sent:{head:_('Ми надіслали документи'),lack:_('наших документів'),ttn:_('ТТН нашого відправлення'),done:_('Записано: ми надіслали документи.')},
  got:{head:_('Вони надіслали документи'),lack:_('їхніх документів'),ttn:_('ТТН їхнього відправлення'),done:_('Записано: вони надіслали документи.')},
  paid:{head:_('Оплатили рейс'),lack:_('оплати'),done:_('Рейс відмічено як оплачений.')}};
const ready=t=>STEPS.every(k=>t[k]),archived=t=>ready(t)&&Date.now()-Math.max(...STEPS.map(k=>t[k].at))>=REST;
export const byId=id=>db.customers.find(c=>c.id===id);
const own=t=>byId(t.customer)?.id??''; // the customer may be deleted already
const AZ=new Intl.Collator('uk',{numeric:true}).compare,sorted=()=>[...db.customers].sort((a,b)=>AZ(a.name,b.name));
export const lit={id:''}; // the trip highlighted after a jump between the journal and the customers

// The state of a trip in a word, and its light: yellow until everything is confirmed, then green
export const state=t=>!ready(t)?_('не готовий'):archived(t)?_('в архіві'):_('готовий');
export const lacks=t=>ready(t)?'':`${_('Ще немає:')} ${STEPS.filter(k=>!t[k]).map(k=>TEXT[k].lack).join(', ')}`;
export const light=(t,word=`<span class="sr">${state(t)}</span>`)=>`<span class="state${ready(t)?' ok':''}" title="${esc(lacks(t))}"><i></i>${word}</span>`;
// The short date has no year if it is the current one
export function payment(t,short){
  const d=t.paid&&today(new Date(t.paid.at));
  return`<small class="${d?'yes':'no'}">${d?`${_('оплачено')} ${dmy(short?d.slice(d.startsWith(today().slice(0,4))?5:2):d)}`:_('не оплачено')}</small>`;
}
// Options for choosing a customer; "+" opens the window for a new one
export const options=none=>{const l=sorted();return id=>`<option value="">${none}</option>${l.map(c=>`<option value="${esc(c.id)}"${c.id===id?' selected':''}>${esc(c.name)}</option>`).join('')}<option value="+">+ ${_('Новий замовник')}</option>`};

/* ---------- the tab ---------- */
let on; // from the main script: say, save, sum, btns, jump
const open=new Set(),shelf=new Set(); // unfolded customers and archives, only for this visit
export const start=o=>on=o;
// Unfolds the customer of the trip, and the archive if the trip is there
export function reveal(t){open.add(own(t));if(archived(t))shelf.add(own(t))}
function tick(t,k){
  const m=t[k],id=esc(t.id),box=`<input type="checkbox" data-step="${k}" data-id="${id}" data-f="${k}-${id}" aria-label="${TEXT[k].head}"${m?' checked':''}>`;
  if(k==='paid')return`<label class="tick">${box}<span>${t.pay==null?'—':on.sum([t])}${payment(t)}</span></label>`;
  if(!m)return`<label class="tick no">${box}<span>${_('не надіслано')}</span></label>`;
  return`<div class="tick">${box}<button class="link" data-ttn="${k}" data-id="${id}" data-f="n${k}-${id}" title="${_('Змінити номер ТТН')}">${m.ttn?esc(m.ttn):_('без ТТН')}</button></div>`;
}
const line=t=>`<tr data-trip="${esc(t.id)}"${t.id===lit.id?' class="lit"':''}><td class="nw">${light(t)}${dmy(t.date)}</td><td>${esc(t.way)}<small>${esc([t.driver,t.truck].filter(Boolean).join(', '))}</small></td>${STEPS.map(k=>`<td>${tick(t,k)}</td>`).join('')}<td><button data-show="${esc(t.id)}">${_('Показати в журналі')}</button></td></tr>`;
const fold=(kind,id,is,name)=>`<button class="more" data-${kind}="${esc(id)}" data-f="${kind}-${esc(id)}" aria-expanded="${is}"><span>${name}</span></button>`;
function group(c,l){
  const id=c?.id??'',is=open.has(id),old=l.filter(archived),wait=l.filter(t=>!ready(t)).length,debt=l.filter(t=>!t.paid&&t.pay);
  return`<tbody><tr data-client${l.some(t=>t.id===lit.id)?' class="lit"':''}>${c?`<td>${fold('firm',id,is,esc(c.name))}</td>${[c.phone,c.edrpou,c.contact].map(x=>`<td class="copy">${esc(x)||'—'}</td>`).join('')}`:`<td colspan="4">${fold('firm',id,is,`${_('Рейси без замовника')}<small>${_('Замовника можна вибрати в журналі.')}</small>`)}</td>`}<td>${wait?`<span class="state"><i></i>${wait}</span>`:'—'}</td><td class="r">${debt.length?on.sum(debt):'—'}</td><td class="r">${c?on.btns('customers',id):''}</td></tr>`
    +(is?`<tr class="sub"><td colspan="7"><div data-list="${esc(id)}">${l.length?`<table><thead><tr><th>${_('Завантаження')}</th><th>${_('Маршрут')}</th>${STEPS.map(k=>`<th>${TEXT[k].head}</th>`).join('')}<th></th></tr></thead><tbody>${l.filter(t=>!archived(t)).map(line).join('')}${old.length?`<tr><td colspan="6">${fold('shelf',id,shelf.has(id),`${_('Архів, рейсів:')} ${old.length}`)}</td></tr>${shelf.has(id)?old.map(line).join(''):''}`:''}</tbody></table>`:`<p class="mut">${_('Рейсів для цього замовника ще немає. Виберіть його у формі маршруту або в журналі.')}</p>`}</div></td></tr>`:'')+'</tbody>';
}
export function draw(){
  const box=$('l-customers'),f=box.contains(document.activeElement)&&document.activeElement.dataset.f; // the focus stays where it was
  const at=t=>`${t.date} ${t.loadTime||''}`,by={};for(const t of[...db.trips].sort((a,b)=>at(b).localeCompare(at(a))))(by[own(t)]??=[]).push(t);
  box.innerHTML=(db.customers.length?'':`<div class="none"><p>${_('Замовників ще немає. Додайте першого, а потім вибирайте його у формі маршруту або в журналі.')}</p></div>`)
    +(db.customers.length||by['']?`<div class="scroll"><table class="firms"><thead><tr><th>${_('Назва фірми')}</th><th>${_('Телефон')}</th><th>${_('Код ЄДРПОУ')}</th><th>${_('Логіст')}</th><th>${_('Не готові')}</th><th class="r">${_('Не оплачено')}</th><th></th></tr></thead>${sorted().map(c=>group(c,by[c.id]||[])).join('')}${by['']?group(null,by['']):''}</table></div>`:'');
  if(f)box.querySelector(`[data-f="${CSS.escape(f)}"]`)?.focus({preventScroll:true});
}
/* Unfolds a customer (kind: firm) or an archive (shelf), or folds it back. What goes away stays under its row until the movement ends */
function turn(kind,id){
  const at=k=>$('l-customers').querySelector(`[data-${k}="${CSS.escape(id)}"]`),row=()=>at(kind).closest('tr'),tall=()=>at('list')?.offsetHeight||0;
  const set=kind==='firm'?open:shelf,y=row().getBoundingClientRect().top,k=+getComputedStyle(at(kind)).getPropertyValue('--k'),from=tall(),gone=[];
  if(set.delete(id))for(let r=row();r=r.nextElementSibling;)gone.push(r);else set.add(id);
  draw();const to=tall();for(const r of gone)r.inert=true;row().after(...gone);
  slide(at('list'),from,to,row(),y,k,stuck(document.querySelector('aside')),set.has(id)?innerHeight-12:Infinity).then(()=>gone.forEach(r=>r.remove()));
}
$('l-customers').addEventListener('click',e=>{
  const x=e.target,b=x.closest('button')?.dataset,trip=id=>db.trips.find(t=>t.id===id);
  if(x.dataset.step){e.preventDefault();return step(trip(x.dataset.id),x.dataset.step)} // drawn anew only if the mark is really set
  if(b?.ttn)return ask(trip(b.id),b.ttn);
  if(b?.show)return on.jump('trips',b.show);
  if(b?.shelf!==undefined)return turn('shelf',b.shelf);
  if(b&&b.firm===undefined)return; // editing and deleting belong to the main script
  const r=x.closest('[data-client]');if(r&&!x.closest('.copy'))turn('firm',r.querySelector('[data-firm]').dataset.firm);
});

/* ---------- marks ---------- */
function put(t,k,m,text){
  const{id}=t,was=t[k],set=v=>{const t=db.trips.find(x=>x.id===id);if(!t)return;if(v)t[k]=v;else delete t[k];on.save()};
  set(m);on.say(m&&!was&&ready(t)?_('Рейс готовий. Через 3 дні він перейде в архів.'):text,()=>set(was));
}
function step(t,k){if(t[k])put(t,k,null,_('Галочку знято.'));else if(k==='paid')put(t,k,{at:Date.now()},TEXT.paid.done);else ask(t,k)}
// The papers are marked only with the number of the parcel, or after the warning
let asked,warned;
function ask(t,k){
  asked={id:t.id,k};warned=false;
  $('docT').textContent=TEXT[k].head;$('docWhat').textContent=`${dmy(t.date)}, ${t.way}`;$('docL').textContent=TEXT[k].ttn;$('ttn').value=t[k]?.ttn||'';$('docErr').textContent='';
  $('skip').hidden=!!t[k];$('skip').classList.remove('warn');$('skip').textContent=_('Примусово пропустити без ТТН');$('doc').showModal();$('ttn').select();
}
function answer(ttn){
  const{id,k}=asked,t=db.trips.find(x=>x.id===id);$('doc').close();if(!t)return; // deleted in another window meanwhile
  put(t,k,{at:t[k]?.at||Date.now(),ttn},t[k]?_('Номер ТТН змінено.'):TEXT[k].done);
}
$('docForm').onsubmit=e=>{e.preventDefault();const n=$('ttn').value.trim().replace(/\s+/g,' ');if(n)return answer(n);$('docErr').textContent=_('Впишіть номер ТТН.');$('ttn').focus()};
$('docNo').onclick=()=>$('doc').close();
$('skip').onclick=()=>{
  if(warned)return answer('');
  warned=true;$('skip').classList.add('warn');$('skip').textContent=_('Усе одно пропустити');$('docErr').textContent=_('Увага: без ТТН посилку не знайти, якщо вона загубиться, і не довести, що документи надіслано. Номер можна вписати й пізніше.');
};
