// Data is saved automatically after every change. Do not change the key or the format: the user's saved data depends on them.
import{dayCount}from'./util.js';
const KEY='tbl-data';
const blank=()=>({trip:'',stops:[null,null],mode:'both',truck:'',customer:'',km:'',cargo:'',empty:'',price:'',pay:'',toll:'',auto:false,own:{},extras:[],tolls:true,fuel:{},load:'',loadDay:'',loadTime:'',unloadDay:'',unloadTime:''});
export const valid=d=>!!d&&d.v===1&&Array.isArray(d.drivers)&&Array.isArray(d.trucks)&&!!d.calc&&Array.isArray(d.calc.extras);
/* For a day after the driver's pay was added, both the first and the last day of a trip counted, one more than now.
   Such trips are counted again. Days and pay typed by the user stay. */
function recount(t){
  const n=dayCount(t.date,t.loadTime,t.unloadDay,t.unloadTime);if(!(n>0)||t.days!==n+1||t.fix?.days)return;
  for(const x of[t,t.plan])if(x?.days>1){
    const k=t.terms,auto=k&&x.pay!=null&&x.wage!=null&&Math.abs(x.wage-x.pay*k.pct/100-x.days*k.day)<1;
    x.days--;if(auto){x.wage-=k.day;if(x.profit!=null)x.profit+=k.day}
  }
}
export function normal(d){ // days: the copies of earlier days in the file of the copy, they are not a part of the data
  d.trips??=[];d.customers??=[];d.set??={};d.set.eur??='';d.set.usd??='';d.set.rates??={};delete d.set.hideTolls;delete d.days;d.set.wagePct??='';d.set.wageDay??='';
  d.calc={...blank(),...d.calc};
  if(!Array.isArray(d.calc.stops)||d.calc.stops.length<2)d.calc.stops=[null,null];
  d.trips.forEach(recount);
  return d;
}
export const blankCalc=blank;
export const db=normal({v:1,drivers:[],trucks:[],calc:blank()});
export let broken=false;
export function replace(d){for(const k in db)delete db[k];Object.assign(db,normal(d));broken=false}
export function load(){
  try{const raw=localStorage.getItem(KEY);if(!raw)return;const d=JSON.parse(raw);if(!valid(d))throw 0;replace(d)}catch{broken=true}
}
// Returns true if the data was really written
export function save(){
  if(broken)return false;
  try{localStorage.setItem(KEY,JSON.stringify(db));return true}catch{return false}
}
// Another tab changed the data
export const onOutside=f=>addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){load();f()}});
navigator.storage?.persist?.().catch(()=>{});
