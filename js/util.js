import{_,lang}from'./lang.js';
export const $=id=>document.getElementById(id);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// Empty field = 0; commas and spaces are allowed; an error or a minus = NaN
export const num=s=>{const t=String(s??'').replace(/\s/g,'').replace(',','.');if(!t)return 0;return /^\d*\.?\d+$|^\d+\.$/.test(t)?Number(t):NaN};
// In English a comma separates thousands ("90,000"); drop it before the text is saved
export const typed=s=>lang==='en'&&/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(String(s).trim())?String(s).replace(/,/g,''):s;
export const fmt=(n,d=0)=>n.toLocaleString(lang==='en'?'en-GB':'uk-UA',{maximumFractionDigits:d});
export const hm=s=>{const m=Math.round(s/60),h=Math.floor(m/60);return h?h+` ${_('год')}`+(m%60?' '+m%60+` ${_('хв')}`:''):m+` ${_('хв')}`};
const lands=new Intl.DisplayNames([lang],{type:'region'});
export const land=c=>{try{return lands.of(c)}catch{return c||'?'}};
export const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
