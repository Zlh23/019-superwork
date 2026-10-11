# Next 框架装配

实现文件：`UI ENV/src/Layout/framework/**`

Layout/framework 实现 Next 页面装配、根 layout 和全局样式。UI ENV/app 仅为工程根路由清单，直接导出对应 Domain 实现；API 导出 Backend 对应处理器，不承载函数体。

## 目录边界

所有实现位于 Domain 自己目录，框架要求不豁免 src 规则。清单必须通过独立薄入口检查。

## 滚动条配色

全局滚动条采用与深色正文协调的低对比灰色：槽为 #15181d、滑块为 #343c46、悬停为 #4b5664。保持12px槽宽，不改变既有滚动占位和布局。
