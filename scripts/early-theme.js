(() => {
  "use strict";

  const STORAGE_KEY = "msop_redesign_settings_v1";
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

  function resolveTheme(theme) {
    if (theme === "auto") {
      return colorQuery && colorQuery.matches ? "dark" : "light";
    }
    if (theme === "dark" || theme === "high-contrast") {
      return "dark";
    }
    return "light";
  }

  function syncColorSchemeMeta(settings) {
    let meta = document.querySelector('meta[name="color-scheme"][data-msop-meta="true"]');
    if (!settings.enabled) {
      if (meta) {
        meta.remove();
      }
      return;
    }

    const content = settings.theme === "auto"
      ? "light dark"
      : (settings.theme === "dark" || settings.theme === "high-contrast" ? "dark" : "light");

    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "color-scheme");
      meta.setAttribute("data-msop-meta", "true");
      const target = document.head || document.documentElement;
      target.appendChild(meta);
    }
    if (meta.getAttribute("content") !== content) {
      meta.setAttribute("content", content);
    }
  }

  function applySettings(raw) {
    const settings = sanitizeSettings(raw);
    const root = document.documentElement;
    if (!root) {
      return settings;
    }

    if (!settings.enabled) {
      root.setAttribute("data-msop-enabled", "false");
      root.removeAttribute("data-theme");
      root.removeAttribute("data-resolved-theme");
      root.removeAttribute("data-density");
      root.removeAttribute("data-accent");
      root.removeAttribute("data-font-scale");
      syncColorSchemeMeta(settings);
      return settings;
    }

    root.setAttribute("data-msop-enabled", "true");
    root.setAttribute("data-theme", settings.theme);
    root.setAttribute("data-resolved-theme", resolveTheme(settings.theme));
    root.setAttribute("data-density", settings.density);
    root.setAttribute("data-accent", settings.accent);
    root.setAttribute("data-font-scale", settings.fontScale);
    syncColorSchemeMeta(settings);
    return settings;
  }

  function readLocalMirror() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }
      return sanitizeSettings(JSON.parse(raw));
    } catch (_err) {
      return null;
    }
  }

  function writeLocalMirror(settings) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (_err) {
      // Ignore restricted storage contexts.
    }
  }

  function getExtensionStorage() {
    const api = typeof globalThis.browser !== "undefined" && globalThis.browser.storage
      ? globalThis.browser.storage
      : (typeof globalThis.chrome !== "undefined" && globalThis.chrome.storage ? globalThis.chrome.storage : null);
    return api;
  }

  function readArea(area, key) {
    return new Promise((resolve) => {
      if (!area) {
        resolve(null);
        return;
      }
      try {
        const result = area.get(key, (items) => {
          const runtime = (typeof globalThis.chrome !== "undefined" && globalThis.chrome.runtime) || null;
          if (runtime && runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(items && items[key] ? items[key] : null);
        });
        if (result && typeof result.then === "function") {
          result.then(
            (items) => resolve(items && items[key] ? items[key] : null),
            () => resolve(null)
          );
        }
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function loadFromExtensionStorage() {
    const storage = getExtensionStorage();
    if (!storage) {
      return null;
    }
    const syncData = await readArea(storage.sync, STORAGE_KEY);
    if (syncData) {
      return sanitizeSettings(syncData);
    }
    const localData = await readArea(storage.local, STORAGE_KEY);
    if (localData) {
      return sanitizeSettings(localData);
    }
    return null;
  }

  // Synchronous first-paint application from localStorage mirror (Zero FOUC)
  let currentSettings = applySettings(readLocalMirror() || DEFAULTS);

  // Asynchronous reconciliation with chrome.storage.sync / local
  loadFromExtensionStorage().then((stored) => {
    if (stored) {
      currentSettings = applySettings(stored);
      writeLocalMirror(currentSettings);
    }
  });

  // React immediately when system color scheme changes
  if (colorQuery) {
    const onSchemeChange = () => {
      if (currentSettings.enabled && currentSettings.theme === "auto") {
        applySettings(currentSettings);
      }
    };
    if (typeof colorQuery.addEventListener === "function") {
      colorQuery.addEventListener("change", onSchemeChange);
    } else if (typeof colorQuery.addListener === "function") {
      colorQuery.addListener(onSchemeChange);
    }
  }

  // React immediately when settings change from popup or another tab
  const storageApi = getExtensionStorage();
  if (storageApi && storageApi.onChanged && typeof storageApi.onChanged.addListener === "function") {
    storageApi.onChanged.addListener((changes, areaName) => {
      if ((areaName === "sync" || areaName === "local") && changes[STORAGE_KEY]) {
        const next = changes[STORAGE_KEY].newValue || DEFAULTS;
        currentSettings = applySettings(next);
        writeLocalMirror(currentSettings);
      }
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      try {
        currentSettings = applySettings(JSON.parse(event.newValue));
      } catch (_err) {
        // Ignore malformed cross-tab payloads.
      }
    }
  });
})();
