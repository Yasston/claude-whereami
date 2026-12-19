# Handover (2026-12-19)

## Where it stands

`main` holds 0.15.0. The band shows the place in two rows, Remote Control ON or OFF (read from
`bridgeSessionId` in `~/.claude/sessions/<pid>.json`, #13), the hint and the session's link
(#10). `/whereami`, `/go-local` and `/go-cloud` work as commands and, in a project thread, as
messages that Claude answers through the mod's `command` tool (#9). A cloud thread's title
starts with ☁.

A project's thread pane draws the band for a laptop thread (Remote Control), never for a cloud
one: that panel asks a mod for its pane and its backdrop alone (see `.claude/CLAUDE.md`).

Merged 2026-12-19: a small docked pane and a half-transparent strip under the reply box, in
the place's color (#16, Q-10); the pane's facts, with folding Plugins and Storage footprint
sections (#17, Q-11 to Q-13, Q-15; Git folds too, Q-17); the prompt cache, and a button that switches cache-tax's
keep-warm through `$.command.run` (#18, Q-14). A renamed dev copy ran in a cloud thread;
WhereAmI's own pane is not yet seen in the app, nor the button with cache-tax really loaded.

## Next

1. **Test `/go-local` and `/go-cloud` through to a moved session (Q-18)**, in the desktop app
   (a Code-tab session, a laptop thread, a cloud thread) and in the apt CLI: no move has run
   yet. Seen so far: in a laptop thread `/go-cloud` printed, Continue in cloud refused (Remote
   Control), the paste line was not run; `/go-local` there printed nothing (fixed by #9, untried)
2. Yassine looks at the pane in a cloud and a laptop thread (the laptop: git, gh and Remote
   Control facts not yet seen there). `cache-tax@whereami` (his fork, Q-16) is on his claude.ai
   account; the fork's daily release check (`.github/workflows/upstream-releases.yml`, 05:23
   UTC) is on its `main`, with the inherited "Deploy landing page" workflow disabled
3. Try the keep-warm button and the cache-tax section with cache-tax really loaded: the pane
   reads `$.cacheTax.status()` without listing cache-tax as a dependency (a dependency that is
   off or absent disables its dependent), so only tests have seen it
4. Follow these issues of anthropics/claude-code closely:
   - #118676: once fixed, the "send any message" fallback can go
   - #115613 and #106320: once fixed, the band shows in cloud project threads too

## Not done or not verified

- Remote Control off: that the record drops `bridgeSessionId` then is assumed, not seen
- The strip is the whole backdrop: another plugin's theme replaces it
- No formatter or linter in `check.sh`: adding one is a new dependency, to ask first

## The laptop

- `gh` 2.108.0 from GitHub's apt repository, signed in as Yasston (keyring, expiring token
  renewed by gh; sign in again by June 2027). Git pushes over HTTPS through gh
- Desktop app 19.39161.4, which runs Claude Code 2.1.353
- The Claude Code CLI 2.1.352 from Anthropic's apt repository (stable channel), signed in. A
  `claude-guard` function in `~/.bashrc` lets it start only inside `~/devs/claude`, in
  interactive shells (scripts call it directly)
