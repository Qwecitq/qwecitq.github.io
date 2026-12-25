(function () {
  const root = document.documentElement;
  const themeToggle = document.getElementById("theme-toggle");
  const menuToggle = document.getElementById("menu-toggle");
  const navLinks = document.getElementById("nav-links");
  const header = document.querySelector(".site-header");
  const page = document.body.dataset.page || "home";

  let publications = [];
  let publicationSummary = {};
  let homepageHighlights = { years: [], metric_description: "" };
  let activeFilter = "all";
  let focuses = {};

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    localStorage.setItem("ktq-theme", theme);
    document.dispatchEvent(new Event("themechange"));
  }

  const storedTheme = localStorage.getItem("ktq-theme");
  applyTheme(storedTheme === "dark" || storedTheme === "light" ? storedTheme : "light");

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      applyTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });
  }

  if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
      const open = navLinks.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(open));
    });
    navLinks.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        navLinks.classList.remove("is-open");
        menuToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  function updateHeaderState() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 40);
  }

  updateHeaderState();
  window.addEventListener("scroll", updateHeaderState, { passive: true });

  const currentFile = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  document.querySelectorAll(".nav-links a[data-page]").forEach((link) => {
    const href = (link.getAttribute("href") || "").toLowerCase();
    if (href === currentFile || (currentFile === "" && href === "index.html")) {
      link.setAttribute("aria-current", "page");
    }
  });

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value || "";
  }

  async function loadJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.json();
  }

  function citationValue(pub) {
    const value = pub && (pub.cited_by_count ?? pub.citationCount);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  }

  function doiLink(doi, label) {
    const doiSafe = doi && /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(doi) ? doi : null;
    return doiSafe
      ? `<a class="badge" href="https://doi.org/${doiSafe}" target="_blank" rel="noopener noreferrer">${escapeHtml(label || "DOI")} ${escapeHtml(doiSafe)}</a>`
      : "";
  }

  function renderHeadshot(profile) {
    const portrait = document.getElementById("portrait");
    const monogram = document.getElementById("portrait-monogram");
    if (monogram) monogram.textContent = profile.monogram || "KTQ";
    setText("portrait-caption", profile.location || "");
    const src = profile.headshot;
    if (!portrait || !src) return;

    fetch(src, { method: "HEAD" })
      .then((response) => {
        if (!response.ok) return;
        const img = document.createElement("img");
        img.alt = profile.headshotAlt || profile.name || "Portrait";
        img.src = src;
        img.addEventListener("load", () => {
          portrait.classList.add("has-photo");
          portrait.insertBefore(img, portrait.firstChild);
        });
      })
      .catch(() => {
        portrait.classList.remove("has-photo");
      });
  }

  function renderChrome(profile) {
    document.title = document.body.dataset.title || profile.pageTitle || document.title;
    const description = document.querySelector('meta[name="description"]');
    if (description && profile.metaDescription) description.setAttribute("content", profile.metaDescription);
    setText("brand-name", profile.shortName || profile.name);
    setText("brand-kicker", profile.brandKicker);
    const cv = document.getElementById("nav-cv");
    const footerCv = document.getElementById("footer-cv");
    if (cv && profile.cvPath) cv.href = profile.cvPath;
    if (footerCv && profile.cvPath) footerCv.href = profile.cvPath;
    const footerContact = document.getElementById("footer-contact");
    if (footerContact) {
      footerContact.innerHTML = `
        ${escapeHtml(profile.name)} · <a href="mailto:${escapeHtml(profile.email)}">${escapeHtml(profile.email)}</a><br />
        ORCID <a href="https://orcid.org/${escapeHtml(profile.orcid)}">${escapeHtml(profile.orcid)}</a> ·
        <a href="${escapeHtml(profile.github)}">github.com/Qwecitq</a><br />
        ${escapeHtml(profile.location)}
      `;
    }
    const footerCite = document.getElementById("footer-cite");
    if (footerCite) {
      footerCite.innerHTML = escapeHtml(profile.citeNote || "").replace(
        escapeHtml(profile.orcid),
        `<a href="https://orcid.org/${escapeHtml(profile.orcid)}">${escapeHtml(profile.orcid)}</a>`
      );
    }
  }

  function renderHome(profile, news, media, pubs) {
    setText("hero-kicker", profile.kicker);
    setText("hero-name", `${profile.name}, ${profile.honorific || ""}`.replace(/, $/, ""));
    setText("hero-title", profile.title);
    setText("hero-mission", profile.mission);
    setText("home-tagline", (profile.about && profile.about.heading) || "");
    setText("home-lede", (profile.about && profile.about.lede) || "");

    const actions = document.getElementById("hero-actions");
    if (actions) {
      const links = [
        { href: profile.cvPath, label: "Download CV", primary: true, download: true },
        { href: "publications.html", label: "Publications" },
        { href: profile.orcid ? `https://orcid.org/${profile.orcid}` : "", label: "ORCID", external: true },
        { href: profile.email ? `mailto:${profile.email}` : "", label: "Email" },
      ].filter((item) => item.href);
      actions.innerHTML = links
        .map((item) => {
          const extra = `${item.download ? " download" : ""}${item.external ? ' target="_blank" rel="noopener noreferrer"' : ""}`;
          return `<a class="btn${item.primary ? " btn-primary" : ""}" href="${escapeHtml(item.href)}"${extra}>${escapeHtml(item.label)}</a>`;
        })
        .join("");
    }

    const records = pubs.publications || [];
    const total = (pubs.summary && pubs.summary.total_citations) || 0;
    setText("metric-publications", String(records.length));
    setText("metric-citations", String(total));
    setText("metric-first-author", String(records.filter((pub) => pub.firstAuthor).length));
    const metrics = document.getElementById("hero-metrics");
    if (metrics) metrics.hidden = false;

    const newsList = document.getElementById("home-news");
    if (newsList) {
      newsList.innerHTML = (news.items || [])
        .slice(0, 5)
        .map((item) => newsItemHtml(item))
        .join("");
    }

    const highlights = document.getElementById("home-first-author");
    homepageHighlights = pubs.homepage_first_author_by_year || homepageHighlights;
    if (highlights) {
      highlights.innerHTML = (homepageHighlights.years || [])
        .map((item) => {
          const cites = item.cited_by_count > 0 ? `<span class="badge cite">${item.cited_by_count} ${item.cited_by_count === 1 ? "citation" : "citations"}</span>` : "";
          return `
            <article class="feature-card">
              <p class="kicker">${escapeHtml(String(item.year))}</p>
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.journal || "")}</p>
              <div class="badges">
                <span class="badge gold">Top first-author paper · Score ${escapeHtml(Number(item.relevance_score).toFixed(1))}</span>
                ${doiLink(item.doi, "DOI")}
                ${cites}
              </div>
            </article>`;
        })
        .join("");
    }
    setText("home-metric-note", homepageHighlights.metric_description || "");

    const mediaWrap = document.getElementById("home-media");
    if (mediaWrap) {
      mediaWrap.innerHTML = (media.items || [])
        .slice(0, 3)
        .map((item) => mediaCardHtml(item))
        .join("");
    }

    renderHeadshot(profile);
  }

  function newsItemHtml(item) {
    const title = item.href
      ? `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
      : escapeHtml(item.title);
    return `<li><time>${escapeHtml(item.date || "")}</time><div><strong>${title}</strong>${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ""}</div></li>`;
  }

  function mediaCardHtml(item) {
    const title = item.href
      ? `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
      : escapeHtml(item.title);
    return `
      <article class="media-card">
        <p class="kicker">${escapeHtml(item.outlet || item.type || "Media")}${item.date ? " · " + escapeHtml(item.date) : ""}</p>
        <h3>${title}</h3>
        <p>${escapeHtml(item.summary || "")}</p>
      </article>`;
  }

  function setFocus(focus) {
    const copy = focuses[focus];
    const systemsCopy = document.getElementById("systems-copy");
    if (!copy || !systemsCopy) return;
    document.querySelectorAll(".node").forEach((node) => {
      const on = node.dataset.focus === focus;
      node.classList.toggle("is-active", on);
      node.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll(".question").forEach((question) => {
      question.classList.toggle("is-active", question.dataset.focus === focus);
    });
    systemsCopy.innerHTML = `
      <p class="kicker">Selected focus</p>
      <h3>${escapeHtml(copy.focusTitle || copy.title)}</h3>
      <p>${escapeHtml(copy.focusText || copy.text)}</p>
    `;
  }

  function renderResearch(profile) {
    const about = profile.about || {};
    const research = profile.research || {};
    setText("research-heading", research.heading);
    setText("research-lede", research.lede);
    setText("about-heading", about.heading);
    setText("about-lede", about.lede);
    const prose = document.getElementById("about-prose");
    if (prose) {
      prose.innerHTML = `
        ${(about.paragraphs || []).map((text) => `<p>${escapeHtml(text)}</p>`).join("")}
        <div class="chips">${(about.chips || []).map((chip) => `<span class="chip">${escapeHtml(chip)}</span>`).join("")}</div>
      `;
    }
    const timeline = document.getElementById("about-timeline");
    if (timeline) {
      timeline.innerHTML = (about.trajectory || [])
        .map((item) => `<li><strong>${escapeHtml(item.institution)}</strong><span>${escapeHtml(item.detail)}</span></li>`)
        .join("");
    }
    focuses = {};
    (research.questions || []).forEach((question) => {
      focuses[question.id] = question;
    });
    const questions = document.getElementById("research-questions");
    if (questions) {
      questions.innerHTML = (research.questions || [])
        .map(
          (question) => `
          <article class="question${question.id === research.defaultFocus ? " is-active" : ""}" data-focus="${escapeHtml(question.id)}" id="q-${escapeHtml(question.id)}">
            <div class="num">${escapeHtml(question.number)}</div>
            <h3>${escapeHtml(question.title)}</h3>
            <p>${escapeHtml(question.text)}</p>
          </article>`
        )
        .join("");
    }
    document.querySelectorAll(".node").forEach((node) => {
      const activate = () => setFocus(node.dataset.focus);
      node.addEventListener("click", activate);
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      });
    });
    if (research.defaultFocus) setFocus(research.defaultFocus);
  }

  function formatAuthors(authors) {
    return (authors || [])
      .map((name) => {
        const safe = escapeHtml(name);
        return /Quagraine,\s*K\.\s*T\./i.test(name) || /Twentwewa Quagraine/i.test(name) ? `<strong>${safe}</strong>` : safe;
      })
      .join(", ");
  }

  function matchesQuery(pub, query) {
    if (!query) return true;
    const haystack = [pub.title, pub.journal, pub.doi, pub.preprintDoi, pub.details, ...(pub.authors || [])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  }

  function renderPublications() {
    const pubList = document.getElementById("pub-list");
    const pubCount = document.getElementById("pub-count");
    const searchInput = document.getElementById("pub-search");
    if (!pubList || !pubCount || !searchInput) return;
    const query = searchInput.value.trim().toLowerCase();
    const visible = publications.filter((pub) => {
      const filterOk = activeFilter === "all" || (pub.tags || []).includes(activeFilter);
      return filterOk && matchesQuery(pub, query);
    });
    pubCount.textContent = `${visible.length} ${visible.length === 1 ? "record" : "records"}`;
    if (!visible.length) {
      pubList.innerHTML = `<p class="empty">No publications match this filter.</p>`;
      return;
    }
    pubList.innerHTML = visible
      .map((pub) => {
        const star = pub.corresponding || pub.firstAuthor ? "*" : "";
        const status =
          pub.status === "published"
            ? ""
            : `<span class="badge gold">${escapeHtml(pub.venueNote || String(pub.status || "").replace("-", " "))}</span>`;
        const doiValue = pub.doi || pub.preprintDoi;
        const pdf = pub.oaPdf
          ? `<a class="badge" href="${escapeHtml(pub.oaPdf)}" target="_blank" rel="noopener noreferrer">${/\.pdf(\?|$)/i.test(pub.oaPdf) || /\/pdf(\/|$|\?)/i.test(pub.oaPdf) ? "PDF" : "Open access"}</a>`
          : "";
        const citeCount = citationValue(pub);
        const cites = citeCount > 0 ? `<span class="badge cite">${citeCount} ${citeCount === 1 ? "citation" : "citations"}</span>` : "";
        const details = pub.details ? `, ${escapeHtml(pub.details)}` : "";
        return `
          <article class="pub${pub.highlight ? " is-highlight" : ""}">
            <div class="year-label">${escapeHtml(String(pub.year || ""))}${star}</div>
            <h3>${escapeHtml(pub.title)}</h3>
            <p class="authors">${formatAuthors(pub.authors || [])}</p>
            <p class="venue">${escapeHtml(pub.journal || "")}${details}</p>
            <div class="badges">
              ${pub.firstAuthor ? '<span class="badge gold">First author</span>' : ""}
              ${pub.corresponding ? '<span class="badge gold">Corresponding author</span>' : ""}
              ${status}
              ${doiLink(doiValue, pub.doi ? "DOI" : "Preprint DOI")}
              ${pdf}
              ${cites}
            </div>
          </article>`;
      })
      .join("");
  }

  function renderPublicationsPage(profile, pubs) {
    publications = pubs.publications || [];
    publicationSummary = pubs.summary || {};
    homepageHighlights = pubs.homepage_first_author_by_year || homepageHighlights;
    const heading = (profile.publications && profile.publications.heading) || "Publications";
    const lede = (profile.publications && profile.publications.lede) || "";
    setText("publications-heading", heading);
    setText("publications-lede", lede);
    const summary = document.getElementById("pub-summary");
    if (summary) {
      summary.hidden = false;
      summary.textContent = `${publications.length} records · ${publicationSummary.total_citations || 0} verified citations from OpenAlex works tied to ORCID 0000-0002-6452-1847`;
    }
    setText("metric-description", homepageHighlights.metric_description || "");
    const picks = document.getElementById("metric-picks");
    if (picks) {
      picks.innerHTML = (homepageHighlights.years || [])
        .map((item) => `<li><strong>${escapeHtml(String(item.year))}</strong> — ${escapeHtml(item.title)} · score ${escapeHtml(Number(item.relevance_score).toFixed(1))}</li>`)
        .join("");
    }
    const syncNote = document.getElementById("sync-note");
    if (syncNote && pubs.last_synced) {
      const label = (pubs.sync && pubs.sync.label) || "Synced via ORCID & OpenAlex";
      const synced = new Date(pubs.last_synced);
      const stamp = Number.isNaN(synced.getTime())
        ? pubs.last_synced
        : synced.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      syncNote.hidden = false;
      syncNote.textContent = `${label} · ${stamp}`;
    }
    document.querySelectorAll(".filter").forEach((button) => {
      button.addEventListener("click", () => {
        activeFilter = button.dataset.filter;
        document.querySelectorAll(".filter").forEach((other) => {
          other.setAttribute("aria-pressed", String(other.dataset.filter === activeFilter));
        });
        renderPublications();
      });
    });
    const searchInput = document.getElementById("pub-search");
    if (searchInput) searchInput.addEventListener("input", renderPublications);
    renderPublications();
  }

  function renderItem(item) {
    if (item && typeof item === "object") {
      const text = escapeHtml(item.text || item.role || "");
      return item.href
        ? `<li><a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${text}</a></li>`
        : `<li>${text}</li>`;
    }
    return `<li>${escapeHtml(item)}</li>`;
  }

  function renderTeaching(teaching) {
    setText("teaching-heading", teaching.heading);
    setText("teaching-lede", teaching.lede);
    setText("teaching-philosophy", teaching.philosophy || teaching.lede);
    const target = document.getElementById("teaching-panels");
    if (!target) return;
    target.innerHTML = (teaching.panels || [])
      .filter((panel) => panel.title !== "Open computational practice")
      .map((panel) => `<article class="panel"><h3>${escapeHtml(panel.title)}</h3><ul>${(panel.items || []).map(renderItem).join("")}</ul></article>`)
      .join("");
  }

  function renderTools(tools) {
    setText("tools-heading", tools.heading);
    setText("tools-lede", tools.lede);
    setText("tools-expertise", tools.expertise || "");
    const list = document.getElementById("tools-list");
    if (list) {
      list.innerHTML = (tools.items || [])
        .map((item) => {
          const links = (item.links || [])
            .map((link) => `<a class="badge" href="${escapeHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a>`)
            .join("");
          return `<article class="tool-card"><p class="kicker">${escapeHtml(item.type || "Tool")}</p><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description || "")}</p>${item.meta ? `<p class="meta">${escapeHtml(item.meta)}</p>` : ""}<div class="link-row">${links}</div></article>`;
        })
        .join("");
    }
    const contributed = document.getElementById("tools-contributed");
    if (contributed) {
      contributed.innerHTML = (tools.contributed || [])
        .map((item) => `<article class="tool-card"><p class="kicker">${escapeHtml(String(item.year || ""))}</p><h3><a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.note || "")}</p></article>`)
        .join("");
    }
  }

  function renderService(service) {
    setText("service-heading", service.heading);
    setText("service-lede", service.lede);
    const wrap = document.getElementById("service-groups");
    if (!wrap) return;
    wrap.innerHTML = (service.groups || [])
      .map((group) => {
        const items = (group.items || [])
          .map((item) => {
            const title = item.href
              ? `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.role)}</a>`
              : escapeHtml(item.role);
            return `<article class="talk-card"><h3>${title}</h3><p>${escapeHtml([item.organization, item.dates].filter(Boolean).join(" · "))}</p>${item.detail ? `<p>${escapeHtml(item.detail)}</p>` : ""}</article>`;
          })
          .join("");
        return `<section class="stack"><h2>${escapeHtml(group.title)}</h2>${items}</section>`;
      })
      .join("");
  }

  function renderNewsPage(news, media) {
    setText("news-heading", news.heading || "News, talks, and media");
    const newsList = document.getElementById("news-list");
    if (newsList) newsList.innerHTML = (news.items || []).map(newsItemHtml).join("");
    const mediaList = document.getElementById("media-list");
    if (mediaList) mediaList.innerHTML = (media.items || []).map(mediaCardHtml).join("");
    const talks = document.getElementById("talks-list");
    if (talks) {
      talks.innerHTML = (news.conferences || [])
        .map((item) => {
          const title = item.href
            ? `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
            : escapeHtml(item.title);
          return `<article class="talk-card"><p class="kicker">${escapeHtml(item.date || "")} · ${escapeHtml(item.role || "Talk")}</p><h3>${title}</h3><p>${escapeHtml(item.summary || "")}</p></article>`;
        })
        .join("");
    }
    function activateTab(tab) {
      document.querySelectorAll(".tab").forEach((other) => other.setAttribute("aria-selected", String(other === tab)));
      document.querySelectorAll(".tab-panel").forEach((panel) => {
        panel.hidden = panel.id !== tab.getAttribute("aria-controls");
      });
    }
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => activateTab(tab));
    });
    if (location.hash === "#media") {
      const mediaTab = document.querySelector('.tab[aria-controls="panel-media"]');
      if (mediaTab) activateTab(mediaTab);
    }
  }

  const loaders = {
    home: () => Promise.all([loadJson("data/profile.json"), loadJson("data/news.json"), loadJson("data/media.json"), loadJson("data/publications.json")]),
    research: () => Promise.all([loadJson("data/profile.json")]),
    publications: () => Promise.all([loadJson("data/profile.json"), loadJson("data/publications.json")]),
    teaching: () => Promise.all([loadJson("data/profile.json"), loadJson("data/teaching.json")]),
    tools: () => Promise.all([loadJson("data/profile.json"), loadJson("data/tools.json")]),
    service: () => Promise.all([loadJson("data/profile.json"), loadJson("data/service.json")]),
    news: () => Promise.all([loadJson("data/profile.json"), loadJson("data/news.json"), loadJson("data/media.json")]),
  };

  (loaders[page] || loaders.home)()
    .then((payload) => {
      const profile = payload[0];
      renderChrome(profile);
      if (page === "home") renderHome(profile, payload[1], payload[2], payload[3]);
      if (page === "research") renderResearch(profile);
      if (page === "publications") renderPublicationsPage(profile, payload[1]);
      if (page === "teaching") renderTeaching(payload[1]);
      if (page === "tools") renderTools(payload[1]);
      if (page === "service") renderService(payload[1]);
      if (page === "news") renderNewsPage(payload[1], payload[2]);
    })
    .catch(() => {
      const fallback = document.getElementById("page-error");
      if (fallback) fallback.hidden = false;
    });
})();
