/**
 * ④⑬ 다주택 중과 판정 메뉴 — 폼 → API 본문 · fetch (계획서 §4.2 · P4).
 *
 * 1주택 판정 본문(`buildOneHouseExemptionApiBody`)을 그대로 쓰고 **중과 축만** 더한다 — 두 메뉴가 같은 폼(store)을 공유하므로
 * 비과세 축 변환을 두 벌 두지 않는다.
 *
 * | 덧붙이는 것 | 1주택 본문 | 중과 본문 |
 * |---|---|---|
 * | 양도 주택 자체 배제 사실(`sellingHouseExclusion` — 사원용·문화유산·어린이집·11호 계약 등) | 싣지 않는다(§167의10 중과 축) | 양도 주택 행에 싣는다 |
 * | 명부가 빈 세대의 양도 주택 행 | 없다 | 싣는다(주택 수 1 · 조정대상지역 판정을 엔진이 하게) |
 * | 한시 유예 나·다목(`gracePeriod`) | 없다 | 계산기 ④와 같은 `gracePeriodInScope` — 판정 폼엔 주택 수 스칼라가 없어 명부 파생값 폼으로 |
 *
 * 명부 행의 중과 칸(4호·8호·8호의2 · 배우자 보유 등)은 `buildOtherHousesPayload`가 이미 싣는다(두 본문 공통).
 */
import { buildOneHouseExemptionApiBody } from "./one-house-exemption-api";
import { judgmentSaleIsHousing } from "@/lib/stores/one-house-judgment-form.types";
import { buildHousesPayload } from "./transfer-tax-api-houses";
import { gracePeriodInScope } from "./grace-period-scope";
import { cardRentalSurchargeHouseCount } from "./card-rental-house-count";
import { rosterOriginQuestionOpen } from "./roster-origin-question";
import { formatFieldErrors } from "./transfer-tax-error-format";
import { surchargeReliefPayload } from "./surcharge-relief-scope";
import { withDerivedHouseCount, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { parseAmount } from "@/lib/calc/number-parse";
import { toSurchargeSimulationPayload, type SurchargeSimulationInputForm } from "./surcharge-simulation-input";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";

export function buildMultiHouseSurchargeApiBody(form: OneHouseJudgmentFormData): {
  property: Record<string, unknown>;
  sellingRightValue?: number;
} {
  const base = buildOneHouseExemptionApiBody(form);
  const primary = form.assets[0];
  // V-5 — 양도 조합원입주권의 종전 주택의 가격. 입주권 양도일 때만 싣는다(칸 노출과 같은 술어). 0·빈 값은 미입력이라 싣지 않는다
  //   (보유 권리 목록 ④ `buildPresaleRightsPayload`와 같은 규칙 — route는 산입으로 판정한다).
  const sellingRightValue =
    primary.assetKind === "right_to_move_in" ? parseAmount(form.surchargeSellingRightValue) || undefined : undefined;
  // MHS2612-MS-58 — 조합원입주권 양도에는 양도 주택 전용 배제·한시 유예를 싣지 않는다(⑧·⑤와 같은 `judgmentSaleIsHousing` 게이트).
  const houses = buildHousesPayload(primary, form.houses, form.presaleRights.length, judgmentSaleIsHousing(form) ? form.sellingHouseExclusion : undefined, form.transferDate, {
    includeSellingWithoutRoster: true,
    // D-66 — 1주택 본문과 같은 게이트(입주권 양도면 행의 §155⑧ echo를 싣지 않는다)
    omitOneHouseFactRows: !judgmentSaleIsHousing(form),
    // MHS2612-MS-16 — 원조합원 기존건물 취득일은 ⑤ 경위 질문이 열린 행만(1주택 본문은 이 옵션을 넘기지 않아 싣지 않는다)
    originQuestionOpen: (h) => rosterOriginQuestionOpen(form, h, true),
    cardRentalHouses: cardRentalSurchargeHouseCount(withDerivedHouseCount(form)), // SR1225-10 — 11호 범위(⑤·⑧과 같은 파생 폼)
  });
  return {
    property: {
      ...base,
      ...(houses ? { houses, sellingHouseId: "selling" } : {}),
      ...(judgmentSaleIsHousing(form) && gracePeriodInScope(withDerivedHouseCount(form)) && form.gracePeriod ? { gracePeriod: form.gracePeriod } : {}),
      ...surchargeReliefPayload(withDerivedHouseCount(form), 0), // §104⑧ 완화 대상 답(⑤와 같은 술어)
    },
    ...(sellingRightValue ? { sellingRightValue } : {}),
  };
}

/**
 * MHS2612-MS-56 — route가 `propertySchema`를 `property` 아래에 중첩해 400 fieldErrors 키에 `property.`가 붙는다.
 * 선두 `property.`만 떼어 1주택 판정과 같은 한국어 라벨(`translateField`)로 보인다. `sellingRightValue`·`simulation.*`은 그대로 둔다.
 */
export function stripPropertyPrefix(fieldErrors: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, msgs] of Object.entries(fieldErrors)) {
    out[key.startsWith("property.") ? key.slice("property.".length) : key] = msgs;
  }
  return out;
}

/**
 * ⑬ fetch — 판정 route envelope(`{ data }` · `{ error: { code, message, fieldErrors? } }`)는 1주택 판정과 같다.
 * `simulation`을 주면 같은 요청이 판정과 세부담 시뮬레이션(D3c)을 함께 돌려준다.
 */
export async function callMultiHouseSurchargeJudgmentAPI(
  form: OneHouseJudgmentFormData,
  simulation?: SurchargeSimulationInputForm,
): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await fetch("/api/calc/multi-house-surcharge-judgment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...buildMultiHouseSurchargeApiBody(form),
      ...(simulation ? { simulation: toSurchargeSimulationPayload(simulation, form) } : {}),
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (json as { error?: { message?: string; fieldErrors?: Record<string, string[]> } } | null)?.error;
    const message = error?.message ?? `HTTP ${res.status}`;
    if (error?.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
      throw new Error(formatFieldErrors(stripPropertyPrefix(error.fieldErrors), message));
    }
    throw new Error(message);
  }
  return (json as { data: MultiHouseSurchargeJudgmentResponse }).data;
}
