# 提示词监工

[English](README.md)

实验版，仅面向 DSH Web 0.2.2-rc.5，暂未发布到 npm。

[下载 Prompt Supervisor 0.1.0 安装包](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.0/dsh-prompt-supervisor-0.1.0.zip) · [全部版本](https://github.com/Caylex09/dsh-plugins/releases)

1. 下载附件 `dsh-prompt-supervisor-0.1.0.zip`，解压到固定位置。GitHub 自动生成的 Source code 压缩包只用于开发。
2. 在 DSH Web 0.2.2-rc.5 打开「插件 → 添加插件」，选择解压后含 `package.json` 和 `cordis.patch.yml` 的目录。保留该目录。
3. 打开工作区和会话，选择模型，在输入框上方展开「监工」查看隐私说明，再点击「审查草稿」。

安装包已包含运行依赖，无需 npm 账号或本地构建。审查会将草稿、近期对话和匹配的记忆发送给你选择的模型提供商。默认手动审查，发送由你决定。

## 从源码构建

使用 Node 24.24.0、pnpm 10.34.10，在仓库根运行 `pnpm install --frozen-lockfile` 和 `pnpm build`。在「插件 → 添加插件」选择 plugins/dsh-prompt-supervisor，或执行 `dsh plugin --profile web add ./plugins/dsh-prompt-supervisor` 后重启 Web。独立源码目录也可直接 pnpm install、pnpm build。

## 使用

打开工作区、会话并选择模型。首次使用前展开输入框上方的「监工」查看数据说明。输入“检查登录页布局，禁止修改后端”，点击「审查草稿」。明确请求可直接放行，必要时提示澄清。建议会显示原文、新增内容、理由和命中记忆。可编辑、重新生成、保留原文或采用。继续编辑前可撤销。核对输入框后用 DSH 自己的按钮发送。Tab 和空格可操作按钮。跳过命令、引用芯片和附件。

默认手动，可关闭或本会话跳过。自动审查在暂停输入 1.8 秒后运行，草稿清空前最多自动审查三次。自动优化只接受固定的“如有实质性歧义，请先向我确认。”或对应英文，其他内容需确认。不会拦截或自动发送。模式、临时模型和规则随界面卸载重置。

两个 ID 留空时优先使用插件配置，否则跟随当前模型。独立模型需同时填写 DSH 提供商 ID 和模型 ID。DeepSeek 或兼容服务的地址及认证在宿主设置。高级用户可在本地 bundle 的 cordis.patch.yml 的 config 设置 route（provider 和 model）、reasoningEffort、rules、timeoutMs（100–60000，默认 20000）、maxTokens（64–2048，默认 800）、retries（0 或 1，默认 0），重新加载插件。提供商内部可能另有重试。

## 记忆与检查

在「记忆与历史」输入唯一规则名、类型和内容后确认。纠正请编辑原记录。删除从当前数据库移除。仅全局偏好跨项目，会话规则一天过期。导出框为纯文本 JSON，分批导入每次最多 50 条，作为候选逐条编辑确认。最近五项项目反馈用于后续审查。验收时可填经验，供确认后检索。不训练模型权重。

「检查上轮」评估最近一轮，可勾选每次观察到运行结束时检查一次。没有采集工具证据，模型声称完成仍标为未验证。只给建议，无自动追问。检查失败时请核对模型 ID、会话、草稿长度、敏感字段或重名规则。刷新记忆或直接用原输入框发送。

## 隐私与卸载

调用可能向所选提供商发送草稿、最近六条文本（每条最多 1200 字符）、四条已确认相关记忆、近期反馈标签、模型名、自定义规则及匹配到的原稿。自动模式会发送未提交草稿。敏感识别有局限，请勿输入凭据。无遥测，不采集文件、环境或工具输出。宿主与提供商各自有留存策略。记忆以未加密 SQLite 存在 profile 下的 .dsh-prompt-supervisor 目录。在插件管理移除或执行 `dsh plugin --profile web remove @caylex09/dsh-prompt-supervisor`。若要清除本地数据，退出宿主后单独删除该数据目录。
