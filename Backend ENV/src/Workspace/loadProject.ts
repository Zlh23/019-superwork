import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { safeProjectDir } from "./projectPath";
const require = createRequire(import.meta.url);
const { readProject } = require("../ProjectDocuments/readProject.cjs");
const { validateDocumentRules } = require("../FileRules/public.cjs");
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
      const diagnostics=validateDocumentRules(docsDir,{workspace:model});
      return {status:200,body:{version:"Alpha 1.9",name,path:dir,...model,sourceOwnership:model.sourceOwnership,testOwnership:model.testOwnership||{},errors:diagnostics.errors,warnings:diagnostics.warnings}};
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
