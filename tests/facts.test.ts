import { expect, test } from 'claude-code/testing'

import { cacheLine, cacheTaxRows, cacheTaxSummary, gitRows, gitSummary, limitLine, modelName, parseGit, pluginUses, size, span, tokens, workSummary } from '../hooks/facts'
import type { CacheTaxStatus } from '../hooks/facts'

test('git: a new branch is not pushed, a detached head has no branch', () => {
  const now = Date.parse('2026-12-19T10:00:00Z')
  const fresh = parseGit('# branch.oid (initial)\n# branch.head new\n')
  expect(gitSummary(fresh)).toBe('new · clean · not pushed')
  expect(gitRows(fresh, now)).toEqual(['Branch new', 'No upstream: not pushed', 'No uncommitted changes'])
  const main = parseGit('# branch.oid 0123456789abcdef\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +0 -0\n')
  expect(gitSummary(main)).toBe('main · clean · pushed')
  expect(gitRows(main, now)).toEqual(['Branch main', 'Upstream origin/main', 'Nothing to push or pull', 'No uncommitted changes'])
  const detached = parseGit('# branch.oid 0123456789abcdef\n# branch.head (detached)\n')
  expect(detached.branch).toBeNull()
  expect(gitSummary(detached)).toBe('detached at 0123456 · clean')
  expect(gitRows(detached, now)[0]).toBe('Detached at 0123456')
})

test('git: changes by kind, push and pull, stashes and the last commit', () => {
  const now = Date.parse('2026-12-19T10:00:00Z')
  const status = [
    '# branch.oid 0123456789abcdef', '# branch.head feature/x', '# branch.upstream origin/feature/x',
    '# branch.ab +2 -1', '# stash 3',
    '1 M. N... 100644 100644 100644 a b staged.ts', '1 MM N... 100644 100644 100644 a b both.ts',
    '2 R. N... 100644 100644 100644 a b R100 new.ts\told.ts', '1 .M N... 100644 100644 100644 a b edited.ts',
    'u UU N... 100644 100644 100644 100644 a b c clash.ts', '? loose.txt', '',
  ].join('\n')
  const at = Math.floor(Date.parse('2026-12-19T07:00:00Z') / 1000)
  const g = parseGit(status, `abc1234\t${at}\tFix the export button\twith a tab\n`)
  expect(gitSummary(g)).toBe('feature/x · 1 conflict · 2 to push · 1 to pull')
  expect(gitRows(g, now)).toEqual([
    'Branch feature/x', 'Upstream origin/feature/x', '2 to push · 1 to pull',
    '1 conflict · 3 staged · 2 modified · 1 untracked', '3 stashes',
    'Last commit abc1234 · 3 h ago', 'Fix the export button\twith a tab',
  ])
  expect(gitSummary(parseGit('# branch.head main\n# branch.ab +0 -0\n? a\n'))).toBe('main · 1 changed · pushed')
  expect(gitRows(parseGit('# branch.head main\n', `abc1234\t${Math.floor(now / 1000) - 20}\tNow\n`), now)).toContain('Last commit abc1234 · just now')
})

