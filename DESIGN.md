# Lemai design

This is the direction for every Lemai screen:
- in the desktop app: the main window, the mini question box, the floating bubble, the on-screen guide and the private-zone editor;
- the website;
- the owner dashboard.

They are built with React and MUI in `ui/`. `ui/build.mjs` bundles them into `renderer/ui/` (`npm run build`).

On 23 December 2026 the owner replaced the mountain photograph, the glass and the blue with a plain look close to ChatGPT's. Their words, in order: more like ChatGPT; inspired by its components, not a copy; no blue and no navy at all; the same dark colours as ChatGPT; dark-mode writing that doesn't glare; "Create account" right under "Sign in"; the buttons animated as before. (The earlier looks are in this file's history.)

The rest followed on 24 December 2026: the website's home, download and text pages (`web/home/`), the picture shown when a link is shared (`web/home/social.jpg`), the two emails (`supabase/templates/`), and black and grey documents (`PDF_STYLE` in `src/core.ts`). The mountains stay in one place, in black and white: the wallpaper of the Mac on the home page.

**Design read:** a calm, plain assistant for people who aren't computer experts. Dials: **ENERGY 1 / RHYTHM 2 / MOTION 2**.
- Black, white and greys. Red only for errors and deleting; red and green only for changes in code.
- The computer's own font at modest sizes; thin line icons (Lucide, through `ui/icons.jsx`).
- Screens stay predictable. Every animation has a job (below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| Every colour is a name in `COLORS` (`ui/theme.jsx`), for light and for dark | One place to change, and both modes stay in step. |
| Light: a pale grey page, white sidebar, cards and message box. Dark: pure black page and sidebar, `#212121` boxes | The owner asked for ChatGPT's own dark colours. |
| Dark writing is `#cdcdcd`, never white; links and the active field's label are no brighter than the text | White on black glared (the owner, 23 December 2026). |
| One black button per screen (light grey in dark mode); the others are outlined or plain | The eye finds the main action first. |
| Buttons, fields to type a message and switches are pills; cards 12 px corners, dialogs 14 px, fields 8 px | Soft shapes; the sizes go down with the object. |
| Cards have a soft shadow in light mode and none in dark | A shadow doesn't show on black; the lighter box does the work. |
| Lines stay only between rows of a list or a table | Space and boxes tell sections apart. |
| The logo: a five-pointed star drawn as one line (story below) | A black star on a white rounded tile everywhere (the owner, 20 December 2026): the app icon, website icon, emails and every in-app logo. The star stands bare only where a tile would be in the way: the Mac menu bar (which recolors it), the rating question, and while it turns. While the AI thinks, the star turns. |
| The next-click ring and the guide's pointer are black with a white edge, the same in both modes | They sit on other apps, whatever colours those have; the white edge carries them on dark ones. A dangerous step has a red ring. |
| Windows that float over the desktop use solid surfaces | The desktop would show through. |
| Field edges at 3:1 or better | So people can find the controls. |
| Black and grey bars for chat and live guides | They differ in lightness, so they can be told apart without color vision. Every chart also has its numbers in a table. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers. Desktops keep denser sizes. |

## The logo: the star

The star of Morocco's flag, drawn as one unbroken line, black on white. One line from start to end, like a guide that takes you from the first click to the last. Drawn in `ui/theme.jsx` (`Logo`), `build/icon.svg` (app icon), `web/home/site.js` (website) and `src/core.ts` (`starMask`, the tray).

## The name

People see **Lemai**. These keep the old name, because installed copies look for them to update themselves: `productName`, the app id, the `mouseguide://` links, the release files, the data folder, the repository and the website's address.

## Layout

| Place | What it holds, and why there |
|---|---|
| Sidebar, left (276 px; folds to its icons) | The star, New chat, a Chat / Coding switch, search, then the conversations of that section, by day; at the bottom you: your avatar and plan (a menu: account, plans, usage, settings, sign out) and today's allowance ring. |
| Middle | Home: a centered greeting, the message box and four quick actions, then the privacy note. In a conversation: its title, the messages, and the message box at the bottom. |
| The answer | A how-to is one card in the conversation: the numbered steps (tick each one once done), your screenshot with the first click circled, "Live guide" and "Copy a link". Older ones keep their screenshot, steps and buttons. |
| Coding | The project folder, the permission mode and undo are in the message box. The agent's plan is in a card at the right, or in the conversation when there's no room. |
| Settings | A window over the app: categories at the left, one open at a time. On a phone it fills the screen, with the categories in a row at the top. |
| Phones and windows under 900 px | The sidebar becomes a menu that slides in; the message box is at the bottom. |

Settings open one category at a time. There are no breadcrumbs: nothing is more than two levels deep.

## Motion (MOTION 2), and what each animation is for

| Animation | Purpose |
|---|---|
| The greeting and message box rise in when home opens | Draws the eye to the one place to start. |
| A new answer is written out word by word (about 1 s for a short one; long ones at about 45 words a second), then its card appears | Reading pace: the answer arrives the way someone types it. Older answers open whole. |
| The star turns while the AI thinks; a part of the bubble's edge goes round during a guide | Says "working" without a number to watch. |
| Steps, conversations and settings categories enter one after another | Shows the order of the list. |
| The usage bar fills, the chart bars grow, the guide's progress bar slides | Makes the amount used or done feel like an amount. |
| Rows, icons, the message box and the round buttons respond to hover (150-200 ms) | Confirms what can be pressed. |
| A ripple starts where you press; switches stretch; the guide buttons lean toward the pointer, give, and wobble back | The button answers your hand. The owner asked to keep these on 23 December 2026. |
| The arrow flies off Send along a dotted trail | Says the message left. |
| The rating question's star leans toward the thumb you point at; small stars fly up after a like | Thanks, without a second message. |
| The guide pointer glides to each target and its ring pulses | This is the instruction itself: where to click. |

The only endless animations are the "working" indicators and the live guide's ring, which stop when the work or the step ends. With "reduce motion" on, nothing moves.

## Rules that always apply

Contrast: text needs 4.5:1, large text and graphics 3:1, in both themes.

Also:
- One palette: black, white and greys. No blue, no navy.
- Every field has a visible label. Placeholders only show examples.
- No em dashes in interface text, and no made-up numbers or names anywhere.
