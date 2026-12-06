(() => {
  "use strict";

  const STORAGE_KEY = "msop_redesign_settings_v1";
  const TOGGLE_ID = "msop-theme-toggle";
  const DEFAULTS = {
    enabled: true,
    theme: "auto",
    density: "comfortable",
    accent: "knutd",
    fontScale: "100"
  };

  const VALID_THEMES = new Set(["auto", "light", "dark", "muted", "high-contrast"]);
  const VALID_DENSITIES = new Set(["compact", "comfortable", "spacious"]);
  const VALID_ACCENTS = new Set(["knutd", "indigo", "teal", "emerald"]);
  const VALID_FONT_SCALES = new Set(["100", "106", "114"]);

  const colorQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: typeof src.enabled === "boolean" ? src.enabled : DEFAULTS.enabled,
      theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULTS.theme,
      density: VALID_DENSITIES.has(src.density) ? src.density : DEFAULTS.density,
      accent: VALID_ACCENTS.has(src.accent) ? src.accent : DEFAULTS.accent,
      fontScale: VALID_FONT_SCALES.has(String(src.fontScale)) ? String(src.fontScale) : DEFAULTS.fontScale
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

  function createIconSvg(isDark) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    if (isDark) {
      // Sun icon (currently dark -> switch to light)
      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "4");
      svg.appendChild(circle);

      const rays = [
        "M12 2v2", "M12 20v2", "M4.93 4.93l1.41 1.41", "M17.66 17.66l1.41 1.41",
        "M2 12h2", "M20 12h2", "M4.93 19.07l1.41-1.41", "M17.66 6.34l1.41-1.41"
      ];
      for (const d of rays) {
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", d);
        svg.appendChild(path);
      }
    } else {
      // Moon icon (currently light -> switch to dark)
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", "M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z");
      svg.appendChild(path);
    }

    return svg;
  }

  function updateToggleButton(button, settings) {
    if (!button) {
      return;
    }
    const dark = isRenderedDark(settings);
    const label = dark ? "Увімкнути світлу тему" : "Увімкнути темну тему";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.replaceChildren(createIconSvg(dark));

    const text = document.createElement("span");
    text.className = "msop-header-toggle__label";
    text.textContent = dark ? "Світла" : "Темна";
    button.appendChild(text);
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

  function findMountTarget() {
    const userNav = document.getElementById("usernavigation");
    if (userNav) {
      const notif = document.getElementById("nav-notification-popover-container");
      return { parent: userNav, before: notif || userNav.firstElementChild };
    }
    const loginPage = document.getElementById("page-login-index");
    if (loginPage) {
      return { parent: document.body, before: null };
    }
    return null;
  }

  function ensureToggle(settings) {
    const existing = document.getElementById(TOGGLE_ID);
    if (!settings.enabled) {
      if (existing) {
        existing.remove();
      }
      return null;
    }

    if (existing) {
      updateToggleButton(existing, settings);
      return existing;
    }

    const mount = findMountTarget();
    if (!mount || !mount.parent) {
      return null;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = TOGGLE_ID;
    btn.className = "msop-header-toggle";
    updateToggleButton(btn, settings);

    btn.addEventListener("click", async () => {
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
      updateToggleButton(btn, nextSettings);
      await saveSettings(nextSettings);
    });

    if (mount.before && mount.before.parentNode === mount.parent) {
      mount.parent.insertBefore(btn, mount.before);
    } else {
      mount.parent.appendChild(btn);
    }
    return btn;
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

    let settings = await loadSettings();
    syncDocumentAttributes(settings);
    ensureToggle(settings);

    const storage = getExtensionStorage();
    if (storage && storage.onChanged && typeof storage.onChanged.addListener === "function") {
      storage.onChanged.addListener((changes, areaName) => {
        if ((areaName === "sync" || areaName === "local") && changes[STORAGE_KEY]) {
          settings = sanitizeSettings(changes[STORAGE_KEY].newValue || DEFAULTS);
          syncDocumentAttributes(settings);
          ensureToggle(settings);
        }
      });
    }

    if (colorQuery) {
      const onSchemeChange = () => {
        if (settings.enabled && settings.theme === "auto") {
          syncDocumentAttributes(settings);
          ensureToggle(settings);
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
