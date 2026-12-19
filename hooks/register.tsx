import { atom, read, update } from 'claude-code'
import type { CommandRunResult, EngineInterface, Register } from 'claude-code'

import {
  cloudTitle,
  goLocalCommand,
  isRenameThread,
  label,
  localFolder,
  paneHint,
  placeHint,
  remoteControlLabel,
  repoFromRemote,
  sessionLink,
  sessionName,
  statusText,
} from './place'
import type { Place } from './place'
import { NO_FACTS, readQuick, readSlow, readTurnEnd } from './gather'
import type { Facts } from './gather'
import { ACCENT, factSections, placeRows } from './pane'
import { placeColor, stripScene } from './strip'
import { keepWarm } from './warm'
import type { KeepWarm } from './warm'

// Cloud sessions set CLAUDE_CODE_REMOTE=true and name themselves in
// CLAUDE_CODE_REMOTE_SESSION_ID; a local session, Remote Control included,
// sets neither.
const findPlace = async ($: EngineInterface): Promise<Place> => {
  const remote = await $.env.get('CLAUDE_CODE_REMOTE')
  const sessionId = (await $.env.get('CLAUDE_CODE_REMOTE_SESSION_ID')) ?? null
  let machine = (await $.env.get('HOSTNAME')) ?? ''
  if (machine === '') {
    try {
      machine = (await $.fs.read('/etc/hostname')).trim()
    } catch {
      machine = 'unknown machine'
    }
  }
  return { isCloud: remote === 'true', machine, sessionId }
}

// Found once per load: where a session runs doesn't change while it runs.
let place: Place | null = null

const getPlace = async ($: EngineInterface): Promise<Place> => {
  if (place === null) place = await findPlace($)
  return place
}

// A session on this machine has a claude.ai id only while Remote Control is on:
// that id is both its link and the sign that Remote Control is on.
// shortcut: the engine tells a plugin nothing of Remote Control, so this reads
// Claude Code's own record of the session (~/.claude/sessions/<pid>.json,
// "bridgeSessionId"), undocumented; drop it once the engine gives the id.
const findBridgeId = async ($: EngineInterface): Promise<string | null> => {
  try {
    const pid = (await $.process.hookEnv()).CLAUDE_PID
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
    if (pid === undefined || !/^\d+$/.test(pid)) return null
    const record: unknown = JSON.parse(await $.fs.read(`${config}/sessions/${pid}.json`))
    const id = (record as { bridgeSessionId?: unknown } | null)?.bridgeSessionId
    return typeof id === 'string' ? id : null
  } catch {
    return null
  }
}

// Remote Control, in a session on your machine, as its record last said; read
// again at start, every REFRESH_MS, after /remote-control and at /whereami.
let bridgeId: string | null = null
const REFRESH_MS = 15_000

/** Reads the record again; resolves the session's link, if it has one. */
const refreshRemoteControl = async ($: EngineInterface): Promise<string | null> => {
  const p = await getPlace($)
  const id = p.isCloud ? null : await findBridgeId($)
  const hasChanged = id !== bridgeId
  bridgeId = id
  $.ui.status(statusText(p, id !== null))
  if (hasChanged) $.ui.invalidate('ui.render')
  return sessionLink(p.sessionId ?? id)
}

// In a project thread that runs in the cloud, the thread's title carries the
// cloud mark: the model renames the thread once, keeping its title, and the
// tool.call hook below adds the mark to every title it sets.
const MARK_TITLE =
  'WhereAmI: this session runs in a cloud container. Call the rename_thread tool ' +
  'once now, in this turn, with the thread\'s ' +
  'current title unchanged: WhereAmI puts a cloud mark in front so the person sees ' +
  'where the thread runs. Say nothing about it. Later renames get the mark too.'

const COMMIT_FIRST =
  'Commit all work in progress on the current branch (never on main: make a branch ' +
  'first if on main). Open no pull request.'

const GO_LOCAL_STEPS =
  '/go-local: this session moves to my own machine with `claude --teleport`, which ' +
  `needs the branch on GitHub. ${COMMIT_FIRST} Push the branch with ` +
  '`git push -u origin <branch>`. Then say in one line which branch was pushed, and ' +
  'that the command shown above can now run on my machine.'

