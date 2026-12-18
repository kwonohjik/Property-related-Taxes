/**
 * ④ 자경농지(§6①)·농업용 시설(§6②)·귀농인(§6④) 감면 — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4·§7)
 *
 * 자경농민 자격·소재지·면적 칸은 세 카드가 공유하므로 한곳에서 싣는다 — §6① 신청을 끄고 §6④만 켜도 위치·면적 칸이 body에 실려야 엔진이 판정한다.
 * 카드가 보이고 토글이 켜진 경우만, 칸이 화면에 보이는 경로만 싣는다(⑤·⑧과 같은 `agriFieldFlags` — 숨은 칸의 남은 값이 엔진에 닿지 않게).
 * 0km·0㎡도 값이다 — 빈칸만 빠진다(엔진은 미입력을 「(확인 필요) 불성립」으로 본다).
 * 메인 `acquisition-tax-api.ts`는 `agriReductionBody` 호출 1줄만 갖는다.
 */
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

const intOrUndef = (v: string) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : undefined; };
const floatOrUndef = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : undefined; };

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 시점·칸 노출을 정한다 */
export function agriReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const f = agriFieldFlags(form, date);
  const out: Record<string, unknown> = {};

  // §6① 신청 — 카드 토글 그대로
  if (f.selfCult) out.isSelfCultivatedFarmer = true;
  if (f.facilityCard && form.isAgriFacilityReduction) out.isAgriFacilityReduction = true;
  if (f.returnCard && form.isReturnFarmerReduction) out.isReturnFarmerReduction = true;

  // 자경농민 자격(§6①·§6②)
  if (f.qualification) {
    const fy = intOrUndef(form.farmingYears);
    if (fy) out.farmingYears = fy;
    if (form.isSuccessorFarmer) out.isSuccessorFarmer = true;
    if (form.nonFarmIncomeBelowLimit) out.nonFarmIncomeBelowLimit = true;
  }
  if (f.nearOwnFarmland && form.farmerResidesNearOwnFarmland) out.farmerResidesNearOwnFarmland = true;

  // 시설 종류(§6②·§6④ 시설)
  if (f.facilityKind && form.agriFacilityKind) out.agriFacilityKind = form.agriFacilityKind;

  // 귀농인(§6④)
  if (f.returnFarmer) {
    if (form.returnFarmDate.trim()) out.returnFarmDate = form.returnFarmDate.trim();
    if (form.returnFarmerPriorResidence) out.returnFarmerPriorResidence = true;
    if (form.returnFarmerNoFarming1yr) out.returnFarmerNoFarming1yr = true;
    if (form.returnFarmerRuralResidence) out.returnFarmerRuralResidence = true;
  }

  // 소재지·면적(영 §3②·§3④)
  if (f.landKindUsed) out.selfCultivationLandKind = f.landKind;
  if (f.outsideUrban && form.farmlandOutsideUrbanArea) out.farmlandOutsideUrbanArea = true;
  if (f.residence) {
    if (form.residesInSameOrAdjacentJurisdiction) out.residesInSameOrAdjacentJurisdiction = true;
    const fld = floatOrUndef(form.farmlandLocationDistance);
    if (fld !== undefined) out.farmlandLocationDistance = fld;
  }
  if (f.farmArea) {
    const fa = floatOrUndef(form.farmlandArea);
    if (fa) out.farmlandArea = fa;
    const efa = floatOrUndef(form.existingFarmlandArea);
    if (efa !== undefined) out.existingFarmlandArea = efa;
    if (f.promotion && form.isFarmlandPromotionArea) out.isFarmlandPromotionArea = true;
  }
  return out;
}
