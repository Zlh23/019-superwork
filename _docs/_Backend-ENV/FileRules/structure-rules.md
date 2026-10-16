# 结构与源码规则

实现 Interface：`prepareSourceOwnership()`、`validateDocumentRules()`

实现文件：`Backend ENV/src/FileRules/**`

## 结构唯一性

项目内 Domain 名称保持唯一；接口只能由一个 Aspect 实现，已声明的接口必须能定位到所属 Aspect。接口按完整签名比较，重载接口可由不同 Aspect 分别实现。

## 源码路径与唯一认领

只允许 Aspect 认领本 Environment 的本 Domain 或 shared 下源码，拒绝越界、符号链接与重复认领。

## 缺失源码与真实行数

声明的实现文件必须存在；不存在的路径产生"实现文件不存在"的校验错误，不纳入源码结构输出。真实源码按实际行数统计，零行文件仍计为 0 行。

## 伪代码

```pseudo
prepareSourceOwnership()
  $ 枚举 Environment/src 下的真实源码
  $ 展开 Aspect 的实现文件声明并计算行数
  $ 检查源码路径、存在性及唯一归属

validateDocumentRules()
  $ 检查 Domain 名称及接口实现 Aspect 的唯一性
  $ 合并源码归属诊断
  $ 返回结构文档检查结果

```
