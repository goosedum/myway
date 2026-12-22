import{_}from'./lang.js';
// Rules and approximate rates for Euro 5–6, 40 t, 5 axles, in euro per km. Checked on 22.12.2026.
// main: motorways and expressways, other: the remaining toll roads
// pass: price of a vignette, € for a day and a week, by Euro class. It is not added to the cost by itself. Checked on 22.12.2026
const from27=()=>new Date()>=new Date(2027,0,1);
const M={m:1};
export const RULES={
  PL:{re:/^[AS] ?\d/,main:.126,other:.094,t:_('e-TOLL для машин понад 3,5 т. Позначено всі дороги A і S. Окремі їх ділянки можуть бути безплатними, а частина державних доріг теж платна, але не позначена.'),u:'https://etoll.gov.pl/en/'},
  DE:{re:/^[AB] ?\d/,main:.35,other:.35,t:_('Плата за кілометр на автобанах і федеральних дорогах (A і B).'),u:'https://www.toll-collect.de/en/'},
  RO:{re:/^(A|DN|DEx) ?\d/i,main:.1,other:.05,t:_('TollRo з 1 жовтня 2026 року: плата за кілометр на автомагістралях і національних дорогах (A і DN).'),u:'https://transport-online.de/en/news/romania-distance-based-toll-tollro-launches-october-193386.html'},
  LT:from27()?{re:/^(A ?\d+|1(02|07|08|22|25|28|29|3[01257]|40|45|46|50|63|64|66|90|95))$/,main:.118,other:.118,t:_('Via Toll: плата за кілометр на дорогах A і частині регіональних. Біля міст деякі ділянки безплатні, але теж позначені.'),u:'https://viatoll.lt/en/toll-roads/'}
    :{pass:{6:[23,68],5:[25,75]},t:_('До 31 грудня 2026 року потрібна віньєтка, з 1 січня 2027 року плата за кілометр Via Toll.'),u:'https://vialietuva.lt/en/via-toll-en'},
  LV:{pass:{6:[22,55],5:[30,75]},t:_('Потрібна віньєтка для вантажівок понад 3 т.'),u:'https://lvvignette.eu'},
  MD:{pass:{6:[11,55],5:[11,55],4:[11,55],3:[11,55]},t:_('Потрібна віньєтка для машин, зареєстрованих не в Молдові.'),u:'https://evinieta.gov.md'},
  EE:{pass:{6:[22,55],5:[26,65]},t:_('Потрібна віньєтка для вантажівок понад 3,5 т.'),u:'https://www.teetasu.ee/rates'},
  AT:{...M,main:.57},HU:{...M,main:.46},SK:{...M,main:.27},CZ:{...M,main:.19},SI:{...M,main:.32},HR:{...M,main:.2},BE:{...M,main:.25},
  NL:{...M,main:from27()?.206:.156},FR:{main:.22},IT:{main:.17},ES:{main:.18},
  BG:{re:/^(A ?\d+|\d)$/,main:.21,other:.19,t:_('Плата за кілометр на автомагістралях і дорогах I класу. Окремі дороги II класу теж платні, але не позначені.'),u:'https://www.bgtoll.bg/dokumenti/tol-taksa'},
};
for(const r of Object.values(RULES))r.t??=_('Плата за користування автомагістралями. Платними можуть бути й інші дороги.');
export const isToll=(cc,e)=>{const r=RULES[cc];if(!r||r.pass)return e.toll&&!r?.pass;return e.toll||e.road==='motorway'&&!!(r.re||r.m)||!!r.re&&e.names.some(x=>r.re.test(x))};
// Toll roads told by the road number alone, when nothing else is known about the road
const WIDE={HU:/^M ?\d/,CZ:/^D ?\d/,SK:/^[DR] ?\d/,AT:/^[AS] ?\d/,SI:/^[AH] ?\d/,BE:/^[AE] ?\d/,ES:/^AP/};
export const guess=(cc,names)=>{const r=RULES[cc],wide=names.some(x=>(WIDE[cc]||/^A ?\d/).test(x));return{road:wide?'motorway':'',toll:wide&&!!r&&!r.pass}};
export const isMain=e=>e.road==='motorway'||e.names.some(x=>/^(A|S|DEx) ?\d/i.test(x));
// Older Euro classes: an official table is known only for Poland, €/км
const PL_OLD={4:[.169,.135],3:[.209,.169]};
export function rate(cc,main,euro,set){
  const own=set.rates[cc+(main?'':'2')];if(own!==undefined&&own!=='')return own;
  if(cc==='PL'&&PL_OLD[euro])return PL_OLD[euro][main?0:1];
  const r=RULES[cc];return r?(main?r.main:r.other??r.main)||0:0;
}
