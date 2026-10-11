import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptFlowProjection} from '../../../src/Diagram/acceptFlowProjection.ts';
const model=()=>({modelVersion:4,sequenceModel:{actors:[],rows:[]},executionTree:{kind:'sequence',id:'server',children:[]}});
test('逻辑视图不含坐标，接纳后执行树保持服务端原样',()=>{const m=model();assert.equal(acceptFlowProjection({viewModel:m}),m);assert.equal(acceptFlowProjection({viewModel:m}).executionTree,m.executionTree);assert.equal('scene' in m,false);});
test('旧版本与缺失逻辑结构拒绝，不从画面推断流程',()=>{assert.throws(()=>acceptFlowProjection({viewModel:{...model(),modelVersion:3}}),/版本/);assert.throws(()=>acceptFlowProjection({viewModel:{...model(),executionTree:null}}),/执行树/);assert.throws(()=>acceptFlowProjection({viewModel:{...model(),sequenceModel:{rows:[]}}}),/参与者/);});
