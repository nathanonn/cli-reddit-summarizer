# Agent Notes

This repository contains a non-interactive TypeScript CLI for collecting high-signal Reddit posts.

- Stack: Node.js >= 18, TypeScript ESM, commander, axios, dotenv, Vitest.
- Canonical commands: `npm install`, `npm run build`, `npm run typecheck`, `npm test`.
- CLI smoke command: `node bin/reddit-summarizer.js --help`.
- Use `npm run build`, `npm run typecheck`, and `npm test` before considering changes complete.
- Invoke the CLI as `node bin/reddit-summarizer.js <command>`.
- Keep stdout reserved for command data. Diagnostics, warnings, and errors belong on stderr.
- Use `--json` for machine-readable output and structured errors.
- Do not commit `.env`, `logs/`, `dist/`, or `node_modules/`.
- Do not edit `/home/pi/Dev/reddit-summarizer`; it is a read-only reference project.
