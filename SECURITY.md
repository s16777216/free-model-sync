# Security policy

**English** | [繁體中文](SECURITY.zh-TW.md)

## Reporting a vulnerability

Please report **vulnerabilities** privately, not in a public issue: on the repository's **Security** tab, choose **Report a vulnerability**. Only the maintainer can see the report. A public issue would reveal the problem, often with steps to exploit it, before a fix is available.

General security suggestions that can't be exploited, such as recommending a safer default or a hardening tip for the docs, are welcome as regular issues.

Include what you can:

- What the problem is and what an attacker could do with it.
- Steps to reproduce, or a proof of concept.
- The commit or version you tested, and your setup (Docker Compose or local, LiteLLM version).

This is a personal project maintained in spare time, so there's no guaranteed response time, but reports are taken seriously and fixed as soon as possible. Once a fix is published, you're welcome to be credited in the advisory if you'd like.

## Supported versions

There are no releases yet. Only the latest `main` gets security fixes.

## Security model

What this service holds and how it's protected, so you can judge whether something is a vulnerability:

- **No provider API keys.** Deployments reference LiteLLM named credentials by name, and health checks run through LiteLLM. The service never reads, stores or returns a provider key. The plugin can only choose which existing credential a provider uses; it can't create, read or change one.
- **Secrets live in `.env`**: the LiteLLM master key, the PocketBase superuser login, `INTERNAL_SECRET` and `PLUGIN_AUTH_KEY`. `.env` must never be committed.
- **The internal API (`:3000`) is not published** by `docker-compose.yml`. Only PocketBase calls it, on the Compose network, with `X-Webhook-Secret`.
- **PocketBase (`:8090`)**: the Admin UI and `/api/sync/*` require a superuser.
- **The plugin (`:3100`) is open to the browser.** Every data API needs a session token, which is issued only for a valid LiteLLM session claim (Fernet, key derived from `LITELLM_SALT_KEY`) whose role is in `PLUGIN_ALLOWED_ROLES` (default `proxy_admin`). Session tokens expire (8 hours by default) and stop working when hono restarts. `PLUGIN_ALLOWED_ORIGINS` limits which sites may embed the page; it is empty (any site) by default, so set it to your LiteLLM UI origin in production. See [LiteLLM plugin](docs/litellm-plugin.md) for the full flow.

If you run this outside a trusted network, put PocketBase and the plugin behind HTTPS and limit who can reach them.

## Out of scope

- Vulnerabilities in LiteLLM, PocketBase or a model provider themselves: please report those to their own projects.
- Problems that need someone to already have the `.env` secrets, the LiteLLM master key or a PocketBase superuser account.
- Rate limits or terms of a provider's free tier.
