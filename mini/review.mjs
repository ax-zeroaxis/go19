import {initialPosition,initialOf,normalizeEdit} from './rules.mjs';
export function gradeMove(before,after,c){
  if(!before||!after||![before.lead,after.lead,before.win,after.win].every(Number.isFinite))return null;
  const sign=c===1?1:-1, delta=sign*(after.lead-before.lead), winDelta=100*sign*(after.win-before.win), loss=Math.max(0,-delta);
  const score=Math.max(0,Math.min(100,Math.round(100-10*loss)));
  const label=loss<=0.5?'好手':loss<=1.5?'稳健':loss<=3?'可改进':loss<=5?'失误':'大失误';
  return {score,label,delta,winDelta,loss};
}

export function parseSgf(input){
  const src=input.replace(/^\uFEFF/,'');let i=0;
  function ws(){while(i<src.length&&/\s/.test(src[i]))i++;}
  function value(){if(src[i++]!=='[')throw Error('SGF 属性缺少 [');let v='';while(i<src.length){let ch=src[i++];if(ch===']')return v;if(ch==='\\'){if(i>=src.length)break;ch=src[i++];if(ch==='\r'){if(src[i]==='\n')i++;continue;}if(ch==='\n')continue;}v+=ch;}throw Error('SGF 属性未闭合');}
  function tree(depth=0){if(depth>100)throw Error('SGF 分支层级过深');ws();if(src[i++]!=='(')throw Error('SGF 缺少棋谱起始符');const nodes=[];ws();while(src[i]===';'){i++;ws();const node={};while(/[A-Z]/.test(src[i]||'')){let k='';while(/[A-Z]/.test(src[i]||''))k+=src[i++];ws();const vs=[];while(src[i]==='['){vs.push(value());ws();}if(!vs.length||node[k])throw Error('SGF 属性格式错误：'+k);node[k]=vs;}nodes.push(node);ws();}if(!nodes.length)throw Error('SGF 没有节点');let main=[];let first=true;while(src[i]==='('){const branch=tree(depth+1);if(first){main=branch;first=false;}ws();}if(src[i++]!==')')throw Error('SGF 棋谱未闭合');return nodes.concat(main);}
  const nodes=tree();ws();if(i!==src.length)throw Error('仅支持单局 SGF');const root=nodes[0];if(root.GM&&root.GM[0]!=='1'||root.SZ&&root.SZ[0]!=='19')throw Error('仅支持 19 路围棋');const komi=root.KM?Number(root.KM[0]):7.5;if(!Number.isFinite(komi)||Math.abs(komi)>100)throw Error('无效贴目');const moves=[],actions=[];let initial=null,c=1,edited=false;
  const coord=v=>{if(!/^[a-s]{2}$/.test(v))throw Error('无效棋谱坐标：'+v);return (v.charCodeAt(1)-97)*19+v.charCodeAt(0)-97;};
  const points=v=>{if(!v.includes(':'))return [coord(v)];const [a,b,...rest]=v.split(':');if(rest.length)throw Error('无效预置棋子范围');const x=coord(a),y=coord(b),out=[];if(x%19>y%19||Math.floor(x/19)>Math.floor(y/19))throw Error('无效预置棋子范围');for(let row=Math.floor(x/19);row<=Math.floor(y/19);row++)for(let col=x%19;col<=y%19;col++)out.push(row*19+col);return out;};
  const setupChanges=node=>{const occupied=new Set(),changes=[];for(const [prop,v] of [['AB',1],['AW',2],['AE',0]])for(const value of node[prop]||[])for(const p of points(value)){if(occupied.has(p))throw Error('预置棋子位置重复');occupied.add(p);changes.push([p,v]);}if(node.PL&&(node.PL.length!==1||!['B','W'].includes(node.PL[0])))throw Error('无效行棋方');return {type:'edit',changes,...(node.PL?{turn:node.PL[0]==='W'?2:1}:{})};};
  const hasSetup=root.AB||root.AW||root.AE||root.PL||root.HA&&Number(root.HA[0])>0;
  if(hasSetup){
   if(root.B||root.W)throw Error('初始摆子和落子不能处于同一 SGF 节点');
   const board=Array(361).fill(0),edit=setupChanges(root);for(const [p,v] of edit.changes)board[p]=v;
   const first=nodes.slice(1).find(n=>n.B||n.W);c=root.PL?(root.PL[0]==='W'?2:1):Number(root.HA?.[0])>1?2:first?.W?2:1;
   initial=initialOf([initialPosition({board,turn:c},true)]);
  }
  for(const [index,node] of nodes.entries()){if(index>0&&(node.AB||node.AW||node.AE||node.PL)){if(node.B||node.W)throw Error('同一节点不能同时编辑与落子');const edit=normalizeEdit(setupChanges(node));actions.push(edit);edited=true;c=edit.turn??c;continue;}if(node.B&&node.W)throw Error('一个节点不能同时有黑白落子');const k=node.B?'B':node.W?'W':null;if(!k)continue;if(k!==(c===1?'B':'W')||node[k].length!==1)throw Error('棋谱未按黑白交替');const v=node[k][0];const move=v===''||v==='tt'?-1:coord(v);moves.push(move);actions.push(move);c=3-c;}return {moves,komi,...(initial?{initial}:{}),...(edited?{actions}:{})};
}