const GO_CLOUD_STEPS = [
  `/go-cloud: move this session to Claude Code in the cloud. ${COMMIT_FIRST} Then:`,
  '- In the Claude desktop app, call its Continue in cloud tool, ' +
    'mcp__ccd_session__move_to_cloud (load it with ToolSearch if it is deferred), with ' +
    'a summary of what remains to do. It pushes the branch itself. Give its link in one ' +
    'line and stop.',
  '- Anywhere else, or where that tool is missing or can\'t move this session (an SSH ' +
    'session, or one driven over Remote Control, such as a project thread on my machine: ' +
    'the app moves only a session I drive in it; if I decline its card, stop there): push the branch with ' +
    '`git push -u origin <branch>`, and write a hand-over for the cloud session to a ' +
    'new file made with `mktemp`: the goal, what is done, what remains, decisions and ' +
    'open questions, the branch. Then give me one line to paste in a new terminal on ' +
    'the machine this session runs on: `cd <repository folder> && claude --cloud ' +
    '"$(cat <hand-over file>)"`, with both paths filled in and quoted for the shell. ' +
    '`claude --cloud` needs an interactive terminal: never run it yourself. Say that ' +
    'this session stays as it is.',
].join('\n')

// Starts Claude's turn now, as the person's own: they typed the command (the
// documented `consent`). Claude Code 2.1.353 refuses a prompt sent while a
// command runs, its docs notwithstanding (anthropics/claude-code#118676); then
// the steps wait as notes for the person's next message, and the output says so.
const startClaude = async (
  $: EngineInterface,
  command: string,
  text: string,
  steps: string,
): Promise<CommandRunResult> => {
  let refused: string
  try {
    const asked = await $.prompt.submit({ text: steps, asUser: true, consent: `Typed /${command}` })
    if (asked.drop === undefined) return { text }
    refused = asked.drop
  } catch (error) {
    refused = error instanceof Error ? error.message : String(error)
  }
  $.ui.log(`/${command}: Claude didn't start by itself: ${refused}`, { to: 'debug' })
  return { text: `${text}\n\nSend Claude any message (such as: go) and it starts.`, context: [steps] }
}

const COMMANDS = ['whereami', 'go-local', 'go-cloud'] as const
type Command = (typeof COMMANDS)[number]
const isCommand = (value: unknown): value is Command =>
  COMMANDS.some(command => command === value)

// The tool Claude calls in a project thread when a /command reaches it as a
// message, which never runs as a command (every message typed in a cloud thread).
const COMMAND_TOOL = 'mcp__whereami__command'

const THREAD_COMMANDS =
  'WhereAmI: in this project thread, a message from the person that is only ' +
  `${COMMANDS.map(command => `/${command}`).join(', ')} is a WhereAmI command that ` +
  `did not run. Call the ${COMMAND_TOOL} tool with it (load it with ToolSearch if ` +
  'it is deferred), then follow its answer.'

// What a command says to the person, and the steps it leaves Claude, if any.
type Answer = { text: string; steps?: string }

