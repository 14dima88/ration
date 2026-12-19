# Ration: mobile journal v74

This candidate preserves the existing static PWA, current food diary and local settings. It is an independent implementation based on user-supplied visual references and the public documentation. External app artwork, account details, original screenshots and videos are intentionally not included.

## Replica map
| Screen / state | Observable behavior used | Ration coverage |
| --- | --- | --- |
| Diary | Three-button header, week rail, calories and macros, grouped cards, fixed input, expanded meal and journal accordions | Native PWA safe areas, accessible Russian labels, day-scoped values; no simulated status bar |
| Food search | Select a product inside an expanded meal; editable grams initially 100 g and unsaved state; review and save explicitly | Catalog and recents local, new product and online catalog are separate actions, keyboard focus stays predictable; write is transactional |
| Navigation | Menu groups, theme and profile, save or discard while leaving an unsaved diary | Local settings, data, recipes, measurements, workout, water and statistics; no fake subscriptions or integrations |
| Assistant | Dock accepts text before the conversation opens, microphone has visible editable transcript, photo and gallery | Previous local history reuse and draft confirmation, optional configured AI, manual entry and barcode fallback |
| Camera | Fullscreen camera with active guide, gallery and scan entry | Starts on explicit tap with compatible permission; no keepalive outside screen, local preview before send, fallback available |

The original documentation permits some automatic additions. Ration deliberately does not enable them. The original signed-in AI, paid features, Apple Health/Watch and medical facilities were not verified or recreated.

## Comparison
At 390 CSS pixels with dark mode, empty diary and Dinner expanded, the native status bar was cropped from the reference, not drawn in the candidate. At the aligned comparison height, the calendar, energy summary, first meal, dock and scrolled Dinner began at 116, 174, 405, 716 and 76 px. Replica's edge-grid scores were 52.7/100 diary, 48.4/100 scrolled diary, 33.9/100 drawer. These do not imply pixel parity: the source has other labels and font rendering, private or unavailable rows, different symbols, and additional separators. No reference images or comparisons containing private text are shipped.

## Test
Run the included Playwright script against a cloned checkout. It opens the same mobile path used on the installed website, in an isolated loopback browser context, with synthetic records and stubbed AI.
- Set CHROMIUM_PATH or WEBKIT_PATH to the corresponding installed Playwright-compatible executable.
- ENGINE=chromium node tests/ration-journal-v74.cjs
- ENGINE=webkit node tests/ration-journal-v74.cjs

The suite verifies both color modes, 390×844, 320×568 and 844×390 layouts, date context, local lookup, edits and undo, keyboard viewport changes, calorie recalculation, unsaved/saved separation, assistant photo→voice→draft, no-key previous-day reuse, settings, recipes, water, measurements, workouts and 7/30 day statistics. It runs four consecutive dictations and verifies that a late camera grant after closing never leaves a live track. The test only mocks permissions, dictation and provider replies. It does not claim verification of a physical iPhone, real credentials or paid flows.

