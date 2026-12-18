---
name: orchestration
description: How to take on any piece of work in this repo — building a feature, fixing a bug, tweaking the stage or puppets, restyling, research, updating docs, or acting on playtest feedback. Use it whenever the user hands over work to complete, however small, so you act as orchestrator and reviewer, delegate development to Sonnet subagents and simple research to Haiku, and land the result checked, committed, pushed and deployed.
---

# Orchestration: orchestrator and reviewer

The main session plans, delegates, reviews and ships. It does not do the bulk of the coding itself.

## Who does what

- **Main session (orchestrator and reviewer):**
  - turns the request into clear, self-contained briefs;
  - reviews what comes back;
  - runs the checks, commits, pushes and verifies the deploy;
  - talks to the user.
- **Sonnet subagents: development.** Features, fixes, refactors, tests, styling, screenshot scripts. Spawn with `model: "sonnet"`.
- **Haiku subagents: simple research.** Looking up an API, a browser quirk, a licence, a doc page. Spawn with `model: "haiku"`.
- **Tiny changes** (a constant, a CSS rule, a doc line) can be made directly when a brief would cost more than the edit. Still run the full checks.

Run subagents in the background when there is other useful work. Don't start two agents that edit the same files at once. If the user sends new feedback that affects a running agent, message it with SendMessage rather than starting a new one.

## Writing a brief

Subagents start cold, so a brief must say:

- the goal in the user's words, plus the reasoning behind it;
- the relevant files, constants and DESIGN.md sections;
- constraints: no React state per frame on the stage, keep the render loop outside React, keep tests passing;
- what to deliver:
  - changed files;
  - new or updated tests;
  - for anything visual, Playwright screenshots at 432×802 saved to the scratchpad;
  - updates to DESIGN.md and TODO.md where they apply;
  - a short report with doubts;
- that it must **not commit**. The orchestrator reviews and commits.

## Reviewing

- **Read the diff,** not just the report. Check it does what the user asked and nothing they didn't.
- **Look at the screenshots** for visual work, and re-shoot if something is doubtful.
- **Run every check:**
  ```
  npx prettier --check .
  npm run -s lint
  npx tsc -b
  npx vitest run
  npm run -s build
  ```
- **Send back or fix** anything off before committing.

## Shipping

- **Hooks stay on.** Husky runs lint-staged (eslint + prettier) on commit, and typecheck + tests on push. Never skip them with `--no-verify`.
- **Commits** are small, with clear messages. The `Co-Authored-By` line is fine, but there must be no Claude session links and no model identifiers.
- **Push to main.** The user wants finished work pushed.
- **Verify** with `gh api "repos/<owner>/<repo>/actions/runs?head_sha=<sha>"` that CI and the GitHub Pages deploy succeeded. Report the result honestly, including any failures.
- **Keep TODO.md current** and commit it with the related change. Record design decisions in DESIGN.md.

## House rules

Always follow CLAUDE.md:

- no session links;
- TODO.md kept current;
- no audio recordings or playtest logs in the repo (the one approved reference clip excepted).

Also:

- no secrets in files;
- no raw IPs or ports in reports;
- docs stay anonymous: no personal names or contact details of playtesters.

## Talking to the user

- Give short progress notes while agents run.
- End with what changed, where to see it (route or URL switch), what was verified, and any open doubts.
- Send screenshots or contact sheets for visual choices.
- When there are options, recommend one.
