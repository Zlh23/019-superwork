"use strict";
const fs = require("node:fs");
const path = require("node:path");

const EXPECTED_SCHEMA_VERSION = 1;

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

function loadWorkspaceDocs(docsDir) {
    const projectJson = readJson(docsDir, "project.json");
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
      path: "_docs/project.json",
      markdown: projectJson.summaryMarkdown || "",
      headText: projectJson.summaryMarkdown || "",
    };

    const environments = projectJson.environments.map((env) => {
      if (!env || typeof env.name !== "string" || !env.name.trim()) throw new Error("environments[] 缺少 name");
      if (typeof env.introMarkdown !== "string") throw new Error(`environments[].introMarkdown 无效（${env.name}）`);
      if (!Array.isArray(env.domains)) throw new Error(`environments[].domains 不是数组（${env.name}）`);

      const domains = env.domains.map((domain) => {
        if (!domain || typeof domain.name !== "string" || !domain.name.trim()) throw new Error("domains[] 缺少 name");
        if (typeof domain.introMarkdown !== "string") throw new Error(`domains[].introMarkdown 无效（${domain.name}）`);
        if (!Array.isArray(domain.aspects)) throw new Error(`domains[].aspects 不是数组（${domain.name}）`);
        if (!Array.isArray(domain.interfaces)) throw new Error(`domains[].interfaces 不是数组（${domain.name}）`);

        const documents = domain.aspects.map((aspect) => {
          if (!aspect || typeof aspect.id !== "string" || !aspect.id.trim()) throw new Error("aspects[] 缺少 id");
          if (typeof aspect.title !== "string" || !aspect.title.trim()) throw new Error(`aspects[].title 无效（${aspect.id}）`);
          if (!Array.isArray(aspect.featureGroups)) throw new Error(`aspects[].featureGroups 不是数组（${aspect.id}）`);
          if (!Array.isArray(aspect.implementedInterfaces) || aspect.implementedInterfaces.some((sig) => typeof sig !== "string")) {
            throw new Error(`aspects[].implementedInterfaces 无效（${aspect.id}）`);
          }
          for (const group of aspect.featureGroups) {
            if (!group || typeof group.title !== "string" || !group.title.trim() || !Array.isArray(group.features) || group.features.some((feature) => typeof feature !== "string")) {
              throw new Error(`Feature Group 无效（${aspect.id}）`);
            }
          }
          const markdown = [
            `# ${aspect.title}`,
            ...aspect.featureGroups.flatMap((group) => [`\n## ${group.title}`, ...group.features.map((feature) => `- ${feature}`)]),
          ].join("\n");
          return {
            id: aspect.id,
            title: aspect.title,
            path: "_docs/project.json",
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
        file: "_docs/project.json",
        markdown: env.introMarkdown,
        parts: { intro: env.introMarkdown || "", domains },
      };
    });

    const model = { projectDoc, environments };
    Object.defineProperty(model, "sourceOwnership", { value: projectJson.sourceOwnership });
    return model;
}

module.exports = { loadWorkspaceDocs };
