# session-control - decisions

Newest first.

## 8. One copy, in the claude-setup repo
- **Date / status:** 2027-01-02, active (the repo; loading it is still #4)
- **Decision:** The source lives in `claude-setup/mods/session-control`. The owner's `~/.claude/mods/session-control` is a junction to it. Personal rules on when to compact live in the owner's CLAUDE.md, not in the tool texts.
- **Why:** Two copies drift apart, and the shared one would be the stale one.
- **What would change this:** Wanting personal behaviour that the tool texts must carry.

## 7. An effort level does not survive a reload of the mod
- **Date / status:** 2027-01-02, active
- **Decision:** The level is kept in the module. A reload, a resume or `/clear` goes back to the session's own level.
- **Why:** The result is harmless (the person's own level) and `status` shows it. Keeping it in `$.state` needs a type contract and an async read on every request.
- **Alternatives rejected:** `$.state`, suggested in the Codex review (finding F4).
- **What would change this:** Levels getting lost in normal use.

## 6. Fixes from the Codex review
- **Date / status:** 2027-01-02, active
- **Decision:** `/effort` always takes the control back, also at the level the session already had (F1). A second call in the same reply is refused (F2). `/clear` resets everything (F3). `status` tells this turn from the next one (F5). A refused follow-up prompt is reported (F6), and so are failures of the three hooks that would otherwise fail only in the debug log (F7). The turn boundary is described as a property of models that take effort per message (F8).
- **Compaction runs as a queued `/compact`** (`$.command.run`), no longer as `$.session.compact`, which the API refuses while a turn runs. A message typed meanwhile starts the next turn first. Checked live: the message was answered, then the compaction ran, then the work went on.
- **Differs from the review:** F5 proposed reading the level from `classic.PreToolUse`, but a mod gets no effort there (type check), so the level is recorded at the start of the turn. The tools got no `.catch`: a tool whose hook fails already answers the model with an error.
- **What would change this:** A case where the level at the start of a turn is not the one in force.

## 5. No max
- **Date / status:** 2027-01-02, active
- **Decision:** `set_effort` refuses `max`.
- **Why:** The owner's rule. It is the most expensive level and stays a person's choice.

## 4. Load it in every session through `CLAUDE_CODE_PLUGIN_DIRS`
- **Date / status:** 2027-01-02, active for the owner; others install it from the marketplace file of this repo
- **Alternatives rejected:** The per-session `dev-mods` folder (loads only in the session that wrote it).

## 3. Both tools work at a turn boundary and can carry on with a prompt
- **Date / status:** 2027-01-02, active (how the compaction is started: see #6)
- **Decision:** `compact` always ends the turn, `set_effort` does when `continue_with` is given. The mod then submits `continue_with` as the next prompt.
- **Why:** A compaction runs between turns. On Opus 5.6 a new effort is sent only at the start of a turn, so the prompt cache stays valid: in logged requests, later steps of the same turn kept `output_config.effort: high` after the switch to low, and the first request of the next turn carried `low`.
- **Alternatives rejected, both tested:** A note row (`$.session.append`) after the switch, and `$.prompt.submit` with `wait: false` into the running turn. Neither changed the level sent.
- **What would change this:** Claude Code sending a new effort in the middle of a turn.

## 2. Rewrite effort in `turn.step`, don't run `/effort`
- **Date / status:** 2027-01-02, active
- **Decision:** The level is rewritten per request, for the main conversation only.
- **Why:** `/effort` saves the level as the default of that model for all new sessions. Claude changing its own effort must not change the person's settings.
- **Consequence:** Subagents without a level of their own keep the session's level.
- **What would change this:** A session-only form of `/effort` for every level.

## 1. A mod, not the built-in `SwitchModel` tool
- **Date / status:** 2027-01-02, active
- **Decision:** Three tools from a mod: `set_effort`, `compact`, `status`.
- **Why:** Claude should be able to do this on its own. Build 2.1.358 has a `SwitchModel` tool with an `effort` input, but the terminal session was not offered it, its text limits it to "when the user asks", and it does not compact. `status` is there because Claude otherwise cannot see how full its context window is.
- **Alternatives rejected:** Typing `/compact` into the terminal by script (fragile, needs window focus). Setting a host flag to unlock `SwitchModel` (undocumented).
- **What would change this:** `SwitchModel` being offered in the terminal, or a built-in compact tool.
