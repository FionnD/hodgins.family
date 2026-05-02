# Hodgins Genealogy

Static Jekyll rebuild of the original WordPress site at `hodgins.family`.

## Hosting on GitHub Pages

1. Create a repo on GitHub and push this folder.
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` and the workflow in `.github/workflows/jekyll.yml` builds and deploys.

To use the custom domain `hodgins.family`:
- Add `hodgins.family` under **Settings → Pages → Custom domain**.
- Add a `CNAME` file at the repo root containing the line `hodgins.family`.
- Point the DNS at GitHub Pages (`A` records to GitHub's IPs or `CNAME` to `<user>.github.io`).

## Writing content

Everything is plain Markdown, no HTML required.

### Add a new family page (a "post")

Create a file in `_posts/` named `YYYY-MM-DD-slug.md`:

```markdown
---
layout: post
title: "Smith Family"
date: 2026-05-02
author: Margaret
categories: families
---

Write the content here in **Markdown**.

![caption](/assets/images/smith-family/photo.jpg)
```

Drop images into `assets/images/<slug>/` and reference them with the path
`/assets/images/<slug>/<filename>`.

### Edit an existing page

- `index.md` — home page (intro + list of families)
- `family-tree.md` — `/family-tree/`
- `contact.md` — `/contact/`

### Run locally

```sh
bundle install
bundle exec jekyll serve
```

Open http://localhost:4000.

## Notes from the WordPress migration

- All published pages and posts (including the Introduction) were converted.
- Images embedded via Google Docs (`googleusercontent.com`) were downloaded into
  `assets/images/<slug>/` and the references rewritten to local paths.
- Images that were hosted on the old WordPress install (`hodgins.family/wp-content/...`)
  could not be recovered — the upload directory is no longer served. References
  to those images are listed in [`MISSING_IMAGES.md`](MISSING_IMAGES.md). Drop
  replacement files into `assets/images/<slug>/` and update the post.
- The `[family-tree]` plugin shortcode could not be exported. The `family-tree.md`
  page now lists the family posts; rebuild a real tree later if you want one.
- The "Members" custom post type had no content and was skipped.
- The original XML export is preserved at `hodginsgenealogy.WordPress.2026-04-12.xml`
  (excluded from the built site).
