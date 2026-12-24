/**
 * 겸용주택 3-시점 환산의 §164⑦ 산식 괄호 단서(§164⑧ 준용) — ⑤ 안내·⑧ 차단의 단일 소스.
 *
 * 전기 자료를 받지 않으므로 준용 대상이면 계산하지 않는다(사용자 결정 Q-3 (a)). 엔진(`calcHousingEstimatedAcq`)도 같은 술어로 막는다.
 * 2005.4.30. 전 상속·증여는 환산을 끌 수 없어(R-1) 준용해 구한 가액을 이 패널 안의 전용 칸(`mixedPhdProvisoHousingPrice`)으로 받는다
 * (계획서: docs/00-pm/mixed-163-9-direct-housing-price.plan.md · 칸 분리: docs/00-pm/sec164-8-remaining-limits-fix.plan.md §3).
 * 합계 식은 엔진과 같다 — 보유 중 용도변경이 있으면 시점별 면적이 다르고(Case B), Case A는 상가건물 기준시가까지 더한다.
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { computeAcqDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import { needsSec164_8 } from "@/lib/tax-engine/sec164-7-proviso";
import { sec164_8UnsupportedMessage } from "@/lib/tax-engine/sec164-7-proviso";
import { deriveMixedAreasOfForm } from "./transfer-pre1990-phd-bridge";
import { derivePre1990PhdLandPricePerSqmAtAcq } from "./transfer-pre1990-phd-bridge";
import { isMixedUseCaseA } from "./mixed-use-case";
import { mixedSec163_9CompareOf } from "./mixed-use-sec163-9";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const area = (raw: string | undefined): number => parseFloat(raw ?? "") || 0;

function landAreas(asset: AssetForm, caseA: boolean): { atAcq: number; atFirst: number } {
  const derived = deriveMixedAreasOfForm(asset);
  if (caseA) {
    const whole = derived.residentialLandArea + derived.commercialLandArea;
    return { atAcq: whole, atFirst: whole };
  }
  const atFirst = derived.residentialLandArea;
  if (!asset.hasPartialUsageChange || !asset.partialChangeDirection || !asset.partialChangeDate) return { atAcq: atFirst, atFirst };
  const atAcq = computeAcqDerivedAreas(
    {
      residentialFloorArea: area(asset.residentialFloorArea),
      nonResidentialFloorArea: area(asset.nonResidentialFloorArea),
      buildingFootprintArea: area(asset.buildingFootprintArea),
      totalLandArea: area(asset.mixedUseTotalLandArea),
      partialUsageChange: {
        direction: asset.partialChangeDirection,
        acqResidentialArea: area(asset.partialChangeAcqResidentialArea) || undefined,
        acqCommercialArea: area(asset.partialChangeAcqCommercialArea) || undefined,
      },
    },
    derived,
  ).residentialLandArea;
  return { atAcq, atFirst };
}

/** 준용 대상인가 — 날짜를 고쳐 치는 도중에도 부르므로 던지지 않는다. */
function mixedPhdNeedsSec164_8(asset: AssetForm, transferDate: string): boolean {
  const acquisitionDate = toOptionalDate(asset.acquisitionDate);
  const firstDisclosureDate = toOptionalDate(asset.phdFirstDisclosureDate);
  // 단가 우선순위는 ④(`buildMixedUsePayload`의 `landSqmAtAcq`)와 같다.
  const landAtAcq =
    parseAmount(asset.phdLandPricePerSqmAtAcq) ||
    parseAmount(asset.mixedAcqLandPricePerSqm) ||
    (derivePre1990PhdLandPricePerSqmAtAcq(asset, transferDate) ?? 0);
  const landAtFirst = parseAmount(asset.phdLandPricePerSqmAtFirst);
  if (!acquisitionDate || !firstDisclosureDate || !(landAtAcq > 0) || !(landAtFirst > 0)) return false;
  const caseA = isMixedUseCaseA(asset);
  const areas = landAreas(asset, caseA);
  const shopAtAcq = caseA
    ? parseAmount(asset.phdCommercialBuildingStdPriceAtAcq) || parseAmount(asset.mixedAcqCommercialBuildingPrice)
    : 0;
  const shopAtFirst = caseA ? parseAmount(asset.phdCommercialBuildingStdPriceAtFirst) : 0;
  return needsSec164_8({
    sumAtAcq: landAtAcq * areas.atAcq + parseAmount(asset.phdBuildingStdPriceAtAcq) + shopAtAcq,
    sumAtFirst: landAtFirst * areas.atFirst + parseAmount(asset.phdBuildingStdPriceAtFirst) + shopAtFirst,
    landArea: areas.atFirst,
    acquisitionDate,
    firstDisclosureDate,
  });
}

/** 2005.4.30. 전 상속·증여인가 — 환산을 끌 수 없다(R-1). `isFractionalSplit`은 부담부증여 담보 승 판정용(④와 같은 값을 넘긴다). */
const cannotTurnOff = (asset: AssetForm, isFractionalSplit?: boolean): boolean =>
  mixedSec163_9CompareOf(asset, isFractionalSplit)?.era === "clause";

/** ⑤ 칸 노출 = ⑧ 요구 = 엔진이 읽는 조건: 준용 대상이고 환산을 끌 수 없을 때만 준용 가액을 직접 받는다. */
export function mixedPhdDirectPriceOpen(asset: AssetForm, transferDate: string, isFractionalSplit?: boolean): boolean {
  return cannotTurnOff(asset, isFractionalSplit) && mixedPhdNeedsSec164_8(asset, transferDate);
}

/**
 * 엔진 `acquisitionStandardPrice.housingPrice` 자리에 갈 폼 칸 — 준용 가액을 받는 상태면 전용 칸, 아니면 공시가격 칸(④ · 부담부증여 합계 표시 공용).
 * 두 값은 뜻이 달라 서로 대신하지 않는다.
 */
export function mixedAcqHousingPriceField(
  asset: AssetForm,
  transferDate: string,
  isFractionalSplit?: boolean,
): "mixedPhdProvisoHousingPrice" | "mixedAcqHousingPrice" {
  return asset.usePreHousingDisclosure === true && mixedPhdDirectPriceOpen(asset, transferDate, isFractionalSplit)
    ? "mixedPhdProvisoHousingPrice"
    : "mixedAcqHousingPrice";
}

export const MIXED_PHD_DIRECT_PRICE_LABEL = "취득당시 주택가액(§164⑧ 준용)";

/** 준용 대상이면 안내 문구, 아니면 null (⑤·⑧ 공용) — 직접 받은 가액이 있어도 문구는 그대로다(⑤는 칸과 함께 계속 보인다). */
export function mixedPhdProvisoMessage(asset: AssetForm, transferDate: string, isFractionalSplit?: boolean): string | null {
  if (!mixedPhdNeedsSec164_8(asset, transferDate)) return null;
  return cannotTurnOff(asset, isFractionalSplit)
    ? `${sec164_8UnsupportedMessage()}. 「${MIXED_PHD_DIRECT_PRICE_LABEL}」 칸에 준용해 산정한 가액을 직접 입력하세요.`
    : `${sec164_8UnsupportedMessage()}. 「취득 당시 개별주택가격 미공시」를 끄고 취득시 개별주택공시가격 칸에 준용해 산정한 가액을 직접 입력하세요.`;
}
