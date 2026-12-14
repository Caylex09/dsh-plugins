# dsh-plugins

[English](README.md) · [贡献指南](CONTRIBUTING.md) · [安全](SECURITY.md) · [发布指南](docs/releasing.md)

独立发布的 DeepSeek Harness 第三方 MIT 插件。首个插件在原生输入框审查草稿，发送内容由你决定。暂未发布到 npm，作用域待确认。

## 从 GitHub Releases 安装

支持 DSH **0.3.0-rc.2** 和 **0.2.2-rc.5**。下面两个预览包都包含运行依赖，无需 npm 账号。

| 插件 | 预览版 | 安装包 |
| --- | --- | --- |
| [提示词监工](plugins/dsh-prompt-supervisor/README.zh-CN.md) | 0.1.1-preview.2 | [TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.zip) |
| [会话接力](plugins/dsh-session-relay/README.zh-CN.md) | 0.1.1-preview.0 | [TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.zip) |

1. 升级时先卸载对应旧插件。使用会话接力前请停用 `dsh-handoff-session`。
2. 在「插件 → 添加插件」粘贴 TGZ 的下载链接或已下载文件的完整路径。也可以解压 ZIP，选择含 `package.json` 的插件目录并保留它。
3. 重启 DSH。在「设置 → 提示词监工」选择审查模式，或在「设置 → 会话接力」调整交接规则。监工默认手动审查，会将草稿、近期对话和匹配的记忆发送给所选模型提供商。

[全部版本与 SHA-256 校验文件](https://github.com/Caylex09/dsh-plugins/releases)

## 源码目录

<!-- plugins -->
| 插件 | 功能 | 源码版本 | DSH | 状态 | 构建后在插件管理添加此目录 |
| --- | --- | --- | --- | --- | --- |
| [@caylex09/dsh-prompt-supervisor](plugins/dsh-prompt-supervisor/README.zh-CN.md) | 审查纯文本草稿，结合项目记忆检查执行结果。 | 0.1.0 | 0.2.2-rc.5 / 0.3.0-rc.2 | 实验中 | plugins/dsh-prompt-supervisor |
| [@caylex09/dsh-session-relay](plugins/dsh-session-relay/README.zh-CN.md) | 长会话检查点交接，暂停旧 Goal，防止重复派发并保留剩余轮数。 | 0.1.0 | 0.2.2-rc.5 / 0.3.0-rc.2 | 实验中 | plugins/dsh-session-relay |
<!-- end -->

## 从源码安装

使用 Node 24.24.0、npm 11.21.2 和 pnpm 10.34.10，在仓库根目录运行

```sh
npm install -g pnpm@10.34.10
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @caylex09/dsh-prompt-supervisor build
```

在 DSH Web 的「插件 → 添加插件」中选择表中目录，打开工作区并选择模型。详见各插件的配置、隐私和卸载说明。目前本机只验证 Windows Web，未验证 Electron 图形界面及其他平台。

## 新建插件

```sh
pnpm create-plugin example-note
pnpm install
pnpm format
pnpm check
pnpm changeset
```

使用小写短横线名称，省略 dsh- 前缀。脚手架根据包清单和语言文件同步两张表。手动编辑后运行 `pnpm catalog`。

`pnpm dev` 监听构建。进入 `pnpm check` 后依次执行 lint、类型检查、测试、构建与 tarball 安装。单独打包使用 `pnpm run pack`，需先构建，产物在 .artifacts。参阅[开发指南](docs/development.md)、[技术依据](docs/research.md)和[进度](docs/progress.md)。
