function entryTabForStage(tabGroups, stage) {
    const group = tabGroups.find((g) => g.stage === stage && (g.tabs?.length || 0) > 0);
    return group?.tabs?.[0] || null;
}
function shortEvent(name) {
    const ev = String(name || "").trim();
    if (!ev)
        return "";
    return ev.includes(".") ? ev.slice(ev.lastIndexOf(".") + 1) : ev;
}
function inputContracts(block) {
  const declared = (block?.inputs || []).filter(input => input.interface);
  const entries = declared.length ? declared : (block?.children || []).filter(node => node.kind === "call" && node.interface && node._stageRole !== "out").map(node => ({domain:node.module,interface:node.interface}));
  const unique = [...new Map(entries.map(input => [JSON.stringify([input.domain || "",input.interface]),input])).values()];
  const names = unique.map(input => shortEvent(input.interface));
  const qualified = unique.map((input,index) => names.filter(name => name === names[index]).length > 1 ? `${input.domain || ""}.${input.interface}` : names[index]);
  return unique.map((input,index) => ({domain:input.domain || "",interface:input.interface,label:qualified.filter(name => name === qualified[index]).length > 1 ? JSON.stringify([input.domain || "",input.interface]) : qualified[index]}));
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
    for (const block of blocks || []) {
        const stage = String(block.label || "").trim();
        if (!stage || block.pending)
            continue;
        const inList = inputContracts(block).map(input => input.label);
        // 无 in 时仍留空 input 孔（Start 可接入）
        if (!inList.length)
            inList.push("");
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
    return { ins, outs };
}
function buildTopology(stages, tabGroups, blocks) {
    const { ins, outs } = collectStageIO(blocks);
    const hasAnyOut = [...outs.values()].some((xs) => xs.length > 0);
    const stageIns = new Map();
    const stageOuts = new Map();
    for (const stage of stages) {
        if ((blocks || []).some(block => block.label === stage && block.pending)) {
            stageIns.set(stage, []);
            stageOuts.set(stage, []);
            continue;
        }
        let inList = (ins.get(stage) || []).slice();
        const outList = (outs.get(stage) || []).slice();
        if (!hasAnyOut) {
            const tab = entryTabForStage(tabGroups, stage);
            const lab = tab?.label || stage;
            inList = inList.filter(Boolean);
            if (!inList.includes(lab))
                inList.push(lab);
        }
        else if (!inList.length) {
            const tabs = tabGroups.find((g) => g.stage === stage)?.tabs || [];
            for (const t of tabs) {
                if (t.label && !inList.includes(t.label))
                    inList.push(t.label);
            }
        }
        stageIns.set(stage, inList);
        stageOuts.set(stage, outList);
    }
    const links = [];
    const seen = new Set();
    const addLink = (fromStage, toStage, eventLabel, condition = "", switchExpression = "") => {
        if (!eventLabel || !toStage || (blocks || []).some(block => block.pending && (block.label === toStage || block.label === fromStage)))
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
    if (hasAnyOut) {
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
            if (firstIns.length) {
                for (const x of firstIns)
                    addLink(null, first, x);
            }
            else {
                addLink(null, first, "");
            }
        }
    }
    else {
        let prev = null;
        for (const stage of stages) {
            const inList = stageIns.get(stage) || [];
            const lab = inList[0] || stage;
            addLink(prev, stage, lab);
            prev = stage;
        }
    }
    const exitsByStage = new Map();
    for (const stage of stages) {
        // 卡片右侧：声明的 out；线性回退时再并入边所需出口锚点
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
    for (const stage of stages) {
      ids.nodes[stage] = "S_" + encodeURIComponent(JSON.stringify([stage]));
      for (const label of stageIns.get(stage) || []) ids.inputs[JSON.stringify([stage,label])] = "P_in_" + encodeURIComponent(JSON.stringify([stage,...contractIdentity(contractAt(blocks,stage,label),label)]));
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
    return {stages,stageIns:Object.fromEntries(stageIns),exitsByStage:Object.fromEntries(exitsByStage),stageOuts:Object.fromEntries(stageOuts),links,ids,navigation};
}

function buildStageTopologyPages(ir, legacyGroups=[]) {
 const pages={}; const stages=ir.stages || [];
 const groups=[stages,...legacyGroups];
 for(const parent of new Set([null,...Object.values(ir.stageParents || {})])) groups.push(stages.filter(stage=>(ir.stageParents?.[stage] || null)===parent));
 for(const stage of stages)groups.push([stage]);
 for(const group of groups)pages[JSON.stringify(group)]=buildTopology(group,ir.tabGroups || [],ir.blocks);
 return pages;
}
module.exports={buildStageTopology:buildTopology,buildStageTopologyPages};
