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
