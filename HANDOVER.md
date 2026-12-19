# Handover (2026-12-19)

## Where it stands

`main` holds 0.10.0. The band shows the place in two rows, Remote Control ON or OFF (read from
`bridgeSessionId` in `~/.claude/sessions/<pid>.json`, #13), the hint and the session's link
(#10). `/whereami`, `/go-local` and `/go-cloud` work as commands and, in a project thread, as
messages that Claude answers through the mod's `command` tool (#9). A cloud thread's title
starts with ☁.

A project's thread pane draws the band for a laptop thread (Remote Control), never for a cloud
one: that panel asks a mod for its pane and its backdrop alone (see `.claude/CLAUDE.md`).

`whereami/side-pane-strip` (0.11.0, #16): a small docked pane (place, link, Go local or Go
cloud button) and a half-transparent strip under the reply box, both in the place's color
(Q-10). A throwaway mod drew both in a cloud thread and in a laptop thread; WhereAmI's own copy
is tested by `./check.sh` (29 tests), not yet seen in the app.

`whereami/pane-facts` (0.12.0, #17, stacked on #16): the pane's facts (Q-11), the plugins
with their tokens and the skills used (Q-12, Q-13), and the band's hint in place of the
button. Each source was read live from a mod in a cloud thread first; `./check.sh` passes (38
tests); a renamed copy ran as a dev mod in that thread.

`whereami/cache-keep-warm` (0.13.0, #18 on #17): the pane shows the prompt cache, and switches
cache-tax's keep-warm with its /keepwarm through `$.command.run` (Q-14). Tested (40 tests), not
yet with cache-tax loaded live: Yassine adds it to his claude.ai account first.

## Next

1. The person merges the pane PR, then the facts PR, and looks at both in a cloud and a laptop
   thread (the laptop: git, gh and Remote Control facts not yet seen there)
2. Follow these issues of anthropics/claude-code closely:
   - #118676: once fixed, the "send any message" fallback can go
   - #115613 and #106320: once fixed, the band shows in cloud project threads too

## Not done or not verified

- Remote Control off: that the record drops `bridgeSessionId` then is assumed, not seen
- `/go-cloud` in a terminal with a real Claude turn, and `/go-local` since 0.6.0: not run yet
- The strip is the whole backdrop: another plugin's theme replaces it
- No formatter or linter in `check.sh`: adding one is a new dependency, to ask first

## The laptop

- `gh` 2.108.0 from GitHub's apt repository, signed in as Yasston (keyring, expiring token
  renewed by gh; sign in again by June 2027). Git pushes over HTTPS through gh
- Desktop app 19.39161.4, which runs Claude Code 2.1.353
- The Claude Code CLI 2.1.352 from Anthropic's apt repository (stable channel), signed in. A
  `claude-guard` function in `~/.bashrc` lets it start only inside `~/devs/claude`, in
  interactive shells (scripts call it directly)
