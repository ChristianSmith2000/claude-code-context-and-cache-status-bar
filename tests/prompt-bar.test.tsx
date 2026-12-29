import { expect, mock, test } from 'claude-code/testing'
import type { ModelCompleteResult, On, SessionUsage } from 'claude-code'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const NOW = Date.parse('2026-01-01T12:00:00Z')
const MINUTE = 60_000

const BAND = {
  plugin: 'prompt-bar',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const NO_TOKENS = {
  input_tokens: 0,
  output_tokens: 0,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
}

const USAGE: SessionUsage = {
  startedAt: NOW,
  context: { tokens: 46_000, window: 200_000, percent: 23 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 47.6, resetsAt: '2026-01-01T15:00:00Z' },
    { kind: 'seven_day', percentUsed: 91, resetsAt: '2026-01-05T00:00:00Z' },
  ],
  promptCache: { isWarm: true, expiresAt: NOW + 60 * MINUTE, ttl: '1h' },
}

/** Stands for the engine: a session, its figures, a prompt box and a model. */
function engine(on: On, options: { draft?: string; usage?: SessionUsage; reply?: ModelCompleteResult } = {}) {
  const clock = mock.clock(on, { now: NOW })
  const seen = {
    clock,
    usage: options.usage ?? USAGE,
    draft: options.draft ?? '',
    asks: [] as { model?: string; prompt: string; system?: string }[],
    toasts: [] as (string | undefined)[],
    duringModel: undefined as undefined | (() => void | Promise<void>),
  }

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: seen.usage }))
  on('session.model', () => ({ value: 'claude-test' }))
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'The login page is in src/login.ts', toolUses: [] },
      { role: 'assistant', text: 'Noted.', toolUses: [] },
    ],
  }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('prompt.read', () => ({ value: { text: seen.draft, cursor: seen.draft.length } }))
  on('prompt.fill', (_, e) => {
    seen.draft = e.text

    return { isFilled: true }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)

    return { value: undefined }
  })
  on('model.complete', async (_, e) => {
    seen.asks.push(e)
    await seen.duringModel?.()

    return {
      value: options.reply ?? {
        isAnswered: true,
        text: 'A stronger prompt.',
        usage: { ...NO_TOKENS, input_tokens: 10, output_tokens: 5 },
      },
    }
  })

  return seen
}

const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const

for (const surface of SURFACES) {
  test(`${surface}: shows the rings, the warm cache and the button`, async ($, on) => {
    const seen = engine(on)
    await $.session.start(START)
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /Context 23%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /5h 48%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /7d 91%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Cache warm 60m/ })).toBeDefined()
    expect((await ui.findAll({ type: 'Svg' })).length).toBe(surface === 'terminal' ? 0 : 3)
    expect(await ui.find({ key: 'master-prompt' })).toBeDefined()
    expect(seen.asks.length).toBe(0)
    await ui.unmount()
  })

  test(`${surface}: Master prompt rewrites the draft and puts it back`, async ($, on) => {
    const seen = engine(on, { draft: 'fix the login page' })
    await $.session.start(START)
    const ui = await $.ui.mount({ ...BAND, surface })
    let labelMeanwhile: string | undefined
    seen.duringModel = async () => {
      labelMeanwhile = (await ui.find({ key: 'master-prompt' }))?.text
    }
    await ui.press({ key: 'master-prompt' })

    expect(seen.asks.length).toBe(1)
    expect(seen.asks[0]?.model).toBe('claude-test')
    expect(seen.asks[0]?.prompt).toContain('fix the login page')
    expect(seen.asks[0]?.prompt).toContain('src/login.ts')
    expect(seen.draft).toBe('A stronger prompt.')
    expect(labelMeanwhile).toContain('Rewriting')
    expect((await ui.find({ key: 'master-prompt' }))?.text).toBe('Master prompt')
    expect(seen.toasts).toEqual([])
    await ui.unmount()
  })
}

