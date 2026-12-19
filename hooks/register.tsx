import type { CommandRunResult, EngineInterface, Register } from 'claude-code'

import {
  cloudTitle,
  goLocalCommand,
  isRenameThread,
  label,
  localFolder,
  remoteControlFromOutput,
  remoteControlLabel,
  repoFromRemote,
  sessionLink,
  statusText,
} from './place'
import type { Place } from './place'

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

// Remote Control, in a session on your machine: on from the start where your
// settings say so (remoteControlAtStartup, which only your own settings can
// turn on), then as /remote-control leaves it.
// shortcut: the engine tells a plugin nothing of Remote Control, so a launch
// with --rc or `claude remote-control` goes unseen; read it from the engine once it can.
let isRemoteControlOn = false

const showRemoteControl = async ($: EngineInterface, isOn: boolean): Promise<void> => {
  isRemoteControlOn = isOn
  $.ui.status(statusText(await getPlace($), isOn))
  $.ui.invalidate('ui.render')
}

// A session on this machine has a claude.ai id only while Remote Control is on,
// so it is read at each ask. shortcut: the engine has no API for it, so this
// reads Claude Code's own record of the session (~/.claude/sessions/<pid>.json,
// "bridgeSessionId"), undocumented; drop it once the engine gives the id.
const findLink = async ($: EngineInterface, p: Place): Promise<string | null> => {
  if (p.sessionId !== null) return sessionLink(p.sessionId)
  try {
    const pid = (await $.process.hookEnv()).CLAUDE_PID
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
    if (pid === undefined || !/^\d+$/.test(pid)) return null
    const record: unknown = JSON.parse(await $.fs.read(`${config}/sessions/${pid}.json`))
    const id = (record as { bridgeSessionId?: unknown } | null)?.bridgeSessionId
    return typeof id === 'string' ? sessionLink(id) : null
  } catch {
    return null
  }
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
    const rc = p.isCloud ? '' : `\n${remoteControlLabel(isRemoteControlOn)}`
    const link = await findLink($, p)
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

export const register: Register = (on, options) => {
  const root = typeof options.workspaceRoot === 'string' && options.workspaceRoot !== ''
    ? options.workspaceRoot
    : '$HOME/dev'
  const workspaces = typeof options.workspaces === 'string' ? options.workspaces : ''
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
    const atStartup = p.isCloud ? false : await $.settings.read({ key: 'remoteControlAtStartup' })
    await showRemoteControl($, atStartup === true)
    return next(e)
  })

  on('command.run', { command: 'remote-control' }, async ($, e, next) => {
    const result = await next(e)
    if ((await getPlace($)).isCloud) return result
    const isOn = remoteControlFromOutput(result.text ?? '')
    if (isOn === null) $.ui.log(`/remote-control said nothing on or off: ${result.text ?? '(no text)'}`, { to: 'debug' })
    else await showRemoteControl($, isOn)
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const p = await getPlace($)
    const { Box, Text } = $.ui.resolve(e)
    const color = p.isCloud ? '#b45309' : '#15803d'
    return (
      <Box backgroundColor={color} paddingX={1}>
        <Text color="#ffffff" weight="semibold">
          {label(p)}
        </Text>
        <Text color="#ffffff">
          {p.isCloud
            ? ' · /go-local moves it to your machine'
            : ` · ${remoteControlLabel(isRemoteControlOn)} · /go-cloud moves it to the cloud`}
        </Text>
      </Box>
    )
  })
}
