import {N,A,PASS,fresh,play,group,area,coords,toEngine,color,sgf} from './rules.mjs';
import {gradeMove,parseSgf,candidateIndex,packAnalysis,validateArchive} from './review.mjs';
import {performance,calibrationSample,addReference,estimate,rankLabels} from './strength.mjs';
import {pickIndices,fitHuman,profiles as humanProfiles,humanCheckpointKey,restoreHumanCheckpoint} from './human-strength.mjs';
const $=id=>document.getElementById(id), canvas=$('board'), ctx=canvas.getContext('2d');
// The setup board is independent of the alternating-move review.
const KEY='go19-v1';let history=[fresh()],human=1,dead=new Set(),result='',selected=null,worker=null,ready=false,busy=false,loading=false,seq=0,active=0,lastEval=null,message='',backendUsed='',timer=0,hint=null,searchMode='move';
const settings=()=>({visits:$('visits').value,backend:$('backend').value,doubleTap:$('doubleTap').checked,showEval:$('showEval').checked});
let importStatus='',importToken=0;let review=false, future=[], reviewKomi=7.5, gameSnapshot=null, reviewQueue=[], reviewIndex=0, reviewHint=false;
const REVIEW_KEY='go19-review-v1', reviewCache=new Map(), SETUP_KEY='go19-setup-v1';
let setup=false, setupSnapshot=null, setupState=null, setupUndo=[], setupTool=1;
try{const o=JSON.parse(localStorage.getItem(SETUP_KEY)||'null');if(o&&Array.isArray(o.board)&&o.board.length===A&&o.board.every(x=>[0,1,2].includes(x))&&[1,2].includes(o.turn)&&Number.isFinite(o.komi)&&Math.abs(o.komi)<=100)setupState={...fresh(),board:o.board,turn:o.turn,komi:o.komi};}catch{}
$('mode').insertAdjacentHTML('afterend','<button id="setupToggle" hidden>自由摆子</button><button id="oneColorToggle" type="button" aria-pressed="false">一色棋：关</button>');
const ONE_COLOR_KEY='go19-one-color-v1';
let oneColor=false;try{oneColor=localStorage.getItem(ONE_COLOR_KEY)==='1';}catch{}
function updateOneColorButton(){const b=$('oneColorToggle');b.textContent='一色棋：'+(oneColor?'开':'关');b.setAttribute('aria-pressed',String(oneColor));b.style.background=oneColor?'var(--green)':'';b.style.color=oneColor?'white':'';}
$('oneColorToggle').onclick=()=>{oneColor=!oneColor;try{localStorage.setItem(ONE_COLOR_KEY,oneColor?'1':'0');}catch{}updateOneColorButton();draw();};
updateOneColorButton();
canvas.parentElement.insertAdjacentHTML('beforebegin',`<div id="setupTools" hidden style="margin-bottom:9px"><div class="actions" role="group" aria-label="摆子工具"><button id="setupBlack" aria-pressed="true">● 黑子</button><button id="setupWhite" aria-pressed="false">○ 白子</button><button id="setupErase" aria-pressed="false">擦除</button></div><div class="actions" style="margin-top:7px;align-items:center"><label style="flex:1;font-size:13px">分析时轮到 <select id="setupTurn" style="padding:6px;border:1px solid var(--line);border-radius:6px;background:white"><option value="1">黑棋</option><option value="2">白棋</option></select></label><button id="setupKomiReset">取当前棋谱局面</button></div></div>`);
$('reviewPanel').insertAdjacentHTML('beforebegin',`<section id="setupPanel" hidden class="reviewPanel"><div class="reviewHeading"><b>自由局面分析</b><small id="setupKomi"></small></div><div class="reviewResult"><b id="setupEval">尚未分析</b><p id="setupDetail" class="note"></p></div><div class="actions"><button id="setupAnalyze" class="primary">分析当前局面</button><button id="setupStop">停止</button><button id="setupClear">清空棋盘</button></div><p class="note">点击棋盘放置所选颜色，或擦除棋子。不自动提子，不记录手顺；分析时不考虑历史劫争。自由局面与原棋谱分开保存。</p></section>`);
function rememberSetup(){setupUndo.push({state:s(),komi:reviewKomi});if(setupUndo.length>200)setupUndo.shift();}
function setSetupBoard(state,komi=reviewKomi){history=[{...fresh(),board:state.board.slice(),turn:state.turn}];future=[];reviewKomi=komi;selected=null;hint=null;reviewHint=false;message='';save();render();}
function enterSetup(){if(!review||setup)return;if(busy||loading)stop();save();importToken++;setupSnapshot={history,future,reviewKomi};setup=true;setupUndo=[];const state=setupState||{...s(),komi:reviewKomi};setSetupBoard(state,state.komi);try{sessionStorage.setItem('go19-setup-active','1');}catch{}}
function exitSetup(){if(!setup)return;if(busy||loading)stop();save();setup=false;({history,future,reviewKomi}=setupSnapshot);setupSnapshot=null;setupUndo=[];selected=null;hint=null;reviewHint=false;message='';try{sessionStorage.setItem('go19-setup-active','0');}catch{}render();}
function setupHasNoLiberties(){const b=s().board,seen=new Set();for(let i=0;i<A;i++){if(!b[i]||seen.has(i))continue;const g=group(b,i);if(!g.libs.size)return true;g.stones.forEach(p=>seen.add(p));}return false;}
function editSetup(i){if(!setup||busy||loading||s().board[i]===setupTool)return;rememberSetup();const board=s().board.slice();board[i]=setupTool;setSetupBoard({...s(),board});}
function setupSgf(){const letter='abcdefghijklmnopqrs',point=i=>'['+letter[i%N]+letter[Math.floor(i/N)]+']';const b=s().board;return '(;GM[1]FF[4]CA[UTF-8]SZ[19]RU[Chinese]KM['+reviewKomi+']PL['+(s().turn===1?'B':'W')+']'+[1,2].map(c=>{const pts=b.flatMap((v,i)=>v===c?[point(i)]:[]);return pts.length?(c===1?'AB':'AW')+pts.join(''):'';}).join('')+')';}
$('setupToggle').onclick=()=>setup?exitSetup():enterSetup();
for(const [id,c] of [['setupBlack',1],['setupWhite',2],['setupErase',0]])$(id).onclick=()=>{if(!setup||busy||loading)return;setupTool=c;render();};
$('setupTurn').onchange=()=>{if(!setup||busy||loading)return;rememberSetup();setSetupBoard({...s(),turn:Number($('setupTurn').value)});};
$('setupKomiReset').onclick=()=>{if(!setup||busy||loading)return;rememberSetup();setSetupBoard(setupSnapshot.history.at(-1),setupSnapshot.reviewKomi);};
$('setupClear').onclick=()=>{if(!setup||busy||loading)return;rememberSetup();setSetupBoard({...fresh(),turn:s().turn});};
$('setupAnalyze').onclick=()=>{if(setup&&!busy&&!loading)requestReview([0]);};
$('setupStop').onclick=()=>{stop();message='已停止分析。';render();};
function renderSetup(){
 const a=cached(history,0),invalid=setupHasNoLiberties(),locked=busy||loading;
 $('blackName').textContent='黑棋';$('whiteName').textContent='白棋';$('blackCaps').textContent=s().board.filter(c=>c===1).length+' 子';$('whiteCaps').textContent=s().board.filter(c=>c===2).length+' 子';$('turn').textContent='自由摆子';
 $('status').textContent=message||(busy?'正在分析自由局面…':loading?'正在加载 AI…':invalid?'存在无气棋块，可继续摆子；分析前请修正。':'点击棋盘：'+(setupTool===1?'放黑子':setupTool===2?'放白子':'擦除棋子'));
 for(const [id,c] of [['setupBlack',1],['setupWhite',2],['setupErase',0]]){const b=$(id);b.classList.toggle('primary',setupTool===c);b.setAttribute('aria-pressed',String(setupTool===c));b.disabled=locked;}
 $('setupTurn').value=String(s().turn);$('setupTurn').disabled=locked;$('setupKomiReset').disabled=locked;
 $('undo').textContent='撤销摆子';$('undo').disabled=locked||!setupUndo.length;$('hint').disabled=locked||invalid;$('hint').textContent=reviewHint?'隐藏一选':'AI 一选';hint=reviewHint&&a?a.best:null;
 $('hintText').textContent=a?(a.best===null?'无推荐落点':'当前一选：'+coords(a.best)):'分析后显示推荐落点';
 $('setupAnalyze').disabled=locked||invalid;$('setupStop').disabled=!locked;$('setupClear').disabled=locked;
 $('setupKomi').textContent='白贴 '+reviewKomi+' 目';$('setupEval').textContent=a?'黑胜率 '+(a.win*100).toFixed(1)+'% · '+(a.lead>=0?'黑':'白')+'领先 '+Math.abs(a.lead).toFixed(1)+' 目':'尚未分析';
 $('setupDetail').textContent=invalid?'请擦除无气棋块后再分析。':a?'搜索 '+a.visits+' 次 · '+(s().turn===1?'黑':'白')+'先':'选择行棋方，再点击分析。';
 $('eval').hidden=true;draw();
}
const s=()=>history.at(-1), scoring=()=>!review&&s().passes>=2&&!result;
const fullLine=()=>history.concat(future);
const reviewKey=(line,n)=>setup?['setup',$('visits').value,$('backend').value,reviewKomi,line[0].turn,line[0].board.join('')].join('|'):[$('visits').value,$('backend').value,reviewKomi,line.slice(1,n+1).map(h=>h.move.i).join(',')].join('|');
const cached=(line,n)=>reviewCache.get(reviewKey(line,n));
const complete=(line,n)=>{const a=cached(line,n);return !!a&&Array.isArray(a.candidates)&&Array.isArray(a.ownership);};
const moveGrade=(line,n)=>n>0?gradeMove(cached(line,n-1),cached(line,n),line[n].move.c):null;
function replay(moves){const line=[fresh()];for(const i of moves){const next=play(line.at(-1),i);if(!next)throw Error('第 '+line.length+' 手不合法');line.push(next);}return line;}
function setReviewLine(line,cursor=line.length-1,komi=7.5){history=line.slice(0,cursor+1);future=line.slice(cursor+1);reviewKomi=komi;selected=null;hint=null;reviewHint=false;lastEval=null;message='';}
function switchReview(resume=false){
  importToken++;importStatus='';
  if(setup)exitSetup();
  if(busy||loading)stop();
  if(!review){
    gameSnapshot={history,human,dead,result,lastEval};
    review=true;let line=history.slice(),cursor=line.length-1,komi=7.5;
    try{const o=JSON.parse(localStorage.getItem(REVIEW_KEY));if(o&&Array.isArray(o.moves)&&Number.isFinite(o.komi)){line=replay(o.moves);cursor=Math.max(0,Math.min(line.length-1,Number.isInteger(o.cursor)?o.cursor:line.length-1));komi=o.komi;}}catch{}
    dead=new Set();result='';setReviewLine(line,cursor,komi);
  }else{
    save();review=false;({history,human,dead,result,lastEval}=gameSnapshot);gameSnapshot=null;future=[];reviewHint=false;selected=null;hint=null;message='';
  }
  try{sessionStorage.setItem('go19-review-active',review?'1':'0');}catch{}
  render();if(review){if(!resume&&$('autoReview').checked)analyzeSelection();}else if(!ready)init();else maybeAI();
}
function goReview(n){
  if(!review||busy)return;
  const line=fullLine();n=Math.max(0,Math.min(line.length-1,n));
  setReviewLine(line,n,reviewKomi);save();render();if($('autoReview').checked)analyzeSelection();
}
function requestReview(indices){
  if(!review||busy)return;
  if(setup&&setupHasNoLiberties()){message='请先修正无气棋块。';render();return;}
  const line=fullLine();reviewQueue=[...new Set(indices)].filter(n=>n>=0&&n<line.length&&!complete(line,n));
  if(!reviewQueue.length){render();return;}if(!ready){init();return;}runReviewQueue();
}
function analyzeSelection(){if(setup){requestReview([0]);return;}const n=history.length-1;requestReview(n?[n-1,n]:[0]);}
function runReviewQueue(){
  if(!review||busy||loading||!ready)return;
  const line=fullLine();while(reviewQueue.length&&complete(line,reviewQueue[0]))reviewQueue.shift();
  if(reviewQueue.length){reviewIndex=reviewQueue.shift();startSearch('review');}else render();
}

