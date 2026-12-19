# Handover (2026-12-19)

## Where it stands

`main` holds 0.6.0: #1 to #4 are merged (the validator's warnings cleared and `check.sh` added;
the Where am I pane removed; `/go-cloud`, with `/go-local` and `/go-cloud` trying to start Claude
at once; these notes). `./check.sh` passes on Claude Code 2.1.353 (14 tests).

The desktop app and the CLI both run 0.6.0. The app uses the copy synced from the claude.ai
account, which takes up `main` by itself; the CLI's own install was updated with
`claude plugin marketplace update whereami`, then `claude plugin update whereami@whereami`.

#8 (0.7.0, merged) adds Remote Control on or off to the band, the status line and `/whereami`
in local sessions. `./check.sh` passes in a cloud session (16 tests). A project's thread pane
draws the band for a Remote Control thread, never for a cloud one (the app sends no render).

#9 (0.8.0, merged): a /command sent to a project thread as a message (always, in a cloud
thread) never runs; Claude now answers it through the mod's `command` tool (Q-09). Why the
laptop thread once sent `/go-local` as a message, while `/go-cloud` ran, is not known. Continue
in cloud refuses a session driven over Remote Control: `/go-cloud` then takes the paste-a-line
road. `./check.sh` passes (19 tests). Not yet tried in a real thread

## Next

1. The person tries 0.8.0 in the desktop app, and a command in a cloud thread: the band and its `/go-cloud` hint, no pane,
   `/go-cloud` through Continue in cloud, and whether Claude starts by itself
2. Follow anthropics/claude-code#118676; once fixed, the "send any message" fallback can go

## Not done or not verified

- #8 on the laptop: Claude Code gives plugins no Remote Control state, so the mod reads
  `remoteControlAtStartup` and the words `/remote-control` prints, which were guessed from the
  binary's strings, not seen. A launch with `--rc` or `claude remote-control` shows off
- `/go-cloud` in a terminal with a real Claude turn, and `/go-local` since 0.6.0: not run yet
- No formatter or linter in `check.sh`: adding one is a new dependency, to ask first
- No plugin icon: only Anthropic's plugin directory asks for one

## The laptop

- `gh` 2.108.0 from GitHub's apt repository, signed in as Yasston (keyring, expiring token
  renewed by gh; sign in again by June 2027). Git pushes over HTTPS through gh
- Desktop app 19.39161.4, which runs Claude Code 2.1.353
- The Claude Code CLI 2.1.352 from Anthropic's apt repository (stable channel), signed in. A
  `claude-guard` function in `~/.bashrc` lets it start only inside `~/devs/claude`, in
  interactive shells (scripts call it directly)
