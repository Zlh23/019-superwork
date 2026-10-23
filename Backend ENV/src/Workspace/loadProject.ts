import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { safeProjectDir } from "./projectPath";
const require = createRequire(import.meta.url);
const { readProject } = require("../ProjectDocuments/readProject.cjs");
const { validateDocumentRulesForTarget } = require("../FileRules/public.cjs");
const { withDocumentFiles } = require("../shared/documentFiles.cjs");
export type ProjectResult = {status:number;body:Record<string,unknown>};
export function loadProject(name:string):ProjectResult {
  return withDocumentFiles(()=>{
    const dir=safeProjectDir(name);
    if(!dir)return {status:400,body:{error:"非法项目名"}};
    const docsDir=path.join(dir,".Alpha_Workspace");
    if(!fs.existsSync(path.join(docsDir,"project.json")))return {status:404,body:{error:"没有 .Alpha_Workspace/project.json"}};
    try {
      const model=readProject(docsDir);
      const mainDiagnostics=validateDocumentRulesForTarget(docsDir,{workspace:model,target:"main"});
      const demoDiagnostics=validateDocumentRulesForTarget(docsDir,{workspace:model,target:"demo"});
      const diagnosticsByTarget={main:mainDiagnostics,demo:demoDiagnostics};
      // Source and test ownership validation enriches the loaded document model
      // with resolved file lists and line statistics. Clone only after both
      // scopes have been resolved so the API response includes that data.
      const responseModel=structuredClone(model);
      for (const environment of responseModel.environments) {
        const execution = environment.execution as Record<string, unknown> | undefined;
        for (const stage of ["build", "install", "start", "versionCheck", "devStart"]) {
          const configured = execution?.[stage] as { script?: unknown; scriptHash?: unknown } | undefined;
          if (configured && typeof configured.script === "string") configured.scriptHash = createHash("sha256").update(configured.script, "utf8").digest("hex");
        }
      }
      return {status:200,body:{version:"Alpha 1.10.000",name,path:dir,...responseModel,sourceOwnership:model.sourceOwnership,testOwnership:model.testOwnership||{},errors:mainDiagnostics.errors,warnings:mainDiagnostics.warnings,diagnosticsByTarget}};
    } catch(error) {return {status:422,body:{error:error instanceof Error ? error.message : "项目读取失败"}};}
  });
}
export function normalizeValidationOutcome(status:number,errors:string[],warnings:string[]) {
  const uniqueErrors = [...new Set(errors)];
  const errorSet = new Set(uniqueErrors);
  const uniqueWarnings = [...new Set(warnings)].filter(text => !errorSet.has(text));
  return {ok:status === 200 && uniqueErrors.length === 0,errors:uniqueErrors,warnings:uniqueWarnings};
}
export function validateProject(name:string) {
  const result=loadProject(name);
  return normalizeValidationOutcome(
    result.status,
    Array.isArray(result.body.errors) ? result.body.errors as string[] : [String(result.body.error || "项目无法读取")],
    Array.isArray(result.body.warnings) ? result.body.warnings as string[] : [],
  );
}
