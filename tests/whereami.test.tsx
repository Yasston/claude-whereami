import type { AgentInfo, CommandRunResult, SessionContextBreakdown } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const COMPOSE = {
  model: 'm',
  promptModel: 'm',
  surfaces: [],
  outputStyle: { name: 'default', isKeepingCodingInstructions: true },
  traits: [],
} as const

const RUN = {
  command: 'go-local',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

const BAND = {
  plugin: 'whereami',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

type TestOn = Parameters<typeof mock.env>[0]
type Prompt = { text: string; origin: unknown }

// Stands for the engine's prompt.submit: records what the plugin asks Claude,
// and lets it in, or drops it with the reason given.
const recordPrompts = (on: TestOn, drop?: string) => {
  const prompts: Prompt[] = []
  on('prompt.submit', (_, e) => {
    prompts.push({ text: e.text, origin: e.origin })
    return drop === undefined ? { text: e.text } : { drop }
  })
  return prompts
}

// The steps reach Claude either way: as a turn started as the person's own, or,
// where the engine refuses a prompt while a command runs (Claude Code 2.1.353
// does), as notes for their next message, which the output asks them to send.
const stepsSent = (result: CommandRunResult, prompts: Prompt[]): string => {
  if (prompts.length > 0) {
    expect(prompts[0]?.origin).toMatchObject({ kind: 'plugin', asUser: true })
    expect(result.context).toBeUndefined()
    return prompts[0]?.text ?? ''
  }
  expect(result.text).toContain('Send Claude any message (such as: go) and it starts.')
  expect(result.context).toHaveLength(1)
  return result.context?.[0] ?? ''
}

const CLOUD_RUN = { ...RUN, command: 'go-cloud' } as const

const GITHUB_REPO = {
  value: { root: '/home/me/shop', remote: 'https://github.com/acme/shop.git', internal: false, name: null },
} as const

test('on the laptop the band says LOCAL with the machine name, and offers /go-cloud', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /LOCAL on/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'my-laptop' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-cloud to move to cloud/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Remote Control OFF/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-local/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('in a cloud container the band says CLOUD, and offers /go-local', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /CLOUD container/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '(runner-abc)' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-local to move to your machine/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-cloud/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Remote Control/ })).toBeUndefined()
    await ui.unmount()
  }
})

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('/go-local in the cloud gives the command and has Claude push', async ($, on) => {
  mock.env(on, {
    HOSTNAME: 'runner-abc',
    CLAUDE_CODE_REMOTE: 'true',
    CLAUDE_CODE_REMOTE_SESSION_ID: 'session_01ABC',
  })
  on('session.repo', () => ({
    value: {
      root: '/home/user/shop',
      remote: 'http://local_proxy@127.0.0.1:8080/git/acme/shop',
      internal: false,
      name: null,
    },
  }))
  const prompts = recordPrompts(on)
  const result = await $.command.run(RUN)
  expect(result.text).toContain(
    'D="$HOME/dev/shop"; [ -d "$D/.git" ] || git clone https://github.com/acme/shop.git "$D"; cd "$D" && claude --teleport session_01ABC',
  )
  expect(stepsSent(result, prompts)).toContain('git push -u origin <branch>')
})

test('/go-local uses a listed checkout', { options: { workspaces: 'acme/shop=$HOME/work/rg' } }, async ($, on) => {
  mock.env(on, { CLAUDE_CODE_REMOTE: 'true', HOSTNAME: 'c' })
  on('session.repo', () => ({
    value: { root: '/r', remote: 'git@github.com:acme/shop.git', internal: false, name: null },
  }))
  recordPrompts(on)
  const result = await $.command.run(RUN)
  expect(result.text).toContain('D="$HOME/work/rg"')
  expect(result.text).toContain('claude --teleport\n')
})

test('/go-local on the laptop has nothing to move', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const prompts = recordPrompts(on)
  const result = await $.command.run(RUN)
  expect(result.text).toContain('already runs on my-laptop')
  expect(result.context).toBeUndefined()
  expect(prompts).toEqual([])
})

