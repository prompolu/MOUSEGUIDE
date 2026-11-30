# antislop audit 001: follow-up (30 November 2026)

The owner approved all 12 findings, then asked for the five approved design previews to be applied. Both were done
together: the new look is in `renderer/theme.css`, `renderer/main.html`, `renderer/icons.js` and
`web/dashboard/dashboard.css`, and its reasons are in `DESIGN.md`.

| # | Status | What changed | Evidence |
|---|--------|--------------|----------|
| 1 | Fixed | Every field has a visible label: sign-in, code, new password, delete-account password, Gemini key, skill name and instructions, profile fields, dashboard sign-in and PINs; the mini "ask" window's title is the question's label. | Website test 51/51, screenshot `web-signin.png` |
| 2 | Fixed | Under "reduce motion" the guide pointer jumps instead of gliding, the rings, arrow and drag line stand still, and the bubble spinner stops. | `renderer/overlay.html`, `renderer/theme.css` |
| 3 | Fixed | Every desktop window declares its language (`en` or `fr`, from the chosen language). | `S.lang` in each window script |
| 4 | Fixed | Sidebar conversations are buttons, with `aria-current` on the open one. | Desktop security test 49/49, smoke test OK |
| 5 | Fixed | Field and switch edges `#8c8c8c` (3.36:1) in light, `#7a7a7a` (3.84:1) in dark. | contrast-check.py |
| 6 | Fixed | Muted text is 6:1 or better on every surface, including the hovered and open conversation. | contrast-check.py |
| 7 | Fixed | Orange series darkened to `#d4621c` (3.77:1 on white); dashboard uses the same tokens. | contrast-check.py |
| 8 | Fixed | One hand-drawn icon set replaces every emoji icon (clip, monitor, link, plus, check, cross, warning, clock, pin, play, list). Emoji stay only where the person typed them (their avatar). | `renderer/icons.js` |
| 9 | Fixed | Settings → General → Appearance: Automatic, Light or Dark (desktop: all windows; website: remembered in the browser). | Website test "Appearance switches to dark and is remembered" |
| 10 | Fixed | `DESIGN.md`: design read, dials ENERGY 1 / RHYTHM 1 / MOTION 1, one reason per decision, identity motif. | `DESIGN.md` |
| 11 | Fixed | The dashboard shows "Never" for empty dates. | `web/dashboard/dashboard.js` |
| 12 | Fixed | Every control is at least 44 px on touch screens (New chat, composer buttons, chips, links, color dots, checkboxes, switches, "Show the numbers", the period switch). | Website test "every control is at least 44 px" on an iPhone 13 |

Found and fixed while verifying: the guide bubble's red caution text was 3.9:1; it now uses the theme red (5.7:1).

## Delivery gate

**Block 1, Hard Gate.** All answers "no".
- R-02: no em dashes in interface text (searched `src/i18n.ts`, `renderer/`, `web/`).
- R-03: no sideways scroll on a phone; every control 44 px or more (tested).
- R-17, R-18, R-36, R-38: no invented numbers, names or claims. The dashboard shows only real data, and the preview's example figures were not used.
- R-23: no new logo or people images. The logo is the existing one, and avatars are what each person chooses.
- R-24, R-26: every button does something. The click-through below lists each one.
- R-25: text 4.76:1 or better, graphics 3:1 or better, in both themes.
- R-27: empty states (history, skills), loading states ("Thinking…", "Uploading…") and error messages (chat, profile, photo, sign-in, usage) are all there.
- R-32: everything works from the keyboard, and the focus ring shows. The color and period pickers use arrow keys.
- R-34: light and dark were both checked with screenshots, on a computer and a phone.
- R-35: the click-through was run by the website test (51 checks), the dashboard test (29), the desktop security test (49) and the desktop smoke test. It covered:
  - sign-in blocked until the agreement is ticked, then signed in;
  - chat, attachments, screenshot sharing and the marker;
  - live guide (desktop) and written steps;
  - Google event add and cancel;
  - skills and plugins;
  - profile save, photo upload and removal, usage;
  - the theme switch;
  - deleting the account;
  - the dashboard: sign-in, PIN, period switch, refresh and lock.
  No console errors and no CSP violations.
- R-39: pointer cursor on every control. Disabled controls show a "not allowed" cursor. Hover and pressed states are distinct. Icon buttons have names, and fields have labels.
- R-40: the only images are the profile photo and the shared screenshot. Both have fixed sizes, and there are no third-party scripts.

**Block 2, Purpose-Gate.** No technique is used without a reason: one accent, no gradients or glow, icons that each name what they do, shadows only on cards that float (the sign-in card and the question box), no animation besides the guide pointer.

**Block 3, Liveliness.** The design read and dials are declared in DESIGN.md. Each screen has one focal point: the question box, the sign-in card, or the open card. There is one accent (blue), and the identity motif is the pointer.

**Block 4, Craftsmanship.** No template sections, buzzwords or generic CTAs. Radius follows the design system, the palette is one accent plus neutrals and a warning red, and every decision has a one-line reason in DESIGN.md.

Result: PASS.
