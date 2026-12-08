import type { Page } from "playwright";
import type { RecorderConfig } from "./types.js";

export async function waitForUiStabilization(
  page: Page,
  config: RecorderConfig["stabilization"]
): Promise<number> {
  const startedAt = Date.now();
  const deadline = startedAt + config.maxStabilizeMs;

  const remaining = () => Math.max(0, deadline - Date.now());

  if (config.postActionDelayMs > 0) {
    await page.waitForTimeout(Math.min(config.postActionDelayMs, remaining()));
  }

  // 1. Wait briefly for network idle without failing if site keeps long-polling/analytics open
  const netBudget = Math.min(config.networkIdleTimeoutMs, remaining());
  if (netBudget > 100) {
    try {
      await page.waitForLoadState("networkidle", { timeout: netBudget });
    } catch {
      // Non-fatal: many modern sites keep analytics/websockets active
    }
  }

  // 2. Wait for fonts + visible images + finite CSS animations + DOM mutation quiet window
  const browserBudget = remaining();
  if (browserBudget > 100) {
    try {
      await page.evaluate(
        async ({ domQuietMs, animationSettleMs, maxWaitMs }) => {
          const end = performance.now() + maxWaitMs;

          // Fonts
          if (document.fonts && document.fonts.ready) {
            await Promise.race([
              document.fonts.ready,
              new Promise((r) => setTimeout(r, Math.min(800, Math.max(0, end - performance.now()))))
            ]);
          }

          // Visible images
          const imgs = Array.from(document.images).filter((img) => {
            const rect = img.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && !img.complete;
          });
          if (imgs.length > 0 && Math.max(0, end - performance.now()) > 50) {
            await Promise.race([
              Promise.all(
                imgs.map(
                  (img) =>
                    new Promise<void>((resolve) => {
                      img.addEventListener("load", () => resolve(), { once: true });
                      img.addEventListener("error", () => resolve(), { once: true });
                    })
                )
              ),
              new Promise((r) => setTimeout(r, Math.min(1200, Math.max(0, end - performance.now()))))
            ]);
          }

          // Finite animations & transitions (ignore infinite loops like pulsing loaders)
          if (typeof document.getAnimations === "function" && Math.max(0, end - performance.now()) > 50) {
            const finiteAnims = document.getAnimations().filter((anim) => {
              const timing = anim.effect?.getComputedTiming();
              return (
                anim.playState === "running" &&
                timing &&
                timing.iterations !== Infinity
              );
            });
            if (finiteAnims.length > 0) {
              await Promise.race([
                Promise.allSettled(finiteAnims.map((a) => a.finished)),
                new Promise((r) => setTimeout(r, Math.min(animationSettleMs, Math.max(0, end - performance.now()))))
              ]);
            }
          }

          // DOM mutation quiet window
          const quietBudget = Math.min(domQuietMs, Math.max(0, end - performance.now()));
          if (quietBudget > 50 && document.body) {
            await new Promise<void>((resolve) => {
              let timer: ReturnType<typeof setTimeout>;
              const hardStop = setTimeout(() => {
                observer.disconnect();
                resolve();
              }, Math.min(Math.max(0, end - performance.now()), domQuietMs * 3));

              const observer = new MutationObserver(() => {
                clearTimeout(timer);
                timer = setTimeout(() => {
                  clearTimeout(hardStop);
                  observer.disconnect();
                  resolve();
                }, quietBudget);
              });
              observer.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ["class", "style", "aria-hidden", "aria-expanded", "open"]
              });
              timer = setTimeout(() => {
                clearTimeout(hardStop);
                observer.disconnect();
                resolve();
              }, quietBudget);
            });
          }

          // Two animation frames for final paint
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          );
        },
        {
          domQuietMs: config.domQuietMs,
          animationSettleMs: config.animationSettleMs,
          maxWaitMs: browserBudget
        }
      );
    } catch {
      // Non-fatal if a navigation raced with evaluate
    }
  }

  return Date.now() - startedAt;
}
