import{_,lang,setLang,page}from'./lang.js';
import{$,esc,uid,num,fmt,uah,hm,land,today}from'./util.js';
import{db,load,save,replace,valid,normal,blankCalc,broken,onOutside}from'./store.js';
import{RULES,rate}from'./tolls.js';
import{find,nearCity,rename,routes,places,why}from'./geo.js';
import{FUEL,INFO,fresh}from'./fuel.js';
import*as view from'./map.js';

const DIM={height:4,length:16.5,axles:5,euro:6};
const driver=id=>db.drivers.find(d=>d.id===id),truck=id=>db.trucks.find(t=>t.id===id);
const FULL=40; // tonnes in total when the cargo weight is not entered
// Trucks saved before the cargo field had only `weight`, meant as the total: take it as the truck's own weight if it is that small
const tare=t=>t?.tare||(t?.weight<=25?t.weight:15);
const loaded=()=>String(db.calc.cargo).trim()!=='';
const gross=t=>loaded()?tare(t)+(num(db.calc.cargo)||0):Math.max(FULL,tare(t));
const car=()=>{const t=truck(db.calc.truck);return{weight:gross(t),...Object.fromEntries(Object.keys(DIM).map(k=>[k,t?.[k]||DIM[k]]))}};
const eur=()=>num(db.set.eur)||INFO.eur;
page();load();
if(db.calc.price==='')db.calc.price=String(FUEL.UA.uah).replace('.',',');

/* ---------- messages and saving ---------- */
let msgT,undo;
function say(t,back){$('msg').firstChild.textContent=t;undo=back;$('msg').lastElementChild.hidden=!back;$('msg').hidden=false;clearTimeout(msgT);msgT=setTimeout(()=>$('msg').hidden=true,back?9000:5000)}
$('msg').lastElementChild.onclick=()=>{undo?.();$('msg').hidden=true};
function keep(){
  const ok=save();$('saved').className=ok?'':'bad';
  $('saved').textContent=ok?_('Збережено'):_('Дані не зберігаються');
  if(!ok)say(broken?_('Збережені раніше дані не читаються, тому зміни не записуються.'):_('Браузер не дозволяє зберігати дані. Вийдіть із приватного режиму.'));
}

