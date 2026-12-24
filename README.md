# WhereAmI

A Claude Code plugin that shows, at a glance, where the current session runs:

- **💻 LOCAL on `<machine>`** — a green band above the prompt when Claude runs on your own machine,
  with Remote Control ON or OFF and `/go-cloud` to move it to the cloud
- **☁ CLOUD container (`<name>`)** — an amber band when it runs in a cloud container, with
  `/go-local` to move it to your machine

The place takes two rows at the band's left. Beside it, under Remote Control and the hint, the
band shows the session's link (`https://claude.ai/code/session_…`) when it has one: a cloud
session, or one on your machine while Remote Control is on. The link opens the session's own view,
in place in the desktop app, which is the only way into a project thread's session there. The
status line shows the place and Remote Control, and `/whereami` prints all of it.

## The pane and the strip, in the desktop app

Where the desktop app draws, WhereAmI docks a small **Where am I** pane beside the session: a
small band with the place on the left and, in its top right corner in smaller type, a shorter
hint (`/go-local to move`, or Remote Control and `/go-cloud to move`), white on the place's
color; then the session's link. Under the reply box, a thin,
half-transparent strip takes the place's color: amber in the cloud, green on your machine. The
pane's links and level bars are one blue wherever the session runs (red from 90 %). The pane asks for 24
columns, the narrowest Claude Code docks a pane, and the **Pane width** setting (in the plugin's
settings) asks for more. The desktop app keeps a width you dragged the pane to, and goes no
narrower than its own minimum (30 columns in a project thread).

Below them, the pane shows what it can read of the session, and leaves out a section with
nothing to show:

- **Git** (folds, its header the branch, the changes and what is left to push): the repository,
  the branch and its upstream, what is left to push or pull, the changes by kind (conflicts,
  staged, modified, untracked), the stashes, the last commit, and the branch's pull request with
  its checks (through `gh`, where it is installed and signed in)
- **Context:** how full the context window is, the model and the effort
- **Usage limits:** the 5-hour and weekly limits, with when each resets
- **Session:** its cost so far (Claude Code's estimate) and how long it has run (in the cloud,
  also how long its container has run); whether Claude's
  prompt cache is warm and when it lapses, or how many tokens a cold one makes the next message
  send again; and the keep-warm, where it is on
- **Agents, tasks and reminders** (folds; closed, it counts each kind): running agents, background tasks, the session's scheduled
  prompts and, in a cloud session, the wakes claude.ai holds for it
