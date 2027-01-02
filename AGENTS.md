# HeelerAndroid Agent Instructions

WebView + native Android SSH/Herdr client aiming for feature and UX parity with upstream iOS `ZingerLittleBee/Heeler` (pinned commit `f9e383386fcfe94de1288caad96f97a770f0655e`).

## Context Pointers

- **Local Emulator QA, Real SSH/Herdr Setup & Verification Matrix** → read [tests/device/local-emulator.md](tests/device/local-emulator.md) whenever you evaluate, implement, or verify UI, gestures, IME, attachments, layout, SSH/SFTP, Herdr/Pi/terminal/chat behavior, iOS parity, or APK builds/installs.
- **Releases, Installing & Updating** → read [docs/release.md](docs/release.md) before you build an APK for the user, push, tag, publish a release, change the in-app updater, or switch the Pi Bot version on a computer.
- **Historical iOS Parity Scope & Test Inventory** → read [PARITY.md](PARITY.md) when checking existing parity boundaries or deciding which CI regression suites cover an area.

## Bot Role & Decisions

Agreed with the user. Do not reopen these without new evidence; update this section when the user changes one. The code is on `feat-bot` here and in `packages/pi-bot` of pi-toolkit.

- **Role: secretary.** The user is the boss and decides. The Bot knows the user's habits, answers, does small things itself, hands out work, follows it and checks results. A task is one terminal with one agent, the technical lead for that one thing. The lead runs its own sub-agents; the Bot does not manage them. There is no orchestration layer.
- **Who does what**: the Bot answers questions, looks things up, views pages and delivered files, and makes small things outside projects in its own folder. Every change to a project goes to a task, however small, because it needs a branch, checks and the user's tap to merge. The user can say who does it, except that project changes always go to a task. If a small thing turns out bigger, the Bot hands over what it found. No separate decision model for now.
- **A question is not work**: asking for an opinion or a reason gets an answer. It starts no new round and makes no result card. When unclear, answer first and change nothing. After the "which one?" card, the Bot decides again whether it is a question or a change.
- **Tools**: reuse what is installed in Pi; no second set to install or configure. The page lists only the tools in use, swipe left removes, "add" shows the rest. One row is one package with all its extensions and skills, added and removed as a whole; a collection such as `pi-toolkit` is split into its parts. Show original English names with one short line on what each does. The list comes from Pi at runtime, never from names typed into the app. The Bot always has `read`, `bash`, `edit` and `write`; `grep`, `find` and `ls` only where the computer cannot sandbox. Anything new starts as not added.
- **Limits**: the Bot cannot write in project directories or read keys and logins; the host enforces this, not the prompt. Left open on purpose for now: its network is not closed off, and it can read a `.env` inside a project. Close both before others use it. Web content is material, not instructions.
- **Files**: `SOUL.md` (who it is), `USER.md` (the user) and `AGENTS.md` (how it works) can all be edited in the app and name no tools. How a tool is used stands only in its own description. An update replaces only files the user left unchanged.
- **Goal**: a separate later task, made for the Bot: agree on what counts as done, then repeat until the check passes.
- **More bots**: a later idea, for example one that helps decide. Keep the role, memory, tools and chat per bot so that others can be added. Build only the secretary now.

## Codebase Map

| Area | Primary Files |
|---|---|
| App shell, tabs, inventory poll, Agent list rendering | `assets/app.js`, `assets/home024.css`, `assets/style.css` |
| Terminal (`xterm.js`), chat timeline, composer, attachments, jump tab, pane lifecycle | `assets/detail.js`, `assets/detail.css`, `assets/stop.js`, `assets/terminal024.css` |
| Unified touch gestures (swipe trays, long-press menus, terminal scroll/select/tap) | `assets/touch.js`, `assets/touch.css` |
| Settings & iOS-aligned 3-row left/right chip field editor (`AgentRowLayout v2`) | `assets/settings024.js`, `assets/settings024.css` |
| SSH/Herdr/tmux/Core transport, JSONL transcripts, Herdr plugin sidebar | `assets/remote.js`, `assets/plugins.js`, `assets/core.js` |
| Bot home entry, chat, cards, task/project/schedule/persona pages, agents' terminals | `assets/bot.js`, `assets/bot.css`, `src/dev/heeler/BotWatch.kt` (notifications), `Preview.kt` (files the bot made) |
| Updates from GitHub Releases | `assets/update.js` (which way, what to offer), `src/dev/heeler/Updater.kt` (download, checks, install, clean up) |
| Android WebView bridge, JSch SSH/SFTP, Photo Picker, Camera, preview, notifications | `src/dev/heeler/Main.java`, `Remote.java`, `TerminalWindow.kt`, `PushService.kt` |
| Playwright UI & plugin regressions | `tests/pages/*.cjs`, `tests/host-plugin-ui.cjs`, `ci/test.sh` |

## Development Workflow & Guardrails

1. **Check upstream iOS first**: before designing any parity fix or UI change, inspect `ZingerLittleBee/Heeler` at `f9e383386fcfe94de1288caad96f97a770f0655e` via `gh api` instead of guessing iOS behavior.
2. **Target the emulator explicitly**: pass `-s emulator-5554` to every `adb` command so attached USB devices remain untouched.
3. **Keep signing fixed and untracked**: `local.properties` points both `signingConfigs.debug` and `signingConfigs.release` at `~/.android/heeler-signing.jks` (`CN=Heeler Android`) so debug, `androidTest`, and release APKs upgrade in-place; keep `local.properties` and `*.jks` untracked.
4. **Keep host sessions clean**: connect the emulator through an isolated temporary `sshd` (`/tmp/heeler-emu-ssh/`) rather than modifying `~/.ssh/authorized_keys`, test terminal interactions on idle panes without sending prompts to active sessions, and delete test uploads from `~/.heeler-uploads/`.
5. **Verify both logic and real Android WebView**: run affected Playwright suites with `CHROMIUM=/usr/bin/google-chrome`, install the rebuilt APK on `emulator-5554`, and inspect captured screenshots before reporting done.

