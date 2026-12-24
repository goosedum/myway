import{_,lang,setLang,page}from'./lang.js';
import{$,esc,uid,num,typed,dot,fmt,hm,land,today,dmy,dates,dated,dayCount,inDays,SPAN,spanOf}from'./util.js';
import{db,load,save,replace,valid,normal,blankCalc,broken,onOutside}from'./store.js';
import{cur,setCur,eur,usd,course,courseOf,val,unit,un,cash,uah,put,field,MONEY,MAX,tooBig}from'./money.js';
import{RULES,rate}from'./tolls.js';
import{find,nearCity,rename,segDist,routes,cancel,places,why,landAt}from'./geo.js';
import{FUEL,INFO,fresh}from'./fuel.js';
import*as view from'./map.js';
import*as backup from'./backup.js';
import*as customers from'./customers.js';
import*as costs from'./costs.js';
import{reshape,stuck}from'./motion.js';
import*as track from'./gps.js';
import*as sums from'./sums.js';

const DIM={height:4,length:16.5,axles:5,euro:6};
const driver=id=>db.drivers.find(d=>d.id===id),truck=id=>db.trucks.find(t=>t.id===id);
const FULL=40; // tonnes in total when neither the truck nor the cargo weight is known
// Trucks saved before the cargo field had only `weight`, meant as the total: take it as the truck's own weight if it is that small
const tare=t=>t?.tare||(t?.weight<=25?t.weight:15);
/* Trucks: cap is the most cargo they take, in tonnes, rate and full are litres per 100 km empty and fully loaded.
   Trucks saved earlier have only `rate`, so it is used for both. */
const typedCargo=c=>String(c?.cargo??'').trim()!=='';
// No cargo entered means a full truck; without a known capacity the truck counts as empty
const cargoOf=(t,c)=>{const n=typedCargo(c)?num(c.cargo):NaN;return Number.isNaN(n)?t?.cap||0:n};
const share=(t,c)=>t.cap?cargoOf(t,c)/t.cap:0;
const use=(t,c)=>t.rate+((t.full||t.rate)-t.rate)*share(t,c);
// The empty run is a part of the distance: of 300 km with 80 empty ones the truck drives 220 with the cargo
const litresOf=(t,c)=>{const km=num(c.km),empty=Math.min(num(c.empty),km);return((km-empty)*use(t,c)+empty*t.rate)/100};
const tooEmpty=c=>num(c.km)>0&&num(c.empty)>num(c.km);
// Until 23.12.2026 the empty run was added to the distance. Such a trip was saved in the journal with the sum of both, and stays as it was
const summed=({calc:c,plan,km})=>{const way=num(c?.km)||0,empty=num(c?.empty)||0;return empty>0&&Math.abs((plan?.km??km)-way-empty)<.01};
// Average consumption of a trip in the journal
const mean=(t,trip)=>{
  const c=trip.calc,way=num(c?.km)||0,empty=num(c?.empty)||0,km=summed(trip)?way+empty:way;
  return km?litresOf(t,{...c,km,empty})/km*100:use(t,c);
};
const gross=t=>t?tare(t)+cargoOf(t,db.calc):typedCargo(db.calc)?tare(t)+cargoOf(t,db.calc):FULL;
const car=()=>{const t=truck(db.calc.truck);return{weight:gross(t),...Object.fromEntries(Object.keys(DIM).map(k=>[k,t?.[k]||DIM[k]]))}};
page();load();
if(db.calc.price==='')db.calc.price=dot(FUEL.UA.uah);

/* ---------- messages and saving ---------- */
let msgT,undo;
// A message is moved into the open window of expenses: behind it nobody would see or press it
function say(t,back){($('costs').open?$('costs'):document.body).append($('msg'));$('msg').firstChild.textContent=t;undo=back;$('msg').lastElementChild.hidden=!back;$('msg').hidden=false;clearTimeout(msgT);msgT=setTimeout(()=>$('msg').hidden=true,back?9000:5000)}
$('msg').lastElementChild.onclick=()=>{undo?.();$('msg').hidden=true};
$('costs').addEventListener('close',()=>document.body.append($('msg')));
function keep(){
  const ok=save();if(ok)backup.changed();$('saved').className=ok?'':'bad';
  $('saved').textContent=ok?_('Збережено'):_('Дані не зберігаються');
  if(!ok)say(broken?_('Збережені раніше дані не читаються, тому зміни не записуються.'):_('Браузер не дозволяє зберігати дані. Вийдіть із приватного режиму.'));
}

