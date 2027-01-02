# session-control

A Claude Code mod that gives Claude three tools for its own session. Without it, only you can type `/compact` or `/effort`.

| Tool | What it does |
|---|---|
| `compact` | Ends Claude's turn, compacts the conversation like `/compact`, then carries on with a prompt Claude wrote for itself |
| `set_effort` | Changes the reasoning effort (low, medium, high, xhigh) for this session only. Your saved settings stay as they are |
| `status` | How full the context window is, and the effort of this turn and the next one |

## Install

In a Claude Code terminal session:

```
/plugin install session-control --marketplace HaykTarkhanyan/claude-setup
```

From a shell: `claude plugin install session-control --marketplace HaykTarkhanyan/claude-setup`

Built and tested with Claude Code 2.1.358 on Windows. It uses nothing specific to an operating system.

## Tell Claude when to use it

The tools only make it possible. When to use them is your call, so put a rule in your `CLAUDE.md`, for example:

```
- Compact by yourself at a natural break once the context window is over 30% full (check with the
  session-control status tool), and only after every open detail is written to a file.
- Medium effort is fine for most work. Raise it to high or xhigh for planning, review and uncertain
  work, and go back to medium afterwards.
```

You can also just say "compact yourself and continue" or "do this part at low effort".

## Good to know

- **You stay in charge.** When you pick a level with `/effort`, Claude's level is gone. While Claude's level is active, the status line says so.
- **Never max.** `set_effort` refuses it. Set it yourself with `/effort max` if you want it.
- **A new level starts with a new turn.** To switch in the middle of a task, Claude ends its turn and continues by itself. You then see a short "session-control plugin sent a message" line.
- **Typing while Claude works is safe.** Your message runs first, then the compaction, then Claude's work.
- **If the compaction fails,** the reason is in the transcript and Claude carries on without it.
- **Only the main conversation changes.** Subagents keep the session's own level.
- **`compact` needs an interactive session.** It does not work in `claude -p` runs.
- The level is gone after a resume, `/clear`, or a reload of the mod.

Why it is built this way: [`DECISIONS.md`](DECISIONS.md). Tests: `claude plugin test mods/session-control`.
