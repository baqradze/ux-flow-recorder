import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright";
import { loadDefaultConfig, resolveViewport } from "./config.js";
import { compareScreenshots } from "./dedupe.js";
import { inspectPage } from "./inspect.js";
import {
  applyScreenshotPrivacyMask,
  checkPlannedActionSafety,
  maskSensitiveValue,
  removeScreenshotPrivacyMask,
  sanitizeUntrustedText
} from "./safety.js";
import { waitForUiStabilization } from "./stabilize.js";
import type {
  ActionLogEntry,
  CompletionStatus,
  FlowDocument,
  FlowEdge,
  FlowPlan,
  FlowStepPlan,
  LocatorSpec,
  PageInspectionResult,
  PauseReason,
  RecorderConfig,
  ScreenKind,
  ScreenNode,
  SkippedCapture,
  ViewportConfig
} from "./types.js";
import { generateHtmlViewer } from "./viewer.js";

export interface RecordOptions {
  plan: FlowPlan;
  outputDir: string;
  viewportOverride?: string;
  storageStatePath?: string;
  userDataDir?: string;
  cdpUrl?: string;
  headed?: boolean;
  configOverrides?: Partial<RecorderConfig>;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "screen";
}

function summarizeLocator(locator?: LocatorSpec): string | undefined {
  if (!locator) return undefined;
  if (locator.role && locator.name) return `${locator.role} "${locator.name}"`;
  if (locator.label) return `label "${locator.label}"`;
  if (locator.placeholder) return `placeholder "${locator.placeholder}"`;
  if (locator.text) return `text "${locator.text}"`;
  if (locator.testId) return `testId "${locator.testId}"`;
  if (locator.css) return `css "${locator.css}"`;
  if (locator.role) return `role "${locator.role}"`;
  return undefined;
}

export function resolveLocator(page: Page, spec: LocatorSpec): Locator {
  let loc: Locator;
  if (spec.testId) {
    loc = page.getByTestId(spec.testId);
  } else if (spec.role) {
    loc = page.getByRole(spec.role as Parameters<Page["getByRole"]>[0], {
      name: spec.name,
      exact: spec.exact
    });
  } else if (spec.label) {
    loc = page.getByLabel(spec.label, { exact: spec.exact });
  } else if (spec.placeholder) {
    loc = page.getByPlaceholder(spec.placeholder, { exact: spec.exact });
  } else if (spec.text) {
    loc = page.getByText(spec.text, { exact: spec.exact });
  } else if (spec.css) {
    loc = page.locator(spec.css);
  } else {
    throw new Error("LocatorSpec must specify one of: role, label, placeholder, text, testId, or css.");
  }

  if (typeof spec.index === "number") {
    return loc.nth(spec.index);
  }
  return loc.first();
}

