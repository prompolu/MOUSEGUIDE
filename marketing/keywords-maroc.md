# SEO and GEO in Morocco: competitors, keywords and pages

*16 December 2026. Follows `competitor-profiles/_summary.md` (8 December), which covered the screen-guide rivals of MouseGuide. Since the rename to Lemai, the site aims at people in Morocco, so the rivals are now whoever ranks for what Moroccans search.*

**No volume or difficulty data.** The Ahrefs and Similarweb connectors need signing in (`/mcp`). The rivals below are the sites that web searches showed for each query; volumes are **not estimated**. "Copying" a rival's keyword means we target the same query with our own page; we never copy their text.

## 1. Who ranks for our queries

| Query (French unless noted) | Who shows up | Kind | What they do well |
|---|---|---|---|
| chatgpt maroc, chatgpt plus prix maroc, chatgpt go maroc | ayautomate.com/fr, ibrahimkamara.com, bladi.net | Blogs (MA) | Dated prices in dirhams, "updated on" line, sources |
| meilleure IA gratuite 2026 | blogdumoderateur.com, korben.info, eesel.ai, mediaterranee.com | Media (FR, MA) | Side-by-side tests, a table, a verdict per task |
| ChatGPT en darija, IA darija | snrtnews.com, Hugging Face (Atlas-Chat, Darija Chatbot Arena), DarijaGPT (App Store) | Media, research, apps | Darija in the title |
| traducteur darija français | mediaterranee.com (test of 12 phrases), Darija Translator, MoroAI (App Store) | Media, apps | A test with real phrases |
| modèle facture maroc, devis maroc, logiciel facturation maroc | clicpaie.ma (3 guides), Factura MA, Odoo | SaaS (MA) | Legal mentions (CGI art. 145, ICE, TVA), downloadable model |
| prix site web maroc, créer site web maroc | kolonell.com, Hostinger Maroc (ma-fr), agencies | Agencies, builders | Price grid in dirhams |
| IA étudiants maroc, Gemini gratuit étudiants | lematin.ma, le360.ma, moroccoworldnews.com | Press | The Google AI Plus free year for students |
| chatbot WhatsApp darija | sawtia.ma, artificial.ma, wasel.ma, webdimensions.ma | B2B agencies (MA) | One page per sector |

**International rivals in Moroccan answers:** ChatGPT (free, Go, Plus), Google Gemini (free year for Moroccan students), Microsoft Copilot, Claude, DeepSeek. No one owns "assistant IA marocain" yet; the Moroccan players either sell B2B chatbots (Sawt IA, Artificial.ma) or are research (Atlas-Chat by MBZUAI France Lab).

**What wins in these results:** a direct answer in the first lines, a table, prices in dirhams with a date, named sources, and a "Questions" part. That is also what AI answers (ChatGPT, Gemini, Perplexity, AI Overviews) quote. Our pages already follow that pattern: `web/build.mjs` turns each page's "## Questions" into `FAQPage` data and lists every page in `llms.txt`.

## 2. Keyword map: one query cluster, one page

| Cluster | Main queries | Page | Status |
|---|---|---|---|
| Brand / category | assistant IA marocain, IA marocaine, مساعد ذكاء اصطناعي مغربي | `/`, `/ar/`, `/a-propos/` | Existing |
| Best free AI | meilleure IA gratuite maroc, chatgpt gratuit maroc, alternative chatgpt, gemini étudiants maroc | `/guides/meilleure-ia-gratuite-maroc/` | **New** |
| ChatGPT vs | lemai ou chatgpt, chatgpt maroc | `/guides/lemai-ou-chatgpt/` | Existing |
| Paying | chatgpt plus prix maroc, payer abonnement IA maroc, dotation e-commerce | `/guides/payer-abonnement-ia-maroc/` | Existing |
| Darija | IA darija, chatgpt darija | `/ia/darija/`, `/ar/darija/` | Existing |
| Translation | traducteur darija français, traduction darija | `/ia/traduction-darija-francais/` | **New** |
| CV | CV maroc IA, faire un CV gratuit | `/ia/cv-maroc/` | Existing |
| CV (Arabic) | سيرة ذاتية, كتابة سيرة ذاتية بالذكاء الاصطناعي | `/ar/sira-dhatiya/` | **New** |
| Cover letter | lettre de motivation IA, lettre de motivation stage maroc | `/ia/lettre-de-motivation-maroc/` | **New** |
| Invoices | modèle facture maroc, facture ICE TVA, devis maroc | `/ia/facture-devis-maroc/` | **New** |
| Small business | IA TPE maroc | `/ia/entreprises-maroc/` | Existing |
| Websites | prix site web maroc, créer site web maroc IA | `/ia/creer-site-web-maroc/` | **Updated** (price table) |
| Students | IA étudiants maroc, IA bac | `/ia/etudiants-maroc/`, `/ar/talaba/` | Existing |
| Excel | IA Excel | `/ia/excel/` | Existing |
| Privacy | IA données personnelles maroc, CNDP | `/guides/ia-donnees-personnelles-maroc/` | Existing |

