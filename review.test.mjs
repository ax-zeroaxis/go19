import test from 'node:test';
import assert from 'node:assert/strict';
import {gradeMove,parseSgf,candidateIndex} from './mini/review.mjs';
import {fresh,play,sgf,initialPosition,initialOf,editPosition,lineActions,replayActions,hasNoLiberties,hasSetup} from './mini/rules.mjs';
test('scores use mover perspective and are bounded',()=>{assert.equal(gradeMove({lead:1,win:.6},{lead:-2,win:.4},1).score,70);assert.equal(gradeMove({lead:-1,win:.4},{lead:2,win:.6},2).score,70);assert.equal(gradeMove({lead:1,win:.6},{lead:2,win:.7},1).score,100);assert.equal(gradeMove({lead:20,win:.9},{lead:0,win:.5},1).score,0);assert.equal(gradeMove(null,{},1),null);assert.ok(Math.abs(gradeMove({lead:0,win:.6},{lead:1,win:.4},2).winDelta-20)<1e-8);});
test('SGF main line, escapes, passes and komi',()=>{assert.deepEqual(parseSgf("(;GM[1]SZ[19]KM[6.5]C[a\\]b];B[dd](;W[pq];B[])(;W[aa]))"),{moves:[60,319,-1],komi:6.5});const h=[fresh()];for(const i of [0,20,-1,40])h.push(play(h.at(-1),i));assert.deepEqual(parseSgf(sgf(h)),{moves:[0,20,-1,40],komi:7.5});});
test('reject unsupported SGF and malformed coordinates',()=>{for(const s of ['(;SZ[9];B[aa])','(;B[aa];AB[bb]W[cc])','(;AB[aa]AW[aa])','(;SZ[19];W[aa])','(;B[zz])','(;B[aa]'])assert.throws(()=>parseSgf(s));});
test('candidate coordinate conversion',()=>{assert.equal(candidateIndex({x:3,y:3}),60);assert.equal(candidateIndex({x:-1,y:-1}),-1);assert.equal(candidateIndex({x:19,y:0}),null);});

import {packAnalysis,validateArchive} from './mini/review.mjs';
test('analysis archive preserves typed engine arrays and incomplete positions',()=>{const a=packAnalysis({rootWinRate:.5,rootScoreLead:2,rootVisits:64,ownership:new Float32Array(361),policy:new Float32Array(362),moves:[{x:3,y:3,pv:['D16']}]},{best:60});const o={format:'go19-analysis',version:1,boardSize:19,rules:'chinese',komi:7.5,settings:{visits:64,backend:'wasm'},moves:[60],positions:[a,null],cursor:1};assert.deepEqual(validateArchive(JSON.parse(JSON.stringify(o))).positions,[a,null]);assert.throws(()=>validateArchive({...o,positions:[]}));assert.throws(()=>validateArchive({...o,positions:[{...a,ownership:[0]},null]}));});

import {readFileSync} from 'node:fs';
test('built-in historic game parses and replays all 180 moves',()=>{const d=parseSgf(readFileSync(new URL('./mini/alphago-game4.sgf',import.meta.url),'utf8'));assert.equal(d.moves.length,180);assert.equal(d.moves[77],162);let h=fresh();for(const [n,i] of d.moves.entries()){h=play(h,i);assert.ok(h,'illegal move '+(n+1));}assert.equal(h.board.filter(Boolean).length,167);});

import {performance,calibrationSample,addReference,estimate} from './mini/strength.mjs';
test('strength performance uses mover perspective, skips missing and separates top matches',()=>{
 const m=[0,1,2,3],p=[{lead:0,win:.5,best:0},{lead:-2,win:.4,best:2},{lead:1,win:.6,best:2},null,{lead:0,win:.5}];
 assert.equal(performance(m,p,1).meanLoss,2);assert.equal(performance(m,p,2).meanLoss,3);
 assert.equal(performance(m,p,1).count,1);assert.equal(performance(m,p,1).top1,1);
});
test('calibration excludes target, needs independent games and refuses extrapolation',()=>{
 const m=Array.from({length:100},(_,i)=>i),p=Array.from({length:101},(_,i)=>({lead:i%2?-1:0,win:.5,best:i,model:'test',backend:'cpu',visits:32}));
 const s=calibrationSample(m,p,{visits:32,backend:'cpu'},7.5,1);assert.equal(s.meanLoss,1);
 assert.equal(calibrationSample(m,p.slice(0,100),{visits:32,backend:'cpu'},7.5,1),null);
 let refs=[];for(let i=0;i<3;i++){refs=addReference(refs,{...s,game:'a'+i,meanLoss:.9+i*.1},'test','5d');refs=addReference(refs,{...s,game:'b'+i,meanLoss:2+i*.1},'test','1d');}
 refs=addReference(refs,s,'test','1p');assert.equal(estimate(s,refs,'test').closest,'5d');assert.deepEqual(estimate(s,refs,'test').matches,['5d']);
 assert.equal(estimate({...s,meanLoss:99},refs,'test').closest,undefined);assert.equal(estimate(s,refs,'other').closest,undefined);
 assert.equal(addReference(refs,s,'test','2p').length,refs.length);
});

