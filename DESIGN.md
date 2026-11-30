# MouseGuide design

The direction for every MouseGuide screen: the desktop app, the website, the owner dashboard and the guide overlay.
It follows the five design previews the owner approved on 30 November 2026 (an Ant Design-style layout), built in
plain HTML and CSS in `renderer/theme.css` so the app ships no UI framework.

**Design read:** a calm everyday assistant for people who aren't computer experts, in a clean light-gray-and-white
workspace style with one blue accent. Dials: **ENERGY 1 / RHYTHM 1 / MOTION 1**. The only thing that moves on its
own is the guide pointer, because its movement *is* the instruction.

## Choices, one reason each

| Decision | Reason |
|---|---|
| One blue accent, `#2f5da8` (dark mode `#7ea3e6`) | It is the logo's color and marks the one thing to do next: the send button, the primary button, the guide pointer. |
| White surfaces on a light gray page (`#f5f6fa`) | Cards stand out from the page without shadows, so settings and the sign-in card read as separate pieces. |
| System font (San Francisco, Segoe UI, Roboto) | It is what people already read all day on their own computer, it needs no download, and it covers every language. |
| Bold headings, regular body | Hierarchy comes from weight and size, not from color or decoration. |
| 8 px corners on controls, 12 px on cards, round send button and chips | Controls and containers are told apart at a glance; the send button is the single round action. |
| Text fields and switches with a `#8c8c8c` edge (3:1) | People must be able to find where to type; dividers stay faint (`#ececec`) because they only separate. |
| Hand-drawn icon set (`renderer/icons.js`, 24-unit grid, 1.8 stroke) | One consistent style that follows the theme; emoji look different on every system. Each icon names a real thing: the clip attaches, the monitor shares the screen, the gear opens settings. |
| Numbered steps with a line between them | Written guides are sequences; the numbers match how people say "step 2". |
| Blue and orange for chat and live guides in charts | A validated pair that people with common color blindness can tell apart; each is 3:1 or better on the cards, and every chart has its numbers in a table. |
| Light, dark, or follow the computer (Settings → Appearance) | Some people work in a dark room, others print-like light; the computer's setting is the default. |
| Every control at least 44 px tall on touch screens | Fingers are bigger than mouse pointers; the desktop keeps a denser layout. |

## Identity motif

The pointer: the logo is a pointer in a blue circle, and the same pointer moves on screen during a live guide.
The blue accent always means "this is where to act".

## Rules that always apply

- Text 4.5:1 against its background, large text and graphics 3:1, in both themes (checked with
  `antislop-human/contrast-check.py`).
- Every field has a visible label; placeholders only show examples.
- Motion respects "reduce motion": the pointer jumps instead of gliding, rings stand still.
- No em dashes in interface text; no made-up numbers or names anywhere.