const STRENGTH_KEY='go19-strength-reference-v1';
let strengthRefs=[];try{const o=JSON.parse(localStorage.getItem(STRENGTH_KEY)||'[]');if(Array.isArray(o))strengthRefs=o.filter(r=>r&&typeof r.game==='string'&&typeof r.key==='string'&&typeof r.system==='string'&&rankLabels.includes(r.rank)&&Number.isFinite(r.meanLoss));}catch{}
const strengthSettings=()=>({visits:Number($('visits').value),backend:$('backend').value});
function strengthData(){const line=fullLine();return {moves:line.slice(1).map(h=>h.move.i),positions:line.map((_,n)=>cached(line,n))};}


const HUMAN_SAVE='go19-human-checkpoint-v2',HUMAN_RESULT='go19-human-result-v2';
let humanUrl=null,humanResults=null,humanStatus='',humanJob=null;
const mobileHuman=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
$('humanLowMemory').checked=mobileHuman;
function readHuman(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}}
function storeHuman(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}}
humanResults=readHuman(HUMAN_RESULT);
function cancelHuman(){
 if(humanUrl){URL.revokeObjectURL(humanUrl);humanUrl=null;}
 if(humanJob){humanJob=null;humanStatus='HumanSL 已停止。已保存的进度可继续。';}
}
function humanGameKey(){return JSON.stringify([reviewKomi,fullLine().slice(1).map(h=>h.move.i)]);}
function humanItems(moves){return [...pickIndices(moves,1).map(n=>({side:1,n})),...pickIndices(moves,2).map(n=>({side:2,n}))].sort((a,b)=>a.n-b.n);}
function renderHuman(){
 const era=$('humanEra').value,key=humanGameKey(),saved=readHuman(HUMAN_SAVE);
 $('humanRun').disabled=busy||loading||!$('humanFile').files?.length||fullLine().length<2;
 for(const id of ['humanEra','humanFile','humanLowMemory','humanReset'])$(id).disabled=busy;
 const resume=saved?.game===key&&saved.era===era&&Number.isInteger(saved.at)&&saved.at>0&&saved.at<saved.total;
 $('humanStatus').textContent=humanStatus||(resume?'已保存 '+saved.at+' / '+saved.total+' 手。重新选择原模型后点击开始，即可续算。':'');
 const r=humanResults?.key===key&&humanResults.era===era?humanResults:null;
 for(const side of [1,2]){
  const f=r?.fits?.[side],el=$('humanFit'+side);
  if(!f){el.textContent=(side===1?'黑棋':'白棋')+'：'+(r?'样本不足（至少20个非停着）':'尚未分析');continue;}
  const label=f.rank+(f.edge==='strong'?' 或更强（达到模型上界）':f.edge==='weak'?' 或更弱（达到模型下界）':'');
  el.textContent=(side===1?'黑棋':'白棋')+' · 最吻合 '+label+' · '+f.moves+' 手\n接近峰值的已测档位（Δ log L ≤ 2）：'+f.near.join(' / ')+'\n各档相对 log L：'+f.curve.map(x=>x.rank+' '+x.relative.toFixed(1)).join('；');
 }
}
function runHuman(){
 if(!review||setup||busy||loading)return;
 const file=$('humanFile').files?.[0];if(!file)return;
 const line=fullLine(),moves=line.slice(1).map(h=>h.move.i),era=$('humanEra').value;
 const items=humanItems(moves),low=$('humanLowMemory').checked,allProfiles=humanProfiles(era),game=humanGameKey();
 if(items.filter(x=>x.side===1).length<20&&items.filter(x=>x.side===2).length<20){humanStatus='每方至少需要20个非停着。';renderHuman();return;}
 if(file.size>160*1024*1024){humanStatus='模型文件超过160 MB，请选官方 HumanSL 权重。';renderHuman();return;}
 const checkpointKey=humanCheckpointKey(game,era,file,items),saved=readHuman(HUMAN_SAVE),resume=restoreHumanCheckpoint(saved,checkpointKey,items);
 if(saved?.at>0&&saved.at<saved.total&&!resume&&!confirm('新分析与已保存进度不匹配，将覆盖上一份未完成的 HumanSL 进度。继续？'))return;
 stop();save();humanResults=null;searchMode='human';busy=true;humanUrl=URL.createObjectURL(file);
 const job={key:game,era,items,at:resume?.at||0,rows:resume?.rows||{1:[],2:[]},offset:0,partial:[]};humanJob=job;
 const persist=()=>storeHuman(HUMAN_SAVE,{key:checkpointKey,game,era,at:job.at,total:items.length,rows:job.rows});
 persist();
 humanStatus=(job.at?'从第 '+job.at+' 手续算；':'')+'正在加载 HumanSL 模型…'+(low?' 低内存模式':'');render();
 try{
  const w=new Worker(new URL('../src/engine/katago/worker.ts',import.meta.url),{type:'module'});worker=w;
  function fail(e){if(worker!==w||humanJob!==job)return;stop();humanStatus='HumanSL 未完成：'+String(e).slice(0,180)+'。已保存进度可续算；若加载模型即刷新，请用电脑。';render();}
  function next(){
   if(worker!==w||humanJob!==job)return;
   if(job.at===items.length){
    try{const fits={1:fitHuman(job.rows[1]),2:fitHuman(job.rows[2])};humanResults={version:1,key:job.key,era,fits};const stored=storeHuman(HUMAN_RESULT,humanResults);stop();humanStatus='HumanSL 分析完成。'+(stored?'结果已保存。':'浏览器未能保存结果，请导出 JSON。');render();}catch(e){fail(e.message);}return;
   }
   const chunk=items.slice(job.at,job.at+(low?1:4)),id=++seq;active=id;
   const profileBatch=allProfiles.slice(job.offset,job.offset+(low?2:allProfiles.length));
   const positions=chunk.map(({n})=>{const h=line[n-1],i=moves[n-1];return {board:toEngine(h.board),previousBoard:n>=2?toEngine(line[n-2].board):undefined,previousPreviousBoard:n>=3?toEngine(line[n-3].board):undefined,currentPlayer:color(h.turn),moveHistory:line.slice(1,n).map(({move:{i,c}})=>({x:i===PASS?-1:i%N,y:i===PASS?-1:Math.floor(i/N),player:color(c)})),komi:reviewKomi,move:{x:i%N,y:Math.floor(i/N)}};});
   clearTimeout(timer);timer=setTimeout(()=>fail('推理超时'),job.at||job.offset?180000:300000);
   w.onmessage=e=>{if(worker!==w||humanJob!==job)return;const m=e.data;if(m.type!=='katago:human_likelihood_result'||m.id!==id)return;clearTimeout(timer);
    if(!m.ok||!Array.isArray(m.logLikelihoods)||m.logLikelihoods.length!==chunk.length||m.logLikelihoods.some(r=>!Array.isArray(r)||r.length!==profileBatch.length||r.some(v=>!Number.isFinite(v)||v>1e-6))){fail(m.error||'模型返回无效概率');return;}
    chunk.forEach((x,i)=>{job.partial[i]??=[];job.partial[i].push(...m.logLikelihoods[i]);});job.offset+=profileBatch.length;
    if(job.offset===allProfiles.length){chunk.forEach((x,i)=>job.rows[x.side].push(job.partial[i]));job.at+=chunk.length;job.offset=0;job.partial=[];const ok=persist();humanStatus='已计算 '+job.at+' / '+items.length+' 手'+(ok?' · 已保存':' · 保存失败');}
    else humanStatus='已完成 '+job.at+' / '+items.length+' 手 · 当前手 '+job.offset+'/'+allProfiles.length+' 档';
    $('humanStatus').textContent=humanStatus;$('status').textContent=humanStatus;setTimeout(next,0);
   };
   w.postMessage({type:'katago:human_likelihood',id,modelUrl,backend:low?'wasm':$('backend').value,humanModelUrl:humanUrl,profiles:profileBatch,positions,rules:'chinese',conservativePass:false});
  }
  w.onerror=e=>fail(e.message||'Worker 失败');w.onmessageerror=()=>fail('Worker 消息失败');next();
 }catch(e){stop();humanStatus='HumanSL 未完成：'+e.message;render();}
}
$('humanRun').onclick=runHuman;
$('humanEra').onchange=()=>{if(review){humanStatus='';renderHuman();}};
$('humanFile').onchange=()=>{if(review){humanStatus='';renderHuman();}};
$('humanLowMemory').onchange=()=>{if(review){humanStatus='';renderHuman();}};
$('humanReset').onclick=()=>{if(busy||!confirm('删除已保存的 HumanSL 分析进度与结果？'))return;try{localStorage.removeItem(HUMAN_SAVE);localStorage.removeItem(HUMAN_RESULT);}catch{}humanResults=null;humanStatus='已清除保存的进度。';renderHuman();};

