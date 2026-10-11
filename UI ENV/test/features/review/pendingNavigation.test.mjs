import test from "node:test";
import assert from "node:assert/strict";
import {resolvePendingNavigation,matchesPendingLocation} from "../../../src/Review/pendingNavigation.ts";
import {normalizeReviewDomain} from "../../../src/Context/legacyNavigation.ts";
const project={environments:[{name:"UI ENV",parts:{domains:[{name:"Review",documents:[{id:"notifications",path:"_UI-ENV/Review/notification-surface.md"}]}]}}]};
test("Pending 文件揭示只请求文档位置，不推断业务 Stage",()=>{
 assert.deepEqual(resolvePendingNavigation(project,{kind:"document",name:"",file:"_UI-ENV/Review/notification-surface.md",markdown:"说明"}),{focus:{envName:"UI ENV",domain:"Review",internalFile:"__document__:notifications"},stage:undefined});
});
test("Pending Stage 携带真实 Stage，Project 文件不伪造 Domain",()=>{
 assert.deepEqual(resolvePendingNavigation(project,{kind:"stage",name:"Idle",file:"__Project.md",markdown:"说明"}),{focus:null,stage:"Idle"});
});
test("历史 UI Domain 映射不修改 Backend Annotation 身份",()=>{
 assert.equal(normalizeReviewDomain("Floating","UI ENV"),"Floating");
 assert.equal(normalizeReviewDomain("Annotation","UI"),"Review");
 assert.equal(normalizeReviewDomain("Annotation","Backend ENV"),"Annotation");
});

test("Pending 高亮匹配状态或完整文档身份，不认相邻同文案区域",()=>{
 const target={focus:{envName:"UI ENV",domain:"Review",internalFile:"__document__:notifications"}};
 assert.equal(matchesPendingLocation({envName:"UI ENV",domain:"Review",internalFile:"__document__:notifications"},target),true);
 assert.equal(matchesPendingLocation({envName:"UI ENV",domain:"Context",internalFile:"__document__:notifications"},target),false);
 assert.equal(matchesPendingLocation({stage:"Plan"},{focus:null,stage:"Idle"}),false);
 assert.equal(matchesPendingLocation({stage:"Idle"},{focus:null,stage:"Idle"}),true);
 assert.equal(matchesPendingLocation({}, {focus:null}),false);
});

test("Pending内部文件使用快照归属，不依赖Environment目录名",()=>{
 const custom={environments:[{name:"展示空间",file:"arbitrary/env.md",parts:{domains:[{name:"阅读",documents:[{id:"draft",path:"custom/location/design.md"}]}]}}]};
 assert.deepEqual(resolvePendingNavigation(custom,{kind:"document",name:"",file:"custom/location/design.md",markdown:""}),{focus:{envName:"展示空间",domain:"阅读",internalFile:"__document__:draft"},stage:undefined});
 const duplicate={environments:[...custom.environments,...custom.environments]};
 assert.deepEqual(resolvePendingNavigation(duplicate,{kind:"document",name:"",file:"custom/location/design.md",markdown:""}),{focus:null});
});
