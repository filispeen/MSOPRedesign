(() => {
  "use strict";

  const STORAGE_KEY = "msop_redesign_settings_v1";
  const COURSES_CACHE_KEY = "msop_redesign_courses_v1";
  const TOGGLE_ID = "msop-theme-toggle";
  const SIDEBAR_BTN_ID = "msop-sidebar-toggle";
  const PALETTE_BTN_ID = "msop-palette-trigger";
  const PALETTE_ID = "msop-palette";
  const QUICK_COURSES_ID = "msop-quick-courses";

  const DEFAULTS = {
    enabled: true,
    theme: "auto",
    density: "comfortable",
    accent: "knutd",
    fontScale: "100",
    sidebarCollapsed: false,
    pinnedCourses: []
  };

  const VALID_THEMES = new Set(["auto", "light", "dark", "muted", "high-contrast"]);
  const VALID_DENSITIES = new Set(["compact", "comfortable", "spacious"]);
  const VALID_ACCENTS = new Set(["knutd", "indigo", "teal", "emerald"]);
  const VALID_FONT_SCALES = new Set(["100", "106", "114"]);

  const QUICK_PAGES = [
    { id: "page-my", title: "Моя домашня сторінка", url: "/my/" },
    { id: "page-courses", title: "Мої курси", url: "/my/courses.php" },
    { id: "page-grades", title: "Огляд оцінок", url: "/grade/report/overview/index.php" },
    { id: "page-calendar", title: "Календар подій", url: "/calendar/view.php?view=month" },
    { id: "page-messages", title: "Повідомлення", url: "/message/index.php" },
    { id: "page-files", title: "Особисті файли", url: "/user/files.php" },
    { id: "page-profile", title: "Профіль користувача", url: "/user/profile.php" }
  ];

  const colorQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  let currentSettings = { ...DEFAULTS };
  let activeIndex = 0;
  let univerPlaceholder = null;

  function sanitizePinnedCourses(rawList) {
    if (!Array.isArray(rawList)) {
      return [];
    }
    const clean = [];
    const seen = new Set();
    for (const item of rawList) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const id = String(item.id || "").trim();
      const title = String(item.title || "").trim();
      const url = String(item.url || "").trim();
      if (!id || !title || !url || seen.has(id)) {
        continue;
      }
      if (!url.startsWith("https://msnp.knutd.edu.ua/") && !url.startsWith("/")) {
        continue;
      }
      seen.add(id);
      clean.push({ id, title: title.slice(0, 140), url });
      if (clean.length >= 12) {
        break;
      }
    }
    return clean;
  }

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: typeof src.enabled === "boolean" ? src.enabled : DEFAULTS.enabled,
      theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULTS.theme,
      density: VALID_DENSITIES.has(src.density) ? src.density : DEFAULTS.density,
      accent: VALID_ACCENTS.has(src.accent) ? src.accent : DEFAULTS.accent,
      fontScale: VALID_FONT_SCALES.has(String(src.fontScale)) ? String(src.fontScale) : DEFAULTS.fontScale,
      sidebarCollapsed: typeof src.sidebarCollapsed === "boolean" ? src.sidebarCollapsed : DEFAULTS.sidebarCollapsed,
      pinnedCourses: sanitizePinnedCourses(src.pinnedCourses)
    };
  }

  function getExtensionStorage() {
    return typeof globalThis.browser !== "undefined" && globalThis.browser.storage
      ? globalThis.browser.storage
      : (typeof globalThis.chrome !== "undefined" && globalThis.chrome.storage ? globalThis.chrome.storage : null);
  }

  function readArea(area) {
    return new Promise((resolve) => {
      if (!area) {
        resolve(null);
        return;
      }
      try {
        const res = area.get(STORAGE_KEY, (items) => {
          const runtime = (typeof globalThis.chrome !== "undefined" && globalThis.chrome.runtime) || null;
          if (runtime && runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(items && items[STORAGE_KEY] ? items[STORAGE_KEY] : null);
        });
        if (res && typeof res.then === "function") {
          res.then(
            (items) => resolve(items && items[STORAGE_KEY] ? items[STORAGE_KEY] : null),
            () => resolve(null)
          );
        }
      } catch (_err) {
        resolve(null);
      }
    });
  }

  function writeArea(area, payload) {
    return new Promise((resolve) => {
      if (!area) {
        resolve(false);
        return;
      }
      try {
        const res = area.set({ [STORAGE_KEY]: payload }, () => {
          const runtime = (typeof globalThis.chrome !== "undefined" && globalThis.chrome.runtime) || null;
          resolve(!(runtime && runtime.lastError));
        });
        if (res && typeof res.then === "function") {
          res.then(() => resolve(true), () => resolve(false));
        }
      } catch (_err) {
        resolve(false);
      }
    });
  }

  async function loadSettings() {
    const storage = getExtensionStorage();
    if (storage) {
      const syncData = await readArea(storage.sync);
      if (syncData) {
        return sanitizeSettings(syncData);
      }
      const localData = await readArea(storage.local);
      if (localData) {
        return sanitizeSettings(localData);
      }
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return sanitizeSettings(JSON.parse(raw));
      }
    } catch (_err) {
      // Ignore storage failures.
    }
    return { ...DEFAULTS };
  }

  async function saveSettings(settings) {
    const clean = sanitizeSettings(settings);
    currentSettings = clean;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (_err) {
      // Ignore restricted localStorage.
    }
    const storage = getExtensionStorage();
    if (storage) {
      const synced = await writeArea(storage.sync, clean);
      if (!synced) {
        await writeArea(storage.local, clean);
      }
    }
    return clean;
  }

  function isRenderedDark(settings) {
    if (settings.theme === "dark" || settings.theme === "high-contrast") {
      return true;
    }
    if (settings.theme === "auto") {
      return Boolean(colorQuery && colorQuery.matches);
    }
    return false;
  }

  function syncDocumentAttributes(settings) {
    const root = document.documentElement;
    if (!settings.enabled) {
      root.setAttribute("data-msop-enabled", "false");
      root.removeAttribute("data-theme");
      root.removeAttribute("data-resolved-theme");
      root.removeAttribute("data-density");
      root.removeAttribute("data-accent");
      root.removeAttribute("data-font-scale");
      root.removeAttribute("data-sidebar");
      const meta = document.querySelector('meta[name="color-scheme"][data-msop-meta="true"]');
      if (meta) {
        meta.remove();
      }
      return;
    }

    const resolved = isRenderedDark(settings) ? "dark" : "light";
    root.setAttribute("data-msop-enabled", "true");
    root.setAttribute("data-theme", settings.theme);
    root.setAttribute("data-resolved-theme", resolved);
    root.setAttribute("data-density", settings.density);
    root.setAttribute("data-accent", settings.accent);
    root.setAttribute("data-font-scale", settings.fontScale);
    root.setAttribute("data-sidebar", settings.sidebarCollapsed ? "collapsed" : "expanded");

    const content = settings.theme === "auto"
      ? "light dark"
      : (settings.theme === "dark" || settings.theme === "high-contrast" ? "dark" : "light");
    let meta = document.querySelector('meta[name="color-scheme"][data-msop-meta="true"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "color-scheme");
      meta.setAttribute("data-msop-meta", "true");
      (document.head || root).appendChild(meta);
    }
    meta.setAttribute("content", content);
  }

  /* ========================================================================
     SVG Icons
     ======================================================================== */
  function createSvg(paths, viewBox = "0 0 24 24") {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    for (const item of paths) {
      const el = document.createElementNS(ns, item.tag);
      for (const [k, v] of Object.entries(item.attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createThemeIcon(isDark) {
    if (isDark) {
      return createSvg([
        { tag: "circle", attrs: { cx: "12", cy: "12", r: "4" } },
        { tag: "path", attrs: { d: "M12 2v2" } },
        { tag: "path", attrs: { d: "M12 20v2" } },
        { tag: "path", attrs: { d: "M4.93 4.93l1.41 1.41" } },
        { tag: "path", attrs: { d: "M17.66 17.66l1.41 1.41" } },
        { tag: "path", attrs: { d: "M2 12h2" } },
        { tag: "path", attrs: { d: "M20 12h2" } },
        { tag: "path", attrs: { d: "M4.93 19.07l1.41-1.41" } },
        { tag: "path", attrs: { d: "M17.66 6.34l1.41-1.41" } }
      ]);
    }
    return createSvg([
      { tag: "path", attrs: { d: "M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" } }
    ]);
  }

  function createSearchIcon() {
    return createSvg([
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "path", attrs: { d: "M21 21l-4.35-4.35" } }
    ]);
  }

  function createSidebarIcon() {
    return createSvg([
      { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "16", rx: "2" } },
      { tag: "path", attrs: { d: "M9 4v16" } }
    ]);
  }

  /* ========================================================================
     Course Harvesting & Pinning
     ======================================================================== */
  function harvestCourses() {
    const map = new Map();
    try {
      const cached = JSON.parse(window.localStorage.getItem(COURSES_CACHE_KEY) || "[]");
      if (Array.isArray(cached)) {
        for (const c of cached) {
          if (c && c.id && c.title && c.url) {
            map.set(String(c.id), { id: String(c.id), title: String(c.title), url: String(c.url) });
          }
        }
      }
    } catch (_err) {
      // Ignore storage errors.
    }

    const selectors = [
      '.block_navigation a[href*="/course/view.php?id="]',
      '.coursebox a[href*="/course/view.php?id="]',
      '.dashboard-card a[href*="/course/view.php?id="]',
      '.block_recentlyaccessedcourses a[href*="/course/view.php?id="]'
    ];
    for (const sel of selectors) {
      for (const link of document.querySelectorAll(sel)) {
        const href = link.getAttribute("href");
        if (!href) {
          continue;
        }
        const match = href.match(/\/course\/view\.php\?id=(\d+)/);
        if (!match) {
          continue;
        }
        const id = match[1];
        const title = (link.getAttribute("title") || link.textContent || "").trim().replace(/\s+/g, " ");
        if (!title || title.length < 2) {
          continue;
        }
        map.set(id, { id, title: title.slice(0, 140), url: href });
      }
    }

    const list = Array.from(map.values()).slice(0, 40);
    try {
      window.localStorage.setItem(COURSES_CACHE_KEY, JSON.stringify(list));
    } catch (_err) {
      // Ignore storage errors.
    }
    return list;
  }

  function isPinned(courseId, settings) {
    return settings.pinnedCourses.some((c) => c.id === String(courseId));
  }

  async function togglePinCourse(course) {
    const latest = await loadSettings();
    const exists = isPinned(course.id, latest);
    const nextPinned = exists
      ? latest.pinnedCourses.filter((c) => c.id !== course.id)
      : [course, ...latest.pinnedCourses].slice(0, 12);
    const next = await saveSettings({ ...latest, pinnedCourses: nextPinned });
    renderQuickCourses(next);
    renderPaletteResults();
  }

  /* ========================================================================
     App Shell Integration: #univer_link, Sidebar Toggle, Theme Toggle, Palette
     ======================================================================== */
  function syncUniverLink(enabled) {
    const link = document.getElementById("univer_link");
    if (!link || document.getElementById("page-login-index")) {
      return;
    }

    const navList = document.querySelector("nav.fixed-top.navbar ul.navbar-nav");
    if (!navList) {
      return;
    }

    if (enabled) {
      if (link.closest(".msop-univer-nav-item")) {
        return;
      }
      if (!univerPlaceholder && link.parentNode) {
        univerPlaceholder = { parent: link.parentNode, next: link.nextSibling };
      }
      const li = document.createElement("li");
      li.className = "nav-item msop-univer-nav-item";
      li.appendChild(link);
      navList.insertBefore(li, navList.firstElementChild);
    } else {
      const wrapper = link.closest(".msop-univer-nav-item");
      if (wrapper) {
        if (univerPlaceholder && univerPlaceholder.parent) {
          univerPlaceholder.parent.insertBefore(link, univerPlaceholder.next);
        }
        wrapper.remove();
      }
    }
  }

  function hasCollapsibleSidebar() {
    if (document.getElementById("page-mod-quiz-attempt") || document.getElementById("page-mod-quiz-review")) {
      return false;
    }
    return Boolean(document.querySelector(".columnleft.has-blocks, .columnright.has-blocks"));
  }

  function updateToggleButton(button, settings) {
    if (!button) {
      return;
    }
    const dark = isRenderedDark(settings);
    const label = dark ? "Увімкнути світлу тему" : "Увімкнути темну тему";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.replaceChildren(createThemeIcon(dark));

    const text = document.createElement("span");
    text.className = "msop-header-toggle__label";
    text.textContent = dark ? "Світла" : "Темна";
    button.appendChild(text);
  }

  function updateSidebarButton(button, settings) {
    if (!button) {
      return;
    }
    const collapsed = Boolean(settings.sidebarCollapsed);
    const label = collapsed ? "Показати бічну панель" : "Сховати бічну панель";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-pressed", String(collapsed));
    button.replaceChildren(createSidebarIcon());
  }

  function findMountTarget() {
    const userNav = document.getElementById("usernavigation");
    if (userNav) {
      const notif = document.getElementById("nav-notification-popover-container");
      return { parent: userNav, before: notif || userNav.firstElementChild, isLogin: false };
    }
    const loginPage = document.getElementById("page-login-index");
    if (loginPage) {
      return { parent: document.body, before: null, isLogin: true };
    }
    return null;
  }

  function ensureHeaderControls(settings) {
    const mount = findMountTarget();
    const ids = [TOGGLE_ID, SIDEBAR_BTN_ID, PALETTE_BTN_ID];

    if (!settings.enabled || !mount || !mount.parent) {
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) {
          el.remove();
        }
      }
      return;
    }

    const insertBeforeMount = (el) => {
      if (mount.before && mount.before.parentNode === mount.parent) {
        mount.parent.insertBefore(el, mount.before);
      } else {
        mount.parent.appendChild(el);
      }
    };

    if (!mount.isLogin) {
      let paletteBtn = document.getElementById(PALETTE_BTN_ID);
      if (!paletteBtn) {
        paletteBtn = document.createElement("button");
        paletteBtn.type = "button";
        paletteBtn.id = PALETTE_BTN_ID;
        paletteBtn.className = "msop-nav-btn";
        paletteBtn.setAttribute("aria-label", "Швидкий перехід (Ctrl+K)");
        paletteBtn.setAttribute("title", "Швидкий перехід (Ctrl+K)");
        paletteBtn.appendChild(createSearchIcon());

        const labelSpan = document.createElement("span");
        labelSpan.textContent = "Пошук";
        paletteBtn.appendChild(labelSpan);

        const kbd = document.createElement("kbd");
        kbd.className = "msop-kbd";
        kbd.textContent = "Ctrl+K";
        paletteBtn.appendChild(kbd);

        paletteBtn.addEventListener("click", () => openPalette());
        insertBeforeMount(paletteBtn);
      }

      if (hasCollapsibleSidebar()) {
        let sidebarBtn = document.getElementById(SIDEBAR_BTN_ID);
        if (!sidebarBtn) {
          sidebarBtn = document.createElement("button");
          sidebarBtn.type = "button";
          sidebarBtn.id = SIDEBAR_BTN_ID;
          sidebarBtn.className = "msop-nav-btn";
          sidebarBtn.addEventListener("click", async () => {
            const latest = await loadSettings();
            const next = { ...latest, sidebarCollapsed: !latest.sidebarCollapsed };
            syncDocumentAttributes(next);
            updateSidebarButton(sidebarBtn, next);
            await saveSettings(next);
          });
          insertBeforeMount(sidebarBtn);
        }
        updateSidebarButton(sidebarBtn, settings);
      }
    }

    let toggleBtn = document.getElementById(TOGGLE_ID);
    if (!toggleBtn) {
      toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.id = TOGGLE_ID;
      toggleBtn.className = "msop-header-toggle";
      toggleBtn.addEventListener("click", async () => {
        const latest = await loadSettings();
        const currentlyDark = isRenderedDark(latest);
        const targetTheme = currentlyDark ? "light" : "dark";
        const systemDark = Boolean(colorQuery && colorQuery.matches);
        const matchesSystem = (targetTheme === "dark") === systemDark;
        const nextSettings = {
          ...latest,
          theme: matchesSystem ? "auto" : targetTheme
        };
        syncDocumentAttributes(nextSettings);
        updateToggleButton(toggleBtn, nextSettings);
        await saveSettings(nextSettings);
      });
      insertBeforeMount(toggleBtn);
    }
    updateToggleButton(toggleBtn, settings);
  }

  /* ========================================================================
     Quick Courses Strip on Dashboard (/my/)
     ======================================================================== */
  function renderQuickCourses(settings) {
    const existing = document.getElementById(QUICK_COURSES_ID);
    const isDashboard = Boolean(document.getElementById("page-my-index")) &&
      !document.body.classList.contains("page-mycourses");
    const blockRegion = document.getElementById("block-region-content");

    if (!settings.enabled || !isDashboard || !blockRegion) {
      if (existing) {
        existing.remove();
      }
      return;
    }

    const harvested = harvestCourses();
    const pinnedIds = new Set(settings.pinnedCourses.map((c) => c.id));
    const ordered = [
      ...settings.pinnedCourses,
      ...harvested.filter((c) => !pinnedIds.has(c.id))
    ].slice(0, 6);

    if (ordered.length === 0) {
      if (existing) {
        existing.remove();
      }
      return;
    }

    const section = existing || document.createElement("section");
    section.id = QUICK_COURSES_ID;
    section.className = "msop-quick-courses";
    section.setAttribute("aria-label", "Швидкий доступ до курсів");

    const head = document.createElement("div");
    head.className = "msop-quick-courses__head";

    const heading = document.createElement("h2");
    heading.className = "msop-quick-courses__title";
    heading.textContent = settings.pinnedCourses.length > 0 ? "Закріплені курси" : "Швидкий доступ";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "msop-quick-courses__all";
    allBtn.textContent = "Усі курси ";
    const kbd = document.createElement("kbd");
    kbd.className = "msop-kbd";
    kbd.textContent = "Ctrl+K";
    allBtn.appendChild(kbd);
    allBtn.addEventListener("click", () => openPalette());

    head.append(heading, allBtn);

    const grid = document.createElement("div");
    grid.className = "msop-quick-courses__grid";

    for (const course of ordered) {
      const card = document.createElement("div");
      card.className = "msop-quick-course";

      const link = document.createElement("a");
      link.className = "msop-quick-course__link";
      link.href = course.url;
      link.textContent = course.title;

      const pinned = pinnedIds.has(course.id);
      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "msop-quick-course__pin";
      pinBtn.setAttribute("aria-pressed", String(pinned));
      pinBtn.setAttribute("aria-label", pinned ? `Відкріпити ${course.title}` : `Закріпити ${course.title}`);
      pinBtn.setAttribute("title", pinned ? "Відкріпити" : "Закріпити");
      pinBtn.textContent = pinned ? "★" : "☆";
      pinBtn.addEventListener("click", () => togglePinCourse(course));

      card.append(link, pinBtn);
      grid.appendChild(card);
    }

    section.replaceChildren(head, grid);
    if (!existing) {
      blockRegion.parentNode.insertBefore(section, blockRegion);
    }
  }

  /* ========================================================================
     Command Palette (<dialog id="msop-palette">)
     ======================================================================== */
  function buildPaletteDialog() {
    let dialog = document.getElementById(PALETTE_ID);
    if (dialog) {
      return dialog;
    }

    dialog = document.createElement("dialog");
    dialog.id = PALETTE_ID;
    dialog.className = "msop-palette";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-labelledby", "msop-palette-title");

    const title = document.createElement("h2");
    title.id = "msop-palette-title";
    title.className = "visually-hidden";
    title.textContent = "Швидкий перехід по курсах і сторінках";

    const header = document.createElement("div");
    header.className = "msop-palette__header";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.id = "msop-palette-search";
    searchInput.className = "form-control msop-palette__search";
    searchInput.placeholder = "Пошук курсу або розділу...";
    searchInput.setAttribute("role", "searchbox");
    searchInput.setAttribute("enterkeyhint", "search");
    searchInput.setAttribute("aria-label", "Пошук курсу або розділу");
    searchInput.setAttribute("autofocus", "");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "msop-palette__close";
    closeBtn.textContent = "Esc";
    closeBtn.setAttribute("aria-label", "Закрити пошук");
    closeBtn.addEventListener("click", () => dialog.close());

    header.append(searchInput, closeBtn);

    const list = document.createElement("ul");
    list.id = "msop-palette-list";
    list.className = "msop-palette__list";

    const footer = document.createElement("div");
    footer.className = "msop-palette__footer";
    const hintNav = document.createElement("span");
    hintNav.textContent = "Стрілки вгору та вниз для вибору, Enter для переходу";
    const hintClose = document.createElement("span");
    hintClose.textContent = "Esc щоб закрити";
    footer.append(hintNav, hintClose);

    dialog.append(title, header, list, footer);
    document.body.appendChild(dialog);

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
      });
    }

    searchInput.addEventListener("input", () => {
      activeIndex = 0;
      renderPaletteResults();
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.isComposing) {
        return;
      }
      const rows = list.querySelectorAll(".msop-palette__row");
      if (rows.length === 0) {
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        activeIndex = (activeIndex + 1) % rows.length;
        updateActivePaletteRow(rows);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeIndex = (activeIndex - 1 + rows.length) % rows.length;
        updateActivePaletteRow(rows);
      } else if (e.key === "Enter") {
        const activeLink = rows[activeIndex] && rows[activeIndex].querySelector(".msop-palette__link");
        if (activeLink) {
          e.preventDefault();
          dialog.close();
          window.location.assign(activeLink.href);
        }
      }
    });

    return dialog;
  }

  function updateActivePaletteRow(rows) {
    rows.forEach((row, idx) => {
      const isCurrent = idx === activeIndex;
      row.classList.toggle("is-active", isCurrent);
      if (isCurrent) {
        row.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function renderPaletteResults() {
    const list = document.getElementById("msop-palette-list");
    const searchInput = document.getElementById("msop-palette-search");
    if (!list || !searchInput) {
      return;
    }

    const q = searchInput.value.trim().toLowerCase();
    const harvested = harvestCourses();
    const pinnedIds = new Set(currentSettings.pinnedCourses.map((c) => c.id));
    const allCourses = [
      ...currentSettings.pinnedCourses,
      ...harvested.filter((c) => !pinnedIds.has(c.id))
    ];

    const matchedCourses = allCourses.filter((c) => !q || c.title.toLowerCase().includes(q));
    const matchedPages = QUICK_PAGES.filter((p) => !q || p.title.toLowerCase().includes(q));

    list.replaceChildren();

    const appendGroup = (headingText, items, canPin) => {
      if (items.length === 0) {
        return;
      }
      const groupLi = document.createElement("li");
      groupLi.className = "msop-palette__group";
      groupLi.textContent = headingText;
      list.appendChild(groupLi);

      for (const item of items) {
        const row = document.createElement("li");
        row.className = "msop-palette__row";

        const link = document.createElement("a");
        link.className = "msop-palette__link";
        link.href = item.url;
        link.textContent = item.title;
        link.addEventListener("click", () => {
          const dlg = document.getElementById(PALETTE_ID);
          if (dlg && dlg.open) {
            dlg.close();
          }
        });
        row.appendChild(link);

        if (canPin) {
          const pinned = pinnedIds.has(item.id);
          const pinBtn = document.createElement("button");
          pinBtn.type = "button";
          pinBtn.className = "msop-palette__pin";
          pinBtn.setAttribute("aria-pressed", String(pinned));
          pinBtn.setAttribute("aria-label", pinned ? `Відкріпити ${item.title}` : `Закріпити ${item.title}`);
          pinBtn.textContent = pinned ? "★" : "☆";
          pinBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            togglePinCourse(item);
          });
          row.appendChild(pinBtn);
        }

        list.appendChild(row);
      }
    };

    const pinnedMatches = matchedCourses.filter((c) => pinnedIds.has(c.id));
    const otherMatches = matchedCourses.filter((c) => !pinnedIds.has(c.id));

    appendGroup("Закріплені курси", pinnedMatches, true);
    appendGroup("Курси", otherMatches, true);
    appendGroup("Розділи платформи", matchedPages, false);

    const rows = list.querySelectorAll(".msop-palette__row");
    if (rows.length === 0) {
      const empty = document.createElement("li");
      empty.className = "msop-palette__empty";
      empty.textContent = "Нічого не знайдено за вашим запитом";
      list.appendChild(empty);
      return;
    }

    if (activeIndex >= rows.length) {
      activeIndex = 0;
    }
    updateActivePaletteRow(rows);
  }

  function openPalette() {
    if (!currentSettings.enabled || document.getElementById("page-login-index")) {
      return;
    }
    const dialog = buildPaletteDialog();
    const searchInput = document.getElementById("msop-palette-search");
    if (searchInput) {
      searchInput.value = "";
    }
    activeIndex = 0;
    renderPaletteResults();
    if (!dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    }
    if (searchInput) {
      searchInput.focus();
    }
  }

  function applyRuntimeUi(settings) {
    currentSettings = settings;
    syncDocumentAttributes(settings);
    syncUniverLink(settings.enabled);
    ensureHeaderControls(settings);
    renderQuickCourses(settings);
    if (!settings.enabled) {
      const dlg = document.getElementById(PALETTE_ID);
      if (dlg && dlg.open) {
        dlg.close();
      }
    }
  }

  async function init() {
    const isMoodle = Boolean(
      document.getElementById("page-wrapper") ||
      document.getElementById("usernavigation") ||
      document.getElementById("page-login-index")
    );
    if (!isMoodle) {
      return;
    }

    const initial = await loadSettings();
    applyRuntimeUi(initial);

    document.addEventListener("keydown", (e) => {
      if (e.isComposing) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        if (!currentSettings.enabled || document.getElementById("page-login-index")) {
          return;
        }
        e.preventDefault();
        const dlg = document.getElementById(PALETTE_ID);
        if (dlg && dlg.open) {
          dlg.close();
        } else {
          openPalette();
        }
      }
    });

    const storage = getExtensionStorage();
    if (storage && storage.onChanged && typeof storage.onChanged.addListener === "function") {
      storage.onChanged.addListener((changes, areaName) => {
        if ((areaName === "sync" || areaName === "local") && changes[STORAGE_KEY]) {
          const next = sanitizeSettings(changes[STORAGE_KEY].newValue || DEFAULTS);
          applyRuntimeUi(next);
        }
      });
    }

    if (colorQuery) {
      const onSchemeChange = () => {
        if (currentSettings.enabled && currentSettings.theme === "auto") {
          applyRuntimeUi(currentSettings);
        }
      };
      if (typeof colorQuery.addEventListener === "function") {
        colorQuery.addEventListener("change", onSchemeChange);
      } else if (typeof colorQuery.addListener === "function") {
        colorQuery.addListener(onSchemeChange);
      }
    }
  }

  init();
})();
