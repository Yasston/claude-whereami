# WhereAmI

A Claude Code plugin that shows, at a glance, where the current session runs:

- **💻 LOCAL on `<machine>`** — a green band above the prompt when Claude runs on your own machine (Remote Control included)
- **☁ CLOUD container (`<name>`)** — an amber band when it runs in a cloud container

The same text goes in the status line, and `/whereami` prints it. Apps that draw plugin panes
(the desktop app, on the right; a wide terminal) also get a small **Where am I** pane, with a
**Go local** button in the cloud.

## Cloud threads in a project

In a project's thread that runs in the cloud, the thread's title starts with **☁**, so the
thread list and the thread's header show it in any app, the desktop app included. WhereAmI asks
Claude to rename the thread once, keeping its title, and puts the mark in front of every title
the thread is given. Threads on your machine keep their titles as they are.

## Moving a cloud session back to your machine

Started a session in the cloud by mistake? Type **`/go-local`** in it. Claude commits and
pushes the work in progress, and you get one line to paste in a terminal on your machine:

```bash
D="$HOME/dev/<repo>"; [ -d "$D/.git" ] || git clone https://github.com/<owner>/<repo>.git "$D"; cd "$D" && claude --teleport <session-id>
```

It goes to your local checkout (cloning it if missing) and runs `claude --teleport`, which checks out
the session's branch and brings the whole conversation along. The cloud copy stays as it was.
Run `/remote-control` afterwards to keep steering the session from your phone.

Where your checkouts live is set in the plugin's options:

- **Local folder for repositories** (`workspaceRoot`, default `$HOME/dev`): a repository is looked for at `<folder>/<repository name>`
- **Local checkouts** (`workspaces`): `owner/repo=folder` pairs, comma-separated, for repositories kept elsewhere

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

A cloud container never sees your machine's settings. To get WhereAmI there too, add these lines to
your cloud environment's setup script (one environment covers every repository that uses it). For a
project's cloud threads, that's the environment chosen in Project settings → Environment.

```bash
claude plugin marketplace add Yasston/claude-whereami
claude plugin install whereami
```

Put them before any `exit` in the script: lines after it never run.

## How it tells

Cloud sessions set `CLAUDE_CODE_REMOTE=true` and name themselves in `CLAUDE_CODE_REMOTE_SESSION_ID`.
The machine name is `HOSTNAME`, or `/etc/hostname`.

## Developing

```bash
./check.sh
```

It validates the mod, failing on any warning, then runs its tests. Where `claude` isn't on your PATH,
name it: `CLAUDE=/path/to/claude ./check.sh`.

## Licence

MIT
