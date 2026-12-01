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
5. Earlier rules that still hold: no suggestions under the question box, the question box at the bottom of the screen, and no blue anywhere.

**Design read:** a calm, premium assistant for people who aren't computer experts. Dials: **ENERGY 2 / RHYTHM 2 / MOTION 2**.
- Dark charcoal, one soft light, and sage for what to press.
- A tall condensed face is used for a few titles only.
- Screens stay predictable. Every animation has a job (below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| Dark by default (Settings, General, Appearance still offers Light and Automatic) | The owner's choice. A dark charcoal room makes the one light and the sage actions stand out. Light mode keeps the same layout and colors, over the pale mint sky. |
| Charcoal `#111312` page, `#151817` list and guide panel, `#0a0b0b` rail | Three steps of dark show depth by lightness instead of glow (ui-ux-pro-max: elevation by surface). |
| Soft sage `#a3c9a8` for actions on dark; deep sage `#3f6b4a` on light | Sage marks what to press: buttons, the send button, the current step, the current place in the rail. It is calm, natural and easy on tired eyes. Statuses ("Done", "Stopped") are grey, so sage always means "press this". There is no blue anywhere. |
| A calm green space sky behind the whole window (`ui/space.jsx`), in both themes | The owner's choice. The sky is near-black with a hint of green, with nebula clouds in emerald, sage and mint, about 260 green stars and ten four-point sparkles. The rail, the list, the guide panel and the question box are frosted over it. A soft dark veil sits behind the greeting, the privacy note and the messages, so no bright star is ever under words (muted text measured at 9.9:1 over the sky). On light the sky is pale mint with misty green clouds, deeper green stars and sparkles, the list and question box frosted white, and the veil in the sky's own pale color (grey text measured at 6.1:1 on the question box and 5.5:1 on the privacy note). On phones the menu is nearly opaque, because it slides over the chat. |
| A green foil sheen on the question box that follows the pointer | The owner's IridescentFoil component, adapted. It uses greens only, lighting the box on dark and tinting it pale green on light. Its shine sits under the text, and the placeholder keeps 5.7:1 even with the pointer right on it. It only reacts while the pointer is within about 160 px and the window is visible, so an idle app does no work. |
| Anton for a few titles ("CHATS", "SETTINGS", the greeting); DM Sans for everything else | A condensed title face gives identity in a few places. Buttons and reading text stay in DM Sans at 14-16 px, because the owner found big capitals too loud. Both fonts ship with the app. |
| The logo: a white pointer in a sage circle lit from the top left | The same pointer moves on screen during a live guide. The app icon, tray icon, bubble and website icon use the same sage. |
| The next-click ring is always `#4c7a56` with a white edge | It sits on the user's own screenshot, whatever colors that has. It is 4.2:1 on light screens, and the white edge carries it on dark ones. |
| Control edges at 3:1 or better (fields, outlined buttons, question box, step circles) | So people can find the controls on dark. Dividers stay faint because they only separate. |
| One big rounded corner on dark sections (guide panel 32 px, sign-in side 64 px) | The shape carried over from the PROMPOLU look. Cards use 16 px corners, fields 10 px, and buttons are pills. |
| Mid-grey and sage bars for chat and live guides | They differ in lightness, so they can be told apart without color vision. Every chart also has its numbers in a table. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers. Desktops keep denser sizes. |

## Layout (since v0.6.0, calmed in v0.8.0)

| Place | What it holds, and why there |
|---|---|
| Charcoal rail, far left (76 px) | Chat, Skills, Settings, today's allowance ring and your avatar: the few places you go, always one click away. The current one is a sage tile. |
| Second column (272-288 px) | In Chat: your conversations, with search, groups by day, and how each guide went. In Settings: the categories. The title, search box, group names and rows all start on the same 16 px edge. |
| Middle | Home: the logo, a centered greeting, and the question box at the bottom of the screen, where it also sits in a conversation. In a conversation: its title, the messages, then the question box. In Settings: the chosen category only. |
| Right panel (340 px, wide windows only) | A dark section. In a how-to conversation it holds the task, your screenshot with the first click circled, the numbered steps (tick each one once done), and the one "Live guide" button. The answer in the chat points to it instead of repeating its buttons. |
| Narrow windows and phones | Under 1200 px the guide folds into the chat (screenshot, steps and buttons inline). Under 900 px the rail and the list become a menu that slides in. |

The rail logo, the column title, the conversation title and the guide panel's first row share one top line. Settings open one category at a time. There are no breadcrumbs: nothing is more than two levels deep.

## Motion (MOTION 2), and what each animation is for

| Animation | Purpose |
|---|---|
| The logo floats once when home opens, then rests; the greeting and question box rise in | Draws the eye to the one place to start. |
| The sky: each sparkle twinkles four times when the window opens, and the clouds drift once over a minute; then nothing moves | Gives the sky life on arrival without moving forever behind your work (antislop R-39). |
| The question box's foil follows the pointer | Shows the one place to start is alive when you reach for it. It stays still under "reduce motion". |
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
- grey text on the light page: 6.1:1;
- field edges: 3.2:1 or more in both themes.

Also:
- One tan-free, blue-free palette: charcoal, sage, and greys.
- Every field has a visible label. Placeholders only show examples.
- No em dashes in interface text, and no made-up numbers or names anywhere.