test('/go-cloud on the laptop has Claude commit, then continue in the cloud', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('session.repo', () => GITHUB_REPO)
  const prompts = recordPrompts(on)
  const result = await $.command.run(CLOUD_RUN)
  expect(result.text).toContain('Moving this session to the cloud (acme/shop)')
  const steps = stepsSent(result, prompts)
  expect(steps).toContain('never on main')
  expect(steps).toContain('mcp__ccd_session__move_to_cloud')
  expect(steps).toContain('claude --cloud')
  expect(steps).toContain('never run it yourself')
  expect(steps).toContain('driven over Remote Control')
})

test('/go-cloud in a cloud container has nothing to move', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const prompts = recordPrompts(on)
  const result = await $.command.run(CLOUD_RUN)
  expect(result.text).toContain('already runs in a cloud container (runner-abc)')
  expect(prompts).toEqual([])
})

test('/go-cloud outside a repository with a remote says so', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('session.repo', () => ({ value: null }))
  const prompts = recordPrompts(on)
  const result = await $.command.run(CLOUD_RUN)
  expect(result.text).toContain('no git repository with a remote')
  expect(prompts).toEqual([])
})

test('where the prompt is dropped, the steps wait for the next message', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('session.repo', () => GITHUB_REPO)
  const prompts = recordPrompts(on, 'a turn is running')
  const result = await $.command.run(CLOUD_RUN)
  expect(stepsSent(result, [])).toContain('mcp__ccd_session__move_to_cloud')
  expect(prompts.length).toBeLessThanOrEqual(1)
})

// Stands for the engine at session start, with these surfaces attached: records
// the panes opened and the themes set.
const startWith = async (
  $: Engine,
  on: TestOn,
  surfaces: readonly ('terminal' | 'desktop')[],
) => {
  const opened: unknown[] = []
  const themes: unknown[] = []
  on('session.surfaces', () => ({ value: surfaces }))
  on('ui.open', (_, e) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start(START)
  return { opened, themes }
}

test('the three commands and the tool are registered', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const registered: string[] = []
  on('command.register', (_, e) => {
    registered.push(e.name)
    return { value: { command: e.name } }
  })
  const tools: string[] = []
  on('tool.register', (_, e) => {
    tools.push(e.name)
    return { value: { tool: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start(START)
  const result = await $.command.run({ ...RUN, command: 'whereami' })
  expect(result.text).toContain('CLOUD container (runner-abc)')
  expect(registered).toEqual(['whereami', 'go-local', 'go-cloud'])
  expect(tools).toEqual(['command'])
})

test('the pane opens, small, where the desktop app draws, and sets the strip', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const { opened, themes } = await startWith($, on, ['desktop'])
  expect(opened).toEqual([
    expect.objectContaining({ id: 'whereami', title: 'Where am I', placement: 'widget', columns: 24 }),
  ])
  expect(themes).toEqual([expect.objectContaining({ backdrop: { scene: 'strip', glass: false } })])
})

test('the pane opens as wide as the setting says', { options: { paneWidth: 40 } }, async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const { opened } = await startWith($, on, ['desktop'])
  expect(opened).toEqual([expect.objectContaining({ id: 'whereami', columns: 40 })])
})

test('in a terminal no pane opens', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const { opened } = await startWith($, on, ['terminal'])
  expect(opened).toEqual([])
})

test('the pane opens when the desktop app attaches later', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const surfaces: ('terminal' | 'desktop')[] = []
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  const { opened } = await startWith($, on, surfaces)
  expect(opened).toEqual([])
  surfaces.push('desktop')
  await $.session.attach({ surface: 'desktop', clientId: 'page-1' })
  expect(opened).toEqual([expect.objectContaining({ id: 'whereami' })])
})

const PANE = {
  plugin: 'whereami',
  component: 'Pane',
  requestId: 'whereami',
  props: {
    title: 'Where am I',
    isFocused: false,
    bodyColumns: 33,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 31 },
    view: {},
  },
} as const

