/**
 * ⑫ 상업용건물·오피스텔 환산 서브객체 — **§164⑥ 산식 괄호 단서(§164⑧ 준용)** 필수 입력
 * (2026-09-30 Zod↔엔진 필수 점검 2차 · CB1, 계획서 `docs/00-pm/zod-engine-required-mismatch.plan.md` §4.2).
 *
 * 「소득세법 시행령」 §164⑥ 산식 괄호: 취득당시 기준시가합과 최초고시당시 기준시가합이 **같으면**
 * §164⑧을 준용한다 — 엔진은 그 분모를 전기(취득 직전 고시분) 기준시가합 B로 대체한다
 * (`commercial-building-valuation.ts` `calcSec164_8AdjustedDenominator`). B가 없으면 대체가 **조용히
 * 생략되어** 비율 1로 계산됐다(200 + 다른 세액).
 *
 * ⑧ 거울: `transfer-tax-validate-commercial-asset.ts` `validateCommercialEstimatedAsset` pre_disclosure 분기의
 * `isSec164_8ProvisoApplicable(asset) && !cbPrevStdPriceSum`. 합계 산식은 엔진과 **같은 함수**
 * (`calcStdPriceSum` — 토지분 INT 후 합산)를 쓴다 — ⑧의 `stdPriceSumAt`도 같은 산식이다.
 *
 * ⚠️ ⑧은 취득시 개별공시지가를 **직접 입력값**(`cbLandPricePerSqmAtAcq`)으로 판정하고, ④는 1990.8.30. 전
 *    취득이면 §164④ 등급환산값을 실어 보낸다(`effectiveCommercialLandPriceAtAcq`). 여기서는 엔진이 실제로
 *    보는 값(④가 보낸 값)으로 판정한다 — 등급환산값이 최초고시 값과 우연히 같아지는 조합에서만 둘이
 *    갈릴 수 있다(계획서 §4.3 확인 필요로 기록).
 */
import { z } from "zod";
import { commercialBuildingValuationSchema } from "./transfer-tax-building-schemas";
import { calcStdPriceSum } from "@/lib/tax-engine/commercial-building-valuation";
import { COMMERCIAL_FIRST_DISCLOSURE_MISSING_MESSAGE } from "@/lib/calc/commercial-first-disclosure";
import {
  COMMERCIAL_FIRST_DISCLOSURE_AFTER_ACQUISITION_MESSAGE,
  COMMERCIAL_FIRST_DISCLOSURE_FLOOR,
  COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE,
  commercialFirstDisclosureDateInRange,
  isCommercialPreFirstDisclosure,
} from "@/lib/tax-engine/commercial-first-disclosure";

type Cbv = z.infer<typeof commercialBuildingValuationSchema>;

export function refineCommercialSec164_8Proviso(v: Cbv, ctx: z.RefinementCtx): void {
  if (v.isPreDisclosure !== true) return;
  const { landPriceAtAcquisition, buildingStdPriceAtAcquisition } = v;
  const { landPriceAtFirstDisclosure, buildingStdPriceAtFirstDisclosure } = v;
  // 부재는 형제 refine(`transfer-tax-schema-refines.ts` pre_disclosure 필수)이 따로 막는다.
  if (!landPriceAtAcquisition || !buildingStdPriceAtAcquisition) return;
  if (!landPriceAtFirstDisclosure || !buildingStdPriceAtFirstDisclosure) return;
  const atAcq = calcStdPriceSum(landPriceAtAcquisition, v.landArea, buildingStdPriceAtAcquisition);
  const atFirst = calcStdPriceSum(landPriceAtFirstDisclosure, v.landArea, buildingStdPriceAtFirstDisclosure);
  if (atAcq > 0 && atAcq === atFirst && !v.prevStdPriceSum) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["prevStdPriceSum"],
      message:
        "취득당시 기준시가합과 최초고시당시 기준시가합이 같습니다 — §164⑥ 산식 괄호 단서에 따라 §164⑧을 준용하므로 전기(취득 직전 고시분)의 토지·건물 기준시가 합계액이 필요합니다 (소득세법 시행령 §164⑥·⑧)",
    });
  }
}

/** 단건·다건 본체(`propertyBaseShape`)와 컴패니언(`companionAssetSchema`)이 **같은 스키마**를 쓴다. */
export const commercialBuildingValuationRequiredSchema =
  commercialBuildingValuationSchema.superRefine(refineCommercialSec164_8Proviso);

/**
 * 자산별 최초고시일(리뷰 2026-11 G-12 (b)) — 범위(2005-01-01 ≤ 날짜 ≤ 양도일) + pre_disclosure는 취득일 < 날짜(엄격).
 * ⑧ `commercialFirstDisclosureIssue`와 **같은 leaf 판정**(`lib/tax-engine/commercial-first-disclosure.ts`)이다 — 「⑧ 통과 ⇒ ⑫ 200」.
 * 날짜가 없으면: 취득 2005-01-01 전이면 통과(옛 API 호환 — 없음 = 종전 의미 2005-01-01, 그 값이 C를 실제로 만들던 구간) ·
 * **취득 2005-01-01 이후의 pre_disclosure는 400** — 종전엔 C가 ≤ 0이라 조용히 빠졌고(이 필드를 만든 이유인 오값) ⑧은 같은 입력을 막는다(⑧↔⑫ 대칭).
 * 단건·다건 본체(`addPropertyRefines`)와 컴패니언 루프가 같은 함수를 부른다.
 */
export function refineCommercialFirstDisclosureDate(
  cbv: { isPreDisclosure?: boolean; firstDisclosureDate?: string } | null | undefined,
  acquisitionDate: string | undefined,
  transferDate: string | undefined,
  ctx: z.RefinementCtx,
  prefix: (string | number)[] = [],
): void {
  const d = cbv?.firstDisclosureDate;
  const path = [...prefix, "commercialBuildingValuation", "firstDisclosureDate"];
  if (!d) {
    const acq = acquisitionDate?.slice(0, 10);
    if (cbv?.isPreDisclosure === true && acq && acq >= COMMERCIAL_FIRST_DISCLOSURE_FLOOR) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: COMMERCIAL_FIRST_DISCLOSURE_MISSING_MESSAGE });
    }
    return;
  }
  if (!commercialFirstDisclosureDateInRange(d, transferDate)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE });
    return;
  }
  if (cbv?.isPreDisclosure === true && !isCommercialPreFirstDisclosure(acquisitionDate, d)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: COMMERCIAL_FIRST_DISCLOSURE_AFTER_ACQUISITION_MESSAGE });
  }
}

/** 상속·증여 상가 §163⑨2호 최초고시일 범위 — 상속개시일과의 순서는 요구하지 않는다(날짜 ≤ 기준일이면 경계상 §164⑥ 대상이 아닐 뿐 오류가 아니다 — ⑧도 같다). */
export function refineCommercialInheritanceFirstDisclosureDate(
  civ: { firstDisclosureDate?: string } | null | undefined,
  transferDate: string | undefined,
  ctx: z.RefinementCtx,
  prefix: (string | number)[] = [],
): void {
  const d = civ?.firstDisclosureDate;
  if (!d || commercialFirstDisclosureDateInRange(d, transferDate)) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: [...prefix, "commercialInheritanceValuation", "firstDisclosureDate"],
    message: COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE,
  });
}
