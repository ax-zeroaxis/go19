// HumanSL maximum-likelihood fit. This is not an official rating.
export const GRID=[1,4,7,10,13,17,20,23,26,29];
export const rankLabel=x=>{const n=Math.max(1,Math.min(29,Math.round(x)));return n<=9?(10-n)+'d':(n-9)+'k';};
export const profiles=era=>GRID.map(x=>(era==='preaz'?'preaz_':'rank_')+rankLabel(x));
export function pickIndices(moves,side,max=50){
 const a=moves.map((m,i)=>({m,n:i+1})).filter(x=>x.m>=0&&(x.n%2?1:2)===side).map(x=>x.n);
 return a.length<=max?a:Array.from({length:max},(_,i)=>a[Math.floor(i*a.length/max)]);
}
export function fitHuman(rows){
 if(rows.length<20)return null;
 if(rows.some(r=>!Array.isArray(r)||r.length!==GRID.length||r.some(v=>!Number.isFinite(v)||v>1e-6)))throw Error('HumanSL 返回无效概率');
 const sums=GRID.map((_,i)=>rows.reduce((s,r)=>s+r[i],0));
 const best=sums.indexOf(Math.max(...sums)),peak=sums[best],near=GRID.filter((_,i)=>sums[i]>=peak-2);
 // Keep the observed grid rather than invent precision between profiles.
 return {moves:rows.length,rank:rankLabel(GRID[best]),edge:best===0?'strong':best===GRID.length-1?'weak':null,
  near:near.map(rankLabel),curve:GRID.map((x,i)=>({rank:rankLabel(x),relative:sums[i]-peak}))};
}

export function humanCheckpointKey(game,era,file,items){
 return JSON.stringify([2,game,era,file.name,file.size,items.map(x=>x.n)]);
}
export function restoreHumanCheckpoint(saved,key,items){
 if(!saved||saved.key!==key||!Number.isInteger(saved.at)||saved.at<0||saved.at>items.length)return null;
 const rows=saved.rows;
 if(!rows||![1,2].every(side=>Array.isArray(rows[side])&&rows[side].length===items.slice(0,saved.at).filter(x=>x.side===side).length&&rows[side].every(r=>Array.isArray(r)&&r.length===GRID.length&&r.every(v=>Number.isFinite(v)&&v<=1e-6))))return null;
 return {at:saved.at,rows:{1:rows[1].map(r=>r.slice()),2:rows[2].map(r=>r.slice())}};
}
