"use strict";

const { Plugin, PluginSettingTab, Setting } = require("obsidian");

const HOST_SELECTOR = ".titlebar-button-container.mod-right";
const FONT = '300 100px "OCC Inter"'; // variable font: one load covers every weight

// How much of the control area the clock may take.
const FILL_WIDTH = 0.74;
const FILL_HEIGHT = 0.6;

const DEFAULTS = {
  showSeconds: true,
  use24h: true,
  weight: 300,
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

    const size = Math.min((w * FILL_WIDTH * 100) / textW, h * FILL_HEIGHT);
    clock.style.fontSize = `${Math.max(8, Math.floor(size * 2) / 2)}px`;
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
