"use strict";
const fs = require("node:fs");
const path = require("node:path");

const EXPECTED_SCHEMA_VERSION = 6;
function normalizeVersionHistory(value) {
  if (value === undefined) return { agentRules: [], entries: [] };
  if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.agentRules) || !Array.isArray(value.entries)) {
    throw new Error("project.json versionHistory 无效");
  }
  if (value.agentRules.some((rule) => typeof rule !== "string")) throw new Error("project.json versionHistory.agentRules 无效");
  for (const entry of value.entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        typeof entry.version !== "string" || !entry.version.trim() ||
        (entry.tag !== undefined && typeof entry.tag !== "string") ||
        typeof entry.title !== "string" || !entry.title.trim() ||
        !Array.isArray(entry.changes) || entry.changes.some((item) => typeof item !== "string") ||
        !Array.isArray(entry.agentGuidance) || entry.agentGuidance.some((item) => typeof item !== "string")) {
      throw new Error("project.json versionHistory.entries 无效");
    }
  }
  return {
    agentRules: [...value.agentRules],
    entries: value.entries.map((entry) => ({
      version: entry.version,
      ...(entry.tag === undefined ? {} : { tag: entry.tag }),
      title: entry.title,
      changes: [...entry.changes],
      agentGuidance: [...entry.agentGuidance],
    })),
  };
}

function normalizeEnvironmentExecution(value, environmentName) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length || Object.keys(value).some((key) => !["build", "install", "start", "versionCheck", "devStart", "installDirectory"].includes(key))) {
    throw new Error(`environments[].execution 无效（${environmentName}）`);
  }
  const result = {};
  if (value.installDirectory !== undefined && (typeof value.installDirectory !== "string" || !value.installDirectory.trim() || (value.installDirectory !== "." && (value.installDirectory.startsWith("/") || value.installDirectory.includes("\\") || value.installDirectory.includes("\0") || value.installDirectory.split("/").some((part) => !part || part === "." || part === ".."))))) {
    throw new Error(`environments[].execution.installDirectory 必须是 Environment 内的相对目录（${environmentName}）`);
  }
  for (const [stage, command] of Object.entries(value)) {
    if (stage === "installDirectory") continue;
    if (!command || typeof command !== "object" || Array.isArray(command) || Object.keys(command).some((key) => !["script", "timeoutMs", "readinessUrl"].includes(key)) ||
        typeof command.script !== "string" || !command.script.trim() || command.script.length > 64_000 || command.script.includes("\0")) {
      throw new Error(`environments[].execution.${stage} 必须是非空、长度不超过 64000 字符且不含 NUL 的 Bash 脚本（${environmentName}）`);
    }
    if (command.timeoutMs !== undefined && (!Number.isSafeInteger(command.timeoutMs) || command.timeoutMs < 1000 || command.timeoutMs > 3600000)) {
      throw new Error(`environments[].execution.${stage}.timeoutMs 无效（${environmentName}）`);
    }
    if (command.readinessUrl !== undefined) {
      let parsed;
      try { parsed = new URL(command.readinessUrl); } catch { throw new Error(`environments[].execution.${stage}.readinessUrl 无效（${environmentName}）`); }
      if (!["http:", "https:"].includes(parsed.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname.toLowerCase())) throw new Error(`readinessUrl 只能是本机地址（${environmentName}）`);
    }
    result[stage] = { script: command.script, ...(command.timeoutMs === undefined ? {} : { timeoutMs: command.timeoutMs }), ...(command.readinessUrl === undefined ? {} : { readinessUrl: command.readinessUrl }) };
  }
  if (value.installDirectory !== undefined) result.installDirectory = value.installDirectory.trim();
  return result;
}

