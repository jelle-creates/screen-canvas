import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

// Where a project's static folder usually is; the canvas's screen list sits in it.
const FOLDERS = ['public', 'static', 'app/static', 'web/public', 'src/static']
const ADD = 'Add a screen to Screen Canvas'
const OPEN = '/screen-canvas:open'
// Drawn as a picture, so it cannot take the app's text colour: it sets its
// own for light and dark, on a grey that reads on both if that is ignored.
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="#87867f" stroke-width="1.5" stroke-linejoin="round">
  <style>svg { stroke: #141413 } @media (prefers-color-scheme: dark) { svg { stroke: #faf9f5 } }</style>
  <rect x="1.75" y="3.5" width="5.5" height="9" rx="1"/><rect x="8.75" y="3.5" width="5.5" height="9" rx="1"/>
</svg>`

// The address of the project's canvas, '' when it has one whose address is
// not recorded, null when it has none.
const canvas = atom({ plugin: 'screen-canvas', key: 'canvas' } as const, null)
// Whether the button that opens it shows above the message box: a setting on the canvas, off until turned on.
const button = atom({ plugin: 'screen-canvas', key: 'button' } as const, false)

type Found = { folder: string; url: string; openButton: boolean }
type Request = { flow: string; what: string; sizes: string[] }
type Rename = { rename: string; to: string }
type Create = { new: string }
type Setting = { set: { openButton: boolean } }

async function look($: EngineInterface): Promise<Found | null> {
  const root = await $.session.cwd()
  const found = await Promise.all(
    FOLDERS.map(name => {
      const folder = `${root}/${name}`

      return $.fs.read(`${folder}/screen-canvas.json`).then(
        text => {
          const config = JSON.parse(text as string) as { url?: unknown; openButton?: unknown }

          return { folder, url: String(config.url ?? ''), openButton: config.openButton === true }
        },
        () => null,
      )
    }),
  )
  const first = found.find(one => one !== null) ?? null
  await update($, canvas, () => first?.url ?? null)
  await update($, button, () => first?.openButton ?? false)

  return first
}

// Opens the canvas in the Browser pane, the way the user would open an app.
// Where that cannot be done from here, Claude is asked to open it instead.
async function open($: EngineInterface, url: string) {
  try {
    if (url === '') throw new Error('no address recorded')
    await $.mcp.call('Claude_Browser', 'preview_start', { url })
  } catch {
    await $.prompt.fill({ text: OPEN })
  }
}

// What the canvas's dialog asked for, as a message: a line that says what to
// do, then one line for each detail.
function message({ flow, what, sizes }: Request) {
  const lines = [ADD, `Screen: ${what}`]
  if (flow !== '') lines.push(`Board: ${flow}`)
  if (sizes.length > 0) lines.push(`Sizes: ${sizes.join(', ')}`)

  return lines.join('\n')
}

// Reads such a message back, for drawing it; null for any other message.
function parse(text: string): Request | null {
  // The request can come after a line saying who sent it.
  const lines = text.split('\n')
  const start = lines.indexOf(ADD)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const detail = (label: string) => rest.find(line => line.startsWith(`${label}: `))?.slice(label.length + 2) ?? ''
  const sizes = detail('Sizes')

  return { what: detail('Screen'), flow: detail('Board'), sizes: sizes === '' ? [] : sizes.split(', ') }
}

type Board = { title: string; frames: unknown[] }

// Renames a board (a flow in the screen list) or adds an empty one, straight
// in the file: nothing for Claude to work out, so no turn is spent on it. A
// name that is empty or already a board's changes nothing; the canvas then
// stays as it was.
async function board($: EngineInterface, folder: string, sent: Rename | Create) {
  const path = `${folder}/screen-canvas.json`
  const config = JSON.parse((await $.fs.read(path)) as string) as { url?: string; title?: string; frames?: unknown[]; flows?: Board[] }
  // An older list is one board at the top level: make it a list of boards first.
  const flows = config.flows ?? [{ title: config.title ?? '', frames: config.frames ?? [] }]
  const to = 'new' in sent ? sent.new : sent.to

  if (to === '' || flows.some(one => one.title === to)) return
  if ('new' in sent) {
    flows.push({ title: to, frames: [] })
  } else {
    const flow = flows.find(one => one.title === sent.rename)
    if (!flow) return
    flow.title = to
  }
  const { title: _title, frames: _frames, ...rest } = config
  await $.fs.write(path, `${JSON.stringify({ ...rest, flows }, null, 2)}\n`)
}

// Keeps a setting made on the canvas in the screen list, where the canvas
// and this module both read it.
async function set($: EngineInterface, folder: string, { set: settings }: Setting) {
  const path = `${folder}/screen-canvas.json`
  const config = JSON.parse((await $.fs.read(path)) as string) as Record<string, unknown>
  await $.fs.write(path, `${JSON.stringify({ ...config, ...settings }, null, 2)}\n`)
  await update($, button, () => settings.openButton)
}

// The canvas page posts its "Add screen" dialog to bridge.py, which prints
// one line of JSON for each. The listener belongs to this session and this
// project's canvas: it takes a port of its own, written next to the screen
// list for the page to find, and answers only that canvas's address, so a
// request never lands in another session. The text goes in the message box
// for the user to send, unless they turned on autoSend: then it is sent at
// once, framed as this plugin's message and never as the user's own words.
// Without python3 there is no listener and the canvas says to ask in words.
async function listen($: EngineInterface, { folder, url }: Found, autoSend: boolean) {
  try {
    const origin = new URL(url).origin
    const bridge = $.process.spawn({ argv: ['python3', '-u', `${$.plugin.root}/hooks/bridge.py`, origin] })
    let pending = ''

    for await (const piece of bridge) {
      if (!('text' in piece) || piece.stream !== 'stdout') continue
      const lines = (pending + piece.text).split('\n')
      pending = lines.pop() ?? ''

      for (const line of lines.filter(line => line !== '')) {
        const sent = JSON.parse(line) as Request | Rename | Create | Setting | { port: number }

        if ('port' in sent) {
          await $.fs.write(`${folder}/screen-canvas.bridge.json`, JSON.stringify(sent))
        } else if ('set' in sent) {
          await set($, folder, sent)
        } else if ('rename' in sent || 'new' in sent) {
          await board($, folder, sent)
        } else {
          const text = message(sent)
          await (autoSend ? $.prompt.submit({ text }) : $.prompt.fill({ text }))
        }
      }
    }
  } catch {
    // No listener: nothing to do here.
  }
}

// One listener a session, started once the project has a canvas with an address.
let listening = false

function start($: EngineInterface, found: Found | null, autoSend: boolean) {
  if (listening || !found || found.url === '') return
  listening = true
  void listen($, found, autoSend)
}

export const register: Register = (on, options) => {
  const autoSend = options.autoSend === true

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    start($, await look($), autoSend)

    return started
  })

  // A canvas is made or removed during a turn, so look again when one ends.
  on('turn.complete', async ($, e, next) => {
    start($, await look($), autoSend)

    return next(e)
  })

  // An "Add screen" request shows in the chat as a small card, not as its raw lines.
  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    const request = parse(e.props.text)

    if (request === null) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const where = [request.flow, ...request.sizes].filter(part => part !== '').join(' · ')

    return (
      <Box flexDirection="column" gap="xs" paddingX="md" paddingY="sm" borderStyle="round" borderDimColor>
        <Text dimColor size="caption">Screen Canvas · Add screen</Text>
        <Text weight="medium">{request.what}</Text>
        {where !== '' && <Text dimColor size="caption">{where}</Text>}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const url = await read($, canvas)

    if (e.props.hasSurvey || url === null || !(await read($, button))) {
      return next(e)
    }

    const elements = $.ui.resolve(e)
    const { Box, Button, Text } = elements

    // An icon alone, two frames side by side, where the surface can draw one;
    // a word where it cannot (the terminal). The label names the button for
    // screen readers either way.
    return (
      <Box>
        <Button key="open" label="Open Screen Canvas" onPress={() => open($, url)}>
          {'Svg' in elements ? <elements.Svg source={ICON} alt="Open Screen Canvas" width={16} height={16} /> : <Text>Canvas</Text>}
        </Button>
      </Box>
    )
  })
}
