# dsh-plugins

[简体中文](README.zh-CN.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release guide](docs/releasing.md)

Independent MIT bundles for DeepSeek Harness. Start with a plain draft, review a suggested addition, and choose what to send in DSH. The npm scope is provisional.

## Install from GitHub Releases

[Download Prompt Supervisor 0.1.0](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.0/dsh-prompt-supervisor-0.1.0.zip) · [All releases](https://github.com/Caylex09/dsh-plugins/releases)

1. Extract the attached `dsh-prompt-supervisor-0.1.0.zip` to a permanent location. The automatic Source code archives are for development.
2. In DSH Web 0.2.2-rc.5 open Plugins → Add plugin. Select the extracted folder containing `package.json` and `cordis.patch.yml`. Keep this folder in place.
3. Open a workspace and session, select a model and expand Supervisor above the composer. Read the privacy notice, then choose Review draft.

Runtime dependencies are included. No npm account or build is needed. Reviews send the draft, recent conversation and matching memories to your chosen provider. Review is manual by default. You decide when to send.

<!-- plugins -->
| Plugin | Purpose | Version | DSH | Status | Add this local directory after building |
| --- | --- | --- | --- | --- | --- |
| [@caylex09/dsh-prompt-supervisor](plugins/dsh-prompt-supervisor/README.md) | Review plain-text drafts and check task results with project memory | 0.1.0 | 0.2.2-rc.5 | Experimental | plugins/dsh-prompt-supervisor |
<!-- end -->

## Build from a checkout

Use Node 24.24.0, npm 11.21.2 and pnpm 10.34.10. In the repository root run

```sh
npm install -g pnpm@10.34.10
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @caylex09/dsh-prompt-supervisor build
```

Open Plugins → Add plugin in DSH Web and select the built directory. Choose a workspace and a model. See each plugin's guide for privacy, options and removal. Only Windows Web is exercised locally. Electron UI and other platforms are unverified.

## Create a plugin

```sh
pnpm create-plugin example-note
pnpm install
pnpm format
pnpm check
pnpm changeset
```

Use a lowercase slug without the dsh- prefix. Each plugin owns its own manifest, build, locale, tests and changelog. The generator updates both tables from manifests and metadata. Use `pnpm catalog` after edits.

Run `pnpm dev` for watch builds. `pnpm check` runs lint, typecheck, tests, builds and clean npm tarball installs. `pnpm run pack` requires built bundles and creates .artifacts. See [development](docs/development.md), [source decisions](docs/research.md) and [progress](docs/progress.md).
