<p align="center">
  <img src="./assets/banner.svg" alt="UX Flow Recorder Banner" width="100%" />
</p>

<h1 align="center">UX Flow Recorder</h1>

<p align="center">
  <strong>An open-source AI Agent Skill &amp; Playwright CLI for autonomously recording real website user journeys and compiling them into Mobbin-style UX documentation.</strong>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-black.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Standard-SKILL.md-09090B" alt="SKILL.md Standard" />
  <img src="https://img.shields.io/badge/Engine-Playwright_%2B_MCP-18181B" alt="Playwright + MCP" />
  <img src="https://img.shields.io/badge/Works_With-Antigravity_%7C_Claude_Code_%7C_Cursor_%7C_Codex-27272A" alt="Compatible Agents" />
</p>

---

## Why This Exists

Capturing clean, reproducible UX flows for product audits, competitive teardowns, or design documentation is tedious by hand—and brittle with naive screenshot scripts.

**UX Flow Recorder** pairs your AI agent's intelligence with a deterministic Playwright recording engine (no external AI API keys required) to produce complete **Mobbin-style UX documentation** from a single prompt:

1. **Inspect Before Acting**: Captures live DOM + accessibility snapshots (`inspect`) so the agent selects resilient locators (`role`, `label`, `testId`, `placeholder`, fallback CSS) instead of guessing selectors.
2. **Auto-Discovers Likely Flows**: Give it just a URL without specifying a flow, and it inspects the live homepage to propose **3–5 high-value user journeys** tailored to that site's domain.
3. **Smart UI Stabilization & Deduplication**: Waits for network quiet, web fonts, images, and animations to settle, then runs hybrid visual + state deduplication (`pixelmatch` + 64-bit perceptual dHash + DOM/modal fingerprint) to drop redundant frames while keeping subtle UI state changes.
4. **Built-In Safety & Privacy Guardrails**:
   - Always pauses cleanly (`paused_for_human`) before payment submissions, CAPTCHAs, MFA/OTP prompts, or destructive actions.
   - Automatically applies privacy redaction overlays over sensitive inputs (`password`, card numbers, CVVs, PII) before taking screenshots.
5. **Zero-Dependency Interactive Viewer**: Emits a self-contained `viewer.html` with zoom, pan, chronological step navigation, full-size lightbox preview, and dark/light mode.

---

## Generated Output Bundle

Every recording is organized into a dedicated per-project folder (`recordings/<project-slug>/<flow-slug>/`) so you can record multiple websites or projects in the same workspace without mixing files:

| Artifact | Purpose |
| :--- | :--- |
| `screenshots/*.png` | Original deduplicated PNG captures at exact target viewport (`mobile`, `desktop`, `tablet`, or custom `WxH`) |
| `viewer.html` | Self-contained Mobbin-style interactive flow viewer (zoom, pan, transitions, lightbox, dark/light mode) |
| `flow.json` | Structured screen nodes, directional transition edges, visual diff metrics, and honesty status |
| `action-log.json` | Chronological log of every attempted step, retries, timings, and masked input values |
| `summary.md` | Human-readable flow report with screen index, transitions, deduplicated skips, and pause boundary |

---

## Installation

### Prerequisites

- **Node.js 20+**
- **Playwright Chromium** (installed once inside the skill directory):
  ```bash
  cd ~/.gemini/config/skills/ux-flow-recorder   # or your chosen install path
  npm install
  npx playwright install chromium
  ```

### Option 1: Universal `skills` CLI (Antigravity, Claude Code, Cursor, Codex, Windsurf)

```bash
npx skills add baqradze/ux-flow-recorder
```

### Option 2: Google Antigravity (Global Skill or Native Plugin)

**As a Global Skill:**
```bash
git clone https://github.com/baqradze/ux-flow-recorder.git
cp -r ux-flow-recorder/skills/ux-flow-recorder ~/.gemini/config/skills/
cd ~/.gemini/config/skills/ux-flow-recorder && npm install && npx playwright install chromium
```

**As a Native Antigravity Plugin (includes `plugin.json` + custom icon):**
```bash
git clone https://github.com/baqradze/ux-flow-recorder.git ~/.gemini/config/plugins/ux-flow-recorder
cd ~/.gemini/config/plugins/ux-flow-recorder/skills/ux-flow-recorder && npm install && npx playwright install chromium
```

### Option 3: Claude Code / Codex Manual Install

```bash
# Claude Code
cp -r skills/ux-flow-recorder ~/.claude/skills/

# Codex / .agents standard
cp -r skills/ux-flow-recorder ~/.agents/skills/
```