/* ---------- menu ---------- */
const NAV=[['route',_('Маршрут'),'<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.500"/>'],['trips',_('Журнал'),'<rect x="3.500" y="4" width="17" height="16" rx="2"/><path d="M3.500 9.500h17M3.500 14.700h17M9.500 9.500V20"/>'],['customers',_('Замовники'),'<rect x="3.500" y="7.500" width="17" height="12.500" rx="2"/><path d="M9 7.500V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.500M3.500 12.500h17M12 11.500v2"/>'],['trucks',_('Машини'),'<path d="M2.500 6h11v11h-11zM13.500 10h4l4 3.500V17h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="17.500" cy="18" r="2"/>'],['drivers',_('Водії'),'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>'],['rates',_('Тарифи'),'<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M5 10h10M15 8l4 3v6.500a1.500 1.500 0 0 0 3 0"/>']];
$('nav').innerHTML=NAV.map(([k,n,i])=>`<a href="#${k}" title="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg><span>${n}</span></a>`).join('');
let jumping=false,point='',here; // point: the field of a trip to look at after a jump
const place={}; // here: the open tab, place: how far each one is scrolled
addEventListener('scroll',()=>{place[here]=scrollY},{passive:true});
function show(){
  // The totals are opened from the rates and have no tab of their own
  const h=location.hash.slice(1),k=h==='sums'||NAV.some(n=>n[0]===h)?h:'route',other=here&&here!==k,tabs=k==='sums'?'rates':k;here=k;$('v-sums').hidden=k!=='sums';
  for(const[n]of NAV){$('v-'+n).hidden=n!==k;const a=document.querySelector(`nav [href="#${n}"]`);n===tabs?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')}
  if(!jumping)customers.lit.id='';jumping=false; // a trip stays highlighted until the user goes to another tab
  if(k==='route')view.resize();if(k==='trips')trips();if(k==='customers')customers.draw();if(k==='rates')drawCopy();if(k==='sums')sums.draw();
  if(other)scrollTo(0,place[k]||0);
  const row=customers.lit.id&&$('v-'+k).querySelector(k==='trips'?'[data-row].lit':'[data-trip].lit');
  const f=point&&row&&row.querySelector(`[data-cell=${point}]`);point='';
  if(row){if(f)f.classList.add('need');else $('v-'+k).querySelectorAll('.lit').forEach(e=>e.classList.add('flash'));row.scrollIntoView({block:'center'});(f&&!matchMedia('(pointer:coarse)').matches?f:row.querySelector('[data-firm],[data-show]'))?.focus({preventScroll:true})}
}
addEventListener('hashchange',show);
// From the journal to the customer of the trip and back
function jump(to,id,cell=''){
  const t=db.trips.find(x=>x.id===id);if(!t)return;customers.lit.id=id;jumping=true;point=cell;
  if(to==='customers')customers.reveal(t);else{opened=id;if(!shown().includes(t))F.from=F.to=F.driver=F.truck=''}
  location.hash=to;
}

/* ---------- hints ---------- */
const HINT={
  load:_('Коли фуру завантажують і коли розвантажують. Годину можна не вписувати. Звідси рахуються дні рейсу для зарплати водія: з 16 по 24 число це 8 днів.'),
  cargo:_('Скільки важить вантаж у цьому рейсі. Від нього залежать розхід солярки й дороги, якими можна їхати. Порожнє поле означає повну фуру. Їде без вантажу: впишіть 0.'),
  empty:_('Скільки кілометрів із відстані рейсу фура їде без вантажу. До відстані вони не додаються, а солярки на них іде менше. Наприклад, рейс 300 км, з них 80 порожні: з вантажем фура їде 220 км.'),
  price:_('Сама ставиться середня ціна в країні, де точка А. Якщо заправляєтесь за іншою ціною, впишіть свою.'),
  pay:_('Скільки замовник платить за цей рейс. Від цієї суми віднімаються витрати й зарплата водія, і виходить прибуток.'),
  other:_('Віньєтка: оплачений дозвіл їздити дорогами країни певний час. Митниця: збори й послуги на кордоні. Ремонти записуються окремо, на вкладці «Машини».'),
  p25:_('Скільки треба взяти за рейс, щоб після всіх витрат і зарплати водія залишилась чверть оплати.'),
  cap:_('Скільки тонн вантажу фура бере найбільше. За цим числом програма рахує, наскільки вона завантажена. Без нього фура рахується як порожня.'),
  rate:_('Скільки літрів на 100 км фура витрачає без вантажу. Це число береться й для порожнього пробігу.'),
  full:_('Скільки літрів на 100 км фура витрачає з найбільшим вантажем. Для меншого вантажу програма бере розхід між порожньою і повною.'),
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
document.addEventListener('scroll',()=>tipOn({target:document.activeElement.matches('.tip:focus-visible')?document.activeElement:document}),true);
document.addEventListener('click',e=>{if(e.target.closest('.tip'))e.preventDefault()});

/* ---------- calculation ---------- */
let found=[],picked=0,job=0,busy=false,pois=[],poiState='';
const variant=()=>found[picked];
function tollUah(v,euro=car().euro){let s=0;for(const[cc,x]of Object.entries(v.by))s+=x.main*num(rate(cc,true,euro,db.set))+x.other*num(rate(cc,false,euro,db.set));return s*eur()}
const noTolls=()=>db.calc.tolls===false;
// Driver's pay: a share of the payment and a sum for every day of the trip. These figures are used while the fields in the rates are empty
const WAGE={pct:15,day:500};
const terms=(r=course())=>{const own=s=>String(s).trim()!=='',p=num(db.set.wagePct),d=val(db.set.wageDay,r);return{pct:own(db.set.wagePct)&&p<100?p:WAGE.pct,day:own(db.set.wageDay)&&d>=0?d:WAGE.day}};
function compute(c,t){
  const total=num(c.km),empty=num(c.empty),litres=t?litresOf(t,c):NaN,fuel=litres*val(c.price),toll=c.tolls===false?0:val(c.toll),other=c.extras.reduce((s,e)=>s+val(e.sum),0),extra=toll+other,cost=fuel+extra,pay=val(c.pay),paid=String(c.pay).trim()!=='';
  const k=terms(),days=dayCount(c.loadDay,c.loadTime,c.unloadDay,c.unloadTime),daily=(days||0)*k.day,wage=(paid?pay*k.pct/100:0)+daily;
  return{total,empty,litres,fuel,toll,other,extra,cost,pay,paid,days,daily,terms:k,wage,profit:pay-cost-wage,perKm:cost/total};
}
// Cost of an option: the same trip with its own distance and tolls
const cost=v=>{const c=db.calc;return compute({...c,km:String(Math.round(v.km)),toll:String(Math.round(tollUah(v)))},truck(c.truck)).cost};
const COL=['#0f7b5f','#e07a00','#6d4bd1'];
function result(){
  const c=db.calc,t=truck(c.truck),r=compute(c,t),miss=[];
  document.querySelectorAll('#panel [inputmode]').forEach(e=>e.classList.toggle('bad',Number.isNaN(MONEY.includes(e.id)||e.dataset.k==='sum'?val(put(e.value)):num(typed(e.value)))));
  if(!t)miss.push(_('машину'));if(!num(c.km))miss.push(_('відстань'));if(!val(c.price))miss.push(_('ціну солярки'));
  $('truckInfo').innerHTML=t?`${_('Розхід')} ${fmt(use(t,c),1)} ${_('л на 100 км,')} ${t.cap?`${_('завантажена на')} ${fmt(share(t,c)*100)}%, `:''}${car().axles} ${_('осей, Євро')} ${car().euro}${_('. Водій:')} ${esc(driver(t.driver)?.name||_('не вибраний'))}.<br>${Number.isNaN(num(c.cargo))?_('Вага вантажу має бути числом, не менше нуля.'):`${_('Фура')} ${fmt(tare(t),1)} ${_('т')} + ${_('вантаж')} ${fmt(cargoOf(t,c),1)} ${_('т')} = <b>${fmt(gross(t),1)} ${_('т')}</b>.${t.cap?'':` ${_('Вантажопідйомність не вписано, тому розхід як у порожньої.')} <button type="button" class="link" data-edit="trucks" data-id="${esc(t.id)}">${_('Вписати')}</button>`}${t.cap&&cargoOf(t,c)>t.cap?` <span class="over">${_('Вантаж більший за вантажопідйомність')} (${fmt(t.cap,1)} ${_('т')}).</span>`:gross(t)>FULL?` <span class="over">${_('Понад 40 т: у більшості країн для цього потрібен дозвіл.')}</span>`:''}`}`:db.trucks.length?_('Виберіть машину, щоб порахувати вартість.'):`${_('Машин ще немає.')} <a href="#trucks">${_('Додати машину')}</a>`;
  $('priceCc').textContent=autoPrice()?land(c.fuel.cc):'';
  const early=Number.isNaN(r.days),loadSet=dated(c.loadDay),from=loadSet?c.loadDay:'';
  if($('unloadDay').min!==from)$('unloadDay').min=from; // only when it is new: setting it breaks off a date being typed
  $('unloadDay').classList.toggle('bad',early);
  $('dayN').textContent=early?_('перевірте'):r.days?inDays(r.days):'';$('dayN').className=early?'warn':'';
  const n=c.extras.length;$('extraN').textContent=n?` (${n})`:'';
  const all=[['km',_('Відстань, км')],['cargo',_('Вага вантажу, т')],['empty',_('Порожній пробіг, км')],['price',_('Солярка, грн за літр')],['pay',_('Оплата за рейс, грн')],['toll',_('Платні дороги, грн')]].map(([k,n])=>({k,n,v:k==='toll'&&noTolls()?'':c[k],e:$(k)})).concat(c.extras.map((x,i)=>({k:'sum',n:x.name||_('Інше'),v:x.sum,e:$('xs'+i)})));
  const big=all.filter(x=>val(x.v)>MAX[x.k]),bad=big.length>0||all.some(x=>Number.isNaN(val(x.v)));big.forEach(x=>x.e?.classList.add('bad'));
  const over=tooEmpty(c);if(over)$('empty').classList.add('bad');
  if(busy&&!bad){$('result').innerHTML=`<div class="run"><p class="mut">${_('Розрахунок рейсу')}</p><p>${esc(busy)}</p><p class="mut">${_('Довгі маршрути через кілька країн шукаються до 30 секунд.')}</p></div>`;return drawVariants()}
  if(bad||over||miss.length){
    $('result').innerHTML=`<div class="run"><p class="mut">${_('Розрахунок рейсу')}</p><p>${big.length?`${esc(un(big[0].n))}. ${tooBig(big[0].k)}`:bad?_('Перевірте підсвічені поля: там має бути число, не менше нуля.'):over?_('Порожній пробіг більший за відстань рейсу. Він є частиною цієї відстані, тому виправте одне з чисел.'):`${_('Вкажіть')} `+miss.join(', ')+'.'}</p></div>`;
    return drawVariants();
  }
  const kv=[[_('Пробіг'),fmt(r.total)+` ${_('км')}`+(r.empty?`<small>${_('з них порожніх')} ${fmt(r.empty)} ${_('км')}</small>`:'')],[_('Солярка'),`${fmt(r.litres)} ${_('л,')} ${uah(r.fuel)}`],[_('Платні дороги'),noTolls()?_('не враховано'):uah(r.toll)],[_('Інші витрати'),uah(r.other)],[_('Вартість рейсу'),uah(r.cost)],[_('Вартість 1 км'),uah(r.perKm,2)]];
  const pct=dot(r.terms.pct)+'%',perDay=r.days?`${r.days} × ${uah(r.terms.day)}`:'',left=.75-r.terms.pct/100;
  const wage=`<dl class="kv wage"><div><dt>${_('Зарплата водія')}</dt><dd>`+(r.paid?uah(r.wage):`${pct} ${_('від оплати')}${r.daily?` + ${uah(r.daily)}`:''}`)+`<small${early?' class="warn"':''}>${early?_('Вивантаження раніше за завантаження'):!r.days?r.paid?`${pct}, ${_('дні не вписано')}`:_('дні не вписано'):r.paid?`${pct} + ${perDay}`:perDay}</small></dd></div></dl>`;
  if(r.paid)kv.push([_('Прибуток разом із зарплатою водія'),uah(r.pay-r.cost)],[_('Прибуток з 1 км'),uah(r.profit/r.total,2)],[`${_('Оплата для прибутку 25%')} ${hint('p25')}`,left>0?uah((r.cost+r.daily)/left):'—']);
  const date=$('tripDate')?.value||today(),main=uah(r.paid?Math.abs(r.profit):r.cost); // a long sum gets smaller letters to stay in its column
  $('result').innerHTML=`<div><p class="mut">${!r.paid?_('Вартість рейсу'):r.profit<0?_('Збиток'):_('Прибуток')}</p><p class="big${r.paid&&r.profit<0?' loss':''}" style="font-size:${Math.min(38,Math.floor(400/main.length))}px">${main}</p><p class="mut">${!r.paid?_('Вкажіть оплату за рейс, щоб побачити прибуток.'):r.pay?fmt(r.profit/r.pay*100,1)+_('% від оплати, зарплату водія вже відраховано.'):_('Зарплату водія вже відраховано.')}</p>${wage}</div><dl class="kv">${kv.map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><div class="conf"><p class="mut">${_('Підтверджений рейс потрапить у журнал із цими цифрами.')}</p>${loadSet||dated(c.unloadDay)?'':`<label>${_('Дата рейсу')}<input id="tripDate" type="date" value="${esc(date)}"></label>`}<button class="main" id="confirm">${_('Підтвердити рейс')}</button></div>`;
  $('confirm').onclick=confirmTrip;
  drawVariants();
}
/* The diesel price is the average one of the country where the trip starts. The user may type another:
   it stays until the start moves to another country. calc.fuel: that country and the price set by the program */
const fuelOf=cc=>{const f=FUEL[cc];return f&&(cur==='eur'&&f.eur?f.eur.toFixed(3)+'€':(f.uah||f.eur*eur()).toFixed(2))};
const autoPrice=()=>{const c=db.calc;return!!c.fuel.cc&&c.price===c.fuel.v};
async function startLand(){const c=db.calc,s=stops()[0];if(!s)return;const cc=await landAt(s.lat,s.lon).catch(()=>'');return db.calc===c&&stops()[0]===s?cc:''}
function setPrice(cc){const p=fuelOf(cc);if(!p)return;db.calc.price=p;db.calc.fuel={cc,v:p};$('price').value=field(p);keep();result()}
async function priceAt(){
  const cc=await startLand(),c=db.calc;if(!cc||cc===c.fuel.cc||!FUEL[cc])return;
  const old={price:c.price,fuel:c.fuel},own=!!c.fuel.cc&&!autoPrice();setPrice(cc);
  if(own)say(`${_('Ціна солярки:')} ${field(c.price)} ${un(_('грн за літр ('))}${land(cc)}).`,()=>{Object.assign(c,{price:old.price,fuel:{cc,v:''}});keep();fill()});
}
// The price of a trip saved earlier is left as it is
async function keepPrice(){const cc=await startLand(),c=db.calc;if(cc&&!c.fuel.cc){c.fuel={cc,v:''};keep()}}
// Fills the cargo with the capacity of the truck, unless the user has typed another weight. calc.load: the figure filled in
function autoCargo(){
  const c=db.calc,t=truck(c.truck);if(!t||typedCargo(c)&&c.cargo!==c.load)return;
  const v=dot(t.cap||0);if(v===c.cargo&&v===c.load)return;c.cargo=c.load=v;$('cargo').value=v;keep();
}
function labels(){
  if(!found.length)return[];
  const t=!!truck(db.calc.truck)&&!tooEmpty(db.calc)&&val(db.calc.price)>0&&val(db.calc.price)<=MAX.price,c=found.map(v=>t?cost(v):noTolls()?v.km:tollUah(v)),fast=found.reduce((m,v,i)=>v.sec<found[m].sec?i:m,0),eco=c.reduce((m,x,i)=>x<c[m]-1?i:m,fast);
  return found.map((v,i)=>({i,c:c[i],t,fast:i===fast,eco:i===eco,n:i===fast&&i===eco?_('Швидкий і економний'):i===fast?_('Швидкий'):i===eco?_('Економний'):_('Інший варіант')}));
}
function drawVariants(){
  $('variants').innerHTML=labels().map(l=>{const v=found[l.i];return`<button type="button" class="var" data-var="${l.i}" aria-pressed="${l.i===picked}"><i style="background:${COL[l.i%3]}"></i><b>${l.n}</b><strong>${l.t?uah(l.c):''}</strong><small>${fmt(v.km)} ${_('км,')} ${hm(v.sec)}<br>${_('Платні дороги:')} ${noTolls()?_('не враховано'):uah(tollUah(v))}</small></button>`}).join('');
}
$('variants').onclick=e=>{const b=e.target.closest('[data-var]');if(b)pick(+b.dataset.var)};
const popup=()=>{const v=variant(),l=labels()[picked];return`<b>${hm(v.sec)}</b><br>${fmt(v.km)} ${_('км')}${l.t?`<br>${_('Вартість:')} `+uah(l.c):''}`};
// `keepOwn`: leave the distance and tolls the user has corrected by hand
function pick(i,fit=false,keepOwn=false){
  picked=i;const v=variant(),c=db.calc;if(!keepOwn)c.own={};c.auto=true;
  if(!c.own.km)c.km=String(Math.round(v.km));if(!c.own.toll)c.toll=String(Math.round(tollUah(v)));
  $('km').value=dot(db.calc.km);$('toll').value=field(db.calc.toll);keep();result();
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
// Equal places close to each other become one line: "299–302 km, weight up to 3.5 t (places: 7)".
// Toll sections stay as they are, each has its own length
const NEAR=5; // km between two neighbours
function fold(list){
  const out=[],last=new Map();
  for(const x of list){
    const id=x.k+x.t,o=x.k!=='toll'&&last.get(id);
    if(o&&x.km-o.to<=NEAR){o.to=x.km;o.n++}else{const y={...x,to:x.km,n:1};out.push(y);last.set(id,y)}
  }
  return out;
}
// Neighbours of one kind become one line at any distance. Its parts keep their names and kilometres,
// and the lengths of toll sections are added up
function join(rows){
  const out=[];
  for(const x of rows){
    let o=out.at(-1);const to=Math.max(x.to,x.km+(x.len||0));
    if(o?.k!==x.k){out.push({...x,end:to,parts:[{...x}]});continue}
    o.to=o.end=Math.max(o.end,to);
    const p=o.parts.find(p=>x.len?p.len:!p.len&&p.t===x.t);
    if(p){p.to=Math.max(p.to,x.to);p.n+=x.n;if(x.len)p.len+=x.len}else o.parts.push({...x});
  }
  return out;
}
const span=x=>`${fmt(x.km)}${fmt(x.to)===fmt(x.km)?'':'–'+fmt(x.to)} ${_('км')}`;
function describe(x){
  const l=x.parts||[x],pre=_('Обмеження:')+' ';
  return l.map((p,i)=>{
    const sum=p.len&&p.n>1,t=sum?`${_('Платні ділянки, разом близько')} ${fmt(p.len)} ${_('км')}`:i&&p.t.startsWith(pre)?p.t.slice(pre.length):p.t;
    const more=[l.length>1&&!sum?span(p):'',p.n>1?`${sum?_('ділянок:'):_('місць:')} ${p.n}`:''].filter(Boolean).join(', ');
    return esc(t)+(more?` <span class="mut">(${more})</span>`:'');
  }).join('; ');
}
function about(){
  const v=variant();$('along').hidden=!v;if(!v)return;
  const k=car().euro;
  const list=v.runs.map(([a,b])=>({km:v.cum[a],k:'toll',len:v.cum[b]-v.cum[a],t:`${_('Платна ділянка, близько')} ${fmt(v.cum[b]-v.cum[a])} ${_('км')}`})).filter((x,i)=>v.cum[v.runs[i][1]]-x.km>=1).concat(v.marks,pois.filter(p=>p.k==='customs'||p.k==='limit')).sort((a,b)=>a.km-b.km),near=fold(list),rows=db.set.apart?near:join(near);
  $('along').innerHTML=`<h2>${_('Країни й платні дороги')}</h2>${v.rough?`<p class="warn">${_('Сервіс маршрутів для вантажівок зараз не приймає запити з вашої мережі, тому показано дорогу для легковика. Заборони для фур не враховано, країни й плату за дороги визначено приблизно. Розрахуйте маршрут ще раз за 15 хвилин або пізніше.')}</p>`:''}${v.outskirts?`<p>${_('В одному з міст вантажівці не можна до центру, тому маршрут веде до найближчої дозволеної дороги.')}</p>`:''}${v.traced?'':`<p class="warn">${_('Частину країн і платних доріг визначити не вдалося. Розрахуйте маршрут ще раз.')}</p>`}
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th class="r">${_('Відстань')}</th><th class="r">${_('Платні дороги')}</th><th class="r">${_('Плата')}</th><th>${_('Як платити')}</th></tr></thead><tbody>${Object.entries(v.by).filter(([,x])=>x.km>=.5).map(([c,x])=>{const l=x.main+x.other,s=(x.main*num(rate(c,true,k,db.set))+x.other*num(rate(c,false,k,db.set)))*eur(),R=RULES[c];const P=R?.pass?.[k];return`<tr><td class="nw">${esc(land(c))}</td><td class="r">${fmt(x.km)} ${_('км')}</td><td class="r">${l>=1?fmt(l)+` ${_('км')}`:'—'}</td><td class="r">${s?uah(s):'—'}</td><td>${R?esc(R.t)+(!R.pass?'':P?` ${_('Євро')} ${k}: ${P[0]} € ${_('за добу')}, ${P[1]} € ${_('за тиждень.')} <button type="button" class="link" data-pass="${c}">${_('Додати добову до витрат')}</button>`:' '+_('Ціну для вашого класу Євро дивіться на сайті.'))+(R.u?` <a href="${R.u}" target="_blank" rel="noopener">${_('Докладніше')}</a>`:''):c==='UA'?'':_('Перевірте правила для вантажівок у цій країні.')}</td></tr>`}).join('')}</tbody></table></div>
  <p class="mut">${_('Плата за дороги приблизна: кілометри помножені на ставку для')} ${k>=5?_('Євро 5–6'):_('Євро 5–6 (для старших класів тариф вищий)')}${_(', 40 т і 5 осей. Ставки можна змінити в розділі')} <a href="#rates">${_('Тарифи')}</a>${_('. Час рахується для швидкості до 80 км/год, без відпочинку водія, заторів і черг на кордоні.')}</p>
  <p class="mut">${_('Лінію маршруту на карті можна перетягнути мишею на іншу дорогу.')}</p>
  ${list.length?`<div class="head"><h2>${_('Що на маршруті')}</h2><label class="check"><input type="checkbox" id="joinRows"${db.set.apart?'':' checked'}><span>${_("Об'єднувати сусідні рядки")}</span></label></div><div class="scroll"><table><tbody>${rows.map(x=>`<tr><td class="nw">${span(x)}</td><td>${view.KINDS[x.k].n}</td><td>${describe(x)}</td></tr>`).join('')}</tbody></table></div>`:''}
  <p class="mut">${_('Дані з OpenStreetMap і GeoNames. Закриті дороги й пункти пропуску можуть показуватись як відкриті.')}</p>`;
}
// The choice is kept for the next routes
$('along').addEventListener('change',e=>{if(e.target.id!=='joinRows')return;db.set.apart=!e.target.checked;keep();about();$('joinRows').focus()});
// A vignette is added to the other costs of the trip only when the user asks for it
$('along').addEventListener('click',e=>{
  const c=e.target.closest('[data-pass]')?.dataset.pass,p=c&&RULES[c].pass[car().euro];if(!p)return;
  const x={name:`${_('Віньєтка')}: ${land(c)}`,sum:p[0]+'€'},redo=()=>{keep();drawExtras();result()};db.calc.extras.push(x);redo();
  say(`${x.name}, ${p[0]} €. ${_('Записано в додаткові витрати.')}`,()=>{db.calc.extras=db.calc.extras.filter(o=>o!==x);redo()});
});
const layerNote=()=>view.note(poiState==='load'?_('Шукаємо митниці, стоянки й заправки…'):poiState==='fail'?_('Митниці, стоянки, заправки й обмеження не завантажились. Оновіть сторінку.'):pois.some(p=>p.plain)?_('Світлі кружечки: звичайні заправки. Перевірте, чи заїде туди фура.'):'');

/* ---------- stops ---------- */
const stops=()=>db.calc.stops;
let texts=stops().map(s=>s?.label||'');
function drawStops(){
  const n=stops().length;
  $('stops').innerHTML=stops().map((s,i)=>`<div class="stop"><span class="dot${i?'':' a'}">${String.fromCharCode(65+i)}</span><input id="st${i}" data-st="${i}" aria-label="${i?i===n-1?_('Куди'):_('Проміжна зупинка'):_('Звідки')}" placeholder="${i?i===n-1?_('Куди'):_('Проміжна зупинка'):_('Звідки')}" value="${esc(texts[i])}">${n>2?`<button type="button" data-rm="${i}" aria-label="${_('Прибрати зупинку')}">×</button>`:'<span></span>'}<div class="sug" id="sg${i}" hidden></div></div>`).join('');
  $('addStop').hidden=n>9;
  view.stops(stops());
  mapHint();
}
// A click on the map fills the empty field the user was in last, otherwise the first empty one
let aim=-1;
const target=()=>stops()[aim]===null?aim:stops().findIndex(s=>!s);
function mapHint(){
  if(busy)return;const k=target(),n=stops().length;
  $('hint').textContent=found.length?variant()?.rough?_('Дорога для легковика: сервіс для вантажівок зараз недоступний.'):'':k<0?_('Натисніть «Розрахувати маршрут».'):`${String.fromCharCode(65+k)}: `+(k?k===n-1?_('Клацніть на карті, щоб поставити кінець маршруту.'):_('Клацніть на карті, щоб поставити зупинку.'):_('Клацніть на карті, щоб поставити початок маршруту, або впишіть місто зліва.'));
}
$('stops').addEventListener('focusin',e=>{if(e.target.dataset.st){aim=+e.target.dataset.st;mapHint()}});
let sugT,sugN=0;
const closeSug=()=>document.querySelectorAll('.sug').forEach(u=>u.hidden=true);
function changed(){cancel();found=[];picked=0;job++;pois=[];rest();view.clear();$('along').hidden=true;layerNote();keep();drawVariants();drawGps()}
// The stops are different now, so the distance and tolls of the old route no longer apply
function moved(){
  priceAt();const c=db.calc;c.trip='';if(c.auto){c.km=c.toll='';c.auto=false;c.own={};$('km').value=$('toll').value=''}
  changed();result();
}
$('stops').addEventListener('input',e=>{
  const i=+e.target.dataset.st;texts[i]=e.target.value;stops()[i]=null;moved();view.stops(stops());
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
  if(d.pick){const x=$('sg'+d.pick)._l[d.k];setStop(+d.pick,x);if(stops().every(Boolean))build()}
  if(d.rm){stops().splice(+d.rm,1);texts.splice(+d.rm,1);aim=-1;moved();drawStops();if(stops().every(Boolean))build()}
});
document.addEventListener('click',e=>{if(!e.target.closest('.stop'))closeSug()});
function setStop(i,x){sugN++;stops()[i]={label:x.label,lat:x.lat,lon:x.lon};texts[i]=x.label;aim=-1;moved();drawStops()}
$('addStop').onclick=()=>{const i=stops().length-1;stops().splice(i,0,null);texts.splice(i,0,'');moved();drawStops();$('st'+i).focus()};
$('swap').onclick=()=>{stops().reverse();texts.reverse();aim=-1;moved();drawStops();if(stops().every(Boolean))build()};
async function onMap(lat,lon,i=target()){
  if(i<0)return;
  setStop(i,{label:`${lat.toFixed(3)}, ${lon.toFixed(3)}`,lat,lon});
  const s=stops()[i],n=await nearCity(lat,lon);if(stops()[i]!==s)return;
  s.label=texts[i]=n;keep();drawStops();if(stops().every(Boolean))build();
}

/* ---------- route search ---------- */
function blocked(b){
  if(!b)return _('Для цієї машини не знайдено дороги між зупинками. Поставте зупинку ближче до великої дороги.');
  const c=car(),between=`${b.pair[0].label} – ${b.pair[1].label}: `;
  if(b.limit)return between+{height:`${_('дорогу закриває висота машини,')} ${fmt(c.height,2)} ${_('м')}`,weight:`${_('дорогу закриває загальна вага,')} ${fmt(c.weight,1)} ${_('т')}`,length:`${_('дорогу закриває довжина машини,')} ${fmt(c.length,2)} ${_('м')}`}[b.limit]+`. ${_('Перевірте це число або додайте проміжну зупинку.')}`;
  return between+_('не знайдено дороги для вантажівки. Поставте одну з цих зупинок ближче до великої дороги.');
}
// Shows that the search is running: on the map, on the button and in the result
function wait(t){busy=t;$('go').disabled=true;$('go').textContent=_('Шукаємо…');$('go').classList.add('run');$('hint').textContent=t;$('hint').classList.add('run');result()}
function rest(){busy=false;$('go').disabled=false;$('go').textContent=_('Розрахувати маршрут');for(const k of['go','hint'])$(k).classList.remove('run')}
async function build(keepOwn=false){
  const n=++job;clearTimeout(sugT);sugN++;closeSug();$('err').textContent='';
  const e=texts.findIndex((t,i)=>!stops()[i]&&!t.trim());
  if(e>=0){$('err').textContent=_('Заповніть усі зупинки.');tab('way');$('st'+e).focus();return}
  if(Number.isNaN(num(db.calc.cargo))){$('err').textContent=_('Вага вантажу має бути числом, не менше нуля.');tab('way');$('cargo').focus();return}
  wait(_('Шукаємо маршрут…'));if(!keepOwn)db.calc.own={};
  try{
    for(let i=0;i<stops().length;i++)if(!stops()[i]){
      const l=await find(texts[i].trim());if(n!==job)return;
      if(!l.length){$('err').textContent=`${_('Не знайдено «')}${texts[i]}${_('». Спробуйте іншу назву або клацніть на карті.')}`;return}
      stops()[i]={label:l[0].label,lat:l[0].lat,lon:l[0].lon};texts[i]=l[0].label;if(!i)priceAt();
    }
    const f=await routes(stops(),car(),db.calc.mode,v=>{
      if(n!==job)return;const c=db.calc,t=`${fmt(v.km)} ${_('км')}, ${hm(v.sec)}`;
      view.draw([{...v,color:'#7b8a84'}],0,`<b>${hm(v.sec)}</b><br>${fmt(v.km)} ${_('км')}`,true);
      // The distance is filled in at once and corrected if a better way is found
      if(!c.own.km&&!(keepOwn&&num(c.km))){c.km=String(Math.round(v.km));c.auto=true;$('km').value=dot(c.km);keep()}
      wait(`${_('Перший варіант:')} ${t}. ${_('Порівнюємо з іншими дорогами…')}`);
    },s=>{if(n===job)wait(`${_('Сервіс маршрутів просить зачекати. Повторимо самі за')} ${s} ${_('с.')}`)});if(n!==job)return;
    found=f;
    if(found.length>3){const l=labels(),m=l.filter(x=>x.fast||x.eco).map(x=>x.i);found=found.filter((v,i)=>m.includes(i)||m.length<3&&m.push(i))}
    const l=labels(),fast=l.find(x=>x.fast),eco=l.find(x=>x.eco)||fast;
    if(db.calc.mode!=='both'){const k=db.calc.mode==='fast'?fast:eco;found=[found[k.i]]}
    rest();drawStops();
    // Rebuilding the same trip keeps the option chosen before
    const same=keepOwn&&db.calc.auto&&!db.calc.own.km?found.findIndex(v=>Math.abs(v.km-num(db.calc.km))<1):-1;
    pick(same>=0?same:db.calc.mode==='both'?fast.i:0,true,true);
  }catch(x){if(n===job)$('err').textContent=x.banned?_('Через Росію та Білорусь маршрути не прокладаються, а дороги в обхід не знайдено. Змініть зупинки або додайте проміжну.'):x.status===400?blocked(x.blame):why(x)}
  finally{if(n===job){rest();if(!found.length){view.clear();drawStops();$('hint').textContent='';result()}else mapHint()}}
}
$('panel').onsubmit=e=>{e.preventDefault();build()};
$('fresh').onclick=()=>{
  const old=structuredClone(db.calc);
  Object.assign(db.calc,{...blankCalc(),truck:old.truck,price:old.price,mode:old.mode,tolls:old.tolls});texts=['',''];changed();fill();tab('way');
  say(_('Почато новий маршрут.'),()=>{db.calc=old;texts=stops().map(s=>s?.label||'');keep();fill();drawGps()});
};
$('mode').insertAdjacentHTML('beforeend',[['fast',_('Швидкий'),_('Найшвидший')],['eco',_('Економний'),_('Найдешевший')],['both',_('Обидва'),_('Порівняти')]].map(([k,a,b])=>`<label><input type="radio" name="mode" value="${k}" id="m-${k}"><span title="${b}">${a}</span></label>`).join(''));
$('mode').onchange=e=>{db.calc.mode=e.target.value;keep();if(found.length)build()};

/* ---------- fields ---------- */
function tab(n){for(const k of['way','extra']){$('t-'+k).setAttribute('aria-selected',k===n);$('p-'+k).hidden=k!==n}}
$('t-way').onclick=()=>tab('way');$('t-extra').onclick=()=>tab('extra');
function drawExtras(){$('extras').innerHTML=db.calc.extras.map((e,i)=>`<div class="x"><input id="xn${i}" data-x="${i}" data-k="name" aria-label="${_('Назва витрати')}" placeholder="${_('Назва')}" value="${esc(e.name)}"><input id="xs${i}" data-x="${i}" data-k="sum" aria-label="${un(_('Сума, грн'))}" placeholder="${unit()}" inputmode="decimal" value="${esc(field(e.sum))}"><button type="button" data-xrm="${i}" aria-label="${_('Прибрати витрату')}">×</button></div>`).join('')}
$('quick').innerHTML=[_('Стоянка'),_('Віньєтка'),_('Митниця'),_('Інше')].map(n=>`<button type="button" data-xadd="${n}">+ ${n}</button>`).join('');
$('panel').addEventListener('input',e=>{
  const el=e.target;
  if(el.matches('[data-c]')){db.calc[el.id]=MONEY.includes(el.id)?put(el.value):typed(el.value);if(db.calc.auto&&(el.id==='km'||el.id==='toll'))db.calc.own[el.id]=el.value.trim()!==''}else if(el.dataset.x)db.calc.extras[el.dataset.x][el.dataset.k]=el.dataset.k==='sum'?put(el.value):el.value;else return;
  keep();result();
});
// An emptied distance or toll goes back to the figure of the route
$('panel').addEventListener('change',e=>{
  const id=e.target.id,v=variant();if(!v||(id!=='km'&&id!=='toll')||e.target.value.trim())return;
  db.calc[id]=String(Math.round(id==='km'?v.km:tollUah(v)));e.target.value=id==='km'?dot(db.calc.km):field(db.calc.toll);keep();result();
});
$('p-extra').addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.xadd){const o=d.xadd===_('Інше');db.calc.extras.push({name:o?'':d.xadd,sum:''});keep();drawExtras();result();$((o?'xn':'xs')+(db.calc.extras.length-1)).focus()}
  if(d.xrm){db.calc.extras.splice(+d.xrm,1);keep();drawExtras();result()}
});
// Nothing is redrawn here: an empty field already counts as a full truck, and a click on a button below must not be lost
$('cargo').onchange=()=>{autoCargo();if(found.length&&!Number.isNaN(num(db.calc.cargo)))build(true)};
$('tolls').onchange=e=>{db.calc.tolls=e.target.checked;keep();tollField();result();if(found.length)view.say(popup())};
function tollField(){const off=noTolls();$('tolls').checked=!off;$('toll').disabled=off;$('tollInfo').textContent=off?_('Платні дороги зараз не враховуються. Щоб додати їх до вартості, поставте галочку на вкладці «Маршрут».'):_("Сума з'являється сама після розрахунку маршруту. Її можна виправити.")}
$('truck').onchange=()=>{db.calc.truck=$('truck').value;db.calc.trip='';autoCargo();keep();drawGps();result();if(found.length)build(true)};
$('customer').onchange=()=>{const v=$('customer').value;if(v==='+'){fill();return form('customers','','calc')}db.calc.customer=v;keep()};
function fill(){
  $('truck').innerHTML=`<option value="">${_('Виберіть машину')}</option>`+db.trucks.map(t=>`<option value="${esc(t.id)}">${esc([t.name,t.make].filter(Boolean).join(', '))}</option>`).join('');
  $('truck').value=db.calc.truck;$('customer').innerHTML=customers.options(_('Не вибрано'))(db.calc.customer);
  document.querySelectorAll('[data-c]').forEach(e=>e.value=MONEY.includes(e.id)?field(db.calc[e.id]):dot(db.calc[e.id]));
  $('m-'+db.calc.mode).checked=true;
  tollField();
  autoCargo();drawStops();drawExtras();result();
}

