export const N=19, A=N*N, PASS=-1;
export const other=c=>3-c;
export const color=c=>c===1?'black':'white';
export function neighbors(i){const x=i%N,y=Math.floor(i/N),v=[];if(x)v.push(i-1);if(x<N-1)v.push(i+1);if(y)v.push(i-N);if(y<N-1)v.push(i+N);return v;}
export function group(b,i){const c=b[i], stones=[i], seen=new Set(stones), libs=new Set();for(let k=0;k<stones.length;k++)for(const j of neighbors(stones[k])){if(b[j]===0)libs.add(j);else if(b[j]===c&&!seen.has(j)){seen.add(j);stones.push(j);}}return {stones,libs};}
export const fresh=()=>({board:Array(A).fill(0),turn:1,ko:-1,passes:0,captures:[0,0,0],move:null});
// A recorded initial position is not a sequence of played moves.
export function initialPosition(initial,allowInvalid=false){
 if(initial===undefined||initial===null)return fresh();
 if(!Array.isArray(initial.board)||initial.board.length!==A||!initial.board.every(v=>v===0||v===1||v===2)||![1,2].includes(initial.turn))throw Error('初始棋盘或行棋方无效');
 const board=initial.board.slice();if(!allowInvalid&&hasNoLiberties(board))throw Error('初始棋盘存在无气棋块，请先在自由摆子中修正');
 return {...fresh(),board,turn:initial.turn,initialSetup:true};
}
export function initialOf(line){const root=line[0];return root&&(root.initialSetup||root.turn!==1||root.board.some(Boolean))?{board:root.board.slice(),turn:root.turn}:null;}
export function hasNoLiberties(board){const seen=new Set();for(let i=0;i<A;i++){if(!board[i]||seen.has(i))continue;const g=group(board,i);if(!g.libs.size)return true;g.stones.forEach(p=>seen.add(p));}return false;}
// An edit changes the diagram without consuming a turn or claiming captures.
export function normalizeEdit(action){
 if(!action||action.type!=='edit'||!Array.isArray(action.changes)||action.changes.length>A||!(action.turn===undefined||[1,2].includes(action.turn)))throw Error('无效的自由摆子记录');
 const seen=new Set(),changes=action.changes.map(pair=>{if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||pair[0]<0||pair[0]>=A||![0,1,2].includes(pair[1])||seen.has(pair[0]))throw Error('无效的自由摆子坐标');seen.add(pair[0]);return pair.slice();}).sort((a,b)=>a[0]-b[0]);
 if(!changes.length&&action.turn===undefined)throw Error('空的自由摆子记录');
 return {type:'edit',changes,...(action.turn===undefined?{}:{turn:action.turn})};
}
export function editPosition(s,action){const edit=normalizeEdit(action),board=s.board.slice();for(const [i,c] of edit.changes)board[i]=c;return {board,turn:edit.turn??s.turn,ko:-1,passes:0,captures:s.captures.slice(),move:null,edit};}
export const lineActions=line=>line.slice(1).map(h=>h.move?h.move.i:h.edit);
export const hasSetup=line=>!!initialOf(line)||line.some(h=>!!h.edit);
export function replayActions(actions,initial=null){const line=[initialPosition(initial,true)];for(const a of actions){const prev=line.at(-1),next=typeof a==='number'?play(prev,a):editPosition(prev,a);if(!next)throw Error('第 '+line.length+' 个记录中的着法不合法');line.push(next);}return line;}
export function play(s,i){if(hasNoLiberties(s.board))return null;const c=s.turn,b=s.board.slice();if(i===PASS)return {board:b,turn:other(c),ko:-1,passes:s.passes+1,captures:s.captures.slice(),move:{i,c}};if(!Number.isInteger(i)||i<0||i>=A||b[i]||i===s.ko)return null;b[i]=c;const removed=[];for(const j of neighbors(i))if(b[j]===other(c)){const g=group(b,j);if(!g.libs.size){for(const p of g.stones){b[p]=0;removed.push(p);}}}const own=group(b,i);if(!own.libs.size)return null;const caps=s.captures.slice();caps[c]+=removed.length;return {board:b,turn:other(c),ko:removed.length===1&&own.stones.length===1&&own.libs.size===1?removed[0]:-1,passes:0,captures:caps,move:{i,c}};}
export function area(board,dead=[],komi=7.5){const b=board.slice();for(const i of dead)b[i]=0;const points=[0,0,0], owners=b.slice(),seen=new Set();for(let i=0;i<A;i++){if(b[i]){points[b[i]]++;continue;}if(seen.has(i))continue;const region=[i], border=new Set();seen.add(i);for(let k=0;k<region.length;k++)for(const j of neighbors(region[k])){if(b[j])border.add(b[j]);else if(!seen.has(j)){seen.add(j);region.push(j);}}const owner=border.size===1?[...border][0]:0;points[owner]+=region.length;for(const j of region)owners[j]=owner;}return {black:points[1],white:points[2]+komi,neutral:points[0],owners,lead:points[1]-points[2]-komi};}
export const coords=i=>i===PASS?'停一手':'ABCDEFGHJKLMNOPQRST'[i%N]+(N-Math.floor(i/N));
export function toEngine(b){return Array.from({length:N},(_,y)=>b.slice(y*N,(y+1)*N).map(c=>c?color(c):null));}
export function sgf(history,result='',komi=7.5){const letter='abcdefghijklmnopqrs',initial=initialOf(history),setup=initial?'PL['+(initial.turn===1?'B':'W')+']'+[1,2].map(c=>{const pts=initial.board.flatMap((v,i)=>v===c?['['+letter[i%N]+letter[Math.floor(i/N)]+']']:[]);return pts.length?(c===1?'AB':'AW')+pts.join(''):'';}).join(''):'';return '(;GM[1]FF[4]CA[UTF-8]SZ[19]RU[Chinese]KM['+komi+']'+(result?'RE['+result+']':'')+setup+history.slice(1).map(h=>{const point=i=>'['+letter[i%N]+letter[Math.floor(i/N)]+']';if(h.move){const {i,c}=h.move;return ';'+(c===1?'B':'W')+(i===PASS?'[]':point(i));}const {changes,turn}=h.edit;return ';'+[1,2,0].map(v=>{const p=changes.filter(([i,c])=>c===v).map(([i])=>point(i));return p.length?(v===1?'AB':v===2?'AW':'AE')+p.join(''):'';}).join('')+(turn===undefined?'':'PL['+(turn===1?'B':'W')+']');}).join('')+')';}
