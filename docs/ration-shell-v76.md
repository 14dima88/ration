# Ration v76 · Night Glass secondary surfaces

Base: the exact live v75 checkout. This is a separate candidate; the accepted diary composition, rings, rows, and built-in feature set are not redesigned or migrated. The recorded live iPhone repro was used privately; no recording frames, names, credentials or other application assets are in this repository.

## Route inventory

| Entry | Surfaces reached |
|---|---|
| Profile and right drawer | Profile hub, personal data and goal calculation, goal editor, theme, assistant mode/voice, two password fields, memory log, sync, backup and history |
| Meals and catalog | Inline search and grams, unsaved confirmation, full product list, Open Food Facts option, create product, barcode/photo status, portion picker, edit and delete |
| Diary utility | Date, assistant prompt and editable draft, photo and gallery frame, scanner/manual code sheet |
| Recipe | Library, creation, ingredients, edit and portion confirmation |
| Wellness | Water, measurements, workout, stats and its own import/export |

The app has Russian copy but no separate language switch, subscription, native health sync or account product equivalent, so none was imitated. Provider, data, camera recognizer and synchronization behavior are unchanged. Existing local storage formats remain unchanged.

## Recorded corrections

- Goals are a compact sheet with grouped calories, presets and BJU, a clear close and one explicit amber save. The theme is a list of individually tappable rows with a single selected indicator. The assistant settings use one compact title/navigation row, soft buttons, short on-screen copy, and expandable detailed mode and privacy descriptions; input types remain password. Secondary forms, lists, confirmations, scanner, recipes and wellness share compatible tokens in light, dark and automatic theme.
- The diary's inline search and quantity fields retain a visible amber focus ring. When iOS-like visual viewport height indicates an inline keyboard, only the floating assistant dock and sticky unsaved notice are suppressed until the visual viewport recovers. The assistant still follows its own keyboard; a physical iPhone has not been used to check the native animation.
- Based on publicly visible Calorize reviews, acceptance cases include 44 px controls, lossless cancel when leaving a draft, and reading/keeping 4.5 as 4.5 in the preview and setting 4,5 without multiplying by ten. Existing dictation and repeat-food regression tests also remain.

## Verification and limits

Run tests/ration-shell-v76.cjs, tests/ration-local-v75.cjs and tests/ration-journal-v74.cjs with Playwright, setting ENGINE and CHROMIUM_PATH or WEBKIT_PATH as appropriate. Responsive verification uses 390×844 light/dark, 320×568 and 844×390 via the same diary and drawer routes. Smoke tests block external traffic, use synthetic foods, mock camera or AI where appropriate, and check export/restore only on that temporary profile. No actual user files, keys, paid services or cloud sync were used. Compare the candidate and the live recording in the same comparable viewport/theme/state in two separate passes before delivery; no claim of pixel equivalence, native iOS or Calorize backend parity.

