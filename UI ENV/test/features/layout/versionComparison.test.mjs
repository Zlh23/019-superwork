import test from "node:test";
import assert from "node:assert/strict";
import { compareText, compareTextLines, computeProjectSnapshotDiffs, groupDiffRows } from "../../../src/Layout/versionComparison.ts";

function snapshot({ name = "Workspace", version = "alpha-1.1.060", description = "Project", environments = [], ownership = {} } = {}) {
  return {
    version: "Alpha 1.24.000",
    projectVersionLabel: version,
    name,
    path: "010-my-alpha-workspace",
    errors: [],
    warnings: [],
    projectDoc: { path: ".Alpha_Workspace/project.json", markdown: description, headText: description },
    environments,
    sourceOwnership: ownership,
  };
}

function environment({ name = "UI ENV", intro = "UI", domains = [] } = {}) {
  return { name, file: ".Alpha_Workspace/project.json", markdown: intro, overview: { description: "", dependencies: "", communication: "", startup: "" }, parts: { intro, domains } };
}

function domain({ name = "Layout", intro = "Layout", documents = [], externalInterfaces = [] } = {}) {
  return { name, intro, documents, externalInterfaces };
}

function aspect({ aspect: name = "Workbench", path = "UI ENV.Layout.Workbench", groups = [] } = {}) {
  return { aspect: name, path, markdown: "", reading: { featureGroups: groups } };
}

function group(title, features = []) { return { title, features }; }
function feature(summary, descriptionMarkdown) { return { summary, descriptionMarkdown }; }
function rows(current, previous) { return computeProjectSnapshotDiffs(current, previous); }

test("project identity and descriptions compare their current and historical values", () => {
  const result = rows(
    snapshot({ name: "New Name", version: "alpha-1.1.061", description: "New project" }),
    snapshot({ name: "Old Name", version: "alpha-1.1.060", description: "Old project" }),
  );
  assert.deepEqual(result.filter(item => item.section === "项目").slice(1).map(item => item.kind), ["modified", "modified", "modified"]);
  const description = result.find(item => item.key === "project/description");
  assert.equal(description.current, "New project");
  assert.equal(description.previous, "Old project");
});

test("Feature and Interface Feature detail changes are visible with both versions", () => {
  const currentAspect = aspect({
    groups: [group("数据呈现", [feature("读取项目快照", "读取当前 JSON 文档。")]),group("Interface",[feature("readProject()","新接口说明")])],
  });
  const previousAspect = aspect({
    groups: [group("数据呈现", [feature("读取项目快照", "读取旧 Markdown 文档。")]),group("Interface",[feature("readProject()","旧接口说明")])],
  });
  const current = snapshot({ environments: [environment({ domains: [domain({ documents: [currentAspect] })] })] });
  const previous = snapshot({ environments: [environment({ domains: [domain({ documents: [previousAspect] })] })] });
  const result = rows(current, previous);
  const detail = result.find(item => item.key.endsWith("feature:读取项目快照/description"));
  assert.equal(detail.kind, "modified");
  assert.equal(detail.current, "读取当前 JSON 文档。");
  assert.equal(detail.previous, "读取旧 Markdown 文档。");
  const interfaceDetail = result.find(item => item.key.endsWith("feature:readProject()/description"));
  assert.equal(interfaceDetail.kind, "modified");
  assert.equal(interfaceDetail.current, "新接口说明");
  assert.equal(interfaceDetail.previous, "旧接口说明");
});

test("Domain direct external interfaces compare without creating a synthetic Aspect row", () => {
  const current = snapshot({ environments: [environment({ domains: [domain({ externalInterfaces: [feature("GET /v1/items", "当前接口说明")] })] })] });
  const previous = snapshot({ environments: [environment({ domains: [domain({ externalInterfaces: [feature("GET /v1/items", "历史接口说明")] })] })] });
  const result = rows(current, previous);
  assert.ok(!result.some(row => row.label === "Aspect · Domain"));
  assert.ok(result.some(row => row.label === "Feature Group · 外部接口"));
  assert.equal(result.find(row => row.key.endsWith("feature:GET /v1/items/description")).kind, "modified");
});

test("a Feature summary rename appears as a removed old Feature and added new Feature", () => {
  const currentAspect = aspect({ groups: [group("功能", [feature("加载新版文档", "详细说明")])] });
  const previousAspect = aspect({ groups: [group("功能", [feature("加载旧版文档", "详细说明")])] });
  const current = snapshot({ environments: [environment({ domains: [domain({ documents: [currentAspect] })] })] });
  const previous = snapshot({ environments: [environment({ domains: [domain({ documents: [previousAspect] })] })] });
  const result = rows(current, previous).filter(item => item.label.startsWith("Feature ·"));
  assert.deepEqual(result.map(item => [item.label, item.kind]).sort(), [
    ["Feature · 加载新版文档", "added"],
    ["Feature · 加载旧版文档", "removed"],
  ]);
});

test("child-only edits do not mark Environment, Domain, Aspect, or Feature Group modified", () => {
  const currentAspect = aspect({ groups: [group("功能", [feature("读取", "新说明")])] });
  const previousAspect = aspect({ groups: [group("功能", [feature("读取", "旧说明")])] });
  const current = snapshot({ environments: [environment({ domains: [domain({ documents: [currentAspect] })] })] });
  const previous = snapshot({ environments: [environment({ domains: [domain({ documents: [previousAspect] })] })] });
  const result = rows(current, previous);
  for (const label of ["Environment · UI ENV", "Domain · Layout", "Aspect · Workbench", "Feature Group · 功能"]) {
    assert.equal(result.find(item => item.label === label).kind, "unchanged", label);
  }
  assert.equal(result.find(item => item.label === "详细描述").kind, "modified");
});