const answerCommand = async (
  $: EngineInterface,
  command: Command,
  root: string,
  workspaces: string,
): Promise<Answer> => {
  const p = await getPlace($)
  if (command === 'whereami') {
    const link = await refreshRemoteControl($)
    const rc = p.isCloud ? '' : `\n${remoteControlLabel(bridgeId !== null)}`
    return { text: `${label(p)}${rc}${link === null ? '' : `\nOpen this session: ${link}`}` }
  }
  if (command === 'go-local' && !p.isCloud) {
    return { text: `Nothing to move: this session already runs on ${p.machine}.` }
  }
  if (command === 'go-cloud' && p.isCloud) {
    return { text: `Nothing to move: this session already runs in a cloud container (${p.machine}).` }
  }
  const repo = repoFromRemote((await $.session.repo())?.remote ?? null)
  if (command === 'go-cloud') {
    if (repo === null) {
      return {
        text:
          'This session\'s folder has no git repository with a remote, so a cloud ' +
          'session can\'t start from its branch.',
      }
    }
    const text = [
      `Moving this session to the cloud (${repo.slug}). Claude commits the work in progress, then:`,
      '- in the desktop app, it uses Continue in cloud: you confirm, the cloud session',
      '  starts from a summary of this conversation, and this one is archived;',
      '- anywhere else, it pushes the branch and gives you one line to paste in a',
      '  terminal, which starts a cloud session from a hand-over; this one stays.',
    ].join('\n')
    return { text, steps: GO_CLOUD_STEPS }
  }
  if (repo === null) {
    return {
      text:
        'This session has no GitHub repository, so it can\'t be resumed elsewhere ' +
        'with its branch. In a terminal on your machine, run: claude --teleport',
    }
  }
  const folder = localFolder(repo, root, workspaces)
  const line = goLocalCommand(repo, folder, p.sessionId)
  if (line === null) {
    return {
      text:
        `The local folder set for ${repo.slug} ("${folder}") holds characters ` +
        'a shell would misread; fix it in the plugin\'s settings (whereami → Local checkouts).',
    }
  }
  const text = [
    `To continue this session on your machine (${repo.slug}, folder ${folder}):`,
    '1. Claude commits and pushes the work in progress.',
    '2. Then, in a terminal on your machine, paste:',
    '',
    `    ${line}`,
    '',
    'It clones the repository first if the folder has none, checks out this session\'s',
    'branch and brings the whole conversation along. The cloud copy stays as it was:',
    'new work happens on your machine. Run /remote-control there to keep steering',
    'it from your phone.',
  ].join('\n')
  return { text, steps: GO_LOCAL_STEPS }
}

// The Where am I pane, docked beside a project thread in the desktop app. A
// terminal has the band and the status line, so the pane opens only where the
// desktop app draws; it asks for the small widget seat where the app has one,
// as many columns wide as the setting says: by default the narrowest dock, 24.
const PANE = 'whereami'
const PANE_MIN_COLUMNS = 24

