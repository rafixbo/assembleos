# Contributing to AssembleOS

Thanks for helping communities run their own events.

## Setup

Node.js 20+ is the only requirement; there are no dependencies to install.

```bash
git clone https://github.com/rafixbo/assembleos.git
cd assembleos
npm test
npm start
```

## Guidelines

- Keep the zero-runtime-dependency rule: Node standard library only.
- Business logic belongs in `src/domain.mjs` as pure functions with unit
  tests in `test/domain.test.mjs`. HTTP concerns stay in `src/server.mjs`.
- English only in code, comments, and docs.
- Run `npm run lint && npm test && npm run smoke` before opening a PR.
- New API endpoints need an entry in `docs/API.md` and an integration test.
- Small, focused PRs with a clear description of the user-visible change.

## Reporting bugs

Include your Node version, how you run AssembleOS (Node/Docker), steps to
reproduce, and what you expected. For security issues, see SECURITY.md
instead of opening a public issue.
