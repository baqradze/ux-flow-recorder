export type CompletionStatus =
  | "completed"
  | "paused_for_human"
  | "partial"
  | "failed";

export type PauseReason =
  | "captcha"
  | "mfa"
  | "payment_submission"
  | "destructive_action"
  | "irreversible_submission"
  | "manual_login"
  | "explicit_stop";

export type ScreenKind =
  | "page"
  | "modal"
  | "drawer"
  | "state_change"
  | "paused_gate";

export interface ViewportConfig {
  name: string;
  label: string;
  width: number;
  height: number;
  deviceScaleFactor: number;
  isMobile: boolean;
  hasTouch: boolean;
}

export interface RecorderConfig {
  viewports: Record<string, ViewportConfig>;
  limits: {
    maxSteps: number;
    maxRetriesPerStep: number;
    stepTimeoutMs: number;
    navigationTimeoutMs: number;
  };
  stabilization: {
    networkIdleTimeoutMs: number;
    domQuietMs: number;
    animationSettleMs: number;
    maxStabilizeMs: number;
    postActionDelayMs: number;
  };
  deduplication: {
    pixelmatchThreshold: number;
    minChangedPixelRatio: number;
    maxPerceptualHammingDistance: number;
    preserveOnUrlChange: boolean;
    preserveOnModalChange: boolean;
    preserveOnDomStateDelta: boolean;
  };
  safety: {
    maskSensitiveInputs: boolean;
    blurSensitiveInScreenshots: boolean;
    pauseOnCaptcha: boolean;
    pauseOnMfa: boolean;
    pauseOnPaymentSubmit: boolean;
    pauseOnDestructiveAction: boolean;
  };
}

export interface LocatorSpec {
  role?: string;
  name?: string;
  exact?: boolean;
  label?: string;
  placeholder?: string;
  text?: string;
  testId?: string;
  css?: string;
  index?: number;
}

export type ActionType =
  | "navigate"
  | "click"
  | "fill"
  | "type"
  | "select"
  | "press"
  | "scroll"
  | "hover"
  | "check"
  | "uncheck"
  | "wait"
  | "screenshot"
  | "pause_for_human";

export interface FlowStepPlan {
  id?: string;
  action: ActionType;
  description: string;
  url?: string;
  locator?: LocatorSpec;
  fallbackLocators?: LocatorSpec[];
  value?: string;
  sensitive?: boolean;
  key?: string;
  scrollDeltaY?: number;
  scrollTarget?: "top" | "bottom" | "element";
  waitMs?: number;
  waitForSelector?: string;
  screenName?: string;
  screenDescription?: string;
  screenKind?: ScreenKind;
  captureScreenshot?: boolean;
  fullPage?: boolean;
  optional?: boolean;
  pauseReason?: PauseReason;
  expectedUrlContains?: string;
}

export interface FlowPlan {
  name: string;
  description: string;
  instruction: string;
  startUrl: string;
  viewport?: string | { width: number; height: number; isMobile?: boolean };
  maxSteps?: number;
  completionCriteria?: string[];
  stopBefore?: string[];
  steps: FlowStepPlan[];
}

export interface SafetyAlert {
  reason: PauseReason;
  confidence: "high" | "medium";
  evidence: string;
}

export interface InteractiveElementSummary {
  tag: string;
  role: string;
  name: string;
  type?: string;
  placeholder?: string;
  href?: string;
  testId?: string;
  disabled?: boolean;
  sensitive?: boolean;
  suggestedLocator: LocatorSpec;
}

export interface PageInspectionResult {
  untrusted: true;
  warning: string;
  url: string;
  pathname: string;
  title: string;
  headings: string[];
  activeModals: string[];
  domFingerprint: string;
  ariaSnapshot: string;
  interactiveElements: InteractiveElementSummary[];
  safetyAlerts: SafetyAlert[];
  capturedAt: string;
}

export interface ImageComparisonResult {
  isDuplicate: boolean;
  reason: string;
  changedPixelCount: number;
  totalPixels: number;
  changedPixelRatio: number;
  perceptualDistance: number;
  dimensionsChanged: boolean;
  urlChanged: boolean;
  modalChanged: boolean;
  domFingerprintChanged: boolean;
}

export interface ScreenNode {
  id: string;
  index: number;
  name: string;
  description: string;
  kind: ScreenKind;
  screenshotPath: string;
  screenshotFile: string;
  url: string;
  pathname: string;
  pageTitle: string;
  viewport: {
    width: number;
    height: number;
    preset: string;
    isMobile: boolean;
  };
  domFingerprint: string;
  activeModals: string[];
  capturedAt: string;
  stabilizationMs: number;
  diffFromPrevious?: ImageComparisonResult;
  safetyAlerts?: SafetyAlert[];
}

export interface FlowEdge {
  id: string;
  fromScreenId: string;
  toScreenId: string;
  actionType: ActionType;
  label: string;
  description: string;
  targetSummary?: string;
  maskedValue?: string;
  urlChanged: boolean;
  timestamp: string;
  durationMs: number;
}

export interface ActionLogEntry {
  stepIndex: number;
  stepId: string;
  action: ActionType;
  description: string;
  targetSummary?: string;
  maskedValue?: string;
  status: "success" | "skipped" | "paused" | "failed";
  attempts: number;
  durationMs: number;
  urlBefore: string;
  urlAfter: string;
  screenId?: string;
  deduplicated?: boolean;
  dedupeReason?: string;
  error?: string;
  pauseReason?: PauseReason;
  timestamp: string;
}

export interface SkippedCapture {
  stepIndex: number;
  stepId: string;
  actionDescription: string;
  url: string;
  reason: string;
  comparison: ImageComparisonResult;
  timestamp: string;
}

export interface FlowSummary {
  status: CompletionStatus;
  statusReason: string;
  pauseReason?: PauseReason;
  plannedSteps: number;
  executedSteps: number;
  successfulSteps: number;
  failedSteps: number;
  capturedScreens: number;
  deduplicatedCaptures: number;
  totalDurationMs: number;
  completionCriteria: string[];
  honestyNote: string;
}

export interface FlowDocument {
  schemaVersion: "1.0.0";
  id: string;
  name: string;
  description: string;
  instruction: string;
  startUrl: string;
  recordedAt: string;
  viewport: ViewportConfig;
  authenticatedSession: boolean;
  screens: ScreenNode[];
  edges: FlowEdge[];
  actionLog: ActionLogEntry[];
  skippedCaptures: SkippedCapture[];
  summary: FlowSummary;
}
