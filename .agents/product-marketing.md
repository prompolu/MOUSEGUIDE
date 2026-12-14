# Lemai: product marketing context

*Read by the marketing skills (`skills/marketing/*`) before they ask questions. Updated 14 December 2026: the app was called MouseGuide until then. Competitors and keywords: `marketing/competitor-profiles/_summary.md`.*

## What it is
A Moroccan AI assistant for the web, Mac and Windows. **Positioning: the Moroccan AI assistant to study, work and create** ("L'assistant IA marocain pour étudier, travailler et créer").
Say these in this order; the live guide comes last and is never the headline (the owner's choice, 14 December 2026):
- **Chat:** asks in Darija, French, Arabic or English are answered in the same language, with web search, photos, PDFs, text files, Google Calendar and Drive.
- **Documents:** CVs, letters, quotes, invoices in dirhams and revision sheets, as designed PDFs.
- **Coding agent** (Pro and Max): builds websites and apps in a project folder, asks before changes, every turn can be undone.
- **Live guide** (desktop app): a glowing cursor points to each click. It never clicks or types for you.
Menus are in English and French only: never say the interface is in Arabic or Darija.

## Who it's for: Morocco first
1. Students, from secondary school to university.
2. Job seekers (CV, cover letter) and employees (Excel, Word, letters).
3. Shops, freelancers and small businesses (TPE, auto-entrepreneurs): quotes, invoices, posts, a website.
4. Developers who want a coding agent (Pro and Max).

## Search and AI answers (SEO and GEO)
French is the main language of the site, at the root; Arabic in `/ar/`, English in `/en/`. Texts: `web/home/index.html` (English source), `fr.json`, `ar.json`; written pages: `web/home/pages/`.
Each page answers one thing Moroccans look for: IA en darija, IA étudiants Maroc, CV avec IA, devis et factures, créer un site web, Excel, payer un abonnement IA au Maroc, Lemai ou ChatGPT, données personnelles (loi 09-08). It starts with a direct answer, gives prices in dirhams with a date, cites its sources, and ends with questions. Add a page only when it says something useful of its own; no pages that only swap a city name.
Amounts in dirhams (14 December 2026, about 10.2 DH for $1) appear in `index.html`, the two dictionaries, `pages/`, `pricing.md` and `llms.txt`: update them together.

## Plans (source of truth: `web/home/index.html`, `web/home/pricing.md`)
- Free: $0, 20 questions a day, chat and live guides. No credit card. Plus and Pro are the way past the daily limit: the own-Gemini-key setting still exists in the app but is not marketed.
- Plus: $6.90 a month (about 70 DH). 75 questions a day, no coding agent.
- Pro: $18 a month. No question count, the coding agent.
- Max: $70 a month. 4 times Pro's usage.
Upgrade, switch or cancel any time in Settings, Account.

## Proof we can honestly use
Free plan; Mac + Windows + web; you make every click; screenshots aren't kept; password fields, password managers, banking apps and private zones are never sent; works in any app. **No customer numbers, testimonials or ratings exist yet: don't invent any.**

## Voice
Plain, calm, short sentences, everyday words. In the app: professional and to the point ("Describe your task or ask a question"). No "ask me anything", no "in your own language", and the app never says "I" or "me" (the owner's choice, 14 December 2026). Say what it does, not how clever it is. No hype, no fake urgency.

## Channels
Website https://prompolu.github.io/MOUSEGUIDE/ (no own domain yet), web app `/app/`, downloads on `/download/`. No analytics on the site (privacy), no ad budget.
