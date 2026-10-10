# 项目发现

实现 Interface：`listProjects()`

实现文件：`Backend ENV/src/Catalog/projectDiscovery.ts`、`Backend ENV/src/Catalog/projectsRoute.ts`

## 简要描述

Catalog 从 Domain 提供的固定 projects 根目录发现可打开的项目。目录枚举只产生项目名称，不读取项目正文，也不把主机路径交给 UI。

## 输入与结果

输入是固定的 projects 根目录。只有直接子目录且包含 `docs/__Project.md` 的目录才是项目；隐藏目录与普通文件不进入结果。结果按名称稳定排序，使选择器在重复加载时保持一致。

## 失败边界

目录读取失败由 API 转成带 `projects: []` 的可见错误。单纯不存在 `docs/__Project.md` 只表示该目录不是项目，不是编译错误。

## 伪代码

```pseudo
listProjects()
  $ 读取 projects 根目录的直接子目录 : projectDiscovery.ts
  $ 丢弃隐藏目录和缺少 docs/__Project.md 的目录 : projectDiscovery.ts
  $ 按 locale 排序目录名；枚举失败时保留 error : projectDiscovery.ts
  $ 组装 ProjectCatalog : projectDiscovery.ts
  App.out ProjectCatalog : projectsRoute.ts
```
