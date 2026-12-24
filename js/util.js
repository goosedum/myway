import{_,lang}from'./lang.js';
export const $=id=>document.getElementById(id);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// Empty field = 0; commas and spaces are allowed; an error or a minus = NaN
export const num=s=>{const t=String(s??'').replace(/\s/g,'').replace(',','.');if(!t)return 0;return /^\d*\.?\d+$|^\d+\.$/.test(t)?Number(t):NaN};
// In English a comma separates thousands ("90,000"); drop it before the text is saved
export const typed=s=>lang==='en'&&/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(String(s).trim())?String(s).replace(/,/g,''):s;
// A stored number as it is typed: with a comma in Ukrainian, with a point in English
export const dot=x=>lang==='en'?String(x??'').replace(',','.'):String(x??'').replace('.',',');
export const fmt=(n,d=0,least=0)=>n.toLocaleString(lang==='en'?'en-GB':'uk-UA',{minimumFractionDigits:least,maximumFractionDigits:d});
export const hm=s=>{const m=Math.round(s/60),h=Math.floor(m/60);return h?h+` ${_('год')}`+(m%60?' '+m%60+` ${_('хв')}`:''):m+` ${_('хв')}`};
// Periods of the filters: the first and the last day
const day=(y,m,d)=>today(new Date(y,m,d));
export const SPAN={all:()=>['',''],month:()=>{const n=new Date();return[day(n.getFullYear(),n.getMonth(),1),day(n.getFullYear(),n.getMonth()+1,0)]},last:()=>{const n=new Date();return[day(n.getFullYear(),n.getMonth()-1,1),day(n.getFullYear(),n.getMonth(),0)]},year:()=>{const y=new Date().getFullYear();return[day(y,0,1),day(y,11,31)]}};
export const spanOf=(from,to)=>Object.keys(SPAN).find(k=>{const[a,b]=SPAN[k]();return a===from&&b===to})||'own';
// Days of a trip: the difference between the dates of loading and unloading, 1 for a trip within one day.
// null: a date is missing, NaN: unloading is before loading
export const dated=s=>/^20\d\d-\d\d-\d\d$/.test(s||'');
export const dayCount=(a,at,b,bt)=>{if(!dated(a)||!dated(b))return null;const n=(Date.parse(b)-Date.parse(a))/864e5;return n<0||n===0&&at&&bt&&bt<at?NaN:Math.max(n,1)};
const plural=new Intl.PluralRules(lang==='en'?'en':'uk');
export const inDays=n=>`${fmt(n,1)} ${{one:_('день'),few:_('дні'),many:_('днів'),other:_('дня')}[plural.select(n)]}`;
export const inTrips=n=>`${fmt(n)}\u00a0${{one:_('рейс'),few:_('рейси')}[plural.select(n)]||_('рейсів')}`;
const lands=new Intl.DisplayNames([lang],{type:'region'});
export const land=c=>{try{return lands.of(c)}catch{return c||'?'}};
export const today=(d=new Date())=>{const p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
export const dmy=s=>s.split('-').reverse().join('.');
// Dates of a trip in words: "16–24 груд.", with the year if it is not the current one
const words=y=>new Intl.DateTimeFormat(lang==='en'?'en-GB':'uk-UA',{day:'numeric',month:'short',year:y?'numeric':undefined}),WORDS=[words(),words(1)];
export const dates=(a,b)=>{if(!dated(a))return'—';if(!dated(b))b='';const at=s=>new Date(s+'T12:00'),y=today().slice(0,4),f=WORDS[+[a,b].some(s=>s&&!s.startsWith(y))];return(b?f.formatRange(at(a),at(b)):f.format(at(a))).replace(/(\d)\s?рр?\.$/,'$1').replace(/(\d) (?=\p{L})/gu,'$1\u00a0')};
