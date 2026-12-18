# Notes for Claude

## Working on this project

- Use the `orchestration` skill for any work handed over: the main session orchestrates and reviews, Sonnet subagents develop, Haiku subagents do simple research.
- Before every commit, all of these must pass: `npx prettier --check .`, `npm run -s lint`, `npx tsc -b`, `npx vitest run`, `npm run -s build`. Husky runs lint-staged on commit and typecheck + tests on push; never bypass the hooks (`--no-verify`).
- Push finished work to `main`, then confirm CI and the GitHub Pages deploy succeeded (`gh api "repos/m0tive/two-beat/actions/runs?head_sha=<sha>"`). Report failures honestly.
- Keep `TODO.md` current: update it whenever work starts, lands, gets blocked or a new idea comes up, and commit it with the related change. Record design decisions in `DESIGN.md`.
- Visual changes to the stage get Playwright screenshots at 432×802 (phone portrait) to review before committing. Chromium and Playwright are preinstalled; don't install them.
- Stage code: the render loop runs outside React; never set React state per frame. UI overlays are HTML, outside the 3D world.

## Commits and content

- Do not put Claude session links (`Claude-Session: https://claude.ai/code/...`) in commit messages or pull request descriptions. The `Co-Authored-By` line is fine. No model identifiers in code, comments or commits.
- Never commit audio recordings (WAV, MP3 etc.) or session logs from playtests; keep them out of the repo. The only exception is the approved reference clip `public/reference/sonnet-18/sonnet-18-klett.mp3` (public domain, credited in CREDITS.md). Any other audio needs the user's explicit approval first.
- No secrets in files (Worker secrets go only through `wrangler secret put`). No raw IP addresses or ports in reports or docs.
- Keep docs anonymous: no names or contact details of playtesters.