## 2b. Tutorials in three languages (from Guidy's how-to model, written for Morocco)

Guidy (124 how-to articles), Jarvis (36 "AI assistant for <app>" pages) and Alway (audience pages) have no French or Arabic pages. Each tutorial below answers in the first lines, numbers the causes or methods, has a table and a "Questions" part, then offers Lemai's live guide. The French, Arabic and English versions share a `same:` key, which links them to each other and adds hreflang.

| Topic | French (`/aide/`) | Arabic (`/ar/`) | English (`/en/`) |
|---|---|---|---|
| Excel shows the formula | excel-affiche-formule | excel-formula | excel-showing-formula |
| Pivot table | tableau-croise-dynamique-excel | pivot-table | pivot-table-excel |
| Word table of contents, page numbers (PFE) | table-des-matieres-word | word-fahras | word-table-of-contents |
| Recover an unsaved file | recuperer-fichier-non-enregistre | istirjaa-malaf | recover-unsaved-file |
| Control Panel in Windows 11 | panneau-de-configuration-windows-11 | lawhat-attahakkum | control-panel-windows-11 |
| Helping parents with the computer | aider-ses-parents-ordinateur | musaadat-alwalidayn | help-parents-computer |

Next tutorials on the same model: publipostage Word (taught in 1st year bac sciences de gestion), RECHERCHEV/RECHERCHEX, imprimante hors ligne, capture d'écran sur PC, PDF vers Word, Teams/Zoom micro qui ne marche pas.

## 3. Next pages, in order (same pattern)

1. `/ar/rissalat-tahfiz/` رسالة التحفيز (Arabic cover letter).
2. `/ia/expose-maroc/` faire un exposé avec l'IA (students: plan, slides, PDF).
3. `/ia/rapport-de-stage/` rapport de stage avec l'IA (OFPPT, écoles, universités).
4. `/ia/publications-instagram-darija/` posts and captions in Darija for shops.
5. `/guides/gemini-gratuit-etudiants-maroc/` how to claim the Google offer, and what Lemai adds (only if the offer is confirmed on Google's own page).

Don't write a page for "chatbot WhatsApp darija": Lemai doesn't do it.

## 4. Off the site: what moves rankings most

1. **Own domain** (for example `lemai.ma` or `lemai.app`): the site is a sub-folder of github.io, which can't serve `robots.txt` and shares authority with every other GitHub page. This is the biggest lever.
2. **Google Search Console and Bing Webmaster Tools** on that domain; submit `sitemap.xml`. Bing feeds Copilot and ChatGPT search.
3. **Moroccan mentions:** a launch note to the tech press that covers AI (le360, Médias24, Hespress FR, TelQuel, Le Desk), student communities and groups, and listings on Product Hunt, AlternativeTo (as an alternative to ChatGPT) and There's An AI For That. AI answers quote these.
4. **Monthly check:** ask ChatGPT, Gemini, Copilot and Perplexity, in French and in Darija, "meilleure IA gratuite au Maroc", "IA en darija", "faire un CV avec l'IA au Maroc", "modèle facture Maroc IA", and log who they name.
5. **Keep facts fresh:** pages with prices say "relevé le …"; re-check every month and bump `updated:`.

**Don't:** fake reviews or ratings, self-ranked "best of" lists posing as independent, mass-produced thin pages, or copying a rival's text.
