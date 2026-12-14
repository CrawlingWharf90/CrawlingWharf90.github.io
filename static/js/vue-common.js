//* =========================================
//*  VUE-COMMON.JS - Shared pieces for every page
//*  - loading screen + glitch transitions (in and out)
//*  - right-click / double-tap menu with "Get Link" on section titles
//*  - toast, return button, footer
//* =========================================

import { CrawlingTools } from "./tools.js";
import { FRAMES, STATUS_LINES } from "./loader-art.js";

const { reactive, createApp, nextTick } = Vue;

//? How long the exit / entry glitch animations last (must match global.scss)
const GLITCH_OUT_MS = 700;
const GLITCH_IN_MS = 550;
//? The ASCII flashes only appear if the page isn't ready after this long
const LOADER_ART_DELAY_MS = 600;
//? Never keep people on the loading screen longer than this
const LOADER_MAX_MS = 7000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

//* =========================================
//*  LOADING SCREEN & GLITCH TRANSITIONS
//* =========================================
//? Every page starts covered by #lux-loader (plain black + blinking cursor, pure CSS).
//? When the page says it's ready, the loader goes away and the glitch-in plays on the real content.
//? If it takes longer than LOADER_ART_DELAY_MS, ASCII frames start flashing with glitch effects.

const loader = {
  el: document.getElementById("lux-loader"),
  revealed: false,
  artTimer: null,
  frame: 0,
  status: "",
};

function setLoaderStatus(text) {
  loader.status = text;
  const s = loader.el && loader.el.querySelector(".lux-loader-status");
  if (s && loader.el.classList.contains("is-art")) s.textContent = text;
}

function startLoaderArt() {
  if (loader.revealed || !loader.el) return;
  const art = loader.el.querySelector(".lux-loader-art");
  const status = loader.el.querySelector(".lux-loader-status");
  loader.el.classList.add("is-art");

  const showFrame = () => {
    art.textContent = FRAMES[loader.frame % FRAMES.length];
    if (status) status.textContent = loader.status || STATUS_LINES[loader.frame % STATUS_LINES.length];
    //? Retrigger the "frame swap" flash
    loader.el.classList.remove("is-swapping");
    void loader.el.offsetWidth;
    loader.el.classList.add("is-swapping");
    loader.frame++;
  };
  showFrame();
  loader.artTimer = setInterval(showFrame, 750);
}

// The module may run late (slow CDN), so count from page start, not from now
setTimeout(startLoaderArt, Math.max(0, LOADER_ART_DELAY_MS - performance.now()));

function playGlitchIn() {
  document.body.classList.remove("lux-glitch-out");
  document.body.classList.remove("lux-glitch-in");
  void document.body.offsetWidth;
  document.body.classList.add("lux-glitch-in");
  //? Clear it afterwards: the transform it leaves on <body> would break position: fixed
  setTimeout(() => document.body.classList.remove("lux-glitch-in"), GLITCH_IN_MS);
}

function revealPage() {
  if (loader.revealed) return;
  loader.revealed = true;
  clearInterval(loader.artTimer);
  if (loader.el) loader.el.remove();
  playGlitchIn();
}

/**
 * Keeps the loading screen up until every task has settled (or LOADER_MAX_MS passed),
 * then glitches the page in. Fonts are waited on too (max 1.5s) so text doesn't jump.
 */
async function pageReady(...tasks) {
  const fonts = document.fonts ? Promise.race([document.fonts.ready, wait(1500)]) : null;
  await Promise.race([Promise.allSettled([fonts, ...tasks]), wait(LOADER_MAX_MS)]);
  revealPage();
}

//? Coming back with the browser's back button restores the page mid "glitch-out": replay the entry
window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    if (loader.el) loader.el.remove();
    loader.revealed = true;
    playGlitchIn();
  }
});

/**
 * Plays the exit glitch and then navigates to `href`.
 * Ctrl/Cmd/Shift/middle clicks are left alone so "open in new tab" still works.
 */
function glitchNavigate(href, event = null) {
  if (event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return;
    event.preventDefault();
  }
  document.body.classList.remove("lux-glitch-in");
  document.body.classList.add("lux-glitch-out");
  setTimeout(() => {
    window.location.href = href;
  }, GLITCH_OUT_MS);
}

