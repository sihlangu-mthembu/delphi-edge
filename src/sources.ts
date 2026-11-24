/**
 * Read the sources an item cites, the way the judge would (one basic fetch), so quotes can be
 * audited and unreadable links flagged before a submission slot is spent.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { allFiles, type Item } from "./queue.js";

export const htmlToText = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();

/** One basic GET, like the judge. Returns text, or null with the reason. */
export async function fetchText(url: string, f: typeof fetch = fetch): Promise<{ text: string | null; reason?: string }> {
  try {
    const res = await f(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; delphi-edge-verifier/1.0)" },
    });
    if (!res.ok) return { text: null, reason: `HTTP ${res.status}` };
    const ct = res.headers.get("content-type") ?? "";
    if (ct.includes("pdf")) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { text: pdfToText(buf), reason: "pdf" };
    }
    const body = await res.text();
    const text = ct.includes("html") || /<html/i.test(body.slice(0, 500)) ? htmlToText(body) : body;
    if (text.length < 200) return { text, reason: "very little text (JavaScript page or blocked?)" };
    return { text };
  } catch (e) {
    return { text: null, reason: e instanceof Error ? e.message : String(e) };
  }
}

export function pdfToText(buf: Buffer): string | null {
  try {
    return execFileSync("pdftotext", ["-layout", "-", "-"], { input: buf, maxBuffer: 64 * 1024 * 1024 }).toString();
  } catch {
    return null; // poppler-utils not installed
  }
}

/** Text of a local attachment, or of a capture's sidecar (<file>.txt written by the capturer). */
export function fileText(dir: string, file: string): string | null {
  const p = join(dir, file);
  const sidecar = `${p}.txt`;
  if (existsSync(sidecar)) return readFileSync(sidecar, "utf8");
  if (!existsSync(p)) return null;
  const ext = extname(file).toLowerCase();
  if ([".txt", ".csv", ".md"].includes(ext)) return readFileSync(p, "utf8");
  if (ext === ".pdf") return pdfToText(readFileSync(p));
  return null; // images and Word files: quote them via their capture sidecar or the link instead
}

export async function readSources(
  item: Item,
  dir: string,
  f: typeof fetch = fetch,
): Promise<{ sources: Record<string, string | null>; unreadableLinks: string[] }> {
  const sources: Record<string, string | null> = {};
  const unreadableLinks: string[] = [];
  for (const url of item.links) {
    const r = await fetchText(url, f);
    sources[url] = r.text;
    if (r.text === null || (r.reason && r.reason !== "pdf")) unreadableLinks.push(url);
  }
  for (const file of allFiles(item)) sources[file] = fileText(dir, file);
  return { sources, unreadableLinks };
}
