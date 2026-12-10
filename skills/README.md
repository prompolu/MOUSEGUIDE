# Built-in Coding skills

Skills in the format of Claude Code (`<pack>/<name>/SKILL.md`). For each Coding request, the guide function chooses
the one or two that fit (`supabase/functions/guide/skills.ts`) and sends their full text to whichever model answers. A
user can also call one by name, for example `/cold-email`.

After adding or changing a skill, run `node skills/build-index.mjs`, commit, then set `SKILLS_REF` in `skills.ts` to
that commit and deploy the function.

Only the `SKILL.md` files are copied here, not the scripts, data and reference files some skills mention.

| Pack | Skills | Source | License |
|---|---|---|---|
| `marketing` | 53 | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills), © 2025 Corey Haines | MIT (`marketing/LICENSE`) |
| `ui-ux` | 7 | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), © 2024 Next Level Builder | MIT (`ui-ux/LICENSE`) |
| `unslop` | 1 | unslop, by Damir Sokolovsky | CC BY 4.0 (`unslop/LICENSE`) |
| `cybersecurity` | 818 | [mukul975/Anthropic-Cybersecurity-Skills](https://github.com/mukul975/Anthropic-Cybersecurity-Skills) (a community project, not made by Anthropic) | Apache 2.0 (`cybersecurity/LICENSE`) |
| `grill-me` | 1 | grill-me skill | No license file was included |
| `secure-agents` | 2 | [thakurdishanttt/claude-secure-agents-skills](https://github.com/thakurdishanttt/claude-secure-agents-skills) (`secure-code-review`, `ai-security-standard`; the repository's other skills are proprietary), © 2026 Thakur Dishant Kumar | MIT (`secure-agents/LICENSE`) |