/* ---------- trucks and drivers ---------- */
const btns=(k,id)=>`<button data-edit="${k}" data-id="${esc(id)}">${_('Редагувати')}</button> <button data-del="${k}" data-id="${esc(id)}">${_('Видалити')}</button>`;
function lists(){
  $('l-trucks').innerHTML=db.trucks.length?`<div class="scroll"><table><thead><tr><th>${_('Назва')}</th><th>${_('Марка')}</th><th class="r">${_('Розхід, л на 100 км')}</th><th>${_('Параметри')}</th><th>${_('Водій')}</th><th></th></tr></thead><tbody>${db.trucks.map(t=>`<tr><td>${esc(t.name)}<button type="button" class="link gps" data-gps="${esc(t.id)}" title="${_('Показати на карті')}" hidden></button></td><td>${esc(t.make)||'—'}</td><td class="r nw">${fmt(t.rate,1)}${t.full&&t.full!==t.rate?` – ${fmt(t.full,1)}`:''}</td><td>${t.cap?`${_('вантаж до')} ${fmt(t.cap,1)} ${_('т,')} `:''}${_('вага')} ${fmt(tare(t),1)} ${_('т,')} ${t.axles||DIM.axles} ${_('осей, Євро')} ${t.euro||DIM.euro}</td><td>${esc(driver(t.driver)?.name)||_('Не вибраний')}</td><td class="r"><button data-costs="${esc(t.id)}">${_('Переглянути витрати')}</button> ${btns('trucks',t.id)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="none"><p>${_('Машин ще немає. Додайте першу, щоб рахувати вартість рейсів.')}</p></div>`;
  $('l-drivers').innerHTML=db.drivers.length?`<div class="scroll"><table><thead><tr><th>${_("Ім'я")}</th><th>${_('Телефон')}</th><th>${_('Примітка')}</th><th>${_('Машина')}</th><th></th></tr></thead><tbody>${db.drivers.map(d=>`<tr><td>${esc(d.name)}</td><td class="nw">${esc(d.phone)||'—'}</td><td>${esc(d.note)||'—'}</td><td>${esc(db.trucks.filter(t=>t.driver===d.id).map(t=>t.name).join(', '))||'—'}</td><td class="r">${btns('drivers',d.id)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="none"><p>${_('Водіїв ще немає. Додайте водія, щоб вибирати його для машини.')}</p></div>`;
  customers.draw();costs.draw();drawGps();
}
$('l-trucks').addEventListener('click',e=>{const id=e.target.closest('button')?.dataset.costs;if(id)costs.show(id)});
// Takes an item out of a list. It is looked up by its id at that very moment: another window may have changed the data meanwhile
function pull(kind,id){
  const at=db[kind].findIndex(x=>x.id===id);if(at<0)return null;
  const[item]=db[kind].splice(at,1);return{item,back:()=>db[kind].splice(at,0,item)};
}
// Asks before deleting what cannot be typed again quickly
let agreed;
function sure(title,what,yes){agreed=yes;$('ask').returnValue='';$('askT').textContent=title;$('askWhat').textContent=what;$('ask').showModal()}
$('ask').addEventListener('close',()=>{const f=agreed;agreed=null;if($('ask').returnValue==='yes')f?.()});
let editing;
const inp=(k,n,v,x='')=>`<label${x.includes('full')?' class="full"':''}>${n}<input id="f-${k}" value="${esc(v)}"${x.includes('num')?' inputmode="decimal"':''}></label>`;
const sel=(k,n,o,v,c='')=>`<label${c&&' class="full"'}>${n}<select id="f-${k}">${o.map(([a,b])=>`<option value="${esc(a)}"${String(a)===String(v)?' selected':''}>${esc(b)}</option>`).join('')}</select></label>`;
// `to`: what a new customer is for, the calculation ('calc') or a trip of the journal (its id)
function form(kind,id,to){
  const T=kind==='trucks',o=db[kind].find(x=>x.id===id)||{};editing={kind,id,to};
  $('dlgT').textContent=(id?`${_('Редагувати')} `:`${_('Додати')} `)+{trucks:_('машину'),drivers:_('водія'),customers:_('замовника')}[kind];$('ferr').textContent='';
  $('fields').innerHTML=T?inp('name',_('Назва або номер'),o.name,'full')+inp('make',_('Марка'),o.make)+inp('cap',`${_('Вантажопідйомність, т')} ${hint('cap')}`,dot(o.cap),'num')+inp('rate',`${_('Розхід порожньої, л/100 км')} ${hint('rate')}`,dot(o.rate),'num')+inp('full',`${_('Розхід повної, л/100 км')} ${hint('full')}`,dot(o.full),'num')+sel('driver',_('Водій'),[['',_('Не вибраний')],...db.drivers.map(d=>[d.id,d.name])],o.driver||'','full')
    +(track.gps.units.length?sel('unit',_('GPS трекер'),[['',_('Знайти за номером машини')],...track.gps.units.map(u=>[u.id,u.name])],o.unit||'','full'):'')
    +inp('tare',`${_('Вага фури без вантажу, т')} ${hint('tare')}`,dot(tare(o)),'num')+sel('axles',`${_('Осі')} ${hint('axles')}`,[[5,_('5 або більше')],[4,'4'],[3,'3'],[2,'2']],o.axles||DIM.axles)+inp('height',_('Висота, м'),dot(o.height||DIM.height),'num')+inp('length',_('Довжина, м'),dot(o.length||DIM.length),'num')+sel('euro',`${_('Екологічний клас')} ${hint('euro')}`,[[6,_('Євро 6')],[5,_('Євро 5')],[4,_('Євро 4')],[3,_('Євро 3 і старші')]],o.euro||DIM.euro,'full')
    :kind==='customers'?inp('name',_('Назва фірми'),o.name,'full')+inp('phone',_('Телефон'),o.phone)+inp('edrpou',_('Код ЄДРПОУ'),o.edrpou)+inp('contact',_("Ім'я логіста"),o.contact,'full')
    :inp('name',_("Ім'я"),o.name,'full')+inp('phone',_('Телефон'),o.phone,'full')+inp('note',_('Примітка'),o.note,'full');
  $('dlg').showModal();$('f-name').focus();
}
$('form').onsubmit=e=>{
  e.preventDefault();const{kind,id,to}=editing,val=k=>$('f-'+k).value.trim(),fail=(k,t)=>{$('ferr').textContent=t;$('f-'+k).focus()};
  if(!val('name'))return fail('name',{trucks:_('Вкажіть назву машини.'),drivers:_("Вкажіть ім'я водія."),customers:_('Вкажіть назву фірми.')}[kind]);
  let o;
  if(kind==='trucks'){
    o={name:val('name'),make:val('make'),driver:val('driver'),axles:+val('axles'),euro:+val('euro')};if($('f-unit'))o.unit=val('unit');
    for(const[k,n,max]of[['rate',_('розхід порожньої фури'),150],['tare',_('вагу фури'),60],['height',_('висоту'),5],['length',_('довжину'),30]]){o[k]=num(typed(val(k)));if(!(o[k]>0))return fail(k,`${_('Вкажіть')} ${n} ${_('числом, більшим за нуль.')}`);if(o[k]>max)return fail(k,`${_('Завелике число. Найбільше значення:')} ${max}.`)}
    for(const[k,n,max]of[['cap',_('вантажопідйомність'),100],['full',_('розхід повної фури'),150]]){
      o[k]=num(typed(val(k)));if(!val(k)&&(k==='cap'||!o.cap)){delete o[k];continue}
      if(!(o[k]>0))return fail(k,`${_('Вкажіть')} ${n} ${_('числом, більшим за нуль.')}`);if(o[k]>max)return fail(k,`${_('Завелике число. Найбільше значення:')} ${max}.`);
    }
    if(o.full<o.rate)return fail('full',_('Повна фура не може витрачати менше, ніж порожня.'));
  }else if(kind==='customers'){
    o={name:val('name'),phone:val('phone'),edrpou:val('edrpou'),contact:val('contact')};
    // Two firms may share a name, but then their codes differ
    const low=s=>s.toLowerCase(),twin=db.customers.find(c=>c.id!==id&&(o.edrpou&&c.edrpou?low(c.edrpou)===low(o.edrpou):low(c.name)===low(o.name)));
    if(twin)return fail(o.edrpou&&twin.edrpou?'edrpou':'name',`${_('Такий замовник уже є:')} ${twin.name}.`);
  }else o={name:val('name'),phone:val('phone'),note:val('note')};
  const old=id&&db[kind].find(x=>x.id===id);
  const was=JSON.stringify(car());
  if(old){if(kind==='trucks'){delete old.cap;delete old.full}Object.assign(old,o)}else{o.id=uid();db[kind].push(o);if(kind==='trucks'&&!db.calc.truck)db.calc.truck=o.id;const t=to==='calc'?db.calc:to&&db.trips.find(x=>x.id===to);if(t)t.customer=o.id}
  $('dlg').close();keep();lists();trips();fill();if(found.length&&JSON.stringify(car())!==was)build(true);
};
$('cancel').onclick=()=>$('dlg').close();
document.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.add)form(d.add);if(d.edit)form(d.edit,d.id);
  if(d.del){
    const o=db[d.del].find(x=>x.id===d.id),all=()=>{keep();lists();trips();fill()},go=()=>{
      const o=pull(d.del,d.id),cur=db.calc.truck,his=db.trucks.filter(t=>t.driver===d.id);if(!o)return;
      if(d.del==='drivers')db.trucks.forEach(t=>{if(t.driver===d.id)t.driver=''});else if(db.calc.truck===d.id)db.calc.truck='';
      all();say(`${_('Видалено')}: ${o.item.name}.`,()=>{o.back();if(d.del==='drivers')his.forEach(t=>t.driver=d.id);else if(cur===d.id)db.calc.truck=cur;all()});
    };
    // The trips keep the id of a deleted customer, so undoing brings the links back
    const n=d.del==='customers'?db.trips.filter(t=>t.customer===d.id).length:o.costs?.length;
    if(!n)go();else if(d.del==='customers')sure(_('Видалити замовника?'),`${o.name}. ${_('Рейси лишаться в журналі, але вже без замовника:')} ${n}.`,go);
    else sure(_('Видалити машину?'),`${o.name}. ${_('Разом із нею видаляться записані витрати:')} ${n}.`,go);
  }
});

