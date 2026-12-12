# 开发约定

- plugins/* 每包独立构建、测试和发版。scripts 只做工程管理。用 pnpm create-plugin <slug> 创建，运行 pnpm install，提交锁文件。出现真实共用需求后再引入依赖或共享抽象。
- 先查 [目标版本源码](docs/research.md)。不确定的接口必须核实，禁止虚构 API、DOM 注入、修改官方安装或绕过授权。Host 与 Client 的版本适配留在入口和 projection。所有监听、定时器和请求随上下文释放。
- TypeScript strict，外部输入从 unknown 校验，禁止任意类型逃逸。避免无关重构。公开行为变化必须有对应测试、Changeset、中英文文档和 pnpm catalog 更新。
- 提交前 pnpm format 和 pnpm check。改动宿主集成还需 [隔离 profile 测试](docs/development.md)。禁止删除有效测试来过关、伪造结果或声称未测兼容。
- 不提交凭据、聊天、记忆、日志或真实模型样本。按项目隔离，最小权限。引入第三方代码前核验许可证与分发条件，保留声明。
- 每包独立语义化版本，由 Changesets 维护。没有明确授权不得扩大权限、公开仓库或发布。参阅[发布流程](docs/releasing.md)和[进度](docs/progress.md)。
