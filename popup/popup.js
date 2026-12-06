(() => {
  "use strict";

  const STORAGE_KEY = "msop_redesign_settings_v1";
  const DEFAULTS = {
    enabled: true,
    theme: "auto",
    density: "comfortable",
    accent: "knutd",
    fontScale: "100",
    sidebarCollapsed: false,
    pinnedCourses: []
  };

  let preservedSettings = { ...DEFAULTS };

  const VALID_THEMES = new Set(["auto", "light", "dark", "muted", "high-contrast"]);
  const VALID_DENSITIES = new Set(["compact", "comfortable", "spacious"]);
  const VALID_ACCENTS = new Set(["knutd", "indigo", "teal", "emerald"]);
  const VALID_FONT_SCALES = new Set(["100", "106", "114"]);

  const colorQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  const form = document.getElementById("msop-form");
  const enabledInput = document.getElementById("msop-enabled");
  const autoLabel = document.getElementById("msop-auto-label");
  const resetBtn = document.getElementById("msop-reset");
  const statusEl = document.getElementById("msop-status");

  if (!("switch" in HTMLInputElement.prototype)) {
    document.documentElement.setAttribute("data-switch-fallback", "true");
    enabledInput.setAttribute("role", "switch");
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
      pinnedCourses: Array.isArray(src.pinnedCourses) ? src.pinnedCourses : DEFAULTS.pinnedCourses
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
      // Ignore storage access errors.
    }
    return { ...DEFAULTS };
  }

  async function saveSettings(settings) {
    const clean = sanitizeSettings(settings);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (_err) {
      // Ignore storage access errors.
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

  function resolveTheme(theme) {
    if (theme === "auto") {
      return colorQuery && colorQuery.matches ? "dark" : "light";
    }
    if (theme === "dark" || theme === "high-contrast") {
      return "dark";
    }
    return "light";
  }

  function applyPopupPreview(settings) {
    const root = document.documentElement;
    const resolved = resolveTheme(settings.theme);
    root.setAttribute("data-theme", settings.theme);
    root.setAttribute("data-resolved-theme", resolved);
    root.setAttribute("data-density", settings.density);
    root.setAttribute("data-accent", settings.accent);
    root.setAttribute("data-font-scale", settings.fontScale);

    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute(
        "content",
        settings.theme === "auto" ? "light dark" : (resolved === "dark" ? "dark" : "light")
      );
    }

    const osLabel = colorQuery && colorQuery.matches ? "темна" : "світла";
    autoLabel.textContent = `Авто (${osLabel})`;
  }

  function syncFormValues(settings) {
    enabledInput.checked = settings.enabled;
    if (!("switch" in HTMLInputElement.prototype)) {
      enabledInput.setAttribute("aria-checked", String(settings.enabled));
    }

    const groups = ["theme", "density", "fontScale", "accent"];
    for (const name of groups) {
      const inputs = form.querySelectorAll(`input[name="${name}"]`);
      for (const input of inputs) {
        input.checked = input.value === settings[name];
        input.disabled = !settings.enabled;
      }
    }

    form.classList.toggle("is-disabled", !settings.enabled);
    applyPopupPreview(settings);
  }

  function collectFormValues() {
    const readChecked = (name, fallback) => {
      const el = form.querySelector(`input[name="${name}"]:checked`);
      return el ? el.value : fallback;
    };

    return sanitizeSettings({
      ...preservedSettings,
      enabled: enabledInput.checked,
      theme: readChecked("theme", DEFAULTS.theme),
      density: readChecked("density", DEFAULTS.density),
      fontScale: readChecked("fontScale", DEFAULTS.fontScale),
      accent: readChecked("accent", DEFAULTS.accent)
    });
  }

  function announce(message) {
    statusEl.textContent = message;
  }

  async function handleUpdate(message) {
    const next = collectFormValues();
    preservedSettings = next;
    syncFormValues(next);
    await saveSettings(next);
    announce(message);
  }

  async function init() {
    const initial = await loadSettings();
    preservedSettings = initial;
    syncFormValues(initial);
    announce(initial.enabled ? "Оформлення активне" : "Оформлення вимкнено");

    enabledInput.addEventListener("change", () => {
      handleUpdate(enabledInput.checked ? "Редизайн увімкнено" : "Редизайн вимкнено");
    });

    form.addEventListener("change", () => {
      handleUpdate("Зміни збережено");
    });

    resetBtn.addEventListener("click", async () => {
      const reset = {
        ...DEFAULTS,
        sidebarCollapsed: preservedSettings.sidebarCollapsed,
        pinnedCourses: preservedSettings.pinnedCourses
      };
      preservedSettings = reset;
      syncFormValues(reset);
      await saveSettings(reset);
      announce("Налаштування скинуто");
    });

    if (colorQuery) {
      const onSchemeChange = () => {
        applyPopupPreview(collectFormValues());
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
