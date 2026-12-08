# Changelog

All notable changes to **UX Flow Recorder** are documented in this file.

## [1.0.0] - 2026-12-08

### Added
- **Autonomous UX Flow Recording Engine** (`skills/ux-flow-recorder/scripts/`):
  - `inspect` — Live DOM + accessibility snapshot inspector supporting both single URLs and stateful multi-step `flow-plan.json` probes.
  - `record` — Playwright-powered step executor with retries, cookie-banner recovery, UI stabilization (network quiet, fonts/images, finite animations, DOM mutation quiet window), and human-in-the-loop safety stops.
  - `dedupe` — Hybrid visual & state deduplication using `pixelmatch`, 64-bit perceptual dHash, and DOM/URL/modal fingerprints.
  - `viewer` — Self-contained Mobbin-style interactive HTML flow viewer with zoom, pan, chronological navigation, full-size lightbox preview, and dark/light mode.
  - `login` & `--cdp-url` — Support for authenticated user flows via saved Playwright storage state or attaching to an existing Chrome/Edge debugging session.
- **Auto-Discovery of Likely User Flows** in `SKILL.md`: When a user provides a URL without naming a specific flow, the agent inspects the live site and proposes 3–5 high-value candidate flows based on the site's domain and CTAs.
- **Built-in Safety & Privacy Guardrails**: Automatic pauses before payment submissions, CAPTCHAs, MFA/OTP prompts, and destructive actions, plus automatic visual redaction overlays on sensitive inputs.
- **Dual Packaging**: Compatible with both `npx skills add` (`skills/ux-flow-recorder/SKILL.md`) and Google Antigravity Plugins (`plugin.json`).
- **Runnable Example**: Included `examples/demo-checkout-mobile/` with full screenshots, `flow.json`, `summary.md`, and `viewer.html`.
