# DSH 0.3.0-rc.2 · 2026-12-14

本机桌面版 app.asar 根目录及 dsh 子目录的 package.json 均为 0.3.0-rc.2。直接对照随包发布的源码。两个插件的 engines.dsh 逐一列出该版本和 0.2.2-rc.5。未声明中间版本，也不使用豁免。

- dsh-host-webserver/src/index.ts 的 WebRoute 在 handler 第三个参数提供 PeerScope。监工路由声明 auth 为 required，缺少有效 peer 时拒绝请求，失效时取消在途调用。0.2.2-rc.5 仍使用 connection.requestRejection。
- dsh-client-ui-conversation/src/client/skeleton 的 ConversationContent.tsx、InputBar.module.css 和 ConversationRoot.module.css 显示，input.dock 与输入框共用父容器。监工外层使用同一侧边留白，内层跟随卡片最大宽度并居中，以适配用户宽度及侧栏。InputBar 的发送按钮标记、语言键和输入框选择器仍可用。
- dsh-session/src/store.ts 移除了 sessions.create。隔离测试会话使用两版都有的 agents.create。会话接力沿用 sessionController 和 sessions.flush，通过接力集成测试核对旧目标暂停、新目标接收及去重。

## DSH 0.2.2-rc.5 · 2026-12-12

Windows x64 本机 Electron app.asar 的两个 manifest 均为 0.2.2-rc.5。桌面附带 CLI，未注册到 PATH。原环境 Node 22.12.0、pnpm 10.0.0，桌面 runtime 清单为 24.21.0、11.28.5。CLI 要求 Node >=24.9。验证固定在 [dsh-v0.2.2-rc.5](https://github.com/deepseek-ai/deepseek-harness/tree/9c2670d3bce5275e0d1610272958121af87787bb)，不按 main 的 alpha 接口开发。

- [官方插件文档及模板](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.2-rc.5/packages/preset/agent-preset/skills/dsh-doc) 规定 bundle patch、资源导出、Client 工厂、配置与生命周期。esbuild 输出 Host ESM 与 DSH 工厂里的 CommonJS，React 由页面提供，插件不打包第二份。Cordis effect 托管路由和取消信号，slots.inject 管理插槽。
- DSH 0.2.2-rc.5 的 `dsh-client-ui-settings/src/client/contract/slots.ts` 定义 `settings.section`。对照 `dsh-client-ui-settings-general/src/client/index.ts` 注册根级页面并绑定本地化标题。会话插槽只放紧凑操作和原生 dialog。设置通过同一个受鉴权的 POST 接口保存，读取和修改配置不需要打开会话。会话记忆仍要求有效会话。
- [输入契约](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/contract) 的 SessionStandardProps 暴露 useInput 和 inputActions。ComposerKeyboard 是内部接口。命令 claim 仅处理匹配命令，未找到通用可取消的发送前钩子。实测新会话 hero 布局不显示 composer.dock，改用 [conversation.input.dock](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx) 和 insertText 的 draftRev 校验。开发版通过同一文件中的 conversation.hero.frame 在 React 捕获阶段识别原生输入框的 Enter 和发送按钮。依据该版本的 ComposerContentEditable、InputBar、语言键和 input/editor/keymap.ts，排除输入法选词、换行及其他按钮。无文档级监听和 DOM 注入。inputActions.submit() 默认排队。此方案依赖当前组件结构，无法覆盖其他插件直接提交或所有原生输入类型。
- [Commands](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/interaction/commands/src/index.ts) 即便 recordInput 为 false 仍会记录结果。采用 [open-in-app](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/host/open-in-app/src/index.ts) 的 webServer.register + connection.requestRejection，限制同源 JSON 和大小，使用 Host 真实会话确定目录。
- [工作目录投影](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/session/working-directory/src/index.ts) 和 [模型选择](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/core/agent/src/model-selection.ts) 示范 sessionProjections.register、stateOf 与事件回放。监工跳过废弃的 snapshotEvents，限制历史长度。参考 [辅助模型调用](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/session/session-title-llm/src/index.ts) 和 [流协议](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.2-rc.5/packages/llm/llm/src/types.ts)，仅消费完整文本块。配置通过 Host apply 参数与会话控件传入，不改写 profile。
- [seven282](https://github.com/seven282/oss-prompt-optimizer) 与 [Y1X1n](https://github.com/Y1X1n/dsh-prompt-optimizer) 均有 rc.5 说明，参考服务解析和草稿撤销思路。[douglarek](https://github.com/douglarek/dsh-memory) 可参考跨会话记忆分层，未验证该包在 rc.5 的运行情况。三个项目均可访问且标注 MIT。没有复制代码或引入这些包。运行时 Zod 使用 MIT，npm 包独立安装依赖，GitHub ZIP 将 Zod 编入 Host 并附带 LICENSE.zod。

## 会话接力

对照上述 rc.5 安装包中的 dsh-goal/src/index.ts、dsh-goal-round-driver/src/index.ts、dsh-session/src/index.ts 和 dsh-api-session-controller/src/commands.ts。concludeTurn 只终止当前回合。idle 后 active 且 armed 的 Goal 仍会请求下一轮。工具以旧会话自己的 Agent 身份按 id 和 revision 暂停，等待 sessions.flush，并复查状态。新会话 prompt 返回 accepted 后再按剩余预算创建目标。派发不确定时以同一个 requestId 核对目标的入队和消息事件，避免凭工作目录中的文本重发。核对回执和可选转录沿用该版本的 snapshotEvents，后续升级需要复查。

[上游交接插件](https://github.com/BlueOcean3214/dsh-handoff-session) 0.9.4，MIT，Copyright (c) 2026 Santuo。本地安装的 index.js SHA-256 为 b00e587bf38432bba4c54273d4a19f440400c2609f3e52cb7d06b53005ad8b1a。material.js 复用并调整其格式化、压力策略、子任务和预设辅助函数，保留许可证。传输流程、插件入口、投影与客户端独立实现。Host 内联 Zod 4.3.6 及其 MIT 声明见包内 LICENSE。
