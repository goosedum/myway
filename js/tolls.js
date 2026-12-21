import{_}from'./lang.js';
// Rules and approximate rates for Euro 5–6, 40 t, 5 axles, in euro per km. Checked on 21.12.2026.
// main: motorways and expressways, other: the remaining toll roads
const from27=()=>new Date()>=new Date(2027,0,1);
const M={m:1};
export const RULES={
  PL:{re:/^[AS] ?\d/,main:.126,other:.094,t:_('e-TOLL для машин понад 3,5 т. Позначено всі дороги A і S. Окремі їх ділянки можуть бути безплатними, а частина державних доріг теж платна, але не позначена.'),u:'https://etoll.gov.pl/en/'},
  DE:{re:/^[AB] ?\d/,main:.35,other:.35,t:_('Плата за кілометр на автобанах і федеральних дорогах (A і B).'),u:'https://www.toll-collect.de/en/'},
  RO:{re:/^(A|DN|DEx) ?\d/i,main:.1,other:.05,t:_('TollRo з 1 жовтня 2026 року: плата за кілометр на автомагістралях і національних дорогах (A і DN).'),u:'https://transport-online.de/en/news/romania-distance-based-toll-tollro-launches-october-193386.html'},
  LT:from27()?{re:/^A ?\d/,main:.111,other:.111,t:_('Via Toll: плата за кілометр. Позначено дороги A, ставка приблизна.'),u:'https://vialietuva.lt/en/via-toll-en'}
    :{pass:1,t:_('До 31 грудня 2026 року потрібна віньєтка, з 1 січня 2027 року плата за кілометр Via Toll. Вартість віньєтки в розрахунок не входить.'),u:'https://vialietuva.lt/en/via-toll-en'},
  LV:{pass:1,t:_('Потрібна віньєтка для вантажівок понад 3 т. Її вартість у розрахунок не входить.'),u:'https://lvvignette.eu'},
  MD:{pass:1,t:_('Потрібна віньєтка для машин, зареєстрованих не в Молдові. Її вартість у розрахунок не входить.'),u:'https://evinieta.gov.md'},
  AT:{...M,main:.57},HU:{...M,main:.46},SK:{...M,main:.27},CZ:{...M,main:.19},SI:{...M,main:.32},HR:{...M,main:.2},BE:{...M,main:.25},
  NL:{...M,main:from27()?.206:.156},FR:{main:.22},IT:{main:.17},ES:{main:.18},BG:{...M,main:0,t:_('Плата за кілометр для машин понад 3,5 т. Ставку не знайдено, впишіть її в розділі «Тарифи».')},
};
for(const r of Object.values(RULES))r.t??=_('Плата за користування автомагістралями. Платними можуть бути й інші дороги.');
export const isToll=(cc,e)=>{const r=RULES[cc];if(!r||r.pass)return e.toll&&!r?.pass;return e.toll||e.road==='motorway'&&!!(r.re||r.m)||!!r.re&&e.names.some(x=>r.re.test(x))};
export const isMain=e=>e.road==='motorway'||e.names.some(x=>/^(A|S|DEx) ?\d/i.test(x));
// Older Euro classes: an official table is known only for Poland, €/км
const PL_OLD={4:[.169,.135],3:[.209,.169]};
export function rate(cc,main,euro,set){
  const own=set.rates[cc+(main?'':'2')];if(own!==undefined&&own!=='')return own;
  if(cc==='PL'&&PL_OLD[euro])return PL_OLD[euro][main?0:1];
  const r=RULES[cc];return r?(main?r.main:r.other??r.main)||0:0;
}