test('in the cloud the pane says CLOUD, with the band\'s hint and the session\'s link in blue', async ($, on) => {
  mock.env(on, {
    HOSTNAME: 'runner-abc',
    CLAUDE_CODE_REMOTE: 'true',
    CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01AbC',
  })
  mock.clock(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The place in one row, the hint flush right in its own column.
  const place = await ui.find({ type: 'Text', text: '☁ CLOUD container (runner-abc)' })
  expect(place?.props.size).toBe('footnote')
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://claude.ai/code/session_01AbC')
  expect((await ui.find({ type: 'Text', text: 'Open this session' }))?.props.color).toBe('#3b82f6')
  // The hint sits in the band, white on its color.
  const hint = await ui.find({ type: 'Text', text: '/go-local to move' })
  expect([hint?.props.color, hint?.props.size]).toEqual(['#ffffff', 'caption'])
  // The only buttons fold sections: none moves the session (Q-13).
  const buttons = await ui.findAll({ type: 'Button' })
  expect(buttons.every(button => String(button.key).startsWith('fold:'))).toBe(true)
  await ui.unmount()
})

test('on the laptop the pane says LOCAL with the band\'s hint, and no link off Remote Control', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  mock.clock(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: '💻 LOCAL on my-laptop' }))?.props.size).toBe('footnote')
  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: 'Remote Control OFF' }))?.props.size).toBe('caption')
  expect((await ui.find({ type: 'Text', text: '/go-cloud to move' }))?.props.color).toBe('#ffffff')
  await ui.unmount()
})

// Stands for git, gh and du on a branch with a pull request.
const GIT = '# branch.oid abc\n# branch.head feature/x\n# branch.upstream origin/feature/x\n# branch.ab +2 -0\n# stash 1\n' +
  '1 M. N... 100644 100644 100644 a b lib.ts\n1 .M N... 100644 100644 100644 a b app.ts\n? new.txt\n'
const LOG = `abc1234\t${Date.parse('2026-12-19T07:00:00Z') / 1000}\tFix the export button\n`
const PR = '[16,"open",null,"https://github.com/acme/app/pull/16","abc123"]'
const agent = (id: string, description: string, status: 'running' | 'completed'): AgentInfo => ({
  id, description, status, type: 'Explore', kind: 'local_agent', taskStatus: status, label: '', startTime: 0,
  cwd: '/w/app', tokenCount: 0, tokenSamples: [], hasRow: true,
})

// du -sk of the repository and of what Claude keeps for the project.
const DU: Record<string, string> = {
  '/w/app': '1408\t/w/app\n',
  '/c/projects/-w-app': '10328\t/c/projects/-w-app\n',
  '/c/file-history/s': '512\t/c/file-history/s\n',
  '/c/uploads/s': '2048\t/c/uploads/s\n',
  '/mnt/project-files': '',
  '/mnt/project-files/': '17408\t/mnt/project-files/\n',
}

const commandOutput = (argv: readonly string[]): string => {
  const [command, , target = ''] = argv
  if (command === 'git') return argv[1] === 'log' ? LOG : GIT
  if (command === 'du') return DU[target] ?? ''
  if (command === 'gh' && target === 'repos/acme/app/pulls?head=acme%3Afeature%2Fx&state=all&per_page=1') return PR
  if (command === 'gh' && target.startsWith('repos/acme/app/commits/abc123/')) return '["success","failure","pending"]'
  return ''
}

