"use strict";

const { Plugin, PluginSettingTab, Setting } = require("obsidian");

const HOST_SELECTOR = ".titlebar-button-container.mod-right";
const FONT = '300 100px "OCC Inter"'; // variable font: one load covers every weight

// How much of the control area the clock takes at size 100 %.
const FILL_WIDTH = 0.74;
const FILL_HEIGHT = 0.6;
// Hard limits, whatever the size setting: never wider or taller than this.
const MAX_WIDTH = 0.96;
const MAX_HEIGHT = 0.9;

const DEFAULTS = {
  showSeconds: true,
  use24h: true,
  weight: 300,
  size: 100, // % of the fitted default
  offsetY: 0, // px, manual nudge on top of the automatic centring
};

class ControlClockPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.clocks = new Map(); // host element -> { clock, ro }
    this.timer = null;

    this.addSettingTab(new ControlClockSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      this.attachAll(document);
      this.tick();
    });

    // Popout windows have their own title bar.
    this.registerEvent(
      this.app.workspace.on("window-open", (win) => this.attachAll(win.doc))
    );
    this.registerEvent(
      this.app.workspace.on("window-close", (win) => this.detachAll(win.doc))
    );
  }

  onunload() {
    if (this.timer) window.clearTimeout(this.timer);
    for (const host of Array.from(this.clocks.keys())) this.detach(host);
  }

  // ---- attach / detach -------------------------------------------------

  attachAll(doc) {
    doc.querySelectorAll(HOST_SELECTOR).forEach((host) => this.attach(host));
  }

  detachAll(doc) {
    for (const host of Array.from(this.clocks.keys())) {
      if (host.ownerDocument === doc) this.detach(host);
    }
  }

  attach(host) {
    if (this.clocks.has(host)) return;

    const doc = host.ownerDocument;
    const win = doc.defaultView || window;

    const clock = doc.createElement("div");
    clock.className = "occ-clock";
    clock.setAttribute("aria-hidden", "true");
    clock.style.setProperty("--occ-weight", String(this.settings.weight));
    const text = clock.appendChild(doc.createElement("span"));

    // Obsidian positions this container itself (absolute, top-right).
    // Never override that; only give a static container a positioning context.
    if (win.getComputedStyle(host).position === "static") host.classList.add("occ-host-static");
    host.classList.add("occ-host");
    host.appendChild(clock);

    const ro = new win.ResizeObserver(() => this.fit(host));
    ro.observe(host);

    this.clocks.set(host, { clock, text, ro });
    text.textContent = this.format(new Date());

    // Measure only once the embedded font is ready, or widths will be off.
    doc.fonts.load(FONT).then(() => this.fit(host), () => this.fit(host));
  }

  detach(host) {
    const entry = this.clocks.get(host);
    if (!entry) return;
    entry.ro.disconnect();
    entry.clock.remove();
    host.classList.remove("occ-host", "occ-host-static");
    this.clocks.delete(host);
  }

  // ---- sizing ----------------------------------------------------------

  fit(host) {
    const entry = this.clocks.get(host);
    if (!entry) return;
    const { clock, text } = entry;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;

    // tnum: every digit has the same advance, so a string of zeros
    // in the current format gives a stable width.
    clock.style.fontSize = "100px";
    const saved = text.textContent;
    text.textContent = this.format(new Date(2000, 0, 1, 10, 0, 0)).replace(/\d/g, "0");
    const textW = text.getBoundingClientRect().width;
    text.textContent = saved;

    const base = Math.min((w * FILL_WIDTH * 100) / textW, h * FILL_HEIGHT);
    const limit = Math.min((w * MAX_WIDTH * 100) / textW, h * MAX_HEIGHT);
    const size = Math.max(8, Math.min(limit, (base * this.settings.size) / 100));
    const px = Math.floor(size * 2) / 2;
    clock.style.fontSize = `${px}px`;

    // Centre the drawn digits, not the font's line box: how ascent/descent
    // are read differs per platform, which can leave the digits off-centre.
    const shift = this.inkOffset(host.ownerDocument) * px + this.settings.offsetY;
    text.style.transform = shift ? `translateY(${shift.toFixed(2)}px)` : "";
  }

  // Distance (in em) from the centre of the digits' ink to the centre of a
  // line-height: 1 box, as this platform lays the font out.
  inkOffset(doc) {
    const key = this.settings.weight;
    this.inkCache = this.inkCache || new Map();
    if (this.inkCache.has(key)) return this.inkCache.get(key);

    const ctx = doc.createElement("canvas").getContext("2d");
    ctx.font = `${key} 100px "OCC Inter"`;
    const m = ctx.measureText("0123456789");
    let off = 0;
    if (m.fontBoundingBoxAscent !== undefined) {
      const asc = m.fontBoundingBoxAscent;
      const desc = m.fontBoundingBoxDescent;
      const baseline = (100 - (asc + desc)) / 2 + asc;
      const inkCentre = baseline - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      off = (50 - inkCentre) / 100;
    }
    // Don't remember a measurement taken with a fallback font.
    if (doc.fonts.check(`${key} 100px "OCC Inter"`)) this.inkCache.set(key, off);
    return off;
  }

  refitAll() {
    for (const host of this.clocks.keys()) this.fit(host);
  }

  // ---- time ------------------------------------------------------------

  format(d) {
    const pad = (n) => String(n).padStart(2, "0");
    let h = d.getHours();
    let suffix = "";
    if (!this.settings.use24h) {
      suffix = h < 12 ? " AM" : " PM";
      h = h % 12 || 12;
    }
    let s = `${pad(h)}:${pad(d.getMinutes())}`;
    if (this.settings.showSeconds) s += `:${pad(d.getSeconds())}`;
    return s + suffix;
  }

  tick() {
    const now = new Date();

    // Title bar may be rebuilt (e.g. frame-style change): re-attach / clean up.
    for (const host of Array.from(this.clocks.keys())) {
      if (!host.isConnected) this.detach(host);
    }
    this.attachAll(document);

    const value = this.format(now);
    for (const { text } of this.clocks.values()) {
      if (text.textContent !== value) text.textContent = value;
    }

    // Align to the next full second.
    this.timer = window.setTimeout(() => this.tick(), 1000 - now.getMilliseconds() + 5);
  }

  async saveSettings() {
    await this.saveData(this.settings);
    const value = this.format(new Date());
    for (const { clock, text } of this.clocks.values()) {
      text.textContent = value;
      clock.style.setProperty("--occ-weight", String(this.settings.weight));
    }
    this.refitAll();
  }
}

class ControlClockSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Font weight")
      .setDesc("100 (thin) to 600 (semibold). Default 300.")
      .addSlider((s) =>
        s
          .setLimits(100, 600, 50)
          .setValue(this.plugin.settings.weight)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.weight = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Size")
      .setDesc("Relative to the default fit, in %. Never grows past the control area.")
      .addSlider((s) =>
        s
          .setLimits(50, 150, 5)
          .setValue(this.plugin.settings.size)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.size = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Vertical offset")
      .setDesc("Fine-tune in pixels if the clock still looks off-centre. Negative moves it up.")
      .addSlider((s) =>
        s
          .setLimits(-4, 4, 0.5)
          .setValue(this.plugin.settings.offsetY)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.offsetY = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Show seconds")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.showSeconds).onChange(async (v) => {
          this.plugin.settings.showSeconds = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("24-hour clock")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.use24h).onChange(async (v) => {
          this.plugin.settings.use24h = v;
          await this.plugin.saveSettings();
        })
      );
  }
}

module.exports = ControlClockPlugin;
