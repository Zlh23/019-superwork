# HTTP 项目与兼容协议入口

实现文件：`Backend ENV/src/Gateway/projectRoute.ts`、`Backend ENV/src/Gateway/projectsRoute.ts`、`Backend ENV/src/Gateway/presentRoute.ts`、`Backend ENV/src/Gateway/server.ts`

Gateway 运行独立 Node HTTP 服务（默认监听 9765），适配项目读取、流程投影、SSE 通知与兼容 Present 请求；UI 仅通过 HTTP 调用。处理器委托 Catalog、Compiler、Projection 与 PresentStore，不保存项目业务状态。
