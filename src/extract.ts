/**
 * PDF extracts: download an official PDF and keep only the pages that carry the fact, so the judge
 * gets a short attachment (Delphi reads at most 20 PDF pages, 10 MB) and the citation audit can
 * check quotes against its text. An item lists them as
 *   "extracts": [{ "url": "https://…/report.pdf", "pages": "3-4", "file": "report-p3-4.pdf" }]
 * The runner renders them (it has network access); a <file>.txt sidecar holds the extracted text
 * with the source URL, pages and fetch time. Needs poppler-utils (pdfseparate, pdfunite, pdftotext).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Extract {
  url: string;
  /** "3", "3-5" or "1,4,7-8" (1-based). */
  pages: string;
  file: string;
}

export function parsePages(spec: string): number[] {
  const out: number[] = [];
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`bad page spec "${part}"`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a) throw new Error(`bad page range "${part}"`);
    for (let p = a; p <= b; p++) out.push(p);
  }
  if (out.length > 20) throw new Error("more than 20 pages: Delphi reads at most 20");
  return [...new Set(out)];
}

/** Cut pages out of a PDF buffer into `dest`; returns the extracted text. */
export function cutPdf(pdf: Buffer, pages: number[], dest: string): string {
  const work = mkdtempSync(join(tmpdir(), "extract-"));
  try {
    const src = join(work, "src.pdf");
    writeFileSync(src, pdf);
    const parts = pages.map((p) => {
      const out = join(work, `p${p}.pdf`);
      execFileSync("pdfseparate", ["-f", String(p), "-l", String(p), src, out]);
      return out;
    });
    if (parts.length === 1) execFileSync("cp", [parts[0]!, dest]);
    else execFileSync("pdfunite", [...parts, dest]);
    return execFileSync("pdftotext", ["-layout", dest, "-"], { maxBuffer: 64 * 1024 * 1024 }).toString();
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function renderExtracts(dir: string, extracts: Extract[] = [], f: typeof fetch = fetch): Promise<string[]> {
  const done: string[] = [];
  for (const x of extracts.filter((e) => !existsSync(join(dir, e.file)))) {
    const res = await f(x.url, { redirect: "follow", signal: AbortSignal.timeout(60_000), headers: { "user-agent": "Mozilla/5.0 (compatible; delphi-edge/1.0)" } });
    if (!res.ok) throw new Error(`GET ${x.url}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.subarray(0, 4).toString() !== "%PDF") throw new Error(`${x.url} is not a PDF`);
    const text = cutPdf(buf, parsePages(x.pages), join(dir, x.file));
    const stamp = new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
    writeFileSync(join(dir, `${x.file}.txt`), `URL: ${x.url}\nPages: ${x.pages}\nFetched: ${stamp}\n\n${text}`);
    done.push(x.file);
  }
  return done;
}

/** CSV of the item's working rows (first row's keys are the header). */
export function toCsv(rows: Record<string, string | number>[]): string {
  if (!rows.length) return "";
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\n") + "\n";
}
