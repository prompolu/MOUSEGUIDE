# Competitors: SEO and GEO, with the keywords they target

*Snapshot: 8 December 2026. Sources: each site's homepage, `sitemap.xml`, `robots.txt` and `llms.txt` (fetched that day; extracted fields in `raw/2026-12-08/signals.json`, made by `raw/extract.cjs`), plus web searches for the queries below.*

**No search-volume or backlink data:** no SEO data tool was connected (the Ahrefs and Similarweb connectors need signing in). Traffic, volumes and difficulty are **unavailable, not estimated**. What follows is what the sites publish and which pages search results show.

Layers are kept apart: **Observed** (what a source shows), **Inferred** (my reading), **Implication** (an option for MouseGuide). "Not observed" means not seen on the pages checked, not "doesn't exist".

## 1. Who we compete with

Direct competitors are apps that point at the next click on your own screen.

| Competitor | Platforms (their site) | Price (their site) | Pages in sitemap | `llms.txt` | AI bots named in `robots.txt` |
|---|---|---|---|---|---|
| **Guidy** · guidy.ai | Windows, Mac | One-time $69 ("Standard"; $49 early bird ended 15 Jun 2026) | 161: 124 blog, 18 use cases | No (URL returns the homepage) | No |
| **HeyClicky** · heyclicky.com | Mac, Windows | Free to try; $20/month, Max $100/month | 10 | No | No |
| **Peek** · usepeek.app | Mac, Windows | First month free | 30: 22 docs, 1 compare | Yes | No |
| **Navisual** · navisualguide.com | Windows 10/11 only | 30 free requests, then prepaid coins from $5 | 14 | Yes | No |
| **Pointy** · pointy.help | Mac (macOS 13+) | Not observed | 0 (sitemap, robots and llms all return the homepage) | No | No |
| **Ony** · onyapp.com | Mac, early access list | Not observed | 0 | No | No |
| **Ask Alway** · alway.app | Mac (Apple silicon, macOS 26) | Free preview; $20/month or $192/year | 90: 20 blog, 4 compare, 5 features, 5 use cases, 37 Norwegian | Yes (24 KB) | Yes: search and user bots |
| **Jarvis** · getjarvis.eu | Mac, Windows, Linux | Trial; $20 to $200/month | 13 sub-sitemaps: 39 compare, 88 alternatives, 36 "AI assistant for <app>", 476 questions, 33 use cases, 81 blog, glossary | Yes (48 KB) | Yes: all of them, by purpose |
| **Harness** · tryharness.ai | Browser, desktop | Free tier; $7.99/month | 13: 5 compare | Yes | No |
| **Microsoft Copilot Vision** ("Highlights") | Windows (also Mac app) | Free in the US at launch (2025 press); Microsoft support says Vision needs Microsoft 365 Personal/Family/Premium | n/a | n/a | n/a |

