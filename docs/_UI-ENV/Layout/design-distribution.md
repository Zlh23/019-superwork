# 内部设计分布

实现文件：`UI ENV/src/Layout/components/DomainDesignDistribution.tsx`

## 简要描述

作为 Domain 内与“概览”“内部设计正文”同级的独立纵向区域，用双层比例图说明内部设计与源码的关系。它不得嵌入概览正文或概览四段 Type。统计只来自 Backend 解析后的 `resolvedImplementationFileStats`。

## 后缀筛选

统计区顶部展示当前 Domain 内部设计源码出现的全部文件后缀，并支持独立多选。首次进入时默认全选；取消某个后缀后，该后缀文件同时退出内圆行数和外弧文件数统计。重新选择后立即恢复。没有后缀的文件统一显示为“无后缀”。筛选只影响当前统计投影，不修改源码归属、文档内容或其他 Domain 的选择。

## 比例契约

- 内圆扇区角度按各内部设计认领源码的总行数比例分配。
- 外层独立圆弧按各内部设计认领源码文件数比例分配；弧度不可因对齐或避让被裁剪。
- 外弧中心与同色内圆扇区中心对齐；冲突时移到更外同心半径，不缩短或覆盖。
- 总量为零使用空态，不伪造比例。

## 内部文档配色

固定顺序为 `#38bdf8`、`#a78bfa`、`#34d399`、`#f59e0b`、`#fb7185`、`#22d3ee`、`#c084fc`、`#84cc16`、`#f97316`、`#60a5fa`、`#e879f9`、`#2dd4bf`。每个 Domain 按 `domain.documents` 稳定顺序从第一色开始；统计图、图例和内部设计页签共享颜色。

## 伪代码

```pseudo
renderDesignDistribution()
  $ 枚举全部源码后缀，维护本 Domain 的多选筛选状态 : DomainDesignDistribution.tsx
  $ 仅汇总已选后缀下每份内部设计的源码总行数与文件数 : DomainDesignDistribution.tsx
  $ 内圆按行数比例，外弧按文件数比例，并对齐各自中心 : DomainDesignDistribution.tsx
```
