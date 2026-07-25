# Repository Guidelines

## Project Structure & Module Organization

This is a Node.js QingLong-compatible sign-in automation template. Source files live in `src/`:

- `src/run_all_checkins.js` runs all configured check-in scripts.
- `src/signin.js` is the generic, environment-driven sign-in implementation.
- `src/sub2api_100xlabs_checkin.js` and `src/zeroapi_saviour_checkin.js` contain provider-specific automation.

Top-level configuration and docs include `.env.example`, `env_multi_account.json`, `README.md`, and `QINGLONG.md`. Keep secrets out of the repository; use local `.env` files or QingLong environment variables.

## Build, Test, and Development Commands

- `npm install` installs runtime dependencies from `package-lock.json`.
- `npm start` or `node src/run_all_checkins.js` runs all check-ins.
- `npm run debug:status` runs the 100xlabs check-in script directly.
- `npm run debug:zeroapi` runs the ZeroAPI Saviour check-in script directly.
- `npm run start:generic` runs the generic `signin.js` flow.

There is no build step; scripts execute directly with Node.js.

## Coding Style & Naming Conventions

Use CommonJS modules (`require`) and async functions for network workflows. Follow the existing style: two-space indentation, semicolons, double quotes, and descriptive camelCase function names such as `parseJsonEnv` or `sendNotify`. Name provider scripts with the pattern `<service>_checkin.js`, and keep shared helpers in generic modules rather than duplicating parsing or notification logic.

## Testing Guidelines

No automated test framework is currently configured. Before submitting changes, run the affected script with safe test credentials and verify logs for both success and failure paths. For syntax checks, use:

```sh
node --check src/run_all_checkins.js
node --check src/signin.js
```

If adding tests later, place them under `test/` or `tests/` and add an `npm test` script.

## Commit & Pull Request Guidelines

Recent commits use short, imperative messages such as `add multi-account support` and `disable risky qinglong env sync by default`. Keep commits focused and describe the behavior changed.

Pull requests should include a brief summary, configuration changes, affected providers, and manual verification results. Link related issues when available. Include screenshots or log snippets only when they clarify QingLong setup or runtime behavior, and redact all cookies, tokens, and account identifiers.

## Security & Configuration Tips

Never commit `.env`, cookies, tokens, or exported QingLong secrets. When documenting new variables, update `.env.example` and explain QingLong usage in `QINGLONG.md` or `README.md`.
