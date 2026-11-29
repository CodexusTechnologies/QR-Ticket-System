# Contributing

## Setup

```bash
npm install
npm test          # must pass
npm run typecheck # must pass
```

Node.js 22.18 or newer runs the TypeScript files directly, with no build step.

## Rules

1. **Security rules belong in `packages/ticket-core`.** Apps must not re-implement them.
2. **Every behaviour change needs a test.** Security fixes need a test that fails without the fix.
3. **No new runtime dependencies in `ticket-core`.** It uses only Node's built-in `crypto`.
4. **Format changes need a new version.** Never change the meaning of `QT1` or `qt-manifest/1`; add `QT2` instead.
5. **Plain-language staff messages.** If you add a refusal reason, add a clear message in `STAFF_MESSAGES` and a row in `docs/GATE_OPERATIONS.md`.

## Pull requests

- Keep each PR focused on one change.
- Describe what changed and why, and how you tested it.
- CI (tests and type check) must be green.
