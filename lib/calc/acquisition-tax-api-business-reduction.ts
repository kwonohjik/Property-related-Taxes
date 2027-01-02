/**
 * ④ 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4)
 *
 * 메인 `acquisition-tax-api.ts`는 `businessReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(⑤·⑧과 같은 `*Flags` — 원인·물건·취득자가 바뀌어 카드가 숨으면 키가 빠진다).
 * 날짜·금액은 「미입력」("")을 보내지 않고, 「예·아니오」 미응답("")도 보내지 않는다(엔진은 undefined=미입력).
 * 엔진 입력의 `startupOutsideCongestion`·`factoryRelocToOutsideCongestion`·`factoryRelocOldLeased`·`factoryRelocLandWithBuilding`은 문자열 "yes"/"no", 청년창업·업종 제외는 boolean이다.
 * `factoryRelocExceeds`(화면 전용)는 보내지 않는다 — 「예」일 때만 초과액 네 칸을 싣고 「아니오」·미응답이면 네 칸을 모두 뺀다.
 * 소재지(§58의2)는 카드에서 고른 `knowledgeCenterRegionCode`만 싣는다 — Step0 `regionCode`를 읽거나 채우지 않는다.
 */
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { knowledgeCenterFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { trialRunDaysOf } from "@/lib/calc/acquisition-business-reduction-fields";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { parseAmount } from "@/lib/calc/number-parse";
import type { FormState } from "@/components/calc/acquisition/shared";
import type { YesNo } from "@/components/calc/acquisition/form-state-local-reductions";

const yesNoBool = (v: YesNo): boolean | undefined => (v === "yes" ? true : v === "no" ? false : undefined);
const yesNoText = (v: YesNo): "yes" | "no" | undefined => (v === "yes" || v === "no" ? v : undefined);
const text = (v: string): string | undefined => (v.trim() ? v.trim() : undefined);
const amount = (v: string): number | undefined => (v.trim() ? parseAmount(v) : undefined);

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 칸 노출을 정한다 */
export function businessReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isKnowledgeCenterReduction && !form.isStartupReduction && !form.isFactoryRelocReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const out: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };

  const kc = knowledgeCenterFlags(form, date);
  if (kc.on) {
    out.isKnowledgeCenterReduction = true;
    out.knowledgeCenterBusinessFacility = form.knowledgeCenterBusinessFacility;
    if (kc.path === "founder") {
      set("knowledgeCenterPurpose", form.knowledgeCenterPurpose || undefined);
      if (kc.leaseToSme) out.knowledgeCenterSme = form.knowledgeCenterSme;
      // 목록에 없는 코드(저장본 이상값)는 싣지 않는다 — 화면 판정 줄·설립승인일 칸과 같은 기준(⑧이 막는다)
      if (kc.region) set("knowledgeCenterRegionCode", isListedSigunguCode(form.knowledgeCenterRegionCode.trim()) ? form.knowledgeCenterRegionCode.trim() : undefined);
      if (kc.approvalDate) set("knowledgeCenterApprovalDate", text(form.knowledgeCenterApprovalDate));
    } else {
      out.knowledgeCenterFirstSale = form.knowledgeCenterFirstSale;
      out.knowledgeCenterSme = form.knowledgeCenterSme;
    }
  }

  const su = startupFlags(form, date);
  if (su.on) {
    out.isStartupReduction = true;
    set("startupKind", form.startupKind || undefined);
    set("startupDate", text(form.startupDate));
    if (su.venture) set("ventureConfirmDate", text(form.ventureConfirmDate));
    set("startupYouth", yesNoBool(form.startupYouth));
    if (su.outsideCongestion) set("startupOutsideCongestion", yesNoText(form.startupOutsideCongestion));
    if (su.regionInputs) {
      // 목록에 없는 코드(저장본 이상값)는 싣지 않는다 — ⑧이 막는다
      const listed = (v: string) => (isListedSigunguCode(v.trim()) ? v.trim() : undefined);
      set("startupFoundedRegionCode", listed(form.startupFoundedRegionCode));
      set("startupPropertyRegionCode", listed(form.startupPropertyRegionCode));
    }
    if (su.minTaxPrior && body.minTaxSameOwnerPriorTax === undefined) set("minTaxSameOwnerPriorTax", amount(form.minTaxSameOwnerPriorTax));
    set("startupIndustry", form.startupIndustry || undefined);
    set("startupIndustryExcluded", yesNoBool(form.startupIndustryExcluded));
    out.startupNotExcludedCase = form.startupNotExcludedCase;
    out.startupSameBusiness = form.startupSameBusiness;
    out.startupSme = form.startupSme;
    if (su.venture) out.startupVentureQualified = form.startupVentureQualified;
    out.startupDirectUseWhole = form.startupDirectUseWhole;
  }

  const fr = factoryRelocFlags(form, date);
  if (fr.on) {
    out.isFactoryRelocReduction = true;
    out.factoryRelocFromMajorCity = form.factoryRelocFromMajorCity;
    set("factoryRelocToOutsideCongestion", yesNoText(form.factoryRelocToOutsideCongestion));
    out.factoryRelocMovedAfter2022 = form.factoryRelocMovedAfter2022;
    out.factoryRelocIndustryScale = form.factoryRelocIndustryScale;
    set("factoryRelocOldOperationStartDate", text(form.factoryRelocOldOperationStartDate));
    set("factoryRelocOldOperationStopDate", text(form.factoryRelocOldOperationStopDate));
    set("factoryRelocOldLeased", yesNoText(form.factoryRelocOldLeased));
    set("factoryRelocNewBusinessStartDate", text(form.factoryRelocNewBusinessStartDate));
    set("factoryRelocTrialRunDays", trialRunDaysOf(form.factoryRelocTrialRunDays));
    set("factoryRelocOldClosedDate", text(form.factoryRelocOldClosedDate));
    if (fr.landWithBuilding) set("factoryRelocLandWithBuilding", yesNoText(form.factoryRelocLandWithBuilding));
    if (fr.constructionDate) set("factoryRelocConstructionStartDate", text(form.factoryRelocConstructionStartDate));
    if (fr.justCause && form.factoryRelocJustCause) out.factoryRelocJustCause = true;
    if (fr.exceeds) {
      set("factoryRelocValueBasis", form.factoryRelocValueBasis || undefined);
      set("factoryRelocOldTotal", amount(form.factoryRelocOldTotal));
      set("factoryRelocNewLandTotal", amount(form.factoryRelocNewLandTotal));
      set("factoryRelocNewBuildingTotal", amount(form.factoryRelocNewBuildingTotal));
    }
    // §177의2 최소납부 합산 — 민간임대·재개발 카드와 같은 공용 칸. 다른 카드가 이미 실었으면 건드리지 않는다
    if (body.minTaxSameOwnerPriorTax === undefined) set("minTaxSameOwnerPriorTax", amount(form.minTaxSameOwnerPriorTax));
  }
  return out;
}
