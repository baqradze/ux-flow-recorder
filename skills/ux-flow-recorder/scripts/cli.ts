import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { chromium } from "playwright";
import { loadDefaultConfig, resolveViewport } from "./config.js";
import { compareScreenshots } from "./dedupe.js";
import { inspectPage } from "./inspect.js";
import { executeStepAction, recordFlow, renderSummaryMarkdown } from "./recorder.js";
import { checkPlannedActionSafety } from "./safety.js";
import { waitForUiStabilization } from "./stabilize.js";
import type { FlowDocument, FlowPlan } from "./types.js";
import { generateHtmlViewer } from "./viewer.js";

function parseArgs(argv: string[]): { command: string; flags: Record<string, string | boolean> } {
  const [command = "help", ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

async function cmdInspect(flags: Record<string, string | boolean>): Promise<void> {
  const planPath = typeof flags.plan === "string" ? flags.plan : undefined;
  const plan = planPath
    ? (JSON.parse(fs.readFileSync(path.resolve(planPath), "utf-8")) as Partial<FlowPlan>)
    : undefined;
  const url = String(flags.url || plan?.startUrl || "");
  if (!url && (!plan?.steps || plan.steps.length === 0)) {
    throw new Error(
      "Usage: cli.ts inspect (--url <url> | --plan <flow-plan.json>) [--viewport mobile|desktop|WxH] [--storage-state <path>] [--cdp-url <http://127.0.0.1:9222>] [--save-state <path>]"
    );
  }
  const config = loadDefaultConfig();
  const viewportInput =
    typeof flags.viewport === "string"
      ? flags.viewport
      : typeof plan?.viewport === "string"
        ? plan.viewport
        : "desktop";
  const viewport = resolveViewport(config, viewportInput);
  const storageState = typeof flags["storage-state"] === "string" ? flags["storage-state"] : undefined;
  const saveState = typeof flags["save-state"] === "string" ? flags["save-state"] : undefined;
  const cdpUrl = typeof flags["cdp-url"] === "string" ? flags["cdp-url"] : undefined;

  const browser = cdpUrl
    ? await chromium.connectOverCDP(cdpUrl)
    : await chromium.launch({ headless: !flags.headed });
  try {
    const context = cdpUrl
      ? (browser.contexts()[0] ??
        (await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: viewport.deviceScaleFactor,
          isMobile: viewport.isMobile,
          hasTouch: viewport.hasTouch
        })))
      : await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: viewport.deviceScaleFactor,
          isMobile: viewport.isMobile,
          hasTouch: viewport.hasTouch,
          storageState: storageState && fs.existsSync(storageState) ? storageState : undefined
        });
    const page = await context.newPage();
    if (cdpUrl) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
    }

    const firstStepIsNavigate = plan?.steps?.[0]?.action === "navigate";
    if (url && !firstStepIsNavigate) {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: config.limits.navigationTimeoutMs });
      await waitForUiStabilization(page, config.stabilization);
    }

    if (plan?.steps) {
      for (const step of plan.steps) {
        if (step.action === "pause_for_human") break;
        const safetyAlert = checkPlannedActionSafety(step, config.safety);
        if (safetyAlert) break;
        await executeStepAction(page, step, config);
        await waitForUiStabilization(page, config.stabilization);
      }
    }

    const result = await inspectPage(page, config.safety);
    if (saveState) {
      fs.mkdirSync(path.dirname(path.resolve(saveState)), { recursive: true });
      await context.storageState({ path: path.resolve(saveState) });
    }
    console.log(JSON.stringify(result, null, 2));
    if (cdpUrl) {
      await page.close().catch(() => {});
    } else {
      await context.close();
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

function bringWindowsBrowserToFront(): void {
  if (process.platform !== "win32") return;
  const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class Win32Window {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
}
"@
$procs = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*ms-playwright*' -and $_.MainWindowHandle -ne 0 }
foreach ($p in $procs) {
  [Win32Window]::ShowWindow($p.MainWindowHandle, 5) | Out-Null
  [Win32Window]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
  [Win32Window]::BringWindowToTop($p.MainWindowHandle) | Out-Null
  [Win32Window]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
}
`;
  try {
    spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psScript], {
      stdio: "ignore",
      timeout: 5000
    });
  } catch {
    // Best-effort foreground bring
  }
}

async function saveStorageStateAtomically(
  context: { storageState: (opts: { path: string }) => Promise<unknown> },
  targetPath: string
): Promise<boolean> {
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const tmpPath = `${targetPath}.tmp`;
    await context.storageState({ path: tmpPath });
    fs.renameSync(tmpPath, targetPath);
    return true;
  } catch {
    return false;
  }
}

async function cmdLogin(flags: Record<string, string | boolean>): Promise<void> {
  const url = String(flags.url || "");
  const saveState = String(flags["save-state"] || "auth-state.json");
  if (!url) {
    throw new Error("Usage: cli.ts login --url <url> --save-state <auth-state.json> [--viewport mobile|desktop]");
  }
  const config = loadDefaultConfig();
  const viewport = resolveViewport(config, typeof flags.viewport === "string" ? flags.viewport : "desktop");
  const resolvedSaveState = path.resolve(saveState);

  const browser = await chromium.launch({
    headless: false,
    args: ["--window-position=60,40", `--window-size=${Math.min(viewport.width, 1600)},${Math.min(viewport.height, 960)}`]
  });
  let savedAny = false;
  try {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: config.limits.navigationTimeoutMs });
    await page.bringToFront().catch(() => {});
    bringWindowsBrowserToFront();

    console.log("Browser opened for manual authentication.");
    console.log("Complete login/MFA/CAPTCHA in the browser window, then press ENTER here (or close the browser window) to save session state...");

    // Periodically snapshot storageState so closing the browser window still preserves the logged-in session
    const syncInterval = setInterval(async () => {
      if (await saveStorageStateAtomically(context, resolvedSaveState)) {
        savedAny = true;
      }
    }, 2000);

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearInterval(syncInterval);
        rl.close();
        resolve();
      };
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.once("line", finish);
      page.once("close", finish);
      browser.once("disconnected", finish);
    });

    if (browser.isConnected()) {
      if (await saveStorageStateAtomically(context, resolvedSaveState)) {
        savedAny = true;
      }
      await context.close().catch(() => {});
    }
    if (!savedAny) {
      throw new Error("Could not capture storage state before browser closed.");
    }
    console.log(`Saved authenticated storage state to ${resolvedSaveState}`);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function cmdRecord(flags: Record<string, string | boolean>): Promise<void> {
  const planPath = String(flags.plan || "");
  const outputDir = String(flags.out || "");
  if (!planPath || !outputDir) {
    throw new Error(
      "Usage: cli.ts record --plan <flow-plan.json> --out <output-dir> [--viewport mobile|desktop|390x844] [--storage-state <path>] [--user-data-dir <dir>] [--cdp-url <http://127.0.0.1:9222>] [--headed]"
    );
  }
  const plan = JSON.parse(fs.readFileSync(path.resolve(planPath), "utf-8")) as FlowPlan;
  const doc = await recordFlow({
    plan,
    outputDir,
    viewportOverride: typeof flags.viewport === "string" ? flags.viewport : undefined,
    storageStatePath: typeof flags["storage-state"] === "string" ? flags["storage-state"] : undefined,
    userDataDir: typeof flags["user-data-dir"] === "string" ? flags["user-data-dir"] : undefined,
    cdpUrl: typeof flags["cdp-url"] === "string" ? flags["cdp-url"] : undefined,
    headed: Boolean(flags.headed)
  });

  console.log(
    JSON.stringify(
      {
        status: doc.summary.status,
        statusReason: doc.summary.statusReason,
        capturedScreens: doc.summary.capturedScreens,
        deduplicatedCaptures: doc.summary.deduplicatedCaptures,
        outputDir: path.resolve(outputDir),
        flowJson: path.resolve(outputDir, "flow.json"),
        viewerHtml: path.resolve(outputDir, "viewer.html"),
        summaryMd: path.resolve(outputDir, "summary.md")
      },
      null,
      2
    )
  );
}

async function cmdDedupe(flags: Record<string, string | boolean>): Promise<void> {
  const dir = String(flags.dir || "");
  if (!dir) {
    throw new Error("Usage: cli.ts dedupe --dir <recording-dir>");
  }
  const flowPath = path.resolve(dir, "flow.json");
  if (!fs.existsSync(flowPath)) {
    throw new Error(`flow.json not found in ${dir}`);
  }
  const config = loadDefaultConfig();
  const doc = JSON.parse(fs.readFileSync(flowPath, "utf-8")) as FlowDocument;

  const kept: typeof doc.screens = [];
  let removed = 0;

  for (const screen of doc.screens) {
    const filePath = path.resolve(dir, "screenshots", screen.screenshotFile);
    if (!fs.existsSync(filePath)) continue;
    if (kept.length === 0) {
      kept.push(screen);
      continue;
    }
    const prev = kept[kept.length - 1];
    const prevPath = path.resolve(dir, "screenshots", prev.screenshotFile);
    const cmp = compareScreenshots(prevPath, filePath, config.deduplication, {
      previousUrl: prev.url,
      currentUrl: screen.url,
      previousModals: prev.activeModals,
      currentModals: screen.activeModals,
      previousDomFingerprint: prev.domFingerprint,
      currentDomFingerprint: screen.domFingerprint
    });
    if (cmp.isDuplicate) {
      removed++;
      doc.skippedCaptures.push({
        stepIndex: screen.index - 1,
        stepId: screen.id,
        actionDescription: screen.description,
        url: screen.url,
        reason: `Post-pass dedupe: ${cmp.reason}`,
        comparison: cmp,
        timestamp: new Date().toISOString()
      });
    } else {
      screen.diffFromPrevious = cmp;
      kept.push(screen);
    }
  }

  kept.forEach((s, i) => {
    s.index = i + 1;
  });
  doc.screens = kept;
  doc.summary.capturedScreens = kept.length;
  doc.summary.deduplicatedCaptures = doc.skippedCaptures.length;

  fs.writeFileSync(flowPath, JSON.stringify(doc, null, 2), "utf-8");
  fs.writeFileSync(path.resolve(dir, "summary.md"), renderSummaryMarkdown(doc), "utf-8");
  fs.writeFileSync(path.resolve(dir, "viewer.html"), generateHtmlViewer(doc), "utf-8");

  console.log(JSON.stringify({ keptScreens: kept.length, newlyRemoved: removed }, null, 2));
}

async function cmdViewer(flags: Record<string, string | boolean>): Promise<void> {
  const flowPath = String(flags.flow || "");
  if (!flowPath) {
    throw new Error("Usage: cli.ts viewer --flow <path/to/flow.json> [--out <viewer.html>]");
  }
  const absFlow = path.resolve(flowPath);
  const doc = JSON.parse(fs.readFileSync(absFlow, "utf-8")) as FlowDocument;
  const outPath = flags.out
    ? path.resolve(String(flags.out))
    : path.join(path.dirname(absFlow), "viewer.html");
  fs.writeFileSync(outPath, generateHtmlViewer(doc), "utf-8");
  console.log(`Generated viewer at ${outPath}`);
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2));
  switch (command) {
    case "inspect":
      await cmdInspect(flags);
      break;
    case "login":
      await cmdLogin(flags);
      break;
    case "record":
      await cmdRecord(flags);
      break;
    case "dedupe":
      await cmdDedupe(flags);
      break;
    case "viewer":
      await cmdViewer(flags);
      break;
    default:
      console.log(
        [
          "ux-flow-recorder CLI",
          "",
          "Commands:",
          "  inspect (--url <url> | --plan <flow-plan.json>) [--viewport mobile|desktop|WxH] [--storage-state <path>] [--cdp-url <url>] [--save-state <path>]",
          "  login   --url <url> --save-state <auth-state.json> [--viewport mobile|desktop]",
          "  record  --plan <flow-plan.json> --out <output-dir> [--viewport ...] [--storage-state ...] [--cdp-url <url>] [--headed]",
          "  dedupe  --dir <recording-dir>",
          "  viewer  --flow <path/to/flow.json> [--out <viewer.html>]"
        ].join("\n")
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