function renderStrength(){
 const {moves,positions}=strengthData(),system=$('strengthSystem').value.trim(),settings=strengthSettings();
 const fmt=x=>x===null?'—':x.toFixed(2),pct=x=>x===null?'—':(x*100).toFixed(1)+'%';
 for(const side of [1,2]){
  const p=performance(moves,positions,side),s=calibrationSample(moves,positions,settings,reviewKomi,side),e=estimate(s,strengthRefs,system);
  $('strength'+side).textContent=(side===1?'黑棋':'白棋')+' · '+p.count+'/'+p.total+' 手已评分\n平均掉目 '+fmt(p.meanLoss)+' · 中位 '+fmt(p.medianLoss)+' · 90%分位 '+fmt(p.p90)+'\n综合评分 '+fmt(p.score)+' / 100 · AI一选吻合 '+pct(p.top1)+'（'+p.top1Count+'手）\n≥2目 '+p.bad2+' 手 · ≥3目 '+p.bad3+' 手 · ≥5目 '+p.bad5+' 手\n'+p.phases.filter(x=>x.count).map(x=>x.from+'–'+x.to+'手: '+fmt(x.meanLoss)+'目').join(' / ')+'\n'+(e.matches?.length?'参考段位：'+e.matches.join(' / ')+'；最近中位数 '+e.closest+'。':'段位：暂不确定。'+(e.closest?' 最近中位数 '+e.closest+'。':''))+'\n'+e.reason+(e.groups?.length?'\n参考组：'+e.groups.map(g=>g.rank+' ('+g.n+'盘，中位 '+fmt(g.median)+'目，10–90% '+fmt(g.lo)+'–'+fmt(g.hi)+')').join('；'):'');
 }
 $('strengthRefCount').textContent='本机参考库：'+strengthRefs.length+' 个棋手样本（所有设置）';
 $('strengthAdd').disabled=busy||!calibrationSample(moves,positions,settings,reviewKomi,Number($('strengthSide').value))||!system;
}
function saveStrengthRefs(next){localStorage.setItem(STRENGTH_KEY,JSON.stringify(next));strengthRefs=next;}
$('strengthRank').replaceChildren(...rankLabels.map(r=>{const o=document.createElement('option');o.value=r;o.textContent=r;return o;}));$('strengthRank').value='5d';
$('strengthSystem').oninput=()=>{if(review)renderStrength();};$('strengthSide').onchange=()=>{if(review)renderStrength();};
$('strengthAdd').onclick=()=>{if(!review||busy)return;try{const {moves,positions}=strengthData(),s=calibrationSample(moves,positions,strengthSettings(),reviewKomi,Number($('strengthSide').value));saveStrengthRefs(addReference(strengthRefs,s,$('strengthSystem').value,$('strengthRank').value));$('strengthStatus').textContent='参考样本已保存（同局同执子同体系更新而非重复计数）。';}catch(e){$('strengthStatus').textContent='保存失败：'+e.message;}renderStrength();};
$('strengthClear').onclick=()=>{if(!confirm('清空本机全部实力参考样本？'))return;try{saveStrengthRefs([]);$('strengthStatus').textContent='参考库已清空。';}catch(e){$('strengthStatus').textContent=e.message;}if(review)renderStrength();};

