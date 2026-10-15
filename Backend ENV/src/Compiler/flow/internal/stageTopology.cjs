function shortEvent(name) {
    const ev = String(name || "").trim();
    if (!ev)
        return "";
    return ev.includes(".") ? ev.slice(ev.lastIndexOf(".") + 1) : ev;
}
function inputContracts(block) {
  const declared = (block?.inputs || []).filter(input => input.interface);
  const unique = [...new Map(declared.map(input => [JSON.stringify([input.domain || "",input.interface]),input])).values()];
  const names = unique.map(input => shortEvent(input.interface));
  const qualified = unique.map((input,index) => names.filter(name => name === names[index]).length > 1 ? `${input.domain || ""}.${input.interface}` : names[index]);
  return unique.map((input,index) => ({domain:input.domain || "",interface:input.interface,kind:input.kind,label:qualified.filter(name => name === qualified[index]).length > 1 ? JSON.stringify([input.domain || "",input.interface]) : qualified[index]}));
}
function contractAt(blocks, stage, label) {
  return inputContracts((blocks || []).find(block => block.label === stage)).find(input => input.label === label);
}
function contractIdentity(contract, fallback) {
  return contract ? [contract.domain,contract.interface] : ["legacy",fallback];
}
function collectStageIO(blocks) {
    const ins = new Map();
    const outs = new Map();
    const inContracts = new Map();
    for (const block of blocks || []) {
        const stage = String(block.label || "").trim();
        if (!stage)
            continue;
        const contracts = inputContracts(block);
        const inList = contracts.map(input => input.label);
        // 无 in 时仍留空 input 孔（Start 可接入）
        if (!inList.length)
            inList.push("");
        inContracts.set(stage, contracts);
        const outList = [];
        for (const o of block.outputs || []) {
            const destinations = (blocks || []).flatMap(target => inputContracts(target).filter(input => input.domain === o.domain && input.interface === o.interface));
            const lab = destinations.length === 1 ? destinations[0].label : shortEvent(String(o.interface || ""));
            const condition = String(o.condition || "").trim();
            const switchExpression = String(o.switchExpression || "").trim();
            if (lab && !outList.some((item) => item.domain === o.domain && item.interface === o.interface && item.condition === condition)) {
                outList.push({ eventLabel: lab, condition, switchExpression, domain:o.domain, interface:o.interface });
            }
        }
        ins.set(stage, inList);
        outs.set(stage, outList);
    }
    return { ins, outs, inContracts };
}
function buildTopology(stages, tabGroups, blocks) {
    const { ins, outs, inContracts } = collectStageIO(blocks);
    const stageIns = new Map();
    const stageOuts = new Map();
    const stageInContracts = new Map();
    for (const stage of stages) {
        const inList = (ins.get(stage) || []).slice();
        const outList = (outs.get(stage) || []).slice();
        stageIns.set(stage, inList);
        stageOuts.set(stage, outList);
        const raw = inContracts.get(stage) || [];
        const projected = raw.map(c => ({eventLabel: c.label, domain: c.domain, interface: c.interface}));
        stageInContracts.set(stage, projected);
    }
    const links = [];
    const seen = new Set();
    const addLink = (fromStage, toStage, eventLabel, condition = "", switchExpression = "") => {
        if (!eventLabel || !toStage)
            return;
        const key = JSON.stringify([fromStage,toStage,contractIdentity(contractAt(blocks,toStage,eventLabel),eventLabel),condition]);
        if (seen.has(key))
            return;
        seen.add(key);
        links.push({
            fromStage,
            toStage,
            eventLabel,
            condition,
            switchExpression,
            edgeId: "E_" + encodeURIComponent(key),
        });
    };
    for (const from of stages) {
        for (const output of stageOuts.get(from) || []) {
            const candidates = stages.filter(stage => (blocks || []).find(block => block.label === stage)?.inputs?.some(input => input.domain === output.domain && input.interface === output.interface));
            const to = candidates.length === 1 ? candidates[0] : null;
            if (!to)
                continue;
            addLink(from, to, output.eventLabel, output.condition, output.switchExpression);
        }
    }
    const first = stages[0];
    if (first) {
        const firstIns = stageIns.get(first) || [];
        for (const x of firstIns) addLink(null, first, x);
    }
    const exitsByStage = new Map();
    for (const stage of stages) {
        // 卡片右侧由显式声明的 out 和已解析的流转边决定。
        const list = (stageOuts.get(stage) || []).map((item) => item.eventLabel);
        exitsByStage.set(stage, list);
    }
    for (const link of links) {
        if (link.fromStage === null)
            continue;
        const list = exitsByStage.get(link.fromStage) || [];
        if (!list.includes(link.eventLabel))
            list.push(link.eventLabel);
        exitsByStage.set(link.fromStage, list);
    }
    const ids = {nodes:Object.create(null),inputs:Object.create(null),outputs:Object.create(null)};
    const inputKinds = Object.create(null);
    for (const stage of stages) {
      ids.nodes[stage] = "S_" + encodeURIComponent(JSON.stringify([stage]));
      for (const label of stageIns.get(stage) || []) {
        const id = "P_in_" + encodeURIComponent(JSON.stringify([stage,...contractIdentity(contractAt(blocks,stage,label),label)]));
        ids.inputs[JSON.stringify([stage,label])] = id;
        // 合成空 Start 孔没有声明根，不伪造 kind；只有真实声明输入进入 inputKinds。
        const contract = contractAt(blocks, stage, label);
        if (contract) inputKinds[id] = contract.kind;
      }
      for (const output of stageOuts.get(stage) || []) ids.outputs[JSON.stringify([stage,output.eventLabel,output.condition])] = "X_" + encodeURIComponent(JSON.stringify([stage,output.domain || "",output.interface || output.eventLabel,output.condition]));
    }
    for (const link of links) if (link.fromStage !== null) ids.outputs[JSON.stringify([link.fromStage,link.eventLabel,link.condition])] ||= "X_" + encodeURIComponent(JSON.stringify([link.fromStage,...contractIdentity(contractAt(blocks,link.toStage,link.eventLabel),link.eventLabel),link.condition]));
    const navigation = Object.create(null);
    for (const stage of stages) for (const label of stageIns.get(stage) || []) {
      const contract = contractAt(blocks,stage,label);
      if (!contract) continue;
      const tabs = (tabGroups.find(group => group.stage === stage)?.tabs || []).filter(tab => String(tab.label || "").replace(/\(.*$/, "").trim() === contract.interface && (tab.anchorDomain === contract.domain || tab.domains?.includes(contract.domain)));
      const id = ids.inputs[JSON.stringify([stage,label])];
      navigation[id] = {domain:contract.domain,interface:contract.interface,...(tabs.length === 1 ? {tabId:tabs[0].id} : {})};
    }
    return {stages,stageIns:Object.fromEntries(stageIns),stageInContracts:Object.fromEntries(stageInContracts),inputKinds,exitsByStage:Object.fromEntries(exitsByStage),stageOuts:Object.fromEntries(stageOuts),links,ids,navigation};
}

function buildStageTopologyPages(ir) {
 const pages={}; const stages=ir.stages || [];
 const groups=[stages];
 for(const parent of new Set([null,...Object.values(ir.stageParents || {})])) groups.push(stages.filter(stage=>(ir.stageParents?.[stage] || null)===parent));
 for(const stage of stages)groups.push([stage]);
 for(const group of groups)pages[JSON.stringify(group)]=buildTopology(group,ir.tabGroups || [],ir.blocks);
 return pages;
}
module.exports={buildStageTopology:buildTopology,buildStageTopologyPages};
