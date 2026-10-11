# 目录配置与公共出口

实现文件：`Backend ENV/src/Catalog/projects.ts`、`Backend ENV/src/Catalog/catalogRoot.ts`

项目根目录由 catalogRoot.ts 按模块位置确定；projects.ts 只重新导出目录发现和路径验证能力，不复制算法。

## 归属边界

公开导出与框架位置不构成新的公开 Interface。内部算法的设计与源码认领保持独立，Domain 主文件仅链接内部设计。
