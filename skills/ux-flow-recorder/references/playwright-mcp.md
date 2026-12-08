# Playwright MCP Integration Guide

`ux-flow-recorder` works seamlessly with **`@playwright/mcp`** when you want step-by-step interactive agent exploration before or alongside automated recording.

## 1. Configure Playwright MCP

Copy or merge `config/playwright-mcp.json` into your MCP client configuration:

```json
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["@playwright/mcp@latest", "--viewport-size", "1440x900"]
    }
  }
}
```

For mobile recording (390×844), pass `--viewport-size 390x844` or call `browser_resize` at the start of the session.

## 2. Recommended Hybrid Pattern (MCP Explore -> Deterministic Record)

1. Use Playwright MCP's `browser_navigate` and `browser_snapshot` to interactively explore an unfamiliar site and verify the exact accessibility tree at each step (e.g., modals, dynamic drawers, SPA routes).
2. Translate the verified interactions into a `FlowPlan` JSON (`templates/flow-plan.template.json`).
3. Run `npx tsx scripts/cli.ts record --plan <plan.json> --out <dir> --viewport 390x844` to produce clean, stabilized, privacy-masked, deduplicated PNGs, `flow.json`, `action-log.json`, `summary.md`, and `viewer.html`.

## 3. Post-Processing Pure MCP Captures

If you captured screenshots directly via Playwright MCP's `browser_take_screenshot`, you can assemble a `flow.json` referencing those PNGs in `<dir>/screenshots/` and run:

```bash
npx tsx scripts/cli.ts dedupe --dir "<dir>"
npx tsx scripts/cli.ts viewer --flow "<dir>/flow.json"
```

This applies the exact same `pixelmatch` + perceptual dHash deduplication and generates the Mobbin-style interactive `viewer.html`.
