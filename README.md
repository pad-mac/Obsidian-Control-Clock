# Control Clock

An Obsidian plugin that replaces the minimize / maximize / close buttons in the
**Obsidian frame** title bar with a quiet digital clock. Hover the area and the
window controls fade back in.

- Inter with tabular numerals, so the digits don't jitter as they change
- Sized to the control area (about 74 % of its width, 60 % of its height)
- Uses the theme's `--text-muted` colour, so it follows light and dark themes
- Works in popout windows too
- Digits are centred on their drawn shape, measured at runtime, not on font metrics
- Settings: size, vertical offset, font weight (default 300), show seconds, 24-hour clock

Desktop only. It needs **Settings → Appearance → Window frame style → Obsidian frame**.
With the native frame, Windows draws the buttons itself and the plugin does nothing.

## Install

Copy `manifest.json`, `main.js` and `styles.css` into
`<vault>/.obsidian/plugins/control-clock/`, then enable **Control Clock** under
**Settings → Community plugins**.

## Font

A 5 KB subset of [Inter](https://github.com/rsms/inter) (digits, `:`, `A`, `M`, `P`;
variable weight; `tnum` kept) is embedded in `styles.css`. It is licensed under the
SIL Open Font License 1.1; see `OFL-Inter.txt`.
