import type { Elements, RenderNode } from 'claude-code'

import { cacheLine, gitLine, keepWarmLine, limitLine, modelName, prLine, size, span, tokens } from './facts'
import type { Facts } from './gather'
import { labelRows } from './place'
import type { Place } from './place'

// What the band and the pane draw, from their facts. The elements come from
// the surface that asks, so the same rows serve the terminal and the desktop app.

type Ui = Pick<Elements['desktop'], 'Box' | 'Link' | 'Text'>

const WHITE = '#ffffff'
const HIGH = '#b91c1c'

/** The place in two rows, white on its color's ground: the band's left, the pane's head. */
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

/** A level: a bar of the color, as wide as the percentage, red from 90 %. */
const level = ({ Box }: Ui, percent: number, color: string) => (
  <Box backgroundColor="promptBorder" width="100%" height={0.3}>
    <Box backgroundColor={percent >= 90 ? HIGH : color} width={`${Math.min(100, Math.round(percent))}%`} height={0.3} />
  </Box>
)

/** The pane's facts, section by section; a section with nothing to show is left out. */
export const factSections = (ui: Ui, f: Facts, now: number, color: string): RenderNode[] => {
  const { Link, Text } = ui
  const line = (text: string) => <Text size="footnote" wrap="truncate">{text}</Text>
  const sections: (RenderNode | null)[] = []

  const git: RenderNode[] = []
  if (f.git !== null) git.push(line(f.git.branch ?? 'no branch (detached)'), line(gitLine(f.git)))
  if (f.pr !== null) {
    git.push(<Link href={f.pr.url}><Text size="footnote" color={color} underline>{prLine(f.pr)}</Text></Link>)
  }
  sections.push(git.length === 0 ? null : section(ui, 'Git', git))

  const context = f.usage?.context
  const model = [f.model === null ? '' : modelName(f.model), f.effort === null ? '' : `effort ${f.effort}`]
    .filter(part => part !== '').join(' · ')
  sections.push(context === undefined && model === '' ? null : section(ui, 'Context', [
    ...(context === undefined ? [] : [
      line(`${context.percent ?? 0}% of ${tokens(context.window)}`),
      level(ui, context.percent ?? 0, color),
    ]),
    ...(model === '' ? [] : [line(model)]),
  ]))

  const limits = f.usage?.rateLimits ?? []
  sections.push(limits.length === 0 ? null : section(ui, 'Usage limits', limits.flatMap(limit => [
    line(limitLine(limit.kind, limit.percentUsed, limit.resetsAt, now)),
    level(ui, limit.percentUsed, color),
  ])))

  if (f.usage !== null) {
    const cost = f.usage.cost === undefined ? '' : `$${f.usage.cost.usd.toFixed(2)} · `
    const cache = f.usage.promptCache
    sections.push(section(ui, 'Session', [
      line(`${cost}${span(now - f.usage.startedAt)}`),
      ...(cache === undefined ? [] : [line(cacheLine(cache, now))]),
      ...(f.warm === null ? [] : [line(keepWarmLine(f.warm, now))]),
    ]))
  }

  const work = [
    ...f.agents.map(agent => line(`Agent: ${agent.description}`)),
    ...f.tasks.map(task => line(`Task: ${task}`)),
    ...f.reminders.map(reminder => line(`Reminder: ${reminder}`)),
    ...f.scheduled.map(wake => line(`Reminder: ${wake.name} · in ${span(wake.at - now)}`)),
  ]
  sections.push(section(ui, 'Agents, tasks and reminders', work.length === 0 ? [line('None')] : work))

  if (f.plugins.length > 0) {
    sections.push(section(ui, 'Plugins: tokens in context', f.plugins.flatMap(plugin => [
      line(`${plugin.name} · ${tokens(plugin.tokens)}${plugin.state === 'enabled' ? '' : ` · ${plugin.state}`}`),
      ...plugin.skills.map(skill => line(`   ${skill.name} · ≈${tokens(skill.tokens)}`)),
    ])))
  }

  if (f.disk !== null) {
    sections.push(section(ui, 'On disk', [line(`Repository ${size(f.disk.repo)}`), line(`Claude's files ${size(f.disk.claude)}`)]))
  }
  if (f.container !== null) {
    sections.push(section(ui, 'Container', [
      line(`${size(f.container.used)} used · ${size(f.container.available)} left`),
      line(`Up ${span(f.container.upMs)}`),
    ]))
  }
  return sections.filter((s): s is RenderNode => s !== null)
}
