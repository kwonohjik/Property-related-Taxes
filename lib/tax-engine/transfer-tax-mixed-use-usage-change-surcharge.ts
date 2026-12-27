/**
 * SR1225-136(사용자 결정 14) — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분을 1세대1주택 비과세에서 뗐을 때(바꾼 날부터 「소득세법 시행령」
 * §154① 요건 미달 — 부동산거래관리과-1405), 그 부분의 다주택 중과 판정.
 *
 * 당초 주택분이 1세대1주택 의제(§155① 일시적 2주택 · §155의 다른 항 · 조특법)로 비과세되면 영 §167의10①15호(3주택 이상은 §167의3①13호 등)가
 * 「같은 항의 요건을 모두 충족하는 주택」을 중과에서 뺀다. 바꾼 부분은 그 요건(§154①)을 채우지 못했으므로 이 호에서 빼지 않는다 — 같은 정밀 판정을
 * 「§154① 요건 미충족」(`meetsOneHouseRequirements: false`)으로 한 번 더 부른다. 한시 유예(영 §167의3①12의2)와 15호 밖의 배제(1호 · 9호 · 10호 …)는
 * 같은 판정이 그대로 본다. 정면 해석이 없다 → 확인 필요(`mixedUsageChangeSurchargeNotice`).
 */
import { judgeMixedUseMultiHouseSurcharge, mixedSurchargeFallbackFacts, type MixedSurchargeJudgeArgs } from "./transfer-tax-mixed-use-surcharge-judge";
import { mixedSurchargeAddons } from "./transfer-tax-mixed-use-rate-parts";
import { resolveSurchargeApplication, type SurchargeApplication } from "./transfer-tax-surcharge-predicate";
import { surchargeClause, type SurchargeRateClause } from "./transfer-tax-rate-clause";
import type { MixedUseRatePart } from "./transfer-tax-mixed-use-clause2";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import type { MixedUseGainBreakdown } from "./types/transfer-mixed-use.types";

export interface MixedUsageChangeSurcharge {
  application: SurchargeApplication;
  surchargeAddon: number | undefined;
  localSurchargeAddon: number | undefined;
  /** 세율 파트 가산 축(`buildMixedRateParts`의 `usageChangeSurcharge`) — 가산율이 없으면 빈 객체 */
  ratePart: Pick<MixedUseRatePart, "surchargeAddon" | "localSurchargeAddon" | "surchargeClause" | "surchargeRelief">;
  /** 결과 echo(`MixedUseGainBreakdown.usageChangeSurcharge`) */
  echo: NonNullable<MixedUseGainBreakdown["usageChangeSurcharge"]>;
}

export function judgeMixedUsageChangeSurcharge(
  args: MixedSurchargeJudgeArgs,
  surchargeSpecialRules: ParsedRates["surchargeSpecialRules"],
): MixedUsageChangeSurcharge {
  const judged = judgeMixedUseMultiHouseSurcharge({ ...args, exemption: { ...args.exemption, meetsOneHouseRequirements: false } });
  const application = resolveSurchargeApplication(
    { ...mixedSurchargeFallbackFacts(args.asset), transferDate: args.transferDate, surchargeExcludedByReduction: judged.reductionExclusion?.excluded === true },
    judged.multiHouseSurcharge,
    surchargeSpecialRules,
  );
  const addons = mixedSurchargeAddons(application, args.transferDate);
  const type = application.effectiveSurchargeType;
  return {
    application,
    ...addons,
    ratePart:
      addons.surchargeAddon !== undefined && type !== "none"
        ? { ...addons, surchargeClause: surchargeClause(type) as SurchargeRateClause, surchargeRelief: application.reliefHouse === "yes" }
        : {},
    echo: {
      applied: application.isSurchargeApplied || application.isRateSurchargeApplied,
      lthdExcluded: application.isSurchargeApplied,
      ...(addons.surchargeAddon !== undefined ? { surchargeAddon: addons.surchargeAddon } : {}),
      houseCount: application.effectiveHouseCount,
      ...(judged.multiHouseSurcharge ? { judgment: judged.multiHouseSurcharge } : {}),
    },
  };
}

/**
 * 바꾼 부분에만 중과가 걸렸다는 고지(단건 · 함께 양도가 같은 문장). 당초 주택분 판정에서 빠진 배제 사유(의제 호)를 그대로 인용한다.
 * 당초 주택분과 결론이 같으면(둘 다 중과 · 둘 다 중과 없음) undefined.
 */
export function mixedUsageChangeSurchargeNotice(
  changed: MixedUsageChangeSurcharge,
  main: { application: SurchargeApplication; judgment: MultiHouseSurchargeResult | undefined },
): string | undefined {
  const mainApplied = main.application.isSurchargeApplied || main.application.isRateSurchargeApplied;
  if (!changed.echo.applied || mainApplied) return undefined;
  const dropped = (main.judgment?.exclusionReasons ?? []).filter((r) => !(changed.echo.judgment?.exclusionReasons ?? []).some((c) => c.type === r.type));
  const basis = dropped.length > 0 ? `(당초 주택분 배제 사유: ${dropped.map((r) => r.detail).join(" · ")})` : "";
  const rate = changed.surchargeAddon !== undefined ? `가산세율 ${Math.round(changed.surchargeAddon * 100)}%p` : "세율 가산 없음";
  const lthd = changed.echo.lthdExcluded ? " · 장기보유특별공제는 표1 대신 배제(「소득세법」 제95조 제2항 본문 괄호)" : "";
  return (
    "상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(「소득세법 시행령」 제154조 제1항)을 채우지 못해, 1세대1주택으로 보는 주택 중 " +
    `「같은 항의 요건을 모두 충족하는 주택」을 다주택 중과에서 빼는 규정${basis}에서 빼지 않고 다주택 중과(${rate}${lthd})를 적용했습니다 — ` +
    "겸용주택의 바꾼 부분을 정면으로 다룬 해석이 없어 확인 필요"
  );
}
