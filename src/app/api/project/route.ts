import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { parse } from "@/lib/flow/parse";
import { safeProjectDir } from "@/lib/projects";

const require = createRequire(import.meta.url);
const { loadProjectSource } = require("@/lib/loadProjectSource.cjs") as {
  loadProjectSource: (docsDir: string) => string;
};
const { loadWorkspaceDocs } = require("@/lib/docs/loadWorkspaceDocs.cjs") as {
  loadWorkspaceDocs: (docsDir: string) => {
    projectDoc: {
      path: string;
      markdown: string;
      headText: string;
      phases: { title: string; body: string }[];
    };
    environments: {
      name: string;
      file: string;
      markdown: string;
      parts: unknown;
      error?: string;
    }[];
  };
};
const { validateWorkspaceDocs } = require("@/lib/docs/validateWorkspaceDocs.cjs") as {
  validateWorkspaceDocs: (docsDir: string) => {
    ok: boolean;
    errors: string[];
    warnings: string[];
  };
};

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name") || "";
  const dir = safeProjectDir(name);
  if (!dir) {
    return NextResponse.json({ error: "非法项目名" }, { status: 400 });
  }
  const docsDir = path.join(dir, "docs");
  const projectPath = path.join(docsDir, "__Project.md");
  if (!fs.existsSync(projectPath)) {
    return NextResponse.json(
      {
        error: "没有 docs/__Project.md",
        name,
        hasFlow: false,
        warnings: [],
        source: "",
        ir: null,
        projectDoc: null,
        environments: [],
      },
      { status: 404 },
    );
  }
  let source: string;
  let workspace;
  try {
    source = loadProjectSource(docsDir);
    workspace = loadWorkspaceDocs(docsDir);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : String(err),
        name,
        hasFlow: false,
        warnings: [],
        source: "",
        ir: null,
        projectDoc: null,
        environments: [],
      },
      { status: 400 },
    );
  }
  const ir = parse(source);
  const docCheck = validateWorkspaceDocs(docsDir);
  const warnings = [
    ...(ir.warnings || []),
    ...docCheck.errors.map((e) => `docs: ${e}`),
    ...docCheck.warnings.map((w) => `docs: ${w}`),
  ];
  return NextResponse.json({
    name,
    path: projectPath,
    source,
    hasFlow: ir.hasFlow,
    warnings,
    ir,
    projectDoc: workspace.projectDoc,
    environments: workspace.environments,
  });
}
