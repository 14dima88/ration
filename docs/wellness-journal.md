# Local journal for Ration

This standalone module is an original implementation of common journal workflows. It uses no Calorize assets, APIs, or private app data. Reference for the public feature categories: https://calorize.ai/uk/help and https://calorize.ai/uk/help/nav-statistic. It neither implements medical guidance nor sends personal records anywhere.

## Integration

Include `wellness.css` and deferred `wellness.js` from the current `ration-iphone/` folder and add both names to the host service worker's offline shell. A menu/profile button can call:

```js
RationWellness.open({
  date: sel, // local YYYY-MM-DD or today's date if omitted
  tab: 'water', // or measure | workout | stats
  nutrition: day => { const a=items(day); return a.length ? total(a) : null; }
});
```

`nutrition` is optional and synchronous. Return `null` on missing days, or canonical finite non-negative numeric `{kcal, p, f, c}` totals from existing entries. This provider is read-only. Missing days are excluded from averages; a recorded zero is retained. The module does not access any food entries or keys directly. It exposes `snapshot()` (new validated copy), `validateSnapshot(obj)`, `close()`. Requires modern `HTMLDialogElement` and localStorage (supported on modern iOS Safari), no bundler or external dependencies. Re-test pointer/focus and printing in the actual home-screen app on the target iPhone.

## Scope

- Dated water servings (presets, custom), optional user-entered goal; no assumed amount or recommendation.
- Dated weight and waist, hips, chest, arm and thigh measurements. One value per indicator per day, same-day save replaces that value. Accept comma decimals.
- Dated activities with name and minutes; never credit estimated exercise calories into a food budget.
- Seven or thirty calendar days ending on the date shown. Water totals/active-day mean, exercise totals, terminal weight/change, average food kcal/macros when provided, accessible daily data table. `Печать / сохранить PDF` opens the system print UI (printing or saving depends on the platform); it does not send a report or create a public link.
- Separate `ration-wellness-v1` browser-local JSON; backup includes format/version, optional daily water goal and entries. It excludes food diary, keys, settings and all other local data. Export via local download. Import validates type/format, range, uniqueness, calendar dates and size, previews counts and requires a separate destructive confirmation. Concurrent changes invalidate a pending restore. Resetting website storage will remove local wellness records unless exported. No cloud/Apple Health/Watch sync, push reminders, or subscriptions.
- Focusable controls, native modal behavior, no added microphone entry points, system theme or manual app theme, reduced motion.

## Reproduction

```
node qa/wellness-unit.cjs
CHROMIUM_PATH=/path/to/chromium node qa/wellness-ui.cjs
ENGINE=webkit WEBKIT_PATH=/path/to/MiniBrowser node qa/wellness-ui.cjs
```

The UI test requires Playwright, synthetic data and a loopback HTTP server. With `APP_DIR` pointing at an integrated app and `ENTRY_SELECTOR`/optional `PRE_SELECTOR`, the same suite starts at the host's real menu entry. The test does not use a physical microphone, external API, Apple Health or user data.
