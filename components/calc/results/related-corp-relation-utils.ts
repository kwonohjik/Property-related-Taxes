/**
 * §45의3 일감몰아주기 결과 — 출자관계 표시 순수 함수 (표시 전용, 세액 계산 아님).
 * 수증자별 표의 «관계별 상이» 판정과 관계 라벨만 한다. 금액·비율은 엔진 값을 그대로 쓴다.
 */
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";

type Ratio = { numer: number; denom: number };

/** 직접 → 「직접 출자관계」, 간접 → 「㈜군산 경유」·「H → C 경유」(개인에 가까운 법인부터) — 표시명만 */
export function relationLabel(r: Pick<RcRelationRow, "kind" | "viaCorpNames">): string {
  if (r.kind === "direct" || r.viaCorpNames.length === 0) return "직접 출자관계";
  return `${r.viaCorpNames.map((n) => n.trim() || "(이름 없음)").join(" → ")} 경유`;
}

/** 분수 동치(교차곱) — 분모가 달라도 같은 비율이면 같다. 정수 범위를 넘으면 BigInt */
export function ratioEquals(a: Ratio, b: Ratio): boolean {
  if (a.denom <= 0 || b.denom <= 0) return a.denom === b.denom && a.numer === b.numer;
  if (Number.isSafeInteger(a.numer) && Number.isSafeInteger(a.denom) && Number.isSafeInteger(b.numer) && Number.isSafeInteger(b.denom))
    return BigInt(a.numer) * BigInt(b.denom) === BigInt(b.numer) * BigInt(a.denom);
  return a.numer * b.denom === b.numer * a.denom;
}

/** 분수 → 「12.34%」 (표시 전용) */
export function ratioPctText(f: Ratio): string {
  if (f.denom <= 0) return "—";
  return `${((f.numer / f.denom) * 100).toFixed(2)}%`;
}

/** 정확분수 문자열 — `title`(툴팁)에 보존해 표시층이 값을 감추지 않게 한다 */
export function ratioRawText(f: Ratio): string {
  return `${f.numer.toLocaleString("ko-KR")}/${f.denom.toLocaleString("ko-KR")}`;
}

/**
 * 출자관계끼리 세후영업이익·초과거래비율이 **모두 같은가** — §⑬으로 제외된 관계(이익 0)는 비교에서 뺀다.
 * 같으면 수증자별 표가 종전 숫자를, 다르면 「관계별 상이」를 그린다. 관계가 없으면(옛 결과) 같다고 본다.
 */
export function relationsUniform(relations: readonly RcRelationRow[] | undefined, key: "pretaxProfit" | "tradeRatioOver"): boolean {
  const live = (relations ?? []).filter((r) => !r.sec13Excluded);
  if (live.length <= 1) return true;
  const [first, ...rest] = live;
  return rest.every((r) => (key === "pretaxProfit" ? r.pretaxProfit === first.pretaxProfit : ratioEquals(r.tradeRatioOver, first.tradeRatioOver)));
}
