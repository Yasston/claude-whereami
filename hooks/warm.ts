import type { EngineInterface, SessionPromptCache, Timer } from 'claude-code'

// Keeps Claude's prompt cache warm while the person is away. A little before
// the cache lapses, a fork asks the model for one dot over the conversation as
// last sent: it reads the cached conversation, which renews the cache, and
// adds nothing to it. The beats stop a set time after the person's last message.

/** How long before the cache lapses a beat runs. */
export const BEAT_BEFORE_MS = 5 * 60_000

// No effort named: a fork at another level than the session's may write the
// whole conversation to the cache again (ModelForkRequest's remarks).
const BEAT_PROMPT = 'You have no tools. Answer straight away, without thinking it over, with a single dot.'

/** The keep-warm's state: when it stops, how many beats ran, and the next one's timer. */
export type KeepWarm = { until: number; beats: number; timer: Timer | null }

/**
 * When the next beat is due, or null when none should run: nothing cached, a
 * cache that lives 5 minutes (beats would cost more than they save), or a cache
 * that lapses after the keep-warm stops.
 */
export const nextBeat = (cache: SessionPromptCache | undefined, until: number): number | null => {
  if (cache?.isWarm !== true || cache.ttl !== '1h' || cache.expiresAt === undefined) return null
  const at = cache.expiresAt - BEAT_BEFORE_MS
  return at < until ? at : null
}

/**
 * Arms the timer for the next beat, or runs it when it is due. After a beat
 * that did not move the cache, it stops rather than beat again at once.
 */
export async function keepWarm($: EngineInterface, warm: KeepWarm, mayBeat = true): Promise<void> {
  warm.timer?.cancel()
  warm.timer = null
  const at = nextBeat((await $.session.usage()).promptCache, warm.until)
  if (at === null) return
  const wait = at - (await $.clock.now())
  if (wait > 0) {
    warm.timer = $.clock.after(wait, () => void keepWarm($, warm).catch(() => undefined))
    return
  }
  if (!mayBeat) return
  const reply = await $.model.fork({ prompt: BEAT_PROMPT })
  if (!reply.isAnswered) {
    $.ui.log(`keep-warm: no beat (${reply.reason})`, { to: 'debug' })
    return
  }
  warm.beats += 1
  await keepWarm($, warm, false)
}
