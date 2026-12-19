import type { AgentInfo, EngineInterface, SessionUsage } from 'claude-code'

import { parseDu, parseGit, pluginUses } from './facts'
import type { CacheTaxStatus, Git, PluginUse, Pr } from './facts'

// Reads the pane's facts through Claude Code. Each reader answers null, or
// nothing, where its source is missing (no repository, no gh, not signed in):
// the pane then leaves that line out.

/** What a turn's end tells a settings hook, and nothing else does: classic.Stop's input. */
export type TurnEnd = {
  effort: string | null
  tasks: readonly string[]
  reminders: readonly string[]
}

/**
 * What the project takes on disk, in KiB: its folder, and what Claude keeps for
 * it, every session of the project's: the conversations (with subagents' and
 * saved tool output), the checkpoints of files Claude edited, the uploads, and
 * the sessions' temporary folders.
 */
export type Storage = {
  repo: number | null
  conversations: number
  checkpoints: number
  uploads: number
  temporary: number
  /** The project's shared folder, which every thread of a project mounts; null where there is none. */
  projectFiles: number | null
}

/** A wake scheduled for this cloud session on claude.ai (send_later, a scheduled task). */
export type Scheduled = { name: string; at: number }

export type Facts = TurnEnd & {
  /** The repository on GitHub, owner/name, from the remote. */
  repo: string | null
  git: Git | null
  pr: Pr | null
  usage: SessionUsage | null
  model: string | null
  agents: readonly AgentInfo[]
  storage: Storage | null
  scheduled: readonly Scheduled[]
  plugins: readonly PluginUse[]
  /** How long the cloud container has run; null on the laptop. */
  containerUpMs: number | null
  cacheTax: CacheTaxStatus | null
}

export const NO_FACTS: Facts = {
  repo: null, git: null, pr: null, usage: null, model: null, agents: [], storage: null, scheduled: [], plugins: [], containerUpMs: null,
  cacheTax: null, effort: null, tasks: [], reminders: [],
}

const RUNNING = new Set<AgentInfo['status']>(['pending', 'running', 'waiting'])

/** A command's output, or null where it can't start, fails or runs past 20 s. */
async function run($: EngineInterface, argv: readonly string[], cwd?: string): Promise<string | null> {
  try {
    const ran = await $.process.run(argv, { cwd, timeoutMs: 20_000 })
    return ran.exitCode === 0 ? ran.stdout : null
  } catch {
    return null
  }
}

const settle = async <T>(read: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await read()
  } catch {
    return fallback
  }
}

/** The quick facts, read every half minute and after each turn. */
export async function readQuick(
  $: EngineInterface,
  root: string | null,
  isCloud: boolean,
): Promise<Pick<Facts, 'git' | 'usage' | 'model' | 'agents' | 'containerUpMs' | 'cacheTax'>> {
  const git = root === null ? null : await run($, ['git', 'status', '--porcelain=v2', '--branch', '--show-stash'], root)
  const log = root === null || git === null ? null : await run($, ['git', 'log', '-1', '--format=%h%x09%ct%x09%s'], root)
  const uptime = isCloud ? await settle(() => $.fs.read('/proc/uptime'), '') : ''
  const upSeconds = Number(uptime.split(' ')[0])
  return {
    git: git === null ? null : parseGit(git, log ?? ''),
    usage: await settle(() => $.session.usage(), null),
    model: await settle(() => $.session.model(), null),
    agents: (await settle(() => $.agent.list(), [])).filter(agent => RUNNING.has(agent.status)),
    containerUpMs: uptime === '' || !Number.isFinite(upSeconds) ? null : upSeconds * 1000,
    cacheTax: await readCacheTax($),
  }
}

/**
 * cache-tax's state where it is loaded: it adds `cacheTax` to `$` at engine.create. Null without
 * it, or where its status fails.
 */
export async function readCacheTax($: EngineInterface): Promise<CacheTaxStatus | null> {
  try {
    // @ts-expect-error: `cacheTax` is typed only for a plugin that lists cache-tax as a dependency,
    // and a dependency that is off or absent disables its dependent: WhereAmI must load without it.
    return (await $.cacheTax.status()) as CacheTaxStatus
  } catch {
    return null
  }
}

/** The branch's pull request on GitHub and its checks, through gh; null without one. */
async function readPr($: EngineInterface, slug: string, branch: string): Promise<Pr | null> {
  const head = encodeURIComponent(`${slug.split('/')[0]}:${branch}`)
  const found = await run($, ['gh', 'api', `repos/${slug}/pulls?head=${head}&state=all&per_page=1`,
    '--jq', '.[0] // empty | [.number, .state, .merged_at, .html_url, .head.sha]'])
  if (found === null || found.trim() === '') return null
  const [number, state, mergedAt, url, sha]: unknown[] = JSON.parse(found) as unknown[]
  if (typeof number !== 'number' || typeof url !== 'string' || typeof sha !== 'string') return null
  const checks = await run($, ['gh', 'api', `repos/${slug}/commits/${sha}/check-runs?per_page=100`,
    '--jq', '[.check_runs[] | .conclusion // "pending"]'])
  const list: unknown = checks === null ? [] : JSON.parse(checks)
  return {
    number,
    url,
    state: mergedAt !== null ? 'merged' : state === 'open' ? 'open' : 'closed',
    checks: Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string') : [],
  }
}

