#!/usr/bin/env python3
"""Sync verified scholarly records for Kwesi T. Quagraine.

The script uses only the Python standard library. It reads the CV baseline and
manual overrides, queries public ORCID, OpenAlex, and Crossref APIs, and writes
the merged catalog to data/publications.json.

Identity rule: a newly discovered work is kept only when authorship is tied to
ORCID 0000-0002-6452-1847. Works that belong only to Kwesi A. Quagraine
(ORCID 0000-0002-7887-6040) are discarded, even if a public profile lists them.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"

ORCID_T = "0000-0002-6452-1847"
ORCID_A = "0000-0002-7887-6040"
USER_AGENT = "QuagraineAcademicSite/1.0 (mailto:ktquagra@purdue.edu; ORCID 0000-0002-6452-1847)"
SKIP_TYPES = {
    "dataset",
    "software",
    "peer-review",
    "erratum",
    "paratext",
    "grant",
    "standard",
    "other",
}
KEEP_TYPES = {"article", "journal-article", "preprint", "review", "book-chapter", "dissertation"}


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def write_json(path: Path, payload: dict) -> None:
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def normalize_doi(value: str | None) -> str | None:
    if not value:
        return None
    doi = str(value).strip()
    doi = re.sub(r"^https?://(dx\.)?doi\.org/", "", doi, flags=re.I)
    doi = doi.strip().lower()
    return doi or None


def normalize_title(value: str | None) -> str:
    text = (value or "").lower()
    text = text.replace("‐", "-").replace("–", "-").replace("—", "-")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


TITLE_STOPWORDS = {
    "about",
    "across",
    "after",
    "among",
    "and",
    "case",
    "from",
    "into",
    "over",
    "study",
    "that",
    "the",
    "their",
    "this",
    "using",
    "with",
}


def significant_tokens(title: str | None) -> set[str]:
    tokens = set()
    for token in normalize_title(title).split():
        if token in TITLE_STOPWORDS or len(token) < 4:
            continue
        if token.endswith("s") and len(token) > 4:
            token = token[:-1]
        if token == "african":
            token = "africa"
        tokens.add(token)
    return tokens


def titles_near_duplicate(left: str | None, right: str | None) -> bool:
    left_tokens = significant_tokens(left)
    right_tokens = significant_tokens(right)
    if not left_tokens or not right_tokens:
        return False
    overlap = left_tokens & right_tokens
    shorter = min(len(left_tokens), len(right_tokens))
    return len(overlap) >= 4 and (len(overlap) / shorter) >= 0.45


def orcid_from(value: str | None) -> str | None:
    if not value:
        return None
    match = re.search(r"(\d{4}-\d{4}-\d{4}-\d{3}[\dX])", str(value), flags=re.I)
    return match.group(1).upper() if match else None


def fetch_json(url: str, retries: int = 3) -> dict:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": USER_AGENT},
    )
    last_error = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_error = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_error}")


def author_label(given: str | None, family: str | None, display: str | None = None) -> str:
    family = (family or "").strip()
    given = (given or "").strip().replace("‐", "-").replace("–", "-").replace("—", "-")
    if family and given:
        initials = " ".join(f"{part[0]}." for part in re.split(r"[\s-]+", given) if part)
        return f"{family}, {initials}".strip()
    if display:
        parts = display.replace(",", " ").split()
        if len(parts) >= 2:
            return author_label(" ".join(parts[:-1]), parts[-1])
        return display
    return family or given or "Unknown"


def is_kwesi_t_name(name: str | None) -> bool:
    text = (name or "").lower()
    if "quagraine" not in text:
        return False
    if "akumenyi" in text or re.search(r"\bk(?:wesi)?\.?\s*a\b", text):
        return False
    return "twentwewa" in text or bool(re.search(r"\bk(?:wesi)?\.?\s*t\b", text))


def authorship_orcids(work: dict) -> set[str]:
    found = set()
    for authorship in work.get("authorships") or []:
        oid = orcid_from((authorship.get("author") or {}).get("orcid"))
        if oid:
            found.add(oid)
    return found


def work_belongs_to_kwesi_t(work: dict) -> bool:
    """Keep a discovered work only when Kwesi T. Quagraine is a confirmed author."""
    orcids = authorship_orcids(work)
    if ORCID_T in orcids:
        for authorship in work.get("authorships") or []:
            author = authorship.get("author") or {}
            if orcid_from(author.get("orcid")) == ORCID_T:
                name = author.get("display_name") or ""
                raw = authorship.get("raw_author_name") or ""
                if "akumenyi" in f"{name} {raw}".lower() and "twentwewa" not in f"{name} {raw}".lower():
                    return False
        return True
    if ORCID_A in orcids and ORCID_T not in orcids:
        return False
    names = []
    for authorship in work.get("authorships") or []:
        author = authorship.get("author") or {}
        names.append(author.get("display_name") or "")
        names.append(authorship.get("raw_author_name") or "")
    return any(is_kwesi_t_name(name) for name in names)


def openalex_pdf(work: dict) -> str | None:
    oa = work.get("open_access") or {}
    for key in ("oa_url",):
        url = oa.get(key)
        if url and str(url).lower().endswith(".pdf"):
            return url
    for location in work.get("locations") or []:
        pdf = location.get("pdf_url")
        if pdf:
            return pdf
    url = oa.get("oa_url")
    return url or None


def openalex_authors(work: dict) -> list[str]:
    labels = []
    seen_orcids = set()
    for authorship in work.get("authorships") or []:
        author = authorship.get("author") or {}
        oid = orcid_from(author.get("orcid"))
        if oid and oid in seen_orcids:
            continue
        if oid:
            seen_orcids.add(oid)
        labels.append(
            author_label(None, None, author.get("display_name") or authorship.get("raw_author_name"))
        )
    return clean_authors(labels) or ["Quagraine, K. T."]


def infer_tags(title: str, first_author: bool) -> list[str]:
    text = (title or "").lower()
    tags = ["first-author"] if first_author else []
    if "atmospheric river" in text:
        tags.append("atmospheric-rivers")
    if any(token in text for token in ("tropical cyclone", "hurricane", "mesoscale convective", "convective")):
        tags.append("tropical-cyclones-mcs")
    if any(token in text for token in ("stratospheric", "aerosol injection", "geoengineering", "climate intervention", "sai")):
        tags.append("climate-intervention")
    if any(token in text for token in ("machine learning", "artificial intelligence", "ai-", "huge ensemble", "weather model")):
        tags.append("ai-modeling")
    return tags


def unique_authors(authors: list[str]) -> list[str]:
    seen = set()
    cleaned = []
    for author in authors:
        key = author.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(author)
    return cleaned


def clean_authors(authors: list[str]) -> list[str]:
    cleaned = unique_authors([author for author in authors if author])
    kept = []
    for author in cleaned:
        family = author.split(",")[0].strip()
        if family.isupper() and len(family) > 2:
            continue
        kept.append(author)
    return kept or cleaned


def record_from_openalex(work: dict) -> dict:
    doi = normalize_doi(work.get("doi"))
    work_type = (work.get("type") or "article").lower()
    status = "preprint" if work_type == "preprint" else "published"
    venue = ((work.get("primary_location") or {}).get("source") or {}).get("display_name")
    authors = openalex_authors(work)
    first = authors[0] if authors else ""
    first_author = is_kwesi_t_name(first) or first.startswith("Quagraine, K. T.")
    tags = infer_tags(work.get("display_name") or "", first_author)
    record = {
        "id": f"oa-{(doi or normalize_title(work.get('display_name'))).replace('/', '-')}",
        "year": work.get("publication_year"),
        "status": status,
        "title": work.get("display_name") or work.get("title"),
        "authors": authors,
        "firstAuthor": first_author,
        "corresponding": False,
        "journal": venue or ("Preprint" if status == "preprint" else "Journal article"),
        "doi": None if status == "preprint" else doi,
        "preprintDoi": doi if status == "preprint" else None,
        "tags": tags,
        "source": "openalex",
        "cv": False,
        "citationCount": work.get("cited_by_count"),
        "cited_by_count": work.get("cited_by_count"),
        "oaPdf": openalex_pdf(work),
        "openalexId": work.get("id"),
    }
    return record


def fetch_orcid_profile() -> dict:
    base = f"https://pub.orcid.org/v3.0/{ORCID_T}"
    return {
        "person": fetch_json(f"{base}/person"),
        "employments": fetch_json(f"{base}/employments"),
        "works": fetch_json(f"{base}/works"),
    }


def orcid_dois(works_payload: dict) -> set[str]:
    dois = set()
    for group in works_payload.get("group") or []:
        for summary in group.get("work-summary") or []:
            for external in ((summary.get("external-ids") or {}).get("external-id") or []):
                if (external.get("external-id-type") or "").lower() == "doi":
                    doi = normalize_doi(external.get("external-id-value"))
                    if doi:
                        dois.add(doi)
    return dois


def fetch_openalex_works() -> list[dict]:
    works = []
    cursor = "*"
    while cursor:
        query = urllib.parse.urlencode(
            {
                "filter": f"author.orcid:https://orcid.org/{ORCID_T}",
                "per-page": 50,
                "cursor": cursor,
                "mailto": "ktquagra@purdue.edu",
            }
        )
        payload = fetch_json(f"https://api.openalex.org/works?{query}")
        works.extend(payload.get("results") or [])
        cursor = (payload.get("meta") or {}).get("next_cursor")
        if not payload.get("results"):
            break
    return works


def fetch_openalex_by_doi(doi: str) -> dict | None:
    try:
        return fetch_json(f"https://api.openalex.org/works/https://doi.org/{doi}")
    except RuntimeError:
        return None


def fetch_crossref(doi: str) -> dict | None:
    try:
        payload = fetch_json(f"https://api.crossref.org/works/{urllib.parse.quote(doi)}")
        return payload.get("message")
    except RuntimeError:
        return None


def enrich_from_crossref(record: dict) -> dict:
    doi = normalize_doi(record.get("doi") or record.get("preprintDoi"))
    if not doi:
        return record
    message = fetch_crossref(doi)
    if not message:
        return record
    if not record.get("year"):
        parts = ((message.get("published") or message.get("issued") or {}).get("date-parts") or [[]])[0]
        if parts:
            record["year"] = parts[0]
    if not record.get("journal") or record.get("journal") in {"Journal article", "Preprint"}:
        container = (message.get("container-title") or [None])[0]
        if container:
            record["journal"] = container
    if message.get("author") and (not record.get("authors") or record.get("source") == "openalex"):
        record["authors"] = clean_authors(
            [
                author_label(author.get("given"), author.get("family"))
                for author in message.get("author") or []
            ]
        )
    return record


def index_records(records: list[dict]) -> tuple[dict, dict]:
    by_doi = {}
    by_title = {}
    for record in records:
        for key in (record.get("doi"), record.get("preprintDoi")):
            doi = normalize_doi(key)
            if doi:
                by_doi[doi] = record
        title = normalize_title(record.get("title"))
        if title:
            by_title[title] = record
    return by_doi, by_title


def find_match(record: dict, by_doi: dict, by_title: dict) -> dict | None:
    for key in (record.get("doi"), record.get("preprintDoi")):
        doi = normalize_doi(key)
        if doi and doi in by_doi:
            return by_doi[doi]
    title = normalize_title(record.get("title"))
    if title and title in by_title:
        return by_title[title]
    return None


def find_near_match(record: dict, catalog: list[dict]) -> dict | None:
    """Match CV manuscripts and published papers whose titles differ from a preprint."""
    title = record.get("title")
    for existing in catalog:
        if titles_near_duplicate(title, existing.get("title")):
            return existing
    return None


def merge_online_into(existing: dict, online: dict) -> dict:
    merged = dict(existing)
    cited = online.get("cited_by_count")
    if cited is None:
        cited = online.get("citationCount")
    if cited is not None:
        merged["citationCount"] = cited
        merged["cited_by_count"] = cited
    if online.get("oaPdf"):
        merged["oaPdf"] = online["oaPdf"]
    if online.get("openalexId"):
        merged["openalexId"] = online["openalexId"]
    if not merged.get("doi") and online.get("doi"):
        merged["doi"] = online["doi"]
        if merged.get("status") in {"accepted", "under-review", "preprint"} and online.get("status") == "published":
            merged["status"] = "published"
            merged["venueNote"] = merged.get("venueNote") or "Updated from a verified published record"
    if not merged.get("preprintDoi") and online.get("preprintDoi"):
        merged["preprintDoi"] = online["preprintDoi"]
    if not merged.get("year") and online.get("year"):
        merged["year"] = online["year"]
    sources = set(merged.get("sources") or [merged.get("source") or "cv"])
    sources.add(online.get("source") or "openalex")
    merged["sources"] = sorted(s for s in sources if s)
    return merged


def apply_manual(catalog: list[dict], manual: dict) -> list[dict]:
    by_doi, by_title = index_records(catalog)
    by_id = {record.get("id"): record for record in catalog if record.get("id")}

    def locate(entry: dict) -> dict | None:
        if entry.get("id") and entry["id"] in by_id:
            return by_id[entry["id"]]
        return find_match(entry, by_doi, by_title)

    for override in manual.get("overrides") or []:
        target = locate(override)
        if not target:
            continue
        for field in (
            "tags",
            "firstAuthor",
            "corresponding",
            "highlight",
            "title",
            "authors",
            "journal",
            "details",
            "status",
            "venueNote",
            "year",
        ):
            if field in override:
                target[field] = override[field]
        target["manual"] = True

    for entry in manual.get("publications") or []:
        target = locate(entry)
        if target:
            preserved_tags = entry.get("tags", target.get("tags"))
            target.update({k: v for k, v in entry.items() if v is not None})
            target["tags"] = preserved_tags
            target["manual"] = True
            target["cv"] = target.get("cv", False)
        else:
            added = dict(entry)
            added["manual"] = True
            added["source"] = "manual"
            added.setdefault("tags", [])
            added.setdefault("authors", [])
            catalog.append(added)
            if added.get("id"):
                by_id[added["id"]] = added
    return catalog


def published_title_keys(records: list[dict]) -> set[str]:
    keys = set()
    for record in records:
        if record.get("status") == "published" or record.get("doi"):
            keys.add(normalize_title(record.get("title")))
    return keys


def sort_records(records: list[dict]) -> list[dict]:
    status_rank = {"published": 0, "accepted": 1, "preprint": 2, "under-review": 3}

    def key(record: dict):
        year = record.get("year") or 0
        return (-int(year), status_rank.get(record.get("status"), 9), record.get("title") or "")

    return sorted(records, key=key)


def citation_count_of(record: dict) -> int | None:
    value = record.get("cited_by_count")
    if value is None:
        value = record.get("citationCount")
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def summarize_citations(verified_online: list[dict], catalog: list[dict]) -> dict:
    """Sum OpenAlex cited_by_count for verified Kwesi T. works, without preprint duplicates."""
    published_titles = published_title_keys(catalog)
    seen = set()
    total = 0
    counted = 0
    for record in verified_online:
        key = record.get("openalexId") or normalize_doi(record.get("doi") or record.get("preprintDoi")) or normalize_title(record.get("title"))
        if not key or key in seen:
            continue
        if record.get("status") == "preprint":
            title_key = normalize_title(record.get("title"))
            near_published = any(
                titles_near_duplicate(record.get("title"), item.get("title"))
                for item in catalog
                if item.get("status") == "published" or item.get("doi")
            )
            if title_key in published_titles or near_published:
                continue
        seen.add(key)
        count = citation_count_of(record)
        if count is None:
            continue
        total += count
        counted += 1
    return {
        "total_citations": total,
        "cited_works": counted,
        "source": "OpenAlex cited_by_count",
        "orcid": ORCID_T,
        "excluded_orcid": ORCID_A,
    }


HIGH_IMPACT_VENUE_TOKENS = (
    "nature",
    "science",
    "journal of geophysical research",
    "geophysical research letters",
    "journal of climate",
    "bulletin of the american meteorological society",
    "environmental research letters",
    "environmental research: climate",
    "environmental research climate",
    "npj climate",
    "weather and climate extremes",
    "international journal of climatology",
    "meteorological applications",
)

METRIC_DESCRIPTION = (
    "For each year with first-author work, the homepage shows the single highest-scoring "
    "Kwesi T. Quagraine first-author paper. The score adds four transparent parts: "
    "normalized citation impact log1p(cited_by_count)/log1p(100); citation velocity "
    "cited_by_count / max(1, current_year - year + 1); a venue tier that ranks high-impact "
    "Earth and climate journals above other peer-reviewed articles, then accepted manuscripts, "
    "then preprints or datasets; and a completeness bonus for a DOI, open-access PDF, and "
    "published or accepted status. Ties break by score, then citations, then title."
)


def is_first_author_record(record: dict) -> bool:
    if record.get("firstAuthor") is True:
        return True
    authors = record.get("authors") or []
    if not authors:
        return False
    first = authors[0]
    return is_kwesi_t_name(first) or str(first).startswith("Quagraine, K. T.")


def venue_tier(record: dict) -> tuple[float, str]:
    status = (record.get("status") or "").lower()
    journal = (record.get("journal") or "").lower()
    if status in {"dataset", "software"} or "zenodo" in journal:
        return 0.15, "dataset-or-software"
    if status == "preprint":
        return 0.35, "preprint"
    if status == "under-review":
        return 0.5, "under-review"
    if status == "accepted":
        return 0.75, "accepted-manuscript"
    if any(token in journal for token in HIGH_IMPACT_VENUE_TOKENS):
        return 1.0, "high-impact-earth-climate-journal"
    if status == "published" or record.get("doi"):
        return 0.7, "peer-reviewed-journal"
    return 0.4, "other"


def relevance_breakdown(record: dict, current_year: int) -> dict:
    cites = citation_count_of(record) or 0
    year = int(record.get("year") or current_year)
    age_years = max(1, current_year - year + 1)
    citation_impact = math.log1p(cites) / math.log1p(100)
    citation_velocity = cites / age_years
    venue_score, venue_label = venue_tier(record)
    completeness = 0.0
    completeness_parts = []
    if record.get("doi") or record.get("preprintDoi"):
        completeness += 0.15
        completeness_parts.append("doi")
    if record.get("oaPdf"):
        completeness += 0.1
        completeness_parts.append("open-access")
    if (record.get("status") or "") in {"published", "accepted"}:
        completeness += 0.1
        completeness_parts.append("published-or-accepted")
    score = citation_impact + citation_velocity + venue_score + completeness
    return {
        "cited_by_count": cites,
        "age_years": age_years,
        "citation_impact": round(citation_impact, 4),
        "citation_velocity": round(citation_velocity, 4),
        "venue_tier": venue_label,
        "venue_score": venue_score,
        "completeness_bonus": round(completeness, 4),
        "completeness_parts": completeness_parts,
        "relevance_score": round(score, 4),
    }


def select_homepage_first_author_by_year(catalog: list[dict], current_year: int | None = None) -> dict:
    year_now = current_year or datetime.now(timezone.utc).year
    grouped: dict[int, list[dict]] = {}
    for record in catalog:
        if not is_first_author_record(record):
            continue
        year = record.get("year")
        if not year:
            continue
        breakdown = relevance_breakdown(record, year_now)
        grouped.setdefault(int(year), []).append(
            {
                "id": record.get("id"),
                "year": int(year),
                "title": record.get("title"),
                "journal": record.get("journal"),
                "status": record.get("status"),
                "doi": record.get("doi") or record.get("preprintDoi"),
                "cited_by_count": breakdown["cited_by_count"],
                "firstAuthor": True,
                "corresponding": bool(record.get("corresponding")),
                "relevance_score": breakdown["relevance_score"],
                "relevance_breakdown": breakdown,
            }
        )

    selected = []
    for year in sorted(grouped, reverse=True):
        ranked = sorted(
            grouped[year],
            key=lambda item: (
                item["relevance_score"],
                item["cited_by_count"],
                item.get("title") or "",
            ),
            reverse=True,
        )
        winner = dict(ranked[0])
        winner["candidates_considered"] = len(ranked)
        selected.append(winner)
    return {
        "metric_description": METRIC_DESCRIPTION,
        "current_year": year_now,
        "years": selected,
    }


def comparable(payload: dict) -> dict:
    clone = json.loads(json.dumps(payload))
    clone.pop("last_synced", None)
    clone.pop("sync", None)
    return clone


def build_catalog(dry_run: bool = False) -> dict:
    cv = load_json(DATA / "cv_publications.json")
    manual = load_json(DATA / "manual_publications.json")
    catalog = []
    for record in cv.get("publications") or []:
        item = dict(record)
        item["cv"] = True
        item["source"] = "cv"
        item["sources"] = ["cv"]
        catalog.append(item)

    orcid_profile = fetch_orcid_profile()
    claimed_dois = orcid_dois(orcid_profile["works"])
    openalex_works = fetch_openalex_works()

    verified_online = []
    rejected = []
    for work in openalex_works:
        work_type = (work.get("type") or "").lower()
        doi = normalize_doi(work.get("doi"))
        venue = (((work.get("primary_location") or {}).get("source") or {}).get("display_name") or "").lower()
        title = work.get("display_name") or ""
        if (
            work_type in SKIP_TYPES
            or (work_type and work_type not in KEEP_TYPES and work_type != "article")
            or (doi or "").startswith("10.5281/zenodo")
            or "zenodo" in venue
            or title.lower().startswith("publisher correction")
        ):
            rejected.append({"doi": doi, "reason": f"skipped-type:{work_type}", "title": work.get("display_name")})
            continue
        if not work_belongs_to_kwesi_t(work):
            rejected.append({"doi": doi, "reason": "orcid-mismatch", "title": work.get("display_name")})
            continue
        verified_online.append(record_from_openalex(work))

    # ORCID can list a DOI that OpenAlex has not yet attached to this ORCID.
    # Confirm those records independently before accepting them.
    known_dois = {normalize_doi(item.get("doi") or item.get("preprintDoi")) for item in verified_online}
    for doi in sorted(claimed_dois):
        if doi in known_dois:
            continue
        work = fetch_openalex_by_doi(doi)
        if not work:
            rejected.append({"doi": doi, "reason": "unconfirmed-orcid-claim"})
            continue
        work_type = (work.get("type") or "").lower()
        venue = (((work.get("primary_location") or {}).get("source") or {}).get("display_name") or "").lower()
        title = work.get("display_name") or ""
        if (
            work_type in SKIP_TYPES
            or (doi or "").startswith("10.5281/zenodo")
            or "zenodo" in venue
            or title.lower().startswith("publisher correction")
        ):
            rejected.append({"doi": doi, "reason": f"skipped-type:{work_type or 'repository'}", "title": title})
            continue
        if not work_belongs_to_kwesi_t(work):
            rejected.append({"doi": doi, "reason": "orcid-claim-not-confirmed", "title": work.get("display_name")})
            continue
        verified_online.append(record_from_openalex(work))

    by_doi, by_title = index_records(catalog)
    published_titles = published_title_keys(catalog)
    added = []
    for online in verified_online:
        match = find_match(online, by_doi, by_title) or find_near_match(online, catalog)
        if match:
            updated = merge_online_into(match, online)
            match.clear()
            match.update(updated)
            continue
        title_key = normalize_title(online.get("title"))
        near_published = any(
            titles_near_duplicate(online.get("title"), record.get("title"))
            for record in catalog
            if record.get("status") == "published" or record.get("doi")
        )
        if online.get("status") == "preprint" and (title_key in published_titles or near_published):
            rejected.append({"doi": online.get("preprintDoi"), "reason": "preprint-of-published", "title": online.get("title")})
            continue
        online = enrich_from_crossref(online)
        catalog.append(online)
        added.append(online.get("title"))
        published_titles = published_title_keys(catalog)
        by_doi, by_title = index_records(catalog)

    catalog = apply_manual(catalog, manual)
    catalog = sort_records(catalog)

    cv_ids = {record["id"] for record in cv.get("publications") or []}
    present_ids = {record.get("id") for record in catalog}
    missing = sorted(cv_ids - present_ids)
    if missing:
        raise RuntimeError(f"CV publications missing after merge: {missing}")

    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    payload = {
        "note": "Merged publications catalog rendered by the site. Edit data/cv_publications.json or data/manual_publications.json, then rerun scripts/sync_online_profile.py.",
        "last_synced": now,
        "sync": {
            "label": "Synced via ORCID & OpenAlex",
            "orcid": ORCID_T,
            "sources": ["ORCID", "OpenAlex", "Crossref"],
            "cvCount": len(cv_ids),
            "recordCount": len(catalog),
        },
        "summary": summarize_citations(verified_online, catalog),
        "homepage_first_author_by_year": select_homepage_first_author_by_year(catalog),
        "publications": catalog,
    }

    report = {
        "added": added,
        "rejected": rejected,
        "recordCount": len(catalog),
        "cvCount": len(cv_ids),
        "orcidClaimedDois": len(claimed_dois),
        "openalexWorks": len(openalex_works),
        "totalCitations": payload["summary"]["total_citations"],
        "homepageFirstAuthorYears": [
            {"year": item["year"], "title": item["title"], "score": item["relevance_score"]}
            for item in payload["homepage_first_author_by_year"]["years"]
        ],
    }
    if dry_run:
        print(json.dumps(report, indent=2))
        return payload

    current_path = DATA / "publications.json"
    if current_path.exists():
        current = load_json(current_path)
        if comparable(current) == comparable(payload):
            payload["last_synced"] = current.get("last_synced") or now
            print("No publication changes detected.")
            write_json(DATA / "sync_report.json", report)
            return payload

    write_json(current_path, payload)
    write_json(DATA / "sync_report.json", report)
    print(f"Wrote {len(catalog)} publications to data/publications.json")
    print(json.dumps({"added": added, "rejected": len(rejected)}, indent=2))
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Fetch and merge without writing publications.json")
    args = parser.parse_args()
    try:
        build_catalog(dry_run=args.dry_run)
    except Exception as exc:  # noqa: BLE001
        print(f"Sync failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
