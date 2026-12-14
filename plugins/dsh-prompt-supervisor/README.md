# Prompt supervisor

[简体中文](README.zh-CN.md)

The current build supports DSH 0.3.0-rc.2 and 0.2.2-rc.5. To upgrade, uninstall the old plugin, enter the new TGZ's full path in Plugins → Add plugin and restart DSH. The toolbar aligns with the composer as the viewport or sidebar changes.

[0.1.1-preview.2 · TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.1-preview.2/dsh-prompt-supervisor-0.1.1-preview.2.zip)

Runtime dependencies are included. No npm account or build is needed. Reviews send the draft, recent conversation and matching memories to your chosen provider. Review is manual by default. You decide when to send.

## Build from source

From the repository root use Node 24.24.0 and pnpm 10.34.10, run `pnpm install --frozen-lockfile` and `pnpm build`. Open Plugins → Add plugin and select plugins/dsh-prompt-supervisor. Alternatively run `dsh plugin --profile web add ./plugins/dsh-prompt-supervisor` and restart Web. A standalone checkout can run pnpm install and pnpm build in this directory.

## Use the preview

GitHub release 0.1.0 still uses the inline panel. These steps apply to builds with a dedicated settings page.

Choose a workspace, session and model. Open Settings → Prompt Supervisor, read the data disclosure, select a mode and click Save settings. On Windows use `Ctrl + ,` in Desktop or `Ctrl + Alt + ,` in Web. Settings apply across workspaces in this DSH profile.

- **Auto-optimize**. Press Enter or click Send. Compare the original draft with a full revision based on the conversation and your rules. Edit the proposal and choose Confirm and send. Use draft puts it in the composer with undo. Sending that accepted draft unchanged skips review. If no change is needed or a question remains, you still choose whether to send.
- **Auto-review**. A clear request passes through unchanged. A material suggestion or clarification pauses submission. Failed reviews preserve your draft. Retry or use Send original to bypass review. Both automatic modes support cancellation. Editing during a review invalidates the result.
- **Manual** (default). Click Review draft, choose whether to use the revision, then send in DSH. Supervisor → Skip session applies to this page only. Off hides the controls.

The send check covers plain text submitted with Enter or the Send button in the composer on both supported versions. Commands, drafts starting with / or !, attachments, quotes, chips, drafts over 8000 characters and programmatic submissions bypass it. During a running task, messages sent through the supervisor are queued. Revalidate after DSH updates. Check restrictions and numbers before confirming.

Leave both IDs blank to follow the configured route or current model. To use a separate model, enter its DSH provider ID and model ID together. Configure DeepSeek or compatible API endpoints and authentication in DSH. Advanced bundle patch config supports route (provider and model), reasoningEffort, rules, timeoutMs (100–60000, default 20000), maxTokens (64–2048, default 800) and retries (0 or 1, default 0). Reload after changing the local bundle. Provider retries may be independent.

## Memory and supervision

Open Supervisor → Memory & history in the conversation. Add a unique rule name, category and text, then confirm. Edit the same key to correct it. Delete removes it from the active database. Only global preferences are shared across projects. Session items expire after a day. JSON export is plain text. Import up to 50 rule objects per batch as candidates. Edit and confirm each before use. Feedback signals summarize the latest five decisions in the project. Optionally record a lesson when marking a task passed or failed. No weight training.

Supervisor → Check last turn reviews the latest available exchange. Enable the checkbox in Settings for one advisory check after a visible running turn stops. No tool evidence is collected, so claimed completion remains unverified. No follow-up execution. Missing model, stale input, private-looking content, duplicate keys, malformed output or missing sessions can stop the review. Check both model IDs, refresh memory or choose Send original in automatic modes.

## Privacy and removal

Reviews and checks may send the draft, up to six recent text messages (1200 characters each), four relevant confirmed rules, recent feedback labels, model name, custom rules and matched original draft to the selected provider. Auto modes may send unsent text. Secret filters are heuristic. Never include credentials. No telemetry, file reads for context, environment collection or tool access by the supervisor. DSH and providers have their own persistence policies. The profile stores settings and memory in unencrypted SQLite records under .dsh-prompt-supervisor. Remove via Plugins or `dsh plugin --profile web remove @caylex09/dsh-prompt-supervisor`. Stop DSH before separately deleting that data directory if desired.