/* ---------- menu ---------- */
const NAV=[['route',_('Маршрут'),'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.500"/>'],['trips',_('Журнал'),'<rect x="3.500" y="4" width="17" height="16" rx="2"/><path d="M3.500 9.500h17M3.500 14.700h17M9.500 9.500V20"/>'],['trucks',_('Машини'),'<path d="M2.500 6h11v11h-11zM13.500 10h4l4 3.500V17h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="17.500" cy="18" r="2"/>'],['drivers',_('Водії'),'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>'],['rates',_('Тарифи'),'<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M5 10h10M15 8l4 3v6.500a1.500 1.500 0 0 0 3 0"/>']];
$('nav').innerHTML=NAV.map(([k,n,i])=>`<a href="#${k}" title="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg><span>${n}</span></a>`).join('');
function show(){
  const k=NAV.some(n=>n[0]===location.hash.slice(1))?location.hash.slice(1):'route';
  for(const[n]of NAV){$('v-'+n).hidden=n!==k;const a=document.querySelector(`nav [href="#${n}"]`);n===k?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')}
  if(k==='route')view.resize();
}
addEventListener('hashchange',show);

/* ---------- hints ---------- */
const HINT={
  cargo:_('Скільки важить вантаж у цьому рейсі. Разом із вагою фури дає загальну вагу, за якою маршрут обходить дороги й мости з обмеженням. Порожня фура: впишіть 0.'),
  empty:_('Кілометри без вантажу: до місця завантаження або назад додому. Солярка на них теж витрачається, тому вони додаються до вартості рейсу.'),
  price:_('Ціна, за якою ви заправляєтесь. Середні ціни по країнах є в розділі «Тарифи».'),
  pay:_('Скільки замовник платить за цей рейс. Від цієї суми віднімаються витрати, і виходить прибуток.'),
  other:_('Віньєтка: оплачений дозвіл їздити дорогами країни певний час. Митниця: збори й послуги на кордоні.'),
  p25:_('Скільки треба взяти за рейс, щоб після всіх витрат залишилась чверть оплати.'),
  rate:_('Скільки літрів солярки машина витрачає на 100 км. Програма не змінює це число залежно від вантажу.'),
  tare:_('Тягач разом із порожнім причепом. Вага вантажу вписується окремо для кожного рейсу.'),
  axles:_('Осі тягача й причепа разом. Звичайна фура має 5.'),
  euro:_('Клас двигуна за викидами, вказаний у документах на машину. Від нього залежить плата за дороги.')};
const hint=k=>`<i class="tip" tabindex="0" role="note" data-h="${k}" aria-label="${esc(HINT[k])}"></i>`;
document.querySelectorAll('.tip').forEach(e=>e.outerHTML=hint(e.dataset.h));
function tipOn(e){
  const t=e.target.closest?.('.tip'),b=$('tip');if(!t){if(b.matches(':popover-open'))b.hidePopover();return}
  b.textContent=HINT[t.dataset.h];if(b.matches(':popover-open'))b.hidePopover();b.showPopover();
  const r=t.getBoundingClientRect(),w=b.offsetWidth,h=b.offsetHeight;
  b.style.left=Math.max(8,Math.min(r.left+r.width/2-w/2,innerWidth-w-8))+'px';b.style.top=(r.top-h-8>8?r.top-h-8:r.bottom+8)+'px';
}
document.addEventListener('mouseover',tipOn);document.addEventListener('focusin',tipOn);
document.addEventListener('scroll',()=>tipOn({target:document}),true);
document.addEventListener('click',e=>{if(e.target.closest('.tip'))e.preventDefault()});

/* ---------- calculation ---------- */
let found=[],picked=0,job=0,busy=false,pois=[],poiState='';
const variant=()=>found[picked];
function tollUah(v,euro=car().euro){let s=0;for(const[cc,x]of Object.entries(v.by))s+=x.main*num(rate(cc,true,euro,db.set))+x.other*num(rate(cc,false,euro,db.set));return s*eur()}
function compute(c,t){
  const km=num(c.km),total=km+num(c.empty),litres=t?total*t.rate/100:NaN,fuel=litres*num(c.price),toll=num(c.toll),other=c.extras.reduce((s,e)=>s+num(e.sum),0),extra=toll+other,cost=fuel+extra,pay=num(c.pay);
  return{total,litres,fuel,toll,other,extra,cost,pay,profit:pay-cost,perKm:cost/total,paid:String(c.pay).trim()!==''};
}
// Cost of an option: the same trip with its own distance and tolls
const cost=v=>{const c=db.calc;return compute({...c,km:String(Math.round(v.km)),toll:String(Math.round(tollUah(v)))},truck(c.truck)).cost};
const COL=['#0f7b5f','#e07a00','#6d4bd1'];
function result(){
  const c=db.calc,t=truck(c.truck),r=compute(c,t),miss=[];
  document.querySelectorAll('#panel [inputmode]').forEach(e=>e.classList.toggle('bad',Number.isNaN(num(e.value))));
  if(!t)miss.push(_('машину'));if(!num(c.km))miss.push(_('відстань'));if(!num(c.price))miss.push(_('ціну солярки'));
  $('truckInfo').innerHTML=t?`${_('Розхід')} ${fmt(t.rate,1)} ${_('л на 100 км,')} ${car().axles} ${_('осей, Євро')} ${car().euro}${_('. Водій:')} ${esc(driver(t.driver)?.name||_('не вибраний'))}.<br>${loaded()?`${_('Фура')} ${fmt(tare(t),1)} ${_('т')} + ${_('вантаж')} ${fmt(num(c.cargo)||0,1)} ${_('т')} = <b>${fmt(gross(t),1)} ${_('т')}</b>.${gross(t)>FULL?` <span class="over">${_('Понад 40 т: у більшості країн для цього потрібен дозвіл.')}</span>`:''}`:_('Вагу вантажу не вписано, тому маршрут рахується для 40 т.')}`:db.trucks.length?_('Виберіть машину, щоб порахувати вартість.'):`${_('Машин ще немає.')} <a href="#trucks">${_('Додати машину')}</a>`;
  const n=c.extras.length;$('extraN').textContent=n?` (${n})`:'';
  const bad=[c.km,c.cargo,c.empty,c.price,c.pay,c.toll,...c.extras.map(e=>e.sum)].some(x=>Number.isNaN(num(x)));
  if(bad||miss.length){
    $('result').innerHTML=`<div><p class="mut">${_('Розрахунок рейсу')}</p><p>${bad?_('Перевірте підсвічені поля: там має бути число, не менше нуля.'):`${_('Вкажіть')} `+miss.join(', ')+'.'}</p></div>`;
    return drawVariants();
  }
  const kv=[[_('Пробіг'),fmt(r.total)+` ${_('км')}`],[_('Солярка'),`${fmt(r.litres)} ${_('л,')} ${uah(r.fuel)}`],[_('Платні дороги'),uah(r.toll)],[_('Інші витрати'),uah(r.other)],[_('Вартість рейсу'),uah(r.cost)],[_('Вартість 1 км'),fmt(r.perKm,2)+` ${_('грн')}`]];
  if(r.paid)kv.push([_('Прибуток з 1 км'),fmt(r.profit/r.total,2)+` ${_('грн')}`],[`${_('Оплата для прибутку 25%')} ${hint('p25')}`,uah(r.cost/.75)]);
  const date=$('tripDate')?.value||today();
  $('result').innerHTML=`<div><p class="mut">${!r.paid?_('Вартість рейсу'):r.profit<0?_('Збиток'):_('Прибуток')}</p><p class="big${r.paid&&r.profit<0?' loss':''}">${uah(r.paid?Math.abs(r.profit):r.cost)}</p><p class="mut">${!r.paid?_('Вкажіть оплату за рейс, щоб побачити прибуток.'):r.pay?fmt(r.profit/r.pay*100,1)+_('% від оплати, без зарплати водія.'):_('Без зарплати водія.')}</p></div><dl class="kv">${kv.map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><div class="conf"><p class="mut">${_('Підтверджений рейс потрапить у журнал із цими цифрами.')}</p><label>${_('Дата рейсу')}<input id="tripDate" type="date" value="${esc(date)}"></label><button class="main" id="confirm">${_('Підтвердити рейс')}</button></div>`;
  $('confirm').onclick=confirmTrip;
  drawVariants();
}
function labels(){
  if(!found.length)return[];
  const t=!!truck(db.calc.truck)&&num(db.calc.price)>0,c=found.map(v=>t?cost(v):tollUah(v)),fast=found.reduce((m,v,i)=>v.sec<found[m].sec?i:m,0),eco=c.reduce((m,x,i)=>x<c[m]-1?i:m,fast);
  return found.map((v,i)=>({i,c:c[i],t,fast:i===fast,eco:i===eco,n:i===fast&&i===eco?_('Швидкий і економний'):i===fast?_('Швидкий'):i===eco?_('Економний'):_('Інший варіант')}));
}
function drawVariants(){
  $('variants').innerHTML=labels().map(l=>{const v=found[l.i];return`<button type="button" class="var" data-var="${l.i}" aria-pressed="${l.i===picked}"><i style="background:${COL[l.i%3]}"></i><b>${l.n}</b><strong>${l.t?uah(l.c):''}</strong><small>${fmt(v.km)} ${_('км,')} ${hm(v.sec)}<br>${_('Платні дороги:')} ${uah(tollUah(v))}</small></button>`}).join('');
}
$('variants').onclick=e=>{const b=e.target.closest('[data-var]');if(b)pick(+b.dataset.var)};
const popup=()=>{const v=variant(),l=labels()[picked];return`<b>${hm(v.sec)}</b><br>${fmt(v.km)} ${_('км')}${l.t?`<br>${_('Вартість:')} `+uah(l.c):''}`};
function pick(i,fit=false){
  picked=i;const v=variant();
  Object.assign(db.calc,{km:String(Math.round(v.km)),toll:String(Math.round(tollUah(v)))});
  $('km').value=db.calc.km;$('toll').value=db.calc.toll;keep();result();
  view.draw(found.map((x,n)=>({...x,color:COL[n%3]})),picked,popup(),fit);
  pois=[];view.marks(v.marks);about();more();
}
async function more(){
  const n=job,v=variant();poiState='load';layerNote();
  try{const p=await places(v,car());if(n!==job||v!==variant())return;pois=p;poiState='ok';view.marks(v.marks.concat(p))}
  catch{if(n!==job||v!==variant())return;poiState='fail'}
  layerNote();about();
}

/* ---------- below the map ---------- */
function about(){
  const v=variant();$('along').hidden=!v;if(!v)return;
  const k=car().euro,risk=Object.keys(v.by).filter(c=>c==='BY'||c==='RU');
  const list=v.runs.map(([a,b])=>({km:v.cum[a],k:'toll',t:`${_('Платна ділянка, близько')} ${fmt(v.cum[b]-v.cum[a])} ${_('км')}`})).filter((x,i)=>v.cum[v.runs[i][1]]-x.km>=1).concat(v.marks,pois.filter(p=>p.k==='customs'||p.k==='limit')).sort((a,b)=>a.km-b.km);
  $('along').innerHTML=`<h2>${_('Країни й платні дороги')}</h2>${risk.length?`<p class="warn">${_('Маршрут проходить через')} ${risk.map(c=>c==='BY'?_('Білорусь'):_('Росію')).join(` ${_('і')} `)}${_(". Додайте проміжну зупинку, щоб об'їхати.")}</p>`:''}${v.outskirts?`<p>${_('В одному з міст вантажівці не можна до центру, тому маршрут веде до найближчої дозволеної дороги.')}</p>`:''}${v.traced?'':`<p class="warn">${_('Частину країн і платних доріг визначити не вдалося. Розрахуйте маршрут ще раз.')}</p>`}
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th class="r">${_('Відстань')}</th><th class="r">${_('Платні дороги')}</th><th class="r">${_('Плата')}</th><th>${_('Як платити')}</th></tr></thead><tbody>${Object.entries(v.by).filter(([,x])=>x.km>=.5).map(([c,x])=>{const l=x.main+x.other,s=(x.main*num(rate(c,true,k,db.set))+x.other*num(rate(c,false,k,db.set)))*eur(),R=RULES[c];return`<tr><td class="nw">${esc(land(c))}</td><td class="r">${fmt(x.km)} ${_('км')}</td><td class="r">${l>=1?fmt(l)+` ${_('км')}`:'—'}</td><td class="r">${s?uah(s):'—'}</td><td>${R?esc(R.t)+(R.u?` <a href="${R.u}" target="_blank" rel="noopener">${_('Докладніше')}</a>`:''):c==='UA'?'':_('Перевірте правила для вантажівок у цій країні.')}</td></tr>`}).join('')}</tbody></table></div>
  <p class="mut">${_('Плата за дороги приблизна: кілометри помножені на ставку для')} ${k>=5?_('Євро 5–6'):_('Євро 5–6 (для старших класів тариф вищий)')}${_(', 40 т і 5 осей. Ставки можна змінити в розділі')} <a href="#rates">${_('Тарифи')}</a>${_('. Час рахується без відпочинку водія, заторів і черг на кордоні.')}</p>
  ${list.length?`<h2>${_('Що на маршруті')}</h2><div class="scroll"><table><tbody>${list.map(x=>`<tr><td class="nw">${fmt(x.km)} ${_('км')}</td><td>${view.KINDS[x.k].n}</td><td>${esc(x.t)}</td></tr>`).join('')}</tbody></table></div>`:''}
  <p class="mut">${_('Дані з OpenStreetMap і GeoNames. Закриті дороги й пункти пропуску можуть показуватись як відкриті.')}</p>`;
}
const layerNote=()=>view.note(poiState==='load'?_('Шукаємо митниці, стоянки й заправки…'):poiState==='fail'?_('Митниці, стоянки, заправки й обмеження зараз недоступні: сервіс із цими даними не відповідає.'):'');

/* ---------- stops ---------- */
const stops=()=>db.calc.stops;
let texts=stops().map(s=>s?.label||'');
function drawStops(){
  const n=stops().length;
  $('stops').innerHTML=stops().map((s,i)=>`<div class="stop"><span class="dot${i?'':' a'}">${String.fromCharCode(65+i)}</span><input id="st${i}" data-st="${i}" aria-label="${i?i===n-1?_('Куди'):_('Проміжна зупинка'):_('Звідки')}" placeholder="${i?i===n-1?_('Куди'):_('Проміжна зупинка'):_('Звідки')}" value="${esc(texts[i])}">${n>2?`<button type="button" data-rm="${i}" aria-label="${_('Прибрати зупинку')}">×</button>`:'<span></span>'}<div class="sug" id="sg${i}" hidden></div></div>`).join('');
  $('addStop').hidden=n>9;
  view.stops(stops());
  const k=stops().findIndex(s=>!s);$('hint').textContent=found.length||busy?'':k<0?'':k?k===n-1?_('Клацніть на карті, щоб поставити кінець маршруту.'):_('Клацніть на карті, щоб поставити зупинку.'):_('Клацніть на карті, щоб поставити початок маршруту, або впишіть місто зліва.');
}
let sugT,sugN=0;
const closeSug=()=>document.querySelectorAll('.sug').forEach(u=>u.hidden=true);
function changed(){found=[];picked=0;job++;pois=[];busy=false;$('go').disabled=false;view.clear();$('along').hidden=true;layerNote();keep();drawVariants()}
$('stops').addEventListener('input',e=>{
  const i=+e.target.dataset.st;texts[i]=e.target.value;stops()[i]=null;changed();view.stops(stops());
  clearTimeout(sugT);const n=++sugN,q=e.target.value.trim();
  sugT=setTimeout(async()=>{
    const u=$('sg'+i);if(q.length<2){u.hidden=true;return}
    let h;try{const l=await find(q);if(n!==sugN)return;u._l=l;h=l.length?l.map((x,k)=>`<button type="button" data-pick="${i}" data-k="${k}">${esc(x.label)} <span class="mut">${esc(x.sub)}</span></button>`).join(''):`<p class="mut">${_('Нічого не знайдено. Спробуйте іншу назву або клацніть на карті.')}</p>`}
    catch(x){if(n!==sugN)return;h=`<p>${esc(why(x))}</p>`}
    u.innerHTML=h;u.hidden=false;
  },250);
});
$('stops').addEventListener('keydown',e=>{if(e.key==='Escape')closeSug()});
$('stops').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.pick){const x=$('sg'+d.pick)._l[d.k];setStop(+d.pick,x)}
  if(d.rm){stops().splice(+d.rm,1);texts.splice(+d.rm,1);changed();drawStops()}
});
document.addEventListener('click',e=>{if(!e.target.closest('.stop'))closeSug()});
function setStop(i,x){sugN++;stops()[i]={label:x.label,lat:x.lat,lon:x.lon};texts[i]=x.label;changed();drawStops()}
$('addStop').onclick=()=>{const i=stops().length-1;stops().splice(i,0,null);texts.splice(i,0,'');changed();drawStops();$('st'+i).focus()};
$('swap').onclick=()=>{stops().reverse();texts.reverse();changed();drawStops()};
async function onMap(lat,lon,i=stops().findIndex(s=>!s)){
  if(i<0)return;
  const again=found.length>0;setStop(i,{label:`${lat.toFixed(3)}, ${lon.toFixed(3)}`,lat,lon});
  const s=stops()[i],n=await nearCity(lat,lon);if(stops()[i]!==s)return;
  s.label=texts[i]=n;keep();drawStops();if(again)build();
}

