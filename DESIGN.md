# MouseGuide design

The direction for every MouseGuide screen: the desktop app's main window, mini question box, floating bubble, on-screen
guide and private-zone editor, the website, and the owner dashboard. Since v0.5.0 they are built with React and
MUI (Material UI) in `ui/`, bundled by `ui/build.mjs` into `renderer/ui/` (`npm run build`). The owner chose the
look on 30 November 2026 from six color previews (slate + sky blue) and asked for lively motion.

**Design read:** a calm everyday assistant for people who aren't computer experts, in Material Design with a slate
and sky blue palette. Dials: **ENERGY 2 / RHYTHM 1 / MOTION 3**. Screens stay simple and predictable; motion is
where the liveliness lives, and every animation has a job (below).

## Choices, one reason each

| Decision | Reason |
|---|---|
| MUI (Material UI) components | The owner asked for it; Material is familiar to most people from Android and Google apps, and MUI handles keyboard, focus and screen readers. |
| Slate `#37474f` for structure, sky blue `#026fb0` for actions | Slate reads as calm and serious for the sidebar avatar, chips and chat bars; sky blue marks what to press next and the guide pointer. In dark mode: `#b0bec5` and `#4fc3f7`. |
| Roboto, bundled with the app | Material's own typeface; shipped as local files, so no font is fetched from the internet (the pages' security policy allows only local fonts). |
| White cards on a light gray page in Settings; a plain white chat | Settings are many separate things, so they sit on cards; the chat is one conversation, so nothing boxes it in. |
| 10 px corners, round send button and chips | Material shapes; the send button is the one round action in the question box. |
| Text-field edges `#8c8c8c` (3.36:1) | MUI's default edge is too faint to find; dividers stay faint because they only separate. |
| Material icons (outlined) | One consistent icon family that follows the theme; each names a real thing (the clip attaches, the monitor shares the screen, the gear opens Settings). Emoji only appear where people typed them (their avatar). |
| Slate and sky blue bars for chat and live guides | The two theme colors, different in both hue and lightness, so they can be told apart without color vision; every chart also has its numbers in a table. |
| Light, dark, or follow the computer (Settings, General, Appearance) | Some people work in a dark room; the computer's setting is the default. |
| Every control at least 44 px on touch screens | Fingers are bigger than mouse pointers; desktops keep MUI's denser sizes. |

## Motion (MOTION 3), and what each animation is for

| Animation | Purpose |
|---|---|
| Greeting words and the question box rise in, suggestions pop in one after another | Draws the eye to the one place to start. |
| New messages slide up; the answer card pops in | Shows what just arrived in the conversation. |
| Three bouncing dots while the AI thinks; a turning ring on the bubble during a guide | Says "working" without a number to watch. |
| Written steps appear one by one, numbered and joined by a line | Reads as a sequence, like the steps themselves. |
| Settings cards and conversations enter one after another | Shows the order of the page and where each part is. |
| The usage bar fills and the chart bars grow from zero | Makes the amount used today feel like an amount. |
| The send button shimmers twice when the page opens, and while hovered | Marks the main action; it does not loop on its own. |
| Cards, chips and color dots lift or grow slightly on hover | Confirms what can be pressed. |
| The guide pointer glides to each target and its ring pulses | This is the instruction itself: where to click. |

Entrances last 250 to 500 ms. The only endless animations are the "working" indicators and the guide's ring, which
stop when the work or the step ends. With "reduce motion" on, nothing moves: the pointer jumps, rings stand still,
and content appears at once.

## Identity motif

The pointer: the logo is a pointer in a blue circle, the same pointer moves on screen during a live guide, and the
sky blue always means "this is where to act".

## Rules that always apply

- Text 4.5:1 against its background, large text and graphics 3:1, in both themes (checked with
  `antislop-human/contrast-check.py`; sky blue was darkened to `#026fb0` so it also passes on the gray page).
- Every field has a visible label (MUI's floating labels); placeholders only show examples.
- No em dashes in interface text; no made-up numbers or names anywhere.
