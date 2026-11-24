/**
 * Render a page the judge can't fetch (X, Reddit, JavaScript-heavy sites) into a PNG whose top
 * banner shows the URL and the UTC capture time, as the competition FAQ asks. The page's visible
 * text is saved next to it as <file>.txt so the citation audit can check quotes against it.
 * Public pages only: no logins, no paywall bypass.
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Capture } from "./queue.js";

export async function renderCaptures(dir: string, captures: Capture[] = []): Promise<string[]> {
  const todo = captures.filter((c) => !existsSync(join(dir, c.file)));
  if (todo.length === 0) return [];
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const done: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1600 }, locale: "en-US" });
    for (const c of todo) {
      await page.goto(c.url, { waitUntil: "networkidle", timeout: 45_000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
      const text = await page.evaluate(() => document.body?.innerText ?? "");
      const stamp = new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
      await page.evaluate(
        ({ url, stamp }) => {
          const bar = document.createElement("div");
          bar.textContent = `Captured ${stamp} — ${url}`;
          bar.setAttribute(
            "style",
            "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#111;color:#fff;font:14px monospace;padding:8px 12px;",
          );
          document.body.prepend(bar);
        },
        { url: c.url, stamp },
      );
      await page.screenshot({ path: join(dir, c.file), fullPage: false });
      writeFileSync(join(dir, `${c.file}.txt`), `URL: ${c.url}\nCaptured: ${stamp}\n\n${text}`);
      done.push(c.file);
    }
  } finally {
    await browser.close();
  }
  return done;
}
