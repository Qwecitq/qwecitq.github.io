#!/usr/bin/env python3
"""Offline checks for identity guards and merge rules."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sync_online_profile as sync  # noqa: E402


class IdentityTests(unittest.TestCase):
    def test_rejects_kwesi_a_only_work(self):
        work = {
            "authorships": [
                {"author": {"display_name": "Kwesi Akumenyi Quagraine", "orcid": "https://orcid.org/0000-0002-7887-6040"}},
                {"author": {"display_name": "Mari R. Tye", "orcid": None}},
            ]
        }
        self.assertFalse(sync.work_belongs_to_kwesi_t(work))

    def test_accepts_kwesi_t_orcid(self):
        work = {
            "authorships": [
                {"author": {"display_name": "Kwesi Twentwewa Quagraine", "orcid": "https://orcid.org/0000-0002-6452-1847"}},
                {"author": {"display_name": "Kwesi Akumenyi Quagraine", "orcid": "https://orcid.org/0000-0002-7887-6040"}},
            ]
        }
        self.assertTrue(sync.work_belongs_to_kwesi_t(work))

    def test_normalize_doi_and_title(self):
        self.assertEqual(sync.normalize_doi("https://doi.org/10.1002/met.70235"), "10.1002/met.70235")
        self.assertEqual(
            sync.normalize_title("Rare Tropical Cyclones: Tropical Cyclone Hidaya"),
            "rare tropical cyclones tropical cyclone hidaya",
        )

    def test_near_duplicate_cv_manuscript_and_preprint(self):
        self.assertTrue(
            sync.titles_near_duplicate(
                "Huge-ensemble AI-weather prediction of the July 2023 North African heatwaves over Algiers, Biskra, and Tunis using SFNO HENS",
                "Huge Ensembles Heatwave Forecasting over North Africa: Case Study of 3 Low-Likelihood, High-Impact Events.",
            )
        )
        self.assertFalse(
            sync.titles_near_duplicate(
                "Performance of CMIP6 HighResMIP on the representation of onset and cessation of seasonal rainfall in southern West Africa",
                "Rainfall Onset, Rainfall Cessation, Agro-Climatic Zones in Ghana, Rainfall in Ghana",
            )
        )


class MergeTests(unittest.TestCase):
    def test_manual_override_preserves_tags(self):
        catalog = [
            {
                "id": "hidaya-2026",
                "title": "Rare tropical cyclones",
                "doi": "10.1002/met.70235",
                "tags": ["first-author"],
                "firstAuthor": True,
            }
        ]
        manual = {
            "publications": [],
            "overrides": [{"doi": "10.1002/met.70235", "tags": ["first-author", "tropical-cyclones-mcs"], "highlight": True}],
        }
        merged = sync.apply_manual(catalog, manual)
        self.assertEqual(merged[0]["tags"], ["first-author", "tropical-cyclones-mcs"])
        self.assertTrue(merged[0]["highlight"])
        self.assertTrue(merged[0]["manual"])

    def test_drops_all_caps_duplicate_author_labels(self):
        authors = sync.clean_authors(
            ["Agyapong, G.", "Poku, L. P.", "GLORIA, A.", "Agyapong, G."]
        )
        self.assertEqual(authors, ["Agyapong, G.", "Poku, L. P."])

    def test_cv_baseline_has_26_records(self):
        cv = sync.load_json(ROOT / "data" / "cv_publications.json")
        self.assertEqual(len(cv["publications"]), 26)

    def test_citation_summary_uses_verified_openalex_counts(self):
        verified = [
            {
                "openalexId": "https://openalex.org/W1",
                "title": "Rare tropical cyclones",
                "status": "published",
                "doi": "10.1002/met.70235",
                "cited_by_count": 12,
            },
            {
                "openalexId": "https://openalex.org/W2",
                "title": "Rare tropical cyclones",
                "status": "preprint",
                "preprintDoi": "10.31223/osf.io/example",
                "cited_by_count": 4,
            },
        ]
        catalog = [
            {"title": "Rare tropical cyclones", "status": "published", "doi": "10.1002/met.70235"},
        ]
        summary = sync.summarize_citations(verified, catalog)
        self.assertEqual(summary["total_citations"], 12)
        self.assertEqual(summary["orcid"], sync.ORCID_T)
        self.assertEqual(summary["excluded_orcid"], sync.ORCID_A)

    def test_first_author_relevance_prefers_cited_journal_article(self):
        journal = {
            "id": "jgr-2025",
            "year": 2025,
            "status": "published",
            "title": "Similarities in meteorological composites",
            "journal": "Journal of Geophysical Research: Atmospheres",
            "doi": "10.1029/2024JD042163",
            "oaPdf": "https://example.org/paper.pdf",
            "firstAuthor": True,
            "cited_by_count": 6,
        }
        preprint = {
            "id": "melt-2025",
            "year": 2025,
            "status": "preprint",
            "title": "MELT index",
            "journal": "Preprint",
            "firstAuthor": True,
            "cited_by_count": 0,
        }
        journal_score = sync.relevance_breakdown(journal, 2026)
        preprint_score = sync.relevance_breakdown(preprint, 2026)
        self.assertGreater(journal_score["relevance_score"], preprint_score["relevance_score"])
        self.assertEqual(journal_score["venue_tier"], "high-impact-earth-climate-journal")
        self.assertAlmostEqual(journal_score["citation_velocity"], 3.0)

    def test_homepage_selects_one_first_author_paper_per_year(self):
        catalog = [
            {
                "id": "coauthor",
                "year": 2025,
                "status": "published",
                "title": "Coauthored paper",
                "journal": "Journal of Geophysical Research: Atmospheres",
                "firstAuthor": False,
                "cited_by_count": 40,
            },
            {
                "id": "jgr-2025",
                "year": 2025,
                "status": "published",
                "title": "Similarities in meteorological composites",
                "journal": "Journal of Geophysical Research: Atmospheres",
                "doi": "10.1029/2024JD042163",
                "firstAuthor": True,
                "cited_by_count": 6,
            },
            {
                "id": "ijc-2025",
                "year": 2025,
                "status": "published",
                "title": "South Indian Ocean high-pressure system",
                "journal": "International Journal of Climatology",
                "doi": "10.1002/joc.70031",
                "firstAuthor": True,
                "cited_by_count": 2,
            },
            {
                "id": "mcs-2026",
                "year": 2026,
                "status": "published",
                "title": "Compound mesoscale convective systems",
                "journal": "Journal of Geophysical Research: Atmospheres",
                "doi": "10.1029/2025JD046151",
                "firstAuthor": True,
                "cited_by_count": 1,
            },
            {
                "id": "hidaya-2026",
                "year": 2026,
                "status": "published",
                "title": "Rare tropical cyclones",
                "journal": "Meteorological Applications",
                "doi": "10.1002/met.70235",
                "firstAuthor": True,
                "cited_by_count": 0,
            },
        ]
        selected = sync.select_homepage_first_author_by_year(catalog, current_year=2026)
        years = [item["year"] for item in selected["years"]]
        self.assertEqual(years, [2026, 2025])
        self.assertEqual(selected["years"][0]["id"], "mcs-2026")
        self.assertEqual(selected["years"][1]["id"], "jgr-2025")
        self.assertTrue(all(item["firstAuthor"] for item in selected["years"]))
        self.assertIn("log1p", selected["metric_description"])

    def test_merge_copies_cited_by_count(self):
        merged = sync.merge_online_into(
            {"title": "Paper", "citationCount": 1},
            {"cited_by_count": 9, "source": "openalex"},
        )
        self.assertEqual(merged["cited_by_count"], 9)
        self.assertEqual(merged["citationCount"], 9)


if __name__ == "__main__":
    unittest.main()
