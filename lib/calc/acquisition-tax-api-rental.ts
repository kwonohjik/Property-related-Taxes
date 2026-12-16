/**
 * ④ 민간임대사업자 취득세 감면(지특법 §31·§31의3·§177의2) — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §4·§6)
 *
 * 메인 `acquisition-tax-api.ts`(720줄)는 `rentalReductionBody` 호출 1줄만 갖는다.
 * 칸이 화면에 보이는 경로만 body에 싣는다 — 숨은 칸의 남은 값이 엔진에 닿지 않게(3중 패턴: 화면 ⑤·validate ⑧과 같은 술어).
 * 경로 판정은 엔진 단일 소스(`resolveRentalPath`)를 쓴다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { isRentalReductionVisible } from "@/components/calc/acquisition/shared";
import { resolveRentalUnitKind } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { RENTAL_UNIT_KINDS_BY_PROPERTY, resolveRentalPath } from "@/lib/tax-engine/acquisition-private-rental-reduction";
import type { RentalRegistrationType, RentalUnitKind } from "@/lib/tax-engine/types/acquisition-rental.types";

/** 폼 상태에서 이 변환이 읽는 칸 — UI PR의 `FormState`가 이 이름 그대로 가진다 */
export interface RentalFormSlice {
  propertyType: string;
  acquisitionCause: string;
  isPrivateRentalReduction: boolean;
  rentalRegistrationType: RentalRegistrationType | "";
  rentalRegistrationDate: string;
  rentalRegistrationApplyDate: string;
  rentalPermitDate: string;
  rentalUnitKind: RentalUnitKind | "";
  rentalFirstFromBuilder: boolean;
  rentalLongTerm20Units: boolean;
  /** 「미입력」("")과 「아니오」("no")를 구분한다 — 엔진은 undefined=미입력 · false=아니오 */
  rentalInHousingTradeReportArea: "" | "yes" | "no";
  /** 전용면적 — 주택은 ④ 본문이 이미 보내고, 오피스텔·토지는 이 카드가 같은 칸에서 받는다 */
  areaSqm: string;
  /** 수도권(3단계 칸) — ② 분양 경로의 3억·6억 한도 판정 */
  isMetropolitanRegion: boolean;
  /** 「미입력」과 「없음(0)」을 구분하려고 문자열로 둔다 */
  minTaxSameOwnerPriorTax: string;
}

const strOrUndef = (v: string) => (v.trim() ? v.trim() : undefined);

export function buildRentalReductionBody(form: RentalFormSlice): Record<string, unknown> {
  if (!form.isPrivateRentalReduction) return {};
  const body: Record<string, unknown> = { isPrivateRentalReduction: true };
  const path = resolveRentalPath(form.propertyType, form.acquisitionCause);
  if (form.rentalRegistrationType) body.rentalRegistrationType = form.rentalRegistrationType;
  const regDate = strOrUndef(form.rentalRegistrationDate);
  if (regDate) body.rentalRegistrationDate = regDate;
  // 물건 유형과 어긋난 구분은 빈 값으로 읽는다(엔진은 불성립 사유로 막는다)
  const kind = form.rentalUnitKind;
  if (kind && RENTAL_UNIT_KINDS_BY_PROPERTY[form.propertyType]?.includes(kind)) body.rentalUnitKind = kind;
  // 신청일 — 장기일반 아파트 매입임대(분양 경로)만 판정에 쓴다
  const applyDate = strOrUndef(form.rentalRegistrationApplyDate);
  if (applyDate && form.rentalRegistrationType === "long_general" && kind === "apartment" && path === "presale") {
    body.rentalRegistrationApplyDate = applyDate;
  }
  const permitDate = strOrUndef(form.rentalPermitDate);
  if (permitDate && path === "land") body.rentalPermitDate = permitDate;
  if (path === "presale") {
    if (form.rentalFirstFromBuilder) body.rentalFirstFromBuilder = true;
    // 이상값은 미입력으로 읽는다(⑧이 막는다)
    if (form.rentalInHousingTradeReportArea === "yes" || form.rentalInHousingTradeReportArea === "no") {
      body.rentalInHousingTradeReportArea = form.rentalInHousingTradeReportArea === "yes";
    }
    // 수도권은 true/false 모두 전송(주택 ④와 같은 규약) — false를 빼면 엔진이 「미입력」으로 읽는다
    body.isMetropolitanRegion = form.isMetropolitanRegion;
  }
  const area = parseFloat(form.areaSqm);
  if (area > 0) body.areaSqm = area;
  if (form.rentalLongTerm20Units) body.rentalLongTerm20Units = true;
  if (strOrUndef(form.minTaxSameOwnerPriorTax) !== undefined) body.minTaxSameOwnerPriorTax = parseAmount(form.minTaxSameOwnerPriorTax);
  return body;
}

/** 메인 ④ 호출 1줄 — 카드가 보이는 경우만(⑤·⑧과 같은 술어), 대상 구분은 `resolveRentalUnitKind`(⑧과 같은 해석) */
export function rentalReductionBody(form: FormState): Record<string, unknown> {
  if (!isRentalReductionVisible(form)) return {};
  return buildRentalReductionBody({ ...form, rentalUnitKind: resolveRentalUnitKind(form) });
}
