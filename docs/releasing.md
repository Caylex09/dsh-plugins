# GitHub Release 与 npm 发版

## GitHub 安装包

在 Windows PowerShell 7 运行 `pnpm check` 后执行 `./scripts/package-zip.ps1`，再按[开发手册](development.md)准备隔离 DSH 并运行 `node scripts/profile.mjs --zip`。后者测试重新解压的实际文件。ZIP 内包含构建产物和 Zod 的 MIT 许可。发布时将 .artifacts 下的版本化 ZIP 和同名 .sha256 一起附到对应插件标签的 GitHub Release。只上传指定文件，不上传 .local、临时路径清单或测试 profile。更新 README 中的下载链接。此流程不使用 npm 发布权限。

## npm 首发、OIDC 与回滚

本页供获授权的维护者使用。仅本地开发无需账号。首次确认前不要创建公开仓库、执行公开发布、提交暂存发布或触发发布工作流。

## 一次性账号清单

1. 确认 npm 用户名、邮箱验证、包名可用性与发布权限，启用双因素认证，安全保存恢复方式。确认 GitHub 的仓库所有者。repo.json 目前未确认。仅在已核实后执行 `pnpm configure-scope npm-user github-owner`，参数均不含 @。它批量改写清单、repository、bundle、README 和 Changeset。作用域和仓库名变动须逐项审阅，脚本不会远程验证所有权。
2. 获授权后在对应 owner 下建立 dsh-plugins，默认分支 main。启用 PR 审核、必需构建、私密漏洞报告、Dependabot。允许 Actions 创建版本 PR。创建 npm-production 环境，限制 main，设置人工审批与禁止自审。未建保护前不要启用发布。不要配置 NPM_TOKEN 或 NODE_AUTH_TOKEN。
3. 首发前检查所有许可、账号与安装说明。作用域调整后执行 pnpm install、pnpm catalog、pnpm format、pnpm check、pnpm scaffold-check 及 [真实宿主检查](development.md)。提交前审阅 git status、锁文件、.changeset 和 npm 包文件列表。不要提交 .local 或 .artifacts。推送仓库与发布都需要另行授权。

## 第一个正式版本

1. 合并含 Changeset 的功能 PR。运行 Version PR 工作流，让 Changesets 只修改涉及的包。审阅版本、CHANGELOG、锁文件与两份索引。当前 0.1.0 草案带 patch Changeset，消费后应为 0.1.1。若选择其他初版，请先调整版本计划。机器人 PR 未自动触发 CI 时，由维护者在分支提交实际审阅修订或运行相同本地验收后依仓库规则补齐检查。合并后从干净 main 重新验证。
2. 在 PowerShell 运行以下预检，替换真实 scope、版本与文件名。pnpm release 默认只校验选包、repository 与 tarball SHA-512。

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm integration
$env:RELEASE_PACKAGE='@npm-user/dsh-prompt-supervisor@0.1.1'
pnpm release
tar -tf .artifacts/npm-user-dsh-prompt-supervisor-0.1.1.tgz
```

3. 如果包尚未建立，无法在包设置里绑定 Trusted Publisher，先由维护者在明确批准该 tarball 后使用交互式 npm login、npm whoami 确认账号，再用 npm publish 指向上述单个 .tgz，附加 --access public --ignore-scripts，按提示完成 2FA。禁止在根目录裸发布。[npm 作用域包指南](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/) 也说明了暂存新包会公开占位版本，不能作为无副作用的 dry-run。已有可信发布配置时直接用下节流程。不要重复发布同一版本。
4. 运行 `npm view @npm-user/dsh-prompt-supervisor@0.1.1 dist.integrity`，核对本地 .artifacts/dsh-prompt-supervisor.json。检查 latest、README、仓库链接，使用新 profile 从 registry 安装并复测。为对应提交建立独立包版本标签，记录发布版本、提交与验证结果。同步文档中的未发布状态。

## npm Trusted Publishing

在每个包的 Settings → Trusted publishing 选择 GitHub Actions。填写准确大小写的 owner、dsh-plugins、工作流文件 publish.yml 和环境 npm-production，显式允许 npm publish。使用 GitHub 托管 runner。配置参数与 package.json 的仓库地址必须一致。参阅 [npm OIDC 文档](https://docs.npmjs.com/trusted-publishers/)。确认绑定后按组织策略收紧令牌发布。当前固定 npm 11.21.2、Node 24.24.0。

## 后续更新和预发布

- 每项公共变更执行 pnpm changeset，选择涉及的包和 semver 等级，合并后重复 Version PR 流程。正式发布在 main 手动运行 Publish one reviewed bundle，输入完整 scoped name@version。只读验证作业构建、测试并上传原 tarball。核对版本与摘要，再批准 npm-production。只有发布作业获得 id-token，它下载该产物并复核 SHA-512，以 provenance 发布单个包。其他包不随之发布。
- 预发布在专用分支执行 `pnpm exec changeset pre enter next`，提交 pre.json 与 Changeset，走同样的主分支审核和版本流程，确认生成的版本带预发布后缀并走 next 标签。进入预发布模式影响工作区，期间协调其他发版。转正式版用 `pnpm exec changeset pre exit`，重新生成版本 PR 并确认 latest。每次都要单独批准。
- 认证失败检查包级绑定、工作流文件名、owner 大小写、environment、允许动作、分支、OIDC 权限和 npm 版本。403 也可能是作用域权限或版本已存在。网络中断先查询 registry 与摘要，避免盲目重试。若构建或宿主检查失败，保留脱敏日志并修复后重新审核。

## 问题版本

立即暂停后续发布。确认范围后由维护者执行 `npm deprecate @npm-user/dsh-prompt-supervisor@坏版本 "Use the patched version"`，必要时把 latest 指回已验证版本（npm dist-tag add，需独立权限），提交修复和 patch Changeset，重新发布。已发布版本号不能复用。撤包需单独授权并满足 [npm 撤包政策](https://docs.npmjs.com/policies/unpublish/)。泄露凭据时优先撤销、轮换并调查，撤包不能消除已有副本。