/* ---------- GPS ---------- */
const gps=track.gps;let gpsHtml='',onlyHtml='';
// A trip opened from the journal leaves only its own truck on the map. calc.trip: the id of that trip
const mapTrip=()=>db.calc.trip&&db.trips.find(t=>t.id===db.calc.trip);
const tracker=id=>{const t=truck(id);return t&&track.unitOf(t)};
function drawGps(){
  const mine=new Map(db.trucks.map(t=>[track.unitOf(t),t])),trip=mapTrip(),his=trip&&tracker(db.calc.truck),name=u=>(u===his?truck(db.calc.truck):mine.get(u))?.name||u.name;
  view.trucks(gps.units.filter(u=>u.at&&(!trip||u===his)).map(u=>({...u,...track.now(u),name:name(u)})),!!gps.units.length,!!trip&&gps.state!=='off');
  const only=trip&&gps.units.length?`<b>${esc(truck(db.calc.truck)?.name||trip.truck||_('Машина рейсу'))}</b>: ${his?esc(track.now(his).text):_('трекера немає')}<br><button type="button" class="link" id="allTrucks">${_('Показати всі фури')}</button>`:'';
  if(only!==onlyHtml){$('only').innerHTML=onlyHtml=only;$('only').hidden=!only}
  document.querySelectorAll('[data-gps]').forEach(b=>{const t=truck(b.dataset.gps),u=t&&track.unitOf(t),n=u&&track.now(u);b.hidden=!u;if(u){b.textContent=n.text;b.className='link gps '+n.kind;b.disabled=!u.at}});
  const s=gps.state,host=`<b>${esc(gps.host)}</b>`,off=`<button type="button" data-g="stop">${_('Відключити')}</button>`,alone=gps.units.filter(u=>!mine.has(u)).map(u=>u.name),p=n=>String(n).padStart(2,'0'),d=new Date(gps.at);
  const html=`<div class="set"><h2>${_('Де зараз фури')}</h2>`+(s==='off'||s==='over'?`${s==='over'?`<p class="warn">${_('Доступ до трекерів закінчився. Увійдіть ще раз.')}</p>`:`<p class="mut">${_('Якщо на фурах стоять трекери й ви дивитесь їх у Wialon, програма покаже ці фури на своїй карті. Впишіть адресу сайту, де ви їх дивитесь, і увійдіть там як завжди. Пароль вводиться на тому сайті, MyWay його не бачить.')}</p>`}
    <form id="gpsForm" class="gpsrow" novalidate><label>${_('Адреса сайту з трекерами')}<input id="gpsHost" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="gps.example.com" value="${esc(gps.host)}"></label><button class="main">${_('Підключити')}</button>${s==='over'?off:''}</form><p id="gpsErr" class="warn" role="alert"></p>`
    :s==='wait'?`<p>${_('Увійдіть у вікні, що відкрилося:')} ${host}.</p><p><button type="button" data-g="cancel">${_('Скасувати')}</button></p>`
    :`<p role="status">${s==='start'?`${_('Підключаємось:')} ${host}…`:s==='lost'?`<span class="warn">${host} ${_('не відповідає. Програма спробує ще раз сама.')}</span>`:`${_('Підключено:')} ${host}. ${_('Трекерів:')} ${gps.units.length}. ${_('Оновлено о')} ${p(d.getHours())}:${p(d.getMinutes())}.`}</p>
    ${alone.length?`<p class="mut">${_("Не прив'язані до машин:")} ${esc(alone.join(', '))}. ${_('Впишіть номер у назву машини або виберіть трекер у її картці.')}</p>`:''}<p class="mut">${_('Поки програма відкрита, місце фур оновлюється кожні пів хвилини. Доступ зберігається тільки в цьому браузері, у копію даних він не потрапляє.')}</p><p>${off}</p>`)+'</div>';
  if(html!==gpsHtml)$('l-gps').innerHTML=gpsHtml=html;
}
$('l-gps').addEventListener('submit',e=>{
  e.preventDefault();const h=track.hostOf($('gpsHost').value);
  if(!h){$('gpsErr').textContent=_('Впишіть адресу, наприклад gps.example.com.');return $('gpsHost').focus()}
  if(!track.connect(h))say(_('Браузер не дав відкрити вікно входу. Дозвольте спливаючі вікна для цього сайту.'));
});
$('l-gps').addEventListener('click',e=>{const k=e.target.closest('[data-g]')?.dataset.g;if(k)track[k]()});
$('only').onclick=e=>{if(e.target.id==='allTrucks'){db.calc.trip='';keep();drawGps()}};
$('l-trucks').addEventListener('click',e=>{
  const id=e.target.closest('[data-gps]')?.dataset.gps,u=id&&tracker(id);if(!u)return;
  if(db.calc.trip&&db.calc.truck!==id){db.calc.trip='';keep();drawGps()}
  addEventListener('hashchange',()=>{$('map').scrollIntoView({block:'nearest'});view.look(u.id)},{once:true});location.hash='route';
});