/* ---------- route search ---------- */
function blocked(b){
  if(!b)return _('Для цієї машини не знайдено дороги між зупинками. Поставте зупинку ближче до великої дороги.');
  const c=car(),between=`${b.pair[0].label} – ${b.pair[1].label}: `;
  if(b.limit)return between+{height:`${_('дорогу закриває висота машини,')} ${fmt(c.height,2)} ${_('м')}`,weight:`${_('дорогу закриває загальна вага,')} ${fmt(c.weight,1)} ${_('т')}`,length:`${_('дорогу закриває довжина машини,')} ${fmt(c.length,2)} ${_('м')}`}[b.limit]+`. ${_('Перевірте це число або додайте проміжну зупинку.')}`;
  return between+_('не знайдено дороги для вантажівки. Поставте одну з цих зупинок ближче до великої дороги.');
}
async function build(){
  const n=++job;clearTimeout(sugT);sugN++;closeSug();$('err').textContent='';
  const e=texts.findIndex((t,i)=>!stops()[i]&&!t.trim());
  if(e>=0){$('err').textContent=_('Заповніть усі зупинки.');tab('way');$('st'+e).focus();return}
  busy=true;$('go').disabled=true;$('hint').textContent=_('Шукаємо маршрут…');
  try{
    for(let i=0;i<stops().length;i++)if(!stops()[i]){
      const l=await find(texts[i].trim());if(n!==job)return;
      if(!l.length){$('err').textContent=`${_('Не знайдено «')}${texts[i]}${_('». Спробуйте іншу назву або клацніть на карті.')}`;return}
      stops()[i]={label:l[0].label,lat:l[0].lat,lon:l[0].lon};texts[i]=l[0].label;
    }
    const f=await routes(stops(),car(),db.calc.mode);if(n!==job)return;
    const ok=f.filter(v=>!v.by.BY&&!v.by.RU);found=ok.length?ok:f;
    const l=labels(),fast=l.find(x=>x.fast),eco=l.find(x=>x.eco)||fast;
    if(db.calc.mode!=='both'){const k=db.calc.mode==='fast'?fast:eco;found=[found[k.i]]}
    busy=false;drawStops();
    pick(db.calc.mode==='both'?fast.i:0,true);
  }catch(x){if(n===job)$('err').textContent=x.status===400?blocked(x.blame):why(x)}
  finally{if(n===job){busy=false;$('go').disabled=false;if(!found.length)drawStops();else $('hint').textContent=''}}
}
$('panel').onsubmit=e=>{e.preventDefault();build()};
$('fresh').onclick=()=>{
  const old=structuredClone(db.calc);
  Object.assign(db.calc,{...blankCalc(),truck:old.truck,price:old.price,mode:old.mode});texts=['',''];changed();fill();tab('way');
  say(_('Почато новий маршрут.'),()=>{db.calc=old;texts=stops().map(s=>s?.label||'');keep();fill()});
};
$('mode').insertAdjacentHTML('beforeend',[['fast',_('Швидкий'),_('Найшвидший')],['eco',_('Економний'),_('Найдешевший')],['both',_('Обидва'),_('Порівняти')]].map(([k,a,b])=>`<label><input type="radio" name="mode" value="${k}" id="m-${k}"><span>${a}<small>${b}</small></span></label>`).join(''));
$('mode').onchange=e=>{db.calc.mode=e.target.value;keep();if(found.length)build()};

