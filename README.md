# Hodgins Genealogy (EmDash)

The hodgins.family site, run on [EmDash](https://github.com/emdash-cms/emdash): an Astro CMS on Cloudflare Workers with D1 (database) and R2 (photos).

- Site: https://hodgins.family
- Editor: https://hodgins.family/_emdash/admin

## Editing (for whoever runs the site)

Sign in at `/_emdash/admin`. Family pages are under **Families**, the Introduction and Family Tree under **Pages**, photos under **Media**. Changes go live when you press Publish.

Some pictures and one PDF from the old WordPress site were lost. Each spot has a note in the text: *"Picture missing from the old website — please re-add: …"*. Search for "Picture missing" to find them.

## Development

```sh
npm install
npm run dev          # http://localhost:4321, admin at /_emdash/admin
```

## Deploying

Needs Wrangler logged in to the Cloudflare account and a token for D1 migrations:

```sh
npx wrangler login
export CLOUDFLARE_API_TOKEN=...   # token with D1 edit permission
npm run deploy                    # build → apply EmDash DB migrations → wrangler deploy
```

The Worker must stay on the **Workers Paid** plan (`limits.cpu_ms` in `wrangler.jsonc`). The free plan's 10ms CPU limit makes EmDash fail intermittently.

## Infrastructure

| Thing | Name |
|---|---|
| Worker | `hodgins-family` |
| D1 | `hodgins-family` (`518922bb-…`) |
| R2 | `hodgins-family-media` |
| Secret | `EMDASH_ENCRYPTION_KEY` (set with `wrangler secret put`) |
| Email | Cloudflare Email Sending from `noreply@mail.hodgins.family` (`EMAIL` binding, 3,000/month included) |

## Migration from Jekyll/WordPress

`scripts/import-jekyll.mjs` imported the Jekyll rebuild (`main` branch of this repo) on 2026-12-11. Running it again skips anything already there:

```sh
node scripts/import-jekyll.mjs ../hodgins.family <site-url> <api-token>
```
