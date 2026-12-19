import { expect, test } from 'claude-code/testing'

import { cacheLine, cacheTaxRows, cacheTaxSummary, gitLine, limitLine, modelName, parseDf, parseGit, pluginUses, size, span, tokens } from '../hooks/facts'
import type { CacheTaxStatus } from '../hooks/facts'

test('git: a new branch is not pushed, a detached head has no branch', () => {
  expect(gitLine(parseGit('# branch.oid abc\n# branch.head new\n'))).toBe('no changes · not pushed')
  expect(gitLine(parseGit('# branch.head main\n# branch.ab +0 -3\n'))).toBe('no changes · all pushed')
  expect(gitLine(parseGit('# branch.head main\n# branch.ab +1 -0\n? a\n'))).toBe('1 changed file · 1 commit not pushed')
  expect(parseGit('# branch.head (detached)\n').branch).toBeNull()
})

test('model ids read as names, and other ids stay as they are', () => {
  expect(modelName('claude-opus-5-5')).toBe('Opus 5.5')
  expect(modelName('claude-opus-4-8[1m]')).toBe('Opus 4.8')
  expect(modelName('claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5')
  expect(modelName('claude-opus-4-20250514')).toBe('Opus 4')
  expect(modelName('gpt-x')).toBe('gpt-x')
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

test('df without its figures reads as nothing', () => {
  expect(parseDf('df: /x: No such file\n')).toBeNull()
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
