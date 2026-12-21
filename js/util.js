export const $=id=>document.getElementById(id);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// Порожнє поле = 0; кома й пробіли дозволені; помилка або мінус = NaN
export const num=s=>{const t=String(s??'').replace(/\s/g,'').replace(',','.');if(!t)return 0;return /^\d*\.?\d+$|^\d+\.$/.test(t)?Number(t):NaN};
export const fmt=(n,d=0)=>n.toLocaleString('uk-UA',{maximumFractionDigits:d});
export const uah=n=>fmt(n)+' грн';
export const hm=s=>{const m=Math.round(s/60),h=Math.floor(m/60);return h?h+' год'+(m%60?' '+m%60+' хв':''):m+' хв'};
const lands=new Intl.DisplayNames(['uk'],{type:'region'});
export const land=c=>{try{return lands.of(c)}catch{return c||'?'}};
export const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
