// Pure helpers: where the session runs, and the command that brings a cloud
// session back to your machine. No engine calls, so tests can use them alone.

export type Place = {
  isCloud: boolean
  machine: string
  /** The cloud session's claude.ai id (session_...), when there is one. */
  sessionId: string | null
}

export type Repo = { slug: string; cloneUrl: string }

/** Where the session runs, in two rows: the place, then the machine. */
export const labelRows = (p: Place): [string, string] =>
  p.isCloud ? ['☁ CLOUD container', `(${p.machine})`] : ['💻 LOCAL on', p.machine]

export const label = (p: Place): string => labelRows(p).join(' ')

/** Remote Control is a local session's: a cloud one is on claude.ai already. */
export const remoteControlLabel = (isOn: boolean): string =>
  `Remote Control ${isOn ? 'ON' : 'OFF'}`

/** What the band and the pane say beside the place: the command that moves the session. */
export const placeHint = (p: Place, isRemoteControlOn: boolean): string =>
  p.isCloud
    ? '/go-local to move to your machine'
    : `${remoteControlLabel(isRemoteControlOn)} · /go-cloud to move to cloud`

/** The pane's shorter hint, one row each, so its small band leaves room for the place. */
export const paneHint = (p: Place, isRemoteControlOn: boolean): string[] =>
  p.isCloud ? ['/go-local to move'] : [remoteControlLabel(isRemoteControlOn), '/go-cloud to move']

/** The status line: where the session runs and, on your machine, Remote Control. */
export const statusText = (p: Place, isRemoteControlOn: boolean): string =>
  p.isCloud ? label(p) : `${label(p)} · ${remoteControlLabel(isRemoteControlOn)}`

/** owner/repo from a remote URL: GitHub, SSH, or the cloud's git proxy. */
export const repoFromRemote = (remote: string | null): Repo | null => {
  if (remote === null) return null
  const cleaned = remote.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  const parts = cleaned.split(/[/:]/).filter(part => part !== '')
  const name = parts.at(-1)
  const owner = parts.at(-2)
  if (name === undefined || owner === undefined) return null
  const slug = `${owner}/${name}`
  return { slug, cloneUrl: `https://github.com/${slug}.git` }
}

/** Parses "owner/repo=folder, owner2/repo2=folder2"; malformed pairs are skipped. */
export const parseWorkspaces = (text: string): Map<string, string> => {
  const map = new Map<string, string>()
  for (const pair of text.split(',')) {
    const at = pair.indexOf('=')
    if (at <= 0) continue
    const slug = pair.slice(0, at).trim().toLowerCase()
    const folder = pair.slice(at + 1).trim()
    if (slug !== '' && folder !== '') map.set(slug, folder)
  }
  return map
}

export const localFolder = (repo: Repo, root: string, workspaces: string): string => {
  const listed = parseWorkspaces(workspaces).get(repo.slug.toLowerCase())
  if (listed !== undefined) return listed
  const name = repo.slug.split('/').at(-1) ?? repo.slug
  return `${root.replace(/\/+$/, '')}/${name}`
}

// Double quotes keep $HOME working while spaces stay safe; ", \, ` and $( are refused.
const isShellSafe = (text: string): boolean => !/["\\`]|\$\(/.test(text)

/** One line to paste in a terminal on your machine. */
export const goLocalCommand = (
  repo: Repo,
  folder: string,
  sessionId: string | null,
): string | null => {
  if (!isShellSafe(folder)) return null
  if (sessionId !== null && !/^[A-Za-z0-9_-]+$/.test(sessionId)) return null
  const teleport = sessionId === null ? 'claude --teleport' : `claude --teleport ${sessionId}`
  return (
    `D="${folder}"; ` +
    `[ -d "$D/.git" ] || git clone ${repo.cloneUrl} "$D"; ` +
    `cd "$D" && ${teleport}`
  )
}

/** The mark a cloud thread's title starts with, so the thread list shows it. */
export const CLOUD_MARK = '☁'

/** The title with the cloud mark in front, once. */
export const cloudTitle = (title: string): string => {
  const trimmed = title.trim()
  return trimmed.startsWith(CLOUD_MARK) ? trimmed : `${CLOUD_MARK} ${trimmed}`
}

/** A project's rename-thread tool, whatever its server's prefix. */
export const isRenameThread = (tool: string): boolean => /^mcp__.+__rename_thread$/.test(tool)

/** The session's page on claude.ai, which opens in place in the desktop app. */
export const sessionName = (sessionId: string | null): string | null => {
  const match = sessionId === null ? null : /^(?:cse|session)_([A-Za-z0-9]+)$/.exec(sessionId)
  return match === null ? null : `session_${match[1]}`
}

export const sessionLink = (sessionId: string | null): string | null => {
  const name = sessionName(sessionId)
  return name === null ? null : `https://claude.ai/code/${name}`
}
