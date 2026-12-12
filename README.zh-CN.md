# dsh-plugins

[English](README.md) · [贡献指南](CONTRIBUTING.md) · [安全](SECURITY.md) · [发布指南](docs/releasing.md)

独立发布的 DeepSeek Harness 第三方 MIT 插件。首个插件在原生输入框审查草稿，发送内容由你决定。暂未发布到 npm，作用域待确认。

## 从 GitHub Releases 安装

[下载 Prompt Supervisor 0.1.0 安装包](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.0/dsh-prompt-supervisor-0.1.0.zip) · [全部版本](https://github.com/Caylex09/dsh-plugins/releases)

1. 下载附件 `dsh-prompt-supervisor-0.1.0.zip`，解压到固定位置。GitHub 自动生成的 Source code 压缩包只用于开发。
2. 在 DSH Web 0.2.2-rc.5 打开「插件 → 添加插件」，选择解压后含 `package.json` 和 `cordis.patch.yml` 的目录。保留该目录。
3. 打开工作区和会话，选择模型，在输入框上方展开「监工」查看隐私说明，再点击「审查草稿」。

安装包已包含运行依赖，无需 npm 账号或本地构建。审查会将草稿、近期对话和匹配的记忆发送给你选择的模型提供商。默认手动审查，发送由你决定。

<!-- plugins -->
| 插件 | 功能 | 版本 | DSH | 状态 | 构建后在插件管理添加此目录 |
| --- | --- | --- | --- | --- | --- |
| [@caylex09/dsh-prompt-supervisor](plugins/dsh-prompt-supervisor/README.zh-CN.md) | 审查纯文本草稿，结合项目记忆检查执行结果。 | 0.1.0 | 0.2.2-rc.5 | 实验中 | plugins/dsh-prompt-supervisor |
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
