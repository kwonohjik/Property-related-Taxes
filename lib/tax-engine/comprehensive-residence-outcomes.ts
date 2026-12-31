/**
 * 2027 귀속부터 — 거주 여부 관련 고지와, 해석·시행령이 정해지지 않아 함께 보여 주는 주택분 세액.
 * 처리 방침은 docs/00-pm/comprehensive-2027-amendment.plan.md §8 (Q-3·Q-4·Q-6).
 */
import { DEDUCTION_2027 } from "./comprehensive-basic-deduction";
import type { ComprehensiveProperty } from "./types/comprehensive.types";
import type { AlternativeHousingOutcome, HousingDeduction2027Detail } from "./types/comprehensive-residence.types";

/** @param houses 합산배제로 빠지지 않은 주택 */
export function residenceNotices(houses: readonly Pick<ComprehensiveProperty, "residenceStatus">[]): string[] {
  const notices: string[] = [];
  if (houses.some((h) => h.residenceStatus === undefined) && !houses.some((h) => h.residenceStatus === "resident")) {
    notices.push("거주 여부를 입력하지 않은 주택은 거주하지 않는 것으로 계산했습니다(종합부동산세법 §8①).");
  }
  if (houses.some((h) => h.residenceStatus === "unavoidable")) {
    notices.push(
      "부득이한 사유로 거주하지 못한 주택은 비거주로 계산했습니다. 거주로 보는 사유는 시행령에서 정하고, 그 주택에 1년 이상 계속 거주한 사실과 9월 16일~30일 신청이 필요하며, 거주로 보아 과세하는 횟수는 총 4회까지입니다(종합부동산세법 §8②⑥) — 확인 필요.",
    );
  }
  return notices;
}

export function alternativeHousingOutcomes(ctx: {
  detail: HousingDeduction2027Detail;
  isDeemedOneHouse: boolean;
  /** 합산배제를 뺀 공시가격 합산액 (지분·감면 반영) */
  includedValue: number;
  totalHousingTax: number;
  properties: ComprehensiveProperty[];
  excludedIds: ReadonlySet<string>;
  recalcTotalHousingTax: (properties: ComprehensiveProperty[]) => number;
}): AlternativeHousingOutcome[] {
  const { detail, isDeemedOneHouse, includedValue, totalHousingTax, properties, excludedIds } = ctx;
  const out: AlternativeHousingOutcome[] = [];
  const add = (id: AlternativeHousingOutcome["id"], tax: number) => {
    if (tax !== totalHousingTax) out.push({ id, totalHousingTax: tax });
  };
  // Q-3: 합산배제 주택을 세지 않으면 기준 이하 → 0원
  if (detail.threshold && detail.exceedsThreshold && includedValue <= detail.threshold) add("excluded_houses_not_counted", 0);
  // Q-4: 의제자에게 14억 기준을 쓰면 → 0원
  if (isDeemedOneHouse && detail.exceedsThreshold && detail.thresholdValue <= DEDUCTION_2027.THRESHOLD_ONE_HOUSE) {
    add("deemed_one_house_threshold", 0);
  }
  // Q-6: 부득이한 사유를 거주로 인정하면
  if (detail.kind !== "corporate" && properties.some((p) => p.residenceStatus === "unavoidable" && !excludedIds.has(p.propertyId))) {
    add(
      "unavoidable_as_resident",
      ctx.recalcTotalHousingTax(
        properties.map((p) => (p.residenceStatus === "unavoidable" ? { ...p, residenceStatus: "resident" as const } : p)),
      ),
    );
  }
  return out;
}
