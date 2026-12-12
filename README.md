# Vastra

A desktop and Android browser built around workspaces, calm themes and an AI assistant that can work in your tabs.
The desktop app is Electron and React. The Android app is Kotlin, Jetpack Compose and Mozilla GeckoView.

[Website and downloads](https://vastra.vyomagroup.online)

![Vastra new tab page](docs/home.webp)

## What it does

- **Workspaces** that keep their own tabs, with session restore, split history and a command palette.
- **Themes and wallpapers** that follow the time of day, plus a separate incognito space.
- **Helix assistant**: summarise, explain, translate and act on pages you share with it. Unshared tabs are left out of its context.
- **Agent API**: a local, token-protected HTTP API and an MCP server, so other AI tools can drive the browser under a permission policy.
- **Encrypted password vault**, extension support, download manager, import from other browsers and a built-in updater.

## Architecture

```mermaid
flowchart LR
  UI["React interface<br/>src/"] -->|preload bridge| Main["Electron main process<br/>electron/main"]
  Main --> Views["WebContentsView per tab"]
  Main --> Vault["Credential vault"]
  MCP["mcp-server.cjs"] -->|local HTTP and token| API["agent-server.cjs"]
  API --> Policy["agent-policy.cjs"]
  Policy --> Main
  Android["android/<br/>Compose and GeckoView"]
```

| Path | What is there |
|---|---|
| `electron/main` | Windows, tabs, downloads, vault, extensions, sign-in, agent API and updater |
| `electron/preload` | The narrow bridge between the interface and the main process |
| `src` | React interface: pages, features, layouts and Zustand stores |
| `mcp-server.cjs` | Model Context Protocol server over stdio |
| `android` | The native Android app |
| `tests` | Node test suites for policy, vault, sign-in, themes, updater and sessions |
| `docs` | Detailed feature notes and the Android plan |

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

`npm test` runs the tests, `npm run build` builds the interface and `npm run dist:win` makes the Windows installer.
For Android, see [android/README.md](android/README.md). Release signing keys and the Google OAuth client ID are not
included: set `vastra.googleWebClientId` in `android/gradle.properties` to use your own.

## Author

Rudranshu Ray Chandra ([@Akira-official](https://github.com/Akira-official)), Vyoma Group.

## License

[Apache License 2.0](LICENSE). `android/app/src/main/assets/helix/Readability*.js` comes from
[Mozilla Readability](https://github.com/mozilla/readability), also Apache-2.0.
