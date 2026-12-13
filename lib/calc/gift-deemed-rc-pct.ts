/**
 * 별지 제10호의3서식(§45의3 일감몰아주기) 비율 표기 — BigInt 정수 연산 헬퍼. 본표·부표4·부표5 파생(`gift-deemed-rc-besshi*.ts`)이 공유한다.
 * 계획서 부록 A §C — 책자 규칙(제4장 §2): 소수 둘째 자리, 셋째 자리 half-up. 표기값으로 다른 계산을 하지 않는다(정확 분수는 `frac`).
 */
export type Frac = { numer: number; denom: number };

// ── 비율 표기 (BigInt 정수 연산) ─────────────────────────────────────────────

/** BigInt 최대공약수 — 0이면 1(약분을 무해하게) */
export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y > 0n) [x, y] = [y, x % y];
  return x === 0n ? 1n : x;
}

/** 분수의 백분율을 소수 둘째 자리(셋째 자리 half-up)로 — 예 {numer:7, denom:12} → "58.33". 음수·분모 0은 "" */
function pct2Big(numer: bigint, denom: bigint): string {
  if (denom <= 0n || numer < 0n) return "";
  // 백분율 × 100(= 1/100 %p 단위) = numer × 10000 / denom — half-up
  const hundredths = (numer * 20000n + denom) / (2n * denom);
  const whole = hundredths / 100n;
  const frac = (hundredths % 100n).toString().padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * 비율 표기 — 책자 규칙(소수 둘째 자리, 셋째 자리 half-up). 항상 소수 2자리 문자열("35.00").
 * 정수 분수가 아니면(비정상 입력) 빈 문자열.
 */
export function besshiPct2(f: Frac): string {
  if (!Number.isInteger(f.numer) || !Number.isInteger(f.denom)) return "";
  return pct2Big(BigInt(f.numer), BigInt(f.denom));
}

/** 서식 비율 칸 — `pct2`는 표기, `frac`은 정확 분수(약분 후 안전정수일 때만; 화면 title용) */
export interface RcPctCell {
  pct2: string;
  frac?: Frac;
}

export function cellOf(numer: bigint, denom: bigint): RcPctCell {
  const g = gcd(numer, denom);
  const n = numer / g;
  const d = denom / g;
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return { pct2: pct2Big(numer, denom), ...(n <= max && d <= max ? { frac: { numer: Number(n), denom: Number(d) } } : {}) };
}

export const cellOfFrac = (f: Frac): RcPctCell => cellOf(BigInt(f.numer), BigInt(f.denom));

/** 분수 합 — 공통분모(최소공배수)로 통분한 BigInt 분수. 분모 0 이하(전액 제외된 관계의 거래비율 등)는 0으로 본다 — BigInt 0 나눗셈 방지 */
export function sumFracs(fs: Frac[]): { numer: bigint; denom: bigint } {
  const valid = fs.filter((f) => f.denom > 0);
  let denom = 1n;
  for (const f of valid) {
    const d = BigInt(f.denom);
    denom = (denom / gcd(denom, d)) * d;
  }
  let numer = 0n;
  for (const f of valid) numer += BigInt(f.numer) * (denom / BigInt(f.denom));
  return { numer, denom };
}
