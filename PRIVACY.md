# Lemai privacy policy

*Last updated: 26 December 2026*

Lemai is a desktop assistant that answers questions and shows you, step by step, where to click on your own screen. This page explains what it collects, why, and what never leaves your computer.

## What stays on your computer

- **Your conversations and guide history.** They're stored on your computer, encrypted with your operating system's key store (Keychain on macOS, DPAPI on Windows). We keep a copy only if you turn on *Show my conversations on all my devices* (see below).
- **Your private zones and settings,** encrypted in the same file.
- **Your own Gemini key,** if you add one. It's encrypted in the same file and sent only with your own AI requests.
- **What you type.** During a live guide, Lemai notices *that* a key was pressed (and whether it was Enter, Tab or a modifier) so it can tell when a step is done. It never records which keys you press.

## Your conversations on all your devices (off until you turn it on)

Lemai asks once whether you want the same conversations on every device you sign in to. If you say yes:

- Your conversations, Coding ones included, are copied to Lemai's server (Supabase, EU region: Paris) and kept there with your account, so your other devices can show them. That is the text of your questions and the answers, documents the AI wrote for you, and in Coding what the agent read and did, with long outputs shortened.
- Screenshots, the files you attach, and the folder and permissions you gave the Coding agent are never part of it.
- The copies are encrypted on the way and on the server's disks, and only your account can read them through Lemai. They are not end-to-end encrypted: the people who run the server could technically read them. We don't, and Lemai's dashboard doesn't show them.
- The newest 50 conversations are kept. *Clear history* deletes them on the server and on all your devices. Turning it off in *Settings → Privacy* deletes the server's copies; each device keeps its own.

## Attachments, skills and Google

- **Attached files** (photos, PDFs, text files) go to Google Gemini with the message you attach them to, and aren't kept by Lemai: only their names stay in your conversation on your device. Photos are re-saved first, which removes hidden data such as their location.
- **The web page open in Lemai's browser,** beside a chat (desktop app): its address, title and text go to Google Gemini with each message you send there, and aren't kept by Lemai. The line above the message box names the page, and its ✕ turns this off. What is typed in the page's fields isn't sent, nor the part of the address after the "?"; bank and password manager sites are never read.
- **Skills** you write stay on your device and are sent with the messages they apply to.
- **Google Calendar** (only if you connect it in Settings): Lemai's server keeps an encrypted Google access key for your account, readable only by the server, so it can read your calendar when you ask about it, and add an event only after you press "Add". What it reads goes to Google Gemini with your question and isn't kept. Disconnecting in Settings, or deleting your account, deletes that key and revokes Lemai's access at Google.

## The Coding agent

- It works only on the project folder you open, and only while you use it. What it **reads** there (files, search results, the output of commands you allow) goes through our server to the AI so it can do the task: NVIDIA (Nemotron), or DeepSeek (DeepSeek V4 Pro) when NVIDIA can't answer, or Anthropic (Claude), depending on how Lemai is set up. Lemai doesn't keep it; NVIDIA and Anthropic don't keep it beyond answering, under their API terms. DeepSeek is a company in China and processes it on its servers there, under its own terms. Don't open folders holding passwords or keys you wouldn't want an AI to read.
- Changes to files and commands run on your computer, and by default only after you allow them.
- **PDFs** you attach in Coding, or that the agent reads in your project folder, go to Google Gemini, which turns them into text for the agent. Lemai doesn't keep the PDF.
- **Web searches** go to Google (Gemini with Google Search); **web pages** the agent opens are fetched by our server.
- **MCP servers** you add in Settings run on your computer and receive what the agent sends them; their settings, tokens included, stay encrypted on your computer.
- Coding conversations are kept like your chats: on your device, with long outputs shortened, and on our server only if you turned on your conversations on all your devices.

## Your profile and usage

- **Your profile** (all optional, *Settings → Profile*): a name, a color and emoji, a photo and an "About me" text. They're stored on Lemai's server with your account. Your name and "About me" are sent to the AI with each of your questions, so it can fit its answers to you: don't put passwords or private details there. Your photo is re-saved as a small JPEG (removing hidden data such as its location) and kept in private storage that only your account can read.
- **Your usage**: for each AI request, its time, its kind (chat or live guide), the number of AI tokens (a measure of how much text the AI read and wrote) and what it cost, kept to apply your plan's limits and to show you *Settings → Usage*. No content is kept, only the numbers.
- You must agree to this policy and the terms of use before you create an account or sign in.

## What the people running Lemai can see

A private dashboard, open only to Lemai's owner after a password plus Face ID or a PIN, shows totals and daily counts (sign-ups, active users, messages, guides, AI tokens used, likes and dislikes, error reports) and the latest accounts with their email address, plan, sign-up date and last day of activity. It never shows questions, answers, conversations or screenshots. It also lists the free sites people put online.

## The free site you can make

