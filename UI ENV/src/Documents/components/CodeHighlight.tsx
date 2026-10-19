"use client";

import { useEffect, useState } from "react";
import type { ThemedToken } from "shiki/types";
import type { ThemeRegistrationRaw } from "@shikijs/types";

export type HighlightedSourceToken = { text: string; color?: string };
export type HighlightedSourceLine = HighlightedSourceToken[];

const languageByExtension: Record<string, string> = {
  ts: "typescript", mts: "typescript", cts: "typescript", js: "javascript", mjs: "javascript", cjs: "javascript",
  tsx: "tsx", jsx: "jsx", json: "json", jsonc: "jsonc", css: "css", scss: "scss", less: "less",
  html: "html", htm: "html", md: "markdown", markdown: "markdown", yml: "yaml", yaml: "yaml",
  sh: "bash", bash: "bash", zsh: "bash", py: "python", go: "go", rs: "rust", sql: "sql",
  xml: "xml", svg: "xml", c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp",
  java: "java", kt: "kotlin", kts: "kotlin", toml: "toml", ps1: "powershell", dockerfile: "dockerfile",
};

const languageLoaders = {
  typescript: () => import("@shikijs/langs/typescript"),
  javascript: () => import("@shikijs/langs/javascript"),
  tsx: () => import("@shikijs/langs/tsx"),
  jsx: () => import("@shikijs/langs/jsx"),
  json: () => import("@shikijs/langs/json"),
  jsonc: () => import("@shikijs/langs/jsonc"),
  css: () => import("@shikijs/langs/css"),
  scss: () => import("@shikijs/langs/scss"),
  less: () => import("@shikijs/langs/less"),
  html: () => import("@shikijs/langs/html"),
  markdown: () => import("@shikijs/langs/markdown"),
  yaml: () => import("@shikijs/langs/yaml"),
  bash: () => import("@shikijs/langs/bash"),
  python: () => import("@shikijs/langs/python"),
  go: () => import("@shikijs/langs/go"),
  rust: () => import("@shikijs/langs/rust"),
  sql: () => import("@shikijs/langs/sql"),
  xml: () => import("@shikijs/langs/xml"),
  c: () => import("@shikijs/langs/c"),
  cpp: () => import("@shikijs/langs/cpp"),
  java: () => import("@shikijs/langs/java"),
  kotlin: () => import("@shikijs/langs/kotlin"),
  toml: () => import("@shikijs/langs/toml"),
  powershell: () => import("@shikijs/langs/powershell"),
  dockerfile: () => import("@shikijs/langs/dockerfile"),
} as const;

type HighlightLanguage = keyof typeof languageLoaders;
const CODE_THEME = "jetbrains-darcula" as const;
const jetBrainsDarcula: ThemeRegistrationRaw = {
  name: CODE_THEME,
  type: "dark",
  colors: {
    "editor.background": "#2B2B2B",
    "editor.foreground": "#A9B7C6",
  },
  settings: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#808080", fontStyle: "italic" } },
    { scope: ["keyword", "keyword.control", "storage", "storage.type", "storage.modifier"], settings: { foreground: "#CC7832" } },
    { scope: ["string", "punctuation.definition.string"], settings: { foreground: "#6A8759" } },
    { scope: ["constant.numeric", "constant.language"], settings: { foreground: "#6897BB" } },
    { scope: ["entity.name.function", "support.function", "meta.function-call"], settings: { foreground: "#FFC66D" } },
    { scope: ["entity.name.type", "entity.name.class", "support.type", "support.class"], settings: { foreground: "#9876AA" } },
    { scope: ["entity.name.tag", "entity.other.attribute-name"], settings: { foreground: "#E8BF6A" } },
    { scope: ["variable", "variable.other", "meta.definition.variable.name"], settings: { foreground: "#A9B7C6" } },
    { scope: ["constant", "constant.other"], settings: { foreground: "#9876AA" } },
    { scope: ["punctuation", "keyword.operator"], settings: { foreground: "#A9B7C6" } },
  ],
};
type CodeHighlighter = { codeToTokens(content: string, options: { lang: HighlightLanguage; theme: typeof CODE_THEME }): { tokens: ThemedToken[][] } };
type CodeHighlighterFactory = (language: HighlightLanguage) => Promise<CodeHighlighter>;
let highlighterFactoryPromise: Promise<CodeHighlighterFactory> | undefined;
const highlighters = new Map<HighlightLanguage, Promise<CodeHighlighter>>();
const resultCache = new Map<string, HighlightedSourceLine[]>();

async function createCodeHighlighterFactory(): Promise<CodeHighlighterFactory> {
  const [{ createBundledHighlighter }, { createJavaScriptRegexEngine }] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
  ]);
  const createHighlighter = createBundledHighlighter({
    langs: languageLoaders,
    themes: { [CODE_THEME]: jetBrainsDarcula },
    engine: () => createJavaScriptRegexEngine(),
  });
  return language => createHighlighter({ langs: [language], themes: [CODE_THEME], warnings: false });
}

function getCodeHighlighter(language: HighlightLanguage) {
  let highlighter = highlighters.get(language);
  if (!highlighter) {
    highlighterFactoryPromise ??= createCodeHighlighterFactory();
    highlighter = highlighterFactoryPromise.then(factory => factory(language));
    highlighters.set(language, highlighter);
  }
  return highlighter;
}

export function languageForPath(filePath: string): HighlightLanguage | undefined {
  const extension = filePath.split("/").pop()?.split(".").pop()?.toLowerCase() || "";
  return languageByExtension[extension] as HighlightLanguage | undefined;
}

function plainLines(content: string): HighlightedSourceLine[] {
  return content.split("\n").map(line => [{ text: line || " " }]);
}

function tokensToLines(tokens: ThemedToken[][]): HighlightedSourceLine[] {
  return tokens.map(line => line.length
    ? line.map(token => ({ text: token.content, color: token.color }))
    : [{ text: " " }]);
}

export async function highlightSource(content: string, filePath: string): Promise<HighlightedSourceLine[]> {
  const language = languageForPath(filePath);
  if (!language) return plainLines(content);
  const key = `${language}\0${content}`;
  const cached = resultCache.get(key);
  if (cached) {
    resultCache.delete(key);
    resultCache.set(key, cached);
    return cached;
  }
  try {
    const highlighter = await getCodeHighlighter(language);
    const result = await highlighter.codeToTokens(content, { lang: language, theme: CODE_THEME });
    const lines = tokensToLines(result.tokens);
    if (content.length <= 100_000) {
      resultCache.set(key, lines);
      if (resultCache.size > 8) resultCache.delete(resultCache.keys().next().value!);
    }
    return lines;
  } catch {
    return plainLines(content);
  }
}

export function useSourceHighlight(content: string, filePath: string, enabled = true) {
  const [result, setResult] = useState<{ key: string; lines: HighlightedSourceLine[] }>({ key: "", lines: [] });
  const key = `${filePath}\0${content}`;
  useEffect(() => {
    if (!enabled || !filePath) return;
    let cancelled = false;
    void highlightSource(content, filePath).then(lines => {
      if (!cancelled) setResult({ key, lines });
    });
    return () => { cancelled = true; };
  }, [content, filePath, key, enabled]);
  return result.key === key ? result.lines : [];
}

export function SourceTokens({ tokens }: { tokens: HighlightedSourceLine }) {
  return <>{tokens.map((token, index) => <span key={index} style={token.color ? { color: token.color } : undefined}>{token.text}</span>)}</>;
}
