import { CrawlingTools } from "./tools.js";
import TypeWords from "https://cdn.jsdelivr.net/npm/crawling-typer@1.1.1/typer.js";
import { currentHash, pageReady, revealSection, useCommon } from "./vue-common.js";

const { createApp, nextTick } = Vue;

//? Tab ids are also the share-link hashes (aboutme.html#high-school, aboutme.html#university)
const TABS = [
  { id: "high-school", label: "01 // High-School", share: "HIGH_SCHOOL" },
  { id: "university", label: "02 // University", share: "UNIVERSITY" },
];

//* --- EMAIL HELPERS ---

function emailRules(mail) {
  const atIndex = mail.indexOf("@");
  if (atIndex < 1) return false;
  const domain = mail.slice(atIndex + 1);
  if (!domain || domain.startsWith(".") || domain.endsWith(".")) return false;
  if ((domain.match(/\./g) || []).length < 1) return false;
  const parts = domain.split(".");
  return parts.every((part) => part.length > 0);
}

let isSending = false;

async function sendEmail({ email, subject, message }) {
  if (isSending) return;

  const payload = {
    email,
    _subject: subject || "New message from portfolio",
    message,
    _captcha: "false",
    _template: "table",
  };

  isSending = true;
  CrawlingTools.alertModal("Sending data...");

  try {
    const res = await fetch("https://formsubmit.co/ajax/f31de7e3ccc876e7fc65dcb9c1b52625", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    console.log("FormSubmit response:", res.status, data);

    //! FormSubmit returns success as the string "true"
    if (res.ok && String(data.success) === "true") {
      CrawlingTools.alertModal("Message sent. Thanks for reaching out!<br><b>I'll get back to you as soon as I can.</b>");
    } else {
      throw new Error(data.message || "HTTP " + res.status);
    }
  } catch (err) {
    console.error("Email failed:", err);
    CrawlingTools.alertModal("Transmission failed.<br><b>Please try again later.</b>");
  } finally {
    isSending = false;
  }
}

//* --- MAIL MODAL COMPONENT ---
//? Keyboard devices: same flow as always (type the address, Enter expands, Alt + Enter or TRANSMIT sends).
//? Touch devices without a keyboard (phones, tablets) also get a CONTINUE button, since they can't press Enter.

const touchQuery = window.matchMedia("(hover: none) and (pointer: coarse)");

const MailModal = {
  emits: ["closed"],
  data() {
    return {
      visible: false, // drives the slide-in / slide-out
      expanded: false,
      isTouch: touchQuery.matches,
      email: "",
      subject: "",
      message: "",
    };
  },
  mounted() {
    this.onPointerChange = (e) => (this.isTouch = e.matches);
    touchQuery.addEventListener("change", this.onPointerChange);
    document.addEventListener("keydown", this.onKey);
    setTimeout(() => {
      this.visible = true;
      //? Don't pop the keyboard up on phones, only focus on devices with a real keyboard
      if (!this.isTouch) this.$refs.email?.focus();
    }, 100);
  },
  beforeUnmount() {
    touchQuery.removeEventListener("change", this.onPointerChange);
    document.removeEventListener("keydown", this.onKey);
  },
  methods: {
    close() {
      if (!this.visible) return;
      this.visible = false;
      setTimeout(() => this.$emit("closed"), 800);
    },
    alertOpen() {
      const alert = document.getElementById("alert-modal");
      return alert && !alert.style.top;
    },
    tryExpand() {
      if (emailRules(this.email)) {
        if (this.expanded) return;
        this.expanded = true;
        nextTick(() => {
          setTimeout(() => {
            const subjTyper = TypeWords([{ text: "SUBJECT", color: "#FFFFFF" }], this.$refs.subjectTitle, 25, 25, 0, 1, "play", { name: "forwards", index: 0 });
            subjTyper.cursor(true, 500, "_");
            const msgTyper = TypeWords([{ text: "MESSAGE", color: "#FFFFFF" }], this.$refs.messageTitle, 25, 25, 0, 1, "play", { name: "forwards", index: 0 });
            msgTyper.cursor(true, 500, "_");
          }, 50);
        });
      } else if (!this.expanded) {
        CrawlingTools.alertModal("Invalid address format.<br><b>Please enter a valid email.</b>");
      }
    },
    transmit() {
      if (this.message.length === 0) {
        CrawlingTools.alertModal("Message is empty.<br><b>Email must contain a message.</b>");
        return;
      }
      if (!emailRules(this.email)) {
        CrawlingTools.alertModal("The email address was changed to an invalid format.<br><b>Please correct it.</b>");
        return;
      }
      sendEmail({ email: this.email, subject: this.subject, message: this.message });
      this.close();
    },
    onKey(e) {
      if (e.key === "Escape" && !document.getElementById("alert-modal")) {
        this.close();
        return;
      }
      if (this.alertOpen()) return;

      //? Alt + Enter sends the email
      if (e.key === "Enter" && e.altKey) {
        if (this.expanded) {
          e.preventDefault();
          this.transmit();
        }
        return;
      }

      //? Plain Enter in the address field (or anywhere before expanding) moves on
      if (e.key === "Enter" && (!this.expanded || e.target === this.$refs.email)) {
        e.preventDefault();
        this.tryExpand();
      }
    },
  },
  template: `
    <div id="mail-modal-background" :class="{ 'is-visible': visible }" @click="close"></div>
    <div id="mail-modal" :class="{ 'is-visible': visible, expanded, 'is-touch': isTouch }" role="dialog" aria-modal="true" aria-label="Send me an email">
      <button type="button" id="close-mail-modal" aria-label="Close" @click="close">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="bi bi-x-lg" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854Z"/>
        </svg>
      </button>

      <div id="your-email">
        <span class="mail-field">
          <h5>USER_EMAIL</h5>
          <input type="email" id="email-input" ref="email" v-model.trim="email" autocomplete="email" inputmode="email"
                 enterkeyhint="next" placeholder="Enter your email address..." :style="expanded ? { color: 'var(--text-dim)' } : null">
        </span>
        <div v-if="isTouch && !expanded" class="mail-continue">
          <button type="button" class="lux-btn lux-btn-sm" @click="tryExpand">CONTINUE &gt;</button>
        </div>
      </div>

      <div v-if="expanded" id="expanded-content">
        <div id="subject" class="mt-4">
          <span class="mail-field"><h5 id="subject-title" ref="subjectTitle"></h5><input type="text" id="subject-input" v-model="subject" placeholder="Email subject..."></span>
        </div>
        <div id="message" class="mt-4">
          <span><h4 id="message-title" ref="messageTitle"></h4></span>
          <textarea id="message-input" v-model="message" placeholder="Type message data..."></textarea>
        </div>
        <div id="send-email" class="mt-4">
          <button type="button" class="lux-btn" id="send-email-btn" @click="transmit">TRANSMIT</button>
          <div v-if="!isTouch" id="alt-send-email" class="text-muted mt-2" style="font-size: 0.8rem;">or press <b>Alt + Enter</b></div>
        </div>
      </div>
    </div>
  `,
};

//* --- PAGE APP ---

const app = createApp({
  data() {
    return {
      tabs: TABS,
      activeTab: TABS[0].id,
      mailOpen: false,
    };
  },
  computed: {
    //? GET_LINK on the EDUCATION title points at whichever tab is open
    educationLinkTarget() {
      return this.activeTab === TABS[0].id ? "education" : this.activeTab;
    },
    educationLinkLabel() {
      return this.activeTab === TABS[0].id ? "EDUCATION" : "EDUCATION // " + TABS.find((t) => t.id === this.activeTab).share;
    },
  },
  mounted() {
    this.activeTyper = null;

    //? Deep link to a tab opens it, any other hash just scrolls
    const hash = currentHash();
    const tab = TABS.find((t) => t.id === hash);
    this.activeTab = tab ? tab.id : TABS[0].id;
    //? Landing further down the page: show the education text at once, the typing would push the target section around
    const landingBelow = hash && !tab && hash !== "whoami" && hash !== "education";
    if (landingBelow) this.openTab(this.activeTab, false);

    CrawlingTools.openImage(this.$refs.curatorImg, true);

    //? Wait for fonts and the curator picture, then glitch in (already scrolled to a linked section)
    const img = this.$refs.curatorImg;
    const imgLoaded = img.complete
      ? null
      : new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        });
    pageReady(imgLoaded).then(() => {
      if (!landingBelow) this.openTab(this.activeTab);
      if (hash) {
        revealSection(tab ? "education" : hash, { flash: false });
        setTimeout(() => revealSection(tab ? "education" : hash), 560); // flash once the glitch-in is over
      }
    });

    window.addEventListener("hashchange", () => {
      const h = currentHash();
      const t = TABS.find((x) => x.id === h);
      if (t) this.openTab(t.id);
      revealSection(t ? "education" : h, { smooth: true });
    });
  },
  methods: {
    openTab(id, animate = true) {
      this.activeTab = id;
      nextTick(() => {
        const paragraph = this.$refs[id];
        if (!paragraph) return;
        const text = paragraph.getAttribute("data-text") || paragraph.innerText;
        if (this.activeTyper) this.activeTyper.pause();
        if (!animate) {
          paragraph.textContent = text;
          return;
        }
        paragraph.innerHTML = "";

        this.activeTyper = TypeWords([{ text, color: "#FFFFFF" }], paragraph, 10, 10, 10, 1, "play", { name: "forwards", index: 0 });
        this.activeTyper.cursor(true, 500, "_");
      });
    },
  },
});

useCommon(app);
app.component("mail-modal", MailModal);
app.mount("#app");
