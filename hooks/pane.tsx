import type { Elements, RenderNode } from 'claude-code'

import { NO_PLUGIN, cacheLine, cacheTaxRows, cacheTaxSummary, gitRows, gitSummary, limitLine, modelName, prLine, size, span, tokens, workSummary } from './facts'
import type { Facts, Storage } from './gather'
import type { KeepWarmState } from '../types'
import { labelRows } from './place'
import type { Place } from './place'

// What the band and the pane draw, from their facts. The elements come from
// the surface that asks, so the same rows serve the terminal and the desktop app.

type Ui = Pick<Elements['desktop'], 'Box' | 'Button' | 'Link' | 'Text'>

const WHITE = '#ffffff'
const HIGH = '#b91c1c'

/** The pane's links and levels: one blue wherever the session runs, apart from the place's amber and green. */
export const ACCENT = '#3b82f6'

/** cache-tax's keep-warm as last switched from the pane, and the switch. */
export type KeepWarm = { state: KeepWarmState; turn: (isOn: boolean) => Promise<unknown> }

/** Which folding sections are open, and how to open or close one. */
export type Fold = { open: ReadonlySet<string>; toggle: (title: string) => Promise<unknown> }

/** The place in two rows, white on its color's ground: the band's left, the pane's head (smaller). */
export const placeRows = ({ Box, Text }: Ui, p: Place) => {
  const [where, machine] = labelRows(p)
  return (
    <Box flexDirection="column">
      <Text color={WHITE} weight="semibold">{where}</Text>
      <Text color={WHITE} weight="semibold">{machine}</Text>
    </Box>
  )
}

const section = ({ Box, Text }: Ui, title: string, rows: readonly RenderNode[]) => (
  <Box flexDirection="column" key={title}>
    <Text size="footnote" weight="semibold" dimColor>{title}</Text>
    {rows}
  </Box>
)

/** A section that folds: its title and a summary on a button that opens or closes it; closed at first. */
const folding = ({ Box, Button, Text }: Ui, title: string, summary: string, rows: readonly RenderNode[], fold: Fold) => {
  const isOpen = fold.open.has(title)
  return (
    <Box flexDirection="column" key={title}>
      <Button key={`fold:${title}`} label={`${title}, ${summary}`} plain onPress={() => fold.toggle(title)}>
        <Text size="footnote" weight="semibold" dimColor>{`${isOpen ? '▾' : '▸'} ${title}`}</Text>
        <Text size="footnote" dimColor>{` · ${summary}`}</Text>
      </Button>
      {isOpen ? rows : null}
    </Box>
  )
}

const STORAGE: readonly [Exclude<keyof Storage, 'repo' | 'projectFiles'>, string][] = [
  ['conversations', 'Conversations'], ['checkpoints', 'Checkpoints'], ['uploads', 'Uploads'], ['temporary', 'Temporary files'],
]

/** A level: a blue bar as wide as the percentage, red from 90 %. */
const level = ({ Box }: Ui, percent: number) => (
  <Box backgroundColor="promptBorder" width="100%" height={0.3}>
    <Box backgroundColor={percent >= 90 ? HIGH : ACCENT} width={`${Math.min(100, Math.round(percent))}%`} height={0.3} />
  </Box>
)

