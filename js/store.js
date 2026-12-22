// Data is saved automatically after every change. Do not change the key or the format: the user's saved data depends on them.
const KEY='tbl-data';
const blank=()=>({stops:[null,null],mode:'both',truck:'',km:'',cargo:'',empty:'',price:'',pay:'',toll:'',auto:false,own:{},extras:[],tolls:true,fuel:{},load:'',loadDay:'',loadTime:'',unloadDay:'',unloadTime:''});
export const valid=d=>!!d&&d.v===1&&Array.isArray(d.drivers)&&Array.isArray(d.trucks)&&!!d.calc&&Array.isArray(d.calc.extras);
export function normal(d){
  d.trips??=[];d.set??={};d.set.eur??='';d.set.rates??={};delete d.set.hideTolls;d.set.wagePct??='';d.set.wageDay??='';
  d.calc={...blank(),...d.calc};
  if(!Array.isArray(d.calc.stops)||d.calc.stops.length<2)d.calc.stops=[null,null];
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
