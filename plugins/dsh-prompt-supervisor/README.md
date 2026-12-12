# Prompt supervisor

[简体中文](README.zh-CN.md)

Experimental DSH Web bundle for exactly 0.2.2-rc.5. Available through GitHub Releases only.

[Download Prompt Supervisor 0.1.0](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-prompt-supervisor-v0.1.0/dsh-prompt-supervisor-0.1.0.zip) · [All releases](https://github.com/Caylex09/dsh-plugins/releases)

1. Extract the attached `dsh-prompt-supervisor-0.1.0.zip` to a permanent location. The automatic Source code archives are for development.
2. In DSH Web 0.2.2-rc.5 open Plugins → Add plugin. Select the extracted folder containing `package.json` and `cordis.patch.yml`. Keep this folder in place.
3. Open a workspace and session, select a model and expand Supervisor above the composer. Read the privacy notice, then choose Review draft.

Runtime dependencies are included. No npm account or build is needed. Reviews send the draft, recent conversation and matching memories to your chosen provider. Review is manual by default. You decide when to send.

## Build from source

From the repository root use Node 24.24.0 and pnpm 10.34.10, run `pnpm install --frozen-lockfile` and `pnpm build`. Open Plugins → Add plugin and select plugins/dsh-prompt-supervisor. Alternatively run `dsh plugin --profile web add ./plugins/dsh-prompt-supervisor` and restart Web. A standalone checkout can run pnpm install and pnpm build in this directory.

## Try it

Choose a workspace, session and model. Expand Supervisor above the composer before first use. Review a plain draft like “Review the login layout. Leave the backend unchanged.” Pass keeps it intact. Clarify shows a question. Suggest shows the original, an addition, the reason and matched rules. Edit the proposed text, regenerate, keep the original or use the draft. Undo is available until another edit. Inspect the composer before sending with DSH. Use Tab and Space for controls. Commands, chips and attachments are skipped.

Manual is the default. Off and Skip suppress requests. Auto-review waits 1.8 seconds after an edit, up to three automatic reviews before the draft is cleared. Auto-append only accepts the exact English or Chinese request to ask about material ambiguity. All other additions require confirmation. No send interception or programmatic submission. Mode, provider overrides and additional rules last for the mounted panel.

Leave both IDs blank to follow the configured route or current model. To use a separate model, enter its DSH provider ID and model ID together. Configure DeepSeek or compatible API endpoints and authentication in DSH. Advanced bundle patch config supports route (provider and model), reasoningEffort, rules, timeoutMs (100–60000, default 20000), maxTokens (64–2048, default 800) and retries (0 or 1, default 0). Reload after changing the local bundle. Provider retries may be independent.

## Memory and supervision

Open Memory & history. Add a unique rule name, category and text, then confirm. Edit the same key to correct it. Delete removes it from the active database. Only global preferences are shared across projects. Session items expire after a day. JSON export is plain text. Import up to 50 rule objects per batch as candidates. Edit and confirm each before use. Feedback signals summarize the latest five decisions in the project. Optionally record a lesson when marking a task passed or failed. No weight training.

Check last turn reviews the latest available exchange. Enable the checkbox for one advisory check after a visible running turn stops. No tool evidence is collected, so claimed completion remains unverified. No follow-up execution. Missing model, stale input, private-looking content, duplicate keys, malformed output or missing sessions can stop the review. Check both model IDs, refresh memory or send the original normally.

## Privacy and removal

Reviews and checks may send the draft, up to six recent text messages (1200 characters each), four relevant confirmed rules, recent feedback labels, model name, custom rules and matched original draft to the selected provider. Auto modes may send unsent text. Secret filters are heuristic. Never include credentials. No telemetry, file reads for context, environment collection or tool access by the supervisor. DSH and providers have their own persistence policies. The profile stores unencrypted SQLite records under .dsh-prompt-supervisor. Remove via Plugins or `dsh plugin --profile web remove @caylex09/dsh-prompt-supervisor`. Stop DSH before separately deleting that data directory if desired.