//* =========================================
//*  LINKS TO SECTIONS
//* =========================================

//? Full shareable URL for a section id on the current page
function sectionUrl(id) {
  const url = new URL(window.location.href);
  url.hash = id ? id : "";
  return url.toString().replace(/#$/, "");
}

//? Updates the address bar without adding a history entry or jumping
function setHash(id) {
  history.replaceState(null, "", sectionUrl(id));
}

function currentHash() {
  return decodeURIComponent(window.location.hash.replace(/^#/, ""));
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.warn("Clipboard API failed, trying fallback:", err);
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.top = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch (err) {
    return false;
  }
}

/**
 * Copies the link to a section, updates the address bar and tells the user.
 * If copying is impossible the link is shown in an alert so it can be copied by hand.
 */
async function shareSection(id, label = "") {
  const url = sectionUrl(id);
  setHash(id);
  if (await copyText(url)) {
    showToast(`> LINK_COPIED${label ? " // " + label : ""}`, url.replace(/^https?:\/\//, ""));
  } else if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url });
    } catch (err) {
      /* share sheet closed */
    }
  } else {
    CrawlingTools.alertModal(`Copy this link:<br><b style="word-break: break-all;">${url}</b>`);
  }
}

//? Scrolls to an element and flashes it so the person landing on a link sees what was meant
function revealSection(id, { smooth = false, flash = true } = {}) {
  const el = id ? document.getElementById(id) : null;
  if (!el) return false;
  el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  if (flash) {
    el.classList.remove("section-targeted");
    void el.offsetWidth;
    el.classList.add("section-targeted");
    setTimeout(() => el.classList.remove("section-targeted"), 1800);
  }
  return true;
}

//* =========================================
//*  SHARED OVERLAY UI (toast + context menu)
//*  Mounted as its own small Vue app so every page gets it with one import.
//* =========================================

const ui = reactive({
  toast: { text: "", detail: "", visible: false, key: 0 },
  menu: { open: false, x: 0, y: 0, title: "", items: [] },
});

let toastTimer = null;
function showToast(text, detail = "") {
  Object.assign(ui.toast, { text, detail, visible: true });
  ui.toast.key++;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.visible = false), 2600);
}

function openMenu(x, y, title, items) {
  Object.assign(ui.menu, { open: true, x, y, title, items });
}

function closeMenu() {
  ui.menu.open = false;
}

const OverlayUI = {
  setup() {
    return { ui };
  },
  data() {
    return { pos: { left: 0, top: 0 } };
  },
  watch: {
    "ui.menu.open"(open) {
      if (!open) return;
      this.pos = { left: ui.menu.x, top: ui.menu.y };
      //? Keep the menu inside the screen, then focus the first option for keyboard users
      nextTick(() => {
        const m = this.$refs.menu;
        if (!m) return;
        const r = m.getBoundingClientRect();
        const pad = 8;
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        this.pos = {
          left: Math.max(pad, Math.min(ui.menu.x, vw - r.width - pad)),
          top: Math.max(pad, Math.min(ui.menu.y, vh - r.height - pad)),
        };
        m.querySelector("button")?.focus({ preventScroll: true });
      });
    },
  },
  methods: {
    run(item) {
      closeMenu();
      item.action();
    },
  },
  template: `
    <div v-if="ui.menu.open" class="lux-context-menu" ref="menu" role="menu"
         :style="{ left: pos.left + 'px', top: pos.top + 'px' }" @contextmenu.prevent>
      <div class="lux-context-title">// {{ ui.menu.title }}</div>
      <button v-for="item in ui.menu.items" :key="item.label" type="button" role="menuitem"
              class="lux-context-item" @click="run(item)">&gt; {{ item.label }}</button>
    </div>
    <div class="lux-toast" :class="{ 'is-visible': ui.toast.visible }" role="status" aria-live="polite">
      <span class="lux-toast-text" :key="ui.toast.key">{{ ui.toast.text }}</span>
      <span v-if="ui.toast.detail" class="lux-toast-detail">{{ ui.toast.detail }}</span>
    </div>
  `,
};

const uiRoot = document.createElement("div");
uiRoot.id = "lux-ui";
document.body.appendChild(uiRoot);
createApp(OverlayUI).mount(uiRoot);

