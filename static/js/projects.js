import { currentHash, pageReady, setHash, setLoaderStatus, useCommon, wait } from "./vue-common.js";

const { createApp, nextTick } = Vue;

const defaultProjectName = "Awaiting Input...";
const defaultProjectDescription = "Select a file from the directory to initialize data stream.";
const defaultProjectImage = "https://res.cloudinary.com/dciliogd4/image/upload/v1756931020/photo-1554086201-d442c066dcf9_bscrsg.webp";

const FADE_MS = 500;
//? How long the loading screen may wait for ALL backgrounds; slower ones keep loading after the page shows
const PRELOAD_BUDGET_MS = 5000;

const Type = {
  PROJECT: "Project",
  CONTRIBUTION: "Contribution",
};

//* =========================================
//*  BACKGROUND IMAGES
//* =========================================
//? 1. Cloudinary resizes on the fly: ask for an image the size of this screen (the backgrounds are
//?    shown dark and at 15-30% opacity, so "eco" quality is invisible and the files get much smaller).
//?    f_auto lets Cloudinary pick AVIF/WebP for the browser. If the account ever refuses
//?    transformations, the original URL is used instead.
//? 2. Every image is downloaded AND decoded during the loading screen, so switching project is instant.

function sizedImageUrl(src) {
  if (!/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(src)) return src;
  const longest = Math.max(window.screen.width || 0, window.screen.height || 0, window.innerWidth, window.innerHeight);
  const needed = longest * Math.min(window.devicePixelRatio || 1, 2);
  const width = [640, 960, 1280, 1920, 2560].find((w) => w >= needed) || 2560;
  return src.replace("/image/upload/", `/image/upload/f_auto,q_auto:eco,c_limit,w_${width}/`);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const decoded = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
      decoded.then(() => resolve(img));
    };
    img.onerror = () => reject(new Error("Failed to load " + url));
    img.src = url;
  });
}

//? original url -> Promise<url that actually loaded> (the Image objects are kept so the browser keeps them decoded)
const imageCache = new Map();
const keepAlive = [];

function preloadImage(src) {
  if (!src) return Promise.resolve(null);
  if (!imageCache.has(src)) {
    const sized = sizedImageUrl(src);
    const promise = loadImage(sized)
      .then((img) => (keepAlive.push(img), sized))
      .catch(() => (sized === src ? Promise.reject() : loadImage(src).then((img) => (keepAlive.push(img), src))))
      .catch(() => null);
    imageCache.set(src, promise);
  }
  return imageCache.get(src);
}

//* =========================================
//*  PROJECT DATA
//* =========================================

//? "PoliTalks Ep. 40" -> "politalks-ep-40" (only used when a project has no "id" in the json)
function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function loadProjects() {
  try {
    //? Relative path so the page also works when opened from a sub-folder / local server
    const response = await fetch("../static/json/projects.json");
    if (!response.ok) throw new Error("Failed to load projects.json");
    const data = await response.json();

    const used = new Set();
    const projects = data.map((p) => {
      let slug = slugify(p.id || p.name) || "project";
      while (used.has(slug)) slug += "-x"; // never hand out the same link twice
      used.add(slug);
      return {
        slug,
        type: p.type,
        name: p.name,
        description: p.description,
        image: p.image || defaultProjectImage,
        link: p.link && p.link.address && p.link.preview ? { preview: p.link.preview, address: p.link.address } : null,
      };
    });

    //? Projects first, contributions after (stable, keeps the json order inside each group)
    return projects.sort((a, b) => (a.type === Type.CONTRIBUTION) - (b.type === Type.CONTRIBUTION));
  } catch (error) {
    console.error("Error loading projects:", error);
    return [];
  }
}

//? Preloads every background, the linked project's first, and reports progress on the loading screen
function preloadAll(projects, firstSlug) {
  const sources = [defaultProjectImage, ...projects.map((p) => p.image)];
  const first = projects.find((p) => p.slug === firstSlug);
  if (first) sources.unshift(first.image);
  const unique = [...new Set(sources)];

  let done = 0;
  const bar = (n) => "#".repeat(n) + ".".repeat(unique.length - n);
  setLoaderStatus(`> DECRYPTING_ASSETS [${bar(0)}] 0/${unique.length}`);
  return Promise.all(
    unique.map((src) =>
      preloadImage(src).then(() => {
        done++;
        setLoaderStatus(`> DECRYPTING_ASSETS [${bar(done)}] ${done}/${unique.length}`);
      }),
    ),
  );
}

//* =========================================
//*  PAGE APP
//* =========================================