function renderReview(){
  $('mode').textContent=review?'返回 AI 对局':'摆谱 / 复盘';
  $('reviewPanel').hidden=!review||setup;$('resign').hidden=review;$('new').hidden=review;
  $('setupToggle').hidden=!review;$('setupToggle').textContent=setup?'返回顺序摆谱':'自由摆子';$('setupTools').hidden=!setup;$('setupPanel').hidden=!setup;
  $('confirm').hidden=review;$('doubleTap').disabled=review;$('pass').hidden=setup;$('undo').textContent='悔棋';
  if(setup){renderSetup();return;}
  if(!review)return;
  const line=fullLine(),n=history.length-1,a=cached(line,n),prev=n?cached(line,n-1):null,g=moveGrade(line,n);
  $('blackName').textContent='黑棋';$('whiteName').textContent='白棋';
  $('turn').textContent=n+' / '+(line.length-1)+' 手';
  $('status').textContent=message||(busy?(searchMode==='human'?humanStatus:'正在分析第 '+reviewIndex+' 手后局面…'):loading?'AI 正在加载，可稍后分析。':(s().turn===1?'黑':'白')+'棋落子 · '+(selected!==null?'已选 '+coords(selected):'顺序摆谱'));
  $('confirm').disabled=busy||selected===null;$('pass').disabled=busy;$('undo').disabled=busy||n===0;
  $('hint').disabled=busy;$('hint').textContent=reviewHint?'隐藏一选':'AI 一选';
  hint=reviewHint&&a?a.best:null;
  $('hintText').textContent=a?(a.best===null?'无推荐落点':'当前一选：'+coords(a.best)):'分析后显示推荐落点';
  $('reviewKomi').textContent='中国规则 · 白贴 '+reviewKomi+' 目';
  $('reviewPrev').disabled=busy||n===0;$('reviewFirst').disabled=busy||n===0;
  $('reviewNext').disabled=busy||n===line.length-1;$('reviewLast').disabled=busy||n===line.length-1;
  $('reviewSlider').max=line.length-1;$('reviewSlider').value=n;$('reviewSlider').disabled=busy||line.length===1;
  for(const id of ['reviewAnalyze','reviewAll','reviewClear','reviewCopy','analysisExport'])$(id).disabled=busy;
  $('reviewStop').disabled=!(busy||loading);$('importStatus').textContent=importStatus;
  $('reviewProgress').textContent='已分析 '+line.filter((_,i)=>complete(line,i)).length+' / '+line.length+' 个局面';
  $('reviewPosition').textContent=a?'黑胜率 '+(a.win*100).toFixed(1)+'% · '+(a.lead>=0?'黑':'白')+'领先 '+Math.abs(a.lead).toFixed(1)+' 目 · '+a.visits+' visits':'当前局面尚未分析';
  $('reviewGrade').textContent=g?'第 '+n+' 手 '+coords(s().move.i)+' · '+g.score+' / 100 · '+g.label:'第 '+n+' 手'+(n?' · 尚未评分':' · 初始局面');
  $('reviewDetail').textContent=g?'行棋方目差变化 '+(g.delta>=0?'+':'')+g.delta.toFixed(1)+' 目 · 胜率变化 '+(g.winDelta>=0?'+':'')+g.winDelta.toFixed(1)+' 个百分点'+(prev&&prev.best!==null?' · 原局面一选 '+coords(prev.best):''):'需要分析落子前后两个局面。';
  $('eval').hidden=true;
  const list=$('reviewMoves'),frag=document.createDocumentFragment();
  for(let i=1;i<line.length;i++){const b=document.createElement('button'),m=line[i].move,gr=moveGrade(line,i);b.type='button';b.className=i===n?'current':'';b.disabled=busy;b.textContent=i+' '+(m.c===1?'黑':'白')+' '+coords(m.i)+' · '+(gr?gr.score+'分 / '+gr.label:'—');b.onclick=()=>goReview(i);frag.append(b);}
  list.replaceChildren(frag);renderStrength();renderHuman();draw();
}

