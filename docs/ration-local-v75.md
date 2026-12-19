# Ration v75: local edits and Night Glass verification

This candidate extends v74 comprehensively only in the specifically observed diary interactions. The original signed-in assistant, paid routes, native integrations, and physical iPhone were not tested.

## Reference and scope

- Official App Store preview, Calorize (ID 6765892774): a barcode asks for an amount, then shows the effect of entering a plain number such as 25; the label sequence likewise accepts 40. A developer-answered review describes moving an existing entry and doubling a portion. These observations describe user-visible behavior, not proprietary implementation.
- Official Mira help: https://calorize.ai/uk/help/mira-tips (reuse of recent foods and context of the opened day). Local Ration implementation considers accurate names first, then recent equivalents, saved products, recipes and basic foods. Different plausible foods or materially different nutrition profiles stay separate choices.
- The owner's captured dark diary, profile, drawer and walkthrough were reviewed privately. No outside code, screenshots, logos, fonts, account information or copyrighted app artwork is in this repository.

## Implementation and corrections

- A named move or double uses the selected day, not the current calendar date or a network model. A recorded edit requires its own confirmation, updates a single stable ID with a snapshot guard, and can be undone if unchanged. Separate a recorded item, an AI draft (still pending), and a manual meal draft; refuse ambiguous destinations/other dates rather than guessing.
- Require an active weight question before treating an unqualified number as grams in chat. Barcode details visibly state the source and wait for an explicitly entered amount. A photo estimate and readable nutrition label have different source labels.
- Regression found and fixed: front-position grams parsing consumed part of a food name, turning “150 г риса варёный” into a generic “варёный” search. Only complete grams tokens may be consumed. Near-identical rows due to rounding are grouped, but distinct food names/profiles still require a choice.
- Added a measured, sparse CSS sky with two colored halos fading to a near-black page. Layered squircle controls blur locally where supported; ordinary cards do not continuously blur. Light mode darkens the warm accent for readable text, with opaque fallbacks for settings and reduced transparency.

## Before presenting screenshots

1. Freeze exact runtime files; rerun tests against the same mobile entry path with synthetic data, controlled provider/permissions, no external traffic and no live diary access.
2. Compare the owner reference, v74 and v75 at 390×844, layout theme, week/date, empty dinner unfolded, initial scroll and identical calorie/BJU values. Normalize the reference's native status strip without drawing one. Compare header/control sizes and spacing, calendar and progress blocks, card gutters and fixed composer. Separately compare the drawer and profile; don't include the owner's identity.
3. Independently verify real controls and resulting data before delivery. Recheck both Chromium and WPE WebKit for dark/light and the functional matrix, then an independent visual pass. Intended styling difference: 20 sparse star layers versus none in v74; localized blur for controls is 9 px. No claim of 1:1 visual equivalence; names, glyphs, native chrome and inaccessible/unsupported rows differ.
4. Save only reviewed candidate screenshots with synthetic data after both passes; private reference images remain outside the repo. No publication as part of this verification.

## Repeatable functional matrix

Run tests/ration-local-v75.cjs and tests/ration-journal-v74.cjs using ENGINE=chromium or ENGINE=webkit and CHROMIUM_PATH / WEBKIT_PATH pointing to installed Playwright-compatible binaries. The first suite tests selected-day edits, matching, provider isolation and source/amount validation. The regression suite checks existing diary/keyboard, manual intake, confirmation, glasses layout, photo & voice, recipes and wellness. Offline smoke in Chromium verified the v75 cache holds both journal styles and module files, then confirmed a local food draft and reloaded offline. Manual unsaved rows still only persist within the open page; they are not silently written on a reload.

