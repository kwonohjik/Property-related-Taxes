/**
 * ⑧ 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — step 5 검증 (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §8.1)
 *
 * 칸 노출 술어는 ⑤·④와 같은 `natHousingFieldFlags`(엔진 `natHousingQuestionFlags` 재사용)다. 숨은 칸의 남은 값은 막지 않는다.
 * ⑧ ⊇ ⑫: 화면은 유형 미선택(한도 이하)을 막고 API는 유형 미전송을 현행(면적만) + 고지로 받는다 — 의도된 하위호환.
 * 반대 방향(⑧ 통과 ↔ Zod·엔진 400)은 `__tests__/calc/acquisition-nat-housing-inputs.anchor.test.ts` 격자가 막는다.
 */
import { natHousingFieldFlags, natHousingNonScaleAmounts } from "@/lib/calc/acquisition-nat-housing-fields";
import { formFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { parseAmount } from "@/lib/calc/number-parse";
import type { FormState } from "@/components/calc/acquisition/shared";

const HEAD = "농어촌특별세 서민주택 판정(농어촌특별세법 시행령 §4⑤)";

export function validateNatHousing(form: FormState): string | null {
  const f = natHousingFieldFlags(form);
  if (!f.visible) return null;
  if (f.kindRequired && f.kind === undefined) {
    return `${HEAD} — 주택 유형(공동주택 / 단독주택 / 다가구주택)을 선택하세요.`;
  }
  if (f.landRatio && form.natHousingLandRatio !== "within" && form.natHousingLandRatio !== "over") {
    return `${HEAD} — 부수토지가 주택바닥면적 × 용도지역 배율 이내인지 선택하세요.`;
  }
  if (f.withinUnits && form.natHousingWithinUnits !== "exists" && form.natHousingWithinUnits !== "none") {
    return `${HEAD} — 국민주택 규모 이하 가구가 있는지 선택하세요.`;
  }
  if (!f.nonScaleBase) return null;
  const a = natHousingNonScaleAmounts(form, f.burdenedTwo);
  if (f.burdenedTwo) {
    if (!(a.total > 0)) return `${HEAD} — 유상분·무상분의 서민주택이 아닌 부분 과세표준(원)을 입력하세요 (한쪽은 0 가능).`;
    const over = burdenedPartOver(form, a);
    if (over) return over;
  } else if (!(a.onerous > 0)) {
    return `${HEAD} — 서민주택이 아닌 부분의 과세표준(원)을 입력하세요.`;
  }
  const known = formKnownEngineTaxBase(form);
  if (known !== undefined && a.total > known) {
    return `${HEAD} — 서민주택이 아닌 부분 과세표준(${a.total.toLocaleString("ko-KR")}원)이 전체 과세표준(${known.toLocaleString("ko-KR")}원)보다 큽니다.`;
  }
  return null;
}

/**
 * 부담부증여 부분별 상한 — 엔진(`natHousingScopeForBurdened`)은 유상분 몫 > 유상분 과세표준, 무상분 몫 > 무상분 과세표준이면 422다.
 * 유상분 과세표준 = min(채무액, 전체 가액), 무상분 = 전체 가액 − 채무액(`acquisition-tax-base.ts` `calcBurdenedGiftTaxBase`).
 * 화면은 채무액을 늘 알고, 전체 가액은 시가인정액을 넣었을 때만 안다(시가표준액은 공시가격 입력에서 엔진이 정한다) — 아는 범위만 막는다.
 * 시가인정액이 없으면 무상분 상한은 계산 단계의 422 메시지(엔진 문구)로 보인다.
 */
function burdenedPartOver(form: FormState, a: { onerous: number; gratuitous: number }): string | null {
  // 배우자·직계존비속 매매는 엔진과 같은 판정이 두 부분의 과세표준을 확정한다(유상분 = 지급이 증명된 금액)
  const split = formFamilySale(form)?.taxBase?.breakdown;
  const enc = split ? split.onerousTaxBase ?? 0 : parseAmount(form.encumbrance);
  if (!(enc > 0)) return null;
  const mv = split ? (split.onerousTaxBase ?? 0) + (split.gratuitousTaxBase ?? 0) : parseAmount(form.marketValue);
  const onerousBase = mv > 0 ? Math.min(enc, mv) : enc;
  if (a.onerous > onerousBase) {
    return `${HEAD} — 유상분 중 서민주택이 아닌 부분(${a.onerous.toLocaleString("ko-KR")}원)이 유상분 과세표준(${onerousBase.toLocaleString("ko-KR")}원)보다 큽니다.`;
  }
  if (mv > 0) {
    const gratuitousBase = Math.max(0, mv - enc);
    if (a.gratuitous > gratuitousBase) {
      return `${HEAD} — 무상분 중 서민주택이 아닌 부분(${a.gratuitous.toLocaleString("ko-KR")}원)이 무상분 과세표준(${gratuitousBase.toLocaleString("ko-KR")}원)보다 큽니다.`;
    }
  }
  return null;
}
