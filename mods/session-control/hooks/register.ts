// session-control: three tools Claude calls on its own session.
//   set_effort  changes the reasoning effort of this session's main conversation
//   compact     compacts the conversation
//   status      context window fill and the effort in force
//
// Effort is rewritten per request in turn.step instead of running /effort, because
// /effort saves the level as the default for every new session.
//
// Both changes need a turn boundary. A compaction runs between turns, and a model that
// takes effort per message gets a new level only with fresh input, to keep the prompt
// cache (measured 2027-01-02 on Opus 5.6). So both tools can end the turn and carry on
// with a prompt.

import type { EngineInterface, ModelEffort, Register } from 'claude-code'

// No max: that one is the person's to set, with /effort
const LEVELS: readonly ModelEffort[] = ['low', 'medium', 'high', 'xhigh']

type Effort = ModelEffort | number | undefined
// What to do once the turn has ended
type Job = { compact?: string; continueWith?: string }

const BUSY = 'Another session-control call already ends this turn. Wait for its follow-up prompt.'

export const register: Register = on => {
  // The session's own level, as the last request came in, before any rewrite here
  let sessionEffort: Effort
  // The level the running turn started at
  let turnEffort: Effort
  // Claude's level, and the session level it was set over
  let override: { level: ModelEffort; over: Effort } | undefined
  let pending: Job | undefined

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await registerTools($)
    return started
  }).catch(($, e, next) => {
    report($, 'its tools are missing', next.error)
    return next(e)
  })

  // A /clear or a resume goes on in this process, with another conversation
  on('session.end', ($, e, next) => {
    sessionEffort = undefined
    turnEffort = undefined
    override = undefined
    pending = undefined
    $.ui.status(undefined)
    return next(e)
  })

  // The person's /effort wins, also when it names the level the session already had
  on('command.run', { command: 'effort' }, ($, e, next) => {
    if (e.origin.kind !== 'plugin' && e.args.trim() !== 'status') {
      override = undefined
      $.ui.status(undefined)
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)

    sessionEffort = e.effort
    // Changed some other way since (the /model slider, a key, the phone): that wins too
    if (override !== undefined && override.over !== e.effort) {
      override = undefined
      $.ui.status(undefined)
    }
    const effort = override?.level ?? e.effort
    if (e.index === 0) turnEffort = effort
    return yield* next(override === undefined ? e : { ...e, effort })
  }).catch(async function* ($, e, next) {
    report($, 'effort was not changed', next.error)
    return yield* next(e)
  })

  on('tool.run', { tool: 'mcp__session-control__set_effort' }, ($, e) => {
    if (e.agentId !== undefined) return { deny: 'Only the main conversation can change its effort.' }
    if (pending !== undefined) return { deny: BUSY }

    const { level, continue_with } = e as { level?: unknown; continue_with?: unknown }
    const known = LEVELS.find(name => name === level)
    if (known === undefined && level !== 'default') return { deny: `Unknown level ${JSON.stringify(level)}. Use ${LEVELS.join(', ')} or default.` }

    override = known === undefined ? undefined : { level: known, over: sessionEffort }
    $.ui.status(known === undefined ? undefined : `effort ${known}, set by Claude`)

    const named = known ?? `the session's own level (${sessionEffort ?? 'model default'})`
    const continueWith = textOf(continue_with)
    if (continueWith === undefined) return { result: `Effort is ${named} from your next turn on. This turn may keep its level.` }

    pending = { continueWith }
    return { result: `Effort is ${named}. This turn ends now and you carry on at that level.`, isEnd: true }
  })

  on('tool.run', { tool: 'mcp__session-control__compact' }, ($, e) => {
    if (e.agentId !== undefined) return { deny: 'Only the main conversation can compact itself.' }
    if (pending !== undefined) return { deny: BUSY }

    const { instructions, continue_with } = e as { instructions?: unknown; continue_with?: unknown }
    const keep = textOf(instructions)
    if (keep === undefined) return { deny: 'instructions is required: say what the summary must keep.' }

    pending = { compact: keep, continueWith: textOf(continue_with) }
    return { result: 'This turn ends now and the conversation is compacted.', isEnd: true }
  })

  on('tool.run', { tool: 'mcp__session-control__status' }, async $ => {
    const { context } = await $.session.usage()
    // A tool's result has to be text
    return {
      result: JSON.stringify({
        contextTokens: context.tokens ?? null,
        contextWindow: context.window,
        contextPercent: context.percent ?? null,
        effortThisTurn: turnEffort ?? null,
        effortNextTurn: override?.level ?? sessionEffort ?? null,
        effortSetByClaude: override !== undefined,
      }),
    }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || pending === undefined) return done

    const job = pending
    pending = undefined
    if (e.reason === 'answer') {
      // Off this hook: the turn waits on it, and the job waits on the turn
      $.clock.after(0, () => void carryOn($, job))
    } else {
      report($, 'not carried on', `the turn ended with "${e.reason}"`)
    }
    return done
  }).catch(($, e, next) => {
    report($, 'not carried on', next.error)
    return next(e)
  })
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

