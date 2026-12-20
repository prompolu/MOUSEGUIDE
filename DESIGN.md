# Lemai design

This is the direction for every Lemai screen:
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

7. On 14 December 2026 the owner replaced the colours, the type, the logo and the name: their **photograph of snowy mountains** behind everything, a look close to foundable.com, a star taken from **Morocco's flag**, and the name **Lemai** (it was MouseGuide). The same day they removed the first red and green version, then the white star: the logo used only the app's own near-black and sky blue, until 20 December 2026, when they chose a black star on white.

**Design read:** a calm, premium assistant for people who aren't computer experts. Dials: **ENERGY 2 / RHYTHM 2 / MOTION 2**.
- The mountains, light frosted surfaces, near-black text and buttons, and one blue.
- The computer's own font at modest sizes; thin 1.5 px line icons (Lucide, through `ui/icons.jsx`).
- Screens stay predictable. Every animation has a job (below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| Light by default (Settings, General, Appearance still offers Dark and Automatic) | The picture is a daylight one. Dark keeps the same layout over the darkened picture. |
| The photograph (`ui/atlas.webp`, `ui/photo.css`) behind every window and the website's first screen | The owner's choice. It is fixed, so it never moves under your work. A light haze, or a dark one, keeps text on it readable. |
| Conversations and settings sit on a veil (`COLORS.veil`) | Long text over a photograph is tiring. |
| Frosted glass for the cards, menus and dialogs (`glass()` in `ui/theme.jsx`) | It separates things without lines. Menus and dialogs, which sit over text, are nearly opaque. Windows that float over the desktop use solid surfaces, because the desktop would show through. On phones the menu is opaque, because it slides over the chat. |
| Near-black `#0b1220` pill buttons; blue `#1d5c86` (light) or `#9ccbea` (dark) for links, steps and the current place | Black reads on any part of the picture. The blue comes from its sky. |
| The computer's own font, sentence-case headings, tight letter-spacing, greeting 44 px | The look the owner asked for, and nothing to download. |
| Few lines | Sections are told apart by space and glass. Lines stay only between rows of a list or table. |
| The logo: a five-pointed star drawn as one line (story below) | A black star on a white rounded tile everywhere (the owner, 20 December 2026): the app icon, website icon, email banner and every in-app logo. The star stands bare only where a tile would be in the way: the Mac menu bar (which recolors it), and while it turns. While the AI thinks, the star turns. |
| The next-click ring is always `#1d6fa5` with a white edge | It sits on the user's own screenshot, whatever colors that has; the white edge carries it on dark ones. |
| Field edges at 3:1 or better (text fields, outlined buttons, step circles) | So people can find the controls. |
| Panels with 20 px corners, cards 18 px, question box 26 px, buttons and quick actions as pills | Soft, even shapes over the picture. |
| Near-black and blue bars for chat and live guides | They differ in lightness, so they can be told apart without color vision. Every chart also has its numbers in a table. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers. Desktops keep denser sizes. |

## The logo: the star

The star of Morocco's flag, drawn as one unbroken line, black on white. One line from start to end, like a guide that takes you from the first click to the last. Drawn in `ui/theme.jsx` (`Logo`), `build/icon.svg` (app icon), `web/home/site.js` (website) and `src/core.ts` (`starMask`, the tray).

## The name

People see **Lemai**. These keep the old name, because installed copies look for them to update themselves: `productName`, the app id, the `mouseguide://` links, the release files, the data folder, the repository and the website's address.

## Layout (blueprint, since 6 December 2026)

| Place | What it holds, and why there |
|---|---|
| Night-blue sidebar, left (264 px, dark in both themes like the guide panel; the owner disliked the pale one, 14 December 2026) | The star, New chat as the one button, a Chat / Coding switch, then the conversations of that section (search once there are some, groups by day) or the settings categories; at the bottom Skills, then you: your avatar, today's allowance ring and Settings. |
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

Contrast: text needs 4.5:1, large text and graphics 3:1, in both themes. Text on the picture itself (greeting, headline) is near-black on the hazy sky; smaller text sits on a light chip.

Also:
- One palette: near-black, greys and one blue.
- Every field has a visible label. Placeholders only show examples.
- No em dashes in interface text, and no made-up numbers or names anywhere.