/* ---------- journal ---------- */
/* A trip takes two lines of the table: the main figures above, the lesser ones below.
   A click turns them into fields in the same columns, and everything can be corrected there. */
let sk='date',sd=-1,opened='';const F={from:'',to:'',driver:'',truck:''}; // sorting, the unfolded trip and the filter, only for this visit
// Columns: the class, then the values shown there and used for sorting, the upper line first
const COLS=[['when',['date',_('Дати')],['days',_('днів')]],['where',['way',_('Маршрут')],['customer',_('замовник')]],['who',['driver',_('Водій')],['truck',_('авто')]],['km r',['km',_('Пробіг, км')],['litres',_('солярка, л')]],['pay r',['pay',_('Оплата, грн')]],['cost r',['cost',_('Вартість, грн')],['fuel',_('солярка')],['extra',_('додаткові')]],['wage r',['wage',_('Водієві, грн')]],['profit r',['profit',_('Прибуток, грн')]]];
const NAME={way:_('Маршрут'),customer:_('Замовник'),driver:_('Водій'),truck:_('Авто'),days:_('Днів'),km:_('Пробіг, км'),litres:_('Солярка, л'),pay:_('Оплата, грн'),cost:_('Вартість, грн'),fuel:_('Солярка, грн'),extra:_('Додаткові, грн'),wage:_('Водієві, грн'),profit:_('Прибуток, грн')};
const WHEN=[['date','loadTime',_('Завантаження'),_('Дата завантаження'),_('Година завантаження')],['unloadDay','unloadTime',_('Вивантаження'),_('Дата вивантаження'),_('Година вивантаження')]],TIMES=WHEN.flatMap(w=>w.slice(0,2));
const AMPM=new Intl.DateTimeFormat(undefined,{hour:'numeric'}).resolvedOptions().hour12; // the browser writes the time as 08:00 AM, which takes more place
let lastTrip=0;
function confirmTrip(){
  const c=db.calc,t=truck(c.truck),r=compute(c,t),date=dated(c.loadDay)?c.loadDay:$('tripDate')?.value;
  if(!date){if($('tripDate'))return say(_('Вкажіть дату рейсу.'));tab('way');$('loadDay').focus();return say(_('Вкажіть дату завантаження.'))}
  if(Number.isNaN(r.days))return say(_('Вивантаження раніше за завантаження. Виправте дати.'));
  if(Date.now()-lastTrip<1000)return;lastTrip=Date.now(); // a double click must not save the trip twice
  const id=uid();
  db.trips.push({id,date,loadTime:c.loadTime,unloadDay:dated(c.unloadDay)?c.unloadDay:'',unloadTime:c.unloadTime,days:r.days,eur:eur(),usd:usd(),way:texts.map(s=>s.trim()).filter(Boolean).join(' – '),driver:driver(t.driver)?.name||'',truck:truckName(t),customer:customers.byId(c.customer)?.id||'',km:r.total,litres:r.litres,fuel:r.fuel,extra:r.extra,cost:r.cost,pay:r.paid?r.pay:null,wage:r.paid?r.wage:null,profit:r.paid?r.profit:null,terms:r.terms,calc:{...structuredClone(c),trip:''}});
  F.from=F.to=F.driver=F.truck='';keep();trips();say(_('Рейс записано в журнал.'),()=>{db.trips=db.trips.filter(x=>x.id!==id);keep();trips()});
}
const EDIT=['days','km','litres','fuel','extra','cost','pay','wage','profit'];
const shown=()=>db.trips.filter(t=>(!F.from||t.date>=F.from)&&(!F.to||t.date<=F.to)&&(!F.driver||t.driver===F.driver)&&(!F.truck||t.truck===F.truck));
const figure=(n,t,k)=>SUMS.includes(k)?cash(n,courseOf(t)):fmt(n,k==='days'?1:0);
const planned=(t,k)=>{const p=t.plan?.[k];return p===undefined||p===(t[k]??null)?'':`${_('було')} ${p===null?'—':figure(p,t,k)}`};
const money=(t,k)=>t[k]==null?'':figure(t[k],t,k);
/* Driver's pay in the journal. A trip keeps the terms of the day it was confirmed.
   Trips of earlier versions have none: their pay is counted once the days or the payment are entered. */
