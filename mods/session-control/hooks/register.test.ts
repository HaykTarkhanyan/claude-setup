import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

const EFFORT = { tool: 'mcp__session-control__set_effort', tool_use_id: 'u1' } as const
const COMPACT = { tool: 'mcp__session-control__compact', tool_use_id: 'u2' } as const
const STATUS = { tool: 'mcp__session-control__status', tool_use_id: 'u3' } as const

// Stands for the engine: answers each event and keeps what reached it
function engine(on: On, answers: { drop?: string; compactFails?: string; usageFails?: string; clearsMeanwhile?: true } = {}) {
  const seen = { efforts: [] as unknown[], compacts: [] as string[], prompts: [] as string[], log: [] as string[], conversation: 's1' }
  on('turn.step', async function* (_, e) {
    seen.efforts.push(e.effort)
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', (_, e) => {
    seen.log.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('session.id', () => ({ value: seen.conversation }))
  on('session.usage', () => {
    if (answers.usageFails !== undefined) throw new Error(answers.usageFails)
    return { value: { startedAt: 0, context: { tokens: 300, window: 1000, percent: 30 }, rateLimits: [] } }
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('command.run', (_, e) => {
    if (e.command !== 'compact') return { text: '' }
    if (answers.compactFails !== undefined) throw new Error(answers.compactFails)
    seen.compacts.push(e.args)
    if (answers.clearsMeanwhile) seen.conversation = 's2'
    return { text: '' }
  })
  on('prompt.submit', (_, e) => {
    if (answers.drop !== undefined) return { drop: answers.drop }
    seen.prompts.push(e.text)
    return { text: e.text }
  })
  return seen
}

async function step($: Engine, effort: 'low' | 'high' | 'xhigh', agentId?: string): Promise<void> {
  const stream = $.turn.step({
    turnId: 't1', index: 0, model: 'claude-opus-5-6', messageCount: 1, effort, ...(agentId === undefined ? {} : { agentId }),
  })
  for await (const _ of stream) { /* read to the end, as the engine does */ }
}

const turnEnd = (reason: 'answer' | 'aborted') => ({ turnId: 't1', reason, answer: '', durationMs: 1 }) as never
const typed = (args: string) => ({ command: 'effort', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }) as never
const cleared = { reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as never

test('set_effort rewrites main requests only, and default undoes it', async ($, on) => {
  const seen = engine(on)
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'low' })
  await step($, 'xhigh')
  await step($, 'xhigh', 'agent-1')
  await $.tool.run({ ...EFFORT, level: 'default' })
  await step($, 'xhigh')
  expect(seen.efforts).toEqual(['xhigh', 'low', 'xhigh', 'xhigh'])
})

test('a level the person picks afterwards wins and stays', async ($, on) => {
  const seen = engine(on)
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'low' })
  await step($, 'high')
  await step($, 'xhigh')
  expect(seen.efforts).toEqual(['xhigh', 'high', 'xhigh'])
})

test('/effort wins when it names the level the session already had, /effort status does not', async ($, on) => {
  const seen = engine(on)
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'low' })
  await $.command.run(typed('status'))
  await step($, 'xhigh')
  await $.command.run(typed('xhigh'))
  await step($, 'xhigh')
  expect(seen.efforts).toEqual(['xhigh', 'low', 'xhigh'])
})

test('/clear drops the level of the old conversation', async ($, on) => {
  const seen = engine(on)
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'low' })
  await $.session.end(cleared)
  await step($, 'xhigh')
  expect(seen.efforts).toEqual(['xhigh', 'xhigh'])
})

test('an unknown level is refused, and so is max', async ($, on) => {
  engine(on)
  for (const level of ['turbo', 'max']) {
    const answer = await $.tool.run({ ...EFFORT, level })
    expect(answer.deny).toMatch(/Unknown level/)
  }
})