test('in the cloud the pane shows git, the PR, context, limits, cost, work, plugins, storage and the container\'s uptime', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01AbC' })
  const now = Date.parse('2026-12-19T10:00:00Z')
  const clock = mock.clock(on, { now })
  on('session.repo', () => ({
    value: { root: '/w/app', remote: 'https://github.com/acme/app.git', internal: false, name: 'app' },
  }))
  on('session.info', () => ({ value: { transcriptPath: '/c/projects/-w-app/s.jsonl' } }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  // Only what the plugins block reads of a breakdown.
  const breakdown = {
    skills: { skillFrontmatter: [{ name: 'finance:audit', source: 'plugin', pluginName: 'finance', tokens: 1355 }] },
    mcpTools: [],
  } as unknown as SessionContextBreakdown
  on('session.usage', (_, e) => ({
    value: {
      startedAt: now - 70 * 60_000,
      context: { tokens: 210_000, window: 1_000_000, percent: 21, breakdown: e.breakdown === undefined ? undefined : breakdown },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 10, resetsAt: '2026-12-19T14:00:00Z' },
        { kind: 'seven_day', percentUsed: 92, resetsAt: '2026-12-21T00:00:00Z' },
      ],
      cost: { usd: 15.566 },
      promptCache: { isWarm: true, expiresAt: now + 42 * 60_000, ttl: '1h', recacheTokens: 138_900 },
    },
  }))
  // The engine's plugin list; the pane's own state goes on to the kit's.
  on('state.get', (_, e, next) => {
    const { plugin, key } = e as { plugin: string; key: string }
    if (plugin !== 'engine' || key !== 'plugins') return next(e)
    const plugins = [
      { name: 'finance', scope: 'synced', state: 'enabled' },
      { name: 'cc-plugin-verbs', scope: 'builtin', state: 'enabled' },
      { name: 'broken', scope: 'user', state: 'failed' },
    ]
    return { value: { version: 1, value: plugins } } as unknown as ReturnType<typeof next>
  })
  on('agent.list', () => ({
    value: [
      agent('a1', 'Review the diff', 'running'),
      agent('a2', 'Done already', 'completed'),
    ],
  }))
  on('fs.read', (_, e) => ({ value: e.path === '/proc/uptime' ? '2520.5 100.0\n' : '' }))
  // One session of the project, with checkpoints and uploads; no temporary folder.
  const entry = (name: string, kind: 'file' | 'dir') => ({ name, kind, size: 0, mtimeMs: 0, isLink: false })
  on('fs.list', (_, e) => ({
    value: e.path === '/c/projects/-w-app'
      ? [entry('s.jsonl', 'file'), entry('s', 'dir')]
      : e.path === '/tmp' ? [entry('claude-1000', 'dir')] : [],
  }))
  on('fs.exists', (_, e) => ({ value: e.path in DU }))
  const wake = (name: string, session: string) =>
    ({ name, enabled: true, persistent_session_id: session, next_run_at: '2026-12-19T10:12:00Z' })
  on('mcp.call', (_, e) => ({
    value: {
      isError: false,
      content: [{
        type: 'text',
        text: e.tool !== 'list_triggers' ? '' : JSON.stringify({
          data: [wake('Check the deploy again', 'session_01AbC'), wake('Another thread', 'session_09Zz')],
        }),
      }],
    },
  }))
  on('process.run', (_, e) => ({
    value: { exitCode: 0, stdout: commandOutput(e.argv), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('classic.Stop', () => ({}))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  await startWith($, on, ['desktop'])
  // A skill used after the start shows at the next slow reading, two minutes on.
  await $.skill.prompt({ skill: 'finance:audit', text: 'x'.repeat(6800), frontmatter: {}, source: 'plugin' })
  await clock.advance(120_000)
  await $.classic.Stop({
    stop_hook_active: false,
    effort: { level: 'high' },
    background_tasks: [{ id: 't1', type: 'shell', status: 'running', description: 'npm test' }],
    session_crons: [{ id: 'c1', schedule: '0 9 * * *', recurring: true, prompt: 'Check the deploy' }],
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The plugins and the storage fold, closed at first, their totals on the button.
  for (const text of [
    '▸ Git', ' · feature/x · 3 changed · 2 to push',
    '▸ Plugins', ' · 1 loaded · 3.1k tokens', '▸ Storage footprint', ' · 14 MB here · 17 MB shared',
    '▸ Agents, tasks and reminders', ' · 1 agent · 1 task · 2 reminders',
  ]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'finance · 3.1k' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Branch feature/x' })).toBeUndefined()
  for (const key of ['fold:Git', 'fold:Plugins', 'fold:Storage footprint', 'fold:Agents, tasks and reminders']) await ui.press({ key })
  // Storage opens on its places, each folded with its size.
  for (const text of [
    '▸ On this container', ' · 14 MB', '▸ On your laptop', ' · 0 KB', '▸ Project files (shared)', ' · 17 MB',
  ]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Repository 1.4 MB' })).toBeUndefined()
  for (const key of ['fold:On this container', 'fold:On your laptop', 'fold:Project files (shared)']) await ui.press({ key })
  for (const text of ['None of this session', 'Every thread of the project']) expect(await ui.find({ type: 'Text', text })).toBeDefined()
  for (const text of [
    'acme/app', 'Branch feature/x', 'Upstream origin/feature/x', '2 to push',
    '1 staged · 1 modified · 1 untracked', '1 stash', 'Last commit abc1234 · 3 h 2 min ago', 'Fix the export button',
    '21% of 1M', 'Opus 5.5 · effort high',
    '5-hour 10% · resets in 3 h 58 min', 'Weekly 92% · resets in 1 d 13 h',
    '$15.57 · 1 h 12 min', 'Cache warm · lapses in 40 min',
    '   finance:audit · ≈1.7k',
    'Agent: Review the diff', 'Task: npm test', 'Reminder: Check the deploy',
    'Reminder: Check the deploy again · in 10 min',
    'Repository 1.4 MB', 'Conversations 10 MB', 'Checkpoints 512 KB', 'Uploads 2.0 MB',
    'Container up 42 min',
    'finance · 3.1k',
  ]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Agent: Done already' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Another thread/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /cc-plugin-verbs|broken/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Temporary files/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Keep warm: add cache-tax to your claude.ai account' })).toBeDefined()
  const pr = await ui.find({ type: 'Text', text: '#16 open · 1 passed, 1 failing, 1 running' })
  expect(pr?.props.color).toBe('#3b82f6')
  const hrefs = (await ui.findAll({ type: 'Link' })).map(link => link.props.href)
  expect(hrefs).toContain('https://github.com/acme/app/pull/16')
  expect(hrefs).toContain('https://github.com/acme/app')
  await ui.unmount()
})

test('on the laptop outside a repository, the pane leaves out git, the disk and the container\'s uptime', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  mock.clock(on)
  on('session.repo', () => ({ value: null }))
  on('session.info', () => ({ value: { transcriptPath: '' } }))
  await startWith($, on, ['desktop'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Git' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Storage footprint/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^Container up/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: ' · none' })).toBeDefined()
  await ui.unmount()
})

// Stands for cache-tax's /keepwarm: records the runs and answers as it does.
const keepWarmRuns = (on: TestOn) => {
  const runs: string[] = []
  on('command.run', { command: 'keepwarm' }, (_, e) => {
    runs.push(e.args)
    return { text: e.args === 'off' ? 'keepwarm is off' : 'keepwarm on for 6h00m, a ping 50m after each idle stretch' }
  })
  return runs
}

// A laptop session with a warm cache and cache-tax among its loaded plugins.
const withCacheTaxLoaded = (on: TestOn) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const clock = mock.clock(on)
  on('session.repo', () => ({ value: null }))
  on('session.info', () => ({ value: { transcriptPath: '' } }))
  on('session.usage', (_, e) => ({
    value: {
      startedAt: clock.now(),
      context: { tokens: 1000, window: 200_000, percent: 1, breakdown: e.breakdown === undefined ? undefined : { mcpTools: [] } as unknown as SessionContextBreakdown },
      rateLimits: [],
      promptCache: { isWarm: true, expiresAt: clock.now() + 3_600_000, ttl: '1h' } as const,
    },
  }))
  on('state.get', (_, e, next) => {
    const { plugin, key } = e as { plugin: string; key: string }
    if (plugin !== 'engine' || key !== 'plugins') return next(e)
    return { value: { version: 1, value: [{ name: 'cache-tax', scope: 'synced', state: 'enabled' }] } } as unknown as ReturnType<typeof next>
  })
}

test('with cache-tax loaded, the pane turns its keep-warm on and off', async ($, on) => {
  withCacheTaxLoaded(on)
  const runs = keepWarmRuns(on)
  await startWith($, on, ['desktop'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Cache warm · lapses in 1 h' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Keep warm (cache-tax): not set here' })).toBeDefined()
  await ui.press({ key: 'keep-warm' })
  expect(await ui.find({ type: 'Text', text: 'Keep warm (cache-tax): on' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^keepwarm on for 6h00m/ })).toBeDefined()
  await ui.press({ key: 'keep-warm' })
  expect(await ui.find({ type: 'Text', text: 'Keep warm (cache-tax): off' })).toBeDefined()
  expect(runs).toEqual(['', 'off'])
  await ui.unmount()
})

test('where cache-tax gives its state, the pane shows it all, and the button follows it', async ($, on) => {
  withCacheTaxLoaded(on)
  let keepwarm: 'on' | 'off' = 'off'
  // Stands for cache-tax: its status on $ (engine.create), and its /keepwarm.
  on('engine.create', async (_, e, next) => ({
    ...(await next(e)),
    cacheTax: {
      status: async () => ({
        keepwarm, leftMs: keepwarm === 'on' ? 6 * 3_600_000 : 0, always: false, alwaysMs: null, autoWarm: true,
        guard: 'refuse', guardFloorUsd: null, guardLimits: null, cold: false, cacheTtlMs: 3_600_000,
        stopped: null, coldWrites: 2, pingSkipped: false, idlePingUsd: null,
      }),
    },
  }))
  on('command.run', { command: 'keepwarm' }, (_, e) => {
    keepwarm = e.args === 'off' ? 'off' : 'on'
    return { text: keepwarm === 'on' ? 'keepwarm on for 6h00m' : 'keepwarm is off' }
  })
  await startWith($, on, ['desktop'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Keep warm (cache-tax): off' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '▸ cache-tax' })).toBeDefined()
  await ui.press({ key: 'fold:cache-tax' })
  expect(await ui.find({ type: 'Text', text: 'Cold message: asks first' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Cold writes this session: 2' })).toBeDefined()
  await ui.press({ key: 'keep-warm' })
  expect(await ui.find({ type: 'Text', text: 'Keep warm (cache-tax): on · 6 h left' })).toBeDefined()
  expect((await ui.find({ type: 'Button', key: 'keep-warm' }))?.text).toBe('Turn off')
  await ui.unmount()
})

const BACKDROP = {
  plugin: 'whereami',
  component: 'Backdrop',
  props: { scene: 'strip', plugin: 'whereami', glass: false },
} as const

test('the strip is half-transparent amber in the cloud', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const ui = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const source = String((await ui.find({ type: 'Svg' }))?.props.source)
  expect(source).toContain('fill="#b45309"')
  expect(source).toContain('fill-opacity="0.5"')
  await ui.unmount()
})

test('the strip is green on the laptop', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const ui = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  expect(String((await ui.find({ type: 'Svg' }))?.props.source)).toContain('fill="#15803d"')
  await ui.unmount()
})

test('another mod\'s scene is left to it', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>theirs</Text>
  })
  const ui = await $.ui.mount({
    ...BACKDROP,
    props: { ...BACKDROP.props, plugin: 'other' },
    surface: 'desktop',
  })
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'theirs' })).toBeDefined()
  await ui.unmount()
})

test('in the cloud, a thread title gets the cloud mark, once', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const titles: string[] = []
  on('tool.call', (_, e) => {
    titles.push((e as { title?: string }).title ?? '')
    return { result: {} }
  })
  await $.tool.call({ tool: 'mcp__hearthbot__rename_thread', title: 'Fix Safari export' } as never)
  await $.tool.call({ tool: 'mcp__hearthbot__rename_thread', title: '☁ Fix Safari export' } as never)
  expect(titles).toEqual(['☁ Fix Safari export', '☁ Fix Safari export'])
})