const daysOf=t=>dayCount(t.date,t.loadTime,t.unloadDay,t.unloadTime);
const wageOf=(t,x=t)=>{const k=t.terms??=terms(courseOf(t));return x.pay==null?null:x.pay*k.pct/100+(x.days||0)*k.day};
const profitOf=t=>t.pay==null?null:t.pay-t.cost-(t.wage||0);
const note=t=>t.profit!=null&&t.wage==null?_('зарплату не знято'):'';
const truckName=t=>[t.name,t.make].filter(Boolean).join(', ');
const SUMS=['fuel','extra','cost','pay','wage','profit'];
// Every trip counts in euros and dollars at the rates of its own day
const total=(l,k)=>{const e=cur!=='uah'&&SUMS.includes(k);return fmt(l.reduce((s,t)=>s+(t[k]||0)/(e?courseOf(t)[cur]:1),0),e?2:0,e?2:0).replace('-','−')};
// A figure of a trip as the table shows it: euros and dollars always with cents, so that the columns are even
const shows=(t,k)=>t[k]==null?'—':cur!=='uah'&&SUMS.includes(k)?fmt(t[k]/courseOf(t)[cur],2,2).replace('-','−'):figure(t[k],t,k).replace('-','−');
const parts=(a,b)=>`${a} + ${b}`; // the cost is diesel and extra costs
function totals(l){
  const s=k=>total(l,k),debt=l.filter(t=>!t.paid&&t.pay),days=l.reduce((n,t)=>n+(t.days||0),0),two=(k,a,b='')=>`<th class="${k} r"><b>${a}</b>${b}</th>`;
  return`<tr><th colspan="3"><b>${_('Разом, рейсів:')} ${l.length}${l.length<db.trips.length?` ${_('із')} ${db.trips.length}`:''}</b><small>${[days&&inDays(days),debt.length&&`<span class="no">${_('не оплачено')} ${total(debt,'pay')} ${unit()}</span>`].filter(Boolean).join(', ')}</small></th><th class="who"></th>${two('km',s('km'),`<small>${s('litres')} ${_('л')}</small>`)}${two('pay',s('pay'))}${two('cost',s('cost'),`<small>${parts(s('fuel'),s('extra'))}</small>`)}${two('wage',s('wage'))}${two(l.reduce((n,t)=>n+(t.profit||0),0)<0?'profit loss':'profit',s('profit'))}</tr>`;
}
function filters(){
  const names=k=>[...new Set(db.trips.map(t=>t[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'uk',{numeric:true}));
  for(const k of['driver','truck']){const l=names(k);if(F[k]&&!l.includes(F[k]))F[k]='';const q=$('q-'+k),h=`<option value="">${_('Усі')}</option>`+l.map(n=>`<option>${esc(n)}</option>`).join('');if(q.dataset.h!==h){q.innerHTML=h;q.dataset.h=h}q.value=F[k]}
  $('q-from').value=F.from;$('q-to').value=F.to;$('q-span').value=spanOf(F.from,F.to);
  $('q-reset').disabled=!Object.values(F).some(Boolean);$('filter').hidden=!db.trips.length;
}
$('filter').onchange=e=>{
  const k=e.target.id.slice(2);if(k==='span'){if(e.target.value==='own')return $('q-from').focus();[F.from,F.to]=SPAN[e.target.value]()}else F[k]=e.target.value;
  trips();
};
$('q-reset').onclick=()=>{F.from=F.to=F.driver=F.truck='';trips();$('q-span').focus()};
function trips(stay){
  const at=t=>`${t.date} ${t.loadTime||''}`,by=t=>sk==='date'?at(t):sk==='customer'?customers.byId(t.customer)?.name??'':t[sk]??'',y=stay&&body(opened)?.getBoundingClientRect().top;
  dirty=false;filters();
  const l=shown().sort((a,b)=>{const x=by(a),y=by(b),ex=x==='',ey=y==='';if(ex||ey)return ex-ey||at(b).localeCompare(at(a));return(typeof x==='number'?x-y:x.localeCompare(y,'uk',{numeric:true}))*sd||at(b).localeCompare(at(a))});
  if(!l.length){$('l-trips').innerHTML=db.trips.length?`<div class="none"><p>${_('За цими умовами рейсів немає. Змініть дати, водія чи авто.')}</p></div>`:`<div class="none"><p>${_('Рейсів ще немає. Розрахуйте маршрут і натисніть «Підтвердити рейс».')}</p><a href="#route">${_('До маршруту')}</a></div>`;return}
  const sort=([k,n])=>`<button data-sort="${k}"${k===sk?' class="on"':''}>${un(n)}${k===sk?sd>0?' ↑':' ↓':''}</button>`;
  $('l-trips').innerHTML=`<table class="sheet${AMPM?' ampm':''}"><thead><tr><th class="turn"></th>${COLS.map(([c,a,...b])=>`<th class="${c}" aria-sort="${[a,...b].some(x=>x[0]===sk)?sd>0?'ascending':'descending':'none'}">${sort(a)}${b.length?`<div>${b.map(sort).join('+')}</div>`:''}</th>`).join('')}</tr></thead>${l.map(t=>`<tbody data-row="${esc(t.id)}" class="${look(t)}" tabindex="-1">${lines(t)}</tbody>`).join('')}<tfoot>${totals(l)}</tfoot></table>`;
  const now=l.find(t=>t.id===opened);if(now)looks(now);
  if(y>-60&&y<innerHeight)scrollBy(0,(body(opened)?.getBoundingClientRect().top??y)-y); // the unfolded trip stays in its place on the screen
}
const body=id=>$('l-trips').querySelector(`[data-row="${CSS.escape(id)}"]`),look=t=>[t.id===opened&&'open',t.id===customers.lit.id&&'lit'].filter(Boolean).join(' ');
// Two lines of a trip. data-go is the field that a click on the value leads to
function brief(t){
  const n=k=>shows(t,k),bad=Number.isNaN(daysOf(t)),c=customers.byId(t.customer),clock=(d,h)=>d?`${dmy(d)} ${h||''}`.trim():'';
  const cell=(k,a,b='')=>`<td class="${k}">${a}${b}</td>`,main=(k,s,c='')=>`<b data-go="${k}"${c&&` class="${c}"`}>${s}</b>`,less=(k,s)=>`<small data-go="${k}">${s}</small>`;
  return`<tr class="brief"><td class="turn"><button class="more" aria-expanded="false" aria-label="${_('Усі дані рейсу')}: ${esc(t.way)}"></button></td>`
    +cell('when',customers.light(t,''),`<b data-go="date" title="${esc([clock(t.date,t.loadTime),clock(t.unloadDay,t.unloadTime)].filter(Boolean).join(' – '))}">${dates(t.date,bad?'':t.unloadDay)}</b><small>${[bad?`<span class="lack">${_('перевірте дати')}</span>`:t.days!=null&&`<span data-go="days">${inDays(t.days)}</span>`,`<span title="${esc(customers.lacks(t))}">${customers.state(t).replace(' ','\u00a0')}</span>`].filter(Boolean).join(', ')}</small>`)
    +cell('where',main('way',esc(t.way)||'—'),c?`<button class="firm" data-firm="${esc(t.id)}" title="${_('Переглянути замовника')}: ${esc(c.name)}"><span>${esc(c.name)}</span></button>`:`<button class="firm" data-go="customer">${_('Вибрати замовника')}</button>`)
    +cell('who',t.driver?main('driver',esc(t.driver)):`<button class="lack" data-go="driver"><i class="alert" aria-hidden="true">!</i>${_('Вибрати')}</button>`,less('truck',esc(t.truck)||'—'))
    +cell('km r',main('km',n('km')),less('litres',`${n('litres')} ${_('л')}`))
    +cell('pay r',main('pay',n('pay')),customers.payment(t,true))
    +cell('cost r',main('cost',n('cost')),`<small>${parts(`<span data-go="fuel">${n('fuel')}</span>`,`<span data-go="extra" title="${esc(what(t))}">${n('extra')}</span>`)}</small>`)
    +cell('wage r',main('wage',n('wage')))
    +cell('profit r',main('profit',n('profit'),t.profit<0?'loss':''),`<small>${note(t)||planned(t,'profit')}</small>`)
    +'</tr>';
}
// What the extra costs were made of. Not known any more once the user has typed another sum
function what(t){
  const c=t.calc,r=courseOf(t);if(planned(t,'extra'))return'';
  return[...(c?.tolls!==false&&val(c?.toll,r)?[{name:_('Платні дороги'),sum:c.toll}]:[]),...(c?.extras||[]).filter(e=>val(e.sum,r))].map(e=>`${e.name||_('Інше')}: ${cash(val(e.sum,r),r)}`).join('\n');
}
/* A trip open for editing takes three lines of the same columns, so every field stands right under its heading */
function card(t){
  const id=esc(t.id),at=(k,n)=>`data-cell="${k}" data-id="${id}"${n?` aria-label="${n}"`:''}`;
  // A driver or truck deleted from the lists stays in the trip as an extra option
  const choice=(k,names)=>{const i=names.indexOf(t[k]);return`<option value="">—</option>${t[k]&&i<0?`<option value="keep" selected>${esc(t[k])}</option>`:''}${names.map((n,x)=>`<option value="${x}"${x===i&&t[k]?' selected':''}>${esc(n)}</option>`).join('')}`};
  const list=(k,options,mark='')=>`<label><span>${mark}${NAME[k]}</span><select ${at(k)}>${options}</select></label>`;
  const plan=k=>`<small data-plan="${k}">${planned(t,k)}</small>`,sum=(k,below=plan(k))=>`<label><span>${un(NAME[k])}</span><input inputmode="decimal" ${at(k)} value="${money(t,k)}" placeholder="—">${below}</label>`;
  const [load,unload]=WHEN.map(([d,h,n,a,b])=>`<div><span>${n}</span><div class="pair"><input type="date" ${at(d,a)} value="${esc(t[d])}"><input type="time" ${at(h,b)} value="${esc(t[h])}"></div></div>`);
  const line=(...cells)=>`<tr class="edit">${cells.map(([c,area='',s='',n=1])=>`<td class="${c}" colspan="${n}"${area&&` style="grid-area:${area}"`}>${s}</td>`).join('')}</tr>`; // the areas serve narrow windows
  return line(['turn','turn',`<button class="more" data-fold aria-expanded="true" aria-label="${_('Згорнути')}"></button>`],['when','load',customers.light(t,'')+load],['where','way',`<label><span>${NAME.way}</span><textarea rows="${t.way.length>32?2:1}" ${at('way')}>${esc(t.way)}</textarea></label>`],['who','driver',list('driver',choice('driver',db.drivers.map(d=>d.name)),'<i class="alert" aria-hidden="true">!</i>')],['km r','km',sum('km')],['pay r','pay',sum('pay',customers.payment(t,true))],['cost r','cost',sum('cost')],['wage r','wage',sum('wage')],['profit r','profit',sum('profit',`${plan('profit')}<small data-note>${note(t)}</small>`)])
    +line(['turn'],['when','unload',unload],['where','customer',list('customer',customers.options('—')(t.customer))],['who','truck',list('truck',choice('truck',db.trucks.map(truckName)))],['km r','litres',sum('litres')],['pay r','paid',plan('pay')],['cost r','fuel',sum('fuel')],['wage'],['profit'])
    +line(['turn'],['when','days',`<div class="few">${sum('days')}<small title="${esc(customers.lacks(t))}">${customers.state(t)}</small></div>`],['do','do',`<button data-open="${id}">${_('Показати на карті')}</button><button data-firm="${id}">${_('Переглянути замовника')}</button><button data-tdel="${id}">${_('Видалити рейс')}</button>`,4],['cost r','extra',sum('extra',`${plan('extra')}<small class="what">${esc(what(t))}</small>`)],['fold','fold',`<button data-fold>${_('Згорнути')}</button>`,2]);
}
// What the fields tell by their look
function looks(t){
  const at=k=>body(t.id).querySelector(`[data-cell=${k}]`);
  at('driver').parentNode.classList.toggle('lack',!t.driver);at('pay').parentNode.classList.toggle('lack',t.pay==null);at('unloadDay').classList.toggle('bad',Number.isNaN(daysOf(t)));at('profit').classList.toggle('loss',t.profit<0);
}
const lines=t=>t.id===opened?card(t):brief(t);
/* Turns the lines of a trip into fields, one trip at a time, or back. The cursor goes to the field `k`, `pick` opens its list, `keys`: asked from the keyboard */
function unfold(id,k,pick,keys){
  const b=body(id),last=opened,part=s=>$('l-trips').querySelector(s+' th');opened=last===id?'':id;
  // The trip stays under the pointer when another one above it folds, and an open one is seen in full above the totals
  const end=reshape([...new Set([last,id].map(body))].filter(Boolean),x=>{const t=db.trips.find(t=>t.id===x.dataset.row);x.className=look(t);x.innerHTML=lines(t);if(t.id===opened)looks(t)},b,stuck(document.querySelector('aside'))||stuck(part('thead')),opened?innerHeight-part('tfoot').offsetHeight:Infinity);
  // On a touch screen a number field would bring up the keyboard, so there the cursor goes only to lists
  let f=opened?b.querySelector(`[data-cell=${k||'date'}]`):keys&&b.querySelector('.more');if(opened&&!keys&&(!k||matchMedia('(pointer:coarse)').matches&&!f.matches('select')))f=null;
  (f||b).focus({preventScroll:true}); // the list is not sorted anew while the focus is in it
  if(f&&pick)end.then(()=>{if(f===document.activeElement)try{f.showPicker()}catch{}}); // where the list opens is known only now
}
/* Actual figures after the trip. Always profit = payment - cost - driver's pay.
   A change goes on to the figures that depend on it: truck, distance > litres > fuel > cost > profit.
   Figures the user has typed (t.fix) are not overwritten by that. */
function redraw(t){ // in place, so that the cursor and a click on a button are not lost
  const b=body(t.id);if(!b||t.id!==opened)return;
  const at=k=>b.querySelector(`[data-cell=${k}]`);
  for(const k of EDIT){at(k).value=money(t,k);b.querySelector(`[data-plan=${k}]`).textContent=planned(t,k)}
  b.querySelector('[data-note]').textContent=note(t);b.querySelector('.what').textContent=what(t);
  at('way').value=t.way;at('customer').value=customers.byId(t.customer)?.id||'';
  for(const k of TIMES)if(at(k).value!==(t[k]||''))at(k).value=t[k]||''; // an equal value is not set again: that would clear a date being typed
  looks(t);$('l-trips').querySelector('tfoot').innerHTML=totals(shown());
}
function flow(t,from,rate,price){
  const{fix}=t,step=['km','litres','fuel'].indexOf(from);
  if(step<=0&&!fix.litres&&rate!==undefined)t.litres=t.km*rate/100;
  if(step<=1&&!fix.fuel)t.fuel=t.litres*price;
  if(!fix.cost)t.cost=t.fuel+t.extra;
  t.profit=profitOf(t);
}
// Sorting and the filter follow the changes once the user leaves the table, not while they type
let dirty=false,down=false,from; // from: where the pointer went down
const settle=()=>setTimeout(()=>{const f=document.activeElement;if(dirty&&!down&&!$('l-trips').contains(f))trips(f===document.body)},50);
$('l-trips').addEventListener('pointerdown',e=>{down=true;from=e});
for(const k of['pointerup','pointercancel'])addEventListener(k,()=>{if(down){down=false;settle()}});
$('l-trips').addEventListener('focusout',settle);
let before; // the trip as it was when a date or time field was entered: typing a date makes several changes
$('l-trips').addEventListener('focusin',e=>{const k=e.target.dataset.cell;before=TIMES.includes(k)?structuredClone(db.trips.find(x=>x.id===e.target.dataset.id)):null;if(EDIT.includes(k))e.target.select()});
$('l-trips').addEventListener('keydown',e=>{
  const k=e.target.dataset.cell;if(!k||e.target.matches('select'))return;
  if(e.key==='Enter'){e.preventDefault();e.target.blur()}
  if(e.key==='Escape'){const t=db.trips.find(x=>x.id===e.target.dataset.id);e.target.value=EDIT.includes(k)?money(t,k):t[k]||'';e.target.blur()}
});
$('l-trips').addEventListener('change',e=>{
  const{cell:k,id}=e.target.dataset;if(!k)return;
  const t=db.trips.find(x=>x.id===id),raw=e.target.value.trim(),old=TIMES.includes(k)&&before?.id===id?before:structuredClone(t),no=m=>{redraw(t);say(m)};
  const back=()=>{for(const x in t)delete t[x];Object.assign(t,structuredClone(old))};
  let m;
  // consumption and diesel price of this trip before the change
  const price=t.litres?t.fuel/t.litres:val(t.calc?.price,courseOf(t))||0,own=truck(t.calc?.truck),rate=t.km?t.litres/t.km*100:own&&mean(own,t);
  t.fix??={cost:!!t.plan&&t.plan.cost!==t.cost};
  if(k==='way'){t.way=raw.replace(/\s+/g,' ');m=_('Маршрут у журналі змінено.')}
  else if(k==='customer'){if(raw==='+'){redraw(t);return form('customers','',id)}t.customer=raw;m=_('Замовника змінено.')}
  else if(k==='driver'){if(raw==='keep')return;t.driver=raw===''?'':db.drivers[raw].name;m=_('Водія змінено.')}
  else{
    let n;
    if(k!=='truck'&&!TIMES.includes(k)){
      const x=typed(raw).replace(/[−–]/,'-'),minus=k==='profit'&&x.startsWith('-');
      if(typed(money(t,k)).replace(/\s/g,'')===x.replace(/\s/g,''))return redraw(t);
      n=minus?x.slice(1):x;n=(SUMS.includes(k)?val(put(n),courseOf(t)):num(n))*(minus?-1:1);
      if(raw===''&&!['pay','days','wage'].includes(k))return no(_('Впишіть число.')); // empty days and driver's pay are counted by the program
      if(Number.isNaN(n))return no(_('Тут має бути число. Нічого не змінено.'));
      const lim=SUMS.includes(k)?'sum':k;if(Math.abs(n)>MAX[lim])return no(tooBig(lim,SUMS.includes(k),courseOf(t)));
    }
    if(TIMES.includes(k)){
      if(raw===(t[k]||'')||raw&&e.target.type==='date'&&!dated(raw))return; // nothing new, or the year is still being typed
      back();if(!raw&&k==='date')return no(_('Вкажіть дату завантаження.'));
      t[k]=raw;t.fix??={cost:!!t.plan&&t.plan.cost!==t.cost};
    }
    t.plan={...Object.fromEntries(EDIT.map(x=>[x,t[x]??null])),...t.plan};
    if(TIMES.includes(k)){
      const d=daysOf(t);if(!t.fix.days)t.days=d||null;
      if(!t.fix.wage&&(t.wage!=null||t.days!=null))t.wage=wageOf(t);
      t.profit=profitOf(t);
      m=Number.isNaN(d)?_('Вивантаження раніше за завантаження, тому дні не пораховано.'):t.fix.days&&d&&d!==t.days?_('Дату змінено. Дні лишились такі, як ви вписали.'):t.days!==(old.days??null)?t.wage!==old.wage?_('Дні, зарплату водія й прибуток перераховано.'):_('Дні перераховано.'):e.target.type==='date'?_('Дату змінено.'):_('Годину змінено.');
    }else if(k==='truck'){
      if(raw==='keep')return;
      const c=db.trucks[raw];t.truck=c?truckName(c):'';if(t.calc&&c)t.calc.truck=c.id;
      if(c)flow(t,'km',mean(c,t),price);m=c&&t.litres!==old.litres?_('Авто змінено, солярку й вартість перераховано за його розходом.'):_('Авто змінено.');
    }else if(k==='pay'){
      t.pay=raw===''?null:n;if(!t.fix.wage)t.wage=wageOf(t);t.profit=profitOf(t);
      m=t.fix.wage?_('Оплату змінено. Зарплата водія лишилась така, як ви вписали.'):_('Оплату змінено, зарплату водія й прибуток перераховано.');
    }else if(k==='days'){
      const d=daysOf(t)||null;t.days=raw===''?d:n;t.fix.days=t.days!==d;
      if(!t.fix.wage)t.wage=wageOf(t);t.profit=profitOf(t);
      m=t.fix.wage?_('Дні змінено. Зарплата водія лишилась така, як ви вписали.'):t.wage==null?_('Дні змінено.'):_('Дні змінено, зарплату водія й прибуток перераховано.');
    }else if(k==='wage'){
      const w=wageOf(t);t.wage=raw===''?w:n;t.fix.wage=raw!==''&&(w===null||Math.abs(n-w)>=1);t.profit=profitOf(t);
      m=raw!==''?_('Зарплату водія змінено, прибуток перераховано.'):w===null?_('Зарплата водія порахується, коли впишете оплату.'):_('Зарплату водія пораховано за тарифом.');
    }else if(k==='profit'){
      if(t.pay==null){
        const r=t.terms??=terms(courseOf(t));
        t.pay=t.fix.wage?n+t.cost+t.wage:(n+t.cost+(t.days||0)*r.day)/(1-r.pct/100);if(!t.fix.wage)t.wage=wageOf(t);m=_('Прибуток записано, оплату пораховано.');
      }else{t.cost=t.pay-(t.wage||0)-n;t.fix.cost=true;m=_('Прибуток змінено, вартість перераховано.')}
      t.profit=n;if(t.cost<0||t.pay<0){const m=t.cost<0?_('Прибуток завеликий для цієї оплати. Спочатку виправте оплату.'):_('Збиток завеликий для цієї вартості. Спочатку виправте вартість.');back();return no(m)}
    }else{
      t[k]=n;if(k!=='km')t.fix[k]=true;
      if(k==='cost'){t.profit=profitOf(t);m=_('Вартість змінено, прибуток перераховано.')}
      else{flow(t,k,rate,price);m=t.cost!==old.cost?_('Вартість і прибуток перераховано.'):_('Зміну збережено.')}
    }
    if(t.fix.cost&&['km','litres','fuel','extra','truck'].includes(k)&&Math.abs(t.fuel+t.extra-t.cost)>=1)m=_('Зміну збережено. Вартість лишилась така, як ви вписали.');
    // Days and driver's pay entered for the first time are not a correction, so the original figures get them too
    if(old.days==null&&t.days!=null||old.wage==null&&t.wage!=null){const p=t.plan;p.days??=t.days??null;p.wage=t.fix.wage?p.wage??t.wage:wageOf(t,p);p.profit=profitOf(p)}
    if(EDIT.every(x=>(t.plan[x]??null)===(t[x]??null))){delete t.plan;const{days,wage}=t.fix;days||wage?t.fix={days,wage}:delete t.fix}
  }
  dirty=true;keep();redraw(t);
  say(m,()=>{back();keep();trips()});
});
$('l-trips').onclick=e=>{
  // The fields may move when the cursor leaves one of them, so a click counts where it began
  const still=!e.detail||!from||Math.hypot(e.clientX-from.clientX,e.clientY-from.clientY)<5,x=still&&e.detail&&from?.target.isConnected?from.target:e.target,b=x.closest('button'),d=b?.dataset||{},row=x.closest('.brief');
  if(d.sort){if(sk===d.sort)sd=-sd;else{sk=d.sort;sd=['way','customer','driver','truck'].includes(sk)?1:-1}trips();document.querySelector(`[data-sort=${sk}]`).focus({preventScroll:true});if($('l-trips').getBoundingClientRect().top<0)$('l-trips').scrollIntoView();return}
  if(d.firm)return jump('customers',d.firm);
  // The second click of a double one and the end of selecting a text do not fold the trip
  if(row){if(e.detail<2&&still)unfold(row.parentNode.dataset.row,x.closest('[data-go]')?.dataset.go,!!d.go,!e.detail);return}
  if('fold'in d||x.closest('.edit>.turn'))return unfold(opened,'',false,!e.detail);
  const t=db.trips.find(x=>x.id===(d.open||d.tdel));if(!t)return;
  if(d.open){
    const old=structuredClone(db.calc),open=async c=>{
      db.calc=c;normal(db);const now=db.calc;if(!truck(now.truck))now.truck=now.trip&&db.trucks.find(x=>truckName(x)===t.truck)?.id||'';
      if(!now.auto)now.own={km:!!String(now.km).trim(),toll:!!String(now.toll).trim()}; // figures typed by hand stay when the route is found
      texts=stops().map(s=>s?.label||'');if(!stops()[0]&&c.from){texts[0]=c.from;texts[texts.length-1]=c.to||''}changed();fill();keepPrice();
      const ok=await rename(stops());if(db.calc!==now)return;if(ok){texts=stops().map((s,i)=>s?.label||texts[i]);keep();drawStops()}
      if(texts.every(s=>s.trim()))await build(true);
      const u=now.trip&&tracker(now.truck);if(db.calc===now&&!found.length&&u?.at)view.look(u.id);
    };
    addEventListener('hashchange',()=>$('map').scrollIntoView({block:'nearest'}),{once:true});
    place.route=0;location.hash='route';tab('way');
    open({...structuredClone(t.calc),trip:t.id,customer:t.customer||'',loadDay:t.date,loadTime:t.loadTime||'',unloadDay:t.unloadDay||'',unloadTime:t.unloadTime||''});say(summed(t)?_('Рейс відкрито. Коли його записували, порожній пробіг додавався до відстані, тому в журналі цифри інші.'):_('Рейс відкрито на карті й у розрахунку.'),()=>open(old));
  }else sure(_('Видалити рейс?'),`${dmy(t.date)}, ${t.way}`,()=>{const o=pull('trips',t.id);if(!o)return;keep();trips();drawGps();say(_('Рейс видалено.'),()=>{o.back();keep();trips();drawGps()})});
};

/* ---------- rates ---------- */
function ratesPage(){
  const price=c=>FUEL[c].uah||FUEL[c].eur*eur();
  return`<div class="set"><h2>${_('Курси валют')}</h2><div class="g2"><label>${_('Гривень за 1 євро')}<input id="eur" inputmode="decimal" placeholder="${dot(INFO.eur)}" value="${esc(db.set.eur)}"></label><label>${_('Гривень за 1 долар')}<input id="usd" inputmode="decimal" placeholder="${dot(INFO.usd)}" value="${esc(db.set.usd)}"></label></div><p class="mut">${_('Порожні поля означають курс НБУ на')} ${esc(INFO.eurDate)}: ${_('євро')} ${fmt(INFO.eur,2,2)}, ${_('долар')} ${fmt(INFO.usd,2,2)} ${_('грн')}.</p>
  <h2>${_('Зарплата водія')}</h2><div class="g2"><label>${_('Відсоток від оплати рейсу')}<input id="wagePct" inputmode="decimal" placeholder="${WAGE.pct}" value="${esc(dot(db.set.wagePct))}"></label><label>${un(_('За кожен день рейсу, грн'))}<input id="wageDay" inputmode="decimal" placeholder="${field(String(WAGE.day))}" value="${esc(field(db.set.wageDay))}"></label></div><p class="mut">${_('Порожні поля означають')} ${WAGE.pct}% ${_('і')} ${uah(WAGE.day)}. ${_('Дні рахуються між датами: з 16 по 24 число це 8 днів, а рейс за один день це 1 день. Зміни діють для нових рейсів, записані в журнал лишаються як були.')}</p>
  <h2>${_('Дизель по країнах')}</h2><p class="mut">${_('Середні ціни з податками. ЄС: бюлетень Єврокомісії за')} ${esc(INFO.eu)}${_('. Україна: Мінфін, 21.12.2026. Молдова: гранична ціна ANRE на 22.12.2026. Ціни України й Молдови самі не оновлюються.')}</p></div>
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th class="r">${_('Євро за літр')}</th><th class="r">${_('Доларів за літр')}</th><th class="r">${_('Грн за літр')}</th><th></th></tr></thead><tbody>${Object.keys(FUEL).map(c=>`<tr><td>${esc(land(c))}</td><td class="r">${fmt(FUEL[c].eur||FUEL[c].uah/eur(),3)}</td><td class="r">${fmt(price(c)/usd(),3)}</td><td class="r">${fmt(price(c),2)}</td><td class="r"><button data-fuel="${c}">${_('Взяти в розрахунок')}</button></td></tr>`).join('')}</tbody></table></div>
  <div class="set"><h2>${_('Плата за дороги, євро за км')}</h2><p class="mut">${_('Орієнтовні ставки для Євро 5–6, 40 т, 5 осей, зібрані 22.12.2026. Впишіть свої, якщо знаєте точніші. Порожнє поле означає ставку програми.')}</p></div>
  <div class="scroll"><table><thead><tr><th>${_('Країна')}</th><th>${_('Автомагістралі')}</th><th>${_('Інші платні дороги')}</th></tr></thead><tbody>${Object.entries(RULES).filter(([,r])=>!r.pass).map(([c,r])=>`<tr><td>${esc(land(c))}</td>${['','2'].map(x=>`<td><input data-rate="${c+x}" aria-label="${esc(land(c))}" inputmode="decimal" placeholder="${dot(x?r.other??r.main:r.main)}" value="${esc(db.set.rates[c+x])}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <div class="set" id="copySet"><h2>${_('Копія даних')}</h2><p class="mut">${_("Рейси, замовники, машини й водії зберігаються лише в цьому браузері. Якщо його очистити, вони зникнуть, тому тримайте копію у файлі. З нього ж дані переносяться на інший комп'ютер.")}</p><p id="copyInfo"></p><p><button id="auto"></button> <button id="out">${_('Завантажити копію')}</button> <button id="in">${_('Відновити з файлу')}</button><input id="file" type="file" accept=".json" hidden></p></div>
  <div class="set"><h2>${_('Копії за днями')}</h2><p class="mut">${_('Такими були дані наприкінці дня. Програма сама зберігає копії за останні 7 днів, коли ви щось змінювали: у цьому браузері й у файлі копії.')}</p></div><div class="scroll" id="days"></div>`;
}
function rates(){$('l-rates').innerHTML=ratesPage();drawCopy()}
$('l-rates').addEventListener('input',e=>{
  const x=e.target;if(x.id==='eur'||x.id==='usd')db.set[x.id]=typed(x.value);else if(x.id==='wagePct')db.set.wagePct=typed(x.value);else if(x.id==='wageDay')db.set.wageDay=put(x.value);else if(x.dataset.rate)x.value.trim()?db.set.rates[x.dataset.rate]=typed(x.value):delete db.set.rates[x.dataset.rate];else return;
  x.classList.toggle('bad',Number.isNaN(x.id==='wageDay'?val(put(x.value)):num(x.value))||x.id==='wagePct'&&num(x.value)>=100);keep();
  if(found.length&&!db.calc.own.toll){db.calc.toll=String(Math.round(tollUah(variant())||0));}if(autoPrice()&&(x.id==='eur'||x.id==='usd'))setPrice(db.calc.fuel.cc);if(found.length)about();units();fill();
});
// New figures are put into the page that is there: a page drawn anew would lose the next field and the click that ended the typing
$('l-rates').addEventListener('change',e=>{
  if(!['eur','usd'].includes(e.target.id))return;
  const n=document.createElement('div'),q='td.r:not(:has(button)),p.mut',day=$('wageDay');n.innerHTML=ratesPage();
  const m=n.querySelectorAll(q),w=n.querySelector('#wageDay');$('l-rates').querySelectorAll(q).forEach((x,i)=>x.innerHTML=m[i].innerHTML);day.value=w.value;day.placeholder=w.placeholder;
});
$('l-rates').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.fuel){db.calc.price=fuelOf(b.dataset.fuel);keep();fill();say(`${_('Ціна солярки:')} ${field(db.calc.price)} ${un(_('грн за літр ('))}${land(b.dataset.fuel)}).`)}
  if(b.id==='out')download();if(b.id==='auto')copyDo(backup.copy.state==='on'?'stop':backup.copy.state==='ask'?'resume':'choose');
  if(b.id==='in')$('file').click();
  if(b.dataset.day){const e=backup.past().find(x=>x.at===+b.dataset.day);if(e)restore(structuredClone(e.data))}
});
$('l-rates').addEventListener('change',async e=>{
  if(e.target.id!=='file')return;const f=e.target.files[0];e.target.value='';if(!f)return;
  let d;try{d=JSON.parse(await f.text())}catch{}
  if(!valid(d))return say(_('Цей файл не схожий на дані MyWay. Нічого не змінено.'));
  const back=backup.hold();backup.adopt(d);restore(d,back);
});
function restore(d,back){
  const old=structuredClone({...db}),put=x=>{replace(x);dayRates();texts=stops().map(s=>s?.label||'');if(!stops()[0]&&db.calc.from){texts[0]=db.calc.from;texts[1]=db.calc.to||''}changed();all()};
  backup.keepNow();put(d);say(`${_('Дані відновлено. Рейсів:')} ${db.trips.length}.`,()=>{back?.();put(old)});
}

/* ---------- copy of the data ---------- */
function download(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([backup.text()],{type:'application/json'}));a.download=`myway-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);backup.mark()}
const DO={choose:_('Увімкнути автокопію'),resume:_('Продовжити'),stop:_('Вимкнути автокопію'),download:_('Завантажити копію'),open:_('Відновити з файлу'),back:_('Відновити')};
function copyNow(){ // what to say about the copy, what to offer, is it a warning
  const{state,at,name}=backup.copy,d=new Date(at),p=n=>String(n).padStart(2,'0'),t=new Date(),when=!at?'':d.toDateString()===t.toDateString()?`${p(d.getHours())}:${p(d.getMinutes())}`:`${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()}`;
  if(state==='on')return[`${_('Копія у файлі:')} ${when}`,'',false,name];
  if(state==='ask')return[_('Копія не пишеться: браузер чекає дозволу.'),'resume',true,name];
  if(state==='other')return[_('У копії є дані, а тут порожньо.'),'back',true,name];
  if(state==='lost')return[_('Копія не записується.'),'choose',true,name];
  if(backup.empty())return['','open',false,''];
  return[at?`${_('Остання копія:')} ${when}`:_('Копії даних немає.'),backup.able?'choose':'download',backup.stale(),''];
}
function drawCopy(){
  const[t,k,warn,name]=copyNow(),{state}=backup.copy;
  $('copy').innerHTML=(t?`<span${warn?' class="warn"':''}>${t}</span> `:'')+(k?`<button type="button" class="link" data-copy="${k}">${DO[k]}</button>`:'');
  if(!$('copyInfo'))return;
  $('copyInfo').innerHTML=!backup.able?_('Цей браузер не вміє писати копію сам. Програма нагадуватиме завантажити її раз на тиждень. Автоматична копія працює в Chrome і Edge.'):state==='on'?`${_('Копія оновлюється сама після кожної зміни у файлі')} <b>${esc(name)}</b>. ${esc(t)}.`:state==='off'?_("Увімкніть автокопію й виберіть, де тримати файл. Далі програма оновлюватиме його сама. Найнадійніше місце: папка iCloud Drive, тоді копія лишиться, навіть якщо зламається комп'ютер."):esc(t);
  $('auto').hidden=!backup.able||state==='other'||backup.empty()&&state!=='on';$('auto').textContent=DO[state==='on'?'stop':state==='ask'?'resume':'choose'];$('auto').className=state==='on'?'':'main';$('out').disabled=backup.empty();
  // Drawn only when something is new, or a click could fall between two drawings
  const h=daysTable();if($('days').drawn!==h){$('days').innerHTML=h;$('days').drawn=h}
}
function daysTable(){
  const l=backup.past(),n=(t,x)=>x?.length?[`<span class="nw">${t} ${x.length}</span>`]:[];
  if(!l.length)return`<div class="none"><p>${backup.empty()?_('Копій ще немає.'):_("Копія за сьогодні з'явиться тут завтра.")}</p></div>`;
  return`<table><thead><tr><th>${_('Дата')}</th><th>${_('Вміст')}</th><th></th></tr></thead><tbody>${l.map(({day,at,data:d,kept})=>`<tr><td><span class="nw">${dmy(day)}, ${new Date(at).toTimeString().slice(0,5)}</span>${kept?`<br><small class="mut">${_('перед заміною даних')}</small>`:''}</td><td>${[...n(_('рейсів:'),d.trips),...n(_('машин:'),d.trucks),...n(_('водіїв:'),d.drivers),...n(_('замовників:'),d.customers)].join(', ')}</td><td class="r"><button data-day="${at}">${_('Відновити')}</button></td></tr>`).join('')}</tbody></table>`;
}
async function copyDo(k){
  try{
    if(k==='download')download();
    if(k==='open')$('file').click();
    if(k==='choose'&&await backup.choose())say(_('Автокопію ввімкнено.'));
    if(k==='resume'&&await backup.resume())say(_('Копія знову пишеться.'));
    if(k==='stop'){await backup.stop();say(_('Автокопію вимкнено. Файл лишився на місці.'))}
    if(k==='back'){const d=await backup.fromFile();valid(d)?restore(d):say(_('Цей файл не схожий на дані MyWay. Нічого не змінено.'))}
  }catch(e){console.error(e);say(_('Не вдалося записати файл. Виберіть інше місце.'))}
}
$('copy').onclick=e=>{const k=e.target.closest('[data-copy]')?.dataset.copy;if(k)copyDo(k)};

function units(){
  document.querySelectorAll('[data-m]').forEach(e=>e.firstChild.data=un(_(e.dataset.m))+' ');
  $('rate').innerHTML=[['€',eur()],['$',usd()]].map(([c,r])=>`1 ${c} = ${dot(r.toFixed(2))} ${_('грн')}`).join('<br>');
  $('cur').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.value===cur));
}
$('cur').onclick=e=>{const b=e.target.closest('button');if(!b||b.value===cur)return;setCur(b.value);all();if(found.length){about();view.say(popup())}};
// The lists of drivers and trucks are also used in the journal
function all(){units();lists();trips();rates();fill();sums.draw()}
// The route line was dragged from the point `at`: add a stop between the right neighbours
function via(lat,lon,at){
  const v=variant();if(!v)return;if(stops().length>9||!stops().every(Boolean))return say(_('Більше зупинок додати не можна.'));
  const near=(p,a=1)=>{let m=1e9,k=a;for(let i=a;i<v.pts.length;i++){const d=segDist(p,v.pts[i-1],v.pts[i]);if(d<m-.001){m=d;k=i}}return k};
  const x=near(at);let i=1,k=1;for(;i<stops().length-1;i++){k=near([stops()[i].lon,stops()[i].lat],k);if(k>x)break}
  stops().splice(i,0,null);texts.splice(i,0,'');onMap(lat,lon,i);
}
view.start({via,click:onMap,drag:(i,lat,lon)=>onMap(lat,lon,i)});
costs.start({say,keep});sums.start({name:truckName,open:id=>jump('trips',id,'pay'),trips:(from,to)=>{Object.assign(F,{from,to,driver:'',truck:''});location.hash='trips'}});
$('toSums').onclick=()=>location.hash='sums';$('s-back').onclick=()=>location.hash='rates';
customers.start({say,btns,jump,save:()=>{keep();lists();trips()},sum:l=>`${total(l,'pay')} ${unit()}`});
all();tab('way');show();
if(broken)keep();else $('saved').textContent=_('Усе зберігається саме');
// Trips and expenses saved before a currency was added get its rate of today once, and keep it
let rated=false;
function dayRates(){let add=false;if(rated)for(const t of[...db.trips,...db.trucks.flatMap(t=>t.costs||[])])for(const[c,r]of[['eur',eur()],['usd',usd()]])if(!t[c]){t[c]=r;add=true}return add}
fresh().then(ok=>{rated=true;const add=dayRates();if(add)keep();if(ok&&autoPrice())setPrice(db.calc.fuel.cc);if(ok||add){units();rates();trips();fill();sums.draw();if(found.length)about()}});
backup.start(drawCopy);track.start(drawGps);
onOutside(()=>{if(dayRates())keep();texts=stops().map(s=>s?.label||'');all()});
rename(stops()).then(ok=>{if(ok){texts=stops().map((s,i)=>s?.label||texts[i]);keep();drawStops()}if(stops().every(Boolean)&&!found.length&&!busy)build(true)});
$('lang').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',b.value===lang);b.onclick=()=>b.value!==lang&&setLang(b.value)});
if(!db.calc.fuel.cc)String(db.calc.price)===dot(FUEL.UA.uah)?priceAt():keepPrice();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
