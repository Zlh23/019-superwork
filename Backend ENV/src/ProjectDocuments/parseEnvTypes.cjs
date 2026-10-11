"use strict";

/**
 * 解析 ENV 的 types.md：按 ## TypeName 切段。
 * `{{Type}}` 在文档里就是 Type 标记位。
 */

function parseEnvTypesMarkdown(source, envName) {
  /** @type {Record<string, { name: string, markdown: string, envName: string }>} */
  const types = Object.create(null);
  const text = String(source || "").replace(/\r\n/g, "\n").trim();
  if (!text) return types;
  const env = String(envName || "").trim();

  const lines = text.split("\n");
  let name = "";
  /** @type {string[]} */
  let body = [];

  function flush() {
    if (!name) return;
    // 去掉段尾空行与 --- 分隔线，避免进悬停层
    while (body.length) {
      const last = String(body[body.length - 1] || "").trim();
      if (!last || /^---+$/.test(last)) {
        body.pop();
        continue;
      }
      break;
    }
    const md = ["## " + name, ...body].join("\n").trim();
    types[name] = { name, markdown: md, envName: env };
    name = "";
    body = [];
  }

  for (const line of lines) {
    const m = line.match(/^##\s+([A-Za-z_][\w]*)\s*$/);
    if (m) {
      flush();
      name = m[1];
      continue;
    }
    if (name) body.push(line);
  }
  flush();
  return types;
}

module.exports = {
  parseEnvTypesMarkdown,
};