/* ---------- fields ---------- */
function tab(n){for(const k of['way','extra']){$('t-'+k).setAttribute('aria-selected',k===n);$('p-'+k).hidden=k!==n}}
$('t-way').onclick=()=>tab('way');$('t-extra').onclick=()=>tab('extra');
function drawExtras(){$('extras').innerHTML=db.calc.extras.map((e,i)=>`<div class="x"><input id="xn${i}" data-x="${i}" data-k="name" aria-label="${_('Назва витрати')}" placeholder="${_('Назва')}" value="${esc(e.name)}"><input id="xs${i}" data-x="${i}" data-k="sum" aria-label="${_('Сума, грн')}" placeholder="${_('грн')}" inputmode="decimal" value="${esc(e.sum)}"><button type="button" data-xrm="${i}" aria-label="${_('Прибрати витрату')}">×</button></div>`).join('')}
$('quick').innerHTML=[_('Ремонт'),_('Стоянка'),_('Віньєтка'),_('Митниця'),_('Інше')].map(n=>`<button type="button" data-xadd="${n}">+ ${n}</button>`).join('');
$('panel').addEventListener('input',e=>{
  const el=e.target;
  if(el.matches('[data-c]'))db.calc[el.id]=el.value;else if(el.dataset.x)db.calc.extras[el.dataset.x][el.dataset.k]=el.value;else return;
  keep();result();
});
$('p-extra').addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.xadd){const o=d.xadd===_('Інше');db.calc.extras.push({name:o?'':d.xadd,sum:''});keep();drawExtras();result();$((o?'xn':'xs')+(db.calc.extras.length-1)).focus()}
  if(d.xrm){db.calc.extras.splice(+d.xrm,1);keep();drawExtras();result()}
});
$('cargo').onchange=()=>{if(found.length&&!Number.isNaN(num(db.calc.cargo)))build()};
$('truck').onchange=()=>{db.calc.truck=$('truck').value;keep();result();if(found.length)build()};
function fill(){
  $('truck').innerHTML=`<option value="">${_('Виберіть машину')}</option>`+db.trucks.map(t=>`<option value="${esc(t.id)}">${esc([t.name,t.make].filter(Boolean).join(', '))}</option>`).join('');
  $('truck').value=db.calc.truck;
  document.querySelectorAll('[data-c]').forEach(e=>e.value=db.calc[e.id]);
  $('m-'+db.calc.mode).checked=true;
  $('tollInfo').textContent=_("Сума з'являється сама після розрахунку маршруту. Її можна виправити.");
  drawStops();drawExtras();result();
}

