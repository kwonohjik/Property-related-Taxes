/**
 * ⑭ 상가·오피스텔 환산 서브객체(`commercialBuildingValuation`)·상속 서브객체(`commercialInheritanceValuation`)의 문자열 날짜 → 엔진 입력(Date).
 * 단건(`engine-input.ts`)·다건(`multi/route-property-input.ts`)·컴패니언(`bundled-split-helpers.ts`)·§163⑨ leaf(`route-inherited-acquisition.ts`)가
 * **같은 함수**를 쓴다 — 경로마다 복제하면 한쪽만 문자열이 엔진에 닿는다(`date-coerce.ts` 규약, redevelopment 선례).
 *
 * ⚠️ 문자열이 그대로 닿으면 §164⑧ 준용 보유월수 C가 「조용히 빠진다」(`calcStdPriceMonths`는 Date가 아니면 0) — 리뷰 2026-11 G-12 (b).
 * `toDate`는 invalid를 던진다(fail-fast) — `toOptionalDate`처럼 조용히 undefined로 만들지 않는다. 키가 없거나 빈 값이면 변환하지 않는다(종전 의미 2005-01-01).
 */
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { toDate } from "./date-coerce";

type CommercialBuildingValuationWire = { firstDisclosureDate?: string | Date | null } & Record<string, unknown>;

export function toEngineCommercialBuildingValuation(
  cbv: CommercialBuildingValuationWire,
): NonNullable<TransferTaxInput["commercialBuildingValuation"]> {
  const { firstDisclosureDate, ...rest } = cbv;
  return {
    ...rest,
    ...(firstDisclosureDate ? { firstDisclosureDate: toDate(firstDisclosureDate, "commercialBuildingValuation.firstDisclosureDate") } : {}),
  } as unknown as NonNullable<TransferTaxInput["commercialBuildingValuation"]>;
}

export function toEngineCommercialInheritanceValuation(
  civ: { firstDisclosureDate?: string | Date | null } & Record<string, unknown>,
): NonNullable<TransferTaxInput["commercialInheritanceValuation"]> {
  const { firstDisclosureDate, ...rest } = civ;
  return {
    ...rest,
    ...(firstDisclosureDate ? { firstDisclosureDate: toDate(firstDisclosureDate, "commercialInheritanceValuation.firstDisclosureDate") } : {}),
  } as unknown as NonNullable<TransferTaxInput["commercialInheritanceValuation"]>;
}
