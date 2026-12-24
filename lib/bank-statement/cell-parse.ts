/** 거래내역 표의 칸 하나를 날짜·금액으로 읽는다. 읽을 수 없으면 null — 짐작하지 않는다. */

export interface ParsedDateCell {
  date: string;
  time?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

function build(y: number, m: number, d: number, hh?: string, mm?: string, ss?: string): ParsedDateCell | null {
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  const date = `${y}-${pad(m)}-${pad(d)}`;
  if (hh === undefined || mm === undefined) return { date };
  return { date, time: `${pad(Number(hh))}:${mm}:${ss ?? "00"}` };
}

const TIME = String.raw`(?:[\sT]*(\d{1,2}):(\d{2})(?::(\d{2}))?)?`;
const SEPARATED = new RegExp(String.raw`^(\d{4}|\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[.일]?\s*(?:\([^)]\))?` + TIME + "$");
const COMPACT = /^(\d{4})(\d{2})(\d{2})(?:\s*(\d{2}):?(\d{2}):?(\d{2})?)?$/;

export function parseDateCell(raw: string): ParsedDateCell | null {
  const s = raw.trim();
  const m = SEPARATED.exec(s) ?? COMPACT.exec(s);
  if (!m) return null;
  let year = Number(m[1]);
  if (m[1].length === 2) year += year >= 70 ? 1900 : 2000;
  return build(year, Number(m[2]), Number(m[3]), m[4], m[5], m[6]);
}

export function parseTimeCell(raw: string): string | undefined {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw.trim());
  return m ? `${pad(Number(m[1]))}:${m[2]}:${m[3] ?? "00"}` : undefined;
}

/** 빈칸·「-」는 0, 숫자가 아니면 null. 단위를 곱한 뒤 원 단위 정수가 아니면 null */
export function parseAmountCell(raw: string, unit: number): number | null {
  if (/\d\s+\d/.test(raw)) return null; // 두 칸의 숫자가 한 칸에 섞인 것 — 붙여 읽으면 엉뚱한 큰 금액이 된다
  const s = raw.replace(/[\s,₩\\]/g, "").replace(/원$/, "");
  if (s === "" || s === "-" || s === "–") return 0;
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  const [intPart, frac = ""] = s.replace(/^[+-]/, "").split(".");
  const digits = String(unit).length - 1;
  const kept = frac.replace(/0+$/, "");
  if (kept.length > digits) return null;
  const won = Number(intPart) * unit + (kept ? Number(kept.padEnd(digits, "0")) : 0);
  if (!Number.isSafeInteger(won)) return null;
  return s.startsWith("-") ? -won : won;
}
