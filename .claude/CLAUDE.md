# WhereAmI: notes for Claude

A Claude Code mod (a plugin of function hooks) that shows where a session runs: a green LOCAL or
amber CLOUD band above the prompt, the same text in the status line, a docked pane and a strip
under the reply box in the desktop app, `/whereami`, `/go-local`
(cloud → laptop), `/go-cloud` (laptop → cloud), and ☁ in front of a cloud project thread's title.
People install it from this repository's marketplace (`Yasston/claude-whereami`). See README.md.

## The code

- `hooks/place.ts`: pure helpers (the label, the repository from a remote, the `/go-local` line)
- `hooks/strip.ts`: the place's color and the strip's drawing (the session's backdrop)
- `hooks/facts.ts`: pure readings of git, du and Claude Code's figures, as the pane's words
- `hooks/gather.ts`: reads the pane's facts through `$` (process, session, agents, MCP, state)
- `hooks/pane.tsx`: the place's rows (band and pane) and the pane's fact sections
- `hooks/register.tsx`: the hooks: commands, band, pane, strip, status line, thread titles
- `types/index.d.ts`: the contract of what the mod keeps in `$.state` (the pane's open sections)
- `tests/*.test.ts(x)`: run by `claude plugin test`
- Cloud or not comes from `CLAUDE_CODE_REMOTE=true` and `CLAUDE_CODE_REMOTE_SESSION_ID`: the
  engine has no API for it

## Working here

- Load the `way-of-working` and `plugin-authoring` skills before changing code
- `./check.sh` is the one check: `claude plugin validate --strict`, then the tests. On the
  laptop, `claude` is the CLI from Anthropic's apt repository (stable channel); the desktop
  app runs its own, often newer, copy. To check against that one too:
  `CLAUDE=$(ls ~/.config/Claude/claude-code/*/*/claude | sort -V | tail -1) ./check.sh`.
  Node and `tsc` are not installed; validate does the type check
- Branches `whereami/<topic>`, draft PRs with `gh` (set up on the laptop). Never push to `main`
- Bump `version` in `.claude-plugin/plugin.json` for any change users see: installed copies
  update on a new version. The desktop app runs the copy synced from the claude.ai account
  ("Using remote" in `~/.config/Claude/logs/main.log`): it takes up `main` within the hour, with
  no restart. The CLI runs its own install: `claude plugin marketplace update whereami`, then
  `claude plugin update whereami@whereami`
- Never edit the installed copy in `~/.claude/plugins/marketplaces/whereami`
- Import the plugin's own files without a suffix (`'./place'`): the validator refuses `.ts`

## What the platform does not allow (found 2026-12-19, Claude Code 2.1.353)

- **A command can't start Claude's turn.** `$.prompt.submit` from a `command.run` hook is
  refused (with `consent`, unawaited, or `wait: false`), though the API reference documents it:
  reported as anthropics/claude-code#118676. `/go-local` and `/go-cloud` try it, then leave
  their steps as notes and ask the person to send any message. Once it is fixed, they start
  Claude by themselves; the fallback can then go
- **A cloud project thread's panel draws no band.** It asks a mod for its pane and its theme
  (the backdrop) alone, never for `AbovePrompt`, `BesidePrompt` or tool rows; a laptop thread's
  panel, over Remote Control, draws them all (throwaway mod, 2026-12-19). Followed as
  anthropics/claude-code#115613 and anthropics/claude-code#106320
- **`claude --cloud "<task>"` needs an interactive terminal**: Claude's own shell can't run it,
  so `/go-cloud` in a terminal gives the person a line to paste
- **A terminal session can't move to the cloud with its conversation** (the CLI handoff is
  one-way). Only the desktop app's Continue in cloud moves one, with a summary; the model
  reaches it as `mcp__ccd_session__move_to_cloud`, in local desktop sessions only, and never
  in one driven over Remote Control, such as a laptop project thread (refused by the app)
- **`/go-local` and `/go-cloud` have never moved a session yet** (Q-18): test them next, in
  the app and the CLI, before building on them (HANDOVER.md, Next 1)
- **Testing:** the test kit refuses the same submit, so the tests accept either outcome
  (`stepsSent`). A headless `claude -p --plugin-dir <copy> --debug-file <log>` runs the hooks
  for real; the apt CLI is signed in, so it can run a model turn too (that uses the plan), while
  the desktop app's copy run alone is not. Rename the copy's plugin first, or it clashes with
  the installed `whereami`

## Found while building the pane (2026-12-19, Claude Code 2.1.353)

- The validator follows `$` past an import only into a function declaration: a helper in
  another file that takes `$` is `export async function`, not an arrow
- A registered tool is answered by `on('tool.run', { tool: 'mcp__<plugin>__<name>' })`, its
  input spread on `e`
- `classic.Stop` alone gives the effort, background tasks and session crons; `session.measure`
  fires after each turn. A cloud session's `send_later` wakes are on claude.ai:
  `$.mcp.call('claude-code-remote', 'list_triggers')`, `persistent_session_id` = `session_<id>`
- The desktop app's dock ignores `columns` once the person dragged it, and stops at 30
- `$.model.fork` sends one prompt over the conversation as last sent, adding nothing to it: with
  no `effort` named it read 138,757 of 138,900 tokens from the cache and moved
  `promptCache.expiresAt` an hour on (cloud thread). A named effort may rewrite the whole cache.
  cache-tax keeps the cache warm this way; WhereAmI only switches it (`$.command.run`, which
  runs a plugin's slash command where typing one can't, as in a cloud project thread)
- A test's own hooks can't call `$` ops the module doesn't (`$.clock.now` refused): read
  `mock.clock(on).now()` instead
- A throwaway mod in the session's dev-mods folder (renamed: commands, section ids) previews a
  change live in a thread; each edit reloads it when the turn ends

## Records, at the repository's root

- `HANDOVER.md`: where the work stands and what comes next
- `DECISIONS.md`: what the person decided, in their words
