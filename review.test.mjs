import test from 'node:test';
import assert from 'node:assert/strict';
import {gradeMove,parseSgf,candidateIndex} from './mini/review.mjs';
import {fresh,play,sgf} from './mini/rules.mjs';
test('scores use mover perspective and are bounded',()=>{assert.equal(gradeMove({lead:1,win:.6},{lead:-2,win:.4},1).score,70);assert.equal(gradeMove({lead:-1,win:.4},{lead:2,win:.6},2).score,70);assert.equal(gradeMove({lead:1,win:.6},{lead:2,win:.7},1).score,100);assert.equal(gradeMove({lead:20,win:.9},{lead:0,win:.5},1).score,0);assert.equal(gradeMove(null,{},1),null);assert.ok(Math.abs(gradeMove({lead:0,win:.6},{lead:1,win:.4},2).winDelta-20)<1e-8);});
test('SGF main line, escapes, passes and komi',()=>{assert.deepEqual(parseSgf("(;GM[1]SZ[19]KM[6.5]C[a\\]b];B[dd](;W[pq];B[])(;W[aa]))"),{moves:[60,319,-1],komi:6.5});const h=[fresh()];for(const i of [0,20,-1,40])h.push(play(h.at(-1),i));assert.deepEqual(parseSgf(sgf(h)),{moves:[0,20,-1,40],komi:7.5});});
test('reject unsupported SGF and malformed coordinates',()=>{for(const s of ['(;SZ[9];B[aa])','(;AB[aa];B[bb])','(;SZ[19];W[aa])','(;B[zz])','(;B[aa]'])assert.throws(()=>parseSgf(s));});
test('candidate coordinate conversion',()=>{assert.equal(candidateIndex({x:3,y:3}),60);assert.equal(candidateIndex({x:-1,y:-1}),-1);assert.equal(candidateIndex({x:19,y:0}),null);});
