# Session Relay

[简体中文](README.zh-CN.md) · DSH 0.3.0-rc.2 / 0.2.2-rc.5 · Experimental · GitHub preview

For DSH 0.3.0-rc.2 remove the old 0.1.0 plugin and install the updated TGZ. Keep the original handoff plugin disabled.

Continue a long task in a fresh session. Relay pauses the source Goal and waits for storage confirmation before delivering the continuation.

## Install

[0.1.1-preview.0 · TGZ](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.tgz) · [ZIP](https://github.com/Caylex09/dsh-plugins/releases/download/dsh-session-relay-v0.1.1-preview.0/dsh-session-relay-0.1.1-preview.0.zip)

1. Disable or remove `dsh-handoff-session` in Plugins and restart DSH. Both plugins register `session_handoff`. Existing work is unaffected by installation. If two sessions are already running, check the old one with `/goal` and use `/goal pause` there if appropriate.
2. In Plugins → Add plugin, enter the absolute path to the local TGZ in the package field. For a source build use Node 24.24.0 and pnpm 10.34.10. Run `pnpm install --frozen-lockfile` and `pnpm build` at the repository root. Add the folder plugins/dsh-session-relay and retain it. A standalone copy can run pnpm install, pnpm build and npm pack.
3. Reload the client, choose a model with tool support and send a first message. Look below the composer for Session Relay.

## Try it

Open Session Relay after a turn ends, choose a mode and enter “Call session_handoff after the current test. Include failing cases and reproduction commands.” Choose Insert only to inspect the draft or Request handoff to send it. Existing input and attachments block both actions. The model chooses a checkpoint and must actually call the tool.

The client switches to the new session on success. Reopening the old conversation lets you jump to its target. A dash means context usage is unavailable. Edit your device's request template and navigation preference in Settings → Session Relay. The model may initiate handoff when pressure reaches 20 turns, 500 steps or 60% of context. Turning off navigation only affects the client.

## Ownership and recovery

Relay writes the checkpoint, pauses the source Goal by ID and revision, and waits for DSH to persist the change. After the destination accepts the request, Relay can create a new Goal with the old objective and remaining rounds. This requires an armed active source with unused rounds and no Goal on the target. Goal IDs change. Paused, blocked, completed or exhausted Goals do not start automatically.

The profile records a single destination per source. Duplicate calls check that receipt across restarts. Failed attempts may leave an empty session and local files. If delivery is uncertain, inspect the tool result, target and both Goal states. Continue only in the recipient if it received the task. If it did not, you can ask that recipient to read the handoff document. Only use `/goal resume` at the source after verifying the recipient is inactive and abandoning it. Relay never blindly resends or automatically resumes the old Goal. Deleted destinations are not silently replaced. User messages, queued work, other plugins and external processes can still start work.

## Configuration and privacy

For a directory install edit the plugin's cordis.patch.yml and restart. Configure language (en or zh), turnsSoft, stepsSoft, contextSoft, contextUrgent, autoOpenNewSession and handoffDir. Disabling transferGoal still pauses the old Goal. The default subagents mode interrupt requests interruption, briefly waits for children to stop and blocks dispatch if they remain busy. Use keep to document them without interruption or off to skip. subagentTakeover controls resume instructions.

The selected model can receive summaries, paths and child progress. Plaintext documents live under `.dsh/relay` in the working directory. The profile's `.dsh-session-relay/receipts.sqlite` stores session IDs, request IDs, file paths and delivery state. Keep these private. Transcript export, transcriptToolOutput and transcriptReasoning default to off. Custom requests use client localStorage. No additional telemetry.

To uninstall, clear the template in Settings, save and remove the plugin through Plugins. Goals remain paused. Stop DSH before removing local data. Deleting receipts loses duplicate protection.

## Attribution

The document, subagent and pressure helpers adapt [Santuo's dsh-handoff-session 0.9.4](https://github.com/BlueOcean3214/dsh-handoff-session). This project implements dispatch, receipts, projection and client. See [LICENSE](LICENSE) for MIT notices including bundled Zod.
