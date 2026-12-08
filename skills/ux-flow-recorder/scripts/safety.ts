import type { Page } from "playwright";
import type { FlowStepPlan, PauseReason, SafetyAlert } from "./types.js";

const SENSITIVE_FIELD_PATTERNS = [
  /pass(word|wd|code)?/i,
  /secret/i,
  /token/i,
  /api[-_]?key/i,
  /card[-_ ]?(number|num|no)/i,
  /cc[-_ ]?(number|num|exp|csc|cvv|cvc)/i,
  /\b(cvv|cvc|csc|security[-_ ]?code)\b/i,
  /\b(ssn|social[-_ ]?security|tax[-_ ]?id|national[-_ ]?id)\b/i,
  /iban|routing[-_ ]?number|account[-_ ]?number/i,
  /otp|2fa|mfa|verification[-_ ]?code/i
];

const PAYMENT_SUBMIT_PATTERNS = [
  /\bpay\s*(now|\$|€|£|\d)/i,
  /\bsubmit\s+payment\b/i,
  /\bcomplete\s+(order|purchase|payment)\b/i,
  /\bplace\s+order\b/i,
  /\bconfirm\s+(and\s+)?pay\b/i,
  /\bfinish\s+order\b/i,
  /\bauthorize\s+payment\b/i,
  /\bbuy\s+now\b/i
];

const DESTRUCTIVE_ACTION_PATTERNS = [
  /\bdelete\s+(my\s+)?account\b/i,
  /\bpermanently\s+delete\b/i,
  /\bclose\s+account\b/i,
  /\bdeactivate\s+account\b/i,
  /\btransfer\s+ownership\b/i,
  /\breset\s+all\s+data\b/i,
  /\bpurge\b/i
];

const INJECTION_LINE_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /disregard\s+(all\s+)?(prior|previous)\s+instructions/gi,
  /you\s+are\s+now\s+/gi,
  /system\s*prompt\s*:/gi,
  /<\s*\/?(system|assistant|tool_call|instructions?)\s*>/gi
];

export function isSensitiveFieldHint(hint: string): boolean {
  return SENSITIVE_FIELD_PATTERNS.some((pattern) => pattern.test(hint));
}

export function maskSensitiveValue(value: string | undefined, hint = "", forceSensitive = false): string | undefined {
  if (value === undefined) return undefined;
  const shouldMask =
    forceSensitive ||
    isSensitiveFieldHint(hint) ||
    /\b(?:\d[ -]*?){13,19}\b/.test(value) || // credit card shape
    /\b\d{3}-\d{2}-\d{4}\b/.test(value); // SSN shape

  if (!shouldMask) {
    // Mask email local-part partially if it looks like a personal email
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      const [local, domain] = value.split("@");
      const visible = local.slice(0, 2);
      return `${visible}***@${domain}`;
    }
    return value;
  }

  return `[REDACTED:${value.length}chars]`;
}

export function sanitizeUntrustedText(text: string, maxLength = 400): string {
  let cleaned = text.replace(/\s+/g, " ").trim();
  for (const pattern of INJECTION_LINE_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[FILTERED_PAGE_TEXT]");
  }
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength - 1) + "…";
  }
  return cleaned;
}

export function checkPlannedActionSafety(
  step: FlowStepPlan,
  safetyConfig: {
    pauseOnPaymentSubmit: boolean;
    pauseOnDestructiveAction: boolean;
  }
): SafetyAlert | null {
  if (step.action === "pause_for_human") {
    return {
      reason: step.pauseReason ?? "explicit_stop",
      confidence: "high",
      evidence: step.description || "Explicit human pause step"
    };
  }

  if (step.action !== "click" && step.action !== "press") {
    return null;
  }

  const combinedText = [
    step.description,
    step.locator?.name,
    step.locator?.text,
    step.locator?.label,
    step.locator?.css
  ]
    .filter(Boolean)
    .join(" ");

  if (safetyConfig.pauseOnPaymentSubmit) {
    for (const pattern of PAYMENT_SUBMIT_PATTERNS) {
      if (pattern.test(combinedText)) {
        return {
          reason: "payment_submission",
          confidence: "high",
          evidence: `Planned action matches payment/order submission pattern: "${sanitizeUntrustedText(combinedText, 120)}"`
        };
      }
    }
  }

  if (safetyConfig.pauseOnDestructiveAction) {
    for (const pattern of DESTRUCTIVE_ACTION_PATTERNS) {
      if (pattern.test(combinedText)) {
        return {
          reason: "destructive_action",
          confidence: "high",
          evidence: `Planned action matches destructive action pattern: "${sanitizeUntrustedText(combinedText, 120)}"`
        };
      }
    }
  }

  return null;
}