test('on the laptop, thread titles stay as they are', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const titles: string[] = []
  on('tool.call', (_, e) => {
    titles.push((e as { title?: string }).title ?? '')
    return { result: {} }
  })
  await $.tool.call({ tool: 'mcp__hearthbot__rename_thread', title: 'Fix Safari export' } as never)
  expect(titles).toEqual(['Fix Safari export'])
})

test('in a cloud thread, the model is asked to mark it; outside a thread, not', async ($, on) => {
  mock.env(on, { CLAUDE_CODE_REMOTE: 'true', HOSTNAME: 'c' })
  on('prompt.compose', () => ({ sections: [] }))
  const { sections } = await $.prompt.compose({
    ...COMPOSE,
    tools: ['Bash', 'mcp__hearthbot__rename_thread'],
  })
  expect(sections.map(s => s.id)).toContain('whereami:mark-title')
  const solo = await $.prompt.compose({ ...COMPOSE, tools: ['Bash'] })
  expect(solo.sections).toEqual([])
})

test('in a thread on the laptop, the model is told about the commands, not the mark', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('prompt.compose', () => ({ sections: [] }))
  const { sections } = await $.prompt.compose({
    ...COMPOSE,
    tools: ['mcp__hearthbot__rename_thread'],
  })
  expect(sections.map(s => s.id)).toEqual(['whereami:thread-commands'])
  const solo = await $.prompt.compose({ ...COMPOSE, tools: ['Bash'] })
  expect(solo.sections).toEqual([])
})

