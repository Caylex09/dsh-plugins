# 开发与兼容性验证

## 环境

使用 .node-version 的 Node 24.24.0、npm 11.21.2、packageManager 固定的 pnpm 10.34.10 和 Chrome。Node 22 不满足 DSH CLI 要求。Windows 如需临时本地工具链，在仓库根 PowerShell 运行

```powershell
npm install --prefix .local/tools --no-audit --no-fund --ignore-scripts node-win-x64@24.24.0 pnpm@10.34.10
$env:Path="$PWD\.local\tools\node_modules\node-win-x64\bin;$PWD\.local\tools\node_modules\.bin;$env:Path"
node -v
pnpm -v
pnpm install --frozen-lockfile
pnpm check
```

`pnpm install` 用原生命令。避免定义 install 生命周期递归执行自身。打包用 `pnpm run pack`，因为 pnpm pack 是内置命令。build 用 esbuild，dev 监听所有工作区插件。lint 使用 Biome、目录索引校验和启发式敏感信息扫描。format 同步格式。test 运行 Vitest 和 Node 测试。typecheck 使用 strict TS。每个包可进入自身目录执行 pnpm install、pnpm build、pnpm test、npm pack。

## 接入新插件

1. `pnpm create-plugin example-note` 生成独立 Host 命令插件。在 plugins/dsh-example-note 修改命令、语言文件、图标、说明及用例。按需求增加 Client。不要引入未发布的 workspace 依赖。
2. `pnpm install` 更新锁文件。编辑描述后运行 `pnpm catalog`。为公开行为运行 `pnpm changeset`。运行 pnpm format、pnpm check 和 pnpm scaffold-check。后者在独立目录生成两个包、验证冲突、作用域变更、构建、安装、发布预检与单包版本变动。
3. 新的产物或 DSH 版本需要在 scripts/pack.mjs 评审允许列表、更新工作流与兼容记录。当前脚手架提供 Host 命令和显式配置。需要 UI 时参考 Supervisor 的 build.mjs 和 dsh.client。不要把 React 打进插件。

## 实际 DSH

在 0.2.2-rc.5 和 0.3.0-rc.2 上分别执行以下用例。第二版可把安装命令里的版本换为 0.3.0-rc.2。使用非默认隔离目录时，设置 DSH_TEST_HOST 指向包含 node_modules 的测试宿主目录。设置 DSH_TEST_TGZ 为相应插件的本地包路径可直接测试安装包。测试桌面版附带的 CLI 时另设 DSH_DESKTOP_ROOT 指向桌面程序目录。每次使用全新的 Web profile。

`--relay` 直接安装本次打包的会话接力 TGZ，在全新 profile 通过模拟提供商触发真实工具调用，检查原生设置、草稿保护、切换、会话投递次数和 Goal 状态。夹具收到接力后自行暂停新目标，避免持续执行。

```powershell
npm install --prefix .local/host --ignore-scripts --no-audit --no-fund "@deepseek-ai/dsh@0.2.2-rc.5"
pnpm check
pnpm integration
node scripts/profile.mjs --relay
```

Windows 桌面安装包附带 CLI 时，可在同一 PowerShell 会话临时设置 `$env:DSH_DESKTOP_ROOT='D:\DeepSeek Harness'`，再次执行 pnpm integration。它通过 Electron 的 Node 模式调用该版本自带 CLI，仍运行 Web profile。测试后可用 `Remove-Item Env:DSH_DESKTOP_ROOT` 清除本次设置。该选项只用于受信任的官方安装路径。

pack 生成 .artifacts/*.tgz，在系统临时目录独立 npm install，导入发布入口，校验 exports、许可证、元数据、依赖和资源。integration 引用 .artifacts/*.local 指向的已安装包，不使用源码 symlink。若临时目录被清空，先重新运行 pnpm check。测试用新 DSH_HOME 和 Web profile，将安装产物和一个测试模型插件注册进 profile，造两条测试会话，使用全新 Chrome 上下文。模型只产生合成文本，无真实 Key。进程退出后保留隔离测试工作区供排查。不要把 .local、.artifacts 或 profile 上传到 issue。真实环境不要安装 fixture。

## 数据模型及边界

- Host 从会话投影读取有限文本和模型选择，跳过继承前缀，目录改变时重置历史。项目按当前工作目录散列分区，无目录退回会话。不会把路径发给模型。不同项目应使用不同目录。相同路径重新用于另一个项目时请先删除旧记忆。
- 用户维护带键的规则。会话、项目、全局依次优先。去重只处理标准化相等，冲突要求编辑旧项。候选 30 天，会话规则 24 小时，下次访问对应范围时清理。每范围 300 条，项目反馈保留最近 100 个事件。SQLite 事务加编辑时间戳防止旧写入覆盖新编辑。v1 迁移补全历史和使用时间。损坏的 body 从同事务副本恢复。整个数据库损坏时请关停宿主、另存坏库，从可信导出恢复。导入按批次原子执行，所有导入项重新确认。
- 监工每次请求输入 JSON 限 20000 字符，最大输出 2048 tokens，默认 800，默认不重试。自动模式在用户触发发送时审查，处理中重复发送不会再次发起审查。会话并行模型调用上限 1，插件实例 4。检查每次观察到完成最多一轮，无额外 Agent 任务。手动调用可重复，未实现货币预算或供应商内部重试控制。
- 解析失败、鉴权失败、取消、过期版本均保留原稿。仅自动审查通过的原文可放行。完整优化稿必须经用户确认，并检查常见否定条件、数字和新增链接。人工审查仍需判断自然语言冲突。不要把模型作为权限边界。使用 history 和记忆仅作上下文。DSH 可能缓存会话投影。可识别凭据会拒绝或遮蔽，无法保证识别所有秘密。

## 故障定位

确认 CLI --version，profile 中 --dump-config 的条目和已选工作区。仅有 config 行不足以确认已激活。可用 pnpm integration 检查 UI 与模型。Windows 若报 EPERM 请检查 pnpm store 写权限。定时 compatibility 分别验证固定版本与 npm latest。遇到新版本的 engines.dsh 拒绝是保守预警，先比对新版本源码并在独立分支验证，再调整版本范围。不要强行豁免。
