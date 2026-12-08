import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RecorderConfig, ViewportConfig } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function loadDefaultConfig(): RecorderConfig {
  const configPath = path.resolve(__dirname, "..", "config", "default-config.json");
  const raw = fs.readFileSync(configPath, "utf-8");
  return JSON.parse(raw) as RecorderConfig;
}

export function resolveViewport(
  config: RecorderConfig,
  spec?: string | { width: number; height: number; isMobile?: boolean }
): ViewportConfig {
  if (!spec) {
    return config.viewports.desktop;
  }

  if (typeof spec === "object") {
    const isMobile = spec.isMobile ?? spec.width <= 500;
    return {
      name: `${spec.width}x${spec.height}`,
      label: `Custom (${spec.width}x${spec.height})`,
      width: spec.width,
      height: spec.height,
      deviceScaleFactor: isMobile ? 2 : 1,
      isMobile,
      hasTouch: isMobile
    };
  }

  const normalized = spec.trim().toLowerCase();
  if (config.viewports[normalized]) {
    return config.viewports[normalized];
  }

  const match = normalized.match(/^(\d+)x(\d+)$/);
  if (match) {
    const width = Number(match[1]);
    const height = Number(match[2]);
    const isMobile = width <= 500;
    return {
      name: `${width}x${height}`,
      label: `${isMobile ? "Mobile" : "Desktop"} (${width}x${height})`,
      width,
      height,
      deviceScaleFactor: isMobile ? 2 : 1,
      isMobile,
      hasTouch: isMobile
    };
  }

  throw new Error(
    `Unknown viewport "${spec}". Use a preset (${Object.keys(config.viewports).join(", ")}) or WxH (e.g. 390x844).`
  );
}
