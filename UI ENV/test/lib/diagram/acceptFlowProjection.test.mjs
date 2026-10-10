import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptFlowProjection} from '../../../src/Diagram/acceptFlowProjection.ts';
test('缺少服务端执行树时明确拒绝，不回退到前端编译',()=>{
  for(const payload of [null,{}, {viewModel:{sequenceModel:{rows:[]}}}]) assert.throws(()=>acceptFlowProjection(payload));
});
test('接纳服务端模型时保持执行树原样，不产生另一棵树',()=>{
  const model={sequenceModel:{rows:[]},executionTree:{kind:'sequence',id:'server',children:[]}};
  assert.equal(acceptFlowProjection({viewModel:model}),model);
  assert.equal(acceptFlowProjection({viewModel:model}).executionTree,model.executionTree);
});
