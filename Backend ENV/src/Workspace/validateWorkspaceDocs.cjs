"use strict";
const {readProject}=require("../ProjectDocuments/readProject.cjs");
const {validateDocumentRules}=require("../FileRules/public.cjs");
const {withDocumentFiles}=require("../shared/documentFiles.cjs");
function validateWorkspaceDocs(docsDir) {return withDocumentFiles(()=>validateDocumentRules(docsDir,{workspace:readProject(docsDir)}));}
module.exports={validateWorkspaceDocs};