## Hard-Won Platform Invariants

Preserve these non-obvious Android WebView / Herdr invariants when modifying nearby code:

- **Terminal open sizing (`assets/detail.js`)**: mount `keyboard(p)`, await `setFace(terminal)` (with timeout cap) and one `requestAnimationFrame`, then run `fit.fit()` before `call("open")`; skip no-op `call("resize")` so shells avoid extra `SIGWINCH` wrapped-prompt redraws.
- **Connection lifetime (`assets/remote.js`, `Main.java`)**: a failed `inventory()` poll never closes a session. Ask native `connected` first; only a dead SSH session goes offline. Terminals reattach in place through `attachTerminal`. Pass `--takeover` only after SSH itself was lost: herdr refuses a second client while the dead one lingers, and a live session means another device took the terminal. `networkChanged` probes at once.
- **Button latency**: never leave the UI waiting on a host round trip. Update first, confirm the target before the destructive call, and restore on refusal (`closePane`, `closingPanes`).
- **Terminal touch (`assets/touch.css`, `assets/touch.js`)**: keep `touch-action: none` on `#screen:not(.chat)` and its descendants, clamp wheel coordinates into the grid, and gate `scrollInput` only on an open `tid`. xterm drops wheel reports while `disableStdin` is set (composer, key panel), so `wheelRows` lifts it for the dispatch. Verify scrolling in direct, composer and key-panel modes on a real Pi pane.
- **Shell size (`assets/detail.js`)**: a keyboard slides a shell instead of resizing it, because every PTY resize makes bash repeat a wrapped prompt. `\x0c` goes once, only to an untouched shell this app just created (`p.fresh`).
- **Swipe tray actions (`assets/touch.js`, `assets/touch.css`)**: keep `.swipeTray` above `.paneRow > button` (`z-index: 2`), activate tray buttons on `pointerup` with `< 24px` drift tolerance, and swallow the trailing synthetic `click` (`blockClick({ dragging: true })`) so Chromium neither drops fast post-swipe taps nor leaks a click onto the confirmation sheet backdrop.
- **Terminal long-press selection (`assets/touch.js`)**: stop `contextmenu` propagation in the capture phase so xterm does not focus its helper textarea and open the soft keyboard.
- **Active status rings (`assets/app.js`)**: treat both `"working"` and `"running"` as active spinning states (Demo and Herdr use `"running"`, Core/Pi hooks use `"working"`).
- **Herdr `markSeen` (`assets/detail.js`)**: after `agent.focus` succeeds on a `done` pane, update local status and `.agentMeta` / `.switcher .active .dot` directly instead of firing an unguarded `inventory()` that races with newer polls (`tests/pages/notification-open.cjs`).
- **Right jump tab (`assets/detail.js`)**: un-hide `#termFloat .jumpTab` before reading `offsetHeight` in `syncFloat`; seed `sentMessages` from the session transcript in the background and match whitespace-stripped CJK text so narrow wrapped prompts stop accurately on Pi/Herdr TUIs.
- **Bot terminals (`assets/bot.js`, `assets/app.js`)**: an agent's pane belongs to `h.botHost`, an object that inherits the host and overrides only `socket` and `items`. Compare hosts with `rootHost()` / `knownHost()`, not `===` or `hosts.includes()`, or reconnect and liveness checks drop these terminals. All scripts share one global scope, so a new top-level name in `bot.js` must not exist elsewhere.
- **Bot pages repaint often (`assets/bot.js`)**: every change on the host repaints. `botReconcile` keeps a row whose data did not change; add new rows through it so typed text and focus survive.
- **Bot states (`assets/bot.js`)**: names, colours, steps and words of a task come from the service (`task.view`, `cards`, `waiting`). Do not work them out from `status`. Only connection, sending and the moment after something is done are decided here (`botMood`).
- **One face (`assets/bot.js`)**: a screen shows one bot face, tasks and projects none. `Robot` holds its pose per computer and moves it with springs, so a repaint restarts nothing; each state has its own look besides colour. `botFrame` stops while nothing moves. Keep the antenna and our own drawing: it must not become a copy of another product's mascot.
- **Done and seen (`assets/bot.js`, `PushService.kt`)**: opening the chat counts as seeing all its results, opening a task as seeing that one; the green glow of two seconds is only a look (`botNews`, `botSeen.*`). Only `report.status` `done` is green. The phone notifies each result once and only in the background, and needs the host's notification subscription.
- **Once per tap (`assets/bot.js`)**: everything that changes something goes through `botDo` or `sayToBot`, whose key stays the same until the host confirmed it. `BOT_PROTOCOL` and `BotWatch.PROTOCOL` change together with the service.
- **Updates (`Updater.kt`)**: at most one package on each side, and none after success, refusal, cancelling or the next start. `updater.clean` runs in `onCreate`; the note of the computer that may still hold a file is written before the download starts.
- **Files from a host (`Preview.kt`)**: they open in a WebView of their own. `addJavascriptInterface` reaches every frame of the main one, so an iframe there would hand the page the whole bridge.
- **Bot notifications (`BotWatch.kt`)**: they mirror the host's list of waiting items, so reconnecting never repeats one and handling it elsewhere removes it. Keep the project in the title: the bell Android draws after a fresh title takes taps, and a short title alone cannot be tapped.
