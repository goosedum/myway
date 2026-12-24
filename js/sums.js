// Totals of a month or a year: what is left after diesel, roads, drivers and repairs, by truck, driver and customer
import{_,lang}from'./lang.js';
import{$,esc,fmt,dated,today,dmy,inDays,inTrips}from'./util.js';
import{db}from'./store.js';
import{cur,courseOf,unit,un}from'./money.js';
import{byId}from'./customers.js';

let on,by='month',at=today().slice(0,7); // from the main script: trips, open, name; a month or a year, and which one
const word=new Intl.DateTimeFormat(lang==='en'?'en-GB':'uk-UA',{month:'long',year:'numeric'});
const monthName=m=>{const s=word.format(new Date(m+'-15T12:00')).replace(/\s*р\.$/,'');return s[0].toUpperCase()+s.slice(1)};
const money=n=>{const d=cur==='uah'?0:2;return fmt(+n.toFixed(d)||0,d,d).replace('-','−')};
const SOME=12; // links to trips without a payment, as many at a time
const AZ=new Intl.Collator('uk',{numeric:true}).compare;
const costs=()=>db.trucks.flatMap(t=>(t.costs||[]).map(c=>({...c,truck:t.id})));
/* A trip belongs to the month of its loading, an expense of a truck to the month of its date. Each counts at the rates of its own day.
   Without the payment the profit of a trip is not known: it adds only its kilometres, and a note leads to it */
function add(l,c=[]){
  const o={n:l.length,km:0,days:0,litres:0,pay:0,cost:0,fuel:0,extra:0,wage:0,debt:0,wait:0,own:0};
  for(const t of l){
    const r=courseOf(t)[cur],m=k=>(t[k]||0)/r;for(const k of['km','days','litres'])o[k]+=t[k]||0;
    if(t.pay==null)continue;
    for(const k of['pay','cost','fuel','extra','wage'])o[k]+=m(k);if(!t.paid&&t.pay){o.debt+=m('pay');o.wait++} // counted in the profit all the same
  }
  for(const x of c)o.own+=x.sum/courseOf(x)[cur];
  o.profit=o.pay-o.cost-o.wage;o.net=o.profit-o.own;return o;
}
// The truck of a trip: by its id, so a new name does not split it in two; one deleted from the list is known only by name
function truckOf(t){
  if(!t.truck)return'';const mine=db.trucks.find(x=>x.id===t.calc?.truck)||db.trucks.find(x=>on.name(x)===t.truck);
  return mine?'#'+mine.id:'='+t.truck;
}
function groups(l,key,name,c=[],own=()=>''){
  const g=new Map(),get=k=>g.get(k)||g.set(k,{l:[],c:[]}).get(k);
  for(const t of l)get(key(t)).l.push(t);for(const x of c)get(own(x)).c.push(x);
  return[...g].map(([k,x])=>({name:name(k),...add(x.l,x.c)})).sort((a,b)=>b.net-a.net||AZ(a.name,b.name));
}
const N=['n',_('Рейсів'),n=>fmt(n)],KM=['km',_('Пробіг, км'),n=>fmt(n)],PAY=['pay',_('Оплата'),money],COST=['cost',_('Витрати рейсів'),money],WAGE=['wage',_('Зарплата водія'),money],
  OWN=['own',_('Витрати на машину'),money],NET=['net',_('Чистий прибуток'),money],PROFIT=['profit',_('Прибуток рейсів'),money],DAYS=['days',_('Днів'),n=>fmt(n,1)],DEBT=['debt',_('Не оплачено'),money];
