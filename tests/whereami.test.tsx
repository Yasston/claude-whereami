import type { CommandRunResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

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
    const text = await ui.find({ type: 'Text', text: /LOCAL/ })
    expect(text?.text).toContain('my-laptop')
    expect(await ui.find({ type: 'Text', text: /\/go-cloud moves it to the cloud/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Remote Control off/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-local/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('in a cloud container the band says CLOUD, and offers /go-local', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const text = await ui.find({ type: 'Text', text: /CLOUD/ })
    expect(text?.text).toContain('runner-abc')
    expect(await ui.find({ type: 'Text', text: /\/go-local moves it to your machine/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\/go-cloud/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Remote Control/ })).toBeUndefined()
    await ui.unmount()
  }
})

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('on the laptop, Remote Control shows on where the settings start it', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  on('settings.read', () => ({ value: { remoteControlAtStartup: true } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Remote Control on/ })).toBeDefined()
  await ui.unmount()
  expect((await $.command.run({ ...RUN, command: 'whereami' })).text).toContain('Remote Control on')
})

test('on the laptop, the band follows what /remote-control leaves', async ($, on) => {
  mock.env(on, { HOSTNAME: 'my-laptop' })
  let said = 'Remote Control is connected.'
  on('command.run', { command: 'remote-control' }, () => ({ text: said }))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await $.command.run({ ...RUN, command: 'remote-control' })
  expect(await ui.find({ type: 'Text', text: /Remote Control on/ })).toBeDefined()
  said = 'Remote Control disconnected.'
  await $.command.run({ ...RUN, command: 'remote-control' })
  expect(await ui.find({ type: 'Text', text: /Remote Control off/ })).toBeDefined()
  said = 'Something else entirely.'
  await $.command.run({ ...RUN, command: 'remote-control' })
  expect(await ui.find({ type: 'Text', text: /Remote Control off/ })).toBeDefined()
  await ui.unmount()
})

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

test('no pane opens, and the three commands and the tool are registered', async ($, on) => {
  mock.env(on, { HOSTNAME: 'runner-abc', CLAUDE_CODE_REMOTE: 'true' })
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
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
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const result = await $.command.run({ ...RUN, command: 'whereami' })
  expect(result.text).toContain('CLOUD container (runner-abc)')
  expect(opened).toEqual([])
  expect(registered).toEqual(['whereami', 'go-local', 'go-cloud'])
  expect(tools).toEqual(['command'])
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
