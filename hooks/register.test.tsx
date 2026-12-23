import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

declare const setTimeout: (run: () => void, ms: number) => unknown

const BAND = { plugin: 'screen-canvas', surface: 'desktop', component: 'AbovePrompt' } as const
// Only what the hook reads: the band's other props do not matter here.
const PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false } as never
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const URL = 'http://localhost:3000/screen-canvas.html'
// The button above the message box is off until the canvas's setting turns it on.
const CANVAS = JSON.stringify({ url: URL, flows: [], openButton: true })

// A project whose canvas is in public/, and a listener that reports its port
// and then one request from the canvas's dialog.
function project(on: On, spawned: unknown[], written: unknown[]) {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.read', (_, e) => (e.path.endsWith('public/screen-canvas.json') ? { value: CANVAS } : { deny: 'missing' }))
  on('fs.write', (_, e) => {
    written.push([e.path, e.text])

    return { value: undefined }
  })
  on('process.spawn', async function* (_, e) {
    spawned.push(e.argv.slice(3))
    yield { stream: 'stdout', text: '{"port": 51234}\n{"flow": "Checkout", "what": "the cart", ' }
    yield { stream: 'stdout', text: '"sizes": ["desktop", "phone"]}\n' }

    return { value: { code: 0, signal: null } }
  })
}

const settle = () => new Promise<void>(resolve => setTimeout(() => resolve(), 100))

test('the canvas dialog lands in the message box, through a listener of this canvas only', async ($, on) => {
  const filled: string[] = []
  const spawned: unknown[] = []
  const written: unknown[] = []
  project(on, spawned, written)
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })

  await $.session.start(START)
  await settle()

  expect(spawned).toEqual([['http://localhost:3000']])
  expect(written).toEqual([['/public/screen-canvas.bridge.json', '{"port":51234}']])
  expect(filled).toEqual(['Add a screen to Screen Canvas\nScreen: the cart\nBoard: Checkout\nSizes: desktop, phone'])
})

test('with autoSend on, the canvas dialog sends the message itself', { options: { autoSend: true } }, async ($, on) => {
  const sent: string[] = []
  project(on, [], [])
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text }
  })

  await $.session.start(START)
  await settle()

  expect(sent).toEqual(['Add a screen to Screen Canvas\nScreen: the cart\nBoard: Checkout\nSizes: desktop, phone'])
})

test('a project with a canvas gets a button that opens it in the Browser pane', async ($, on) => {
  const opened: unknown[] = []
  project(on, [], [])
  on('prompt.fill', (_, e) => ({ isFilled: true, text: e.text, cursor: e.text.length }))
  on('mcp.call', (_, e) => {
    opened.push([e.server, e.tool, e.args])

    return { value: { content: [] } } as never
  })
  await $.session.start(START)

  const ui = await $.ui.mount({ ...BAND, props: PROPS })
  await ui.press({ key: 'open' })

  expect(opened).toEqual([['Claude_Browser', 'preview_start', { url: URL }]])
  await ui.unmount()
})

test('a canvas with the setting untouched gets no button', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.read', (_, e) => (e.path.endsWith('public/screen-canvas.json') ? { value: JSON.stringify({ url: URL, flows: [] }) } : { deny: 'missing' }))
  on('fs.write', () => ({ value: undefined }))
  on('process.spawn', async function* () {
    return { value: { code: 0, signal: null } }
  })
  await $.session.start(START)

  const ui = await $.ui.mount({ ...BAND, props: PROPS })

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('a project without a canvas gets no button and no listener', async ($, on) => {
  const spawned: unknown[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.read', () => ({ deny: 'missing' }))
  on('process.spawn', async function* () {
    spawned.push('started')

    return { value: { code: 0, signal: null } }
  })
  await $.session.start(START)
  await settle()

  const ui = await $.ui.mount({ ...BAND, props: PROPS })

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  expect(spawned).toEqual([])
  await ui.unmount()
})

test('an add-screen message shows in the chat as a card', async $ => {
  const row = { plugin: 'screen-canvas', surface: 'desktop', component: 'UserMessage' } as const
  const props = { origin: { kind: 'plugin', name: 'screen-canvas' }, isExpanded: true } as const
  const ui = await $.ui.mount({ ...row, props: { ...props, text: 'The screen-canvas plugin sent a message:\nAdd a screen to Screen Canvas\nScreen: the cart\nBoard: Checkout\nSizes: desktop, phone' } })

  expect((await ui.find({ type: 'Text', text: 'the cart' }))).toBeDefined()
  expect((await ui.find({ type: 'Text', text: 'Checkout · desktop · phone' }))).toBeDefined()
  await ui.unmount()
})

test('a rename or a new board from the canvas is written into the screen list', async ($, on) => {
  const written: unknown[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.read', (_, e) =>
    e.path.endsWith('public/screen-canvas.json')
      ? { value: JSON.stringify({ url: URL, flows: [{ title: 'Checkout', frames: [] }, { title: 'Onboarding', frames: [] }] }) }
      : { deny: 'missing' },
  )
  on('fs.write', (_, e) => {
    written.push([e.path, e.text])

    return { value: undefined }
  })
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: '{"rename": "Checkout", "to": "Onboarding"}\n{"rename": "Checkout", "to": "Pay"}\n{"new": "Onboarding"}\n{"new": "Settings"}\n' }

    return { value: { code: 0, signal: null } }
  })

  await $.session.start(START)
  await settle()

  // The stubbed file never changes, so each request starts from the same two boards.
  expect(written).toEqual([
    ['/public/screen-canvas.json', `${JSON.stringify({ url: URL, flows: [{ title: 'Pay', frames: [] }, { title: 'Onboarding', frames: [] }] }, null, 2)}\n`],
    ['/public/screen-canvas.json', `${JSON.stringify({ url: URL, flows: [{ title: 'Checkout', frames: [] }, { title: 'Onboarding', frames: [] }, { title: 'Settings', frames: [] }] }, null, 2)}\n`],
  ])
})

test('turning the button off on the canvas hides it and is kept in the screen list', async ($, on) => {
  const written: unknown[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.read', (_, e) => (e.path.endsWith('public/screen-canvas.json') ? { value: CANVAS } : { deny: 'missing' }))
  on('fs.write', (_, e) => {
    written.push([e.path, e.text])

    return { value: undefined }
  })
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: '{"set": {"openButton": false}}\n' }

    return { value: { code: 0, signal: null } }
  })
  await $.session.start(START)
  await settle()

  const ui = await $.ui.mount({ ...BAND, props: PROPS })

  expect(written).toEqual([['/public/screen-canvas.json', `${JSON.stringify({ url: URL, flows: [], openButton: false }, null, 2)}\n`]])
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})
