# 会话接力

[English](README.md) · DSH 0.3.0-rc.2 / 0.2.2-rc.5 · 实验版 · 尚未发布到 npm

使用 DSH 0.3.0-rc.2 时先卸载旧版 0.1.0 会话接力，再安装新版 TGZ。继续停用原交接插件。

长任务接近上下文限制时，把进展、约束和下一步交给新会话。旧会话的 Goal 会在任务派发前暂停，防止完成当前回合后又自动开工。

## 安装

[0.1.1-preview.0 · TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.zip)

1. 在 DSH 的插件管理中停用或移除旧版 `dsh-handoff-session`，重启 DSH。两个插件都注册 `session_handoff`，请只启用一个。已经在并行工作的旧会话不会因安装自动停止，先在对应旧会话用 `/goal` 检查状态，确认后可执行 `/goal pause`。
2. 打开「插件 → 添加插件」，在包名框粘贴本地 `.tgz` 文件的完整路径。如果从源码安装，先用 Node 24.24.0 和 pnpm 10.34.10 在仓库根执行 `pnpm install --frozen-lockfile`、`pnpm build`，再添加 `plugins/dsh-session-relay` 目录并保留它。独立插件目录也能用 pnpm install、pnpm build、npm pack 构建。
3. 重新加载客户端，选择模型并发送一条普通消息。已有会话的输入框下方会出现「会话接力」。

## 交接一次

在已有任务中点「会话接力」，查看上下文、累计轮次和步骤。选择下个会话模式，修改请求，例如“请在当前测试跑完后调用 session_handoff，保留失败用例和复现命令”。点「只填入草稿」可先检查内容，点「发送交接请求」会发给当前模型。请先处理已有草稿，等待当前回合结束。模型需要支持工具调用，收到请求后由模型选择安全检查点。

成功后默认打开接力会话。回到旧会话可以再次打开目标。上下文显示「—」代表宿主尚未提供完整用量。设置 → 会话接力可修改此设备的默认交接请求和自动切换偏好。

## 运行规则与故障恢复

- 默认在 20 轮、500 步或上下文达到 60% 时建议交接。达到阈值后模型可能自行调用工具。桌面侧的自动切换选项只控制跳转。
- 先写交接文档，按 Goal ID 和修订号暂停旧目标，等待 DSH 确认保存。目标收到任务后，若旧目标在自动执行、还有轮数且目标会话没有自己的 Goal，才在新会话按原目标和剩余轮数创建一个新 Goal。已暂停、阻塞、完成或用尽预算的目标不会自动启动。仅迁移目标文本和剩余轮数，目标 ID 会变化。
- 同一源会话重复调用会核对原接收方。插件按 profile 保存派发记录，重启后不会仅凭工作目录里的 Markdown 判断已送达。创建失败或部分完成可能留下空会话和交接文件。
- 「待核对」表示工具没有返回确认。检查工具结果中的会话和文档，分别用 `/goal` 核对两侧。若新会话已收到任务，请只在那里继续。若确实没有收到，可在指定新会话手动要求阅读该文档并接手。只有核实新会话没有运行，且决定放弃新会话时才在旧会话执行 `/goal resume`。不自动重发或恢复旧目标。目标被删除时不会强制创建替代会话。
- 插件只控制此次接力的原生 Goal 和派发。用户另行发送的消息、排队任务、其他插件和外部进程仍可启动工作。

## 配置与隐私

目录安装可编辑本插件 `cordis.patch.yml` 的 config 后重启。可设 language（zh / en）、turnsSoft、stepsSoft、contextSoft、contextUrgent、transferGoal、autoOpenNewSession、handoffDir。transferGoal 关闭时仍暂停旧目标。subagents 默认 interrupt，请求中断并短暂等待子任务停止，未确认停止时阻止派发。keep 只记录，off 跳过。subagentTakeover 控制是否为未完成任务生成接手说明。

交接摘要、路径、部分子任务进展可能发给所选模型。工作目录下 `.dsh/relay` 的交接文档与 profile 下 `.dsh-session-relay/receipts.sqlite` 的会话 ID、请求 ID、路径和确认状态均为本地明文。请勿提交或分享私有材料。完整转录 transcript、工具内容 transcriptToolOutput 和推理 transcriptReasoning 默认关闭。自定义请求存于当前客户端的 localStorage。无额外遥测。

卸载前可在设置中清空请求并保存，再从插件管理移除。卸载不会恢复已暂停目标。需要清除记录时先退出 DSH，并确认不再依赖原派发记录防止重复交接。

## 来源

文档、压力评估和子任务辅助代码改编自 [Santuo 的 dsh-handoff-session 0.9.4](https://github.com/BlueOcean3214/dsh-handoff-session)。交接流程、持久记录、状态投影和客户端为本项目实现。第三方 MIT 声明及打包的 Zod 许可见 [LICENSE](LICENSE)。
