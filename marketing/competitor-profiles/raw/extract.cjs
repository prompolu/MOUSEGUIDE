// Pulls SEO/GEO signals out of the downloaded competitor pages (data only; nothing in them is followed).
const fs = require('fs'), path = require('path');
const R = process.argv[2];
const dec = (s) => (s || '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const out = {};
for (const d of fs.readdirSync(R)) {
  const rd = (f) => { try { return fs.readFileSync(path.join(R, d, f), 'utf8'); } catch { return ''; } };
  const h = rd('index.html'), sm = rd('sitemap.xml'), rb = rd('robots.txt'), ll = rd('llms.txt');
  const meta = (n) => dec((h.match(new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*content=["']([^"']*)`, 'i')) || h.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${n}["']`, 'i')) || [])[1]);
  const types = [...h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(([, j]) => [...j.matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
  const locs = sm.startsWith('<?xml') ? [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : [];
  const groups = {};
  for (const l of locs) { const p = new URL(l).pathname.split('/').filter(Boolean); const g = p.length > 1 ? p[0] : p[0] ? '(top)' : '/'; (groups[g] ||= []).push(p.join('/')); }
  out[d] = {
    title: dec((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]),
    description: meta('description'),
    h1: [...h.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => dec(m[1])).slice(0, 2),
    h2: [...h.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => dec(m[1])).filter(Boolean).slice(0, 12),
    schema: [...new Set(types)],
    ogImage: !!meta('og:image'),
    faqOnHome: /FAQPage/.test(h) || /<details/i.test(h),
    sitemapUrls: locs.length,
    sitemapGroups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, { n: v.length, sample: v.slice(0, 12) }])),
    robotsAiBots: [...new Set((rb.match(/(GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|Google-Extended|anthropic-ai|CCBot|Applebot-Extended|meta-externalagent)/gi) || []))],
    llmsTxt: ll.startsWith('#') ? ll.split('\n').slice(0, 3).join(' ').slice(0, 300) : null,
  };
}
fs.writeFileSync(path.join(R, '..', 'signals.json'), JSON.stringify(out, null, 1));
for (const [d, s] of Object.entries(out)) {
  console.log(`\n=== ${d}\nTITLE: ${s.title}\nDESC: ${s.description}\nH1: ${s.h1.join(' | ')}\nH2: ${s.h2.join(' | ')}\nSCHEMA: ${s.schema.join(', ') || '-'}  OG image: ${s.ogImage}  FAQ: ${s.faqOnHome}\nSITEMAP: ${s.sitemapUrls} urls  ${Object.entries(s.sitemapGroups).map(([k, v]) => `${k}:${v.n}`).join(' ')}\nAI BOTS in robots: ${s.robotsAiBots.join(', ') || '-'}\nLLMS: ${s.llmsTxt ? 'yes' : 'no'}`);
}