function save(){try{if(setup){setupState={...s(),komi:reviewKomi};localStorage.setItem(SETUP_KEY,JSON.stringify({board:s().board,turn:s().turn,komi:reviewKomi}));return;}if(review){localStorage.setItem(REVIEW_KEY,JSON.stringify({moves:fullLine().slice(1).map(h=>h.move.i),cursor:history.length-1,komi:reviewKomi}));return;}localStorage.setItem(KEY,JSON.stringify({moves:history.slice(1).map(h=>h.move.i),human,result,dead:[...dead],settings:settings()}));}catch{}}
function restore(){try{const o=JSON.parse(localStorage.getItem(KEY));if(!o)return;let h=[fresh()];for(const i of o.moves||[]){if(h.at(-1).passes>=2)break;const n=play(h.at(-1),i);if(!n)break;h.push(n);}history=h;human=o.human===2?2:1;$('human').value=human;result=typeof o.result==='string'?o.result:'';dead=new Set((o.dead||[]).filter(i=>Number.isInteger(i)&&i>=0&&i<A&&s().board[i]));for(const k of ['visits','backend'])if(o.settings?.[k]&&[...$(k).options].some(x=>x.value===o.settings[k]))$(k).value=o.settings[k];for(const k of ['doubleTap','showEval'])if(typeof o.settings?.[k]==='boolean')$(k).checked=o.settings[k];}catch{}}
let geom={pad:0,step:0,w:0};function draw(){const w=canvas.getBoundingClientRect().width;if(!w)return;const d=Math.min(3,window.devicePixelRatio||1);canvas.width=Math.round(w*d);canvas.height=Math.round(w*d);ctx.setTransform(d,0,0,d,0,0);const pad=w*.061,step=(w-2*pad)/18;geom={pad,step,w};const p=i=>pad+i*step;const bg=ctx.createLinearGradient(0,0,w,w);bg.addColorStop(0,'#edc98a');bg.addColorStop(1,'#d9a963');ctx.fillStyle=bg;ctx.fillRect(0,0,w,w);ctx.strokeStyle='#69512c';ctx.lineWidth=.75;ctx.beginPath();for(let i=0;i<N;i++){ctx.moveTo(p(i),p(0));ctx.lineTo(p(i),p(18));ctx.moveTo(p(0),p(i));ctx.lineTo(p(18),p(i));}ctx.stroke();ctx.fillStyle='#514125';for(const x of [3,9,15])for(const y of [3,9,15]){ctx.beginPath();ctx.arc(p(x),p(y),Math.max(1.6,step*.11),0,2*Math.PI);ctx.fill();}ctx.font=Math.max(8,w*.023)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';for(let i=0;i<N;i++){ctx.fillText('ABCDEFGHJKLMNOPQRST'[i],p(i),pad*.39);ctx.fillText('ABCDEFGHJKLMNOPQRST'[i],p(i),w-pad*.39);ctx.fillText(String(19-i),pad*.39,p(i));ctx.fillText(String(19-i),w-pad*.39,p(i));}
const b=s().board,last=s().move?.i,score=(scoring()||result&&!result.endsWith('+R')&&s().passes>=2)?area(b,dead):null;for(let i=0;i<A;i++){const x=p(i%N),y=p(Math.floor(i/N));if(!b[i]){if(score?.owners[i]){ctx.fillStyle=score.owners[i]===1?'#2229':'#fff9';ctx.fillRect(x-step*.13,y-step*.13,step*.26,step*.26);}continue;}const r=step*.46;ctx.globalAlpha=dead.has(i)?.35:1;const g=ctx.createRadialGradient(x-r*.32,y-r*.38,r*.06,x,y,r);const displayColor=oneColor?2:b[i];if(displayColor===1){g.addColorStop(0,'#585b56');g.addColorStop(.7,'#20221f');g.addColorStop(1,'#080a09');}else{g.addColorStop(0,'#fff');g.addColorStop(.7,'#f2f1e9');g.addColorStop(1,'#c3c0b4');}ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=displayColor===1?'#121510':'#aaa79b';ctx.lineWidth=.5;ctx.stroke();ctx.globalAlpha=1;if(i===last){ctx.strokeStyle=displayColor===1?'#fff':'#353b32';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(x,y,step*.14,0,2*Math.PI);ctx.stroke();}if(dead.has(i)){ctx.strokeStyle='#a63d35';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x-r*.6,y-r*.6);ctx.lineTo(x+r*.6,y+r*.6);ctx.moveTo(x+r*.6,y-r*.6);ctx.lineTo(x-r*.6,y+r*.6);ctx.stroke();}}if(selected!==null&&!b[selected]){const x=p(selected%N),y=p(Math.floor(selected/N));ctx.fillStyle=!oneColor&&(review?s().turn:human)===1?'#1118':'#fffc';ctx.strokeStyle='#3e6650';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,step*.44,0,Math.PI*2);ctx.fill();ctx.stroke();}if(hint!==null&&hint!==PASS&&!b[hint]&&!result&&!scoring()&&(review||s().turn===human)){const x=p(hint%N),y=p(Math.floor(hint/N));ctx.fillStyle='#277b47';ctx.strokeStyle='#fff8e7';ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(x,y,step*.37,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.font='bold '+Math.max(9,step*.48)+'px system-ui';ctx.fillStyle='#fff';ctx.fillText('1',x,y);}}
function render(){renderGame();renderReview();}
function renderGame(){const h=s(),isHuman=h.turn===human,can=ready&&!busy&&!loading&&!result&&!scoring()&&isHuman;$('blackName').textContent=human===1?'你':'KataGo';$('whiteName').textContent=human===2?'你':'KataGo';$('blackCaps').textContent='提子 '+h.captures[1];$('whiteCaps').textContent='提子 '+h.captures[2];$('turn').textContent='第 '+history.length+' 手';$('engine').textContent=loading?'模型加载中':ready?'本地 AI · '+backendUsed:'AI 未就绪';$('status').textContent=message||(result?'对局结束 · '+result:scoring()?'双方停一手。点击死棋棋块，确认数子。':loading?'正在加载及预热 KataGo 模型…':busy?(searchMode==='hint'?'正在计算 AI 一选…':'KataGo 正在思考…'):!ready?'请启动 AI。':isHuman?(selected!==null?'已选 '+coords(selected)+'，再次点击或确认落子。':'轮到你落子。'):'轮到 KataGo。');$('hint').disabled=!can;$('hint').textContent=hint!==null?'隐藏一选':'AI 一选';$('hintText').textContent=busy&&searchMode==='hint'?'正在分析…':hint!==null?'推荐：'+coords(hint):'查看当前局面的推荐落点';$('confirm').disabled=!can||selected===null;$('pass').disabled=!can;$('resign').disabled=!!result||scoring();$('undo').disabled=history.length===1&&!result;$('retry').disabled=loading||busy;$('scorePanel').hidden=!scoring();if(scoring()){const q=area(h.board,dead);$('scoreText').textContent='黑 '+q.black+' · 白 '+q.white+'（含贴目） · '+(q.lead>0?'黑领先':'白领先')+' '+Math.abs(q.lead)+' 目。请手动标记死棋，未确认前不作为最终结果。';}$('eval').hidden=!$('showEval').checked||!lastEval;if(lastEval)$('eval').textContent='上次 AI 搜索估计：黑方胜率 '+(lastEval.rootWinRate*100).toFixed(1)+'% · 黑方目差 '+Number(lastEval.rootScoreLead).toFixed(1)+' · '+(lastEval.rootVisits??'?')+' 次搜索';draw();}
function stop(){cancelHuman();reviewQueue=[];hint=null;searchMode='move';clearTimeout(timer);active=++seq;if(worker)worker.terminate();worker=null;busy=false;loading=false;ready=false;backendUsed='';}
function error(e){stop();message='AI 未完成：'+String(e).slice(0,190)+'。可重试或切换 WASM。';render();}
const modelUrl=new URL('models/katago-small.bin.gz',new URL(import.meta.env.BASE_URL,location.href)).href;
function init(){if(loading||ready)return;message='';loading=true;render();try{const w=new Worker(new URL('../src/engine/katago/worker.ts',import.meta.url),{type:'module'});worker=w;w.onmessage=e=>{if(worker!==w)return;const m=e.data;if(m.type==='katago:init_result'){clearTimeout(timer);if(!m.ok){error(m.error||'加载失败');return;}ready=true;loading=false;backendUsed=m.backend||'local';message='';render();maybeAI();}else if(m.type==='katago:analyze_result'&&m.id===active&&busy){clearTimeout(timer);busy=false;if(!m.ok||!m.analysis){error(m.error||'搜索失败');return;}backendUsed=m.backend||backendUsed;if(searchMode==='review'){const line=fullLine(),h=line[reviewIndex],a=m.analysis;if(!h||!Number.isFinite(a.rootWinRate)||!Number.isFinite(a.rootScoreLead)){error('无有效局面评估');return;}let best=null;for(const v of [...(a.moves||[])].sort((x,y)=>x.order-y.order)){const i=candidateIndex(v);if(i!==null&&play(h,i)){best=i;break;}}reviewCache.set(reviewKey(line,reviewIndex),packAnalysis(a,{best,backend:backendUsed,model:m.modelName}));message='';render();runReviewQueue();return;}lastEval=m.analysis;const moves=[...m.analysis.moves].sort((a,b)=>a.order-b.order);let chosen=null;for(const v of moves){const i=v.x<0&&v.y<0?PASS:v.x>=0&&v.x<N&&v.y>=0&&v.y<N&&Number.isInteger(v.x)&&Number.isInteger(v.y)?v.y*N+v.x:null;if(i!==null&&play(s(),i)){chosen=i;break;}}if(chosen===null){error('引擎未返回合法候选');return;}if(searchMode==='hint'){if(s().turn===human&&!result&&!scoring())hint=chosen;message='';render();return;}commit(chosen);}};w.onerror=e=>{if(worker===w)error(e.message||'Worker 加载失败');};w.onmessageerror=()=>{if(worker===w)error('Worker 消息无法读取');};timer=setTimeout(()=>error('模型加载超时'),180000);w.postMessage({type:'katago:init',modelUrl,backend:$('backend').value});}catch(e){error(e);}}
function maybeAI(){if(review){runReviewQueue();return;}if(s().turn!==human)startSearch('move');}
function startSearch(mode){if(busy||loading||!ready)return;if(mode==='review'?!review:review||result||scoring()||(mode==='hint')!==(s().turn===human))return;searchMode=mode;busy=true;active=++seq;message='';render();const line=mode==='review'?fullLine().slice(0,reviewIndex+1):history,h=line.at(-1),visits=Number($('visits').value);try{timer=setTimeout(()=>error('本次搜索超时'),120000);worker.postMessage({type:'katago:analyze',id:active,modelUrl,backend:$('backend').value,board:toEngine(h.board),previousBoard:line.length>1?toEngine(line.at(-2).board):undefined,previousPreviousBoard:line.length>2?toEngine(line.at(-3).board):undefined,currentPlayer:color(h.turn),moveHistory:line.slice(1).map(({move:{i,c}})=>({x:i===PASS?-1:i%N,y:i===PASS?-1:Math.floor(i/N),player:color(c)})),komi:mode==='review'?reviewKomi:7.5,rules:'chinese',visits,maxTimeMs:visits<=32?3000:visits===64?6000:10000,topK:mode==='review'?12:8,analysisPvLen:mode==='review'?20:undefined,batchSize:2,ownershipMode:mode==='review'?'tree':'none',conservativePass:false,nnRandomize:mode!=='review',reuseTree:mode!=='review'});}catch(e){error(e);}}
function commit(i){if(review&&busy)return;const next=play(s(),i);if(!next){message='不能落在 '+coords(i)+'：可能是禁入点、打劫或已有棋子。';render();return;}if(review&&future.length){if(future[0].move.i===i){goReview(history.length);return;}future=[];}history.push(next);hint=null;reviewHint=false;selected=null;dead.clear();message='';save();render();if(review){if($('autoReview').checked)analyzeSelection();}else maybeAI();}
canvas.addEventListener('click',e=>{const r=canvas.getBoundingClientRect(),x=Math.round((e.clientX-r.left-geom.pad)/geom.step),y=Math.round((e.clientY-r.top-geom.pad)/geom.step);if(x<0||x>=N||y<0||y>=N)return;const i=y*N+x;if(setup){editSetup(i);return;}if(scoring()){if(s().board[i]){const g=group(s().board,i).stones,remove=dead.has(i);g.forEach(p=>remove?dead.delete(p):dead.add(p));save();render();}return;}if(busy||(!review&&(!ready||loading||result||s().turn!==human)))return;if(!play(s(),i)){selected=null;message='这里不能落子。';render();return;}message='';if(review||!$('doubleTap').checked||selected===i)commit(i);else{selected=i;render();}});
$('hint').onclick=()=>{if(review){reviewHint=!reviewHint;render();if(reviewHint)requestReview([history.length-1]);return;}if(hint!==null){hint=null;render();return;}startSearch('hint');};
$('confirm').onclick=()=>{if(selected!==null&&!busy&&(review||ready&&s().turn===human&&!result&&!scoring()))commit(selected);};$('pass').onclick=()=>{if(!busy&&(review||ready&&s().turn===human&&!result&&!scoring())&&(review||confirm('确定停一手？')))commit(PASS);};
$('undo').onclick=()=>{if(setup){if(!busy&&!loading&&setupUndo.length){const {state,komi}=setupUndo.pop();setSetupBoard(state,komi);}return;}if(review){goReview(history.length-2);return;}if(history.length===1&&!result)return;hint=null;const wasBusy=busy||loading;if(wasBusy)stop();result='';dead.clear();selected=null;lastEval=null;message='';if(history.length>1){history.pop();while(history.length>1&&s().turn!==human)history.pop();}save();render();if(!ready)init();else maybeAI();};
$('resign').onclick=()=>{if(result||scoring()||!confirm('确定认输？'))return;if(busy||loading)stop();result=human===1?'W+R':'B+R';hint=null;selected=null;message='';save();render();};
$('finish').onclick=()=>{if(!scoring())return;const v=area(s().board,dead).lead;result=(v>0?'B+':'W+')+Math.abs(v);message='';save();render();};
$('resume').onclick=()=>{if(!scoring())return;hint=null;while(history.length>1&&s().move?.i===PASS)history.pop();dead.clear();selected=null;message='';save();render();if(!ready)init();else maybeAI();};
$('new').onclick=()=>{if(history.length>1&&!confirm('开始新对局？当前棋谱将被替换。'))return;if(busy||loading)stop();history=[fresh()];hint=null;human=Number($('human').value);result='';dead.clear();selected=null;lastEval=null;message='';save();render();if(!ready)init();else maybeAI();};
$('retry').onclick=()=>{stop();init();};$('backend').onchange=()=>{save();stop();init();};for(const k of ['visits','doubleTap','showEval'])$(k).onchange=()=>{if(review&&k==='visits'&&(busy||loading))stop();save();render();if(review&&!setup&&k==='visits'&&$('autoReview').checked)analyzeSelection();};$('export').onclick=()=>{const b=new Blob([setup?setupSgf():sgf(review?fullLine():history,result,review?reviewKomi:7.5)],{type:'application/x-go-sgf;charset=utf-8'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='go19-'+new Date().toISOString().slice(0,10)+'.sgf';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);};
$('mode').onclick=()=>switchReview();
$('reviewFirst').onclick=()=>goReview(0);$('reviewPrev').onclick=()=>goReview(history.length-2);$('reviewNext').onclick=()=>goReview(history.length);$('reviewLast').onclick=()=>goReview(fullLine().length-1);
$('reviewSlider').onchange=e=>goReview(Number(e.target.value));
$('reviewAnalyze').onclick=analyzeSelection;
$('reviewAll').onclick=()=>requestReview(fullLine().map((_,i)=>i));
$('reviewStop').onclick=()=>{stop();message='已停止；已完成的评分保留。';render();};
$('autoReview').onchange=()=>{if($('autoReview').checked)analyzeSelection();};
$('reviewClear').onclick=()=>{if(review&&!setup&&!busy){reviewQueue=[];importToken++;setReviewLine([fresh()],0,7.5);save();render();}};
$('reviewCopy').onclick=()=>{if(review&&!setup&&!busy){reviewQueue=[];importToken++;const line=gameSnapshot.history.slice();setReviewLine(line,line.length-1,7.5);save();render();if($('autoReview').checked)analyzeSelection();}};
function downloadArchive(){
 const line=fullLine(),moves=line.slice(1).map(h=>h.move.i);
 const positions=line.map((_,n)=>{const a=cached(line,n);if(!a)return null;return {...a,turn:n,toPlay:color(line[n].turn),move:n?{index:line[n].move.i,coordinate:coords(line[n].move.i),color:color(line[n].move.c)}:null,grade:moveGrade(line,n)};});
 const data={format:'go19-analysis',version:1,createdAt:new Date().toISOString(),boardSize:N,rules:'chinese',komi:reviewKomi,settings:{visits:Number($('visits').value),backend:$('backend').value},perspective:{win:'black probability (0–1)',lead:'black score lead including komi',ownership:'row-major from top left, +1 black / -1 white',policy:'row-major, pass last, -1 illegal',candidateValues:'raw Web KaTrain engine values'},strength:{version:1,black:performance(moves,positions,1),white:performance(moves,positions,2),humanSL:humanResults?.key===humanGameKey()?{version:1,era:humanResults.era,fits:humanResults.fits}:null},moves,cursor:history.length-1,sgf:sgf(line,'',reviewKomi),positions};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='go19-analysis-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$('sampleGame').onclick=()=>{if(!review)return;try{const d=parseSgf("(;GM[1]FF[4]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5]PB[AlphaGo]PW[Lee Sedol]DT[2016-03-13]RE[W+R]\n;B[pd];W[dp];B[cd];W[qp];B[op];W[oq];B[nq];W[pq];B[cn];W[fq];B[mp];W[po];B[iq];W[ec];B[hd];W[cg];B[ed];W[cj];B[dc];W[bp];B[nc];W[qi];B[ep];W[eo];B[dk];W[fp];B[ck];W[dj];B[ej];W[ei];B[fi];W[eh];B[fh];W[bj];B[fk];W[fg];B[gg];W[ff];B[gf];W[mc];B[md];W[lc];B[nb];W[id];B[hc];W[jg];B[pj];W[pi];B[oj];W[oi];B[ni];W[nh];B[mh];W[ng];B[mg];W[mi];B[nj];W[mf];B[li];W[ne];B[nd];W[mj];B[lf];W[mk];B[me];W[nf];B[lh];W[qj];B[kk];W[ik];B[ji];W[gh];B[hj];W[ge];B[he];W[fd];B[fc];W[ki];B[jj];W[lj];B[kh];W[jh];B[ml];W[nk];B[ol];W[ok];B[pk];W[pl];B[qk];W[nl];B[kj];W[ii];B[rk];W[om];B[pg];W[ql];B[cp];W[co];B[oe];W[rl];B[sk];W[rj];B[hg];W[ij];B[km];W[gi];B[fj];W[jl];B[kl];W[gl];B[fl];W[gm];B[ch];W[ee];B[eb];W[bg];B[dg];W[eg];B[en];W[fo];B[df];W[dh];B[im];W[hk];B[bn];W[if];B[gd];W[fe];B[hf];W[ih];B[bh];W[ci];B[ho];W[go];B[or];W[rg];B[dn];W[cq];B[pr];W[qr];B[rf];W[qg];B[qf];W[jc];B[gr];W[sf];B[se];W[sg];B[rd];W[bl];B[bk];W[ak];B[cl];W[hn];B[in];W[hp];B[fr];W[er];B[es];W[ds];B[ah];W[ai];B[kd];W[ie];B[kc];W[kb];B[gk];W[ib];B[qh];W[rh];B[qs];W[rs];B[oh];W[sl];B[of];W[sj];B[ni];W[nj];B[oo];W[jp])\n");loadSgf(d,'李世石 vs AlphaGo 第四局');}catch(e){importStatus='名局载入失败：'+e.message;render();}};
$('analysisExport').onclick=()=>{if(review&&!busy)downloadArchive();};
function prepareImport(){if(!review||setup)return false;importToken++;if(busy||loading)stop();return true;}
function loadSgf(data,name='SGF'){const line=replay(data.moves);if(!prepareImport())return;setReviewLine(line,Math.min(1,line.length-1),data.komi);save();importStatus='已载入 '+name+' · '+data.moves.length+' 手。点击下一手翻谱，或逐手分析全谱。';render();}
function loadArchive(data,name='JSON'){const line=replay(data.moves);if(!prepareImport())return;if(ready&&$('backend').value!==data.settings.backend)stop();$('visits').value=String(data.settings.visits);$('backend').value=data.settings.backend;setReviewLine(line,data.cursor,data.komi);data.positions.forEach((a,n)=>{if(a)reviewCache.set(reviewKey(line,n),a);});save();importStatus='已载入 '+name+' · '+data.moves.length+' 手，'+data.positions.filter(Boolean).length+' 个已分析局面。';render();}
function loadText(text,name){const t=text.replace(/^\uFEFF/,'').trim();if(!t)throw Error('文件为空');if(t.startsWith('{'))loadArchive(validateArchive(JSON.parse(t)),name);else if(t.startsWith('('))loadSgf(parseSgf(t),name);else throw Error('文件不是 SGF 棋谱或 go19 分析 JSON，请检查是否下载成网页。');}
async function importFile(e){const input=e.target,f=input.files?.[0];input.value='';if(!f||!review)return;const token=++importToken;importStatus='正在读取 '+f.name+'…';render();try{if(f.size>100*1024*1024)throw Error('文件超过 100 MB');const t=await f.text();if(!review||token!==importToken)return;loadText(t,f.name);}catch(e){if(review&&token===importToken){importStatus='导入失败：'+e.message;render();}}}
$('analysisImport').onchange=importFile;
$('reviewImport').onchange=importFile;
$('pasteImport').onclick=()=>{try{loadText($('importText').value,'粘贴的棋谱');}catch(e){importStatus='导入失败：'+e.message;render();}};
restore();let resumeReview=false;try{resumeReview=sessionStorage.getItem('go19-review-active')==='1';}catch{}if(resumeReview){switchReview(true);let resumeSetup=false;try{resumeSetup=sessionStorage.getItem('go19-setup-active')==='1';}catch{}if(resumeSetup)enterSetup();const saved=readHuman(HUMAN_SAVE);if(!setup&&saved?.game===humanGameKey()){if(['rank','preaz'].includes(saved.era))$('humanEra').value=saved.era;$('humanPanel').open=true;renderHuman();}}else render();if(typeof ResizeObserver!=='undefined')new ResizeObserver(draw).observe(canvas);else window.addEventListener('resize',draw);if(!review)init();
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});return navigator.serviceWorker.ready;}).then(()=>{$('offline').textContent='离线文件已缓存';navigator.storage?.persist?.().catch(()=>{});}).catch(()=>{$('offline').textContent='离线缓存失败，需联网';});}else $('offline').textContent='此浏览器不支持离线安装';
