import { expect, test } from 'claude-code/testing'

import { cacheLine, gitLine, keepWarmLine, limitLine, modelName, parseDf, parseGit, pluginUses, size, span, tokens } from '../hooks/facts'
import { nextBeat } from '../hooks/warm'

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
    { name: 'finance', state: 'enabled', tokens: 2092, skills: [{ name: 'finance:audit', tokens: 1700 }] },
    { name: 'whereami', state: 'enabled', tokens: 2040, skills: [] },
    { name: 'idle', state: 'failed', tokens: 0, skills: [] },
    { name: 'Skills of no plugin', state: 'enabled', tokens: 900, skills: [{ name: 'way-of-working', tokens: 900 }] },
  ])
})

test('df without its figures reads as nothing', () => {
  expect(parseDf('df: /x: No such file\n')).toBeNull()
})

test('the cache says when it lapses, or what a cold one costs', () => {
  expect(cacheLine({ isWarm: true, expiresAt: 42 * 60_000 }, 0)).toBe('Cache warm · lapses in 42 min')
  expect(cacheLine({ isWarm: false, recacheTokens: 138_900 }, 0)).toBe('Cache cold · next message re-sends 139k')
  expect(cacheLine({ isWarm: false }, 0)).toBe('Cache cold')
  expect(keepWarmLine({ until: 90 * 60_000, beats: 1 }, 0)).toBe('Keeping warm · 1 beat · stops in 1 h 30 min')
  expect(keepWarmLine({ until: 0, beats: 3 }, 0)).toBe('Keep-warm stopped · 3 beats · resumes at your next message')
})

test('a beat is due 5 minutes before an hour-long cache lapses, and only before the keep-warm stops', () => {
  const hour = 3_600_000
  expect(nextBeat({ isWarm: true, expiresAt: hour, ttl: '1h' }, 2 * hour)).toBe(55 * 60_000)
  expect(nextBeat({ isWarm: true, expiresAt: hour, ttl: '1h' }, 55 * 60_000)).toBeNull()
  expect(nextBeat({ isWarm: true, expiresAt: hour, ttl: '5m' }, 2 * hour)).toBeNull()
  expect(nextBeat({ isWarm: false, ttl: '1h' }, 2 * hour)).toBeNull()
  expect(nextBeat(undefined, 2 * hour)).toBeNull()
})