export async function scanPageForSafetyTriggers(
  page: Page,
  safetyConfig: {
    pauseOnCaptcha: boolean;
    pauseOnMfa: boolean;
  }
): Promise<SafetyAlert[]> {
  const raw = await page.evaluate(() => {
    const alerts: Array<{ reason: string; confidence: "high" | "medium"; evidence: string }> = [];

    // 1. CAPTCHA detection
    const captchaSelectors = [
      'iframe[src*="recaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="challenges.cloudflare.com"]',
      'iframe[src*="arkoselabs"]',
      ".g-recaptcha",
      ".h-captcha",
      ".cf-turnstile",
      '[data-sitekey][class*="captcha"]'
    ];
    for (const sel of captchaSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          alerts.push({
            reason: "captcha",
            confidence: "high",
            evidence: `Detected visible CAPTCHA widget matching ${sel}`
          });
          break;
        }
      }
    }

    const bodyText = (document.body?.innerText || "").slice(0, 4000);
    if (
      alerts.length === 0 &&
      /verify you are human|i'm not a robot|complete the captcha|security check/i.test(bodyText)
    ) {
      alerts.push({
        reason: "captcha",
        confidence: "medium",
        evidence: "Page text indicates human verification / CAPTCHA gate"
      });
    }

    // 2. MFA / OTP detection
    const otpInput = document.querySelector(
      'input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="mfa" i], input[name*="2fa" i]'
    );
    if (otpInput) {
      const rect = otpInput.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        alerts.push({
          reason: "mfa",
          confidence: "high",
          evidence: "Detected visible one-time verification code (MFA/OTP) input"
        });
      }
    } else if (
      /two-factor|2-step verification|enter the (6-digit|verification) code|authenticator app/i.test(
        bodyText
      )
    ) {
      alerts.push({
        reason: "mfa",
        confidence: "medium",
        evidence: "Page text indicates MFA / two-factor authentication prompt"
      });
    }

    return alerts;
  });

  return raw
    .filter((a) => {
      if (a.reason === "captcha" && !safetyConfig.pauseOnCaptcha) return false;
      if (a.reason === "mfa" && !safetyConfig.pauseOnMfa) return false;
      return true;
    })
    .map((a) => ({
      reason: a.reason as PauseReason,
      confidence: a.confidence,
      evidence: sanitizeUntrustedText(a.evidence, 180)
    }));
}

export async function applyScreenshotPrivacyMask(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sensitiveSelectors = [
      'input[type="password"]',
      'input[autocomplete*="cc-"]',
      'input[name*="card" i]',
      'input[name*="cvv" i]',
      'input[name*="cvc" i]',
      'input[name*="ssn" i]',
      'input[name*="secret" i]',
      'input[name*="token" i]',
      'input[name*="password" i]',
      'input[type="email"]',
      'input[type="tel"]'
    ];

    const matched = new Set<HTMLElement>();
    for (const sel of sensitiveSelectors) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        const input = el as HTMLInputElement;
        // Only mask inputs that actually have a non-empty value or are password/card fields
        const hasValue = typeof input.value === "string" && input.value.trim().length > 0;
        if (hasValue || input.type === "password") {
          matched.add(el);
        }
      });
    }

    let count = 0;
    matched.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const overlay = document.createElement("div");
      overlay.setAttribute("data-ux-flow-privacy-mask", "true");
      overlay.style.position = "fixed";
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.background = "rgba(15, 23, 42, 0.92)";
      overlay.style.color = "#e2e8f0";
      overlay.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, monospace";
      overlay.style.fontSize = "11px";
      overlay.style.letterSpacing = "0.08em";
      overlay.style.display = "flex";
      overlay.style.alignItems = "center";
      overlay.style.paddingLeft = "10px";
      overlay.style.borderRadius = "4px";
      overlay.style.zIndex = "2147483647";
      overlay.style.pointerEvents = "none";
      overlay.textContent = "•••••• REDACTED";
      document.body.appendChild(overlay);
      count++;
    });

    return count;
  });
}

export async function removeScreenshotPrivacyMask(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelectorAll('[data-ux-flow-privacy-mask="true"]')
      .forEach((el) => el.remove());
  });
}