function readJson(docsDir, filename) {
  const filePath = path.join(docsDir, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`缺少必需的 JSON 文档：${filename}`);
  }
  if (fs.lstatSync(docsDir).isSymbolicLink()) throw new Error("项目文档目录不能是符号链接");
  const root = fs.realpathSync(docsDir);
  if (fs.lstatSync(filePath).isSymbolicLink() || !fs.statSync(filePath).isFile() || !fs.realpathSync(filePath).startsWith(`${root}${path.sep}`)) {
    throw new Error(`JSON 文档路径无效：${filename}`);
  }
  const raw = fs.readFileSync(filePath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new Error(`JSON 解析失败（${filename}）：${e.message}`);
  }
}

function loadWorkspaceDocs(docsDir, projectOverride, options = {}) {
    let projectJson = projectOverride === undefined ? readJson(docsDir, "project.json") : projectOverride;
    if (!projectJson || typeof projectJson !== "object" || Array.isArray(projectJson)) {
      throw new Error("project.json 顶层必须为对象");
    }

    // Validate schema version
    if (typeof projectJson.schemaVersion !== "number" || projectJson.schemaVersion !== EXPECTED_SCHEMA_VERSION) {
      throw new Error(`schemaVersion 不匹配：期望 ${EXPECTED_SCHEMA_VERSION}，实际 ${projectJson.schemaVersion}`);
    }

    // Validate required top-level fields
    if (typeof projectJson.name !== "string" || !projectJson.name.trim()) throw new Error("project.json 缺少 name");
    const directoryName = path.basename(path.dirname(docsDir));
    if (projectJson.name !== directoryName) throw new Error(`project.json name 必须等于项目目录名：${directoryName}`);
    if (typeof projectJson.summaryMarkdown !== "string") throw new Error("project.json 缺少 summaryMarkdown");
    if (projectJson.versionLabel !== undefined && typeof projectJson.versionLabel !== "string") throw new Error("project.json versionLabel 无效");
    if (!Array.isArray(projectJson.environments)) throw new Error("project.json 缺少 environments 数组");
    if (!projectJson.sourceOwnership || typeof projectJson.sourceOwnership !== "object" || Array.isArray(projectJson.sourceOwnership)) {
      throw new Error("project.json 缺少 sourceOwnership 对象");
    }
    if (projectJson.testOwnership !== undefined && (!projectJson.testOwnership || typeof projectJson.testOwnership !== "object" || Array.isArray(projectJson.testOwnership))) {
      throw new Error("project.json testOwnership 必须为对象");
    }
    const catalogSourceOwnership = options.scope === "catalog" ? projectJson.sourceOwnership : undefined;
    const catalogOwnershipSummary = {};
    if (catalogSourceOwnership) {
      for (const [file, record] of Object.entries(catalogSourceOwnership)) {
        if (!record || typeof record !== "object" || !Array.isArray(record.claims)) continue;
        catalogOwnershipSummary[file] = {
          sha256: typeof record.sha256 === "string" ? record.sha256 : "",
          claims: record.claims.filter((claim) => claim?.owner?.kind === "feature" && typeof claim.owner.aspect === "string" &&
            typeof claim.owner.groupTitle === "string" && typeof claim.owner.featureId === "string" && Array.isArray(claim.ranges))
            .map((claim) => ({ owner: { ...claim.owner }, ranges: claim.ranges.map((range) => Array.isArray(range) ? [...range] : range) })),
        };
      }
    }
    const catalogStatsByAspect = new Map();
    const catalogStatsByFeature = new Map();
    if (catalogSourceOwnership) {
      for (const [file, record] of Object.entries(catalogSourceOwnership)) {
        if (!record || typeof record !== "object" || !Array.isArray(record.claims)) continue;
        for (const claim of record.claims) {
          const owner = claim?.owner;
          if (owner?.kind !== "feature" || typeof owner.aspect !== "string" || typeof owner.groupTitle !== "string" || typeof owner.featureId !== "string") continue;
          const ranges = Array.isArray(claim.ranges) ? claim.ranges : [];
          const lineCount = ranges.reduce((total, [start, end]) => total + (Number.isSafeInteger(start) && Number.isSafeInteger(end) && end >= start ? end - start + 1 : 0), 0);
          const add = (index, key) => {
            const files = index.get(key) || new Map();
            const previous = files.get(file) || { path: file, lineCount: 0, ranges: [] };
            files.set(file, { path: file, lineCount: previous.lineCount + lineCount, ranges: [...previous.ranges, ...ranges] });
            index.set(key, files);
          };
          add(catalogStatsByAspect, owner.aspect);
          add(catalogStatsByFeature, JSON.stringify([owner.aspect, owner.groupTitle, owner.featureId]));
        }
      }
    }
    if (options.scope === "catalog") {
      projectJson = { ...projectJson, sourceOwnership: catalogOwnershipSummary, testOwnership: {} };
    } else if (options.scope === "environment") {
      const environmentName = options.environment;
      if (typeof environmentName !== "string" || !environmentName.trim()) throw new Error("缺少有效的 Environment 名称");
      const environment = projectJson.environments.find((item) => item?.name === environmentName);
      if (!environment) throw new Error("Environment 不存在");
      const prefix = environmentName + ".";
      const belongsToEnvironment = (owner) => {
        const aspect = typeof owner === "string" ? owner : owner?.aspect;
        return typeof aspect === "string" && aspect.startsWith(prefix);
      };
      const sourceOwnership = {};
      for (const [file, record] of Object.entries(projectJson.sourceOwnership || {})) {
        const claims = Array.isArray(record) ? record.filter(belongsToEnvironment) : (record?.claims || []).filter((claim) => belongsToEnvironment(claim.owner || claim));
        if (claims.length) sourceOwnership[file] = Array.isArray(record) ? claims : { ...record, claims };
      }
      const testOwnership = {};
      for (const [file, record] of Object.entries(projectJson.testOwnership || {})) {
        const claims = (record?.claims || []).filter((claim) => belongsToEnvironment(claim.owner));
        if (claims.length) testOwnership[file] = { ...record, claims };
      }
      projectJson = { ...projectJson, environments: [environment], sourceOwnership, testOwnership };
    } else if (options.scope !== undefined) {
      throw new Error("不支持的项目文档加载范围");
    }
    if (!projectJson.sourceOwnership || typeof projectJson.sourceOwnership !== "object" || Array.isArray(projectJson.sourceOwnership)) {
      throw new Error("project.json 缺少 sourceOwnership 对象");
    }
    for (const [file, record] of Object.entries(projectJson.sourceOwnership)) {
      if (typeof file !== "string") throw new Error(`sourceOwnership 项无效：${file}`);
      // Ownership records must use the current Feature/Interface owner schema.
      if (Array.isArray(record)) {
        if (record.some((owner) => typeof owner !== "string")) throw new Error(`sourceOwnership 项无效：${file}`);
        continue;
      }
      if (!record || typeof record !== "object" || Array.isArray(record) ||
          typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256) ||
          (record.baselineBlob !== undefined && (typeof record.baselineBlob !== "string" || !/^[a-f0-9]{40,64}$/.test(record.baselineBlob))) ||
          !Array.isArray(record.claims) || record.claims.some((claim) => !claim ||
            !(claim.owner && typeof claim.owner === "object" && claim.owner.kind === "feature" && typeof claim.owner.aspect === "string" && typeof claim.owner.groupTitle === "string" && typeof claim.owner.featureId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claim.owner.featureId) || typeof claim.aspect === "string") ||
            !Array.isArray(claim.ranges) || claim.ranges.some((range) => !Array.isArray(range) || range.length !== 2 ||
              !Number.isSafeInteger(range[0]) || !Number.isSafeInteger(range[1])) ||
            (claim.segmentHashes !== undefined && (!Array.isArray(claim.segmentHashes) || claim.segmentHashes.length !== claim.ranges.length || claim.segmentHashes.some((hash) => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)))) ||
            (claim.pseudocodeSegments !== undefined && (!Array.isArray(claim.pseudocodeSegments) || claim.pseudocodeSegments.some((segment) =>
              !segment || typeof segment.pseudocode !== "string" || !segment.pseudocode.trim() || !Array.isArray(segment.range) || segment.range.length !== 2 ||
              !Number.isSafeInteger(segment.range[0]) || !Number.isSafeInteger(segment.range[1])))))) {
        throw new Error(`sourceOwnership 项无效：${file}`);
      }
    }
    const testOwnership = projectJson.testOwnership ?? {};
    if (!testOwnership || typeof testOwnership !== "object" || Array.isArray(testOwnership)) {
      throw new Error("project.json testOwnership 必须为对象");
    }
    for (const [file, record] of Object.entries(testOwnership)) {
      if (!file || file.includes("\\") || file.startsWith("/") || file.split("/").some((part) => !part || part === "." || part === "..") ||
          !record || typeof record !== "object" || Array.isArray(record) || typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256) ||
          (record.baselineBlob !== undefined && (typeof record.baselineBlob !== "string" || !/^[a-f0-9]{40,64}$/.test(record.baselineBlob))) ||
          !Array.isArray(record.claims) || record.claims.some((claim) => !claim || !claim.owner || claim.owner.kind !== "feature" ||
            typeof claim.owner.aspect !== "string" || typeof claim.owner.groupTitle !== "string" || typeof claim.owner.featureId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claim.owner.featureId) ||
            !Array.isArray(claim.tests) || claim.tests.some((test) => !test || typeof test.name !== "string" || !test.name.trim() ||
              (test.title !== undefined && (typeof test.title !== "string" || !test.title.trim() || test.title.length > 48 || !/[\u3400-\u9fff]/.test(test.title))) ||
              ["scenario", "input", "expectedOutput", "evidence"].some((field) => test[field] !== undefined && (typeof test[field] !== "string" || !test[field].trim())) ||
              !Array.isArray(test.ranges) || test.ranges.length === 0 || test.ranges.some((range) => !Array.isArray(range) || range.length !== 2 ||
                !Number.isSafeInteger(range[0]) || !Number.isSafeInteger(range[1])) ||
              (test.sourceRanges !== undefined && (!Array.isArray(test.sourceRanges) || test.sourceRanges.length === 0 || test.sourceRanges.some((range) => !Array.isArray(range) || range.length !== 2 || !Number.isSafeInteger(range[0]) || !Number.isSafeInteger(range[1])))) ||
              (test.declarationHashes !== undefined && (!Array.isArray(test.declarationHashes) || test.declarationHashes.length !== test.ranges.length || test.declarationHashes.some((hash) => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)))) ||
              (test.segmentHashes !== undefined && (!Array.isArray(test.segmentHashes) || test.segmentHashes.length !== (test.sourceRanges?.length || 0) || test.segmentHashes.some((hash) => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))))))) {
        throw new Error(`testOwnership 项无效：${file}`);
      }
    }

    // Build normalized response
    const projectDoc = {
      path: ".Alpha_Workspace/project.json",
      markdown: projectJson.summaryMarkdown || "",
    };
    const seenFeatureIds = new Set();
    const validateFeatureIdentity = (feature, location) => {
      if (!feature || typeof feature.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(feature.id)) {
        throw new Error(`Feature 缺少有效的独立 UUID（${location}）`);
      }
      if (seenFeatureIds.has(feature.id)) throw new Error(`Feature ID 重复：${feature.id}`);
      seenFeatureIds.add(feature.id);
    };
    const environments = projectJson.environments.map((env) => {
      if (!env || typeof env.name !== "string" || !env.name.trim()) throw new Error("environments[] 缺少 name");
      const overview=env.overview;
      if (!overview || typeof overview!=="object" || Array.isArray(overview) ||
          ["dependencies","communication","startup"].some((key)=>typeof overview[key]!=="string") ||
          (overview.description!==undefined && typeof overview.description!=="string")) {
        throw new Error(`environments[].overview 无效（${env.name}）`);
      }
      if (!Array.isArray(env.domains)) throw new Error(`environments[].domains 不是数组（${env.name}）`);
      const execution = normalizeEnvironmentExecution(env.execution, env.name);

      const domains = env.domains.map((domain) => {
        if (!domain || typeof domain.name !== "string" || !domain.name.trim()) throw new Error("domains[] 缺少 name");
        if (typeof domain.introMarkdown !== "string") throw new Error(`domains[].introMarkdown 无效（${domain.name}）`);
        if (!Array.isArray(domain.aspects)) throw new Error(`domains[].aspects 不是数组（${domain.name}）`);
        if (domain.externalInterfaces !== undefined && (!Array.isArray(domain.externalInterfaces) || domain.externalInterfaces.some((feature) => !feature || typeof feature.summary !== "string" || (options.scope !== "catalog" && typeof feature.descriptionMarkdown !== "string") || (options.scope !== "catalog" && feature.isFuture !== undefined && typeof feature.isFuture !== "boolean") || (options.scope !== "catalog" && Object.hasOwn(feature, "state")) || (feature.title !== undefined && (typeof feature.title !== "string" || !feature.title.trim()))))) throw new Error(`domains[].externalInterfaces 无效（${domain.name}）`);
        for (const feature of domain.externalInterfaces || []) validateFeatureIdentity(feature, `${domain.name}/外部接口`);
        if ((domain.externalInterfaces || []).some((feature) => feature.implementation !== undefined && feature.implementation !== null && (!feature.implementation || typeof feature.implementation !== "object" || Array.isArray(feature.implementation) || typeof feature.implementation.path !== "string" || !feature.implementation.path.trim() || feature.implementation.path.startsWith("/") || feature.implementation.path.includes("\\") || feature.implementation.path.includes("\0") || Object.keys(feature.implementation).some((key) => !["path", "line"].includes(key)) || feature.implementation.path.split("/").some((segment) => !segment || segment === "." || segment === "..") || !Number.isSafeInteger(feature.implementation.line) || feature.implementation.line < 1))) throw new Error(`domains[].externalInterfaces implementation 无效（${domain.name}）`);
        if (Object.hasOwn(domain, "interfaces")) throw new Error(`domains[].interfaces 已移除；接口必须位于 Interface Feature Group（${domain.name}）`);

        const catalogStats = (aspectPath, groupTitle, summary) => {
          const index = groupTitle === undefined ? catalogStatsByAspect : catalogStatsByFeature;
          const key = groupTitle === undefined ? aspectPath : JSON.stringify([aspectPath, groupTitle, summary]);
          return [...(index.get(key)?.values() || [])];
        };
        const documents = domain.aspects.map((aspect) => {
          if (!aspect || typeof aspect.aspect !== "string" || !aspect.aspect.trim()) throw new Error("aspects[] 缺少 aspect");
          if (aspect.aspect === "Domain") throw new Error(`Domain 已不是 Aspect；请把外部接口迁移到 domains[].externalInterfaces（${domain.name}）`);
          if (Object.hasOwn(aspect, "id") || Object.hasOwn(aspect, "title")) throw new Error(`aspects[] 不再接受 id/title，请使用 aspect（${aspect.aspect}）`);
          if (!Array.isArray(aspect.featureGroups)) throw new Error(`aspects[].featureGroups 不是数组（${aspect.aspect}）`);
          if (Object.hasOwn(aspect, "implementedInterfaces")) throw new Error(`aspects[].implementedInterfaces 已移除；接口必须位于 Interface Feature Group（${aspect.aspect}）`);
          for (const group of aspect.featureGroups) {
            if (!group || typeof group.title !== "string" || !Array.isArray(group.features)) {
              throw new Error(`Feature Group 无效（${aspect.aspect}）`);
            }
            for (const feature of group.features) validateFeatureIdentity(feature, `${aspect.aspect}/${group.title}`);
            if (options.scope !== "catalog" && group.features.some((feature) => !feature || typeof feature.summary !== "string" || typeof feature.descriptionMarkdown !== "string" ||
              (feature.isFuture !== undefined && typeof feature.isFuture !== "boolean") || Object.hasOwn(feature, "state") ||
              (feature.title !== undefined && (typeof feature.title !== "string" || !feature.title.trim())))) {
              throw new Error(`Feature 字段类型无效（${aspect.aspect}/${group.title}）`);
            }
            if (options.scope !== "catalog" && group.features.some((feature) => feature.implementation !== undefined && feature.implementation !== null &&
              (!feature.implementation || typeof feature.implementation !== "object" || Array.isArray(feature.implementation) ||
                typeof feature.implementation.path !== "string" || !feature.implementation.path.trim() ||
                feature.implementation.path.startsWith("/") || feature.implementation.path.includes("\\") || feature.implementation.path.includes("\0") ||
                Object.keys(feature.implementation).some((key) => !["path", "line"].includes(key)) ||
                feature.implementation.path.split("/").some((segment) => !segment || segment === "." || segment === "..") ||
                !Number.isSafeInteger(feature.implementation.line) || feature.implementation.line < 1))) {
              throw new Error(`Feature implementation 无效（${aspect.aspect}/${group.title}）`);
            }
          }
          const aspectPath = `${env.name}.${domain.name}.${aspect.aspect}`;
          const featureGroups = aspect.featureGroups
            .map((group) => ({
              title: group.title,
              features: group.features.map((feature) => options.scope === "catalog"
                ? { id: feature.id, summary: feature.summary, descriptionMarkdown: "", isFuture: feature.isFuture ?? false,
                    ...(feature.title === undefined ? {} : { title: feature.title }) }
                : { ...feature, isFuture: feature.isFuture ?? false }),
            }));
          const markdown = options.scope === "catalog" ? "" : [
            `# ${aspect.aspect}`,
            ...featureGroups.flatMap((group) => [
              `\n## ${group.title}`,
              ...group.features.flatMap((feature) => [`\n### ${feature.summary}`, feature.descriptionMarkdown]),
            ]),
          ].join("\n");
          return {
            aspect: aspect.aspect,
            path: aspectPath,
            markdown,
            reading: { featureGroups },
            ...(options.scope === "catalog" ? { resolvedImplementationFiles: catalogStats(aspectPath).map((item) => item.path), resolvedImplementationFileStats: catalogStats(aspectPath) } : {}),
          };
        });
        const externalAspectPath = `${env.name}.${domain.name}`;
        return {
          name: domain.name,
          intro: options.scope === "catalog" ? "" : domain.introMarkdown || "",
          externalInterfaces: (domain.externalInterfaces || []).map((feature) => options.scope === "catalog"
            ? { id: feature.id, summary: feature.summary, descriptionMarkdown: "", isFuture: feature.isFuture ?? false,
                ...(feature.title === undefined ? {} : { title: feature.title }) }
            : { ...feature, isFuture: feature.isFuture ?? false }),
          documents,
        };
      });

      return {
        name: env.name,
        file: ".Alpha_Workspace/project.json",
        ...(execution ? { execution } : {}),
        overview: { description: overview.description || "", dependencies: overview.dependencies, communication: overview.communication, startup: overview.startup },
        parts: { domains },
      };
    });

    const model = {
      name: projectJson.name.trim(),
      projectDoc,
      environments,
      projectVersionLabel: typeof projectJson.versionLabel === "string" ? projectJson.versionLabel.trim() : "",
      versionHistory: normalizeVersionHistory(projectJson.versionHistory),
    };
    Object.defineProperty(model, "sourceOwnership", { value: projectJson.sourceOwnership });
    Object.defineProperty(model, "testOwnership", { value: testOwnership });
    return model;
}

module.exports = { EXPECTED_SCHEMA_VERSION, loadWorkspaceDocs };