test('model ids read as names, and other ids stay as they are', () => {
  expect(modelName('claude-opus-5-5')).toBe('Opus 5.5')
  expect(modelName('claude-opus-4-8[1m]')).toBe('Opus 4.8')
  expect(modelName('claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5')
  expect(modelName('claude-opus-4-20250514')).toBe('Opus 4')
  expect(modelName('gpt-x')).toBe('gpt-x')
})

test('agents, tasks and reminders are counted kind by kind', () => {
  expect(workSummary(0, 0, 0)).toBe('none')
  expect(workSummary(1, 0, 3)).toBe('1 agent · 3 reminders')
  expect(workSummary(2, 1, 1)).toBe('2 agents · 1 task · 1 reminder')
})

test('sizes, spans and windows read short', () => {
  expect(size(512)).toBe('512 KB')
  expect(size(1408)).toBe('1.4 MB')
  expect(size(62_892_780)).toBe('60 GB')
  expect(span(0)).toBe('0 min')
  expect(span(2 * 3_600_000)).toBe('2 h')
  expect(span(50 * 3_600_000)).toBe('2 d 2 h')
  expect(tokens(785)).toBe('785')
  expect(tokens(1355)).toBe('1.4k')
  expect(tokens(200_000)).toBe('200k')
  expect(tokens(1_000_000)).toBe('1M')
})

test('a limit without a reset time says only how much is used', () => {
  expect(limitLine('spend_limit', 40, undefined, 0)).toBe('Spend 40%')
})

test("each plugin counts its skills, its loaded tools, its tools' calls and results, and its skills used", () => {
  const uses = pluginUses(
    [
      { name: 'finance', scope: 'synced', state: 'enabled' },
      { name: 'whereami', scope: 'synced', state: 'enabled' },
      { name: 'idle', scope: 'user', state: 'failed' },
      { name: 'off', scope: 'user', state: 'disabled' },
      { name: 'cc-plugin-verbs', scope: 'builtin', state: 'enabled' },
    ],
    {
      skills: {
        skillFrontmatter: [
          { name: 'finance:audit', pluginName: 'finance', tokens: 92 },
          { name: 'dataviz', tokens: 400 },
        ],
      },
      mcpTools: [
        { name: 'mcp__plugin_finance_slack__send', serverName: 'plugin:finance:slack', tokens: 300, isLoaded: true },
        { name: 'mcp__plugin_finance_slack__read', serverName: 'plugin:finance:slack', tokens: 900, isLoaded: false },
        { name: 'mcp__whereami__command', serverName: 'whereami', tokens: 137, isLoaded: false },
      ],
      messageBreakdown: { toolCallsByType: [{ name: 'mcp__whereami__command', callTokens: 40, resultTokens: 2000 }] },
    },
    new Map([['finance:audit', 1700], ['way-of-working', 900]]),
  )
  expect(uses).toEqual([
    { name: 'finance', tokens: 2092, skills: [{ name: 'finance:audit', tokens: 1700 }] },
    { name: 'whereami', tokens: 2040, skills: [] },
    { name: 'Skills of no plugin', tokens: 900, skills: [{ name: 'way-of-working', tokens: 900 }] },
  ])
})

const CACHE_TAX: CacheTaxStatus = {
  keepwarm: 'on', leftMs: (5 * 60 + 12) * 60_000, always: false, alwaysMs: null, autoWarm: true,
  guard: 'refuse', guardFloorUsd: null, guardLimits: null, cold: false, cacheTtlMs: 3_600_000,
  stopped: null, coldWrites: 1, pingSkipped: false, idlePingUsd: null,
}

test('cache-tax\'s state reads as one fact a row', () => {
  expect(cacheTaxSummary(CACHE_TAX)).toBe('on · 5 h 12 min left')
  expect(cacheTaxRows(CACHE_TAX)).toEqual([
    'Keep warm: on · 5 h 12 min left',
    'Always: off',
    'After a cold write: keeps warm 3 h by itself',
    'Cold message: asks first',
    'Cache: warm · lasts 1 h',
    'Cold writes this session: 1',
  ])
})

test('cache-tax\'s guard modes, a stopped keep-warm and a paused one read in words', () => {
  const rows = (s: Partial<CacheTaxStatus>) => cacheTaxRows({ ...CACHE_TAX, ...s })
  expect(rows({ guard: 'warn' })).toContain('Cold message: sends it, shows the price')
  expect(rows({ guardFloorUsd: 5 })).toContain('Cold message: asks from $5.00')
  expect(rows({ guardLimits: { reservePercent: 15, ceilingUsd: 20, fableAndMythos: false } }))
    .toContain('Cold message: asks at 15 % of a plan window left or from $20, and on every Fable')
  expect(rows({ keepwarm: 'stopped', stopped: 'a ping read nothing from the cache' })[0])
    .toBe('Keep warm: stopped · a ping read nothing from the cache')
  expect(rows({ pingSkipped: true, idlePingUsd: 0.12 })).toEqual(expect.arrayContaining([
    'Keep warm: on · 5 h 12 min left · paused',
    'Pings paused at this break\'s spending limit',
    'Pings this break: $0.12',
  ]))
  expect(rows({ always: true, alwaysMs: 6 * 3_600_000, cold: null, cacheTtlMs: null, autoWarm: false })).toEqual(expect.arrayContaining([
    'Always: on · until 6 h after the last turn',
    'After a cold write: stays off',
    'Cache: unknown',
  ]))
})

test('the cache says when it lapses, or what a cold one costs', () => {
  expect(cacheLine({ isWarm: true, expiresAt: 42 * 60_000 }, 0)).toBe('Cache warm · lapses in 42 min')
  expect(cacheLine({ isWarm: false, recacheTokens: 138_900 }, 0)).toBe('Cache cold · next message re-sends 139k')
  expect(cacheLine({ isWarm: false }, 0)).toBe('Cache cold')
})
