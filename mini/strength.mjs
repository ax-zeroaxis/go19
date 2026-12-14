import {gradeMove} from './review.mjs';
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const quantile=(a,q)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*q;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1);};
export const rankLabels=[...Array.from({length:30},(_,i)=>(30-i)+'k'),...Array.from({length:9},(_,i)=>(i+1)+'d'),...Array.from({length:9},(_,i)=>(i+1)+'p')];
export function performance(moves,positions,side,limit=moves.length){
 const n=Math.min(moves.length,limit),rows=[];let total=0,top=0,known=0;
 for(let i=1;i<=n;i++){if((i%2?1:2)!==side)continue;total++;
 const a=positions[i-1],b=positions[i],g=gradeMove(a,b,side);if(!g)continue;
 if(a.model!==b.model||a.backend!==b.backend)continue;
 rows.push({i,loss:g.loss,winLoss:Math.max(0,-g.winDelta)});
 if(Number.isInteger(a.best)){known++;if(a.best===moves[i-1])top++;}
 }
 const l=rows.map(r=>r.loss),count=l.length;
 return {total,count,meanLoss:mean(l),medianLoss:quantile(l,.5),p90:quantile(l,.9),meanWinLoss:mean(rows.map(r=>r.winLoss)),top1:known?top/known:null,top1Count:known,bad2:l.filter(x=>x>=2).length,bad3:l.filter(x=>x>=3).length,bad5:l.filter(x=>x>=5).length,score:mean(l.map(x=>Math.max(0,Math.round(100-10*x)))),phases:[[1,40],[41,100],[101,n]].filter(([a,b])=>a<=n&&a<=b).map(([a,b])=>{const r=rows.filter(x=>x.i>=a&&x.i<=b);return {from:a,to:Math.min(b,n),count:r.length,meanLoss:mean(r.map(x=>x.loss))};})};
}
// Fixed 100-ply window; one labelled player performance per game and side.
// Exact settings/model/backend/komi matching avoids pooling unlike experiments.
export function calibrationSample(moves,positions,settings,komi,side){
 if(moves.length<100||positions.length<101||![1,2].includes(side))return null;
 const ps=positions.slice(0,101);
 if(ps.some(p=>!p||!Number.isFinite(p.lead)||!Number.isFinite(p.win)||!p.model||!p.backend||!Number.isFinite(p.visits)||p.visits<settings.visits*.75))return null;
 const model=ps[0].model,backend=ps[0].backend;
 if(ps.some(p=>p.model!==model||p.backend!==backend))return null;
 const p=performance(moves,positions,side,100);if(p.count!==50)return null;
 return {key:JSON.stringify([1,settings.visits,settings.backend,backend,model,komi,'chinese',100]),game:moves.slice(0,100).join(','),side,meanLoss:p.meanLoss,top1:p.top1,bad3:p.bad3};
}
export function addReference(refs,sample,system,rank){
 system=String(system).trim().slice(0,60);
 if(!sample||!system||!rankLabels.includes(rank))throw Error('需要完整前100手、相同引擎设置以及已知真实段位。');
 return refs.filter(r=>!(r.key===sample.key&&r.game===sample.game&&r.side===sample.side&&r.system===system)).concat({...sample,system,rank});
}
export function estimate(sample,refs,system){
 if(!sample)return {reason:'段位对照需要前100手完整分析，模型/后端一致，每个局面至少达到所选搜索次数的75%。'};
 system=String(system).trim();
 const eligible=refs.filter(r=>r.key===sample.key&&r.system===system&&r.game!==sample.game&&rankLabels.includes(r.rank)&&Number.isFinite(r.meanLoss));
 const groups=rankLabels.map(rank=>{const a=eligible.filter(r=>r.rank===rank);const games=new Map();for(const r of a){const v=games.get(r.game)||[];v.push(r.meanLoss);games.set(r.game,v);}const v=[...games.values()].map(mean);return {rank,n:v.length,median:quantile(v,.5),lo:quantile(v,.1),hi:quantile(v,.9)};}).filter(g=>g.n>=3);
 if(groups.length<2)return {reason:'同一段位体系至少需两个段位各3盘独立参考棋谱；当前棋局不计入自身标定。',groups,referenceCount:eligible.length};
 const lo=Math.min(...groups.map(g=>g.lo)),hi=Math.max(...groups.map(g=>g.hi));
 if(sample.meanLoss<lo||sample.meanLoss>hi)return {reason:'本局掉目超出参考样本范围，不外推段位。',groups,referenceCount:eligible.length};
 const matches=groups.filter(g=>sample.meanLoss>=g.lo&&sample.meanLoss<=g.hi);
 const closest=[...groups].sort((a,b)=>Math.abs(a.median-sample.meanLoss)-Math.abs(b.median-sample.meanLoss))[0];
 return {groups,matches:matches.map(g=>g.rank),closest:closest.rank,referenceCount:eligible.length,reason:matches.length?'经验对照（非正式段位或置信区间）':'样本区间不重合，仅显示最近中位数，不推断段位。'};
}
