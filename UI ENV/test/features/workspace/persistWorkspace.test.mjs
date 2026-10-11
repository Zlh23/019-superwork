import test from "node:test";
import assert from "node:assert/strict";
import {
  clampControlSplit,
  clampDesignSplit,
  clampDomainSplit,
  clampEnvSplit,
  clampMainSplit,
  clampStagesSplit,
  splitOverviewStages,
  splitStagesControl,
} from "../../../src/Layout/layoutSettings.ts";
import {
  defaultViewForIr,
  resolveViewOnAccept,
  sanitizeViewState,
  viewStorageKey,
} from "../../../src/Context/persistContext.ts";

const ir = {
  hasFlow: true,
  stages: ["Plan", "Build"],
  tabGroups: [
    { stage: "Plan", tabs: [{ id: "plan-tab", label: "Plan" }] },
    { stage: "Build", tabs: [{ id: "build-tab", label: "Build" }] },
  ],
  envs: [{ name: "Agent ENV", modules: ["Agent"] }, { name: "UI ENV", modules: ["Layout"] }],
  moduleEnv: { Agent: "Agent ENV", Layout: "UI ENV" },
  declaredInterfaceBodies: {
    Agent: { Plan: [], Build: [] },
    Layout: { acceptProject: [] },
  },
};

test("sanitizeViewState：丢弃失效 Stage/ENV，保留合法折叠与展开", () => {
  const view = sanitizeViewState(
    {
      openStages: ["Plan", "Gone"],
      activeTabs: ["plan-tab", "ghost"],
      collapsedEnvs: ["Agent ENV", "Missing"],
      focus: {
        envName: "Agent ENV",
        domain: "Agent",
        interface: "Plan",
        internalFile: "__document__:plan",
        rev: 3,
      },
    },
    ir,
  );
  assert.deepEqual(view.openStages, ["Plan"]);
  assert.equal(view.activeFlowLayer, "协作");
  assert.ok(view.activeTabs.includes("plan-tab"));
  assert.deepEqual(view.collapsedEnvs, ["Agent ENV"]);
  assert.equal(view.focus?.interface, "Plan");
  assert.equal(view.focus?.internalFile, "__document__:plan");
  assert.equal(view.focus?.rev, 4);
});

test("resolveViewOnAccept：同名重载用内存；换项目读默认（无持久化）", () => {
  const memory = {
    openStages: ["Build"],
    activeFlowLayer: "协作",
    activeTabs: ["build-tab"],
    collapsedEnvs: ["UI ENV"],
    focus: null,
  };
  const same = resolveViewOnAccept({
    projectName: "demo",
    ir,
    previousProjectName: "demo",
    memory,
  });
  assert.deepEqual(same.openStages, ["Build"]);
  assert.deepEqual(same.collapsedEnvs, ["UI ENV"]);

  const switched = resolveViewOnAccept({
    projectName: "other",
    ir,
    previousProjectName: "demo",
    memory,
  });
  assert.deepEqual(switched.openStages, defaultViewForIr(ir).openStages);
  assert.deepEqual(switched.collapsedEnvs, []);
});

test("sanitizeViewState：切到生命层且 IR 无 Stage 时 openStages 可空", () => {
  const view = sanitizeViewState(
    {
      openStages: ["Plan"],
      activeFlowLayer: "生命",
      activeTabs: ["plan-tab"],
      collapsedEnvs: [],
      focus: null,
    },
    ir,
  );
  assert.equal(view.activeFlowLayer, "协作");
  assert.deepEqual(view.openStages, ["Plan"]);

  const emptyLife = sanitizeViewState(
    {
      openStages: [],
      activeFlowLayer: "生命",
      activeTabs: [],
      collapsedEnvs: [],
      focus: null,
    },
    ir,
  );
  assert.equal(emptyLife.activeFlowLayer, "生命");
  assert.deepEqual(emptyLife.openStages, []);
});

test("viewStorageKey 与布局分割夹紧", () => {
  assert.equal(viewStorageKey("demo"), "my-ai-workspace:view:demo");
  assert.equal(clampMainSplit(0.1), 0.28);
  assert.equal(clampMainSplit(0.9), 0.72);
  assert.equal(clampMainSplit(0.5), 0.5);
  assert.equal(clampStagesSplit(0.05), 0.12);
  assert.equal(clampStagesSplit(0.9), 0.4);
  assert.equal(clampControlSplit(0.05, 0.22), 0.18);
  assert.ok(clampControlSplit(0.9, 0.22) <= 1 - 0.22 - 0.22 + 1e-9);
  assert.equal(clampEnvSplit(0.05), 0.16);
  assert.equal(clampEnvSplit(0.9), 0.58);
  assert.equal(clampDomainSplit(0.05), 0.09);
  assert.equal(clampDomainSplit(0.9), 0.62);
  assert.equal(clampDesignSplit(0.1), 0.22);
  assert.equal(clampDesignSplit(0.9), 0.7);
});

test("下横线到限不挤概览；上横线冻结 CONTROL", () => {
  const lower = splitStagesControl(0.1, 0.3);
  assert.equal(lower.overview, 0.3);
  assert.equal(lower.stages, 0.18);

  const upper = splitOverviewStages(0.5, 0.22, 0.4);
  assert.ok(Math.abs(upper.overview + upper.stages - (0.22 + 0.4)) < 1e-9);
  assert.ok(upper.stages >= 0.18 - 1e-9);
});


test("运行期事件阅读选择重载保留，失效身份回退到首个事件", () => {
  const runtime = { ...ir, stages: ["Start", "Update", "End"], tabGroups: [{stage: "Update", tabs: [{ id: "update-entry", label: "updateWorkspace" }]}], handlerGroups: [{ stage: "Update", tabs: [{id: "Update|Context.ProjectSelected", label: "ProjectSelected"}, {id: "Update|Review.AnnotationPollRequested", label: "AnnotationPollRequested"}]}] };
  const saved = { activeFlowLayer: "生命", openStages: ["Update"], activeTabs: ["update-entry", "Update|Review.AnnotationPollRequested"] };
  assert.deepEqual(sanitizeViewState(saved, runtime).activeTabs, saved.activeTabs);
  assert.deepEqual(sanitizeViewState({...saved, activeTabs: ["update-entry", "removed-event"]}, runtime).activeTabs, ["update-entry", "Update|Context.ProjectSelected"]);
});

test('Pending Stage with an arbitrary name is viewable without invented Interface tabs',()=>{
 const pending={...ir,stages:['Draft'],tabGroups:[{stage:'Draft',tabs:[]}],pendingDesigns:[{kind:'stage',name:'Draft',parent:'',markdown:'Undecided',file:'__Project.md'}]};
 assert.deepEqual(defaultViewForIr(pending).openStages,['Draft']);
 assert.deepEqual(sanitizeViewState({...defaultViewForIr(pending),openStages:['Draft']},pending).openStages,['Draft']);
 assert.deepEqual(defaultViewForIr(pending).activeTabs,[]);
});
test('Stage directory defaults to a root and preserves a child selection independently of old layers',()=>{
 const nested={...ir,stages:['Idle','Plan','Build','Start','Update','End'],stageParents:{Idle:'Update',Plan:'Update',Build:'Update'}};
 assert.deepEqual(defaultViewForIr(nested).openStages,['Start']);
 assert.deepEqual(sanitizeViewState({...defaultViewForIr(nested),openStages:['Idle']},nested).openStages,['Idle']);
});
