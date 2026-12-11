// One-off import of the Jekyll rebuild (github.com/FionnD/hodgins.family) into EmDash.
//
// Usage:
//   node scripts/import-jekyll.mjs <path-to-hodgins.family-repo> <site-url> [token]
//
// Against localhost it uses the dev bypass. Against production pass an API token
// (Admin → Settings → API tokens) or set EMDASH_TOKEN.
// Safe to re-run: entries whose slug already exists are skipped; uploads are cached
// in scripts/.media-cache-<host>.json so images are not uploaded twice.

import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { EmDashClient } from "emdash/client";

const [repo, baseUrl, tokenArg] = process.argv.slice(2);
if (!repo || !baseUrl) {
	console.error("usage: node scripts/import-jekyll.mjs <repo> <site-url> [token]");
	process.exit(1);
}
const token = tokenArg ?? process.env.EMDASH_TOKEN;
const isLocal = /localhost|127\.0\.0\.1/.test(baseUrl);
const client = new EmDashClient({ baseUrl, ...(token ? { token } : { devBypass: isLocal }) });

// Free Workers plan has a 10ms CPU cap; heavy requests sometimes 503. Retry them.
async function retry(fn, label) {
	for (let attempt = 1; ; attempt++) {
		try { return await fn(); }
		catch (e) {
			if (attempt >= 8 || ![500, 502, 503, 504].includes(e.status)) throw e;
			console.log(`retry ${attempt} ${label} (${e.status})`);
			await new Promise((r) => setTimeout(r, 1500 * attempt));
		}
	}
}

// Create that tolerates "succeeded server-side but the response was a 503":
// on a slug conflict after a retry, look the entry up instead of failing.
async function createOnce(collection, input) {
	let attempted = false;
	return retry(async () => {
		try { return await client.create(collection, input); }
		catch (e) {
			if (attempted && e.status === 409) {
				const page = await client.list(collection, { limit: 100 });
				const found = page.items.find((i) => i.slug === input.slug);
				if (found) return found;
			}
			attempted = true;
			throw e;
		}
	}, input.slug);
}

const cachePath = new URL(`./.media-cache-${new URL(baseUrl).host.replace(/[^a-z0-9.-]/gi, "_")}.json`, import.meta.url);
const mediaCache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
const saveCache = () => writeFileSync(cachePath, JSON.stringify(mediaCache, null, 2));

const missing = [];

function parseFrontMatter(src) {
	const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
	const fm = {};
	if (m) for (const line of m[1].split("\n")) {
		const kv = line.match(/^(\w+):\s*"?(.*?)"?\s*$/);
		if (kv) fm[kv[1]] = kv[2];
	}
	return { fm, body: m ? src.slice(m[0].length) : src };
}

const decode = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const attr = (tag, name) => { const m = tag.match(new RegExp(`${name}="([^"]*)"`)); return m ? decode(m[1]) : ""; };

