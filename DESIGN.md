# MouseGuide design

This is the direction for every MouseGuide screen:
- in the desktop app: the main window, the mini question box, the floating bubble, the on-screen guide and the private-zone editor;
- the website;
- the owner dashboard.

They are built with React and MUI in `ui/`. `ui/build.mjs` bundles them into `renderer/ui/` (`npm run build`).

On 30 November 2026 the owner chose the **PROMPOLU look** (prompolu.com), full version (preview "B"), with three changes:
- no suggestions under the question box;
- the question box stays at the bottom of the screen;
- no blue anywhere, only bronze or black.

**Design read:** a calm everyday assistant for people who aren't computer experts, dressed like the PROMPOLU website. Dials: **ENERGY 2 / RHYTHM 2 / MOTION 3**.
- The look is warm paper, near-black sections and bronze.
- Titles and big figures are set in a tall condensed face.
- Small labels are set in spaced capitals or mono.
- Screens stay predictable. Every animation has a job (listed below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| Warm off-white page `#f1f0ec` and near-black `#15171a` | The website's two grounds. Near-black marks the navigation rail, the guide panel and the sign-in side. |
| Bronze `#765333` for actions; tan `#c7b396` on dark | Bronze marks what to press: buttons, links, the send button, the current step, the guide pointer. On near-black, bronze is too dim to read (2.6:1), so tan takes its place (8.8:1). There is no blue anywhere, including the logo, the app icon, the tray icon, the bubble and the on-screen pointer. |
| Anton for titles, buttons and big figures | The website's title face. Uppercase and condensed, it reads as one short instruction ("SIGN IN", "LIVE GUIDE ON MY SCREEN"). Text buttons (links) stay in DM Sans. |
| DM Sans for reading, IBM Plex Mono for details | DM Sans for messages and help text. Plex Mono for small facts: conversation kind and status, reset time, the privacy note. All three fonts ship with the app, so no font is fetched from the internet. |
| Spaced bronze capitals above titles ("eyebrows") | The website's labels. They say what a block is before its title (TODAY, GUIDE · 1 OF 3 DONE, SETTINGS · 03). |
| Numbers instead of bullets: 01, 02, 03 | Steps, settings categories and the sign-in side are numbered in the title face, like the website's "how an order works". |
| Hairline lists instead of filled rows | Conversations and settings categories are separated by thin lines. The current one gets a bronze edge or bronze text. |
| One big rounded corner on dark sections | The website's signature shape: the guide panel (44 px), the sign-in side (64 px). Cards use 16 px corners and buttons are pills. |
| Your messages in near-black bubbles | Tells your words from the answer at a glance, using the site's dark section color. |
| Text-field edges `#958d81` (3.1:1) | So people can find the fields. Dividers stay faint because they only separate. |
| Ink and bronze bars for chat and live guides | Different in lightness, so they can be told apart without color vision. Every chart also has its numbers in a table. |
| Light, dark, or follow the computer | Dark mode uses near-black ground with tan for actions. The guide panel is a dark section in both modes. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers. Desktops keep denser sizes. |

## Layout (since v0.6.0)

The owner chose the layout on 30 November 2026 from three previews: **Workspace** (B).

| Place | What it holds, and why there |
|---|---|
| Near-black rail, far left (76 px) | Chat, Skills, Settings, today's allowance ring and your avatar. These are the few places you go, always one click away. The current one is a bronze tile. |
| Second column (280-300 px) | In Chat: your conversations, with search, an All / Guides / Chats filter, groups by day, and how each guide went (done, stopped, written steps). In Settings: the categories, numbered. The list stays put while the middle changes. |
| Middle | Home: a big greeting, with the question box at the bottom of the screen, where it also sits in a conversation. In a conversation: its title, the messages, then the question box. In Settings: the chosen category only. |
| Right panel (360 px, wide windows only) | A dark section. In a how-to conversation it holds the task, your screenshot with the first click circled, the numbered steps (tick each one once done), and the live-guide button. It stays in view while you scroll the chat. On the home screen it shows today's allowance, the Google connection and your skills as big figures; each opens its setting. |
| Narrow windows and phones | Under 1200 px the right panel folds into the chat (screenshot and steps inline). Under 900 px the rail and the list become a menu that slides in. |

Settings open one category at a time (progressive disclosure) instead of one long page. There are no breadcrumbs: nothing is more than two levels deep.

## Motion (MOTION 3), and what each animation is for

| Animation | Purpose |
|---|---|
| Greeting words and the question box rise in | Draws the eye to the one place to start. |
| New messages slide up; a new answer is written out word by word (about 1 s for a short one, 7 s at most), then its card pops in | Reading pace: the answer arrives the way someone types it, instead of appearing all at once. Older answers open whole. |
| Three bouncing dots while the AI thinks; a turning ring on the bubble during a guide | Says "working" without a number to watch. |
| Steps, conversations and settings categories enter one after another | Shows the order of the list and where each part is. |
| The usage bar fills, the chart bars grow from zero, the guide's progress bar slides | Makes the amount used or done feel like an amount. |
| The send button grows slightly on hover | Confirms what can be pressed. |
| The guide pointer glides to each target and its ring pulses | This is the instruction itself: where to click. |

Entrances last 250 to 500 ms. The only endless animations are the "working" indicators and the guide's ring, which stop when the work or the step ends. With "reduce motion" on, nothing moves: the pointer jumps, rings stand still, and content appears at once.

## Identity motif

The pointer: the logo is a white pointer in a bronze circle. The same pointer moves on screen during a live guide, and bronze always means "this is where to act".

## Rules that always apply

- Text has 4.5:1 contrast against its background; large text and graphics have 3:1. This holds in both themes:
  - bronze on the page: 6.0:1;
  - white on bronze: 6.9:1;
  - tan on near-black: 8.8:1.
- Every field has a visible label. Placeholders only show examples.
- No em dashes in interface text, and no made-up numbers or names anywhere.