Nearby but different: **Incredible** (agents that do tasks; 2,519 pages in 23 languages), **Guidde, Scribe** (make written guides from recordings), **WalkMe, Whatfix** (guidance inside one company's software). **Google DeepMind** published an "AI pointer" research project in 2026, which is now what search shows for "AI pointer / AI cursor".

## 2. Their keywords, grouped

From their titles, H1s, meta descriptions and page names (`/blog/<slug>`, `/compare/<slug>`).

| Cluster | Phrases they use | Who targets it |
|---|---|---|
| **Category name** | "AI that can see your screen", "screen-aware AI assistant", "AI screen assistant", "desktop AI assistant" | Guidy, Alway, Incredible, Hinty (blog posts with that exact title); Peek (title); Jarvis (glossary); Harness (title) |
| **Our promise** | "shows you (exactly) where to click", "points at the exact button", "step by step in any app" | Pointy (title and H1), Ony, Navisual (title), Guidy |
| **Platform** | "AI assistant for Mac", "best AI assistant for PC", "AI assistant for Windows", "best AI app for Mac" | Guidy, Jarvis, Alway, HeyClicky (`/for-mac`, `/for-windows`) |
| **Alternatives and "vs"** | "HeyClicky alternative(s)", "Copilot Vision alternative", "Microsoft Copilot alternatives", "ChatGPT alternative for Mac", "WalkMe alternative", "Siri / Apple Intelligence alternative", "<us> vs Copilot" | Peek, Alway, Guidy, Harness, Jarvis (127 pages) |
| **Audience** | "AI for seniors", "AI for non-tech-savvy people", "AI for ADHD", "AI for software onboarding", "AI for starting a new job", "best AI for <job> 2026" | Guidy (18 use cases), Jarvis (blog) |
| **Per app** | "AI for Excel", "AI assistant for Google Sheets / Word / PowerPoint / Canva / Figma" | Guidy, Jarvis (36 pages) |
| **How-to and fixes** (most pages) | "how to add developer tab in Excel", "Excel showing formula instead of result", "Teams microphone not working", "where is Control Panel in Windows 11", "printer offline", "how to do a mail merge in Word" | Guidy (most of its 124 posts), Navisual |
| **Trust** | "Is it safe to let AI see your screen", "Can Claude see my screen", "Is Jarvis AI legit" | Guidy, Alway, Jarvis |

## 3. How they play SEO and GEO

**Observed**
- **Volume:** Guidy publishes how-to articles for everyday Office and Windows problems; each answers the question and then offers the app. Jarvis generates pages from templates (questions like "can AI extract data from screenshots", one page per app, per competitor, per job).
- **Self-ranked lists:** Jarvis, Guidy, Alway, Incredible, Hinty and Harness each publish "best AI that can see your screen / best screen-aware AI (2026)" lists, and each puts itself first.
- **Comparison pages that name rivals:** Peek and Alway have HeyClicky-alternative pages; Harness compares itself with Copilot Vision, Cluely, Highlight, Screenpipe and ChatGPT desktop; Guidy has "Guidy vs Copilot", "Guidy vs HeyClicky" and "WalkMe alternative".
- **Files for AI engines:** six of ten have `llms.txt` with pricing and platforms in plain text. Alway, Jarvis and Incredible name AI search crawlers in `robots.txt` and allow them.
- **Structured data:** most have `SoftwareApplication` with `Offer` and `FAQPage`; Guidy and Jarvis add `Speakable` and `HowTo`; Jarvis adds a glossary (`DefinedTermSet`) and a "legit" trust page.
- **Who search shows for our main queries:**
  - "AI that shows you where to click": Product Hunt, Devpost, Hacker News (Ourguide), dev.to and GitHub. **No competitor owns it.**
  - "free AI assistant for Windows that can see my screen": Microsoft Copilot Vision press coverage, then Guidy's AlternativeTo listing.
  - "Copilot Vision alternative for Mac": AlternativeTo, SourceForge and G2 listings (MacCopilot).
  - "heyclicky alternatives": mostly the unrelated Clicky web analytics tool; CB Insights; aichief.
  - "MouseGuide": nothing yet.
- **Gaps on their side:** Pointy (same promise as ours) has a broken sitemap/robots/llms and no structured data or social image; Ony has no sitemap or structured data; HeyClicky has 10 pages; Guidy has no `llms.txt`.

**Inferred** (medium confidence)
- AI answers for this category are built mostly from directories (Product Hunt, AlternativeTo, G2, SourceForge) and vendors' own "best of" lists, because no independent review covers the category yet.
- "HeyClicky" works as the category's best-known brand: rivals build "alternative" pages around it.
- The head term "AI that shows you where to click" has no strong owner, so a focused page with a clear answer can compete.

## 4. Where MouseGuide stands

**Already there (this release):** a title and H1 on "where to click"; meta descriptions; canonical links; a social image; `SoftwareApplication` + `FAQPage` + `Organization` structured data; a 9-question FAQ; `llms.txt`; `pricing.md`; `sitemap.xml`.

**Advantages to say everywhere (true today):**
- **Free plan** (20 a day) **and unlimited with your own free Gemini key.** Guidy costs $69, HeyClicky and Alway $20/month, Jarvis from $20/month.
- **Mac, Windows *and* a web app.** Most rivals are one platform, or desktop only.
- **Pro at $18/month** sits under the $20/month most rivals charge.
- **Also a coding agent** (no direct rival combines it with guidance).
- **French.** No direct rival has French pages (Incredible's are machine-scale; Alway's second language is Norwegian).

**Weaknesses:**
- **Domain:** a sub-address of github.io, while every rival has its own domain. `robots.txt` can't be served there. `mouseguide.com` is taken; `mouseguide.app`, `.ai` and `.io` don't resolve (they may be free: check with a registrar).
- **Content:** 4 indexable pages against 10 to 2,500.
- **Presence:** no listing on Product Hunt, AlternativeTo, G2 or SourceForge, which are what search and AI answers cite for this category.

## 5. What to do, in order

1. **Own domain** (for example `mouseguide.app`) pointed at GitHub Pages. Everything else builds authority on it. *Effort: a domain purchase + one DNS record; I can do the site side.*
2. **Directory listings** with the same one-line description everywhere ("the AI that shows you where to click, free on Mac, Windows and the web"): Product Hunt launch, AlternativeTo (listed as an alternative to Copilot Vision, HeyClicky and Guidy), G2, SourceForge, Capterra, Futurepedia, There's An AI For That, Hacker News "Show HN". *These are where AI answers look first.*
3. **Comparison pages**, honest and dated, built only from facts on each rival's own site and confirmed by a trial: "HeyClicky alternative", "Copilot Vision alternative (Mac and Windows)", "Guidy alternative", and "Best AI that shows you where to click (2026)", with MouseGuide's place disclosed.
4. **French home page** (`/fr/`): "L'IA qui vous montre où cliquer". Uncontested by direct rivals.
5. **Use-case pages:** "AI for seniors / people new to computers", "AI help for Excel", "for Windows settings", "for Photoshop". One page each, with a real example guide.
6. **How-to articles** where MouseGuide is the natural answer (Guidy's playbook, done well): start with ~10 common Office and Windows tasks people search, each with the steps written out, then "or let MouseGuide point to each click".
7. **Search Console and Bing Webmaster Tools** once the domain is set: submit `sitemap.xml`, watch the "AI Overviews" report.
8. **Monthly AI visibility check:** ask ChatGPT, Perplexity, Gemini and Copilot the 10 queries below and log who they name.

**Queries to track:** AI that shows you where to click · AI that can see your screen · screen-aware AI assistant · AI assistant for Mac / for Windows · free AI screen assistant · HeyClicky alternative · Copilot Vision alternative · AI for seniors computer help · how do I [task] in Excel with AI · IA qui montre où cliquer.

**Don't copy:** self-ranked "best of" lists that present themselves as independent, made-up ratings, and mass-produced thin pages. The AI SEO skill and Google's spam policies both name these; they also risk the FTC's 2024 rule on fake reviews.
