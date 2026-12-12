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
  const nodes=tree();ws();if(i!==src.length)throw Error('仅支持单局 SGF');const root=nodes[0];if(root.GM&&root.GM[0]!=='1'||root.SZ&&root.SZ[0]!=='19')throw Error('仅支持 19 路围棋');const komi=root.KM?Number(root.KM[0]):7.5;if(!Number.isFinite(komi)||Math.abs(komi)>100)throw Error('无效贴目');const moves=[];let c=1;for(const node of nodes){if(node.AB||node.AW||node.AE||node.PL||node.HA&&Number(node.HA[0])>0)throw Error('暂不支持让子、预置棋子或指定行棋方');if(node.B&&node.W)throw Error('一个节点不能同时有黑白落子');const k=node.B?'B':node.W?'W':null;if(!k)continue;if(k!==(c===1?'B':'W')||node[k].length!==1)throw Error('棋谱未按黑白交替');const v=node[k][0];if(v===''||v==='tt')moves.push(-1);else if(/^[a-s]{2}$/.test(v))moves.push((v.charCodeAt(1)-97)*19+v.charCodeAt(0)-97);else throw Error('无效棋谱坐标：'+v);c=3-c;}return {moves,komi};
}

export function candidateIndex(m){return m.x===-1&&m.y===-1?-1:Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<19&&m.y>=0&&m.y<19?m.y*19+m.x:null;}

function numericArray(v,n,min,max){if(!v||v.length!==n)return null;const a=Array.from(v);return a.every(x=>Number.isFinite(x)&&x>=min&&x<=max)?a:null;}

export function packAnalysis(a,meta={}){
 const number=x=>Number.isFinite(x)?x:null;
 return {win:a.rootWinRate,lead:a.rootScoreLead,visits:number(a.rootVisits),best:meta.best??null,backend:meta.backend??null,model:meta.model??null,scoreStdev:number(a.rootScoreStdev),scoreSelfplay:number(a.rootScoreSelfplay),ownershipMode:a.ownershipMode??null,ownership:numericArray(a.ownership,361,-1,1),ownershipStdev:numericArray(a.ownershipStdev,361,0,2),policy:numericArray(a.policy,362,-1,1),candidates:(a.moves||[]).slice(0,50).map(m=>({x:m.x,y:m.y,order:number(m.order),winRate:number(m.winRate),scoreLead:number(m.scoreLead),scoreStdev:number(m.scoreStdev),visits:number(m.visits),prior:number(m.prior),pointsLost:number(m.pointsLost),winRateLost:number(m.winRateLost),pv:Array.isArray(m.pv)?m.pv.filter(x=>typeof x==='string').slice(0,100):[]})),warning:typeof a.engineWarning==='string'?a.engineWarning:null};
}

export function validateArchive(o){
 if(!o||o.format!=='go19-analysis'||o.version!==1||o.boardSize!==19||o.rules!=='chinese'||!Number.isFinite(o.komi)||Math.abs(o.komi)>100)throw Error('不支持的分析文件格式');
 if(!Array.isArray(o.moves)||o.moves.length>2000||!o.moves.every(i=>Number.isInteger(i)&&i>=-1&&i<361))throw Error('棋谱落点无效');
 if(![16,32,64,128].includes(o.settings?.visits)||!['webgpu','wasm','cpu'].includes(o.settings?.backend))throw Error('分析设置无效');
 if(!Array.isArray(o.positions)||o.positions.length!==o.moves.length+1)throw Error('局面数不匹配');
 const positions=o.positions.map(a=>{
  if(a===null)return null;
  if(!a||!Number.isFinite(a.win)||a.win<0||a.win>1||!Number.isFinite(a.lead)||!(a.best===null||Number.isInteger(a.best)&&a.best>=-1&&a.best<361))throw Error('局面评估无效');
  if(!Array.isArray(a.candidates)||a.candidates.length>50||!a.candidates.every(m=>m&&((m.x===-1&&m.y===-1)||(Number.isInteger(m.x)&&Number.isInteger(m.y)&&m.x>=0&&m.x<19&&m.y>=0&&m.y<19))&&Array.isArray(m.pv)&&m.pv.length<=100&&m.pv.every(x=>typeof x==='string')))throw Error('候选着法无效');
  for(const [k,n,min,max] of [['ownership',361,-1,1],['ownershipStdev',361,0,2],['policy',362,-1,1]])if(a[k]!==null&&!numericArray(a[k],n,min,max))throw Error('分析数组无效：'+k);
  return a;
 });
 return {...o,positions,cursor:Number.isInteger(o.cursor)?Math.max(0,Math.min(o.moves.length,o.cursor)):0};
}
