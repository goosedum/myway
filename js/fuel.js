// EU: Weekly Oil Bulletin, 14.12.2026, taxes included. UA: Minfin, 21.12.2026. MD: ANRE, 22.12.2026.
export const INFO={eu:'14.12.2026',eur:48.0514,usd:44.9851,eurDate:'24.12.2026'};
export const FUEL={UA:{uah:89.54},MD:{eur:1.392},PL:{eur:1.516},RO:{eur:1.848},LT:{eur:2.078},LV:{eur:1.856},EE:{eur:1.87},DE:{eur:2.08},CZ:{eur:1.64},SK:{eur:1.761},HU:{eur:1.807},AT:{eur:1.91},BG:{eur:1.726},SI:{eur:1.677},HR:{eur:1.874},NL:{eur:2.048},BE:{eur:2.041},LU:{eur:1.748},FR:{eur:1.962},IT:{eur:2.157},ES:{eur:1.66},PT:{eur:1.923},GR:{eur:1.848},DK:{eur:1.879},SE:{eur:1.958},FI:{eur:2.268},IE:{eur:1.917}};
// Newer EU prices and the NBU rates of the euro and the dollar, updated daily by .github/workflows/site.yml
export async function fresh(){
  try{
    const j=await(await fetch('data/live.json',{cache:'no-cache'})).json();
    for(const[c,v]of Object.entries(j.diesel||{}))if(FUEL[c]&&!FUEL[c].uah&&v>.5&&v<5)FUEL[c]={eur:v};
    if(j.week)INFO.eu=j.week;if(j.eur>10){INFO.eur=j.eur;INFO.eurDate=j.eurDate}if(j.usd>10)INFO.usd=j.usd;
    return true;
  }catch{return false}
}