/** The pane's facts, section by section; a section with nothing to show is left out. */
export const factSections = (ui: Ui, f: Facts, isCloud: boolean, now: number, fold: Fold, warm: KeepWarm): RenderNode[] => {
  const { Box, Button, Link, Text } = ui
  const line = (text: string) => <Text size="footnote" wrap="truncate">{text}</Text>
  const sections: (RenderNode | null)[] = []

  const link = (href: string, text: string) => (
    <Link href={href}><Text size="footnote" color={ACCENT} underline wrap="truncate">{text}</Text></Link>
  )
  sections.push(f.git === null ? null : folding(ui, 'Git', gitSummary(f.git), [
    ...(f.repo === null ? [] : [link(`https://github.com/${f.repo}`, f.repo)]),
    ...gitRows(f.git, now).map(line),
    ...(f.pr === null ? [] : [link(f.pr.url, prLine(f.pr))]),
  ], fold))

  const context = f.usage?.context
  const model = [f.model === null ? '' : modelName(f.model), f.effort === null ? '' : `effort ${f.effort}`]
    .filter(part => part !== '').join(' · ')
  sections.push(context === undefined && model === '' ? null : section(ui, 'Context', [
    ...(context === undefined ? [] : [
      line(`${context.percent ?? 0}% of ${tokens(context.window)}`),
      level(ui, context.percent ?? 0),
    ]),
    ...(model === '' ? [] : [line(model)]),
  ]))

  const limits = f.usage?.rateLimits ?? []
  sections.push(limits.length === 0 ? null : section(ui, 'Usage limits', limits.flatMap(limit => [
    line(limitLine(limit.kind, limit.percentUsed, limit.resetsAt, now)),
    level(ui, limit.percentUsed),
  ])))

  // cache-tax's own word where it gives it, else what the pane last switched it to.
  const ct = f.cacheTax
  const isOn = ct === null ? warm.state?.isOn === true : ct.keepwarm === 'on'
  const state = ct !== null ? cacheTaxSummary(ct) : warm.state === null ? 'not set here' : warm.state.isOn ? 'on' : 'off'
  if (f.usage !== null) {
    const cost = f.usage.cost === undefined ? '' : `$${f.usage.cost.usd.toFixed(2)} · `
    const cache = f.usage.promptCache
    sections.push(section(ui, 'Session', [
      line(`${cost}${span(now - f.usage.startedAt)}`),
      ...(f.containerUpMs === null ? [] : [line(`Container up ${span(f.containerUpMs)}`)]),
      ...(cache === undefined ? [] : [line(cacheLine(cache, now))]),
      ...(ct !== null || f.plugins.some(plugin => plugin.name === 'cache-tax')
        ? [
            <Box gap={1} alignItems="center" key="keep-warm">
              <Box flexGrow={1}>{line(`Keep warm (cache-tax): ${state}`)}</Box>
              <Button key="keep-warm" onPress={() => warm.turn(!isOn)}>
                {isOn ? 'Turn off' : 'Turn on'}
              </Button>
            </Box>,
            ...(warm.state === null || warm.state.text === '' ? [] : [<Text size="caption" dimColor wrap="truncate">{warm.state.text}</Text>]),
          ]
        : [<Text size="caption" dimColor>Keep warm: add cache-tax to your claude.ai account</Text>]),
    ]))
  }
  if (ct !== null) sections.push(folding(ui, 'cache-tax', cacheTaxSummary(ct), cacheTaxRows(ct).map(line), fold))

  const work = [
    ...f.agents.map(agent => line(`Agent: ${agent.description}`)),
    ...f.tasks.map(task => line(`Task: ${task}`)),
    ...f.reminders.map(reminder => line(`Reminder: ${reminder}`)),
    ...f.scheduled.map(wake => line(`Reminder: ${wake.name} · in ${span(wake.at - now)}`)),
  ]
  const summary = workSummary(f.agents.length, f.tasks.length, f.reminders.length + f.scheduled.length)
  sections.push(folding(ui, 'Agents, tasks and reminders', summary, work.length === 0 ? [line('None')] : work, fold))

  if (f.plugins.length > 0) {
    const loaded = f.plugins.filter(plugin => plugin.name !== NO_PLUGIN).length
    const total = f.plugins.reduce((sum, plugin) => sum + plugin.tokens, 0)
    sections.push(folding(ui, 'Plugins', `${loaded} loaded · ${tokens(total)} tokens`, f.plugins.flatMap(plugin => [
      line(`${plugin.name} · ${tokens(plugin.tokens)}`),
      ...plugin.skills.map(skill => line(`   ${skill.name} · ≈${tokens(skill.tokens)}`)),
    ]), fold))
  }

  if (f.storage !== null) {
    const s = f.storage
    const rows = [
      ...(s.repo === null ? [] : [line(`Repository ${size(s.repo)}`)]),
      ...STORAGE.filter(([key]) => s[key] > 0).map(([key, name]) => line(`${name} ${size(s[key])}`)),
    ]
    const total = (s.repo ?? 0) + STORAGE.reduce((sum, [key]) => sum + s[key], 0)
    // One section, a subsection a place: what this session keeps is all where it runs, the
    // other place holds none of it, and the shared folder is the project's (Q-19, Q-21).
    const [here, there] = isCloud ? ['On this container', 'On your laptop'] : ['On this laptop', 'On a cloud container']
    const shared = s.projectFiles
    sections.push(folding(ui, 'Storage footprint', [`${size(total)} here`, ...(shared === null ? [] : [`${size(shared)} shared`])].join(' · '), [
      <Box flexDirection="column" paddingLeft={1} key="places">
        {folding(ui, here, size(total), rows, fold)}
        {folding(ui, there, size(0), [line('None of this session')], fold)}
        {shared === null ? null : folding(ui, 'Project files (shared)', size(shared), [line('Every thread of the project')], fold)}
      </Box>,
    ], fold))
  }
  return sections.filter((s): s is RenderNode => s !== null)
}
