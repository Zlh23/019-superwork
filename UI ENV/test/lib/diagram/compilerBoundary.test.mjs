import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import path from 'node:path';
const root=fileURLToPath(new URL('../../../src/',import.meta.url));
const files=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(entry=>
 entry.isDirectory()?files(directory+entry.name+'/'):/\.(ts|tsx)$/.test(entry.name)?[directory+entry.name]:[]);
test('UI does not import the Flow compiler runtime; expansion is server-owned',()=>{
 const violations=[];
 const check=(file,spec)=>{
  const pure=new Set(['metrics','palette','domainColors','environmentDisplay']);
  const presentation=spec.includes('Compiler/presentation/');
  if(presentation && !pure.has(path.basename(spec).replace(/\.ts$/,''))) violations.push(file+': '+spec);
  if(spec.startsWith('@backend/Compiler/flow')&&spec!=='@backend/Compiler/flow/flowLayers')violations.push(file+': '+spec);
 };
 for(const file of files(root)){
  const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
  function visit(node){
   if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)){
    const clause=node.importClause;
    const bindings=clause?.namedBindings;
    const onlyTypes=clause?.isTypeOnly||(!clause?.name&&bindings&&ts.isNamedImports(bindings)&&bindings.elements.every(item=>item.isTypeOnly));
    if(!onlyTypes)check(file,node.moduleSpecifier.text);
   }
   if(ts.isCallExpression(node)&&node.arguments.length&&ts.isStringLiteral(node.arguments[0])&&
    ((ts.isIdentifier(node.expression)&&node.expression.text==='require')||node.expression.kind===ts.SyntaxKind.ImportKeyword))check(file,node.arguments[0].text);
   ts.forEachChild(node,visit);
  }
  visit(source);
 }
 assert.deepEqual(violations,[]);
});
