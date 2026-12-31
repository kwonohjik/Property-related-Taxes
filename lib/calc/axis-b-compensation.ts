/**
 * 축 B(같은 물건 지분 분할) 지분 카드의 §77 감면 **보상액(현금 · 채권)** — ④ · ⑤ · ⑧ 3층의 단일 술어.
 *
 * 보상액은 **물건 단위 사실**이고, 영 §167의3①5호 선판정(`expropriation5hoStatus` · SR1225-60)은 그 합계를 **물건 전체(100%)** 양도가액과 견준다.
 * 카드마다 따로 받으면 전액 수용인데도 지분 몫을 적은 카드만 「혼합 보상」이 되어 카드마다 중과 결론이 갈렸다. 그래서 첫 카드에 §77 행이 있으면
 * 지분 카드(둘째 이후)는 그 행의 현금 · 채권 값을 읽는다(화면은 읽기 전용으로 그 값을 보인다 — 지분 카드에 남은 값은 읽지 않는다).
 *
 * - 첫 카드에 §77 행이 없으면 지분 카드 자신의 값이다(달리 읽을 곳이 없다 — ⑤도 그 칸을 연다).
 * - 채권 만기특약 · 고시일 · 직접 경작 여부는 여기서 바꾸지 않는다(고시일 fallback은 `axis-b-reduction-notice-date`).
 */
import type { AssetForm, AssetReductionForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isAxisBShareCard } from "./axis-b-reduction-notice-date";

type ExpropriationRow = Extract<AssetReductionForm, { type: "public_expropriation" }>;
export type AxisBCompensation = Pick<ExpropriationRow, "expropriationCash" | "expropriationBond">;

/** 첫 카드의 §77 행 보상액. 행이 없으면 undefined. ④가 지분 카드를 이미 판별한 자리에서 쓴다. */
export function axisBCompensationOf(primary: Pick<AssetForm, "reductions">): AxisBCompensation | undefined {
  const row = (primary.reductions ?? []).find((r): r is ExpropriationRow => r.type === "public_expropriation");
  return row ? { expropriationCash: row.expropriationCash, expropriationBond: row.expropriationBond } : undefined;
}

/** 지분 카드의 감면 행에 첫 카드의 보상액을 덮는다(④). 첫 카드에 §77 행이 없으면 그대로. */
export function withAxisBCompensation(
  shareReductions: AssetReductionForm[] | undefined,
  primary: Pick<AssetForm, "reductions">,
): AssetReductionForm[] {
  const rows = shareReductions ?? [];
  const shared = axisBCompensationOf(primary);
  return shared ? rows.map((r) => (r.type === "public_expropriation" ? { ...r, ...shared } : r)) : rows;
}

/** 폼의 `index`번 카드가 첫 카드 보상액을 읽는 지분 카드면 그 값, 아니면 undefined(카드 자신의 값). ⑤ 칸 표시 · ⑧이 쓴다. */
export function sharedCompensationOf(
  form: Pick<TransferFormData, "assets" | "assetSplitMode">,
  index: number,
): AxisBCompensation | undefined {
  return isAxisBShareCard(form, index) ? axisBCompensationOf(form.assets[0]) : undefined;
}