async function uploadLocal(relPath, alt) {
	if (mediaCache[relPath]) return mediaCache[relPath];
	const file = join(repo, relPath.replace(/^\//, ""));
	const item = await retry(() => client.mediaUpload(readFileSync(file), basename(file), alt ? { alt } : undefined), basename(file));
	mediaCache[relPath] = { id: item.id, url: item.url, width: item.width, height: item.height, mimeType: item.mimeType, filename: item.filename, storageKey: item.storageKey };
	saveCache();
	return mediaCache[relPath];
}

const missingNote = (slug, src, caption) => {
	missing.push({ slug, src });
	const what = caption ? `“${caption}”` : `(${basename(src)})`;
	return `\n> *Picture missing from the old website — please re-add: ${what}*\n`;
};

// Turn the Jekyll markdown (with leftover WordPress HTML) into clean markdown,
// uploading local images and collecting the first one as the featured image.
async function convert(slug, body) {
	let first = null;
	// Liquid template bits (only in index.md)
	body = body.replace(/## Families[\s\S]*?{% endfor %}\s*/, "").replace(/{%[\s\S]*?%}/g, "");
	// <figure> blocks
	const figures = [...body.matchAll(/<figure>[\s\S]*?<\/figure>/g)];
	for (const [fig] of figures) {
		const img = fig.match(/<img[^>]*>/)?.[0] ?? "";
		const src = attr(img, "src");
		const cap = decode(fig.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/)?.[1]?.replace(/<[^>]+>/g, "").trim() ?? "") || attr(img, "alt");
		let rep;
		if (src.startsWith("/assets/")) {
			const m = await uploadLocal(src, cap);
			first ??= m;
			rep = `\n![${cap}](${m.url})\n${cap ? `\n*${cap}*\n` : ""}`;
		} else rep = missingNote(slug, src, cap);
		body = body.replace(fig, rep);
	}
	// Markdown images
	for (const [whole, alt, src] of [...body.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)]) {
		if (src.startsWith("/_emdash/")) continue;
		if (src.startsWith("/assets/")) {
			const m = await uploadLocal(src, alt.trim());
			first ??= m;
			body = body.replace(whole, `![${alt.trim()}](${m.url})`);
		} else body = body.replace(whole, missingNote(slug, src, alt.trim()));
	}
	// Stray <img> tags outside figures
	for (const [img] of [...body.matchAll(/<img[^>]*>/g)]) {
		const src = attr(img, "src");
		body = body.replace(img, src.startsWith("/assets/") ? `![${attr(img, "alt")}](${(await uploadLocal(src)).url})` : missingNote(slug, src, attr(img, "alt")));
	}
	// WordPress file blocks (PDFs were not recoverable)
	body = body.replace(/<div class="wp-block-file">[\s\S]*?<\/div>/g, (div) => {
		const name = div.match(/>([^<]+)<\/a>/)?.[1] ?? "file";
		missing.push({ slug, src: name + ".pdf" });
		return `\n> *Document missing from the old website — please re-add: ${name}.pdf*\n`;
	});
	body = body.replace(/<sup>([^<]*)<\/sup>/g, "$1").replace(/<\/?(span|p|br)[^>]*>/g, "");
	return { markdown: body.trim(), first };
}

const excerptOf = (md) => {
	const para = md.split(/\n\s*\n/).find((p) => /^[A-Za-z]/.test(p.trim()) && p.length > 80) ?? "";
	const plain = para.replace(/[*_`>#]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
	return plain.length > 220 ? plain.slice(0, plain.lastIndexOf(" ", 217)) + "…" : plain;
};

const mediaValue = (m, alt) => m && { provider: "local", id: m.id, alt: alt || undefined, width: m.width, height: m.height, mimeType: m.mimeType, filename: m.filename, meta: { storageKey: m.storageKey } };

const draftDates = {};
for (const f of readdirSync(join(repo, "_posts"))) {
	const { fm } = parseFrontMatter(readFileSync(join(repo, "_posts", f), "utf8"));
	const d = fm.date ?? f.slice(0, 10);
	draftDates[f.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/\.md$/, "")] = new Date(d.replace(" ", "T") + (d.includes(":") ? "Z" : "T12:00:00Z")).toISOString();
}

async function existingSlugs(collection) {
	const slugs = new Set();
	let cursor;
	do {
		const page = await client.list(collection, { limit: 100, cursor });
		for (const i of page.items) {
			slugs.add(i.slug);
			if (i.status === "draft") {
				await client.publish(collection, i.id, draftDates[i.slug] ? { publishedAt: draftDates[i.slug] } : {});
				console.log(`publish ${collection}/${i.slug}`);
			}
		}
		cursor = page.nextCursor;
	} while (cursor);
	return slugs;
}

const bylines = (await client.request("GET", "/admin/bylines")).items ?? [];
const margaret = bylines.find((b) => b.slug === "margaret");

// Family pages → posts
const have = await existingSlugs("posts");
const postsDir = join(repo, "_posts");
for (const file of readdirSync(postsDir).filter((f) => f.endsWith(".md")).sort()) {
	const { fm, body } = parseFrontMatter(readFileSync(join(postsDir, file), "utf8"));
	const slug = file.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/\.md$/, "");
	if (have.has(slug)) { console.log(`skip  ${slug} (exists)`); continue; }
	const { markdown, first } = await convert(slug, body);
	const date = new Date((fm.date ?? file.slice(0, 10)).replace(" ", "T") + (fm.date?.includes(":") ? "Z" : "T12:00:00Z")).toISOString();
	const created = await createOnce("posts", {
		slug,
		data: { title: fm.title, content: markdown, excerpt: excerptOf(markdown), ...(first ? { featured_image: mediaValue(first, fm.title) } : {}) },
		...(margaret ? { bylines: [{ bylineId: margaret.id }] } : {}),
		taxonomies: { category: ["families"] },
		publishedAt: date,
		createdAt: date,
	});
	await retry(() => client.publish("posts", created.id, { publishedAt: date }), slug);
	console.log(`post  ${slug}`);
}

// Introduction (from index.md) and family tree → pages
const havePages = await existingSlugs("pages");
const { body: indexBody } = parseFrontMatter(readFileSync(join(repo, "index.md"), "utf8"));
const intro = indexBody.split(/^## Introduction\s*$/m)[1] ?? indexBody;
const pages = [
	{ slug: "introduction", title: "Introduction", body: intro },
	{
		slug: "family-tree",
		title: "Family Tree",
		body: "The original site used a WordPress plugin to draw an interactive family tree, and that tree did not survive the move. Until it is rebuilt, each family page has the lineage and notes for its branch.\n\nSee all the [family pages](/posts).",
	},
];
for (const p of pages) {
	if (havePages.has(p.slug)) { console.log(`skip  page ${p.slug} (exists)`); continue; }
	const { markdown } = await convert(p.slug, p.body);
	const created = await createOnce("pages", { slug: p.slug, data: { title: p.title, content: markdown } });
	await retry(() => client.publish("pages", created.id), p.slug);
	console.log(`page  ${p.slug}`);
}

console.log(`\nUploaded/cached images: ${Object.keys(mediaCache).length}. Missing items noted in content: ${missing.length}.`);