//* --- Context menu wiring ---
//? Any element with data-link-target="some-id" gets the menu. data-link-label is the name shown.
//? Right-click on desktop, double tap on touch screens (long-press also works on Android).

function linkTargetOf(node) {
  const el = node && node.closest ? node.closest("[data-link-target]") : null;
  return el && el.dataset.linkTarget ? el : null;
}

function openLinkMenu(el, x, y) {
  const id = el.dataset.linkTarget;
  const label = el.dataset.linkLabel || id.toUpperCase();
  //? Lets a page react (e.g. Projects selects the project whose menu was opened)
  el.dispatchEvent(new CustomEvent("linkmenu", { bubbles: true, detail: { id } }));
  openMenu(x, y, label, [{ label: "GET_LINK", action: () => shareSection(id, label) }]);
}

//? Form fields keep the normal menu so copy / paste still work in the email form
const keepsNativeMenu = (t) => t && t.closest && t.closest("input, textarea, [contenteditable='true']");

document.addEventListener("contextmenu", (e) => {
  if (keepsNativeMenu(e.target)) return;
  e.preventDefault();
  const el = linkTargetOf(e.target);
  if (el) openLinkMenu(el, e.clientX, e.clientY);
  else closeMenu();
});

let lastTap = { el: null, time: 0, x: 0, y: 0 };
document.addEventListener(
  "touchend",
  (e) => {
    const touch = e.changedTouches[0];
    const el = linkTargetOf(e.target);
    if (!el || !touch) {
      lastTap.el = null;
      return;
    }
    const now = Date.now();
    const near = Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 40;
    if (lastTap.el === el && now - lastTap.time < 350 && near) {
      e.preventDefault(); // no zoom / word selection on the second tap
      lastTap.el = null;
      openLinkMenu(el, touch.clientX, touch.clientY);
    } else {
      lastTap = { el, time: now, x: touch.clientX, y: touch.clientY };
    }
  },
  { passive: false },
);

document.addEventListener(
  "pointerdown",
  (e) => {
    if (ui.menu.open && !e.target.closest(".lux-context-menu")) closeMenu();
  },
  true,
);
//? Capture on window so Escape closes only the menu, not the mail modal underneath it
window.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && ui.menu.open) {
      e.stopPropagation();
      closeMenu();
    }
  },
  true,
);
//? Close when the person scrolls (wheel / finger), not on programmatic or still-running smooth scrolls
window.addEventListener("wheel", closeMenu, { passive: true });
window.addEventListener("touchmove", closeMenu, { passive: true });
window.addEventListener("resize", closeMenu);
window.addEventListener("blur", closeMenu);

//* =========================================
//*  SHARED COMPONENTS
//* =========================================

const ReturnButton = {
  props: { href: { type: String, default: "./home.html" } },
  methods: {
    go(e) {
      glitchNavigate(this.href, e);
    },
  },
  template: `
    <div id="go-back-btn">
      <a class="lux-btn" id="return-btn" :href="href" @click="go">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" class="bi bi-caret-left" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 12.796V3.204L4.519 8 10 12.796zm-.659.753-5.48-4.796a1 1 0 0 1 0-1.506l5.48-4.796A1 1 0 0 1 11 3.204v9.592a1 1 0 0 1-1.659.753z"/>
        </svg>
        <span>RETURN</span>
      </a>
    </div>
  `,
};

const SiteFooter = {
  props: { id: { type: String, default: null } },
  data() {
    return { year: new Date().getFullYear() };
  },
  template: `
    <footer :id="id" class="site-footer">
      <p class="data-dim">SYSTEM_HALTED. © <span class="dynamic-year">{{ year }}</span> Nadav Moscovici. ALL RIGHTS RESERVED.</p>
    </footer>
  `,
};

//? Registers the shared components on a page app
function useCommon(app) {
  app.component("return-button", ReturnButton);
  app.component("site-footer", SiteFooter);
  return app;
}

export {
  wait,
  pageReady,
  setLoaderStatus,
  glitchNavigate,
  showToast,
  sectionUrl,
  setHash,
  currentHash,
  shareSection,
  revealSection,
  useCommon,
};