test('status tells this turn and the next one apart', async ($, on) => {
  engine(on)
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'low' })
  const usage = { contextTokens: 300, contextWindow: 1000, contextPercent: 30 }
  const read = async () => JSON.parse(String((await $.tool.run(STATUS)).result))
  expect(await read()).toEqual({ ...usage, effortThisTurn: 'xhigh', effortNextTurn: 'low', effortSetByClaude: true })
  await step($, 'xhigh')
  await $.tool.run({ ...EFFORT, level: 'default' })
  expect(await read()).toEqual({ ...usage, effortThisTurn: 'low', effortNextTurn: 'xhigh', effortSetByClaude: false })
})

test('compact ends the turn, compacts after it, then continues', async ($, on) => {
  const seen = engine(on)
  const clock = mock.clock(on)
  const answer = await $.tool.run({ ...COMPACT, instructions: 'keep the plan', continue_with: 'go on' })
  expect(answer.isEnd).toBe(true)
  expect(seen.compacts).toEqual([])
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  expect(seen.compacts).toEqual(['keep the plan'])
  expect(seen.prompts).toEqual(['go on'])
})

test('set_effort with continue_with ends the turn and sends the prompt', async ($, on) => {
  const seen = engine(on)
  const clock = mock.clock(on)
  const answer = await $.tool.run({ ...EFFORT, level: 'low', continue_with: 'go on' })
  expect(answer.isEnd).toBe(true)
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  expect(seen.compacts).toEqual([])
  expect(seen.prompts).toEqual(['go on'])
})

test('a second call in the same reply is refused and the first one survives', async ($, on) => {
  const seen = engine(on)
  const clock = mock.clock(on)
  await step($, 'xhigh')
  await $.tool.run({ ...COMPACT, instructions: 'first', continue_with: 'go on' })
  expect((await $.tool.run({ ...EFFORT, level: 'low', continue_with: 'other' })).deny).toMatch(/already ends this turn/)
  expect((await $.tool.run({ ...COMPACT, instructions: 'second' })).deny).toMatch(/already ends this turn/)
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  await step($, 'xhigh')
  expect(seen.compacts).toEqual(['first'])
  expect(seen.prompts).toEqual(['go on'])
  expect(seen.efforts).toEqual(['xhigh', 'xhigh'])
})

test('an interrupted turn drops the compaction and says so', async ($, on) => {
  const seen = engine(on)
  const clock = mock.clock(on)
  await $.tool.run({ ...COMPACT, instructions: 'keep the plan' })
  await $.turn.complete(turnEnd('aborted'))
  await clock.advance(1)
  expect(seen.compacts).toEqual([])
  expect(seen.log.join()).toMatch(/not carried on/)
})

test('a refused follow-up prompt is reported', async ($, on) => {
  const seen = engine(on, { drop: 'blocked by a hook' })
  const clock = mock.clock(on)
  await $.tool.run({ ...COMPACT, instructions: 'keep the plan', continue_with: 'go on' })
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  expect(seen.log.join()).toMatch(/blocked by a hook/)
})

test('the follow-up prompt never lands in another conversation', async ($, on) => {
  const seen = engine(on, { clearsMeanwhile: true })
  const clock = mock.clock(on)
  await $.tool.run({ ...COMPACT, instructions: 'keep the plan', continue_with: 'go on' })
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  expect(seen.prompts).toEqual([])
  expect(seen.log.join()).toMatch(/cleared or replaced/)
})

test('a compaction that cannot run is reported and sends no follow-up', async ($, on) => {
  const seen = engine(on, { compactFails: 'past a limit' })
  const clock = mock.clock(on)
  await $.tool.run({ ...COMPACT, instructions: 'keep the plan', continue_with: 'go on' })
  await $.turn.complete(turnEnd('answer'))
  await clock.advance(1)
  expect(seen.prompts).toEqual([])
  expect(seen.log.join()).toMatch(/not carried on/)
})