// A command typed in a project thread reaches Claude as a relayed message, so
// Claude asks the tool, which answers what the command would have said.
const askTool = async ($: { tool: { call: (e: never) => Promise<unknown> } }, command: string) => {
  const answer = await $.tool.call({ tool: 'mcp__whereami__command', command } as never)
  return answer as { result?: string; isError?: boolean; text?: string }
}

test('in a thread, the tool answers /go-local on the laptop with nothing to move', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const answer = await askTool($, 'go-local')
  expect(answer.result).toContain('Reply to the person with this, as it is:')
  expect(answer.result).toContain('already runs on my-laptop')
  expect(answer.result).not.toContain('Then do these steps')
})

test('in a thread, the tool answers /go-cloud with the text and the steps', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('session.repo', () => GITHUB_REPO)
  const answer = await askTool($, 'go-cloud')
  expect(answer.result).toContain('Moving this session to the cloud (acme/shop)')
  expect(answer.result).toContain('Then do these steps:')
  expect(answer.result).toContain('mcp__ccd_session__move_to_cloud')
})

test('the tool refuses a command that is not one of the three', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  const answer = await askTool($, 'rm')
  expect(answer.isError).toBe(true)
  expect(answer.text).toContain('whereami, go-local, go-cloud')
})

test('/whereami gives a cloud session its link, from its cse_ id', async ($, on) => {
  mock.env(on, { HOSTNAME: 'c', CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01AbC' })
  const result = await $.command.run({ ...RUN, command: 'whereami' })
  expect(result.text).toContain('Open this session: https://claude.ai/code/session_01AbC')
})

// What Claude Code keeps for a running session, with the Remote Control id when it is on;
// none, where its file can't be read.
const sessionRecords = (on: TestOn, records: (object | null)[]) => {
  const read: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '4242' } }))
  on('fs.read', (_, e) => {
    read.push(e.path)
    const record = records[read.length - 1] ?? null
    if (record === null) throw new Error('ENOENT')
    return { value: JSON.stringify(record) }
  })
  return read
}

