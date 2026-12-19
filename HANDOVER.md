# Handover (2026-12-19)

## Where it stands

`main` holds 0.4.0, the version installed on the laptop (it still has the Where am I pane).
Four stacked draft PRs wait, to merge in this order:

1. #1 Clear the validator's warnings, and add `check.sh`: nothing users see
2. #2 Remove the Where am I pane (0.5.0)
3. #3 Add `/go-cloud`; `/go-local` and `/go-cloud` try to start Claude at once (0.6.0)
4. #4 These notes

All pass `./check.sh` on Claude Code 2.1.353 (14 tests).

## Next

1. The person tries #3 in the desktop app (steps at the end of #3): the band, no pane,
   `/go-cloud` through Continue in cloud, and whether Claude starts by itself
2. Merge #1 to #4 in order, then update the installed plugin to 0.6.0
3. Follow anthropics/claude-code#118676; once fixed, the "send any message" fallback can go

## Not done or not verified

- `/go-cloud` in a terminal with a real Claude turn, and `/go-local` since #3: not run yet
- No formatter or linter in `check.sh`: adding one is a new dependency, to ask first
- No plugin icon: only Anthropic's plugin directory asks for one

## The laptop

- `gh` 2.108.0 from GitHub's apt repository, signed in as Yasston (keyring, expiring token
  renewed by gh; sign in again by June 2027). Git pushes over HTTPS through gh
- Desktop app 19.39161.4, which runs Claude Code 2.1.353
