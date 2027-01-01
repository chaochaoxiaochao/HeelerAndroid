<div align="center">

<img src="assets/logo.png" width="96" alt="Heeler Android logo" />

# Heeler Android

**Mobile console for coding agents running on your own machines (unofficial Android port)**

Connect directly over SSH to [Herdr TUI](https://herdr.dev/tui/), [Herdr Core / Desktop](https://herdr.dev/core/), tmux, or plain SSH on your own machines. Monitor Claude Code, Codex, Pi, and other agents, work in a live terminal, inspect Git diffs, and track token usage from Android.

[![iOS Upstream: ZingerLittleBee/Heeler](https://img.shields.io/badge/iOS%20Upstream-ZingerLittleBee%2FHeeler-000000?style=flat-square&logo=apple&logoColor=white)](https://github.com/ZingerLittleBee/Heeler)
[![Latest Release](https://img.shields.io/github/v/release/chaochaoxiaochao/HeelerAndroid?style=flat-square&label=Release)](https://github.com/chaochaoxiaochao/HeelerAndroid/releases/latest)
[![Android](https://img.shields.io/badge/Android-9%2B%20(API%2028--35)-3DDC84?style=flat-square&logo=android&logoColor=white)](#download-and-build)
[![Android CI](https://img.shields.io/github/actions/workflow/status/chaochaoxiaochao/HeelerAndroid/android.yml?branch=main&label=Android%20CI&style=flat-square)](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-6F42C1?style=flat-square)](LICENSE)

English | [简体中文](./README-zh.md)

[Live Demo](#live-demo) · [Screenshots](#screenshots) · [Bot](#bot) · [Key Features](#key-features) · [Quick Start](#quick-start) · [Download and Build](#download-and-build) · [Credits and Upstream iOS](#credits-and-upstream-ios) · [License](#license)

</div>

---

> **Note**: This is an independent, unofficial Android port tracking upstream iOS **[ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler)** (current baseline commit [`f9e3833`](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e)). The app UI is currently in Simplified Chinese and requires Android 9 (API 28) or later with Android System WebView 92+ (latest recommended); targets API 35.

## Live Demo

<div align="center">

<img src="docs/images/demo.gif" width="280" alt="Heeler Android live demo: Agent list, live terminal, inline composer, native chat, Git diffs, and token usage" />

<sub>Recorded in Demo Mode: Agent List → Live Terminal → Inline Composer → Native Chat → Git Changes &amp; Diff → Token Usage</sub>

</div>

## Screenshots

| Agent List | Native Chat | Live Terminal |
| :---: | :---: | :---: |
| <img src="docs/images/agents.png" width="240" alt="Agent list with multi-host status rings, workspaces, and diff stats" /> | <img src="docs/images/chat.png" width="240" alt="Native chat timeline with code blocks, file references, and approval bar" /> | <img src="docs/images/live-terminal.png" width="240" alt="Live terminal with direct input, shortcut bar, session switcher, and jump tab" /> |

<details>
<summary>More screenshots (Full Terminal Keyboard, Git Changes, Usage, Terminals, Hosts, Agent Row Fields)</summary>

| Full Terminal Keyboard | Git Changes &amp; Diff | Usage &amp; Limits |
| :---: | :---: | :---: |
| <img src="docs/images/keyboard.png" width="240" alt="Six-row terminal keyboard with modifiers and function keys" /> | <img src="docs/images/changes.png" width="240" alt="Git changes and commit history with staged, unstaged, and untracked files" /> | <img src="docs/images/usage.png" width="240" alt="Token usage with estimated API cost, weekly limits, and daily chart" /> |

| Terminals | Hosts | Agent Row Layout (iOS-aligned) |
| :---: | :---: | :---: |
| <img src="docs/images/terminals.png" width="240" alt="Shell terminals grouped by workspace or host" /> | <img src="docs/images/hosts.png" width="240" alt="SSH hosts with status, latency, and discovered backends" /> | <img src="docs/images/settings-fields.png" width="240" alt="Three-row left/right chip field editor with live preview" /> |

</details>

## Bot

Heeler Android is the phone side of **[Pi Bot](https://github.com/chaochaoxiaochao/pi-toolkit/blob/main/packages/pi-bot/README.md)**, over your existing SSH connection: no extra host entry, no open port. You talk to one bot; it gives each thing to an agent of its own on your computer.

| Chat | Questions with their context | What is in hand |
| :---: | :---: | :---: |
| <img src="docs/images/bot-chat.png" width="240" alt="Bot chat: one sentence became three tasks, each with progress and time" /> | <img src="docs/images/bot-asks.png" width="240" alt="Question cards that say why they ask and what each choice leads to" /> | <img src="docs/images/bot-work.png" width="240" alt="Sheet with every task, its steps and a button to its terminal" /> |

- **One-tap setup and updates**: when a host has Pi and Herdr but no bot, **安装 Bot** installs and starts it. When the versions of app and bot do not match, the app says which side to update.
- **Where your words go**: under a sentence stands the task it went to, and whether it goes on or is new. **改** moves it. An unclear “stop” stops nothing and asks which one.
- **Cards**: agents ask you directly, with the reason and the consequences, and the answer stays readable and changeable. Results show the finding, the picture or the changes. Merging and pushing need one tap each.
- **Tasks**: steps, helpers and a running time; type to the agent, open its live Herdr terminal, or start a new session. After it is done its terminal stays to look at, and going on uses the same session.
- **Projects, schedules, personality**: a project shows its tasks, the rules in its `AGENTS.md` and what the bot remembers only there. Behind the name **Bot** are how it talks, what it remembers, its context and its files.
- **Lost connection**: words that were not confirmed stay on the phone, also when the app is closed, and are never sent twice.
- **Isolated file preview**: pages, pictures and text open in a separate `WebView` without the `Android` bridge.
- **Lockscreen and Super Island**: with host push on, you are notified when something waits for you, is done or could not be finished. The island shows the step the Bot is at, and is free when it has nothing to do. Agents in your own terminals only notify, with switches of their own.

## Key Features

- **Multi-Host Agent Console**: Aggregates coding agents across your machines (Claude Code, Codex, Pi, Gemini, OpenCode, Grok, OMP, Devin, Droid, Agy, and more) sorted by status rings (Waiting / Running / Done / Idle). Agents of one Herdr workspace fold together. Supports pinning agents and workspaces, swipe-to-close panes, multi-select host/status filters, and a per-host **3-row left/right field editor**.
- **Bot Console**: the phone side of [Pi Bot](https://github.com/chaochaoxiaochao/pi-toolkit/blob/main/packages/pi-bot/README.md) over the same SSH connection; see [Bot](#bot).
- **Updates itself**: **设置 → 检查更新** looks for a new GitHub Release and installs it. The phone downloads by itself; when it cannot, a connected computer does.
- **Live Terminal and Dual Input Modes**:
  - Built on xterm.js 6.0.0 (with a local CJK IME fast-commit fix), supporting **Direct Input**, **Inline Composer (draft-then-send)**, and a **6-row full terminal keyboard**, plus 30 dark/light themes, JetBrains Mono / IBM Plex Mono fonts, and pinch-to-zoom.
  - Supports touch scrolling with momentum across all input modes, long-press text selection and copy, a draggable right-edge jump tab for sent prompts, and syncing Herdr's `done` marker via `agent.focus` when opening a completed agent.
- **Native Chat and Attachments**: Reads explicit session transcripts for Claude Code, Codex, and Pi (including branch tracking and directory trust prompts), with collapsible intermediate steps, read-only file previews, and quick approval bars. The composer supports **Camera capture, Android Photo Picker, SFTP file uploads (up to 64 MiB)** with thumbnail previews, `/skills` completion, saved snippets, and voice input.
- **Developer Tools and Usage**: Includes Git changes, commit history, unified/side-by-side diffs, worktree listing and creation, a read-only file browser, static `localhost` port previews, an optional GitHub tab (via `gh`), 30-day multi-host token usage/cost/limit tracking, and an **Android home-screen widget**.
- **Direct SSH and Resilient Reconnect**: Connects directly to your own hosts over SSH with no third-party relay. Supports Ed25519 device keys, passwords, keyboard-interactive 2FA, jump hosts, and v1–v3 QR pairing. Handles exponential backoff reconnect, in-place terminal reattach, keeping SSH alive when pressing Android Back on the home screen, and optional background Herdr push notifications.

## Quick Start

### 1. Try Demo Mode

Tap **试用演示 (Try Demo)** on first launch to explore every tab, the live terminal, native chat, Git diffs, and usage charts without setting up a host. Demo data stays strictly local and is cleared on exit.

### 2. Connect Your Machine

Enable OpenSSH on your macOS or Linux machine (with a POSIX-compatible shell) and make sure your phone can reach it over LAN or VPN. Then choose one or more backends:

| Backend | Best For | Requirements |
| --- | --- | --- |
| **[Herdr TUI](https://herdr.dev/tui/)** | Recommended. Full agent status, session snapshots, QR pairing, usage plugin, and background push | Running `herdr` (0.7.5+) session, OpenSSH local Unix socket forwarding, Node.js 20+ (plugin/push) |
| **[Herdr Core](https://herdr.dev/core/)** | Herdr desktop app or standalone Core daemon | `herdr-core` on `PATH` (default and named sessions supported) |
| **tmux** | Existing tmux workflows | Default tmux server (tested on 3.4 / 3.5a), attached via `tmux -C` control mode |
| **Plain SSH** | Quick remote shells or browsing files | OpenSSH only (shell channel closes when leaving the screen; use Herdr or tmux for persistent sessions) |

**QR Pairing (Recommended)**: Install the official Heeler plugin on your host to generate a pairing code, then scan, import from gallery, or paste it in the app to configure the host address, fingerprint, and device public key automatically:

```bash
# Herdr TUI: install the tested official plugin 0.13.0, then show the pairing code
herdr plugin install ZingerLittleBee/Heeler --ref 49e6c76c5808ba403fff4ec13764d32ce5284c91 --yes
herdr plugin action invoke heeler.pair

# Without Herdr TUI: generate a pairing code with the standalone pairing CLI
npx -y heeler-pair@0.1.0
```

> **Why pin an exact commit instead of `--ref plugin`?**
> - **Matches tested scope**: Automated tests in this repository (usage reports, sidebar field sync, QR pairing, and plugin management) are verified against `0.13.0` (upstream commit `49e6c76`). The upstream `--ref plugin` branch rolls forward with new releases (currently `0.16.0`), which could change data schemas before Android tests cover them.
> - **Pins host-side execution**: Herdr plugins run Node.js code on your machine. Pinning an exact commit SHA guarantees deterministic code and matches the command used by the app's built-in host setup and plugin installer.
> - **Does not overwrite existing installs**: If you already installed a newer version manually via `--ref plugin`, the app neither blocks nor overwrites it; the commit check only runs when the app itself performs an installation.

**Manual Setup**: Open **主机 → ＋ (Hosts → +)** and enter the address, port, and username. Sign in with a password or tap **复制设备公钥 (Copy Device Public Key)** to add it to `~/.ssh/authorized_keys`, then verify the host SHA-256 fingerprint on first connect.

> **Keeping connections alive**: In Android system settings, set Heeler's battery usage to **Unrestricted** and allow background network access to reduce OS suspension disconnects while backgrounded or screen-locked.

## Scope, Parity, and Security

<details>
<summary>Expand current feature coverage, iOS differences, and security architecture</summary>

| Area | Supported Today | Not Yet Aligned with iOS |
| --- | --- | --- |
| UI | Dark/light themes, floating tab bar, search &amp; multi-select filters, 3-row row layout editor, Demo Mode | Not pixel-identical; no full tablet multi-window or English UI localization yet |
| Hosts &amp; Auth | SSH password / Ed25519 / keyboard-interactive 2FA, host key pinning, v1–v3 pairing codes, single jump host, auto-reconnect | Rex, native Windows, built-in Tailscale/ZeroTier setup, SSH certificate import |
| Terminal | Herdr TUI / Core / tmux / SSH, direct &amp; inline composer modes, full keyboard, 30 themes, touch scroll &amp; text selection | Uses xterm.js instead of libghostty; some hardware keyboard shortcuts are still WIP |
| Chat &amp; Approvals | Claude Code / Codex / Pi transcripts, tool summaries, CLI approval menus, Camera/Photo Picker/SFTP attachments, Skills | Full tool output cards, session resume for all harnesses, Agent Hand Off |
| Dev Tools | Git diffs/history, worktrees, file browser, static localhost preview, optional GitHub tab, multi-host usage &amp; widget | Worktree deletion, dynamic web/port auto-discovery, full GitHub actions |
| Notifications | Foreground polling alerts, Herdr TUI background SSH event subscription &amp; gap catch-up (no Google Play Services required) | Wake after force-stop, tmux/Core background push |

**Data and Security**:
- All UI assets are bundled inside the APK; remote terminal output is never executed as web script.
- Device private key seeds and host credentials (including passwords) are encrypted with an Android Keystore AES-GCM key; unsent terminal and session drafts remain in memory only. Bot drafts and Bot messages that were not sent yet are kept unencrypted in the app's private storage, so that they survive a restart; they are deleted once sent, cleared, or when the app data is cleared.
- Uploaded attachments are stored in remote `~/.heeler-uploads/` (manage retention on your host); voice dictation delegates to Android system speech services.
- Architecture: Kotlin + Java + WebView + C++ (JNI handles only Base64 encoding for 1024–8192 byte PTY chunks; see [cpp/README.md](cpp/README.md)).
- Detailed parity scope and known differences are documented in [PARITY.md](PARITY.md).

</details>

## Download and Build

### Download from GitHub Releases (Recommended)

Go to **[GitHub Releases](https://github.com/chaochaoxiaochao/HeelerAndroid/releases)** to download the latest signed release `.apk` along with `SHA256SUMS` and release notes.

Once a version with **检查更新** (0.3.0-bot.1 or later) is installed, the app updates itself. The phone downloads the package from GitHub by itself. When it cannot, a connected computer downloads it with `curl` and hands it over through SSH. The app checks the SHA-256, the signer and the version before it asks Android to install, and keeps no package afterwards. Android asks you to allow Heeler to install apps the first time; some vendors, such as Xiaomi, add a check of their own. A stable version is offered stable releases only, a `-bot.N` version also prereleases.

A Heeler package that the Bot delivers in the chat installs with one tap, without a GitHub release: the app fetches it over the existing SSH connection and accepts only a newer Heeler with the same signer. There is no published checksum to compare in this case. The file on the computer stays.

### Download CI Development Builds

Open **[Actions → Android CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)**, select a passing run, and download `Heeler-*-debug.apk` (retained 14 days) or `Heeler-test-reports` (retained 7 days, including multi-viewport screenshots and `SHA256SUMS`).

> **Note**: CI builds use an ephemeral debug signing key, while GitHub Releases use a fixed release certificate. You cannot install one over the other directly—uninstall first when switching channels.

### Build Locally

Requirements: JDK 17 or 21, Android SDK Platform 35, and Build Tools 35.0.0 (uses bundled Gradle Wrapper 8.9, AGP 8.7.3, and Kotlin 2.0.21).

```bash
# Debug APK and androidTest APK
./gradlew assembleDebug assembleDebugAndroidTest
# Output: build/outputs/apk/debug/HeelerAndroid-debug.apk

# Release APK
./gradlew assembleRelease
# With signing configured:    build/outputs/apk/release/HeelerAndroid-release.apk
# Without signing configured: build/outputs/apk/release/HeelerAndroid-release-unsigned.apk (must be signed before install)
```

> **Fixed local signing (avoiding signature conflicts on upgrade)**: Configure `heeler.keystore`, `heeler.keystorePass`, `heeler.keyAlias`, and `heeler.keyPass` in git-ignored `local.properties` (or set environment variables `HEELER_KEYSTORE`, `HEELER_KEYSTORE_PASS`, `HEELER_KEY_ALIAS`, and `HEELER_KEY_PASS`) so local `debug`, `androidTest`, and `release` builds share one signing key. Never commit keystores or `local.properties`.

### Tests and Local Emulator Verification

The full regression script runs Playwright UI checks plus OpenSSH, Git, and JVM protocol suites (requires Node.js 20+, JDK 17 or 21, OpenSSH, Git 2.36+, and Chromium):

```bash
# Install test dependencies
npm ci --ignore-scripts
bash ci/deps.sh

# Run local regression suite (point CHROMIUM to local Chrome/Chromium, or omit after `npx playwright install chromium`)
CHROMIUM=/usr/bin/google-chrome bash ci/test.sh
```

See [tests/device/local-emulator.md](tests/device/local-emulator.md) for the Android 15 emulator setup, isolated SSH + real Herdr test workflow, and QA checklist; see [.github/workflows/android.yml](.github/workflows/android.yml) for the full CI pipeline.

## Credits and Upstream iOS

Huge thanks to **[@ZingerLittleBee](https://github.com/ZingerLittleBee)** and all contributors for designing and open-sourcing **[Heeler](https://github.com/ZingerLittleBee/Heeler)**!

- **Upstream iOS / iPadOS Repository**: [https://github.com/ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler) ([Website](https://heelerapp.com) · [App Store](https://apps.apple.com/us/app/id6797263135))
- Product design, visual guidelines, Herdr/Core protocol rules, icons, and selected test vectors originate from `ZingerLittleBee/Heeler`. Android Ed25519 framing and JSch integration also referenced [xadcv/Heeler](https://github.com/xadcv/Heeler/tree/182bf44/android).
- Thanks to the open-source libraries and fonts bundled in this project: JSch (mwiede), Bouncy Castle, ZXing, xterm.js, Pele, Lucide, iTerm2-Color-Schemes, JetBrains Mono, and IBM Plex Mono. Full attributions and license texts are in [NOTICE](NOTICE) and [licenses/](licenses/).

## License

Aligned with upstream iOS Heeler, this project is licensed under the **[Apache License 2.0](LICENSE)**. Third-party copyright and license notices are in [NOTICE](NOTICE) and [licenses/](licenses/) (and bundled inside the APK under **Settings → Open Source Licenses**).
