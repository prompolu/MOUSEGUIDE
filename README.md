# MouseGuide

A live AI guide for any app on Windows and macOS. Ask how to do something, and a second, glowing cursor appears on top of your real screen. It glides to the exact button, rings it and tells you what to do. You click with your own mouse. MouseGuide sees that you did it, looks again, and points at the next step until the task is done.

It never clicks or types for you: it only shows the way.

## How it works

```
you press Ctrl/Cmd+Shift+Space and type "How do I add page numbers in Word?"
   │
   ▼
desktop app (Electron)                          Supabase                      Claude
 ├─ privacy check (password field? bank app?)    guide function:               computer-use
 ├─ screenshot, private zones painted gray  ───► sign-in check, daily limit, ─► toolset: "left_click
 │                                               40-step cap, holds API key      at 812,64" + bubble text
 ├─ overlay: guide cursor + ring + bubble  ◄─────────────────────────────────────┘
 ├─ waits for YOUR click / typing / scroll / drag
 └─ fresh screenshot → next step … until Claude says it's done
```

Claude's computer-use actions (`left_click`, `type`, `key`, `scroll`, `left_click_drag`, …) are never executed. Each one becomes an instruction on screen, and the step result reports what the user actually did.

| Step | What you see | When it counts as done |
|---|---|---|
| Click, double-click, right-click | cursor + pulsing ring + bubble (with modifier keys, if any) | that mouse button is released (twice or three times for double or triple) |
| Drag | start ring, end ring, animated path | press, move and release |
| Type | ring on the field + the text to type | Enter/Tab, or a 2-second pause after typing |
| Shortcut | key badges such as `Ctrl` `S` | a non-modifier key is pressed (repeat count respected) |
| Scroll | bouncing arrow | scrolling stops for 0.7 s |

**Not working?** tells Claude the step failed, so it looks again and tries another way. **Stop** ends the task. Stop is also in the tray menu, for keyboard users.

## Privacy

- **Password fields:** while one has focus, MouseGuide takes no screenshots and the guide pauses. On Windows this uses UI Automation (`IsPassword`). On macOS it uses Secure Event Input, which the system turns on for password fields.
- **Private apps and sites:** password managers, banking and payment apps or sites (matched by app name or window title) pause the guide. The list is in `src/core.ts` (`BLOCKED`).
- **Private zones:** tray → *Private zones…* → draw rectangles. They're painted solid gray in every screenshot, before anything leaves the computer.
- Keystrokes are never recorded. The app only notices *that* a key was pressed (and whether it was Enter/Tab or a modifier) so it can tell when a step is finished.
- The overlay hides itself for each screenshot, so Claude sees only your real screen.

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
supabase secrets set ANTHROPIC_API_KEY=your-claude-api-key
```

```bash
supabase functions deploy guide
```

The database adds `profiles` (plan: `free` or `pro`) and `tasks` (one row per guided task). Free users get 5 tasks a day, and each task is capped at 40 steps and one hour. To make someone pro until payments exist, insert a row in `profiles` with `plan = 'pro'`.

### 2. Desktop app

```bash
npm install
```

```bash
MOUSEGUIDE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co MOUSEGUIDE_SUPABASE_ANON_KEY=your-anon-or-publishable-key npm start
```

On Windows PowerShell, set the two variables with `$env:MOUSEGUIDE_SUPABASE_URL="..."` first, then run `npm start`.

Sign in or create an account in the box that appears when you press **Ctrl+Shift+Space** (Windows) or **Cmd+Shift+Space** (macOS).

**macOS permissions:** allow MouseGuide (or your terminal, while developing) under System Settings → Privacy & Security → **Screen Recording** and **Accessibility**, then restart it.

### Tests

```bash
npm test
```

These cover the step logic (coordinates, click/drag/typing detection, private-zone masking, the blocked-app list), the server's request validation, and the daily limit and step cap, run against the real SQL migration in an in-memory Postgres.

## Project layout

| Path | What it does |
|---|---|
| `src/main.ts` | tray, shortcut, windows, IPC |
| `src/guide.ts` | the step loop: Claude action → on-screen instruction → wait for the user → screenshot |
| `src/core.ts` | pure logic (tested): coordinates, step detection, masking, blocklist, key names |
| `src/capture.ts` | screenshots, private zones, zoom crops |
| `src/privacy.ts` | password-field and foreground-app checks per OS |
| `src/input.ts` | global mouse/keyboard hook (active only during a task) |
| `src/backend.ts` | Supabase sign-in and calls to the `guide` function |
| `src/i18n.ts` | English and French interface text |
| `renderer/` | overlay, ask box and private-zone editor pages |
| `supabase/functions/guide/` | server: auth, limits, Claude call, system prompt |
| `supabase/migrations/` | tables and limit functions |

## Not done yet

- Payments (Stripe) for the pro plan; the limit already reads `profiles.plan`.
- Installers and code signing for Windows and macOS. For now the Supabase URL and key come from environment variables.
- Multiple monitors: the guide uses the display your mouse is on when you ask.
- Voice input and spoken steps.
