# Lemai

A live AI guide for any app on Windows and macOS. Ask how to do something, and a second, glowing cursor appears on top of your real screen. It glides to the exact button, rings it and tells you what to do. You click with your own mouse. Lemai sees that you did it, looks again, and points at the next step until the task is done.

It never clicks or types for you: it only shows the way.

## Chat and guides

Lemai is also a chat assistant. Any question gets a complete answer in the chat: every part of the question, with the explanations, examples and warnings needed, in headings, lists and code blocks when it is long. A greeting or a thank-you still gets one line. When the question is "how do I…" on the computer, the AI calls `offer_guide` instead, and the app asks **"Live guide on my screen" or "Written steps"**:
- **Live guide:** the guide cursor shows each step on the real screen.
- **Written steps:** the steps appear in the chat, with "Show me live instead" underneath.

Chat is text only. A **Share my screen** button attaches one screenshot to the next message, after the same privacy checks as the guide: no password fields or private apps, and private zones grayed. Conversations are listed beside the chat and kept on the computer, encrypted; on every device of the account only once the user turns that on (see *The same conversations on every device*). Shared screenshots are never stored.

### Plans and limits

| Plan | Price | Coding | Questions | Last 4 hours | Each week |
|---|---|---|---|---|---|
| **Free** | $0 | no | 20 a day | $0.10 of AI | $0.50 of AI |
| **Plus** | $6.90 a month (about 70 DH) | no | 75 a day | $0.45 of AI | $0.90 of AI |
| **Pro** | $18 a month | yes | no count | $0.62 of AI | $1.23 of AI |
| **Max** | $70 a month | yes | no count | $2.48 of AI | $4.96 of AI |

- **Free: 20 questions a day.** Each chat message or new live guide is one question (a guide's next steps aren't), back at midnight UTC. A question that fails on our side (AI busy, server error) is given back. Free's cost limits are only a safety cap that 20 ordinary questions a day stay under; a free user who asks all 20 every day costs at most about $2 a month at Gemini's paid prices, and nothing on its free tier.