import {pickIndices,fitHuman,profiles} from './mini/human-strength.mjs';
test('HumanSL samples are bounded, skip passes and preserve color',()=>{
 assert.deepEqual(pickIndices([0,1,-1,3,4,5],1),[1,5]);
 assert.deepEqual(pickIndices([0,1,-1,3,4,5],2),[2,4,6]);
 assert.equal(pickIndices(Array(200).fill(1),1).length,50);
 assert.equal(profiles('preaz')[0],'preaz_9d');
});
test('HumanSL fit reports profile grid peak, edge and near fits without false precision',()=>{
 const row=[-4,-3,-1,-2,-5,-6,-7,-8,-9,-10];
 assert.equal(fitHuman(Array(19).fill(row)),null);
 const e=fitHuman(Array(20).fill(row));assert.equal(e.rank,'3d');assert.deepEqual(e.near,['3d']);
 assert.equal(fitHuman(Array(20).fill([-1,-2,-3,-4,-5,-6,-7,-8,-9,-10])).edge,'strong');
 assert.throws(()=>fitHuman(Array(20).fill([NaN])));
});

import {humanCheckpointKey,restoreHumanCheckpoint} from './mini/human-strength.mjs';
test('HumanSL checkpoint resumes exact sampled game and rejects corrupt rows',()=>{
 const items=[{side:1,n:1},{side:2,n:2}],key=humanCheckpointKey('g','rank',{name:'model.gz',size:99},items);
 const saved={key,at:1,rows:{1:[Array(10).fill(-1)],2:[]}};
 assert.equal(restoreHumanCheckpoint(saved,key,items).at,1);
 assert.equal(restoreHumanCheckpoint(saved,key+'x',items),null);
 assert.equal(restoreHumanCheckpoint({...saved,at:2},key,items),null);
 assert.equal(restoreHumanCheckpoint({...saved,rows:{1:[[-1]],2:[]}},key,items),null);
});

test('setup roots round trip without inventing moves, support white first and preserve actual captures',()=>{
 const board=Array(361).fill(0);board[0]=1;board[1]=2;board[19]=0;
 const initial={board,turn:2},root=initialPosition(initial),line=[root];
 line.push(play(root,19));assert.equal(line.at(-1).board[0],0);assert.equal(line.at(-1).captures[2],1);
 line.push(play(line.at(-1),40));assert.equal(line[1].move.c,2);assert.equal(line[2].move.c,1);
 const text=sgf(line);assert.match(text,/PL\[W\]AB\[aa\]AW\[ba\];W\[ab\];B\[cc\]/);
 assert.deepEqual(parseSgf(text),{moves:[19,40],komi:7.5,initial});
 assert.deepEqual(initialOf([initialPosition(initial)]),initial);
 assert.throws(()=>initialPosition({board:Array(361).fill(1),turn:1}));
 assert.throws(()=>parseSgf('(;SZ[19]AB[aa]PL[W];B[bb])'));
 const range=parseSgf('(;SZ[19]AB[aa:bb]AW[ss]PL[W];W[rr])');assert.equal(range.initial.board.filter(c=>c===1).length,4);
});
test('version 2 archive carries validated setup board while legacy archive remains supported',()=>{
 const board=Array(361).fill(0);board[40]=1;const initial={board,turn:2};
 const a={format:'go19-analysis',version:2,boardSize:19,rules:'chinese',komi:7.5,settings:{visits:32,backend:'wasm'},moves:[60],initial,positions:[null,null],cursor:1};
 assert.deepEqual(validateArchive(a).initial,initial);
 assert.throws(()=>validateArchive({...a,version:1}));assert.throws(()=>validateArchive({...a,initial:null}));assert.throws(()=>validateArchive({...a,initial:{board:[1],turn:2}}));
});

test('mixed free editing and moves share one timeline, edits do not consume a turn',()=>{
 let line=[fresh()];line.push(play(line.at(-1),0));line.push(editPosition(line.at(-1),{type:'edit',changes:[[1,2],[20,1]]}));assert.equal(line[2].turn,2);
 line.push(play(line.at(-1),19));assert.equal(line[3].board[0],0);assert.equal(line[3].captures[2],1);
 line.push(editPosition(line.at(-1),{type:'edit',changes:[[20,0]],turn:2}));line.push(play(line.at(-1),40));
 assert.deepEqual(lineActions(line).filter(a=>typeof a==='number'),[0,19,40]);assert.equal(line[5].move.c,2);assert.equal(line[4].captures[2],1);
 const parsed=parseSgf(sgf(line));assert.deepEqual(parsed.actions,lineActions(line));assert.deepEqual(replayActions(parsed.actions,parsed.initial),line);assert(hasSetup(line));
});
test('invalid free edits can be saved and repaired, cannot be played as legal moves',()=>{
 const initial={board:Array(361).fill(1),turn:1};const line=replayActions([{type:'edit',changes:[[0,0]]}],initial);assert(hasNoLiberties(line[0].board));assert(!hasNoLiberties(line[1].board));assert.equal(play(line[0],-1),null);assert(play(line[1],-1));assert.deepEqual(parseSgf(sgf(line)).actions,lineActions(line));
});

test('version 3 archive retains edits and positions indexed by timeline step',()=>{
 const actions=[0,{type:'edit',changes:[[1,2]],turn:2},19],a={format:'go19-analysis',version:3,boardSize:19,rules:'chinese',komi:7.5,settings:{visits:32,backend:'wasm'},moves:[0,19],actions,positions:[null,null,null,null],cursor:3};
 assert.deepEqual(validateArchive(a).actions,actions);assert.throws(()=>validateArchive({...a,moves:[0]}));assert.throws(()=>validateArchive({...a,actions:[0,{type:'edit',changes:[[361,2]]},19]}));
});