const app = createApp({
  data() {
    return {
      projects: [],
      selected: null, // slug of the selected project, null = default screen
      shown: { title: defaultProjectName, description: "", image: "", link: null, slug: null },
      bgOpacity: 0,
      textOpacity: 0,
      titleIn: false,
      titleKey: 0,
    };
  },
  computed: {
    listItems() {
      const items = [];
      let hasDivider = false;
      this.projects.forEach((project) => {
        if (!hasDivider && project.type === Type.CONTRIBUTION) {
          items.push({ key: "divider-contrib", divider: "CONTRIBUTIONS.log" });
          hasDivider = true;
        }
        items.push({ key: project.slug, project });
      });
      return items;
    },
    //? Title split in words (so it wraps between words) and characters (for the flip effect)
    titleWords() {
      let index = 0;
      return this.shown.title
        .toUpperCase()
        .split(" ")
        .map((word) => {
          const chars = word.split("").map((char) => ({ char, index: index++ }));
          index++; // the space also takes a slot in the stagger, like the old effect
          return { chars };
        });
    },
  },
  async mounted() {
    this.fadeToken = 0;

    //? Loading screen: project list + every background image (capped by PRELOAD_BUDGET_MS)
    const ready = (async () => {
      this.projects = await loadProjects();
      const fromHash = this.bySlug(currentHash());
      await Promise.race([preloadAll(this.projects, fromHash && fromHash.slug), wait(PRELOAD_BUDGET_MS)]);
      if (fromHash) this.select(fromHash.slug, { scrollList: true, instant: true });
      else this.showDefault(false, true);
    })();
    await pageReady(ready);
    this.flipTitle(this.shown.title); // replay the title flip now that it can be seen

    window.addEventListener("hashchange", () => {
      const p = this.bySlug(currentHash());
      if (p && p.slug !== this.selected) this.select(p.slug, { scrollList: true });
      else if (!p && this.selected) this.showDefault(true);
    });

    //? Right-click / double tap on a project in the list also opens it
    document.addEventListener("linkmenu", (e) => {
      const p = this.bySlug(e.detail.id);
      if (p && p.slug !== this.selected) this.select(p.slug, { updateHash: true });
    });
  },
  methods: {
    bySlug(slug) {
      return slug ? this.projects.find((p) => p.slug === slug) : null;
    },
    toggle(slug) {
      if (this.selected === slug) this.showDefault(true);
      else this.select(slug, { updateHash: true }); // no list scrolling here: it would move the button under a double tap
    },
    flipTitle(text) {
      this.shown.title = text;
      this.titleIn = false;
      this.titleKey++;
      setTimeout(() => (this.titleIn = true), 50);
    },
    //? Fades text + background out, swaps the content, fades back in.
    //? The background only comes back once its image is ready (normally instant, it was preloaded).
    fadeTo(content, imageSrc, bgOpacity, instant = false) {
      const token = ++this.fadeToken;
      this.bgOpacity = 0;
      this.textOpacity = 0;
      const imageReady = preloadImage(imageSrc);
      const delay = instant ? 0 : FADE_MS;

      setTimeout(() => {
        if (token !== this.fadeToken) return; // another project was picked meanwhile
        Object.assign(this.shown, content);
        this.textOpacity = 1;
      }, delay);

      Promise.all([imageReady, wait(delay)]).then(([url]) => {
        if (token !== this.fadeToken) return;
        this.shown.image = url || imageSrc;
        this.bgOpacity = bgOpacity;
      });
    },
    select(slug, { updateHash = false, scrollList = false, instant = false } = {}) {
      const project = this.bySlug(slug);
      if (!project) return;
      this.selected = slug;
      if (updateHash) setHash(slug);

      this.fadeTo({ description: project.description, link: project.link, slug: project.slug }, project.image, 0.3, instant);
      this.flipTitle(project.name);

      //? Keep the chosen project visible in the list (matters for the horizontal list on phones)
      if (scrollList) {
        nextTick(() => {
          const btn = document.getElementById("btn-" + slug);
          const list = this.$refs.list;
          if (!btn || !list) return;
          const horizontal = list.scrollWidth > list.clientWidth + 1;
          if (horizontal) list.scrollTo({ left: btn.offsetLeft - (list.clientWidth - btn.offsetWidth) / 2, behavior: instant ? "auto" : "smooth" });
          else list.scrollTo({ top: btn.offsetTop - (list.clientHeight - btn.offsetHeight) / 2, behavior: instant ? "auto" : "smooth" });
        });
      }
    },
    showDefault(clearHash = false, instant = false) {
      this.selected = null;
      if (clearHash) setHash("");
      this.fadeTo({ description: defaultProjectDescription, link: null, slug: null }, defaultProjectImage, 0.15, instant);
      this.flipTitle(defaultProjectName);
    },
  },
});

useCommon(app);
app.mount("#app");
