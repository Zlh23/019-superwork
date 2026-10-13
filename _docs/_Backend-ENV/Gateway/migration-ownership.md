# HTTP 服务入口

实现文件：`Backend ENV/src/Gateway/server.ts`

Gateway 运行独立 Node HTTP 服务（默认监听 9765），挂载项目读取、流程投影、SSE 通知、MCP 与批注路由；UI 仅通过 HTTP 调用。服务只负责路由和协议适配，不保存项目业务状态。
