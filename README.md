# Screen Canvas

Your app's real, running screens side by side on a canvas, inside Claude Code.

A Claude Code plugin for looking at a whole flow at once. The frames are not screenshots or redrawn mock-ups: each one is the live page from your own dev server, so the canvas always matches the code.

## Install

```
/plugin marketplace add jelle-creates/screen-canvas
/plugin install screen-canvas@screen-canvas
```

## Use

In a project with a web dev server running, ask Claude:

> Show me the checkout flow on a canvas.

or type `/screen-canvas:open checkout`. Run `/screen-canvas:open` with nothing after it to reopen the canvas a project already has.

Claude finds the pages, adds one page (`screen-canvas.html`) and a list of screens (`screen-canvas.json`) to the project's static folder, and opens it in the browser.

On the canvas you can:

- pan, and zoom with a pinch or ⌘-scroll
- click and scroll inside any frame: they are the real pages
- drag frames by their label; they snap to each other and to the grid, with guide lines
- rename, hide and restore frames, and reload one or all after a code change
- keep several boards, rename them, and start a new one
- describe a screen in the "Add screen" dialog and have Claude add it, at desktop, tablet or phone size

It follows your system's light or dark mode.

## What makes it different

- **It lives inside your own dev server.** The canvas page is served by the same server as your screens, so it does not need a proxy, a browser extension, or your app's security headers removed. Screens behind a sign-in work once you are signed in.
- **Screens that are not addresses.** A frame can press one or more things after it loads (a tab, a menu, a step), so states that have no URL of their own can sit on the canvas too.
- **View-only.** No drawing tools, no editor. Changes go through the code.
- **Nothing leaves your machine.** No account, no cloud canvas, no telemetry.
- **Any stack that serves static files.** It was built against a server-rendered Rails app; it does not assume React, Vite or Next.js.

## Good to know

- It needs the dev server running, and shows only what that server can render.
- The two files it adds go in a folder your server serves as-is. Keep them untracked: committed, they would ship with your app.
- Frame positions, names and hidden frames are kept in your browser. They do not follow you to another browser or a colleague.
- An app that forbids being framed even by itself (`X-Frame-Options: DENY`) cannot be shown.
- It is new. It has been used on one project so far.

## The "Add screen" dialog and the local listener

The canvas is a web page and cannot reach Claude by itself. While a project has a canvas, the plugin runs a small listener on your machine (it needs `python3`). It belongs to one Claude session and one canvas: it takes a free port and answers only that canvas's address.

By default a request from the dialog lands in Claude's message box for you to send. The plugin setting "Send from the canvas without Enter" sends it straight away. Leave it off unless you want that: with it on, a script running on a page of your own dev server could send Claude a message without you seeing it first.

Renaming a board, making a new board, and the setting for the button above the message box are written into `screen-canvas.json` by the plugin directly.

## License

MIT
