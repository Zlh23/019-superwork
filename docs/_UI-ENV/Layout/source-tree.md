# 源码树

实现文件：`UI ENV/src/Layout/components/SourceTree.tsx`

## 简要描述

把当前内部设计认领的源码投影为可折叠目录树。它只负责路径层级、文件顺序、行数和相对体量，不负责 Interface 选择或伪代码。

## 排列契约

- 连续且只有一个子目录、当前层没有文件时，目录名压缩成 `a/b/c`。
- 同层目录按全部后代源码总行数降序；同层文件按自身行数降序；行数相同按名称稳定排序。
- 文件叶子的背景柱以当前设计中最大文件为 100%，不是占总行数的百分比。
- 文件编号来自 Backend 返回的稳定源码顺序；折叠目录不得改变编号。

## 伪代码

```pseudo
renderSourceTree()
  $ 从 resolvedImplementationFileStats 建树、累计目录行数 : SourceTree.tsx
  $ 压缩单分支目录，按行数排序目录和文件 : SourceTree.tsx
  $ 文件叶子显示编号、文件名、行数和相对最大值背景柱 : SourceTree.tsx
```