- **Plugins** (folds; closed, it shows how many and their total): each plugin you added that
  this session loaded, with the tokens it puts in the context: its skills'
  descriptions, its loaded tools' definitions, and its tools' calls and results so far (Claude
  Code's own count, as `/context` makes it, estimated locally). Under each plugin, the skills
  Claude used in the session, each with an estimate of the tokens its text added (about four
  characters a token)
- **Storage footprint** (folds; closed, it shows what is here and what is shared), one
  subsection a place, each folding with its size:
  - **On this container** or **On this laptop**: the repository's folder, and what Claude keeps
    for the project there, every session of it: the conversations (with subagents' and saved
    tool output), the checkpoints of files Claude edited, the uploads, and the temporary folders
  - **On your laptop** or **On a cloud container**: the other place, which holds none of this
    session's files (0 KB)
  - **Project files (shared)**, in a project thread: the project's shared folder, which
    claude.ai keeps and every thread of the project mounts

It reads the quick facts every half minute and after each turn, and the pull request, the
storage and the plugins every two minutes, only while the desktop app draws.

A project's thread that runs in the cloud draws no band (anthropics/claude-code#115613), but it
draws the pane and the strip. The strip is the session's backdrop, which is the whole theme: a
theme from another plugin replaces it.

## Keeping the cache warm

Claude caches the conversation for an hour after each request (on a subscription, within its
included usage). Come back later and your next message sends the whole conversation again, at a
higher rate and against your usage limits. The pane's Session section says whether the cache is
warm and when it lapses, or how many tokens a cold one makes the next message send again.

WhereAmI doesn't keep the cache warm itself: [cache-tax](https://github.com/karanb192/cache-tax)
(MIT, by Karan Bansal) does, a plugin of its own. WhereAmI's marketplace lists Yassine's copy of
it, [Yasston/cache-tax](https://github.com/Yasston/cache-tax): add `cache-tax` from the same
marketplace as WhereAmI, on your claude.ai account, so it loads in every session, cloud threads
included. That copy takes the author's releases only once merged: a daily check there (GitHub
Actions, free on a public repository) opens a pull request for each new version, named major,
minor or patch, and GitHub notifies the owner. Where it is loaded, the pane shows **Keep warm
(cache-tax)** with a button that runs its `/keepwarm` (6 hours) or `/keepwarm off` for you, which
also works in a cloud project thread, where a typed slash command never runs. Below it, a
folding **cache-tax** section shows all cache-tax reports: keep-warm and its time left,
always, what it does after a cold write, how it treats a cold message, the cache, the cold
writes and this break's pings. Each of its pings counts against your usage limits; the session
must stay open for them to run.

cache-tax also guards a cold send. When the cache has lapsed in a long conversation (50k tokens
or more), it asks before your next message goes out, with what re-reading the conversation would
cost: **Send anyway** or **Don't send**. Where it can't ask, it holds the message back once, and
sending it again goes ahead. It sends a cloud project thread's messages without asking, as it
can't ask there. On a subscription, `/cache-tax guard limits` asks only when a 5-hour or weekly
window is 85% used or the message would count for $20 or more; `/cache-tax guard warn` never
asks and only shows the cost. Typed once on a machine, the choice holds for its sessions.

## Cloud threads in a project

In a project's thread that runs in the cloud, the thread's title starts with **☁**, so the
thread list and the thread's header show it in any app, the desktop app included. WhereAmI asks
Claude to rename the thread once, keeping its title, and puts the mark in front of every title
the thread is given. Threads on your machine keep their titles as they are.

A slash command sent to a project thread as a message, as every message typed in a cloud thread
is, never runs as a command. In any project thread, WhereAmI tells Claude that a message which is
only `/whereami`, `/go-local` or `/go-cloud` is one of its commands: Claude asks the mod for the
command's answer, through the mod's `command` tool, replies with it, and takes its steps.

## Moving a cloud session back to your machine

> Not yet tried through to a moved session, in the desktop app or in the CLI: testing it is next.

Started a session in the cloud by mistake? Type **`/go-local`** in it. Claude commits and
pushes the work in progress (see [Getting Claude going](#getting-claude-going)), and you get one
line to paste in a terminal on your machine:

```bash
D="$HOME/dev/<repo>"; [ -d "$D/.git" ] || git clone https://github.com/<owner>/<repo>.git "$D"; cd "$D" && claude --teleport <session-id>
```

It goes to your local checkout (cloning it if missing) and runs `claude --teleport`, which checks out
the session's branch and brings the whole conversation along. The cloud copy stays as it was.
Run `/remote-control` afterwards to keep steering the session from your phone.

Where your checkouts live is set in the plugin's options:

- **Local folder for repositories** (`workspaceRoot`, default `$HOME/dev`): a repository is looked for at `<folder>/<repository name>`
- **Local checkouts** (`workspaces`): `owner/repo=folder` pairs, comma-separated, for repositories kept elsewhere

## Moving a local session to the cloud

> Not yet tried through to a moved session, in the desktop app or in the CLI: testing it is next.

Closing your laptop? Type **`/go-cloud`** in a session on your machine. Claude commits the work
in progress on its branch (never on `main`), then:

- **In the desktop app,** it uses the app's own **Continue in cloud**: you confirm the app's card,
  the app pushes the branch, the cloud session starts from a summary of this conversation, and this
  session is archived. A project thread on your machine runs over Remote Control, and the app
  moves only a session you drive in it, so there Claude takes the terminal road below.
- **In a terminal or an IDE,** it pushes the branch, writes a hand-over and gives you one line to
  paste in a new terminal, `cd <repository> && claude --cloud "$(cat <hand-over file>)"`, which
  starts a new cloud session from that hand-over. This session stays. `claude --cloud` only runs in
  an interactive terminal, so Claude can't run it for you.

The session needs a git repository with a remote. The cloud session runs in your default cloud
environment and gets the repository's `CLAUDE.md` and settings, not your own (`~/.claude`): for
WhereAmI there too, see [In cloud sessions](#in-cloud-sessions).

## Getting Claude going

`/go-local` and `/go-cloud` ask Claude to start at once, as if you had asked. Claude Code 2.1.353
refuses that while a command runs, though its documentation allows it
([anthropics/claude-code#118676](https://github.com/anthropics/claude-code/issues/118676)), so the
steps wait for your next message instead, and the command says so: send Claude any message, such as
`go`.

## Install

At the prompt of a terminal session:

```
/plugin install whereami --marketplace Yasston/claude-whereami
```

From a shell:

```bash
claude plugin install whereami --marketplace Yasston/claude-whereami
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins,
Add marketplace with `Yasston/claude-whereami`, then Add plugin.

### In cloud sessions

A cloud container never sees your machine's settings. Plugins added to your claude.ai account do
reach it: cloud sessions and a project's threads load them by themselves, whatever their
environment. Add WhereAmI there once (in the desktop app: + next to the prompt box, then Plugins,
as above), and every cloud session shows where it runs. A project's coordinator, the Claude behind
the project chat, loads no plugins, so it never shows WhereAmI.

Without the account plugin, add these lines to your cloud environment's setup script instead (one
environment covers every repository that uses it), before any `exit`: lines after it never run.

```bash
claude plugin marketplace add Yasston/claude-whereami
claude plugin install whereami
```

## How it tells

Cloud sessions set `CLAUDE_CODE_REMOTE=true` and name themselves in `CLAUDE_CODE_REMOTE_SESSION_ID`.
The machine name is `HOSTNAME`, or `/etc/hostname`. On your machine, the Remote Control id is
`bridgeSessionId` in Claude Code's own record of the session, `~/.claude/sessions/<pid>.json`:
undocumented, so a new Claude Code may move it, and WhereAmI then shows Remote Control off and no
link.

Claude Code tells a plugin nothing of Remote Control, so on your machine WhereAmI reads that same
record: Remote Control is on while it holds an id. It reads it when the session starts, every 15
seconds, after `/remote-control` and at `/whereami`. A cloud session has no Remote Control: it is on
claude.ai already.

## Developing

```bash
./check.sh
```

It validates the mod, failing on any warning, then runs its tests. Where `claude` isn't on your PATH,
name it: `CLAUDE=/path/to/claude ./check.sh`.

## Licence

MIT