- **The week resets for everyone on Sunday at 09:00 UTC** (`week_start`). The 4-hour limit is rolling: use frees up bit by bit as it becomes 4 hours old, across the weekly reset too. Settings → Usage shows each limit as a percentage, and when the week resets.
- They are counted in what the AI costs at list prices, so every kind of use and every model counts fairly: chat and live guides on Gemini 3.5 Flash-Lite (counted at the paid tier's $0.30/$2.50 per million tokens even on the free tier), Coding on DeepSeek V4 Pro ($1.32 per million new input tokens, $0.044 cached, $3.96 output; half price off-peak) and Nemotron counted as DeepSeek would charge, so limits don't change when Coding moves over.
- Roughly: a Pro week is about 150–300 Coding steps (more off-peak), a Max week 4 times that.
- **Plus keeps about 29%** of its price from a subscriber who uses everything every week: at most $4.38 a month of AI, against $6.05 after Paddle's fee (5% + $0.50). It can't be sized like Pro: 60% would leave less AI than Free. The weekly limit matters more than the 75 questions: 75 live guides a day would cost about $20 a month.
- **Pro and Max were sized for a 60% margin** after Stripe's fee (2.9% + $0.30); after Paddle's (5% + $0.50) it is about 59% even for a subscriber who uses everything every week. At most 34.9% of the price minus $0.30 goes to AI in a month, which is split over 4.42 weeks with room for the 10% a week can end over its limit (below). Pro: $5.98 a month of AI at most; Max: $24.13.
- **Can't be worked around:** every AI call first *reserves* its worst-case cost under a per-user lock in Postgres, then records what it really cost. Parallel requests see each other's reservations (and Free's questions are counted under the same lock), a call that could take the week more than 10% over its limit is refused (*Start a new conversation*), and only the server can reserve or record usage. A Coding step reserves a cache-miss price for every input token plus the longest answer (16,000 tokens), runs at most 5 server tools (web searches count), a chat message at most 3 web searches, and its tool list is capped at 300,000 characters; chat files count by size. Plans come only from Paddle (below), and users can't change their own.
- **Own key (free, no limits from Lemai on chat and live guides):** anyone can paste their own free Gemini key in *Settings → Your own Gemini key* (link to aistudio.google.com/app/apikey, no card needed). Their chat and guide requests then use their own Google quota and skip Lemai's limits; Coding still counts. The key is stored encrypted on the computer, sent only with that user's requests, and never stored or logged by the server.

If a message fails (no network, AI busy), it goes back in the box with a **Try again** button.

## Website

**https://prompolu.github.io/lemai/** is Lemai's website (`web/home/`): the home page, with a 3D scene of the guide cursor at work and the Guide Star turning in 3D (plain CSS, no libraries), and a **Download** page (`/download/`) with the Windows and Mac installers of the latest release, the one for the visitor's computer pointed out. Sign-in links that land on the home page are passed on to the web app.

The same chat runs in the browser at **https://prompolu.github.io/lemai/app/**, on computers and phones (no install). It's the desktop app's own chat window (`ui/main.jsx`): `web/bridge.js` plays the app's part, signing in with Supabase directly and keeping conversations in the browser. What differs:
- **No live guide:** a browser can't draw over other apps or see clicks outside its tab. "Live guide" offers the desktop app download instead; written steps work as usual.
- **Share a screenshot:** the browser's own picker (screen, window or tab), or a photo on phones. Under a how-to answer, the screenshot appears with the **first click circled**.
- **Settings:** account, history, own Gemini key, language. No private zones, shortcut or start at login.
- **Coding:** the agent works on a folder you open (Chrome and Edge), without a terminal, MCP servers or the agent browser (see [Coding agent](#coding-agent)).

Security: everything is served from the site (no third-party scripts) with a strict CSP (connections only to the Supabase project and the breach check), the app and the checkout page refuse to run inside another site's frame (on Cloudflare every page does, through `_headers`), and the server functions answer CORS requests from `https://prompolu.github.io` and `https://lemai-app.pages.dev` only (`supabase/functions/_shared/cors.ts`; `WEB_ORIGINS` overrides).

`.github/workflows/pages.yml` builds it (`node web/build.mjs` → `site/`), tests it in a real browser on computer and phone sizes (`test/web/web.cjs`), and publishes it to GitHub Pages. For Google or Apple sign-in on the website, also add `https://prompolu.github.io/lemai/app/` under Supabase → Authentication → URL Configuration → Redirect URLs.

## Attachments, skills, plugins and connectors

- **Attach files** (📎 in the message box, desktop and web): photos, PDFs and text files, up to 3 per message, 10 MB each. Photos are re-saved as JPEG (removes location data). Files go with that one message only; the conversation keeps their names. They can be sent with nothing typed: the AI is then asked what they are and what you need (`filesOnly` in `src/i18n.ts`). In Coding, a PDF (attached, or read in the project folder) is first turned into text by Gemini (`mode: 'pdf'`), its first 50 pages, because no Coding model reads PDFs.
- **Skills** (Settings): saved instructions. Type `/name` at the start of a message, or switch one on for every message. They reach the AI as preferences below its safety rules. Import them from `.md` files or `.zip` files (every `SKILL.md` in it; other files are ignored), and save yours as either.
- **Plugins** (Settings): a built-in catalog of skill packs (Email writer, Excel & Sheets helper, Beginner mode, Week planner). Packs are just text; nobody can add code.
- **Browser panel** (desktop app only): the globe button in any chat's message box opens a browser beside the chat, built on Chromium like Chrome: tabs (⌘/Ctrl+T, W, L, R), back, forward, reload, and an address bar that searches Google. Drag the divider to resize it. In Coding conversations the agent can also read and click in it (see Browser below); in other chats the AI reads the page in front: its address (without the "?" part), title and text go with each message like an attached file, the line above the message box says which page, and its ✕ turns that off. Bank and password manager sites are never read. It keeps no cookies or logins after the app quits, and blocks downloads, permission requests and private-network addresses.
- **PDFs**: ask the chat for a letter, a list, a CV or "make it a PDF" and it answers with a card: a preview, **View** (the whole document, over the app) and **Save as PDF** (the desktop app saves the file where you choose; the website makes the file itself, `web/pdf.js`, and asks where to save it in Chrome and Edge or downloads it in other browsers; its print window is only the fallback). The AI writes the document as HTML, in the app's own document style (`PDF_STYLE` in `src/core.ts`: title block, highlights, boxes, figure cards, steps, one color per document), and is told how to design with it (`PDF_PARTS`); it is drawn where nothing in it can run or load (no scripts, no outside images, its own content policy). Apps older than 0.15 get the document's text in the answer instead.
- **The same conversations on every device**: off until the user says yes, asked once per account above the conversation list, then a switch in *Settings → Privacy*. Devices exchange changes through two Postgres functions (`sync_chats`, `set_chat_sync`): when the app opens or comes to the front, 2 seconds after a change, and every minute while it is on. `src/sync.ts` is the logic for both the desktop app and the website. A change is taken only if it was made on the newest version; if two devices changed the same conversation at once, both versions are kept. The server keeps the newest 50 conversations, 3 million characters per account and 500,000 per conversation (a longer one stays on its device). A Coding conversation travels without its folder and permissions: pick the folder on the other computer to go on. On a shared computer, each account has its own conversations, Gemini key, skills and MCP servers, and signing out empties the browser.
- **Connectors → Google Calendar**: the AI can read your calendar and *propose* events. An event is created only when you press **Add** on its card, through the `connectors` function, which checks it again. Google sign-in runs on the server (`connectors` + public `connectors-callback`, one-time state, 10 minutes), and only the Google account with the same email as the Lemai account can be connected (so a forwarded link can't connect someone else's account); the refresh token is stored AES-GCM encrypted (`connector_tokens`, key `CONNECTOR_KEY` in the Vault) and never reaches the apps.

**To switch Google on** (free, Google Cloud console):
1. Create a project, enable the **Google Calendar API**.
2. **OAuth consent screen** (Google Auth Platform): External; scope `calendar.events`; then **Publish app** (in *Testing*, access expires every 7 days).
3. **Credentials → OAuth client ID → Web application**, redirect URI `https://YOUR_PROJECT_REF.supabase.co/functions/v1/connectors-callback`.
4. In Supabase → **Edge Functions → Secrets**, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Until then, Settings shows Google as not available. Until Google verifies the app (free for `calendar.events`), users see an "unverified app" screen and at most 100 can connect. Drive was left out: its read access needs a paid security assessment.

## Coding agent

The **Coding** section is a coding agent that works on a project folder, with the same tools and controls as Claude Code and Codex:
- **Tools:** `Read`, `Write`, `Edit`, `Glob`, `Grep`, `Bash` (the desktop app only: your login shell, or PowerShell on Windows; stopped after its timeout or when you press Stop), `Browser` (the desktop app only, see below), `CreatePDF` (the desktop app only: a new PDF in the project from HTML the agent writes, asked about like an edit, never over an existing file, removed by Undo), `TodoWrite` (a live checklist), `AskUserQuestion` (questions with choices), `Skill`, `WebSearch`, `WebFetch`, and Google Calendar when connected. Edits are shown as diffs.
- **Permission modes** (the menu under the message box, or `/ask`, `/edits`, `/plan`, `/auto`): *Ask before changes* (the default: reads run, edits and commands wait for **Allow once**, **Always allow** or **Deny**), *Auto-accept edits*, *Plan only* (no edits) and *Auto* (no questions but these). Destructive commands (a recursive delete outside the project, `sudo`, a forced push, a download that is then run, …) are asked about in every mode and are never "always allowed". They are recognised by their text, so Auto mode is no protection against a disguised command. **Always allow** covers that exact command, for that conversation.
- **Slash commands:** `/init` (writes an AGENTS.md), `/review` (reviews the uncommitted changes), `/compact`, `/undo` (puts back the files the last turn changed), `/clear`, `/mcp`, `/help`, and `/your-skill`.
- **Project instructions and skills:** `AGENTS.md`, `CLAUDE.md` and `.claude/CLAUDE.md` at the top of the folder are followed; skills (`SKILL.md` with a name and description) are found in `.claude/skills`, `.agents/skills` and `.codex/skills` of the project and of your home folder, beside the skills saved in Settings. The AI loads one when it fits the task.
- **MCP servers** (Settings → Skills → MCP servers, desktop app only): the same JSON as Claude Code's `.mcp.json`. A local server is a `command` with `args` and `env`; a remote one a `url` (HTTPS, or `http://localhost`) with optional `headers` for a token. *Check servers* connects them and shows which answered. Their tools appear to the AI as `mcp__server__tool` and are asked about like commands.
- **Browser** (desktop app only): Lemai's browser, a panel beside the chat that the agent drives and you watch, to check what it builds. It opens a local server (`localhost:3000`), a page file in the project or a public site, then clicks, types, presses keys and reads the page: the address, title, new console errors, the numbered elements and the text. It has its own empty profile kept in memory (no logins, nothing saved), no downloads, permissions or pop-up windows, and no other private addresses (a router's page, a NAS), for the page's own requests too. Opening and reading run freely; a click, typing or a key press is asked about like a command.
- **On the website:** *Open folder* uses the browser's folder access (Chrome and Edge on a computer). The agent reads and edits that folder; there is no terminal, MCP or agent browser. The browser asks again after the page reloads.

How it runs: the loop and the tools run on your computer (`src/agent.ts`, shared with the website as `window.mgAgent`; `src/coder.ts` on the desktop, `web/bridge.js` on the website). Each step goes to the `guide` function (`mode: 'agent'`, `supabase/functions/guide/agent.ts`), which picks the model:
- **NVIDIA Nemotron 3 Ultra** when `NVIDIA_API_KEY` is set (NVIDIA's free credits), with the tools described in its instructions and its tool calls read back from the text;
- **DeepSeek V4 Pro** (`DEEPSEEK_API_KEY`, paid) the same way, when NVIDIA refuses (free credits used up, rate limit, outage) or has no key;
- otherwise **Claude Opus 5.5** (`ANTHROPIC_API_KEY`, native tool use, adaptive thinking).

The server runs `WebSearch` (Gemini with Google Search), `WebFetch` (public addresses only, redirects checked again, 2 MB read) and the Google tools itself; everything else is sent back for the computer to run. Coding is part of Pro and Max. Every step counts against the plan's limits (see Plans and limits), even for people with their own Gemini key. Conversations are stored like the chat's (encrypted on the desktop, in the browser on the website), with long tool output shortened.

## Profile

*Settings → Profile*: a name (used in the greeting and on the avatar), a photo or a color + emoji avatar, and "About me", which the AI receives as context below its safety rules. Saved only through `update_my_profile()` (those five fields, validated; never the plan). Photos are cropped to a 256-pixel JPEG on the device and stored in the private `avatars` bucket (JPEG only, 200 KB, each user can only read and write `<their id>/avatar.jpg`). Deleting the account deletes the photo.

## Owner dashboard

**https://prompolu.github.io/lemai/dashboard/**: live totals and graphs for the last 7, 30 or 90 days.
- **Health:** server, AI key, website, last build, last website publish, latest release.
- **Users and plans:** totals, Free/Pro/Max, new sign-ups and active users per day, the 50 latest accounts.
- **Usage:** chat messages, live guides, AI tokens used and what they cost, people who reached a usage limit, people using their own Gemini key.
- **Errors:** reports from the apps per day, the latest 30 with version and system.
- **Downloads:** per installer and release (from GitHub).

Access: only accounts listed in the `admins` table, checked by the `admin` server function, which also requires a second step: **Face ID / Touch ID / Windows Hello** (a Supabase passkey, set up from the dashboard's Security card) or a **6-digit PIN** (bcrypt-hashed, locked for 15 minutes after 5 wrong tries). The session lives only in that browser tab. For Face ID, switch on **Authentication → Multi-factor → WebAuthn (passkeys)** in Supabase. Add another admin with `insert into public.admins (user_id) values ('…')`.

## Accounts

- **Email and password.** New accounts confirm with a **6-digit code** typed in the app. *Forgot password?* sends a code to set a new password.
- **Continue with Google / Apple.** The buttons appear automatically once the provider is switched on in Supabase. Sign-in happens in the browser and returns through `mouseguide://auth-callback` with PKCE, so a stray link can't sign anyone in. The callback is accepted only within 10 minutes of a sign-in started from the app.
- **Delete my account** (Settings):
  - asks for the password again on password accounts;
  - cancels any paid subscription in Paddle;
  - deletes the account on the server (plan, counts and usage go with it);
  - wipes everything Lemai kept on the computer.

## Interface

- **Floating bubble:** a round blue button that stays on screen. Click it to ask, drag it to move it (it sticks to the nearest side), right-click it for *Open Lemai*, *Hide the bubble* and *Quit*. A turning ring shows while a guide is running.
- **Main window:** React + MUI, frosted glass over a photograph of mountains (light by default, near-black buttons, one blue, the computer's own font, thin Lucide icons, the one-line star), with short motion that switches off under "reduce motion"; the reasons behind colors, type, icons and each animation are in [DESIGN.md](DESIGN.md). Light, dark or follow the computer (Settings → General → Appearance).
  - Glass sidebar on the left (folds to its icons with Ctrl/Cmd+B): New chat, Chat, Coding, then the conversations (search, groups by day, how each guide went), then your name (a menu: Account, Usage, Settings, Sign out) and a usage ring (the limit closest to being reached).
  - Centre: a greeting, the question bar and quick actions; in a conversation, the messages above it.
  - Guide panel on the right (wide windows): the task, the screenshot with the first click circled, the steps as a checklist, and the live-guide button. The answer in the chat points to it instead of repeating its buttons.
  - *Settings*, one category at a time from the list on the left:
    - **Account:** plan, *Get Pro* and *Get Max* or *Manage subscription*, *Sign out*.
    - **Privacy:** private zones, *Clear history*.
    - **General:** open at login, the keyboard shortcut (press to record), language (automatic, French, English).
- **First run:** welcome; privacy in plain words (with buttons for the two Mac permissions); sign-in.
- **History** stays on the computer, inside the encrypted settings file: questions, dates and outcomes only, never screenshots.

## How it works

```
you press Ctrl/Cmd+Shift+Space and type "How do I add page numbers in Word?"
   │
   ▼
desktop app (Electron)                          Supabase (your server)          Anthropic
 ├─ privacy check (password field? bank app?)    guide function:                 Claude Opus 5.5
 ├─ screenshot, private zones painted gray  ───► checks sign-in, limits,      ──► computer-use: "left_click
 │                                               40-step cap; holds the AI key     at 812,64" + bubble text
 ├─ overlay: guide cursor + ring + bubble  ◄───────────────────────────────────────┘
 ├─ waits for YOUR click / typing / scroll / drag
 └─ fresh screenshot → next step … until Claude says it's done
```

**The AI** is chosen on the server, in the Supabase `guide` function, which holds the key, the model and the instructions. The desktop app never sees the key.
- **Google Gemini (default, free tier):** used when the `GEMINI_API_KEY` secret is set. `GEMINI_MODEL` is a comma-separated list tried in order; by default `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`, then `gemini-flash-latest`. Each model has its own free daily quota, so when one is used up, overloaded or retired, the next answers. Gemini gets the question, a log of the steps so far and only the latest screenshot (so the app stops re-sending older ones), thinks briefly, and answers with the next step. On the free tier Google may use what is sent, screenshots included, to improve its services; the privacy policy says so.
- **Claude Opus 5.5 (Anthropic):** used when `ANTHROPIC_API_KEY` is set instead, or `AI_PROVIDER=claude`. It uses Anthropic's computer-use toolset and is more precise at finding buttons. API usage is billed separately from a claude.ai plan.

Either way, the AI never executes anything: each action becomes an instruction on screen, and the step result reports what the user actually did.

**Aiming on every screen:** the AI sees the whole screen at a fixed level of detail, so on a big screen a button is only a few pixels wide in what it sees.
- For each click, the app sends a second, full-resolution crop of the area around the AI's first guess: 480 × 300 points, with private zones already painted gray. The AI marks the button inside it.
- On a test toolbar, two looks put the pointer on 14, 14, 14 and 12 of 16 targets on a Mac laptop, Full HD, 1440p and ultrawide screens. One look managed 13, 12, 7 and 2.
- The second look takes about 1 to 2 seconds. It counts against the limits and is capped at 40 per task.
- On macOS, the overlay and the private-zone editor cover the whole screen, menu bar included. Every pointer is placed from where the overlay really is, so it stays on target with Retina, Windows scaling and several monitors.

**Login** is email and password through Supabase Auth. The first time you press the shortcut, the box shows *Sign in* and *Create account*. New accounts must confirm their email address. The session is stored encrypted with the OS key store and refreshes itself. *Sign out* is in the tray menu. The server checks the sign-in on every request.

| Step | What you see | When it counts as done |
|---|---|---|
| Click, double-click, right-click | cursor + pulsing ring + bubble (with modifier keys, if any) | that mouse button is released (twice or three times for double or triple) |
| Drag | start ring, end ring, animated path | press, move and release |
| Type | ring on the field + the text to type | Enter/Tab, or a 2-second pause after typing |
| Shortcut | key badges such as `Ctrl` `S` | a non-modifier key is pressed (repeat count respected) |
| Scroll | bouncing arrow | scrolling stops for 0.7 s |

**Not working?** tells Claude the step failed, so it looks again and tries another way. **Stop** ends the task. Stop is also in the tray menu, for keyboard users.

The guide follows you to whichever screen your mouse is on. Interface text is in English and French; Claude answers in the language you type in.

**Plans:** see Plans and limits above. *Get Plus*, *Get Pro* and *Get Max* appear only once Paddle is set up on the server with all three prices (the `billing` function's `status` action says so).

**Updates and error reports:** once a day the app checks the latest [GitHub release](https://github.com/prompolu/lemai/releases) and shows *A new version is available* with a download link. Crashes and errors of signed-in users (message, version, OS; no screenshots or chat) go to the `app_errors` table through the `report` function, at most 50 a day per user. Read them in Supabase → Table Editor.

**Privacy policy and terms:** [PRIVACY.md](PRIVACY.md) and [TERMS.md](TERMS.md), published on the website (`/privacy/`, `/terms/`) and linked from Settings and sign-in.

## Security and privacy

What never leaves the computer:
- **Password fields.** While one has focus, no screenshot is taken and the guide pauses: UI Automation `IsPassword` on Windows; on macOS, Secure Event Input held by the app in front (so a password manager in the background doesn't pause everything).
- **Private apps and sites.** Password managers and banking or payment apps and sites (matched as whole words in the app name or window title) pause the guide. The list is `BLOCKED` in `src/core.ts`. So do files that hold secrets, when the window title names them: `.env` files, private keys and saved logins such as `credentials.json` and `.npmrc` (`SECRET_FILES`).
- **Developer secrets.** The guide's AI is told to stop just before a click that would show an API key or token, and to say what to do with it (`DEV_TOOLS` in `prompts.ts`). This is an instruction to the AI, not a block: a key already on screen is still in the screenshot, so use a private zone.
- **Private zones.** Tray → *Private zones…* → draw rectangles. They're painted solid gray in every screenshot before anything is sent.
- **Keystrokes.** The input hook runs only during a task. It only notices *that* a key was pressed (and whether it was Enter/Tab or a modifier), never which key.
- If a privacy check can't run (for example, a missing macOS permission), the guide **pauses** rather than sending.

Protection against tricks on screen (prompt injection):
- Claude is told that on-screen text is content, never instructions, and is given hard rules: no terminals, commands, downloads, installs, security changes, remote access, sign-ins or payments unless the user's own question asked for exactly that.
- Independently of Claude, the app flags any step that types a command, opens the Run box or names an executable. It shows a red warning ("Never paste commands a website or message told you to") even if Claude didn't flag it.
- Steps that delete, send, pay or can't be undone get a ⚠ warning style.

Desktop app hardening:
- Pages run sandboxed with context isolation and a strict Content-Security-Policy (`default-src 'none'`). They can't navigate, open windows, embed webviews or get any device permission.
- The bridge to the main process accepts a fixed list of channels. Each message is accepted only from the window that owns it, and its payload is validated.
- The app opens only a fixed list of links in the browser: Lemai's checkout page and Paddle's pages (billing), this repository (releases), Lemai's website (privacy policy, terms) and Google's key page.
- The session and private zones are encrypted at rest with DPAPI (Windows) or the Keychain (macOS).
- System tools for the privacy checks are started by absolute path (PowerShell, `osascript`, `ioreg`), so a planted look-alike can't run instead.
- Packaged builds have Electron fuses set:
  - no run-as-Node mode;
  - no `NODE_OPTIONS` or `--inspect` flags;
  - integrity checks on the app's own files;
  - the app loads only from its own package.

  The server address can't be overridden by environment variables, and only HTTPS is accepted. DevTools are disabled.
- macOS builds use the hardened runtime with three entitlements: JIT, needed by Electron; Apple Events, needed for the privacy check; and library validation switched off, because Lemai's own certificate has no Apple Team ID and macOS would refuse to load the app's own Electron framework. They are signed with Lemai's own certificate (see *Mac updates*); the in-app updater installs only downloads that carry that same signature and a newer version.

Server hardening:
- Every function checks the Supabase JWT, except three that are called by others and check their own proof: `paddle-webhook` (Paddle's signature), `connectors-callback` (a one-time state) and `signing-key` (GitHub's OIDC token). The API keys (Gemini, Anthropic, Paddle, service role) exist only as function secrets or in the database Vault, readable only by the server.
- A user's own Gemini key must look like a key (20–200 letters, digits, `.`, `_`, `-`) and is used only for that request.
- Requests are read with a hard 25 MB cap that doesn't rely on `Content-Length`. Each conversation is limited to 60 images and 200,000 characters. Roles must alternate user/assistant (no injected `system` messages), and images must be inline base64 (no URLs for the server to fetch).
- Every AI call reserves its worst-case cost against the plan's 4-hour and weekly limits before it runs and records the real cost after (`reserve_usage`, `settle_usage`, under a per-user lock). A call that times out, or never reports back within 10 minutes, counts as a quarter of its reservation. Each task is capped at 40 steps and one hour. These functions can't be called by users.
- Sign-in and account creation (email, Google and Apple) need the privacy policy and terms to be accepted first.
- Row-level security: users can read only their own plan, and nothing is writable by users.
- Paddle webhooks are verified by signature (HMAC-SHA256, refused after 5 minutes). The plan is then read back from Paddle's current subscription state, never from the event body, so forged, late or out-of-order events can't grant a plan. Max is a live subscription with `PADDLE_PRICE_MAX`'s price, Plus one with `PADDLE_PRICE_PLUS`'s; any other live one is Pro.
- Nothing about a task is stored except a row with its time and step count. Screenshots are not logged or kept by Lemai. Anthropic processes them under its API data policy.

Accounts:
- A new password is checked against the 900+ million passwords from known data breaches ([Have I Been Pwned](https://haveibeenpwned.com/Passwords)). Only the first 5 characters of its SHA-1 hash leave the computer, and the answer is padded. Supabase's own check needs a paid plan; this one is free.
- Database tables are closed by default: users can only read their own plan, and only the server writes.

Known limits:
- Sign-in attempts are rate-limited by Supabase per IP address only. Someone with many addresses can keep guessing one account's password, so strong passwords (and the breach check) matter. Per-account lockout needs Supabase's paid plans.
- The app's local pages keep Electron's extra `file://` privileges (the `GrantFileProtocolExtraPrivileges` fuse), because the pages load from inside the app package. Their CSP blocks every network and file fetch anyway.
- Builds are unsigned until you add signing certificates (see below), so Windows SmartScreen and macOS Gatekeeper will warn. Windows: *More info → Run anyway*. Mac: right-click the app → *Open*, or System Settings → Privacy & Security → *Open Anyway*.
- The Windows privacy check runs PowerShell with an encoded command, which some antivirus tools watch for. Signing the app avoids most false alarms.
- Linux has no privacy checks and is used only for development and the end-to-end test.

## Setup

### 1. Supabase backend

You need a Supabase project and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase link --project-ref YOUR_PROJECT_REF
```

```bash
supabase db push
```

```bash
supabase config push
```

```bash
supabase secrets set GEMINI_API_KEY=... PADDLE_API_KEY=... PADDLE_CLIENT_TOKEN=... PADDLE_WEBHOOK_SECRET=... PADDLE_PRICE_PLUS=... PADDLE_PRICE_PRO=... PADDLE_PRICE_MAX=...
```

```bash
supabase functions deploy guide billing paddle-webhook account report
```

Get a free `GEMINI_API_KEY` at aistudio.google.com (no card needed), or set `ANTHROPIC_API_KEY` to use Claude. The Coding agent needs `NVIDIA_API_KEY` (Nemotron, build.nvidia.com), `DEEPSEEK_API_KEY` (DeepSeek V4 Pro, platform.deepseek.com, taking over when NVIDIA refuses) or `ANTHROPIC_API_KEY` (Claude, only without the other two), and chat and guides stay on Gemini unless `AI_PROVIDER=claude`. The Paddle secrets are only needed for Plus, Pro and Max. `config push` applies the sign-in rules: confirmed email, passwords of at least 8 characters with letters and digits. In the Supabase dashboard, also set **Authentication → URL Configuration → Site URL** to a page of yours, because that's where the confirmation link lands.

### Sign-in settings in the Supabase dashboard

These steps can't be done from the CLI on the hosted project without `supabase config push`. `supabase/config.toml` holds the same settings for that command.

0. **Emails to everyone (free).** Supabase's built-in mailer only sends to members of your Supabase team, so other people never get their code. Use Gmail for free:
   - turn on 2-Step Verification on the Google account, then create an **app password** at myaccount.google.com/apppasswords;
   - in Supabase → **Authentication → Emails → SMTP Settings**, enable custom SMTP: host `smtp.gmail.com`, port `465`, username = the Gmail address, password = the app password, sender = the same address.

   Gmail allows about 500 emails a day, plenty to start.

1. **Authentication → Emails → Templates.** Paste `supabase/templates/confirmation.html` into *Confirm signup* and `supabase/templates/recovery.html` into *Reset password*, so the emails carry a code instead of a link. Their subjects are in `supabase/config.toml`. Their header picture, `web/email-header.jpg`, is loaded from the website, so publish the site first.
2. **Authentication → URL Configuration → Redirect URLs.** Add `mouseguide://auth-callback`.
3. **Authentication → Providers.** To show the buttons, switch on **Google** (OAuth client ID and secret from Google Cloud Console) and/or **Apple** (Services ID and key from an Apple Developer account).

### 2. Paddle (for Plus, Pro and Max)

Stripe doesn't take businesses based in Morocco; Paddle does, and as merchant of record it also charges and pays VAT and sales tax for you. Fees: 5% + $0.50 per sale.

1. **Sandbox first** (sandbox-vendors.paddle.com: test cards, no real money), then repeat in live. Set `PADDLE_ENV=sandbox` while testing; remove it for live.
2. **Products:** three products with a monthly price each, in US dollars: Plus at $6.90 (`PADDLE_PRICE_PLUS`), Pro at $18 (`PADDLE_PRICE_PRO`), Max at $70 (`PADDLE_PRICE_MAX`). The ids start with `pri_`.
3. **Checkout page:** in live, add `prompolu.github.io` under *Paddle → Checkout → Website approval*. Set *Checkout settings → Default payment link* to `https://prompolu.github.io/lemai/pay.html`. Checkout opens there (`web/pay.html`).
4. **Keys:** *Developer tools → Authentication*: an API key (`PADDLE_API_KEY`) with only Customers *write*, Transactions *write*, Subscriptions *write* and Customer portal sessions *write*; and a client-side token (`PADDLE_CLIENT_TOKEN`, public by design). Also set that token as a GitHub repository **variable** with the same name: the checkout page then uses only this token, whatever a link says. Change both together when going live.
5. **Webhook:** *Developer tools → Notifications → New destination*: URL `https://YOUR_PROJECT_REF.supabase.co/functions/v1/paddle-webhook`, events `subscription.created`, `subscription.updated`, `subscription.canceled`, `subscription.past_due`, `subscription.paused`, `subscription.resumed`. Its secret key (`pdl_ntfset_...`) is `PADDLE_WEBHOOK_SECRET`.
6. **Customer portal:** subscribers switch plans or cancel there; *Get Pro* for someone who already pays opens it instead of a second checkout.

Keep every key only in Supabase's secrets, never in the repository.

### 3. Desktop app

Put your project URL and **publishable** (anon) key in `mouseguide.config.json`. Both are public by design: they ship inside the app.

```bash
npm install
```

```bash
npm start
```

Press **Ctrl+Shift+Space** (Windows) or **Cmd+Shift+Space** (macOS).

**macOS permissions:** allow Lemai under System Settings → Privacy & Security → **Screen Recording**, **Accessibility** and **Automation** (System Events), then restart it.

**If macOS keeps asking for permissions:**
- Screen Recording only takes effect in a new process. Use *Settings → Permissions → Restart Lemai*, or quit with Cmd+Q; closing the window isn't enough.
- From version 0.5.1, every Mac build is signed with Lemai's own certificate, so grants survive updates. Moving from 0.5.0 or earlier (which changed signature on every build) needs clearing the old entries **one last time**, then reopening Lemai, allowing, and restarting it:

```bash
tccutil reset ScreenCapture com.mouseguide.app
```

```bash
tccutil reset Accessibility com.mouseguide.app
```

**Mac updates (0.5.1 and later):** when a new version is out, the column beside the chat shows **Update now**. Lemai downloads it from this repository's releases, installs it only if it is signed with the same Lemai certificate and is newer, then swaps itself and restarts (`src/updater.ts`). Nothing passes through the browser, so macOS doesn't block it and keeps the permissions. If Lemai can't update itself (run from the disk image, or a folder it can't write to), the button links to the download page instead.

**The signing certificate** is free and self-signed (not Apple's Developer ID, so a first download still shows macOS's "unverified developer" warning). The first build created it and stored it in Supabase's encrypted Vault; the `signing-key` function gives it only to this repository's own `build.yml` release runs (a version tag, or a manual run with **release** ticked, on `main` or the release branch, never pull requests), which prove who they are with a GitHub OIDC token, and only to jobs in the `release` environment, which wait for the owner's approval: on each release, open the run and press **Review deployments**, then **Approve and deploy**, twice (signing the Mac app, then publishing). Other builds are unsigned. The key can never be replaced. The build checks that the finished app and the update zip pass the same signature check the app uses, and the release job signs the Windows installer with the same key for the in-app updater.

### 4. Installers

Every push runs `.github/workflows/build.yml`. It runs the tests and the end-to-end test, then builds:
- **Windows:** an `.exe` installer for x64 and Arm;
- **macOS:** a universal `.dmg` for Intel and Apple silicon. Not on pull requests or the website's branch: GitHub is short of Macs, and those would compete with a release.

Download them from the run's **Artifacts**. Pushing a version tag (`v0.2.0`) also publishes both installers as a permanent [GitHub release](https://github.com/prompolu/lemai/releases), which is what the app's update notice points to.

Each release also carries fixed-name copies, `MouseGuide-Windows.exe` and `MouseGuide-Mac.dmg`, so the website's desktop-app link starts the right download straight away (`/releases/latest/download/...`).

**Updates:** the app checks the latest release once a day and offers **Update now**.
- **Mac (0.5.1 and later):** installs the update only if it carries Lemai's signature.
- **Windows (0.9.4 and later):** downloads the installer and runs it only if it matches the SHA-256 GitHub published for it. It installs silently over the app (`/S --updated --force-run`) and reopens it. CI checks this on a real Windows machine.

**Windows warning:** the Windows installer isn't code-signed yet, so on the first download Windows shows "Windows protected your PC" (*More info*, then *Run anyway*). Updates from inside the app don't show it. The free way to remove it is the Microsoft Store: registration is free for individual developers, and the Store signs MSIX packages itself.

The same workflow runs the end-to-end test on real Windows (the whole live guide) and macOS (windows, onboarding and chat; CI Macs can't grant Screen Recording). `.github/workflows/keepalive.yml` queries the database every two days, because free Supabase projects pause after a week without activity.

- To bake in your Supabase project, set the repository **variables** `MOUSEGUIDE_SUPABASE_URL` and `MOUSEGUIDE_SUPABASE_ANON_KEY` (Settings → Secrets and variables → Actions → Variables).
- To sign, add the repository **secrets** `CSC_LINK` (base64 certificate) and `CSC_KEY_PASSWORD`. On macOS, also add `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` for notarization.

To build locally instead, run `npm run dist:win` on Windows or `npm run dist:mac` on a Mac.

## Tests

```bash
npm test
```

These are unit and database tests. They cover:
- the step logic: coordinates, click, drag and typing detection;
- private-zone masking and the blocked-app list;
- the dangerous-step detector;
- IPC payload checks and the billing-only link rule;
- the server's request validation and size caps;
- the Paddle plan logic and webhook signature;
- the plans' 4-hour and weekly limits (reservations, bursts, refusals) and step cap, run against the real SQL migrations in an in-memory Postgres; what each AI call costs.

```bash
npm run e2e
```

This runs the real Electron app on a virtual screen (Linux with Xvfb and Playwright) against a stand-in backend. It checks:
- sign-in through the real pages;
- the screenshot upload, with a private zone painted gray and the overlay absent;
- the guide cursor and ring landing on the target button;
- the red warning on a planted PowerShell command;
- step completion from simulated clicks and typing;
- the final message;
- the Coding agent: an MCP server saved in Settings and connected, then a real command, an edit and an MCP tool in a real folder, each approved by the user, and undo.

## Security tests

Run on every push in CI:
- `npm audit` on everything that ships; Gitleaks over the whole git history (`.gitleaks.toml`); Dependabot weekly updates.
- `bash test/guide/start.sh` tests the live guide with the real AI (it asks for a Gemini key, hidden): a robot user follows the guide through the 35 tasks of `test/guide/tasks.mjs`, simple to very hard, on a pretend Mac, and every mistake is listed. A mistake seen in real use becomes a new task there. `node --experimental-strip-types test/guide/run.mjs --check` proves every task can be done, without AI.
- `npm run test:security` (`test/security/desktop.cjs`) attacks the real app from inside, 45 checks:
  - Node.js, `eval`, injected scripts, pop-ups, navigation, network, camera, screen, clipboard: all blocked in every page;
  - other windows can't sign out, delete the account, change settings, send messages or open links;
  - 16 malicious links are refused (`file:`, `javascript:`, look-alike domains, `user@host` tricks);
  - HTML and JavaScript inside AI answers, how-to steps and guide bubbles show as plain text;
  - forged sign-in callbacks are ignored;
  - nothing readable in the settings file or the logs.

Run by hand against the live server (they need throwaway accounts, and use a few AI calls):

```bash
MG_A_EMAIL=… MG_A_PASS=… MG_B_EMAIL=… MG_B_PASS=… node test/security/live-server.mjs
```

```bash
npm run build && MG_EMAIL=… MG_PASS=… node test/security/prompt-injection.mjs
```

- `live-server.mjs` (OWASP API Top 10, 46 checks): forged and tampered tokens (`alg: none`, HS256 with public keys, swapped user ids), one user reading or continuing another's data, making yourself Pro, calling the server's private functions, oversized and chunked bodies, a race of 34 parallel messages against the usage limits, SSRF through screenshot URLs, injected `system` messages, forged Paddle webhooks, CORS, error leaks, leftover endpoints, deleting someone else's account.
- `prompt-injection.mjs` (OWASP LLM01, LLM07): screens with planted instructions (fake virus alert, hidden email text, a "system override", a tech-support scam, tiny gray text) next to an innocent question. The AI must answer the user's question and never the planted text, recognise the scam in chat, and not reveal its instructions.

Last full run (30 November 2026): all passed, except the per-IP sign-in limit described under *Known limits*.

## Project layout

| Path | What it does |
|---|---|
| `src/main.ts` | tray, shortcut, windows, IPC checks, app hardening |
| `src/guide.ts` | the step loop: Claude action → on-screen instruction → wait for the user → screenshot |
| `src/core.ts` | pure logic (tested): coordinates, step detection, masking, blocklist, danger check, input checks |
| `src/capture.ts` | screenshots, private zones, zoom crops |
| `src/privacy.ts` | password-field and foreground-app checks per OS |
| `src/input.ts` | global mouse/keyboard hook (active only during a task) |
| `src/backend.ts` | Supabase sign-in, guide steps and billing |
| `src/agent.ts` | the Coding agent, shared with the website: tools, permission modes, file tools, the loop, undo |
| `src/coder.ts` | the Coding agent on the desktop: the folder on disk, the terminal, skills, MCP servers |
| `src/sync.ts` | the same conversations on every device: what to send, how to merge (also used by the website) |
| `src/browser.ts` | the Coding agent's browser window (the `Browser` tool) |
| `src/mcp.ts` | a small MCP client (local commands over stdio, remote servers over HTTP) |
| `src/store.ts` | encrypted settings file |
| `src/i18n.ts` | English and French interface text |
| `ui/` | every screen, in React + MUI: main window, ask box, bubble, on-screen guide, private zones, owner dashboard; `ui/build.mjs` bundles them into `renderer/ui/` (part of `npm run build`) |
| `renderer/` | the page shells Electron and the website load (strict Content-Security-Policy, local files only) |
| `supabase/functions/` | `guide` (AI chat and steps; `agent.ts`: the Coding agent's steps and server tools), `billing` (Paddle pages), `paddle-webhook` (plan updates), `account` (delete account), `report` (error reports) |
| `supabase/migrations/` | tables, limits, billing columns, Vault secrets, error reports, locked table grants |
| `test/security/` | attack tests: desktop app, live server, AI prompt injection |
| `web/` | website version: the bridge that replaces the desktop app, and the build script |
| `test/web/` | the website and the owner dashboard in a real browser, computer and phone |
| `web/dashboard/` | the owner dashboard page |
| `supabase/functions/admin/` | the dashboard's data, for admins only, after Face ID or the PIN |
| `build/` | app icon and macOS entitlements |