/* ---------- trucks and drivers ---------- */
const btns=(k,id)=>`<button data-edit="${k}" data-id="${esc(id)}">${_('Редагувати')}</button> <button data-del="${k}" data-id="${esc(id)}">${_('Видалити')}</button>`;
function lists(){
  $('l-trucks').innerHTML=db.trucks.length?`<div class="scroll"><table><thead><tr><th>${_('Назва')}</th><th>${_('Марка')}</th><th class="r">${_('Розхід, л на 100 км')}</th><th>${_('Параметри')}</th><th>${_('Водій')}</th><th></th></tr></thead><tbody>${db.trucks.map(t=>`<tr><td>${esc(t.name)}</td><td>${esc(t.make)||'—'}</td><td class="r">${fmt(t.rate,1)}</td><td>${fmt(tare(t),1)} ${_('т,')} ${t.axles||DIM.axles} ${_('осей, Євро')} ${t.euro||DIM.euro}</td><td>${esc(driver(t.driver)?.name)||_('Не вибраний')}</td><td class="r">${btns('trucks',t.id)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="none"><p>${_('Машин ще немає. Додайте першу, щоб рахувати вартість рейсів.')}</p></div>`;
  $('l-drivers').innerHTML=db.drivers.length?`<div class="scroll"><table><thead><tr><th>${_("Ім'я")}</th><th>${_('Телефон')}</th><th>${_('Примітка')}</th><th>${_('Машина')}</th><th></th></tr></thead><tbody>${db.drivers.map(d=>`<tr><td>${esc(d.name)}</td><td class="nw">${esc(d.phone)||'—'}</td><td>${esc(d.note)||'—'}</td><td>${esc(db.trucks.filter(t=>t.driver===d.id).map(t=>t.name).join(', '))||'—'}</td><td class="r">${btns('drivers',d.id)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="none"><p>${_('Водіїв ще немає. Додайте водія, щоб вибирати його для машини.')}</p></div>`;
}
let editing;
const inp=(k,n,v,x='')=>`<label${x.includes('full')?' class="full"':''}>${n}<input id="f-${k}" value="${esc(v)}"${x.includes('num')?' inputmode="decimal"':''}></label>`;
const sel=(k,n,o,v,c='')=>`<label${c&&' class="full"'}>${n}<select id="f-${k}">${o.map(([a,b])=>`<option value="${esc(a)}"${String(a)===String(v)?' selected':''}>${esc(b)}</option>`).join('')}</select></label>`;
const dot=x=>lang==='en'?String(x??''):String(x??'').replace('.',',');
function form(kind,id){
  const T=kind==='trucks',o=(T?truck:driver)(id)||{};editing={kind,id};
  $('dlgT').textContent=(id?`${_('Редагувати')} `:`${_('Додати')} `)+(T?_('машину'):_('водія'));$('ferr').textContent='';
  $('fields').innerHTML=T?inp('name',_('Назва або номер'),o.name,'full')+inp('make',_('Марка'),o.make)+inp('rate',`${_('Розхід, л на 100 км')} ${hint('rate')}`,dot(o.rate),'num')+sel('driver',_('Водій'),[['',_('Не вибраний')],...db.drivers.map(d=>[d.id,d.name])],o.driver||'','full')
    +inp('tare',`${_('Вага фури без вантажу, т')} ${hint('tare')}`,dot(tare(o)),'num')+sel('axles',`${_('Осі')} ${hint('axles')}`,[[5,_('5 або більше')],[4,'4'],[3,'3'],[2,'2']],o.axles||DIM.axles)+inp('height',_('Висота, м'),dot(o.height||DIM.height),'num')+inp('length',_('Довжина, м'),dot(o.length||DIM.length),'num')+sel('euro',`${_('Екологічний клас')} ${hint('euro')}`,[[6,_('Євро 6')],[5,_('Євро 5')],[4,_('Євро 4')],[3,_('Євро 3 і старші')]],o.euro||DIM.euro,'full')
    :inp('name',_("Ім'я"),o.name,'full')+inp('phone',_('Телефон'),o.phone,'full')+inp('note',_('Примітка'),o.note,'full');
  $('dlg').showModal();$('f-name').focus();
}
$('form').onsubmit=e=>{
  e.preventDefault();const{kind,id}=editing,val=k=>$('f-'+k).value.trim(),fail=(k,t)=>{$('ferr').textContent=t;$('f-'+k).focus()};
  if(!val('name'))return fail('name',kind==='trucks'?_('Вкажіть назву машини.'):_("Вкажіть ім'я водія."));
  let o;
  if(kind==='trucks'){
    o={name:val('name'),make:val('make'),driver:val('driver'),axles:+val('axles'),euro:+val('euro')};
    for(const[k,n,max]of[['rate',_('розхід'),150],['tare',_('вагу фури'),60],['height',_('висоту'),5],['length',_('довжину'),30]]){o[k]=num(val(k));if(!(o[k]>0))return fail(k,`${_('Вкажіть')} ${n} ${_('числом, більшим за нуль.')}`);if(o[k]>max)return fail(k,`${_('Завелике число. Найбільше значення:')} ${max}.`)}
  }else o={name:val('name'),phone:val('phone'),note:val('note')};
  const old=id&&db[kind].find(x=>x.id===id);
  if(old)Object.assign(old,o);else{o.id=uid();db[kind].push(o);if(kind==='trucks'&&!db.calc.truck)db.calc.truck=o.id}
  $('dlg').close();keep();lists();if(found.length&&old&&old.id===db.calc.truck)changed();fill();
};
$('cancel').onclick=()=>$('dlg').close();
document.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.add)form(d.add);if(d.edit)form(d.edit,d.id);
  if(d.del){
    const was={trucks:structuredClone(db.trucks),drivers:structuredClone(db.drivers),t:db.calc.truck},o=db[d.del].find(x=>x.id===d.id),all=()=>{keep();lists();fill()};
    db[d.del]=db[d.del].filter(x=>x!==o);
    if(d.del==='drivers')db.trucks.forEach(t=>{if(t.driver===d.id)t.driver=''});else if(db.calc.truck===d.id)db.calc.truck='';
    all();say(`${_('Видалено')}: ${o.name}.`,()=>{db.trucks=was.trucks;db.drivers=was.drivers;db.calc.truck=was.t;all()});
  }
});

