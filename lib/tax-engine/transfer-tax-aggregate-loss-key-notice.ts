/**
 * 양도소득세 다건 집계 — 차손 통산의 「같은 세율」 판정 시점 고지 (표시 전용 · 세액 불변).
 *
 * 영 §167의2①1호의 「같은 세율을 적용받는 자산」은 **통산 전 자산 단독 승자**로 판정한다(현행 유지 — 사용자 결정 2026-12-27).
 * 조문이 판정 시점을 정하지 않았고 해석례를 확인하지 못했다. 통산·기본공제 뒤 적용 세율(합산 승자 포함)이 그 키와 달라
 * 배분이 달라질 수 있는 신고에만 「확인 필요」를 알린다 — 적용 세율로 키를 바꿔 통산만 다시 돌려 보고, 결과가 같으면 알리지 않는다.
 * §104⑤1호(전체 누진)를 채택한 신고는 바꾼 키로 다시 계산해 산출세액·결정세액·총 납부세액 중 하나라도 달라져야 알린다(사용자 결정).
 *
 * 순수 함수.
 */
import { TRANSFER } from "./legal-codes";
import { lossOffsetRateKey } from "./loss-offset-rate-key";
import { offsetLosses, type AssetRecord } from "./transfer-tax-aggregate-helpers";
import type { AppliedUnit } from "./transfer-tax-aggregate-applied-rate";
import type { CrossLossExternalAsset } from "./types/transfer-aggregate.types";

export function lossOffsetRateBasisNotice(
  records: AssetRecord[],
  /** 자산별 적용 세율 — 과세표준이 있는 자산·파트만 (국세 기준) */
  applied: readonly ({ units: readonly AppliedUnit[] } | undefined)[],
  current: Pick<ReturnType<typeof offsetLosses>, "incomeAfterOffset" | "partIncomeAfterOffset">,
  external: CrossLossExternalAsset[] | undefined,
  /**
   * §104⑤1호(전체 누진)를 채택한 신고에만 준다 — 바꾼 키로 신고를 다시 계산한 산출세액·결정세액·총 납부세액 중 하나라도 달라지는가.
   * 이때 `applied`는 채택하지 않은 2호 계산의 세율이라 「적용된 세율」로 말하지 않는다.
   */
  generalTaxDiffers?: (alternative: AssetRecord[]) => boolean,
): string | undefined {
  const changed: string[] = [];
  const alternative = records.map((r, i) => {
    const units = applied[i]?.units ?? [];
    const keyOf = (u: AppliedUnit) =>
      lossOffsetRateKey({
        rateClause: u.applied.rateClause,
        appliedRate: u.applied.appliedRate,
        surchargeReliefRate: u.applied.surchargeReliefRate,
        propertyType: r.correctedItem.propertyType,
        propertyId: r.item.propertyId,
        transferDate: r.correctedSingleInput.transferDate,
      });
    let differs = false;
    const replace = (own: string, keys: string[]) => {
      // 파트 여러 장의 적용 세율이 갈리면 한 행의 키로 옮길 수 없다 — 그대로 둔다.
      if (new Set(keys).size !== 1 || keys[0] === own) return own;
      differs = true;
      return keys[0];
    };
    const lossParts = r.lossParts?.map((p) => ({ ...p, rateKey: replace(p.rateKey, units.filter((u) => u.partName === p.kind).map(keyOf)) }));
    const lossOffsetRateKeyOfAsset = lossParts ? r.lossOffsetRateKey : replace(r.lossOffsetRateKey, units.map(keyOf));
    if (differs) changed.push(r.item.propertyLabel);
    return { ...r, lossOffsetRateKey: lossOffsetRateKeyOfAsset, ...(lossParts ? { lossParts } : {}) };
  });
  if (changed.length === 0) return undefined;
  const after = offsetLosses(alternative, external);
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  if (same(after.incomeAfterOffset, current.incomeAfterOffset) && same(after.partIncomeAfterOffset, current.partIncomeAfterOffset))
    return undefined;
  if (generalTaxDiffers && !generalTaxDiffers(alternative)) return undefined;
  const [appliedAs, basis] = generalTaxDiffers
    ? [`${TRANSFER.COMPARATIVE_TAXATION} 2호 계산에서 적용한 세율`, "그 세율"]
    : ["적용된 세율", "적용된 세율"];
  return (
    `${TRANSFER.LOSS_OFFSET} — 양도차손을 먼저 공제하는 「같은 세율을 적용받는 자산」은 통산하기 전에 자산마다 계산한 세율로 정했습니다. ` +
    `통산·기본공제 뒤 ${appliedAs}이 그와 다른 자산(${changed.join(" · ")})이 있어, ${basis}을 기준으로 하면 차손 배분이 달라질 수 있습니다. ` +
    "세율을 판정하는 시점을 정한 명문과 해석례를 확인하지 못했습니다 — 확인 필요."
  );
}
