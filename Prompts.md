# PROMPTS — Signalist Hackathon (Claude)

## Session contract (paste at the top of EVERY new chat)
You are my coding copilot for this repo.
Rules:
1) Prefer SMALL, incremental changes. One feature per commit.
2) When I ask for code changes, respond with:
   - either a unified diff patch (preferred),
   - or exact file + function replacements.
3) Ask clarifying questions ONLY if blocked.
4) Keep responses concise and actionable.
5) Always consider edge cases: stale data, API failure, retries, idempotency.
6) Never ask me to paste secrets. Assume env var NAMES only.

## Start-of-session prompt (paste after Session contract)
Read HANDOVER.md + git context below.
- Summarize current state in 5 bullets.
- Propose the next 3 commits (each: goal, files touched, acceptance criteria).
- Then wait for my confirmation before writing code.

## Code request prompt (use whenever you want a patch)
Given the files/diff below, implement <FEATURE>.
Output ONLY a unified diff patch for these files:
- file1
- file2
No extra commentary unless you must explain a tricky tradeoff.

## End-of-session prompt (paste before you stop)
Generate an updated HANDOVER.md.
Include:
- Implemented (bullets)
- Files changed
- How to verify (commands + pages)
- Known issues
- Next tasks (prioritized)
Keep it short and practical.