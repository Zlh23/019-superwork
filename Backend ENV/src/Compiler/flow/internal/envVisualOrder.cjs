"use strict";

/**
 * 时序图 Environment 从左到右的阅读顺序：UI → Backend → Agent。
 * Human 仍由调用方单独置左；未知 ENV 保持相对声明序，排在已知族之后。
 */

function envVisualRank(envName) {
  const name = String(envName || "");
  if (/UI/i.test(name)) return 0;
  if (/Backend|Server/i.test(name)) return 1;
  if (/Agent/i.test(name)) return 2;
  return 100;
}

function sortEnvsForSequence(envs) {
  return (envs || [])
    .map((env, index) => ({ env, index }))
    .sort((a, b) => {
      const ra = envVisualRank(a.env && a.env.name);
      const rb = envVisualRank(b.env && b.env.name);
      return ra - rb || a.index - b.index;
    })
    .map((item) => item.env);
}

function sortEnvNamesForSequence(envNames) {
  return (envNames || [])
    .map((name, index) => ({ name, index }))
    .sort((a, b) => {
      const ra = envVisualRank(a.name);
      const rb = envVisualRank(b.name);
      return ra - rb || a.index - b.index;
    })
    .map((item) => item.name);
}

module.exports = {
  envVisualRank,
  sortEnvsForSequence,
  sortEnvNamesForSequence,
};
