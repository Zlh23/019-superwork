"use strict";

/** L3：IR + viewState → sequenceModel / awaitSpans / stayEdges / stubs */
const { resetActorRemap, mapActor } = require("./emitWires.cjs");
const S = require("./shared.cjs");
const {
  cloneBlocks,
  expandDeclaredEventBodies,
  injectFineEventPortIns,
  collectStageExposedInterfaces,
  collectStageHandlerGroups,
} = S;
const { buildCallStructure } = require("./callStructure.cjs");
const {
  walkAsyncFrames,
  buildTabGroups,
  buildPortInIndex,
} = require("./emitWalk.cjs");
const { runEmitRuntime } = require("./emitRuntime.cjs");

function emitFromIr(ir, active, activeAlts, collapsedEnvsInput, expandedInterfaceInput) {
  const warnings = [];
  const collapsedEnvs =
    collapsedEnvsInput instanceof Set
      ? collapsedEnvsInput
      : new Set(collapsedEnvsInput || []);

  const callOwners = Object.assign({}, ir.callOwners || {});
  const envs = (ir.envs || []).map((e) =>
    Object.assign({}, e, {
      modules: (e.modules || []).slice(),
      exports: (e.exports || []).slice(),
      ports: (e.ports || []).slice(),
      portFaces: Object.assign({}, e.portFaces || {}),
    }),
  );
  const humans = (ir.humans || []).slice();
  resetActorRemap();
  for (const h of humans) {
    const humanEnv = envs.find((e) => e.name === h);
    if (!humanEnv) continue;
    for (const m of humanEnv.modules || []) {
      if (m && m !== h) mapActor(m, h);
    }
  }
  const links = (ir.links || []).map((x) => Object.assign({}, x));
  const binds = (ir.binds || []).map((x) => Object.assign({}, x));
  const bridges = (ir.bridges || []).map((b) =>
    Object.assign({}, b, { rules: (b.rules || []).map((r) => Object.assign({}, r)) }),
  );
  const exportNames = new Set(ir.exportNames || []);
  const declaredInterfaces = Object.assign({}, ir.declaredInterfaces || {});
  const declaredEvents = Object.assign({}, ir.declaredEvents || {});
  const projectionSource = structuredClone({
    declaredInterfaceBodies: ir.declaredInterfaceBodies || {},
    callStructure: ir.callStructure || null,
  });
  const declaredEventBodies = cloneBlocks(ir.declaredEventBodies || {});
  const declaredEventBind = cloneBlocks(ir.declaredEventBind || {});
  const declaredInterfaceBodies = projectionSource.declaredInterfaceBodies;
  const declaredInterfaceIo = cloneBlocks(ir.declaredInterfaceIo || {});
  const blocks = cloneBlocks(ir.blocks || []);
  const moduleEnv = Object.assign({}, ir.moduleEnv || {});

  const callStructure =
    projectionSource.callStructure ||
    buildCallStructure(
      {
        declaredInterfaceBodies,
        declaredEventBind,
        declaredInterfaces,
        moduleEnv,
        envs,
        links,
        binds,
      },
      null,
    );

  const envNames = new Set(envs.map((item) => item.name));
  const linkNames = new Set(links.map((item) => item.name));

  const stageExposed = collectStageExposedInterfaces(blocks);
  for (const item of blocks) {
    const stageOuts = new Set();
    for (const o of item.outputs || []) {
      if (o.domain && o.interface) stageOuts.add(o.domain + "." + o.interface);
    }
    expandDeclaredEventBodies(
      item.children,
      declaredEventBodies,
      declaredEventBind,
      declaredInterfaceBodies,
      stageOuts,
      true,
    );
  }
  injectFineEventPortIns(
    blocks,
    moduleEnv,
    declaredEvents,
    declaredEventBind,
    declaredInterfaceBodies,
    stageExposed,
  );

  for (const block of blocks)
    walkAsyncFrames(block.children, moduleEnv, declaredEvents, warnings);

  const allTabGroups = buildTabGroups(blocks, exportNames);
  const portInIndex = buildPortInIndex(blocks, warnings);

  return runEmitRuntime({
    handlerGroups: collectStageHandlerGroups(blocks),
    warnings,
    envs,
    humans,
    binds,
    links,
    exportNames,
    declaredInterfaces,
    declaredEvents,
    declaredEventBodies,
    declaredEventBind,
    declaredInterfaceBodies,
    declaredInterfaceIo,
    blocks,
    moduleEnv,
    collapsedEnvs,
    callStructure,
    envNames,
    linkNames,
    bridges,
    portInIndex,
    allTabGroups,
    active,
    activeAlts,
    callOwners,
    expandedInterfaceInput: expandedInterfaceInput || null,
  });
}

function emitGraph(ir, openStages, activeTabs, collapsedEnvs, expandedInterface) {
  return emitFromIr(
    ir,
    openStages,
    activeTabs,
    collapsedEnvs instanceof Set ? collapsedEnvs : new Set(collapsedEnvs || []),
    expandedInterface || null,
  );
}

module.exports = {
  emitGraph,
  emitFromIr,
};