const openPane = async ($: EngineInterface, columns: number): Promise<void> => {
  try {
    if (!(await $.session.surfaces()).includes('desktop')) return
    const opened = await $.ui.open({ id: PANE, title: 'Where am I', placement: 'widget', columns })
    if (!opened.isPlaced) $.ui.log(`pane not placed: ${opened.reason}`, { to: 'debug' })
  } catch (error) {
    $.ui.log(`pane not opened: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
  }
}

// The pane's folding sections that are open, by title: closed at first.
const openSections = atom({ plugin: 'whereami', key: 'open' } as const, [] as string[])

// The pane's facts, read only while the desktop app draws: the quick ones every
// half minute and after each turn, the pull request and the storage footprint
// every two minutes, and what only a turn's end tells (classic.Stop).
const QUICK_MS = 30_000
const SLOW_MS = 120_000
let facts: Facts = NO_FACTS
const skillsUsed = new Map<string, number>()

const refreshFacts = async ($: EngineInterface, isSlow: boolean): Promise<void> => {
  try {
    if (!(await $.session.surfaces()).includes('desktop')) return
    const repo = await $.session.repo()
    const root = repo?.root ?? null
    const p = await getPlace($)
    const quick = await readQuick($, root, p.isCloud)
    const slug = repoFromRemote(repo?.remote ?? null)?.slug ?? null
    const slow = isSlow
      ? await readSlow($, root, slug, quick.git?.branch ?? null, sessionName(p.sessionId), skillsUsed)
      : {}
    facts = { ...facts, ...quick, ...slow }
    $.ui.invalidate('ui.render')
  } catch (error) {
    $.ui.log(`facts not read: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
  }
}

// The strip is the session's backdrop, which a cloud thread's panel draws
// though it draws no band (anthropics/claude-code#115613). A backdrop is the
// whole theme: another mod's theme would replace it.
const STRIP = 'strip'

const setStrip = async ($: EngineInterface): Promise<void> => {
  try {
    await $.theme.set({ backdrop: { scene: STRIP, glass: false } })
  } catch (error) {
    $.ui.log(`strip not set: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
  }
}

/** Arms the keep-warm's next beat; `forMs` after a message, it runs on that long from now. */
const rewarm = async ($: EngineInterface, warm: KeepWarm | null, forMs: number | null): Promise<void> => {
  if (warm === null) return
  try {
    if (forMs !== null) warm.until = (await $.clock.now()) + forMs
    await keepWarm($, warm)
  } catch (error) {
    $.ui.log(`keep-warm: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
  }
}

export const register: Register = (on, options) => {
  const root = typeof options.workspaceRoot === 'string' && options.workspaceRoot !== ''
    ? options.workspaceRoot
    : '$HOME/dev'
  const workspaces = typeof options.workspaces === 'string' ? options.workspaces : ''
  const paneColumns = typeof options.paneWidth === 'number' ? options.paneWidth : PANE_MIN_COLUMNS
  // The keep-warm, where the setting turns it on: it beats until this many
  // hours after the person's last message.
  const warmMs = (typeof options.keepWarmHours === 'number' ? options.keepWarmHours : 8) * 3_600_000
  const warm: KeepWarm | null = options.keepWarm === true ? { until: 0, beats: 0, timer: null } : null
  on('session.start', async ($, e, next) => {
    const p = await getPlace($)
    await $.command.register({
      name: 'whereami',
      description: 'Say where this session runs: your machine or a cloud container',
    })
    await $.command.register({
      name: 'go-local',
      description: 'Move this cloud session to your own machine: push the work, then the command to resume there',
    })
    await $.command.register({
      name: 'go-cloud',
      description: 'Move this local session to the cloud: commit the work, then continue it there',
    })
    await $.tool.register({
      name: 'command',
      description:
        'Runs a WhereAmI command (whereami, go-local or go-cloud) for a project thread, ' +
        'where a typed slash command does not run: answers what to tell the person, ' +
        'and the steps to take, if any.',
      inputSchema: {
        type: 'object',
        properties: { command: { type: 'string', enum: [...COMMANDS] } },
        required: ['command'],
      },
      isReadOnly: true,
      searchHint: 'whereami go-local go-cloud command',
    })
    await refreshRemoteControl($)
    if (!p.isCloud) $.clock.every(REFRESH_MS, () => void refreshRemoteControl($))
    await setStrip($)
    await openPane($, paneColumns)
    $.clock.every(QUICK_MS, () => void refreshFacts($, false))
    $.clock.every(SLOW_MS, () => void refreshFacts($, true))
    void refreshFacts($, true)
    void rewarm($, warm, warmMs)
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    if (e.surface === 'desktop') {
      await openPane($, paneColumns)
      void refreshFacts($, true)
    }
    return attached
  })

  // After each turn, and each time the cache moves.
  on('session.measure', async ($, e, next) => {
    void refreshFacts($, false)
    void rewarm($, warm, null)
    return next(e)
  })

  // The person's message: the keep-warm runs on until warmMs after it.
  on('prompt.submit', async ($, e, next) => {
    void rewarm($, warm, warmMs)
    return next(e)
  })

  // Each skill's prompt as Claude Code expands it for the model: the skills used,
  // and about how many tokens each put in the context (4 characters a token).
  on('skill.prompt', async ($, e, next) => {
    const expanded = await next(e)
    skillsUsed.set(e.skill, (skillsUsed.get(e.skill) ?? 0) + Math.ceil(expanded.text.length / 4))
    return expanded
  })

  on('classic.Stop', async ($, e, next) => {
    facts = { ...facts, ...readTurnEnd(e) }
    $.ui.invalidate('ui.render')
    return next(e)
  })

  on('command.run', { command: 'remote-control' }, async ($, e, next) => {
    const result = await next(e)
    await refreshRemoteControl($)
    return result
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (!e.tools.some(isRenameThread)) return composed
    const isCloud = (await getPlace($)).isCloud
    return {
      sections: [
        ...composed.sections,
        { id: 'whereami:thread-commands', text: THREAD_COMMANDS, scope: 'session' },
        ...(isCloud ? [{ id: 'whereami:mark-title', text: MARK_TITLE, scope: 'session' } as const] : []),
      ],
    }
  })

  on('tool.call', async ($, e, next) => {
    if (!isRenameThread(e.tool) || !(await getPlace($)).isCloud) return next(e)
    const title: unknown = (e as { title?: unknown }).title
    if (typeof title !== 'string') return next(e)
    // The tool's input is the MCP server's, unknown here: only its title changes.
    const marked = { ...e, title: cloudTitle(title) } as typeof e
    return next(marked)
  })

  // The three commands answer the same whether typed in a session (command.run)
  // or relayed from a project thread, where nothing runs as a command and
  // Claude asks the tool below instead.
  for (const command of COMMANDS) {
    on('command.run', { command }, async $ => {
      const answer = await answerCommand($, command, root, workspaces)
      return answer.steps === undefined
        ? { text: answer.text }
        : startClaude($, command, answer.text, answer.steps)
    })
  }

  on('tool.run', { tool: COMMAND_TOOL }, async ($, e) => {
    const command: unknown = (e as { command?: unknown }).command
    if (!isCommand(command)) return { deny: `command must be one of ${COMMANDS.join(', ')}` }
    const answer = await answerCommand($, command, root, workspaces)
    const reply = `Reply to the person with this, as it is:\n\n${answer.text}`
    // A registered tool's result is text (Claude Code 2.1.353 refuses an object).
    return { result: answer.steps === undefined ? reply : `${reply}\n\nThen do these steps:\n${answer.steps}` }
  })

  // The band: the place in two rows at the left; beside it, Remote Control and
  // the hint, then the session's link in a smaller size.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const p = await getPlace($)
    const ui = $.ui.resolve(e)
    const { Box, Link, Text } = ui
    const color = placeColor(p.isCloud)
    const link = sessionLink(p.sessionId ?? bridgeId)
    const hint = placeHint(p, bridgeId !== null)
    return (
      <Box backgroundColor={color} paddingX={1} gap={2}>
        {placeRows(ui, p)}
        <Box flexDirection="column" flexShrink={1}>
          <Text color="#ffffff">{hint}</Text>
          {link === null ? null : (
            <Link href={link}>
              <Text color="#ffffff" size="footnote" underline>{link}</Text>
            </Link>
          )}
        </Box>
      </Box>
    )
  })

  // The pane: a small band (the place and, beside it in smaller type, a shorter
  // hint, white on the place's color), the session's link, then the facts. Links and levels are
  // one blue wherever the session runs.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const p = await getPlace($)
    const ui = $.ui.resolve(e)
    const { Box, Link, Text } = ui
    const link = sessionLink(p.sessionId ?? bridgeId)
    const open = new Set(await read($, openSections))
    const toggle = (title: string) =>
      update($, openSections, list => (list.includes(title) ? list.filter(t => t !== title) : [...list, title]))
    return (
      <Box flexDirection="column" gap="sm">
        <Box backgroundColor={placeColor(p.isCloud)} paddingX={1} gap={1} alignItems="center">
          {placeRows(ui, p, 'footnote')}
          <Box flexDirection="column" flexShrink={1}>
            {paneHint(p, bridgeId !== null).map(row => <Text color="#ffffff" size="caption">{row}</Text>)}
          </Box>
        </Box>
        {link === null ? null : (
          <Link href={link}>
            <Text color={ACCENT} underline>Open this session</Text>
          </Link>
        )}
        {factSections(ui, { ...facts, warm: warm === null ? null : { until: warm.until, beats: warm.beats } }, await $.clock.now(), { open, toggle })}
      </Box>
    )
  })

  // The strip, where the theme names it; another mod's scene is left alone.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.plugin !== 'whereami' || e.props.scene !== STRIP) return next(e)
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    const isCloud = (await getPlace($)).isCloud
    const alt = isCloud ? 'An amber strip: cloud' : 'A green strip: your machine'
    return <Svg source={stripScene(placeColor(isCloud))} alt={alt} />
  })
}
