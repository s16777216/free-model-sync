# Contributing

**English** | [繁體中文](CONTRIBUTING.zh-TW.md)

Thanks for your interest! Bug reports, provider updates and pull requests are all welcome.

## Before you start

- **Bugs**: open an issue with what you did, what you expected and what happened. Include the relevant `sync_runs` report or hono logs, but **remove API keys, the master key and account IDs** first.
- **Security vulnerabilities**: report them privately as described in [SECURITY.md](SECURITY.md). General security suggestions are fine as regular issues.
- **New features or providers**: please open an issue first, so we can agree on the approach before you spend time on it.
- **A provider's free tier changed** (models, limits, ended): an issue with a link to the provider's official page is very helpful. Aggregator blogs are often out of date.

## Development setup

See [Development](docs/development.md) for the full guide. In short:

```bash
npm install
npm run typecheck   # server, tests and plugin front end
npm test            # unit and route tests
npm run build
```

The E2E tests need a PocketBase binary of the same version as `pocketbase/Dockerfile`; see [Development](docs/development.md#local-development-and-tests).

## Pull requests

- Keep each PR focused on one change.
- `npm run typecheck`, `npm test` and `npm run build` must pass; CI runs them on every PR. Run the E2E tests too if you change sync, apply or the PocketBase schema.
- Add or update tests for behavior changes.
- **Migrations**: never edit a migration that has already been released; add a new one, with a working down migration.
- **Adding a provider**: follow [Adding a provider](docs/development.md#adding-a-provider). Providers must have a free tier that lasts (not trial credits) and must be callable through LiteLLM with a named credential. The service never handles provider API keys itself.
- **Plugin UI strings**: add every new key to both `en` and `zhTW` in `src/plugin/client/i18n.ts`.
- **Docs**: English is the primary version. If you change a page under `docs/`, update `docs/zh-TW/` as well, or say in the PR that it still needs translating.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:` …).

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