test('/whereami on the laptop gives the Remote Control session its link', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop', HOME: '/home/me' })
  const read = sessionRecords(on, [{ pid: 4242, bridgeSessionId: 'session_01XyZ' }])
  const result = await $.command.run({ ...RUN, command: 'whereami' })
  expect(read).toEqual(['/home/me/.claude/sessions/4242.json'])
  expect(result.text).toContain('Open this session: https://claude.ai/code/session_01XyZ')
})

test('/whereami on the laptop gives no link without Remote Control, or with an odd id', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop', HOME: '/home/me' })
  const records = [{ pid: 4242 }, null, { bridgeSessionId: 'session_1;rm -rf' }]
  sessionRecords(on, records)
  for (const _ of records) {
    const result = await $.command.run({ ...RUN, command: 'whereami' })
    expect(result.text).toContain('LOCAL on my-laptop')
    expect(result.text).not.toContain('claude.ai')
  }
})

test('on the laptop, the band shows Remote Control ON and the link while the session has its id', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop', HOME: '/home/me' })
  sessionRecords(on, [{ bridgeSessionId: 'session_01XyZ' }, { pid: 4242 }])
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', { command: 'remote-control' }, () => ({ text: 'Remote Control disconnected.' }))
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Remote Control ON/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'https://claude.ai/code/session_01XyZ' })).toBeDefined()
  await $.command.run({ ...RUN, command: 'remote-control' })
  expect(await ui.find({ type: 'Text', text: /Remote Control OFF/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /claude.ai/ })).toBeUndefined()
  await ui.unmount()
})
