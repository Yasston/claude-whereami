# Decisions

What the person decided, with their own words where they gave them. Newest last.

## Open

None.

## Decided

- **Q-01 (2026-12-19) Remove the side pane.** "Today the mod has two ways of showing "where we
  are": a band on top of the prompt input box, and a side pane. Remove the side pane." (#2)
- **Q-02 (2026-12-19) Add `/go-cloud`, the inverse of `/go-local`.** "develop a command, similar
  to the "go-local", but that does the inverse: takes a local session in Claude cloud online" (#3)
- **Q-03 (2026-12-19) `/go-cloud` in a terminal gives a line to paste.** Picked "Paste line, like
  /go-local", once `claude --cloud` proved to need an interactive terminal. In the desktop app
  it uses Continue in cloud (#3)
- **Q-04 (2026-12-19) `/go-local` and `/go-cloud` start Claude at once.** Picked "Yes, start it at
  once". The platform refuses that (anthropics/claude-code#118676), so the commands try it, then
  ask the person to send any message: "ok good" (#3)
- **Q-05 (2026-12-19) The LOCAL band mentions `/go-cloud`.** Picked "Yes, add the hint" (#3)
- **Q-06 (2026-12-19) The person tries changes in the desktop app themselves.** Picked "You try
  it yourself": Claude stops at passing checks and gives the steps
- **Q-07 (2026-12-19) Report the refused submit to Anthropic.** "Yes, post it":
  anthropics/claude-code#118676
- **Q-08 (2026-12-19) The band shows whether Remote Control is on.** "I want you to add a mention
  on the band that shows if Remote-Control is enabled or not" (#8)
- **Q-09 (2026-12-19) Claude answers WhereAmI commands sent to a project thread as messages.**
  Picked "Let Claude answer them": a message that is only `/whereami`, `/go-local` or `/go-cloud`
  gets the command's answer through the mod's `command` tool (#9)