/* ---------- journal ---------- */
let sk='date',sd=-1;
const COLS=[['date',_('Дата')],['way',_('Маршрут')],['driver',_('Водій')],['truck',_('Авто')],['km',_('Пробіг, км'),1],['litres',_('Солярка, л'),1],['fuel',_('Солярка, грн'),1],['extra',_('Додаткові витрати, грн'),1],['cost',_('Вартість, грн'),1],['pay',_('Оплата, грн'),1],['profit',_('Прибуток, грн'),1]];
function confirmTrip(){
  const c=db.calc,t=truck(c.truck),r=compute(c,t),date=$('tripDate').value;if(!date)return say(_('Вкажіть дату рейсу.'));
  const id=uid();
  db.trips.push({id,date,way:texts.map(s=>s.trim()).filter(Boolean).join(' – '),driver:driver(t.driver)?.name||'',truck:[t.name,t.make].filter(Boolean).join(', '),km:r.total,litres:r.litres,fuel:r.fuel,extra:r.extra,cost:r.cost,pay:r.paid?r.pay:null,profit:r.paid?r.profit:null,calc:structuredClone(c)});
  keep();trips();say(_('Рейс записано в журнал.'),()=>{db.trips=db.trips.filter(x=>x.id!==id);keep();trips()});
}
function trips(){
  const l=db.trips.slice().sort((a,b)=>{const x=a[sk],y=b[sk],ex=x===null||x==='',ey=y===null||y==='';if(ex||ey)return ex-ey||b.date.localeCompare(a.date);return(typeof x==='number'?x-y:x.localeCompare(y,'uk',{numeric:true}))*sd||b.date.localeCompare(a.date)});
  if(!l.length){$('l-trips').innerHTML=`<div class="none"><p>${_('Рейсів ще немає. Розрахуйте маршрут і натисніть «Підтвердити рейс».')}</p><a href="#route">${_('До маршруту')}</a></div>`;return}
  const cell=(t,k,n)=>k==='date'?t.date.split('-').reverse().join('.'):n?t[k]===null?'—':fmt(t[k]):esc(t[k])||'—';
  const what=c=>[...(num(c?.toll)?[{name:_('Платні дороги'),sum:c.toll}]:[]),...(c?.extras||[]).filter(e=>num(e.sum))].map(e=>`${e.name||_('Інше')}: ${fmt(num(e.sum))}`).join('; ');
  $('l-trips').innerHTML=`<div class="scroll"><table class="sheet"><thead><tr>${COLS.map(([k,n,r])=>`<th${r?' class="r"':''} aria-sort="${k===sk?sd>0?'ascending':'descending':'none'}"><button data-sort="${k}">${n}${k===sk?sd>0?' ↑':' ↓':''}</button></th>`).join('')}<th></th></tr></thead><tbody>${l.map(t=>`<tr>${COLS.map(([k,,r])=>`<td class="${r?'r':k==='date'?'nw':''}">${cell(t,k,r)}${k==='extra'&&what(t.calc)?`<small>${esc(what(t.calc))}</small>`:''}</td>`).join('')}<td class="r"><button data-open="${esc(t.id)}">${_('Відкрити')}</button> <button data-tdel="${esc(t.id)}" title="${_('Видалити рейс')}" aria-label="${_('Видалити рейс')}">×</button></td></tr>`).join('')}</tbody><tfoot><tr><th colspan="4">${_('Разом, рейсів:')} ${l.length}</th>${COLS.slice(4).map(([k])=>`<th class="r">${fmt(l.reduce((s,t)=>s+(t[k]||0),0))}</th>`).join('')}<th></th></tr></tfoot></table></div>`;
}
$('l-trips').onclick=e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.sort){if(sk===d.sort)sd=-sd;else{sk=d.sort;sd=['way','driver','truck'].includes(sk)?1:-1}trips();document.querySelector(`[data-sort=${sk}]`).focus();return}
  const t=db.trips.find(x=>x.id===(d.open||d.tdel));if(!t)return;
  if(d.open){
    const old=structuredClone(db.calc),put=c=>{db.calc=c;normal(db);if(!truck(c.truck))db.calc.truck='';texts=stops().map(s=>s?.label||'');if(!stops()[0]&&c.from){texts[0]=c.from;texts[texts.length-1]=c.to||''}changed();fill()};
    put(structuredClone(t.calc));$('tripDate')&&($('tripDate').value=t.date);location.hash='route';tab('way');say(_('Рейс відкрито в розрахунку.'),()=>put(old));
  }else{const was=db.trips;db.trips=was.filter(x=>x!==t);keep();trips();say(_('Рейс видалено.'),()=>{db.trips=was;keep();trips()})}
};

