# Flow Plan & `flow.json` Schema Reference

## 1. Input: `FlowPlan`

A `FlowPlan` JSON file describes the goal, viewport, completion criteria, and ordered steps to execute.

### Supported Actions (`FlowStepPlan.action`)

| Action | Required Fields | Notes |
| :--- | :--- | :--- |
| `navigate` | `url` | Navigates to URL and waits for `domcontentloaded` + UI stabilization. |
| `click` | `locator` | Scrolls into view and clicks. Supports `fallbackLocators`. |
| `fill` | `locator`, `value` | Clears and fills an input. Set `sensitive: true` for passwords/PII. |
| `type` | `locator`, `value` | Types character-by-character (useful for typeahead/search dropdowns). |
| `select` | `locator`, `value` | Selects a `<select>` option by value or label. |
| `press` | `key` (optional `locator`) | Presses a keyboard key (e.g., `Enter`, `Escape`, `Tab`). |
| `scroll` | `scrollDeltaY` or `scrollTarget` | Scrolls `"top"`, `"bottom"`, `"element"` (with `locator`), or by pixel delta. |
| `hover` | `locator` | Hovers an element (e.g., to reveal a dropdown menu or tooltip). |
| `check` / `uncheck` | `locator` | Toggles checkboxes or radio controls. |
| `wait` | `waitMs` or `waitForSelector` | Explicit wait for a selector or duration. |
| `screenshot` | — | Captures the current screen without performing a DOM action. |
| `pause_for_human` | `pauseReason` | Safely halts recording and documents the pause boundary. |

### Locator Specification (`LocatorSpec`)

Provide one primary strategy per locator:
- `{ "role": "button", "name": "Add to cart", "exact": false }`
- `{ "label": "Postal Code" }`
- `{ "placeholder": "Search..." }`
- `{ "text": "Checkout" }`
- `{ "testId": "checkout-btn" }`
- `{ "css": "#checkout" }`
- Optional `"index": 0` to disambiguate multiple matches.

---

## 2. Output: `flow.json`

Every recording emits `flow.json` (`schemaVersion: "1.0.0"`) with:

- **`screens[]`**: Deduplicated `ScreenNode` entries with `id`, `index`, `name`, `description`, `kind` (`page` | `modal` | `drawer` | `state_change` | `paused_gate`), `screenshotFile`, `url`, `pathname`, `viewport`, `domFingerprint`, `activeModals`, `stabilizationMs`, `diffFromPrevious`, and `safetyAlerts`.
- **`edges[]`**: Directional transitions (`fromScreenId` -> `toScreenId`) with `actionType`, `label`, `description`, `targetSummary`, `maskedValue`, `urlChanged`, `timestamp`, and `durationMs`.
- **`actionLog[]`**: Complete chronological record of every attempted step (including deduplicated, optional-skipped, paused, and failed steps).
- **`skippedCaptures[]`**: Every screenshot dropped by deduplication, with exact `changedPixelRatio`, `perceptualDistance`, and reason.
- **`summary`**: `status` (`completed` | `paused_for_human` | `partial` | `failed`), `statusReason`, `pauseReason`, step/screen counts, `totalDurationMs`, `completionCriteria`, and `honestyNote`.