You can describe what you do and get a one-page site.
- **Your message** goes to Google Gemini, which writes the site. Until you put it online, the site is kept only in your browser.
- **Once online, everything on it is public**: its name and texts, your prices, your WhatsApp number, your Instagram name and your photos. It is stored with Supabase and shown by Cloudflare.
- **Photos** are redrawn in your browser first, which removes where they were taken. Google Gemini then checks that each may be on a public page.
- **Visits** are only counted: how many devices opened your site each day. No name, address or profile of a visitor is kept.
- **Without an account**, tries are limited with a one-way code made from your internet address. It changes every day and can't be turned back into the address.
- **If you came through someone's site**, we keep that link between the two accounts, to take Lemai's name off their site after three people. They only see how many.
- **Lemai's owner can see** each site with its WhatsApp number and account email, to stop scams.
- **Deleting** the site, or your account, removes its texts, photos and counts at once (a copy can stay up to one minute in Cloudflare's cache). If your site was reported, or hidden for breaking the rules, we remember that until you delete your account.

## The website version

Lemai also runs in a web browser at https://prompolu.github.io/lemai/ (chat and written steps; no live guide). There:
- Your **conversations, your sign-in session and your own Gemini key** (if you add one) are kept in that browser's storage on your device (your conversations also on our server, only if you turn that on). They're not encrypted by your operating system the way the desktop app does it, so don't use the website on a shared computer you don't trust. *Settings → Clear history* removes the conversations; deleting your account removes everything.
- A **screenshot** is sent only when you pick one (a screen, window or tab in your browser's sharing dialog, or a photo on a phone). It isn't stored: it disappears when you close the page. Photos are re-encoded first, which removes their metadata (such as location).
- The website has no password-field detection or private zones: only share what you'd want Google to see.

## What is sent, and to whom

| What | When | Sent to | Kept by Lemai? |
|---|---|---|---|
| Your email address and a password hash, or your Google / Apple identity | When you create an account | Supabase (our server host, EU region: Paris) | Yes, until you delete your account |
| Your plan and usage counts (messages, guides, AI tokens and their cost) | Every guide and chat message | Supabase | Yes: counts only, no content |
| Your profile: name, color, emoji, "About me", and a photo if you add one | When you save your profile | Supabase (photo in private storage) | Yes, until you change it or delete your account |
| Your conversations, if you turned on *Show my conversations on all my devices* | After each change | Supabase (EU region: Paris) | Yes, until you clear your history, turn it off or delete your account |
| The address, title and text of the page open in Lemai's browser | With each message in the chat beside it, until you turn it off | Our server, then Google Gemini | No |
| Your profile name and "About me" | With each question | Google Gemini | See below |
| Your question and the conversation so far | Each chat message | Our server, then Google Gemini | No |
| In Coding: your message, and the files, search results and command output the agent reads | Each step of the Coding agent | Our server, then NVIDIA, DeepSeek (China) or Anthropic (web searches and PDFs: Google) | No |
| A screenshot of your screen | During a live guide, and when you press "Share my screen" | Our server, then Google Gemini | No |
| On a Mac, the names of the apps in your Dock and of the menus in the menu bar, so the guide points at the right one | With each step of a live guide | Our server, then Google Gemini | No |
| Your like or dislike of a chat, and the reason if you choose one (nothing from the conversation) | When you answer "How is Lemai doing?" | Supabase | Yes, until you delete your account |
| Error reports (error message, app version, operating system; no content) | When the app hits an error | Supabase | Yes, for fixing bugs |
| An encrypted Google access key, and the Google email it belongs to | When you connect Google Calendar | Supabase | Yes, until you disconnect or delete your account |
| Your email address, name, country, postal code and payment details (card or PayPal), and your Lemai account ID | When you buy, change or cancel a paid plan | Paddle.com, our online reseller and Merchant of Record, which processes the payment, tax and invoices. Lemai never sees your card number | Lemai keeps only your Paddle customer ID and your plan; Paddle keeps what the law requires for payments and tax |
| The first 5 characters of a fingerprint (SHA-1 hash) of a new password, never the password | When you create an account or choose a new password | Have I Been Pwned (api.pwnedpasswords.com), to warn you if the password appeared in a data breach | No |

**Google Gemini.** Lemai uses Google's Gemini AI. On Google's free tier, **Google may use what is sent, including screenshots, to improve its products, and human reviewers may read it**. If you add your own Gemini key in Settings, your requests follow the terms of your own Google account. Don't ask questions or share screens you wouldn't want Google to see.

## What is never sent

- Screenshots while a **password field** is active, or while a **password manager, banking or payment app or site** is in front. The guide pauses instead.
- The areas you marked as **private zones**. They're painted over before any screenshot leaves your computer.
- What you type.

These checks happen on your computer. If Lemai can't run them (for example because a macOS permission is missing), it pauses rather than sending.

## Why we process your data (GDPR)

- **Your account, plan and usage counts:** to provide the service you asked for (contract).
- **Your profile:** because you chose to fill it in (consent); you can clear it or remove the photo at any time.
- **Questions and screenshots:** to answer you and guide you, at your request (contract). They're forwarded to Google and not kept by Lemai.
- **Conversations kept for your other devices:** because you turned it on (consent); you can turn it off at any time, which deletes them from our server.
- **Payments:** to sell you the plan you chose (contract), and the tax and accounting records the law requires (legal obligation). See [Paddle's privacy policy](https://www.paddle.com/legal/privacy).
- **Error reports:** our legitimate interest in fixing bugs. They contain no screenshots, questions or answers.

## Your rights

You can **delete your account** at any time in *Settings → Account → Delete my account*. This removes your account, plan, profile, photo, usage and any conversations kept on our server, cancels any subscription, and erases Lemai's data on that computer. You can also ask us for a copy of your data, or to correct it, by opening an issue at https://github.com/prompolu/lemai/issues. If you think we've misused your data, you can complain to your data protection authority (in France: the CNIL).

## Age

Lemai is only for people aged 18 and over. The sign-in page asks your age group and refuses under 18. Your answer is only checked on that page: it isn't sent to us or kept. If you believe someone under 18 has an account, tell us at https://github.com/prompolu/lemai/issues (without personal details, as that page is public) and we'll delete it.

## Changes

If this policy changes, the new version will be published here with a new date.
