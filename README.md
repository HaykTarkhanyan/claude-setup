# claude-setup

Workshop material on agentic coding tools (Claude Code / Codex), plus real configs, hooks, and skills.

**Workshop recording:** [youtu.be/KdtXO7Pj9DI](https://youtu.be/KdtXO7Pj9DI)

**Use this setup yourself:** paste the prompt from [`ADOPT.md`](ADOPT.md) into Claude Code. It works out your profession and adapts the setup to your work, your personal life and your machine.

The workshop itself is [`claude-codex-workshop-standalone.html`](claude-codex-workshop-standalone.html), the full field manual in one self-contained file that works offline. Edit `workshop-template.html` and rebuild with `python build_standalone.py`; do not edit the standalone file directly. `workshop-presenter-notes.md` has the talk track for each section.

**Paper explainer skill:** [`skills/paper-explainer/`](skills/paper-explainer/) turns a research paper into a self-contained HTML page you can learn from. It is the same copy I use myself (kept up to date); its README says how to install it and make it yours.

**Session control mod:** [`mods/session-control/`](mods/session-control/) lets Claude compact its own conversation and change its own reasoning effort. Install it in a Claude Code terminal with `/plugin install session-control --marketplace HaykTarkhanyan/claude-setup`. It is the same copy I use myself.

Other contents: `hooks/` ready-to-use hook scripts, `skills/` example skills, `CLAUDE.md` a real global instructions file (the starter for setup step 2), `telegram/` the MCP server behind the Telegram demo, `non_essential/` the script that made the verse beat, `archive/` superseded material.