test('the cache counts down, goes cold, and warms again with no model call', async ($, on) => {
  const seen = engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  await seen.clock.advance(18 * MINUTE)
  expect(await ui.find({ type: 'Text', text: /warm 42m/ })).toBeDefined()

  await seen.clock.advance(41 * MINUTE + 30_000)
  expect(await ui.find({ type: 'Text', text: /warm 1m/ })).toBeDefined()

  await seen.clock.advance(MINUTE)
  expect(await ui.find({ type: 'Text', text: /cold/ })).toBeDefined()

  seen.usage = {
    ...USAGE,
    promptCache: { isWarm: true, expiresAt: seen.clock.now() + 60 * MINUTE, ttl: '1h' },
  }
  await $.session.measure({ ...seen.usage, changed: ['promptCache'] })
  expect(await ui.find({ type: 'Text', text: /warm 60m/ })).toBeDefined()
  expect(seen.asks.length).toBe(0)
  await ui.unmount()
})

test('figures Claude Code does not have yet show as a dash, and the cache as cold', async ($, on) => {
  engine(on, { usage: { startedAt: NOW, context: { window: 200_000 }, rateLimits: [] } })
  await $.session.start(START)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Context –/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /5h –/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /cold/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a usage window that has reset no longer shows its old figure', async ($, on) => {
  const seen = engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await seen.clock.advance(181 * MINUTE)

  expect(await ui.find({ type: 'Text', text: /5h –/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /7d 91%/ })).toBeDefined()
  await ui.unmount()
})

test('an empty box, a slash command or a shell command calls no model', async ($, on) => {
  const seen = engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  await ui.press({ key: 'master-prompt' })
  seen.draft = '/compact keep the plan'
  await ui.press({ key: 'master-prompt' })

  expect(seen.asks.length).toBe(0)
  expect(seen.draft).toBe('/compact keep the plan')
  seen.draft = 'ls -la'
  const hint = await $.ui.mount({
    plugin: 'prompt-bar',
    surface: 'desktop',
    component: 'PromptHint',
    requestId: 'prompt-hint',
    props: { isDraft: true, isShellMode: true, isWorking: false, hint: '! for shell mode' },
  })
  await ui.press({ key: 'master-prompt' })

  expect(seen.asks.length).toBe(0)
  expect(seen.draft).toBe('ls -la')
  await hint.unmount()
  expect(seen.toasts.length).toBe(3)
  await ui.unmount()
})

test('what the person types during the rewrite is never overwritten', async ($, on) => {
  const seen = engine(on, { draft: 'fix it' })
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  seen.duringModel = () => {
    seen.draft = 'fix it, and add a test'
  }
  await ui.press({ key: 'master-prompt' })

  expect(seen.draft).toBe('fix it, and add a test')
  expect(seen.toasts[0]).toContain('changed')
  await ui.unmount()
})

for (const surface of SURFACES) {
  test(`${surface}: Undo brings the exact draft back, and leaves once the prompt is sent`, async ($, on) => {
    const seen = engine(on, { draft: '  fix it \n' })
    await $.session.start(START)
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'undo' })).toBeUndefined()

    await ui.press({ key: 'master-prompt' })
    expect(seen.draft).toBe('A stronger prompt.')
    await ui.press({ key: 'undo' })
    expect(seen.draft).toBe('  fix it \n')
    expect(await ui.find({ key: 'undo' })).toBeUndefined()

    await ui.press({ key: 'master-prompt' })
    expect(await ui.find({ key: 'undo' })).toBeDefined()
    await $.prompt.submit({ text: seen.draft, origin: { kind: 'composer' }, wait: true })
    expect(await ui.find({ key: 'undo' })).toBeUndefined()
    await ui.unmount()
  })
}

test('a failed call leaves the draft and frees the button', async ($, on) => {
  const seen = engine(on, {
    draft: 'fix it',
    reply: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: NO_TOKENS },
  })
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })

  expect(seen.draft).toBe('fix it')
  expect(seen.toasts[0]).toContain('unchanged')
  expect((await ui.find({ key: 'master-prompt' }))?.text).toBe('Master prompt')
  await ui.unmount()
})

test('a second press stops the rewrite', async ($, on) => {
  const seen = engine(on, { draft: 'fix it' })
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  seen.duringModel = async () => {
    await ui.press({ key: 'master-prompt' })
  }
  await ui.press({ key: 'master-prompt' })

  expect(seen.asks.length).toBe(1)
  expect(seen.draft).toBe('fix it')
  expect(seen.toasts[0]).toContain('Stopped')
  await ui.unmount()
})

test('an attachment placeholder the model drops is put back', async ($, on) => {
  const seen = engine(on, { draft: 'match this [Image #1]' })
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'master-prompt' })

  expect(seen.draft).toBe('A stronger prompt.\n\n[Image #1]')
  await ui.unmount()
})