/**
 * The wakes claude.ai holds for this cloud session (`session_...`), through
 * the claude-code-remote server a cloud session has; none elsewhere.
 */
async function readScheduled($: EngineInterface, session: string): Promise<Scheduled[]> {
  const listed = await $.mcp.call('claude-code-remote', 'list_triggers', {})
  const data: unknown = (JSON.parse(listed.content[0]?.text ?? '{}') as { data?: unknown }).data
  if (!Array.isArray(data)) return []
  return data.flatMap((entry: { name?: unknown; enabled?: unknown; persistent_session_id?: unknown; next_run_at?: unknown }) =>
    entry.enabled === true && entry.persistent_session_id === session &&
    typeof entry.name === 'string' && typeof entry.next_run_at === 'string'
      ? [{ name: entry.name, at: Date.parse(entry.next_run_at) }]
      : [])
}

/** The KiB the paths that exist take, together; 0 for none. */
async function sizeOf($: EngineInterface, paths: readonly string[]): Promise<number> {
  const there: string[] = []
  for (const path of paths) if (await settle(() => $.fs.exists(path), false)) there.push(path)
  return there.length === 0 ? 0 : parseDu((await run($, ['du', '-sk', ...there])) ?? '')
}

// It can be a symlink: du measures what it points to only through a trailing slash.
const PROJECT_FILES = '/mnt/project-files'

/**
 * The project's storage. Claude keeps its conversations in `<config>/projects/<project>/`,
 * one `<session>.jsonl` each; its checkpoints and uploads under `<config>/file-history/<session>`
 * and `<config>/uploads/<session>`; its temporary folders in `/tmp/claude-<user>/<project>`.
 * A project thread also mounts the project's shared folder, kept by claude.ai, at PROJECT_FILES.
 */
async function readStorage($: EngineInterface, root: string | null, transcript: string): Promise<Storage | null> {
  const parent = (path: string): string => path.slice(0, path.lastIndexOf('/'))
  const projectDir = parent(transcript)
  if (projectDir === '' && root === null) return null
  const config = parent(parent(projectDir))
  const project = projectDir.slice(projectDir.lastIndexOf('/') + 1)
  const listed = projectDir === '' ? [] : await settle(() => $.fs.list(projectDir), [])
  const sessions = listed.filter(e => e.kind === 'file' && e.name.endsWith('.jsonl')).map(e => e.name.slice(0, -6))
  const tmp = await settle(() => $.fs.list('/tmp'), [])
  return {
    repo: root === null ? null : await sizeOf($, [root]),
    conversations: projectDir === '' ? 0 : await sizeOf($, [projectDir]),
    checkpoints: await sizeOf($, sessions.map(id => `${config}/file-history/${id}`)),
    uploads: await sizeOf($, sessions.map(id => `${config}/uploads/${id}`)),
    temporary: project === '' ? 0 : await sizeOf($, tmp
      .filter(e => e.kind === 'dir' && e.name.startsWith('claude-'))
      .map(e => `/tmp/${e.name}/${project}`)),
    projectFiles: await settle(() => $.fs.exists(PROJECT_FILES), false)
      ? parseDu((await run($, ['du', '-sk', `${PROJECT_FILES}/`])) ?? '')
      : null,
  }
}

/** The plugins the session loaded, and their tokens, from Claude Code's own count (as /context's, estimated locally). */
async function readPlugins($: EngineInterface, skillsUsed: ReadonlyMap<string, number>): Promise<PluginUse[]> {
  const plugins = (await $.state.get({ plugin: 'engine', key: 'plugins' })).value ?? []
  const breakdown = (await $.session.usage({ breakdown: 'summary' })).context.breakdown
  return breakdown === undefined ? [] : pluginUses(plugins, breakdown, skillsUsed)
}

/** The slow facts, read every two minutes: the pull request, the storage, the cloud's wakes, the plugins. */
export async function readSlow(
  $: EngineInterface,
  root: string | null,
  slug: string | null,
  branch: string | null,
  session: string | null,
  skillsUsed: ReadonlyMap<string, number>,
): Promise<Pick<Facts, 'pr' | 'storage' | 'scheduled' | 'plugins'>> {
  const transcript = await settle(async () => (await $.session.info()).transcriptPath, '')
  return {
    pr: slug === null || branch === null ? null : await settle(() => readPr($, slug, branch), null),
    storage: await settle(() => readStorage($, root, transcript), null),
    scheduled: session === null ? [] : await settle(() => readScheduled($, session), []),
    plugins: await settle(() => readPlugins($, skillsUsed), []),
  }
}

/** Reads classic.Stop's input: the effort, background tasks and session reminders. */
export const readTurnEnd = (e: {
  effort?: { level: string }
  background_tasks?: readonly { description: string }[]
  session_crons?: readonly { prompt: string; recurring: boolean }[]
}): TurnEnd => ({
  effort: e.effort?.level ?? null,
  tasks: (e.background_tasks ?? []).map(task => task.description),
  reminders: (e.session_crons ?? []).map(cron => cron.prompt),
})
