# Kwesi T. Quagraine · academic website

Static personal site for **Kwesi T. Quagraine, Ph.D.**, intended for GitHub Pages at [https://qwecitq.github.io](https://qwecitq.github.io) from the repository `Qwecitq/qwecitq.github.io`.

The site is a multi-page static academic website in plain HTML, CSS, and JavaScript. Editable content lives in `data/*.json`. There is no front-end build step.

Pages: `index.html`, `research.html`, `publications.html`, `teaching.html`, `tools.html`, `service.html`, and `news.html`.

## Preview locally

```bash
python3 -m http.server 8000
```

Then open `http://127.0.0.1:8000`.

## How to update your site

Most updates are a single JSON edit. Refresh the page after saving.

### Add a headshot

1. Save a vertical portrait as `assets/img/headshot.jpg`.
2. In `data/profile.json`, set `"headshot": "assets/img/headshot.jpg"`.
3. Refresh the page. If the path is empty or the file is missing, the hero keeps the KTQ monogram.

### Add news, media, tools, or service

Open `data/news.json`, `data/media.json`, `data/tools.json`, or `data/service.json` and add one object. Refresh the matching page after saving.

News items still use this shape:

```json
{
  "date": "2026-09",
  "title": "Invited seminar title",
  "summary": "One factual sentence.",
  "href": "https://example.org/optional-link"
}
```

If `items` is empty, the News section stays hidden. The section appears automatically as soon as the list has entries.

### Add or edit a course, mentoring note, or service role

Edit `data/teaching.json`. Teaching cards are in `panels`. Tools and service cards are in `tools.panels`. A list item can be a plain string or `{ "text": "...", "href": "https://..." }`.

### Update the biography, title, or links

Edit `data/profile.json`. That file controls the homepage name, title, mission, about text, trajectory, research questions, email, ORCID, GitHub, and CV path.

### Add a paper by hand

Add the record to `data/manual_publications.json` under `publications`. The weekly sync never deletes manual entries and never overwrites their custom `tags`, `firstAuthor`, `corresponding`, or `highlight` fields.

To change tags or highlight an existing paper without losing those edits on the next sync, add an object to `overrides` in the same file, matched by `doi`, `id`, or `title`.

Use author names such as `Quagraine, K. T.` so the site can bold them. Useful tags: `first-author`, `atmospheric-rivers`, `tropical-cyclones-mcs`, `climate-intervention`, `ai-modeling`.

### Replace the CV

Overwrite `assets/cv/Quagraine_CV.pdf`, or change `cvPath` in `data/profile.json`.

If the CV baseline itself changes, update `data/cv_publications.json`. The sync keeps every CV record.

## Automatic publication sync

`scripts/sync_online_profile.py` uses only the Python standard library. It:

1. Reads public ORCID works for `0000-0002-6452-1847`.
2. Enriches records from OpenAlex and Crossref.
3. Keeps a discovered paper only when authorship is confirmed for Kwesi T. Quagraine. Papers that belong only to Kwesi A. Quagraine (`0000-0002-7887-6040`) are discarded.
4. Merges those records with the 26 CV publications and any manual entries, matching on DOI or normalized title.
5. Writes `data/publications.json`, which the site renders.

Run it locally:

```bash
python3 scripts/sync_online_profile.py
python3 scripts/sync_online_profile.py --dry-run
python3 tests/test_sync_online_profile.py
```

The workflow in `.github/workflows/sync-publications.yml` runs every Monday and can also be started manually from the Actions tab. It commits `data/publications.json` only when the catalog changes. After that commit lands on `main`, GitHub Pages rebuilds.

The publications list shows a small “Synced via ORCID & OpenAlex” timestamp after a successful sync.

## Enable GitHub Pages

1. Create the public repository `Qwecitq/qwecitq.github.io`.
2. Push this site to the `main` branch.
3. In the repository settings, open **Pages**.
4. Set the source to **GitHub Actions**, or deploy from the `main` branch root.
5. After the first successful deploy, the site is served at `https://qwecitq.github.io`.

The workflow in `.github/workflows/pages.yml` publishes the repository root whenever `main` is updated.

## Design notes

The visual identity is original: warm alabaster paper, storm-slate type, muted gold, and atmospheric teal, with a streamline moisture-transport graphic and an interactive research-systems diagram.
