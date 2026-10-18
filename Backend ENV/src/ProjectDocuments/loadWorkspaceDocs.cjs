"use strict";
const fs = require("node:fs");
const path = require("node:path");

const EXPECTED_SCHEMA_VERSION = 3;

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

function loadWorkspaceDocs(docsDir, projectOverride) {
    const projectJson = projectOverride === undefined ? readJson(docsDir, "project.json") : projectOverride;
    if (!projectJson || typeof projectJson !== "object" || Array.isArray(projectJson)) {
      throw new Error("project.json 顶层必须为对象");
    }

    // Validate schema version
    if (typeof projectJson.schemaVersion !== "number" || projectJson.schemaVersion !== EXPECTED_SCHEMA_VERSION) {
      throw new Error(`schemaVersion 不匹配：期望 ${EXPECTED_SCHEMA_VERSION}，实际 ${projectJson.schemaVersion}`);
    }

    // Validate required top-level fields
    if (typeof projectJson.name !== "string" || !projectJson.name.trim()) throw new Error("project.json 缺少 name");
    if (typeof projectJson.summaryMarkdown !== "string") throw new Error("project.json 缺少 summaryMarkdown");
    if (projectJson.demoSummaryMarkdown !== undefined && typeof projectJson.demoSummaryMarkdown !== "string") throw new Error("project.json demoSummaryMarkdown 无效");
    if (projectJson.versionLabel !== undefined && typeof projectJson.versionLabel !== "string") throw new Error("project.json versionLabel 无效");
    if (!Array.isArray(projectJson.environments)) throw new Error("project.json 缺少 environments 数组");
    if (!projectJson.sourceOwnership || typeof projectJson.sourceOwnership !== "object" || Array.isArray(projectJson.sourceOwnership)) {
      throw new Error("project.json 缺少 sourceOwnership 对象");
    }
    for (const [file, owners] of Object.entries(projectJson.sourceOwnership)) {
      if (typeof file !== "string" || !Array.isArray(owners) || owners.some((owner) => typeof owner !== "string")) {
        throw new Error(`sourceOwnership 项无效：${file}`);
      }
    }

    // Build normalized response
    const projectDoc = {
      path: ".Alpha_Workspace/project.json",
      markdown: projectJson.summaryMarkdown || "",
      headText: projectJson.summaryMarkdown || "",
    };
    const demoDoc = {
      path: ".Alpha_Workspace/project.json",
      markdown: projectJson.demoSummaryMarkdown || "",
      headText: projectJson.demoSummaryMarkdown || "",
    };

    const environments = projectJson.environments.map((env) => {
      if (!env || typeof env.name !== "string" || !env.name.trim()) throw new Error("environments[] 缺少 name");
      if (env.scope !== undefined && !["main", "demo"].includes(env.scope)) throw new Error(`environments[].scope 无效（${env.name}）`);
      const overview=env.overview;
      if (!overview || typeof overview!=="object" || Array.isArray(overview) ||
          ["dependencies","communication","startup"].some((key)=>typeof overview[key]!=="string") ||
          (overview.description!==undefined && typeof overview.description!=="string")) {
        throw new Error(`environments[].overview 无效（${env.name}）`);
      }
      if (!Array.isArray(env.domains)) throw new Error(`environments[].domains 不是数组（${env.name}）`);

      const domains = env.domains.map((domain) => {
        if (!domain || typeof domain.name !== "string" || !domain.name.trim()) throw new Error("domains[] 缺少 name");
        if (typeof domain.introMarkdown !== "string") throw new Error(`domains[].introMarkdown 无效（${domain.name}）`);
        if (!Array.isArray(domain.aspects)) throw new Error(`domains[].aspects 不是数组（${domain.name}）`);
        if (!Array.isArray(domain.interfaces)) throw new Error(`domains[].interfaces 不是数组（${domain.name}）`);

        const documents = domain.aspects.map((aspect) => {
          if (!aspect || typeof aspect.aspect !== "string" || !aspect.aspect.trim()) throw new Error("aspects[] 缺少 aspect");
          if (Object.hasOwn(aspect, "id") || Object.hasOwn(aspect, "title")) throw new Error(`aspects[] 不再接受 id/title，请使用 aspect（${aspect.aspect}）`);
          if (!Array.isArray(aspect.featureGroups)) throw new Error(`aspects[].featureGroups 不是数组（${aspect.aspect}）`);
          if (!Array.isArray(aspect.implementedInterfaces) || aspect.implementedInterfaces.some((sig) => typeof sig !== "string")) {
            throw new Error(`aspects[].implementedInterfaces 无效（${aspect.aspect}）`);
          }
          for (const group of aspect.featureGroups) {
            if (!group || typeof group.title !== "string" || !Array.isArray(group.features)) {
              throw new Error(`Feature Group 无效（${aspect.aspect}）`);
            }
            if (group.features.some((feature) => !feature || typeof feature.summary !== "string" || typeof feature.descriptionMarkdown !== "string")) {
              throw new Error(`Feature 字段类型无效（${aspect.aspect}/${group.title}）`);
            }
          }
          const markdown = [
            `# ${aspect.aspect}`,
            ...aspect.featureGroups.flatMap((group) => [
              `\n## ${group.title}`,
              ...group.features.flatMap((feature) => [`\n### ${feature.summary}`, feature.descriptionMarkdown]),
            ]),
          ].join("\n");
          return {
            aspect: aspect.aspect,
            path: `${env.name}.${domain.name}.${aspect.aspect}`,
            markdown,
            reading: { featureGroups: aspect.featureGroups },
            implementedInterfaces: aspect.implementedInterfaces,
          };
        });

        const interfaces = domain.interfaces.map((iface) => {
          if (!iface || typeof iface.sig !== "string" || !iface.sig.trim()) throw new Error("interfaces[] 缺少 sig");
          if (typeof iface.markdown !== "string") throw new Error(`interfaces[].markdown 无效（${iface.sig}）`);
          return { sig: iface.sig, markdown: iface.markdown };
        });

        return {
          name: domain.name,
          intro: domain.introMarkdown || "",
          documents,
          interfaces,
        };
      });

      return {
        name: env.name,
        scope: env.scope || "main",
        file: ".Alpha_Workspace/project.json",
        overview: { description: overview.description || "", dependencies: overview.dependencies, communication: overview.communication, startup: overview.startup },
        parts: { overview: { description: overview.description || "", dependencies: overview.dependencies, communication: overview.communication, startup: overview.startup }, domains },
      };
    });

    const model = {
      name: projectJson.name.trim(),
      projectDoc,
      demoDoc,
      environments,
      projectVersionLabel: typeof projectJson.versionLabel === "string" ? projectJson.versionLabel.trim() : "",
    };
    Object.defineProperty(model, "sourceOwnership", { value: projectJson.sourceOwnership });
    return model;
}

module.exports = { loadWorkspaceDocs };