const table=(title,first,rows,cols)=>rows.length?`<div class="set"><h2>${title}</h2></div><div class="scroll"><table class="sums"><thead><tr><th>${first}</th>${cols.map(([,n])=>`<th class="r">${n}</th>`).join('')}</tr></thead><tbody>${rows.map(o=>`<tr><td>${o.month?`<button type="button" class="link" data-month="${o.month}">${o.name}</button>`:esc(o.name)}</td>${cols.map(([k,n,f])=>`<td class="r${o[k]<0?' loss':''}" data-l="${n}">${f(o[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'';

// Trips without a payment: the note itself leads to the only one, several are listed
function gaps(l){
  const s=`${inTrips(l.length)} ${_('ще не враховано в прибутку, бо не вписано суму оплати.')} ${_('Впишіть її в журналі, навіть якщо гроші ще не прийшли.')}`,link=(t,x)=>`<button type="button" class="link" data-blank="${esc(t.id)}">${x}</button>`;
  return`<div class="warn">${l.length===1?link(l[0],s):`<p>${s}</p>${l.slice(0,SOME).map(t=>link(t,`${dmy(t.date)}, ${esc(t.way)||'—'}`)).join('')}${l.length>SOME?`<span>+${l.length-SOME}</span>`:''}`}</div>`;
}
export function draw(){
  if($('v-sums').hidden)return;
  const all=costs().filter(c=>dated(c.date)),days=[today(),...db.trips.map(t=>t.date),...all.map(c=>c.date)].filter(dated).map(d=>d.slice(0,7)).sort(),first=days[0],last=days.at(-1);
  at=at<first?first:at>last?last:at;const p=by==='year'?at.slice(0,4):at,is=x=>dated(x.date)&&x.date.startsWith(p),l=db.trips.filter(is),c=all.filter(is),o=add(l,c),blank=l.filter(t=>t.pay==null).sort((a,b)=>a.date.localeCompare(b.date));
  $('s-at').textContent=by==='year'?`${p}${lang==='en'?'':' рік'}`:monthName(p);$('s-prev').disabled=p<=first.slice(0,p.length);$('s-next').disabled=p>=last.slice(0,p.length);
  document.querySelector(`#s-by [value=${by}]`).checked=true;$('s-trips').disabled=!l.length;
  if(!l.length&&!c.length){$('l-sums').innerHTML=`<div class="none"><p>${_('За цей період немає ні рейсів, ні витрат на машини.')}</p></div>`;return}
  const kv=(n,v,s='')=>`<div><dt>${n}</dt><dd>${v}${s&&`<small>${s}</small>`}</dd></div>`,m=n=>`${money(n)} ${unit()}`;
  const months=by==='year'?[...new Set([...l,...c].map(x=>x.date.slice(0,7)))].sort().map(k=>({month:k,name:monthName(k).replace(/\s\d+$/,''),...add(l.filter(t=>t.date.startsWith(k)),c.filter(x=>x.date.startsWith(k)))})):[];
  $('l-sums').innerHTML=`<div class="top"><div><p>${_('Чистий прибуток')}</p><p class="big${o.net<0?' loss':''}">${m(o.net)}</p>${o.wait?`<p class="warn">${_('Ще не оплачено:')} ${m(o.debt)} ${_('за')} ${inTrips(o.wait)}</p>`:''}<p class="mut">${_('Після солярки, доріг, зарплати водіїв і витрат на машини.')}</p></div><dl class="kv">`
    +kv(_('Рейсів'),fmt(o.n),o.days?inDays(o.days):'')+kv(_('Пробіг'),`${fmt(o.km)} ${_('км')}`,`${fmt(o.litres)} ${_('л')}`)
    +kv(_('Оплата'),m(o.pay))
    +kv(_('Витрати рейсів'),m(o.cost),`${_('солярка')} ${money(o.fuel)}, ${_('інше')} ${money(o.extra)}`)+kv(_('Зарплата водіїв'),m(o.wage))+kv(_('Витрати на машини'),m(o.own),_('ремонти та інше'))+'</dl>'
    +(blank.length?gaps(blank):'')+'</div>'
    +table(un(_('За місяцями, грн')),_('Місяць'),months,[N,KM,PAY,COST,WAGE,OWN,NET])
    +table(un(_('За машинами, грн')),_('Машина'),groups(l,truckOf,k=>k[0]==='#'?on.name(db.trucks.find(t=>'#'+t.id===k)):k.slice(1)||_('Без машини'),c,x=>'#'+x.truck),[N,KM,PAY,COST,WAGE,OWN,NET])
    +table(un(_('За водіями, грн')),_('Водій'),groups(l,t=>t.driver||'',k=>k||_('Без водія')),[N,DAYS,KM,PAY,WAGE,PROFIT])
    +table(un(_('За замовниками, грн')),_('Замовник'),groups(l,t=>byId(t.customer)?.id||'',k=>byId(k)?.name||_('Без замовника')),[N,KM,PAY,DEBT,PROFIT])
    +`<div class="set"><p class="mut">${_('Рейс рахується в тому місяці, коли завантажився, а витрата на машину за своєю датою.')}</p></div>`;
}
const go=n=>{const[y,m]=at.split('-').map(Number);at=today(by==='year'?new Date(y+n,m-1,1):new Date(y,m-1+n,1)).slice(0,7);draw()};
export function start(o){
  on=o;$('s-prev').onclick=()=>go(-1);$('s-next').onclick=()=>go(1);
  $('s-by').onchange=e=>{by=e.target.value;draw()};
  $('s-trips').onclick=()=>{const[y,m]=at.split('-').map(Number);on.trips(...by==='year'?[`${y}-01-01`,`${y}-12-31`]:[at+'-01',today(new Date(y,m,0))])};
  $('l-sums').onclick=e=>{const id=e.target.closest('[data-blank]')?.dataset.blank;if(id)return on.open(id);const k=e.target.closest('[data-month]')?.dataset.month;if(k){by='month';at=k;draw();scrollTo(0,0);$('s-prev').focus({preventScroll:true})}};
}
