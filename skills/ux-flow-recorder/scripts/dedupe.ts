import fs from "node:fs";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { ImageComparisonResult, RecorderConfig } from "./types.js";

export function decodePng(filePath: string): PNG {
  const buffer = fs.readFileSync(filePath);
  return PNG.sync.read(buffer);
}

/**
 * Computes a 64-bit perceptual difference hash (dHash) from an RGBA PNG.
 * Downsamples to 9x8 grayscale and compares adjacent horizontal pixels.
 */
export function computeDHash(png: PNG): bigint {
  const gridW = 9;
  const gridH = 8;
  const gray: number[] = new Array(gridW * gridH).fill(0);

  for (let gy = 0; gy < gridH; gy++) {
    const syStart = Math.floor((gy * png.height) / gridH);
    const syEnd = Math.max(syStart + 1, Math.floor(((gy + 1) * png.height) / gridH));

    for (let gx = 0; gx < gridW; gx++) {
      const sxStart = Math.floor((gx * png.width) / gridW);
      const sxEnd = Math.max(sxStart + 1, Math.floor(((gx + 1) * png.width) / gridW));

      let sum = 0;
      let count = 0;
      for (let y = syStart; y < syEnd; y++) {
        for (let x = sxStart; x < sxEnd; x++) {
          const idx = (png.width * y + x) << 2;
          const r = png.data[idx];
          const g = png.data[idx + 1];
          const b = png.data[idx + 2];
          sum += 0.299 * r + 0.587 * g + 0.114 * b;
          count++;
        }
      }
      gray[gy * gridW + gx] = count > 0 ? sum / count : 0;
    }
  }

  let hash = 0n;
  let bit = 0n;
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW - 1; x++) {
      const left = gray[y * gridW + x];
      const right = gray[y * gridW + x + 1];
      if (left > right) {
        hash |= 1n << bit;
      }
      bit++;
    }
  }

  return hash;
}

export function hammingDistance(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let dist = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    dist++;
  }
  return dist;
}

export interface StateComparisonContext {
  previousUrl?: string;
  currentUrl?: string;
  previousModals?: string[];
  currentModals?: string[];
  previousDomFingerprint?: string;
  currentDomFingerprint?: string;
}

export function compareScreenshots(
  prevPngPath: string,
  currPngPath: string,
  dedupeConfig: RecorderConfig["deduplication"],
  context: StateComparisonContext = {}
): ImageComparisonResult {
  const prevPng = decodePng(prevPngPath);
  const currPng = decodePng(currPngPath);

  const urlChanged =
    Boolean(context.previousUrl && context.currentUrl) &&
    context.previousUrl !== context.currentUrl;

  const modalChanged =
    JSON.stringify(context.previousModals ?? []) !==
    JSON.stringify(context.currentModals ?? []);

  const domFingerprintChanged =
    Boolean(context.previousDomFingerprint && context.currentDomFingerprint) &&
    context.previousDomFingerprint !== context.currentDomFingerprint;

  const prevHash = computeDHash(prevPng);
  const currHash = computeDHash(currPng);
  const perceptualDistance = hammingDistance(prevHash, currHash);

  const dimensionsChanged =
    prevPng.width !== currPng.width || prevPng.height !== currPng.height;

  if (dimensionsChanged) {
    return {
      isDuplicate: false,
      reason: `Dimensions changed (${prevPng.width}x${prevPng.height} -> ${currPng.width}x${currPng.height})`,
      changedPixelCount: currPng.width * currPng.height,
      totalPixels: currPng.width * currPng.height,
      changedPixelRatio: 1,
      perceptualDistance,
      dimensionsChanged: true,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  const totalPixels = prevPng.width * prevPng.height;
  const changedPixelCount = pixelmatch(
    prevPng.data,
    currPng.data,
    null,
    prevPng.width,
    prevPng.height,
    {
      threshold: dedupeConfig.pixelmatchThreshold,
      includeAA: false
    }
  );
  const changedPixelRatio = totalPixels > 0 ? changedPixelCount / totalPixels : 0;

  // Preservation rules: avoid dropping meaningful UI states
  if (dedupeConfig.preserveOnUrlChange && urlChanged) {
    return {
      isDuplicate: false,
      reason: "URL changed",
      changedPixelCount,
      totalPixels,
      changedPixelRatio,
      perceptualDistance,
      dimensionsChanged: false,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  if (dedupeConfig.preserveOnModalChange && modalChanged) {
    return {
      isDuplicate: false,
      reason: "Modal/dialog state changed",
      changedPixelCount,
      totalPixels,
      changedPixelRatio,
      perceptualDistance,
      dimensionsChanged: false,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  if (changedPixelRatio >= dedupeConfig.minChangedPixelRatio) {
    return {
      isDuplicate: false,
      reason: `Visual change ${(changedPixelRatio * 100).toFixed(2)}% exceeds threshold`,
      changedPixelCount,
      totalPixels,
      changedPixelRatio,
      perceptualDistance,
      dimensionsChanged: false,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  if (perceptualDistance > dedupeConfig.maxPerceptualHammingDistance) {
    return {
      isDuplicate: false,
      reason: `Perceptual hash distance (${perceptualDistance}) exceeds threshold`,
      changedPixelCount,
      totalPixels,
      changedPixelRatio,
      perceptualDistance,
      dimensionsChanged: false,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  // Catch subtle but meaningful UI updates (e.g., Cart badge 0 -> 1, checkbox toggled, inline validation)
  if (
    dedupeConfig.preserveOnDomStateDelta &&
    domFingerprintChanged &&
    changedPixelRatio >= 0.0012
  ) {
    return {
      isDuplicate: false,
      reason: `Subtle visual change (${(changedPixelRatio * 100).toFixed(2)}%) paired with DOM state change`,
      changedPixelCount,
      totalPixels,
      changedPixelRatio,
      perceptualDistance,
      dimensionsChanged: false,
      urlChanged,
      modalChanged,
      domFingerprintChanged
    };
  }

  return {
    isDuplicate: true,
    reason: `Visually identical (${(changedPixelRatio * 100).toFixed(3)}% pixel diff, dHash dist ${perceptualDistance})`,
    changedPixelCount,
    totalPixels,
    changedPixelRatio,
    perceptualDistance,
    dimensionsChanged: false,
    urlChanged,
    modalChanged,
    domFingerprintChanged
  };
}
