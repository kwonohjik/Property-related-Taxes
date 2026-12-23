/**
 * ④ 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §8 ④ · §7.2)
 *
 * 메인 `acquisition-tax-api.ts`는 `natHousingBody` 호출 1줄만 갖는다. 칸이 화면에 보이는 경로만 싣는다(⑤·⑧과 같은 `natHousingFieldFlags`).
 * - 유형을 고르지 않았으면 아무것도 싣지 않는다(엔진 legacy — 면적만 보는 종전 판정 + 「확인 필요」 고지). 면적이 한도를 넘는 경우의 미선택은 현행 전액 과세다
 * - 공동주택은 유형만 싣는다(배율·가구·금액 칸이 없다 — 엔진·Zod가 모순 입력을 거부)
 * - 숨은 칸의 남은 값은 싣지 않는다(유형·원인·면적을 바꿔도 하위 값을 지우지 않는다 — useEffect 미러링 금지)
 * - 금액은 `parseAmount` 정수. 부담부증여(분리)는 `natHousingNonScaleTaxBase` = 유상분 + 무상분(덧셈이지 안분이 아니다), `…OnerousTaxBase` = 유상분
 */
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { natHousingFieldFlags, natHousingNonScaleAmounts } from "@/lib/calc/acquisition-nat-housing-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

/** `body`는 취득 시기·§16 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 §16 카드 켬 여부(증축 합산 면적)를 정한다 */
export function natHousingBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (form.propertyType !== "housing") return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const f = natHousingFieldFlags(form, date);
  if (!f.visible || f.kind === undefined) return {};
  const out: Record<string, unknown> = { natHousingKind: f.kind };
  if (f.kind === "collective") return out;
  if (f.landRatio && (form.natHousingLandRatio === "within" || form.natHousingLandRatio === "over")) {
    out.natHousingLandOverRatio = form.natHousingLandRatio === "over";
  }
  if (f.withinUnits && (form.natHousingWithinUnits === "exists" || form.natHousingWithinUnits === "none")) {
    out.natHousingWithinUnitsExist = form.natHousingWithinUnits === "exists";
  }
  if (f.nonScaleBase) {
    const amounts = natHousingNonScaleAmounts(form, f.burdenedTwo);
    if (amounts.total > 0) {
      out.natHousingNonScaleTaxBase = amounts.total;
      if (f.burdenedTwo) out.natHousingNonScaleOnerousTaxBase = amounts.onerous;
    }
  }
  return out;
}
