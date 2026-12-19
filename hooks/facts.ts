// The pane's facts, as words: pure readings of what git, du, df and Claude
// Code answer, so tests read them without a session.

/** The working copy: its branch, how many files changed, and what is not pushed. */
export type Git = {
  branch: string | null
  changed: number
  /** Commits the upstream lacks; null when the branch has no upstream. */
  ahead: number | null
}

/** Reads `git status --porcelain=v2 --branch`. */
export const parseGit = (porcelain: string): Git => {
  const lines = porcelain.split('\n').filter(line => line !== '')
  const head = lines.find(line => line.startsWith('# branch.head '))?.slice(14) ?? null
  const ab = lines.find(line => line.startsWith('# branch.ab '))
  return {
    branch: head === '(detached)' ? null : head,
    changed: lines.filter(line => !line.startsWith('#')).length,
    ahead: ab === undefined ? null : Number(/\+(\d+)/.exec(ab)?.[1] ?? 0),
  }
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

export const gitLine = (g: Git): string => {
  const changes = g.changed === 0 ? 'no changes' : plural(g.changed, 'changed file')
  const pushed = g.ahead === null ? 'not pushed' : g.ahead === 0 ? 'all pushed' : `${plural(g.ahead, 'commit')} not pushed`
  return `${changes} · ${pushed}`
}

/** A size given in KiB (du -k, df -k), in the unit that reads best. */
export const size = (kib: number): string => {
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = kib
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** A span of time, to the two largest units: "4 min", "1 h 12 min", "2 d 3 h". */
export const span = (ms: number): string => {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`
  return hours % 24 === 0 ? `${Math.floor(hours / 24)} d` : `${Math.floor(hours / 24)} d ${hours % 24} h`
}

/** "claude-opus-5-5[1m]" as "Opus 5.5"; an id of another shape as it is. */
export const modelName = (id: string): string => {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[.*\])?$/.exec(id)
  if (match === null) return id
  const [, family = '', major, minor] = match
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor === undefined ? '' : `.${minor}`}`
}

/** A count of tokens: "785", "1.4k", "200k", "1M". */
export const tokens = (n: number): string =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : `${n}`

/** The prompt cache: "Cache warm · lapses in 42 min", or what a cold one costs the next message. */
export const cacheLine = (cache: { isWarm: boolean; expiresAt?: number; recacheTokens?: number }, now: number): string =>
  cache.isWarm && cache.expiresAt !== undefined
    ? `Cache warm · lapses in ${span(cache.expiresAt - now)}`
    : `Cache cold${cache.recacheTokens === undefined ? '' : ` · next message re-sends ${tokens(cache.recacheTokens)}`}`

const LIMITS: Record<string, string> = { five_hour: '5-hour', seven_day: 'Weekly', spend_limit: 'Spend' }

/** One usage limit: "5-hour 10% · resets in 4 h". Relative, as the session may not know the person's time zone. */
export const limitLine = (kind: string, percent: number, resetsAt: string | undefined, now: number): string => {
  const reset = resetsAt === undefined ? '' : ` · resets in ${span(Date.parse(resetsAt) - now)}`
  return `${LIMITS[kind] ?? kind} ${percent}%${reset}`
}

/** A pull request and its checks: "#16 open · 2 passed, 1 failing". */
export type Pr = { number: number; url: string; state: 'open' | 'closed' | 'merged'; checks: readonly string[] }

const FAILED = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'])

export const prLine = (pr: Pr): string => {
  const failing = pr.checks.filter(c => FAILED.has(c)).length
  const pending = pr.checks.filter(c => c === 'pending').length
  const passed = pr.checks.length - failing - pending
  const parts = [
    passed > 0 ? `${passed} passed` : '',
    failing > 0 ? `${failing} failing` : '',
    pending > 0 ? `${pending} running` : '',
  ].filter(part => part !== '')
  return `#${pr.number} ${pr.state} · ${parts.length === 0 ? 'no checks' : parts.join(', ')}`
}

/** A skill used this session, and about how many tokens its prompt put in the context. */
export type SkillUse = { name: string; tokens: number }

/** A loaded plugin, the tokens it puts in the context, and the skills of it used. */
export type PluginUse = { name: string; tokens: number; skills: readonly SkillUse[] }

/** The name of the group of skills that come with no plugin. */
export const NO_PLUGIN = 'Skills of no plugin'

/** What a context breakdown itemizes, as far as plugins go (`$.session.usage({ breakdown })`). */
export type PluginBreakdown = {
  skills?: { skillFrontmatter: readonly { name: string; pluginName?: string; tokens: number }[] }
  mcpTools: readonly { name: string; serverName: string; tokens: number; isLoaded: boolean }[]
  messageBreakdown?: { toolCallsByType: readonly { name: string; callTokens: number; resultTokens: number }[] }
}

/**
 * Each plugin the person added (not Claude Code's built-in ones) that this session
 * loaded (not one turned off or that failed to load), with the tokens
 * it puts in the context: its skills' listing, its loaded tools' definitions, its
 * tools' calls and results so far, and the prompts of its skills used. A plugin's
 * MCP server is named after it (`plugin:<name>:<server>`, or the plugin's own name
 * for a mod's tools). Skills used that no plugin brought come last, as NO_PLUGIN.
 */
export const pluginUses = (
  plugins: readonly { name: string; scope: string; state: string }[],
  b: PluginBreakdown,
  skillsUsed: ReadonlyMap<string, number> = new Map(),
): PluginUse[] => {
  const owner = (server: string): string => (server.startsWith('plugin:') ? server.split(':')[1] ?? server : server)
  const serverOf = new Map(b.mcpTools.map(tool => [tool.name, tool.serverName]))
  const sum = new Map<string, number>()
  const add = (name: string | undefined, n: number) => {
    if (name !== undefined) sum.set(name, (sum.get(name) ?? 0) + n)
  }
  for (const skill of b.skills?.skillFrontmatter ?? []) add(skill.pluginName, skill.tokens)
  for (const tool of b.mcpTools) if (tool.isLoaded) add(owner(tool.serverName), tool.tokens)
  for (const call of b.messageBreakdown?.toolCallsByType ?? []) {
    const server = serverOf.get(call.name)
    add(server === undefined ? undefined : owner(server), call.callTokens + call.resultTokens)
  }
  const pluginOf = new Map((b.skills?.skillFrontmatter ?? []).map(skill => [skill.name, skill.pluginName]))
  const used = new Map<string, SkillUse[]>()
  for (const [name, n] of skillsUsed) {
    const plugin = pluginOf.get(name) ?? NO_PLUGIN
    add(plugin, n)
    used.set(plugin, [...(used.get(plugin) ?? []), { name, tokens: n }])
  }
  const shown = plugins
    .filter(plugin => plugin.scope !== 'builtin' && plugin.state === 'enabled')
    .map(plugin => ({ name: plugin.name, tokens: sum.get(plugin.name) ?? 0, skills: used.get(plugin.name) ?? [] }))
    .sort((a, b) => b.tokens - a.tokens)
  const loose = used.get(NO_PLUGIN)
  return loose === undefined ? shown : [...shown, { name: NO_PLUGIN, tokens: sum.get(NO_PLUGIN) ?? 0, skills: loose }]
}

/** Used and available KiB from `df -k <folder>`'s second line. */
export const parseDf = (out: string): { used: number; available: number } | null => {
  const fields = out.split('\n')[1]?.trim().split(/\s+/) ?? []
  const used = Number(fields[2])
  const available = Number(fields[3])
  return Number.isFinite(used) && Number.isFinite(available) && fields.length >= 4 ? { used, available } : null
}

/** The KiB of each folder `du -sk` printed, summed. */
export const parseDu = (out: string): number =>
  out.split('\n').reduce((sum, line) => sum + (Number(line.split('\t')[0]) || 0), 0)

/**
 * cache-tax's own state, as its `$.cacheTax.status()` gives it to other mods (2.6.3, its
 * types/index.d.ts). Our reading of the fields we show, not its contract: WhereAmI doesn't list
 * cache-tax as a dependency, so it loads without it.
 */
export type CacheTaxStatus = {
  keepwarm: 'on' | 'off' | 'stopped'
  leftMs: number
  always: boolean
  alwaysMs: number | null
  autoWarm: boolean
  guard: 'refuse' | 'warn'
  guardFloorUsd: number | null
  guardLimits: { reservePercent: number; ceilingUsd: number; fableAndMythos: boolean } | null
  cold: boolean | null
  cacheTtlMs: number | null
  stopped: string | null
  coldWrites: number
  pingSkipped: boolean
  idlePingUsd: number | null
}

const usd = (n: number): string => `$${n < 10 ? n.toFixed(2) : Math.round(n)}`

/** cache-tax's keep-warm in a few words: "on · 5 h 12 min left", "off", "stopped". */
export const cacheTaxSummary = (s: CacheTaxStatus): string =>
  s.keepwarm === 'on' ? `on · ${span(s.leftMs)} left${s.pingSkipped ? ' · paused' : ''}` : s.keepwarm

/** How cache-tax treats a message sent once the cache has gone cold. */
const guardText = (s: CacheTaxStatus): string => {
  const limits = s.guardLimits
  if (s.guard === 'warn') return 'sends it, shows the price'
  if (limits !== null) {
    const fable = limits.fableAndMythos ? '' : ', and on every Fable'
    return `asks at ${limits.reservePercent} % of a plan window left or from ${usd(limits.ceilingUsd)}${fable}`
  }
  return s.guardFloorUsd === null ? 'asks first' : `asks from ${usd(s.guardFloorUsd)}`
}

/** What cache-tax says about this session, one fact a row. */
export const cacheTaxRows = (s: CacheTaxStatus): string[] => [
  s.keepwarm === 'stopped' ? `Keep warm: stopped · ${s.stopped ?? 'no reason given'}` : `Keep warm: ${cacheTaxSummary(s)}`,
  ...(s.pingSkipped ? ['Pings paused at this break\'s spending limit'] : []),
  `Always: ${s.always && s.alwaysMs !== null ? `on · until ${span(s.alwaysMs)} after the last turn` : 'off'}`,
  `After a cold write: ${s.autoWarm ? 'keeps warm 3 h by itself' : 'stays off'}`,
  `Cold message: ${guardText(s)}`,
  `Cache: ${s.cold === null ? 'unknown' : s.cold ? 'cold' : 'warm'}${s.cacheTtlMs === null ? '' : ` · lasts ${span(s.cacheTtlMs)}`}`,
  `Cold writes this session: ${s.coldWrites}`,
  ...(s.idlePingUsd === null || s.idlePingUsd === 0 ? [] : [`Pings this break: ${usd(s.idlePingUsd)}`]),
]