test("deleted ancestors retain readable removed descendants on the historical side", () => {
  const oldAspect = aspect({ groups: [group("功能", [feature("保留说明", "历史详情")])] });
  oldAspect.reading.featureGroups.push(group("Interface",[feature("run()","历史接口说明")]));
  const previous = snapshot({ environments: [environment({ domains: [domain({ documents: [oldAspect] })] })] });
  const result = rows(snapshot(), previous);
  for (const label of ["Environment · UI ENV", "Domain · Layout", "Aspect · Workbench", "Feature Group · 功能", "Feature · 保留说明", "Feature Group · Interface", "Feature · run()"]) {
    const item = result.find(row => row.label === label);
    assert.equal(item?.kind, "removed", label);
    assert.ok(item?.previous, `${label} remains available in the historical column`);
  }
  assert.ok(result.find(row => row.key.endsWith("feature:保留说明/description"))?.previous?.includes("历史详情"));
});

test("source ownership compares paths, Feature claims, and hashes without source contents", () => {
  const owner = aspect => ({kind:"feature",aspect,groupTitle:"功能",featureSummary:"读取"});
  const result = rows(
    snapshot({ ownership: {
      "UI ENV/src/new.ts": {sha256:"new-hash",claims:[{owner:owner("UI ENV.Layout.New"),ranges:[[1,3]]}]},
      "UI ENV/src/shared.ts": {sha256:"current-hash",claims:[{owner:owner("UI ENV.Layout.New"),ranges:[[1,5]]}]},
    } }),
    snapshot({ ownership: {
      "UI ENV/src/old.ts": {sha256:"old-hash",claims:[{owner:owner("UI ENV.Layout.Old"),ranges:[[1,2]]}]},
      "UI ENV/src/shared.ts": {sha256:"previous-hash",claims:[{owner:owner("UI ENV.Layout.Old"),ranges:[[1,5]]}]},
    } }),
  ).filter(item => item.section === "源码认领");
  assert.equal(result.find(item => item.label === "UI ENV/src/new.ts").kind, "added");
  assert.equal(result.find(item => item.label === "UI ENV/src/old.ts").kind, "removed");
  const changedClaim = result.find(item => item.label === "认领 Feature 与行区间" && item.key.includes("shared.ts"));
  assert.equal(changedClaim.kind, "modified");
  assert.match(changedClaim.current, /UI ENV\.Layout\.New/);
  assert.match(changedClaim.previous, /UI ENV\.Layout\.Old/);
  assert.equal(result.find(item => item.label === "认领时 SHA-256" && item.key.includes("shared.ts")).kind, "modified");
});

test("rows remain paired by section for the two-column view", () => {
  const currentEnvironment = environment();
  currentEnvironment.overview.dependencies = "New dependencies";
  const previousEnvironment = environment();
  previousEnvironment.overview.dependencies = "Old dependencies";
  const result = rows(
    snapshot({ environments: [currentEnvironment] }),
    snapshot({ environments: [previousEnvironment] }),
  );
  const groups = groupDiffRows(result);
  assert.ok(groups.every(group => group.rows.every(row => row.current !== undefined || row.previous !== undefined)));
  assert.equal(groups.find(group => group.title === "Environment · UI ENV").rows.find(row => row.label === "依赖").kind, "modified");
});

test("text equality ignores surrounding whitespace", () => {
  assert.equal(compareText("  same\n", "same"), "unchanged");
  assert.equal(compareText("new", undefined), "added");
  assert.equal(compareText(undefined, "old"), "removed");
  assert.equal(compareText("new", "old"), "modified");
});

test("text line comparison aligns shared lines and reports replacement, addition, and removal counts", () => {
  const result = compareTextLines("标题\n修改后的描述\n共同段落\n新增行为\n保留内容\n结尾", "标题\n修改前的描述\n共同段落\n保留内容\n删除行为\n结尾");
  assert.deepEqual(result.counts, { added: 1, removed: 1, modified: 1 });
  assert.deepEqual(result.lines.map(line => line.kind), ["context", "modified", "context", "added", "context", "removed", "context"]);
  assert.equal(result.lines[1].currentText, "修改后的描述");
  assert.equal(result.lines[1].previousText, "修改前的描述");
  assert.equal(compareTextLines("same\n", "same").counts.added, 0);
});

test("large text comparisons keep exact line alignment beyond the table threshold", () => {
  const previous = Array.from({ length: 700 }, (_, index) => `line-${index}`);
  const current = previous.filter((_, index) => index !== 150);
  current[399] = "changed-400";
  current.splice(549, 0, "inserted-550");

  const result = compareTextLines(current.join("\n"), previous.join("\n"));
  assert.deepEqual(result.counts, { added: 1, removed: 1, modified: 1 });
  assert.equal(result.lines.find(line => line.previousText === "line-150")?.kind, "removed");
  assert.equal(result.lines.find(line => line.currentText === "inserted-550")?.kind, "added");
  const replacement = result.lines.find(line => line.currentText === "changed-400");
  assert.equal(replacement?.kind, "modified");
  assert.equal(replacement?.previousText, "line-400");
  assert.equal(result.lines.find(line => line.currentText === "line-401")?.previousText, "line-401");
});