export function candidateIndex(m){return m.x===-1&&m.y===-1?-1:Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<19&&m.y>=0&&m.y<19?m.y*19+m.x:null;}

function numericArray(v,n,min,max){if(!v||v.length!==n)return null;const a=Array.from(v);return a.every(x=>Number.isFinite(x)&&x>=min&&x<=max)?a:null;}

export function packAnalysis(a,meta={}){
 const number=x=>Number.isFinite(x)?x:null;
 return {win:a.rootWinRate,lead:a.rootScoreLead,visits:number(a.rootVisits),best:meta.best??null,backend:meta.backend??null,model:meta.model??null,scoreStdev:number(a.rootScoreStdev),scoreSelfplay:number(a.rootScoreSelfplay),ownershipMode:a.ownershipMode??null,ownership:numericArray(a.ownership,361,-1,1),ownershipStdev:numericArray(a.ownershipStdev,361,0,2),policy:numericArray(a.policy,362,-1,1),candidates:(a.moves||[]).slice(0,50).map(m=>({x:m.x,y:m.y,order:number(m.order),winRate:number(m.winRate),scoreLead:number(m.scoreLead),scoreStdev:number(m.scoreStdev),visits:number(m.visits),prior:number(m.prior),pointsLost:number(m.pointsLost),winRateLost:number(m.winRateLost),pv:Array.isArray(m.pv)?m.pv.filter(x=>typeof x==='string').slice(0,100):[]})),warning:typeof a.engineWarning==='string'?a.engineWarning:null};
}

export function validateArchive(o){
 if(!o||o.format!=='go19-analysis'||![1,2,3].includes(o.version)||o.boardSize!==19||o.rules!=='chinese'||!Number.isFinite(o.komi)||Math.abs(o.komi)>100)throw Error('不支持的分析文件格式');
 if(o.version===2&&!o.initial)throw Error('缺少初始局面');if(o.version===1&&o.initial)throw Error('初始局面需要新版分析文件');const initial=o.initial?initialOf([initialPosition(o.initial,true)]):null;
 if(!Array.isArray(o.moves)||o.moves.length>2000||!o.moves.every(i=>Number.isInteger(i)&&i>=-1&&i<361))throw Error('棋谱落点无效');
 const actions=o.version===3?(Array.isArray(o.actions)&&o.actions.length<=4000?o.actions.map(a=>typeof a==='number'&&Number.isInteger(a)&&a>=-1&&a<361?a:normalizeEdit(a)):null):o.moves;
 if(!actions||o.version===3&&JSON.stringify(actions.filter(a=>typeof a==='number'))!==JSON.stringify(o.moves))throw Error('编辑记录与落子记录不匹配');
 if(![16,32,64,128].includes(o.settings?.visits)||!['webgpu','wasm','cpu'].includes(o.settings?.backend))throw Error('分析设置无效');
 if(!Array.isArray(o.positions)||o.positions.length!==actions.length+1)throw Error('局面数不匹配');
 const positions=o.positions.map(a=>{
  if(a===null)return null;
  if(!a||!Number.isFinite(a.win)||a.win<0||a.win>1||!Number.isFinite(a.lead)||!(a.best===null||Number.isInteger(a.best)&&a.best>=-1&&a.best<361))throw Error('局面评估无效');
  if(!Array.isArray(a.candidates)||a.candidates.length>50||!a.candidates.every(m=>m&&((m.x===-1&&m.y===-1)||(Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<19&&m.y>=0&&m.y<19))&&Array.isArray(m.pv)&&m.pv.length<=100&&m.pv.every(x=>typeof x==='string')))throw Error('候选着法无效');
  for(const [k,n,min,max] of [['ownership',361,-1,1],['ownershipStdev',361,0,2],['policy',362,-1,1]])if(a[k]!==null&&!numericArray(a[k],n,min,max))throw Error('分析数组无效：'+k);
  return a;
 });
 return {...o,...(initial?{initial}:{}),...(o.version===3?{actions}:{}),positions,cursor:Number.isInteger(o.cursor)?Math.max(0,Math.min(actions.length,o.cursor)):0};
}