/* ---------- rates ---------- */
function rates(){
  const cur=c=>{const f=FUEL[c],u=f.uah||f.eur*eur();return u};
  $('l-rates').innerHTML=`<div class="set"><h2>${_('Курс євро')}</h2><div class="g2"><label>${_('Гривень за 1 євро')}<input id="eur" inputmode="decimal" placeholder="${dot(INFO.eur)}" value="${esc(db.set.eur)}"></label><p class="mut">${_('Порожнє поле означає курс НБУ:')} ${fmt(INFO.eur,2)} ${_('на')} ${esc(INFO.eurDate)}.</p></div>
  <h2>${_('Дизель по країнах')}</h2><p class="mut">${_('Середні ціни з податками. ЄС: бюлетень Єврокомісії за')} ${esc(INFO.eu)}${_('. Україна: Мінфін, 21.12.2026. Молдова: гранична ціна ANRE на 22.12.2026. Ціни України й Молдови самі не оновлюються.')}</p></div>
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th class="r">${_('Євро за літр')}</th><th class="r">${_('Грн за літр')}</th><th></th></tr></thead><tbody>${Object.keys(FUEL).map(c=>`<tr><td>${esc(land(c))}</td><td class="r">${fmt(FUEL[c].eur||FUEL[c].uah/eur(),3)}</td><td class="r">${fmt(cur(c),2)}</td><td class="r"><button data-fuel="${c}">${_('Взяти в розрахунок')}</button></td></tr>`).join('')}</tbody></table></div>
  <div class="set"><h2>${_('Плата за дороги, євро за км')}</h2><p class="mut">${_('Орієнтовні ставки для Євро 5–6, 40 т, 5 осей, зібрані 21.12.2026. Впишіть свої, якщо знаєте точніші. Порожнє поле означає ставку програми.')}</p></div>
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th>${_('Автомагістралі')}</th><th>${_('Інші платні дороги')}</th></tr></thead><tbody>${Object.entries(RULES).filter(([,r])=>!r.pass).map(([c,r])=>`<tr><td>${esc(land(c))}</td>${['','2'].map(x=>`<td><input data-rate="${c+x}" aria-label="${esc(land(c))}" inputmode="decimal" placeholder="${dot(x?r.other??r.main:r.main)}" value="${esc(db.set.rates[c+x])}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <div class="set"><h2>${_('Перенести дані')}</h2><p class="mut">${_("Усе зберігається саме в цьому браузері. Файл потрібен лише для переходу на інший комп'ютер або зі старої версії.")}</p><p><button id="out">${_('Завантажити файл')}</button> <button id="in">${_('Відкрити файл')}</button><input id="file" type="file" accept=".json" hidden></p></div>`;
}
$('l-rates').addEventListener('input',e=>{
  const x=e.target;if(x.id==='eur')db.set.eur=x.value;else if(x.dataset.rate)x.value.trim()?db.set.rates[x.dataset.rate]=x.value:delete db.set.rates[x.dataset.rate];else return;
  x.classList.toggle('bad',Number.isNaN(num(x.value)));keep();
  if(found.length){db.calc.toll=String(Math.round(tollUah(variant())||0));about()}fill();
});
$('l-rates').addEventListener('change',e=>{if(e.target.id==='eur')rates()});
$('l-rates').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.fuel){const f=FUEL[b.dataset.fuel];db.calc.price=dot((f.uah||f.eur*eur()).toFixed(2));keep();fill();say(`${_('Ціна солярки:')} ${db.calc.price} ${_('грн за літр (')}${land(b.dataset.fuel)}).`)}
  if(b.id==='out'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));a.download=`myway-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
  if(b.id==='in')$('file').click();
});
$('l-rates').addEventListener('change',async e=>{
  if(e.target.id!=='file')return;const f=e.target.files[0];e.target.value='';if(!f)return;
  let d;try{d=JSON.parse(await f.text())}catch{}
  if(!valid(d))return say(_('Цей файл не схожий на дані MyWay. Нічого не змінено.'));
  const old=structuredClone({...db}),put=x=>{replace(x);texts=stops().map(s=>s?.label||'');if(!stops()[0]&&db.calc.from){texts[0]=db.calc.from;texts[1]=db.calc.to||''}changed();all()};
  put(d);say(_('Дані перенесено.'),()=>put(old));
});

function all(){lists();trips();rates();fill()}
view.start({click:onMap,drag:(i,lat,lon)=>onMap(lat,lon,i)});
all();tab('way');show();
if(broken)keep();else $('saved').textContent=_('Усе зберігається саме');
fresh().then(ok=>{if(ok){rates();result();if(found.length)about()}});
onOutside(()=>{texts=stops().map(s=>s?.label||'');all()});
rename(stops()).then(ok=>{if(ok){texts=stops().map((s,i)=>s?.label||texts[i]);keep();drawStops()}if(stops().every(Boolean)&&db.calc.km&&!found.length)build()});
$('lang').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',b.value===lang);b.onclick=()=>b.value!==lang&&setLang(b.value)});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
