# Decisions

What the person decided, with their own words where they gave them. Newest last.

## Open

None.

## Decided

- **Q-01 (2026-12-19) Remove the side pane.** "Today the mod has two ways of showing "where we
  are": a band on top of the prompt input box, and a side pane. Remove the side pane." (#2).
  Replaced by Q-10: the new pane is a small docked one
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
- **Q-10 (2026-12-19) A small docked pane comes back, with a light strip under the reply box.**
  The pane a throwaway mod drew in a cloud thread: "much better than the pane I previously had
  [...] Keep it and add some more info in it"; the old one "was much bigger and annoying". The
  strip: "color only the bottom part [...] with a lighter touch, maybe add some transparency".
  "Make it run on both. Light half transparent green for the LOCAL". "Add the session link in the
  side pane for cloud session (and use the same color obviously). Ok for the button in [...] the
  side pane only"
- **Q-11 (2026-12-19) What the pane shows next.** From a list of nine: "All of them except 9. Add
  also after 7 (or included in 7's block), if there any reminders set". So: the branch, uncommitted
  changes and whether the work is pushed; the disk footprint (the repository's folder and Claude's
  own files for the project); context used, model and effort; the 5-hour and weekly usage limits
  with reset times; the session's cost and duration; the branch's PR and its checks; running
  agents, background tasks and reminders; in the cloud, the container's disk use and uptime. Not
  Claude Code's version
- **Q-12 (2026-12-19) The pane lists the plugins and their tokens.** "Can we add a block in the
  side pane showing the claude plugins used/imported in the project, and their token consumption
  for each ?" Read as the tokens each plugin puts in the context window (Claude's choice: no
  other per-plugin count exists)
- **Q-13 (2026-12-19) The pane shows the band's hint, not a button; the skills used go under
  their plugins.** "Please remove the Go Local and Go cloud buttons, leave the hint that was
  previously displayed next to where the session is running (the colored band)." Then: "Put the
  hint really inside the the band, like it appears on the band above the prompt window in local
  threads." "can you also
  show me, under plugins, the skills used (and their consumption if possible...)". No button to
  turn a plugin off: Claude advised against it (turning one off leaves it loaded until the
  session restarts, and a cloud container loses the setting)
- **Q-17 (2026-12-19) The Git section folds, with more detail.** "make the Git section in the
  side pane collapsible, and maybe make it more detailed". The detail is Claude's choice: the
  repository, the upstream, what is left to push or pull, the changes by kind, the stashes and
  the last commit; the header gives the branch, the changes and what is left to push.
- **Q-16 (2026-12-19) cache-tax comes from Yassine's own copy, which warns of each release.** "I
  changed my mind slightly. For the claude-tax plugin if its licence allows, put it in a public
  repo on Yasston, and I'll add it from there. If you could make sure to also put in place
  something to raise me a warning whenever the main project has an important release/update, so
  I would manually pull from it, that would be great. Otherwise, maybe put in place an automation
  to pull automatically a new version after 15 days". Picked "Warn me, I merge" (a pull request
  per upstream release; nothing merges by itself) over "Also merge itself after 15 days". Asked
  "I don't want something costing money": the check runs on GitHub Actions, free for a public
  repository. Guard: "For the config, put it as 'cache-tax guard default' please" (cache-tax's
  own default, nothing to set). Yassine forked it (Yasston/cache-tax); WhereAmI's marketplace
  lists the fork (Claude's choice: one marketplace for both).
- **Q-15 (2026-12-19) Folding sections, a smaller band, one blue.** "OK, then no need for the 'x'
  but: make the Plugins block collapsible, and make sure it only shows plugins that are loaded in
  this session. For the band on the side pane, make the font of the hint smaller, and put it next
  to the Location, it should fit in a smaller band. Create a collapsible menu also and name it
  'Storage footprint' for the part where we list the storage consumption of the project (make
  sure also it really is the size used by everything in the current project)." The links and
  bars: "fix the colors of these, choose a non-confusing unique color that wouldn't change
  between cloud or local threads/sessions" (this replaces Q-10's link "in the same color").
  Blue chosen by Claude; folding sections start closed (Claude's choice). Then: "this band is
  still too large, too bulky...Can you reduce the font of both blocks a bit further ? Also change
  the wording to "go-local to move", that should give more space to the Thread location".
  Then: "move the "go-to" part a bit to the top right corner ? and expand a bit the left side so
  that it has more place to fit, and should no longer require 3 rows". Then: "you still have a
  little space on the right to push the "/go-local part", and expand a bit further the left part
  (but don't bring it too close to the go local block please, keep that same distance you have
  now, or about 4 pixels more even."
  The container's disk (whole machine, Claude's choice to keep it apart): "OK then please, just
  account for the project's files (all the files) size, and put it under storage. I don't need
  to know the disk capacity of the Container, and much space other components (like the OS)
  use". Claude kept the container's uptime, as a line in Session.
- **Q-14 (2026-12-19) cache-tax keeps the cache warm; WhereAmI shows it and switches it.** The
  ask: "I want to integrate in my mod the best Claude plugin that allows to do kinda of the same
  feature as "Cachebeat"". Then: "explore the bundling option, or also the option of its
  installation like a regular plugin, and we would just display its info on our panel (and a
  button to Enable/Disable it). I think that would be better, because I want to keep up-to-date
  with that project without having to do anything about it." Of Cachebeat, cache-tax and
  WhereAmI's own keep-warm, picked "Install cache-tax, switch it in pane" ("otherwise to go with
  the cachetax route option A"). WhereAmI's own keep-warm (built first in #18) was dropped.
  Reading cache-tax's own state for the pane: "Yes, please do, show as many info as you can,
  we'll trim later"
- **Q-18 (2026-12-19) `/go-local` and `/go-cloud` are tested next.** "update all the project's
  documentation, memory and relevant files, along with handover, that go-local and go-cloud
  features are still untested both here and in claude cli. The should be tested next"
- **Q-19 (2026-12-19) Storage per place, and the shared project files.** "try and differenciate
  between what's local and what's on the container, with a dedicated section each (even if
  there is 0MB). And possibly what you suggested (a shared project files section)." For a whole
  project's footprint across threads, he chose "Lasting storage only" over each thread reporting
  its size to the shared folder: the shared folder, this container, and the laptop (seen from a
  laptop thread). Other threads' running containers are not counted
- **Q-20 (2026-12-19) Agents, tasks and reminders folds too.** "Make the Agents, tasks and
  reminders section also collapsible. When the section is closed, it should report a count of
  all."
- **Q-21 (2026-12-24) Storage is one section again, its places inside.** "Can you regroup them
  into one please, even if the subsections are themselves collapsible"