// The transcript and a toast: a failed hook is otherwise only in the debug log
function report($: EngineInterface, what: string, why: unknown): void {
  $.ui.log(`session-control: ${what}: ${String(why)}`)
  $.ui.toast(`session-control: ${what}, see transcript`)
}

async function registerTools($: EngineInterface): Promise<void> {
  await $.tool.register({
    name: 'set_effort',
    description:
      'Change your own reasoning effort for this session (main conversation only, not saved to settings, gone after a resume). ' +
      'Lower it for long mechanical work, raise it for planning, review, creative or uncertain work, and go back afterwards. Rules the person gave you on this come first. ' +
      'The new level starts with your next turn. To switch in the middle of a task give continue_with: that ENDS YOUR TURN and sends you that prompt at the new level. ' +
      '"default" is the level the person picked. Call it alone in your reply.',
    inputSchema: {
      type: 'object',
      properties: {
        level: { type: 'string', enum: [...LEVELS, 'default'] },
        continue_with: { type: 'string', description: 'Prompt sent to you at the new level, to carry on with. Leave out to finish this turn first.' },
      },
      required: ['level'],
    },
    searchHint: 'change own reasoning effort level thinking low medium high xhigh',
  })
  await $.tool.register({
    name: 'compact',
    description:
      'Compact this conversation, as /compact does. It ENDS YOUR TURN: call it alone in your reply, after you have written what the person needs to read. ' +
      'Details not in the summary are lost to you, so first write open details to files, and do it at a natural break. ' +
      'Give continue_with when work is left, or the session sits idle afterwards.',
    inputSchema: {
      type: 'object',
      properties: {
        instructions: { type: 'string', description: 'What the summary must keep: the goal, decisions, open items, file paths, rules the person gave.' },
        continue_with: { type: 'string', description: 'Prompt sent to you after the compaction, to carry on with. Leave out to stop there.' },
      },
      required: ['instructions'],
    },
    searchHint: 'compact own conversation summarize context window free up tokens',
  })
  await $.tool.register({
    name: 'status',
    description: 'How full your context window is (tokens, percent), the reasoning effort of this turn and of the next one.',
    isReadOnly: true,
    searchHint: 'context window usage percent tokens left current effort',
  })
}

async function carryOn($: EngineInterface, job: Job): Promise<void> {
  try {
    const conversation = await $.session.id()
    // Queued like a typed /compact: $.session.compact is refused when a message the
    // person typed meanwhile has already started the next turn
    if (job.compact !== undefined) await $.command.run({ command: 'compact', args: job.compact })

    if (job.continueWith === undefined) return
    if (await $.session.id() !== conversation) throw new Error('the conversation was cleared or replaced')
    const sent = await $.prompt.submit({ text: job.continueWith })
    if (sent.drop !== undefined) throw new Error(`the follow-up prompt was refused: ${sent.drop}`)
  } catch (error) {
    report($, 'not carried on', error)
  }
}
