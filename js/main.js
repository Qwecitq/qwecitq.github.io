(function () {
  const root = document.documentElement;
  const themeToggle = document.getElementById("theme-toggle");
  const menuToggle = document.getElementById("menu-toggle");
  const navLinks = document.getElementById("nav-links");
  const portrait = document.getElementById("portrait");
  const pubList = document.getElementById("pub-list");
  const pubCount = document.getElementById("pub-count");
  const searchInput = document.getElementById("pub-search");
  const filterButtons = Array.from(document.querySelectorAll(".filter"));
  const nodes = Array.from(document.querySelectorAll(".node"));
  const systemsCopy = document.getElementById("systems-copy");
  const syncNote = document.getElementById("sync-note");
  const header = document.querySelector(".site-header");
  const pubSummary = document.getElementById("pub-summary");
  const heroMetrics = document.getElementById("hero-metrics");

  let publications = [];
  let publicationSummary = {};
  let activeFilter = "all";
  let focuses = {};

  function updateHeaderState() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 40);
  }

  updateHeaderState();
  window.addEventListener("scroll", updateHeaderState, { passive: true });

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    localStorage.setItem("ktq-theme", theme);
    document.dispatchEvent(new Event("themechange"));
  }

  const storedTheme = localStorage.getItem("ktq-theme");
  applyTheme(storedTheme === "dark" || storedTheme === "light" ? storedTheme : "light");

  themeToggle.addEventListener("click", () => {
    applyTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });

  menuToggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("is-open");
    menuToggle.setAttribute("aria-expanded", String(open));
  });

  function closeMenu() {
    navLinks.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
  }

  navLinks.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMenu();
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

  function renderHeadshot(profile) {
    const monogram = document.getElementById("portrait-monogram");
    if (monogram) monogram.textContent = profile.monogram || "KTQ";
    setText("portrait-caption", profile.location || "");
    const src = profile.headshot;
    if (!src) return;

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

  function renderProfile(profile) {
    document.title = profile.pageTitle || document.title;
    const description = document.querySelector('meta[name="description"]');
    if (description && profile.metaDescription) description.setAttribute("content", profile.metaDescription);

    setText("brand-name", profile.shortName || profile.name);
    setText("brand-kicker", profile.brandKicker);
    setText("hero-kicker", profile.kicker);
    setText("hero-name", `${profile.name}, ${profile.honorific || ""}`.replace(/, $/, ""));
    setText("hero-title", profile.title);
    setText("hero-mission", profile.mission);

    const actions = document.getElementById("hero-actions");
    const links = [
      { href: profile.cvPath, label: "Download CV", primary: true, download: true },
      { href: profile.orcid ? `https://orcid.org/${profile.orcid}` : "", label: "ORCID", external: true },
      { href: profile.github, label: "GitHub", external: true },
      { href: profile.email ? `mailto:${profile.email}` : "", label: "Email" },
    ].filter((item) => item.href);
    actions.innerHTML = links
      .map((item) => {
        const extra = `${item.download ? " download" : ""}${item.external ? ' target="_blank" rel="noopener noreferrer"' : ""}`;
        return `<a class="btn${item.primary ? " btn-primary" : ""}" href="${escapeHtml(item.href)}"${extra}>${escapeHtml(item.label)}</a>`;
      })
      .join("");

    const cv = document.getElementById("nav-cv");
    const footerCv = document.getElementById("footer-cv");
    if (cv && profile.cvPath) cv.href = profile.cvPath;
    if (footerCv && profile.cvPath) footerCv.href = profile.cvPath;

    const about = profile.about || {};
    setText("about-heading", about.heading);
    setText("about-lede", about.lede);
    document.getElementById("about-prose").innerHTML = `
      ${(about.paragraphs || []).map((text) => `<p>${escapeHtml(text)}</p>`).join("")}
      <div class="chips">${(about.chips || []).map((chip) => `<span class="chip">${escapeHtml(chip)}</span>`).join("")}</div>
    `;
    document.getElementById("about-timeline").innerHTML = (about.trajectory || [])
      .map(
        (item) => `
        <li>
          <strong>${escapeHtml(item.institution)}</strong>
          <span>${escapeHtml(item.detail)}</span>
        </li>`
      )
      .join("");

    const research = profile.research || {};
    setText("research-heading", research.heading);
    setText("research-lede", research.lede);
    focuses = {};
    (research.questions || []).forEach((question) => {
      focuses[question.id] = question;
    });
    document.getElementById("research-questions").innerHTML = (research.questions || [])
      .map(
        (question) => `
        <article class="question${question.id === research.defaultFocus ? " is-active" : ""}" data-focus="${escapeHtml(question.id)}" id="q-${escapeHtml(question.id)}">
          <div class="num">${escapeHtml(question.number)}</div>
          <h3>${escapeHtml(question.title)}</h3>
          <p>${escapeHtml(question.text)}</p>
        </article>`
      )
      .join("");
    if (research.defaultFocus) setFocus(research.defaultFocus);

    const pubs = profile.publications || {};
    setText("publications-heading", pubs.heading);
    setText("publications-lede", pubs.lede);

    document.getElementById("footer-contact").innerHTML = `
      ${escapeHtml(profile.name)} · <a href="mailto:${escapeHtml(profile.email)}">${escapeHtml(profile.email)}</a><br />
      ORCID <a href="https://orcid.org/${escapeHtml(profile.orcid)}">${escapeHtml(profile.orcid)}</a> ·
      <a href="${escapeHtml(profile.github)}">github.com/Qwecitq</a><br />
      ${escapeHtml(profile.location)}
    `;
    document.getElementById("footer-cite").innerHTML = escapeHtml(profile.citeNote || "").replace(
      escapeHtml(profile.orcid),
      `<a href="https://orcid.org/${escapeHtml(profile.orcid)}">${escapeHtml(profile.orcid)}</a>`
    );

    renderHeadshot(profile);
  }

  function renderNews(news) {
    const items = news.items || [];
    const section = document.getElementById("news");
    const navItem = document.getElementById("nav-news");
    if (!items.length) {
      section.hidden = true;
      navItem.hidden = true;
      return;
    }
    section.hidden = false;
    navItem.hidden = false;
    setText("news-heading", news.heading || "Recent news and updates");
    document.getElementById("news-list").innerHTML = items
      .map((item) => {
        const title = item.href
          ? `<a href="${escapeHtml(item.href)}">${escapeHtml(item.title)}</a>`
          : escapeHtml(item.title);
        return `<li><time>${escapeHtml(item.date || "")}</time><div><strong>${title}</strong>${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ""}</div></li>`;
      })
      .join("");
  }

  function renderItem(item) {
    if (item && typeof item === "object") {
      const text = escapeHtml(item.text || "");
      return item.href
        ? `<li><a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${text}</a></li>`
        : `<li>${text}</li>`;
    }
    return `<li>${escapeHtml(item)}</li>`;
  }

  function renderPanels(targetId, panels) {
    document.getElementById(targetId).innerHTML = (panels || [])
      .map(
        (panel) => `
        <article class="panel">
          <h3>${escapeHtml(panel.title)}</h3>
          <ul>${(panel.items || []).map(renderItem).join("")}</ul>
        </article>`
      )
      .join("");
  }

  function renderTeaching(teaching) {
    setText("teaching-heading", teaching.heading);
    setText("teaching-lede", teaching.lede);
    renderPanels("teaching-panels", teaching.panels);
    const tools = teaching.tools || {};
    setText("tools-heading", tools.heading);
    setText("tools-lede", tools.lede);
    renderPanels("tools-panels", tools.panels);
  }

  function citationValue(pub) {
    const value = pub && (pub.cited_by_count ?? pub.citationCount);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  }

  function publicationTotalCitations(pubsPayload) {
    const summary = (pubsPayload && pubsPayload.summary) || publicationSummary || {};
    if (typeof summary.total_citations === "number") return summary.total_citations;
    return (publications || []).reduce((sum, pub) => sum + citationValue(pub), 0);
  }

  function renderCitationSummary(pubsPayload) {
    const total = publicationTotalCitations(pubsPayload);
    const records = (pubsPayload && pubsPayload.publications) || publications;
    const firstAuthor = records.filter((pub) => pub.firstAuthor).length;
    setText("metric-publications", String(records.length));
    setText("metric-citations", String(total));
    setText("metric-first-author", String(firstAuthor));
    if (heroMetrics) heroMetrics.hidden = false;
    if (pubSummary) {
      pubSummary.hidden = false;
      pubSummary.textContent = `${records.length} records · ${total} verified citations from OpenAlex works tied to ORCID 0000-0002-6452-1847`;
    }
  }

  function formatAuthors(authors) {
    return (authors || [])
      .map((name) => {
        const safe = escapeHtml(name);
        return /Quagraine,\s*K\.\s*T\./i.test(name) || /Twentwewa Quagraine/i.test(name)
          ? `<strong>${safe}</strong>`
          : safe;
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
        const doiSafe = doiValue && /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(doiValue) ? doiValue : null;
        const doi = doiSafe
          ? `<a class="badge" href="https://doi.org/${doiSafe}" target="_blank" rel="noopener noreferrer">${pub.doi ? "DOI" : "Preprint DOI"} ${escapeHtml(doiSafe)}</a>`
          : "";
        const pdf = pub.oaPdf
          ? `<a class="badge" href="${escapeHtml(pub.oaPdf)}" target="_blank" rel="noopener noreferrer">${/\.pdf(\?|$)/i.test(pub.oaPdf) || /\/pdf(\/|$|\?)/i.test(pub.oaPdf) ? "PDF" : "Open access"}</a>`
          : "";
        const citeCount = citationValue(pub);
        const cites =
          citeCount > 0
            ? `<span class="badge cite">${escapeHtml(String(citeCount))} ${citeCount === 1 ? "citation" : "citations"}</span>`
            : "";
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
              ${pub.highlight ? '<span class="badge gold">Highlighted</span>' : ""}
              ${status}
              ${doi}
              ${pdf}
              ${cites}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function setFilter(filter) {
    activeFilter = filter;
    filterButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    });
    renderPublications();
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => setFilter(button.dataset.filter));
  });
  searchInput.addEventListener("input", renderPublications);

  function setFocus(focus) {
    const copy = focuses[focus];
    if (!copy) return;
    nodes.forEach((node) => {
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

  nodes.forEach((node) => {
    const activate = () => setFocus(node.dataset.focus);
    node.addEventListener("click", activate);
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
  });

  Promise.all([
    loadJson("data/profile.json"),
    loadJson("data/news.json"),
    loadJson("data/teaching.json"),
    loadJson("data/publications.json"),
  ])
    .then(([profile, news, teaching, pubs]) => {
      renderProfile(profile);
      renderNews(news);
      renderTeaching(teaching);
      publications = pubs.publications || [];
      publicationSummary = pubs.summary || {};
      renderCitationSummary(pubs);
      renderPublications();
      if (pubs.last_synced) {
        const label = (pubs.sync && pubs.sync.label) || "Synced via ORCID & OpenAlex";
        const synced = new Date(pubs.last_synced);
        const stamp = Number.isNaN(synced.getTime())
          ? pubs.last_synced
          : synced.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
        syncNote.hidden = false;
        syncNote.textContent = `${label} · ${stamp}`;
      }
      if (location.hash) {
        const target = document.querySelector(location.hash);
        if (target) target.scrollIntoView();
      }
    })
    .catch(() => {
      pubList.innerHTML = `<p class="empty">Site data could not be loaded.</p>`;
    });
})();
