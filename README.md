# dsh-plugins

[简体中文](README.zh-CN.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Release guide](docs/releasing.md)

Independent MIT bundles for DeepSeek Harness. Start with a plain draft, compare a suggested revision, and choose what to send in DSH. The npm scope is provisional.

## Install from GitHub Releases

Both previews include runtime dependencies and support DSH **0.3.0-rc.2** and **0.2.2-rc.5**. No npm account is required.

| Plugin | Preview | Downloads |
| --- | --- | --- |
| [Prompt Supervisor](plugins/dsh-prompt-supervisor/README.md) | 0.1.1-preview.2 | [TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.zip) |
| [Session Relay](plugins/dsh-session-relay/README.md) | 0.1.1-preview.0 | [TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.zip) |

1. Remove the old version of the plugin you are updating. Disable `dsh-handoff-session` before enabling Session Relay.
2. In Plugins → Add plugin, paste the TGZ download link or the absolute path of the downloaded file. Alternatively extract the ZIP, select the plugin directory containing `package.json` and keep it in place.
3. Restart DSH and open Settings → Prompt Supervisor or Session Relay. Review is manual by default and sends the draft, recent conversation and matching memories to the selected model provider.

[All releases and SHA-256 checksums](https://github.com/Caylex09/dsh-plugins/releases)

## Source packages

<!-- plugins -->
| Plugin | Purpose | Source version | DSH | Status | Add this local directory after building |
| --- | --- | --- | --- | --- | --- |
| [@caylex09/dsh-prompt-supervisor](plugins/dsh-prompt-supervisor/README.md) | Review plain-text drafts and check task results with project memory | 0.1.0 | 0.2.2-rc.5 / 0.3.0-rc.2 | Experimental | plugins/dsh-prompt-supervisor |
| [@caylex09/dsh-session-relay](plugins/dsh-session-relay/README.md) | Hand off long sessions, pause the source Goal and guard against duplicate dispatch. | 0.1.0 | 0.2.2-rc.5 / 0.3.0-rc.2 | Experimental | plugins/dsh-session-relay |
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