async function resolveWorkingLocator(
  page: Page,
  primary: LocatorSpec,
  fallbacks: LocatorSpec[] = [],
  timeoutMs: number
): Promise<{ locator: Locator; usedSpec: LocatorSpec }> {
  const candidates = [primary, ...fallbacks];
  let lastError: unknown;

  for (const spec of candidates) {
    const loc = resolveLocator(page, spec);
    try {
      await loc.waitFor({ state: "visible", timeout: Math.min(timeoutMs, 5000) });
      return { locator: loc, usedSpec: spec };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Could not find visible element for ${summarizeLocator(primary)}`);
}

function deriveScreenName(
  step: FlowStepPlan,
  inspection: PageInspectionResult,
  screenNumber: number,
  pausedReason?: PauseReason
): string {
  if (step.screenName) {
    return pausedReason ? `${step.screenName} (Paused)` : step.screenName;
  }

  if (inspection.activeModals.length > 0) {
    const modalTitle = inspection.activeModals[0].slice(0, 48);
    return `Modal — ${modalTitle}`;
  }

  if (inspection.headings.length > 0) {
    const heading = inspection.headings[0].slice(0, 52);
    return pausedReason ? `${heading} (Paused)` : heading;
  }

  if (inspection.pathname === "/" || inspection.pathname === "") {
    return inspection.title ? `Home — ${inspection.title.slice(0, 40)}` : "Homepage";
  }

  const segment = inspection.pathname
    .split("?")[0]
    .split("/")
    .filter(Boolean)
    .pop();
  if (segment) {
    const clean = segment
      .replace(/\.html?$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return pausedReason ? `${clean} (Paused)` : clean;
  }

  return `Screen ${screenNumber}`;
}

function deriveScreenKind(
  step: FlowStepPlan,
  inspection: PageInspectionResult,
  urlChanged: boolean,
  pausedReason?: PauseReason
): ScreenKind {
  if (pausedReason) return "paused_gate";
  if (step.screenKind) return step.screenKind;
  if (inspection.activeModals.length > 0) return "modal";
  if (!urlChanged && step.action !== "navigate") return "state_change";
  return "page";
}

function buildActionLabel(step: FlowStepPlan, maskedValue?: string): string {
  const target = summarizeLocator(step.locator);
  switch (step.action) {
    case "navigate":
      return `Navigate to ${step.url ?? "page"}`;
    case "click":
      return step.locator?.name
        ? `Click "${step.locator.name}"`
        : step.locator?.text
          ? `Click "${step.locator.text}"`
          : step.description;
    case "fill":
    case "type":
      return `Enter ${maskedValue ?? "[text]"}${target ? ` in ${target}` : ""}`;
    case "select":
      return `Select "${maskedValue ?? ""}"${target ? ` in ${target}` : ""}`;
    case "press":
      return `Press ${step.key ?? "Enter"}`;
    case "scroll":
      return step.scrollTarget
        ? `Scroll to ${step.scrollTarget}`
        : `Scroll ${step.scrollDeltaY && step.scrollDeltaY < 0 ? "up" : "down"}`;
    case "hover":
      return `Hover ${target ?? "element"}`;
    case "check":
      return `Check ${target ?? "option"}`;
    case "uncheck":
      return `Uncheck ${target ?? "option"}`;
    case "pause_for_human":
      return `Paused (${step.pauseReason ?? "human_review"})`;
    default:
      return step.description;
  }
}

async function dismissSafeCookieBannerIfBlocking(page: Page): Promise<boolean> {
  const safeSelectors = [
    'button:has-text("Accept all")',
    'button:has-text("Accept cookies")',
    'button:has-text("Allow all")',
    'button[aria-label*="Close" i][class*="cookie" i]'
  ];
  for (const sel of safeSelectors) {
    const btn = page.locator(sel).first();
    try {
      if (await btn.isVisible({ timeout: 400 })) {
        await btn.click({ timeout: 1500 });
        await page.waitForTimeout(250);
        return true;
      }
    } catch {
      // Ignore
    }
  }
  return false;
}

export async function executeStepAction(
  page: Page,
  step: FlowStepPlan,
  config: RecorderConfig
): Promise<void> {
  const timeout = config.limits.stepTimeoutMs;

  switch (step.action) {
    case "navigate": {
      if (!step.url) throw new Error("navigate step requires url");
      await page.goto(step.url, {
        waitUntil: "domcontentloaded",
        timeout: config.limits.navigationTimeoutMs
      });
      break;
    }
    case "click": {
      if (!step.locator) throw new Error("click step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.scrollIntoViewIfNeeded({ timeout });
      await locator.click({ timeout });
      break;
    }
    case "fill": {
      if (!step.locator) throw new Error("fill step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.scrollIntoViewIfNeeded({ timeout });
      await locator.fill(step.value ?? "", { timeout });
      break;
    }
    case "type": {
      if (!step.locator) throw new Error("type step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.scrollIntoViewIfNeeded({ timeout });
      await locator.click({ timeout });
      await locator.pressSequentially(step.value ?? "", { delay: 35, timeout });
      break;
    }
    case "select": {
      if (!step.locator) throw new Error("select step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.selectOption(step.value ?? "", { timeout });
      break;
    }
    case "press": {
      const key = step.key ?? "Enter";
      if (step.locator) {
        const { locator } = await resolveWorkingLocator(
          page,
          step.locator,
          step.fallbackLocators,
          timeout
        );
        await locator.press(key, { timeout });
      } else {
        await page.keyboard.press(key);
      }
      break;
    }
    case "scroll": {
      if (step.scrollTarget === "element" && step.locator) {
        const { locator } = await resolveWorkingLocator(
          page,
          step.locator,
          step.fallbackLocators,
          timeout
        );
        await locator.scrollIntoViewIfNeeded({ timeout });
      } else if (step.scrollTarget === "top") {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      } else if (step.scrollTarget === "bottom") {
        await page.evaluate(() =>
          window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" })
        );
      } else {
        const dy = step.scrollDeltaY ?? 500;
        await page.evaluate((delta) => window.scrollBy({ top: delta, behavior: "instant" }), dy);
      }
      break;
    }
    case "hover": {
      if (!step.locator) throw new Error("hover step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.hover({ timeout });
      break;
    }
    case "check": {
      if (!step.locator) throw new Error("check step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.check({ timeout });
      break;
    }
    case "uncheck": {
      if (!step.locator) throw new Error("uncheck step requires locator");
      const { locator } = await resolveWorkingLocator(
        page,
        step.locator,
        step.fallbackLocators,
        timeout
      );
      await locator.uncheck({ timeout });
      break;
    }
    case "wait": {
      if (step.waitForSelector) {
        await page.waitForSelector(step.waitForSelector, {
          state: "visible",
          timeout
        });
      } else {
        await page.waitForTimeout(step.waitMs ?? 800);
      }
      break;
    }
    case "screenshot":
    case "pause_for_human": {
      // No DOM mutation; screenshot/pause handled by caller
      break;
    }
  }
}

export function renderSummaryMarkdown(flow: FlowDocument): string {
  const statusEmoji =
    flow.summary.status === "completed"
      ? "COMPLETED"
      : flow.summary.status === "paused_for_human"
        ? "PAUSED FOR HUMAN"
        : flow.summary.status === "partial"
          ? "PARTIAL"
          : "FAILED";

  const lines: string[] = [
    `# ${flow.name}`,
    "",
    `**Status:** \`${statusEmoji}\` — ${flow.summary.statusReason}`,
    `**Start URL:** ${flow.startUrl}`,
    `**Viewport:** ${flow.viewport.label} (${flow.viewport.width}x${flow.viewport.height})`,
    `**Recorded At:** ${flow.recordedAt}`,
    `**Authenticated Session:** ${flow.authenticatedSession ? "Yes" : "No"}`,
    "",
    "## Instruction",
    "",
    `> ${flow.instruction}`,
    "",
    "## Recording Metrics",
    "",
    `| Metric | Value |`,
    `| :--- | :--- |`,
    `| Planned Steps | ${flow.summary.plannedSteps} |`,
    `| Executed Steps | ${flow.summary.executedSteps} |`,
    `| Successful Steps | ${flow.summary.successfulSteps} |`,
    `| Failed Steps | ${flow.summary.failedSteps} |`,
    `| Captured Screens (Deduplicated) | ${flow.summary.capturedScreens} |`,
    `| Skipped Duplicate Captures | ${flow.summary.deduplicatedCaptures} |`,
    `| Total Duration | ${(flow.summary.totalDurationMs / 1000).toFixed(2)}s |`,
    "",
    "## Captured Screens",
    ""
  ];

  for (const screen of flow.screens) {
    lines.push(
      `${screen.index}. **${screen.name}** (\`${screen.kind}\`) — \`${screen.pathname}\` -> \`screenshots/${screen.screenshotFile}\``
    );
    if (screen.description) {
      lines.push(`   - ${screen.description}`);
    }
  }

  lines.push("", "## Flow Transitions", "");
  if (flow.edges.length === 0) {
    lines.push("_No transitions recorded._");
  } else {
    for (const edge of flow.edges) {
      const from = flow.screens.find((s) => s.id === edge.fromScreenId);
      const to = flow.screens.find((s) => s.id === edge.toScreenId);
      lines.push(
        `- **${from?.name ?? edge.fromScreenId}** -> **${to?.name ?? edge.toScreenId}**: ${edge.label} (${edge.durationMs}ms)`
      );
    }
  }

  if (flow.skippedCaptures.length > 0) {
    lines.push("", "## Deduplicated (Skipped) Captures", "");
    for (const skip of flow.skippedCaptures) {
      lines.push(
        `- Step ${skip.stepIndex + 1} (${skip.actionDescription}): ${skip.reason}`
      );
    }
  }

  lines.push("", "## Integrity & Honesty Note", "", flow.summary.honestyNote, "");
  return lines.join("\n");
}

export async function recordFlow(options: RecordOptions): Promise<FlowDocument> {
  const defaultConfig = loadDefaultConfig();
  const config: RecorderConfig = {
    ...defaultConfig,
    ...options.configOverrides,
    limits: { ...defaultConfig.limits, ...options.configOverrides?.limits },
    stabilization: {
      ...defaultConfig.stabilization,
      ...options.configOverrides?.stabilization
    },
    deduplication: {
      ...defaultConfig.deduplication,
      ...options.configOverrides?.deduplication
    },
    safety: { ...defaultConfig.safety, ...options.configOverrides?.safety }
  };

  const viewport: ViewportConfig = resolveViewport(
    config,
    options.viewportOverride ?? options.plan.viewport
  );

  const outputDir = path.resolve(options.outputDir);
  const screenshotsDir = path.join(outputDir, "screenshots");
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const flowId = `flow-${Date.now()}`;
  const startedAt = Date.now();
  const maxSteps = Math.min(options.plan.maxSteps ?? config.limits.maxSteps, config.limits.maxSteps);

  const screens: ScreenNode[] = [];
  const edges: FlowEdge[] = [];
  const actionLog: ActionLogEntry[] = [];
  const skippedCaptures: SkippedCapture[] = [];

  let status: CompletionStatus = "completed";
  let statusReason = "All planned steps completed successfully.";
  let pauseReason: PauseReason | undefined;

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let context: BrowserContext;
  let page: Page;
  const isCdp = Boolean(options.cdpUrl);

  if (options.cdpUrl) {
    browser = await chromium.connectOverCDP(options.cdpUrl);
    context =
      browser.contexts()[0] ??
      (await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.deviceScaleFactor,
        isMobile: viewport.isMobile,
        hasTouch: viewport.hasTouch
      }));
    page = await context.newPage();
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
  } else if (options.userDataDir) {
    context = await chromium.launchPersistentContext(path.resolve(options.userDataDir), {
      headless: !options.headed,
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch
    });
    page = context.pages()[0] ?? (await context.newPage());
  } else {
    browser = await chromium.launch({ headless: !options.headed });
    context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch,
      storageState:
        options.storageStatePath && fs.existsSync(options.storageStatePath)
          ? options.storageStatePath
          : undefined
    });
    page = context.pages()[0] ?? (await context.newPage());
  }
  let lastScreen: ScreenNode | undefined;
  let lastActionPendingEdge:
    | {
        step: FlowStepPlan;
        maskedValue?: string;
        durationMs: number;
        urlBefore: string;
        timestamp: string;
      }
    | undefined;

  try {
    const stepsToRun = options.plan.steps.slice(0, maxSteps);
    if (options.plan.steps.length > maxSteps) {
      status = "partial";
      statusReason = `Stopped at maxSteps limit (${maxSteps} of ${options.plan.steps.length} planned steps).`;
    }

    for (let i = 0; i < stepsToRun.length; i++) {
      const step = stepsToRun[i];
      const stepId = step.id ?? `step-${String(i + 1).padStart(2, "0")}`;
      const stepStart = Date.now();
      const urlBefore = page.url();
      const targetHint = `${step.description} ${summarizeLocator(step.locator) ?? ""}`;
      const maskedValue = config.safety.maskSensitiveInputs
        ? maskSensitiveValue(step.value, targetHint, Boolean(step.sensitive))
        : step.value;

      // 1. Pre-action safety check (payment submission / destructive action / explicit pause)
      const plannedSafetyAlert = checkPlannedActionSafety(step, {
        pauseOnPaymentSubmit: config.safety.pauseOnPaymentSubmit,
        pauseOnDestructiveAction: config.safety.pauseOnDestructiveAction
      });

      if (plannedSafetyAlert) {
        status = "paused_for_human";
        pauseReason = plannedSafetyAlert.reason;
        statusReason = plannedSafetyAlert.evidence;

        // Capture the current screen before stopping so the flow documents the exact stop point
        const stabilizationMs = await waitForUiStabilization(page, config.stabilization);
        const inspection = await inspectPage(page, config.safety);
        const screenIdx = screens.length + 1;
        const screenName = deriveScreenName(step, inspection, screenIdx, pauseReason);
        const screenshotFile = `${String(screenIdx).padStart(2, "0")}-${slugify(screenName)}.png`;
        const screenshotPath = path.join(screenshotsDir, screenshotFile);

        if (config.safety.blurSensitiveInScreenshots) {
          await applyScreenshotPrivacyMask(page);
        }
        await page.screenshot({ path: screenshotPath, fullPage: Boolean(step.fullPage) });
        if (config.safety.blurSensitiveInScreenshots) {
          await removeScreenshotPrivacyMask(page);
        }

        let shouldSave = true;
        let comparison = undefined;
        if (lastScreen) {
          comparison = compareScreenshots(
            lastScreen.screenshotPath,
            screenshotPath,
            config.deduplication,
            {
              previousUrl: lastScreen.url,
              currentUrl: inspection.url,
              previousModals: lastScreen.activeModals,
              currentModals: inspection.activeModals,
              previousDomFingerprint: lastScreen.domFingerprint,
              currentDomFingerprint: inspection.domFingerprint
            }
          );
          // If visually identical to the previous screen, annotate the previous screen as the pause gate instead of duplicating
          if (comparison.isDuplicate) {
            fs.unlinkSync(screenshotPath);
            shouldSave = false;
            lastScreen.kind = "paused_gate";
            lastScreen.safetyAlerts = [
              ...(lastScreen.safetyAlerts ?? []),
              plannedSafetyAlert
            ];
            skippedCaptures.push({
              stepIndex: i,
              stepId,
              actionDescription: step.description,
              url: inspection.url,
              reason: `Paused on same screen as ${lastScreen.id}: ${comparison.reason}`,
              comparison,
              timestamp: new Date().toISOString()
            });
          }
        }

        let capturedScreenId: string | undefined = lastScreen?.id;
        if (shouldSave) {
          const node: ScreenNode = {
            id: `screen-${String(screenIdx).padStart(2, "0")}`,
            index: screenIdx,
            name: screenName,
            description: step.screenDescription ?? plannedSafetyAlert.evidence,
            kind: "paused_gate",
            screenshotPath,
            screenshotFile,
            url: inspection.url,
            pathname: inspection.pathname,
            pageTitle: inspection.title,
            viewport: {
              width: viewport.width,
              height: viewport.height,
              preset: viewport.name,
              isMobile: viewport.isMobile
            },
            domFingerprint: inspection.domFingerprint,
            activeModals: inspection.activeModals,
            capturedAt: new Date().toISOString(),
            stabilizationMs,
            diffFromPrevious: comparison,
            safetyAlerts: [plannedSafetyAlert]
          };
          screens.push(node);
          if (lastScreen) {
            edges.push({
              id: `edge-${String(edges.length + 1).padStart(2, "0")}`,
              fromScreenId: lastScreen.id,
              toScreenId: node.id,
              actionType: step.action,
              label: buildActionLabel(step, maskedValue),
              description: step.description,
              targetSummary: summarizeLocator(step.locator),
              maskedValue,
              urlChanged: lastScreen.url !== node.url,
              timestamp: new Date().toISOString(),
              durationMs: Date.now() - stepStart
            });
          }
          lastScreen = node;
          capturedScreenId = node.id;
        }

        actionLog.push({
          stepIndex: i,
          stepId,
          action: step.action,
          description: step.description,
          targetSummary: summarizeLocator(step.locator),
          maskedValue,
          status: "paused",
          attempts: 1,
          durationMs: Date.now() - stepStart,
          urlBefore,
          urlAfter: page.url(),
          screenId: capturedScreenId,
          pauseReason,
          timestamp: new Date().toISOString()
        });
        break;
      }

      // 2. Execute action with retries and safe recovery
      let attempts = 0;
      let succeeded = false;
      let lastErrMsg: string | undefined;
      const maxAttempts = config.limits.maxRetriesPerStep + 1;

      while (attempts < maxAttempts && !succeeded) {
        attempts++;
        try {
          await executeStepAction(page, step, config);
          succeeded = true;
        } catch (err) {
          lastErrMsg = err instanceof Error ? err.message : String(err);
          if (attempts < maxAttempts) {
            await dismissSafeCookieBannerIfBlocking(page);
            await page.waitForTimeout(400);
          }
        }
      }

      if (!succeeded) {
        actionLog.push({
          stepIndex: i,
          stepId,
          action: step.action,
          description: step.description,
          targetSummary: summarizeLocator(step.locator),
          maskedValue,
          status: step.optional ? "skipped" : "failed",
          attempts,
          durationMs: Date.now() - stepStart,
          urlBefore,
          urlAfter: page.url(),
          error: sanitizeUntrustedText(lastErrMsg ?? "Unknown error", 240),
          timestamp: new Date().toISOString()
        });

        if (step.optional) {
          continue;
        }

        status = screens.length > 0 ? "partial" : "failed";
        statusReason = `Step ${i + 1} ("${step.description}") failed after ${attempts} attempts: ${sanitizeUntrustedText(lastErrMsg ?? "Unknown error", 180)}`;
        break;
      }

      // 3. Stabilize UI & inspect DOM/a11y + live safety triggers (CAPTCHA / MFA)
      const stabilizationMs = await waitForUiStabilization(page, config.stabilization);
      const inspection = await inspectPage(page, config.safety);
      const durationMs = Date.now() - stepStart;

      const blockingLiveAlert = inspection.safetyAlerts.find(
        (a) => a.reason === "captcha" || a.reason === "mfa"
      );

      const shouldCapture = step.captureScreenshot !== false || Boolean(blockingLiveAlert);
      let capturedScreenId: string | undefined;
      let deduplicated = false;
      let dedupeReason: string | undefined;

      if (shouldCapture) {
        const screenIdx = screens.length + 1;
        const screenName = deriveScreenName(
          step,
          inspection,
          screenIdx,
          blockingLiveAlert?.reason
        );
        const screenshotFile = `${String(screenIdx).padStart(2, "0")}-${slugify(screenName)}.png`;
        const screenshotPath = path.join(screenshotsDir, screenshotFile);

        if (config.safety.blurSensitiveInScreenshots) {
          await applyScreenshotPrivacyMask(page);
        }
        await page.screenshot({ path: screenshotPath, fullPage: Boolean(step.fullPage) });
        if (config.safety.blurSensitiveInScreenshots) {
          await removeScreenshotPrivacyMask(page);
        }

        let comparison = undefined;
        let isDup = false;
        if (lastScreen) {
          comparison = compareScreenshots(
            lastScreen.screenshotPath,
            screenshotPath,
            config.deduplication,
            {
              previousUrl: lastScreen.url,
              currentUrl: inspection.url,
              previousModals: lastScreen.activeModals,
              currentModals: inspection.activeModals,
              previousDomFingerprint: lastScreen.domFingerprint,
              currentDomFingerprint: inspection.domFingerprint
            }
          );
          isDup = comparison.isDuplicate && !blockingLiveAlert;
        }

        if (isDup && comparison) {
          fs.unlinkSync(screenshotPath);
          deduplicated = true;
          dedupeReason = comparison.reason;
          skippedCaptures.push({
            stepIndex: i,
            stepId,
            actionDescription: step.description,
            url: inspection.url,
            reason: comparison.reason,
            comparison,
            timestamp: new Date().toISOString()
          });
          // Remember meaningful DOM actions (not no-op screenshot/wait) so the next edge reflects what happened
          if (step.action !== "screenshot" && step.action !== "wait") {
            lastActionPendingEdge = {
              step,
              maskedValue,
              durationMs,
              urlBefore,
              timestamp: new Date().toISOString()
            };
          }
        } else {
          const urlChanged = lastScreen ? lastScreen.url !== inspection.url : true;
          const node: ScreenNode = {
            id: `screen-${String(screenIdx).padStart(2, "0")}`,
            index: screenIdx,
            name: screenName,
            description: step.screenDescription ?? step.description,
            kind: deriveScreenKind(step, inspection, urlChanged, blockingLiveAlert?.reason),
            screenshotPath,
            screenshotFile,
            url: inspection.url,
            pathname: inspection.pathname,
            pageTitle: inspection.title,
            viewport: {
              width: viewport.width,
              height: viewport.height,
              preset: viewport.name,
              isMobile: viewport.isMobile
            },
            domFingerprint: inspection.domFingerprint,
            activeModals: inspection.activeModals,
            capturedAt: new Date().toISOString(),
            stabilizationMs,
            diffFromPrevious: comparison,
            safetyAlerts: inspection.safetyAlerts.length > 0 ? inspection.safetyAlerts : undefined
          };
          screens.push(node);

          if (lastScreen) {
            const edgeLabel = lastActionPendingEdge
              ? `${buildActionLabel(lastActionPendingEdge.step, lastActionPendingEdge.maskedValue)} -> ${buildActionLabel(step, maskedValue)}`
              : buildActionLabel(step, maskedValue);
            edges.push({
              id: `edge-${String(edges.length + 1).padStart(2, "0")}`,
              fromScreenId: lastScreen.id,
              toScreenId: node.id,
              actionType: step.action,
              label: edgeLabel,
              description: step.description,
              targetSummary: summarizeLocator(step.locator),
              maskedValue,
              urlChanged,
              timestamp: new Date().toISOString(),
              durationMs
            });
          }
          lastScreen = node;
          lastActionPendingEdge = undefined;
          capturedScreenId = node.id;
        }
      } else {
        lastActionPendingEdge = {
          step,
          maskedValue,
          durationMs,
          urlBefore,
          timestamp: new Date().toISOString()
        };
      }

      actionLog.push({
        stepIndex: i,
        stepId,
        action: step.action,
        description: step.description,
        targetSummary: summarizeLocator(step.locator),
        maskedValue,
        status: blockingLiveAlert ? "paused" : "success",
        attempts,
        durationMs,
        urlBefore,
        urlAfter: inspection.url,
        screenId: capturedScreenId,
        deduplicated: deduplicated || undefined,
        dedupeReason,
        pauseReason: blockingLiveAlert?.reason,
        timestamp: new Date().toISOString()
      });

      if (blockingLiveAlert) {
        status = "paused_for_human";
        pauseReason = blockingLiveAlert.reason;
        statusReason = blockingLiveAlert.evidence;
        break;
      }
    }
  } finally {
    if (isCdp) {
      await page.close().catch(() => {});
      if (browser) {
        await browser.close().catch(() => {});
      }
    } else {
      await context.close();
      if (browser) {
        await browser.close();
      }
    }
  }

  const totalDurationMs = Date.now() - startedAt;
  const successfulSteps = actionLog.filter((a) => a.status === "success").length;
  const failedSteps = actionLog.filter((a) => a.status === "failed").length;

  const honestyNote =
    status === "completed"
      ? `All ${screens.length} screens were genuinely captured from live browser states (${skippedCaptures.length} redundant captures removed by deduplication). No screens were fabricated.`
      : status === "paused_for_human"
        ? `Recording stopped honestly at a human-required gate (${pauseReason}). All ${screens.length} captured screens are genuine live states up to the pause boundary.`
        : `Recording did not complete all planned steps (${status}). Only the ${screens.length} screens genuinely captured before stopping are included; no missing screens were fabricated.`;

  const flowDoc: FlowDocument = {
    schemaVersion: "1.0.0",
    id: flowId,
    name: options.plan.name,
    description: options.plan.description,
    instruction: options.plan.instruction,
    startUrl: options.plan.startUrl,
    recordedAt: new Date().toISOString(),
    viewport,
    authenticatedSession: Boolean(options.storageStatePath || options.userDataDir || options.cdpUrl),
    screens,
    edges,
    actionLog,
    skippedCaptures,
    summary: {
      status,
      statusReason,
      pauseReason,
      plannedSteps: options.plan.steps.length,
      executedSteps: actionLog.length,
      successfulSteps,
      failedSteps,
      capturedScreens: screens.length,
      deduplicatedCaptures: skippedCaptures.length,
      totalDurationMs,
      completionCriteria: options.plan.completionCriteria ?? [],
      honestyNote
    }
  };

  fs.writeFileSync(path.join(outputDir, "flow.json"), JSON.stringify(flowDoc, null, 2), "utf-8");
  fs.writeFileSync(
    path.join(outputDir, "action-log.json"),
    JSON.stringify(actionLog, null, 2),
    "utf-8"
  );
  fs.writeFileSync(path.join(outputDir, "summary.md"), renderSummaryMarkdown(flowDoc), "utf-8");

  const viewerHtml = generateHtmlViewer(flowDoc);
  fs.writeFileSync(path.join(outputDir, "viewer.html"), viewerHtml, "utf-8");

  return flowDoc;
}
