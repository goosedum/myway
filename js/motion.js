// Opening and folding of rows, the same movement in both directions. A list is changed at once, so the cursor and the clicks work
// with its new lines; the movement is only drawn over it and can be turned back at any moment
const TIME=280,calm=matchMedia('(prefers-reduced-motion:reduce)'),top=e=>e.getBoundingClientRect().top;
let frame,free; // free: the user is scrolling the page
for(const k of['wheel','touchmove'])addEventListener(k,()=>free=true,{passive:true});
// The height that a part staying at the top of the window takes there
export const stuck=e=>{const c=getComputedStyle(e);return c.position==='sticky'?e.offsetHeight+parseFloat(c.top):0};

/* sizes(x) sets the heights while x goes from 0 to 1. Whatever changes above it, the row `e` keeps its place `y` on the screen,
   or goes up to `low` to be seen in full, but not behind `head`. Resolves unless something stops it */
const run=(e,y,head,low,sizes)=>new Promise(done=>{
  cancelAnimationFrame(frame);free=false;
  const way=Math.round(y-Math.max(head,Math.min(y,low))),from=performance.now(),next=now=>{
    if(!e.offsetHeight)return; // the list was drawn anew, or another tab is open
    const p=calm.matches?1:Math.min(1,Math.max(0,now-from)/TIME),x=p*p*(3-2*p),at=top(e);
    sizes(x);scrollBy(0,top(e)-(free?at:y-Math.round(way*x)));
    if(p<1)frame=requestAnimationFrame(next);else done();
  };
  next(from);
});

/* Journal: draw(b) turns the lines of a trip into fields or back, for each of `rows`. While a trip moves, a gap takes its place in the
   table and changes the height, and both looks of the trip lie over it: the two lines at k=0, the card with the fields at k=1.
   The arrow and the light go over from one to the other. `floor` is the lowest place for the end of `row` */
let moving=[];
export function reshape(rows,draw,row,head,floor){
  const y=top(row),table=row.parentNode,wide=[...table.rows[0].cells].map(c=>c.getBoundingClientRect().width);
  moving=moving.filter(m=>m.gap.isConnected);for(const m of moving)m.from=m.k;
  for(const b of rows){
    const r=b.getBoundingClientRect();let m=moving.find(m=>m.b===b);
    if(!m&&b!==row&&(r.bottom<0||r.top>innerHeight)){draw(b);continue} // nobody sees it
    if(m)m.old.remove();
    else{
      moving.push(m={b,from:+b.classList.contains('open'),gap:document.createElement('tbody')});
      m.gap.className=b.classList.contains('lit')?'gap lit':'gap';m.gap.innerHTML=`<tr style="height:${r.height}px"><td colspan="9"></td></tr>`;b.before(m.gap);
    }
    const old=m.old=document.createElement('tbody');old.className=b.className;old.inert=true;old.append(...b.children);
    draw(b);b.after(old);m.to=+b.classList.contains('open');
    [m.card,m.line]=m.to?[b,old]:[old,b];
    for(const e of[b,old]){e.classList.add('fly');[...e.rows[0].cells].forEach((c,i)=>c.style.width=wide[i]+'px')}
    m.hi=m.card.offsetHeight;m.lo=m.line.offsetHeight;
    m.pins=['.more','.state'].map(s=>{
      const pin=m.line.querySelector(s);pin.style.translate='';
      const[p,q]=[m.card.querySelector(s),pin].map(e=>e.getBoundingClientRect());
      return[pin,p.left-q.left,p.top+p.height/2-top(m.card)-q.top-q.height/2+top(m.line)];
    });
  }
  const{gap,to,hi,lo}=moving.find(m=>m.b===row);
  return run(gap,y,head,floor-(to?hi:lo),x=>{
    for(const m of moving){m.k=m.from+(m.to-m.from)*x;m.h=Math.round(m.lo+(m.hi-m.lo)*m.k);m.gap.firstChild.style.height=m.h+'px'}
    const zero=top(table);
    for(const{card,line,gap,k,h,hi,lo,pins}of moving){
      const at=top(gap)-zero;
      card.style.cssText=`--k:${k};top:${at}px;clip-path:inset(0 0 ${hi-h+1}px)`;line.style.cssText=`--k:${k};top:${at}px;clip-path:inset(0 0 ${lo-h+1}px)`;
      for(const[e,dx,dy]of pins)e.style.translate=`${dx*k}px ${dy*k}px`;
    }
  }).then(()=>{
    for(const{b,gap,old,pins}of moving){
      gap.remove();old.remove();b.classList.remove('fly');b.removeAttribute('style');
      for(const c of b.rows[0].cells)c.style.width='';for(const[e]of pins)e.removeAttribute('style');
    }
    moving=[];
  });
}

/* Customers: the box under the row grows or shrinks between two heights, and the arrow of the row turns from the side `k` */
export function slide(box,from,to,row,y,k,head,floor){
  const b=row.querySelector('.more'),end=+(b.getAttribute('aria-expanded')==='true');box.style.overflow='hidden';
  return run(row,y,head,floor-to-(top(box)-top(row)),x=>{
    box.style.height=Math.round(from+(to-from)*x)+'px';b.style.setProperty('--k',k+(end-k)*x);
  }).then(()=>{for(const e of[box,b])e.removeAttribute('style')});
}
