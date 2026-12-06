# MouseGuide design

This is the direction for every MouseGuide screen:
- in the desktop app: the main window, the mini question box, the floating bubble, the on-screen guide and the private-zone editor;
- the website;
- the owner dashboard.

They are built with React and MUI in `ui/`. `ui/build.mjs` bundles them into `renderer/ui/` (`npm run build`).

On 30 November 2026 the owner chose the look in four steps:
1. The **workspace layout**, from three layout previews.
2. **Option A, "Cinematic dark"**, from three bold directions. It was then reviewed with antislop (audit 002) and ui-ux-pro-max.
3. **Sage & Charcoal**, from ten color combinations.
4. On 1 December 2026, a **calm green space sky** behind the dark theme (picked over a brighter "vivid" one because it is darker), and the owner's own iridescent foil effect, adapted, on the question box. The same day the owner approved the **light version** of the sky ("claire").
5. On 6 December 2026 the owner replaced the sky with a **blueprint** layout (one sidebar, a centered home with quick actions, thin line icons, smaller type), then asked for it **more minimal, with glassmorphism**: frosted surfaces over a soft green wash, and fewer lines.
6. The wash behind the glass has a faint blue and sand glow; the owner saw it in the preview and kept it. Everywhere else, no blue.

**Design read:** a calm, premium assistant for people who aren't computer experts. Dials: **ENERGY 2 / RHYTHM 2 / MOTION 2**.
- Charcoal or pale grey-green, frosted glass, and sage for what to press.
- One face (DM Sans) at modest sizes; thin 1.5 px line icons (Lucide, through `ui/icons.jsx`).
- Screens stay predictable. Every animation has a job (below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| Dark by default (Settings, General, Appearance still offers Light and Automatic) | The owner's choice. A dark charcoal room makes the sage actions stand out. Light mode keeps the same layout over a pale grey-green page. |
| A soft wash behind every window (`WASH` in `ui/theme.jsx`): charcoal `#111312` or `#f3f5f2`, lit by three faint glows (sage top left, blue top right, sand at the bottom) | Glass needs something behind it to frost. The owner approved these glows in the preview (6 December 2026). It is fixed, so it never moves under your work. |
| Frosted glass for the sidebar, question bar, quick actions, your messages, cards, menus and dialogs (`glass()` in `ui/theme.jsx`) | The owner's choice. A see-through surface, 24 px blur and a thin light edge separate things without lines. Menus and dialogs, which sit over text, are nearly opaque. Windows that float over the desktop (mini question box, bubble, guide, zone editor) use solid surfaces, because there is nothing of ours to frost and the desktop would show through. On phones the menu is opaque, because it slides over the chat. |
| Soft sage `#a3c9a8` for actions on dark; deep sage `#3f6b4a` on light | Sage marks what to press: buttons, the send button, the current step, the current place in the rail. It is calm, natural and easy on tired eyes. Statuses ("Done", "Stopped") are grey, so sage always means "press this". There is no blue anywhere. |
| DM Sans everywhere, sentence-case headings, 13-14 px text, greeting 26 px | The owner found the earlier big capitals and thick icons too loud. The font ships with the app. |
| Few lines | Sections are told apart by space and glass, not dividers. Lines stay only between rows of a list or table. |
| The logo: the Guide Star, four mouse pointers turning around one point (story below) | Chosen by the owner on 6 December 2026 from three concepts. Sage on light, soft sage on dark, white on the sage app icon. The app icon, tray icon (drawn in code), website icon and every in-app logo use it. While the AI thinks, the star turns. |
| The next-click ring is always `#4c7a56` with a white edge | It sits on the user's own screenshot, whatever colors that has. It is 4.2:1 on light screens, and the white edge carries it on dark ones. |
| Field edges at 3:1 or better (text fields, outlined buttons, step circles) | So people can find the controls. The question bar and search box are found by their glass, icon and placeholder instead; the question bar gets a sage ring while you type. |
| Floating panels with 20 px corners (sidebar, guide panel, sign-in side), cards 18 px, question bar 24 px, fields 10 px, quick actions as pills | Soft, even shapes that read as glass laid over the wash. |
| Mid-grey and sage bars for chat and live guides | They differ in lightness, so they can be told apart without color vision. Every chart also has its numbers in a table. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers. Desktops keep denser sizes. |

## The logo: the Guide Star

Four mouse pointers turn around one still point, like a compass rose.

**The story.** Sailors crossed the sea by one star. MouseGuide is that star for your screen: wherever you are, its four pointers turn you toward the one place to click, and the still point in the middle is the click itself, the one you make yourself.

**Why this shape.** The owner asked for a mark inspired by Claude and ChatGPT. Both are one bold glyph with radial or turning symmetry, simple enough to work at 16 px. The Guide Star keeps those qualities, but every petal is a mouse pointer, MouseGuide's own, and it copies neither mark. Drawn in `ui/theme.jsx` (`Logo`), `build/icon.svg` (app icon) and `src/core.ts` (`guideStarMask`, the tray).

## Layout (blueprint, since 6 December 2026)

| Place | What it holds, and why there |
|---|---|
| Glass sidebar, left (264 px) | The logo, New chat, Chat, Coding and Skills, then the conversations of the current section (search, groups by day) or the settings categories, then you at the bottom: your avatar, today's allowance ring and Settings. |
| Middle | Home: a centered greeting, the question bar and four quick actions (Show me how, Share my screen, Write code, Plan my day), then the privacy note. In a conversation: its title, the messages, and the question bar at the bottom. In Settings: the chosen category only. |
| Right panel (340 px, wide windows only) | A dark glass panel. In a how-to conversation it holds the task, your screenshot with the first click circled, the numbered steps (tick each one once done), and the one "Live guide" button. The answer in the chat points to it instead of repeating its buttons. |
| Narrow windows and phones | Under 1200 px the guide folds into the chat (screenshot, steps and buttons inline). Under 900 px the sidebar becomes a menu that slides in. |

Settings open one category at a time. There are no breadcrumbs: nothing is more than two levels deep.

## Motion (MOTION 2), and what each animation is for

| Animation | Purpose |
|---|---|
| The greeting and question bar rise in when home opens | Draws the eye to the one place to start. |
| A new answer is written out word by word (about 1 s for a short one; long ones at about 45 words a second), then its card appears | Reading pace: the answer arrives the way someone types it. Older answers open whole. |
| Three bouncing dots while the AI thinks; a turning ring on the bubble during a guide | Says "working" without a number to watch. |
| Steps, conversations and settings categories enter one after another | Shows the order of the list. |
| The usage bar fills, the chart bars grow, the guide's progress bar slides | Makes the amount used or done feel like an amount. |
| Rows, rail items, the question box and the send button respond to hover (150-200 ms) | Confirms what can be pressed (ui-ux-pro-max: state parity in both themes). |
| The guide pointer glides to each target and its ring pulses | This is the instruction itself: where to click. |

The only endless animations are the "working" indicators and the live guide's ring, which stop when the work or the step ends. With "reduce motion" on, nothing moves.

## Rules that always apply

Contrast: text needs 4.5:1, large text and graphics 3:1, in both themes. Measured values:
- soft sage on charcoal: 10.2:1;
- dark text on soft sage buttons: 9.3:1;
- grey text on charcoal: 8.2:1;
- deep sage on the light page: 5.6:1;
- white on deep sage: 6.2:1;
- grey text on the light page and on light glass: 6.5:1 or more;
- field edges: 3.2:1 or more in both themes.

Also:
- One palette: charcoal, sage and greys. Blue and sand appear only as the wash's faint glows, never on controls or text.
- Every field has a visible label. Placeholders only show examples.
- No em dashes in interface text, and no made-up numbers or names anywhere.
