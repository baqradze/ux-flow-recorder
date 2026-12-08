# Contributing to UX Flow Recorder

Contributions from product designers, UX researchers, QA engineers, and automation developers are welcome!

## High-Impact Ways to Contribute

1. **Recorder & Stabilization Improvements (`skills/ux-flow-recorder/scripts/`)**
   - Improve UI stabilization heuristics (`stabilize.ts`), visual deduplication thresholds (`dedupe.ts`), or resilient locator fallback strategies (`recorder.ts`).
   - Keep safety guardrails (`safety.ts`) strict: never bypass CAPTCHAs, MFA/OTP prompts, payment submissions, or destructive confirmations.
2. **Interactive Viewer Enhancements (`skills/ux-flow-recorder/scripts/viewer.ts`)**
   - Keep `viewer.html` **100% self-contained** with zero external runtime dependencies so generated flow boards open cleanly from the local filesystem.
3. **Reference Documentation & Templates (`skills/ux-flow-recorder/references/`, `templates/`)**
   - Expand domain-specific flow discovery heuristics, Playwright MCP tips, or reusable `flow-plan.json` templates.
4. **Showcase Examples (`examples/`)**
   - Ensure all contributed example recordings contain zero real personal data (PII), zero credentials, and accurate `summary.md` honesty reports.

## Local Validation Checklist

Before opening a Pull Request:
- Verify `skills/ux-flow-recorder/SKILL.md` YAML frontmatter (`name` and `description`) remains valid and concise.
- Run typechecking inside the skill directory:
  ```bash
  cd skills/ux-flow-recorder
  npm install
  npm run typecheck
  ```
- Test `inspect` and `record` on a sample flow and verify that `screenshots/*.png`, `flow.json`, `action-log.json`, `summary.md`, and `viewer.html` are generated cleanly.