---

## Quick Start Prompts

Once installed, trigger the skill naturally in your agent chat:

- **Record a specific checkout flow on desktop:**
  > *"Record the event ticket checkout flow of https://example-tickets.com/ on a desktop viewport of 1920x1080."*
- **Record a mobile shopping journey:**
  > *"Capture the mobile (390x844) search-to-checkout UX flow on https://demowebshop.tricentis.com and stop before submitting payment."*
- **Auto-discover flows when you only have a URL:**
  > *"Explore https://example.com on desktop and suggest the most important user flows to record."*
- **Record a logged-in app via existing Chrome session:**
  > *"Record the project creation flow on https://app.example.com using my open Chrome browser at http://127.0.0.1:9222."*

---

## CLI Commands (Direct Usage)

You can also run the recording engine directly from `skills/ux-flow-recorder/`:

```bash
# Inspect live DOM & accessibility snapshot
npx tsx scripts/cli.ts inspect --url "https://example.com" --viewport 1920x1080

# Inspect a stateful post-action page using a partial flow plan
npx tsx scripts/cli.ts inspect --plan "./flow-plan.json" --viewport 1920x1080

# Execute a full recording and compile outputs (organized per project)
npx tsx scripts/cli.ts record --plan "./recordings/<project-slug>/<flow-slug>/flow-plan.json" --out "./recordings/<project-slug>/<flow-slug>" --viewport 1920x1080

# Re-run deduplication or regenerate viewer.html after editing flow.json
npx tsx scripts/cli.ts dedupe --dir "./recordings/<project-slug>/<flow-slug>"
npx tsx scripts/cli.ts viewer --flow "./recordings/<project-slug>/<flow-slug>/flow.json"

# Capture an authenticated session in a visible Chromium window
npx tsx scripts/cli.ts login --url "https://example.com/login" --save-state "./recordings/<project-slug>/auth-state.json" --viewport desktop
```

---

## Live Example Showcase

Open [`examples/demo-checkout-mobile/viewer.html`](./examples/demo-checkout-mobile/viewer.html) directly in Chrome or Edge to explore a complete recorded mobile checkout flow (`390×844`) with 7 deduplicated screens, transition cards, zoom/pan controls, and lightbox preview.

---

## Repository Structure

```text
ux-flow-recorder/
├── plugin.json                                   # Native Antigravity Plugin manifest
├── assets/
│   ├── banner.svg                                # Repository hero banner
│   └── logo.svg                                  # 128x128 square plugin icon
├── skills/
│   └── ux-flow-recorder/
│       ├── SKILL.md                              # Core agent workflow, auto-discovery & safety rules
│       ├── package.json                          # Playwright, pixelmatch, pngjs & tsx scripts
│       ├── tsconfig.json                         # TypeScript configuration
│       ├── config/
│       │   ├── default-config.json               # Default viewports, stabilization & dedupe thresholds
│       │   └── playwright-mcp.json               # Optional @playwright/mcp server config
│       ├── references/
│       │   ├── flow-schema.md                    # FlowPlan & flow.json schema reference
│       │   ├── playwright-mcp.md                 # Playwright MCP integration guide
│       │   └── safety-and-auth.md                # Human-in-the-loop stops, redaction & auth sessions
│       ├── scripts/
│       │   ├── cli.ts                            # CLI entrypoint (inspect, record, dedupe, viewer, login)
│       │   ├── inspect.ts                        # Live DOM + accessibility snapshot inspector
│       │   ├── recorder.ts                       # Action executor, retry & cookie-banner recovery
│       │   ├── stabilize.ts                      # Network, font, animation & DOM quiet waiter
│       │   ├── safety.ts                         # CAPTCHA/MFA detection & privacy redaction overlays
│       │   ├── dedupe.ts                         # Pixelmatch + perceptual dHash + DOM deduplicator
│       │   ├── viewer.ts                         # Self-contained Mobbin-style HTML viewer generator
│       │   ├── config.ts                         # Config loader & viewport resolver
│       │   └── types.ts                          # TypeScript interfaces
│       └── templates/
│           └── flow-plan.template.json           # Starter FlowPlan template
└── examples/
    ├── demo-checkout-plan.json                   # Example FlowPlan JSON
    └── demo-checkout-mobile/                     # Complete runnable mobile checkout recording
```

---

## License

Released under the [MIT License](./LICENSE). Free for personal research, product audits, design systems, and commercial workflows.
