/**
 * 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 후보 수집
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md D-2 — `acquisition-reduction-select.ts`가 호출만 한다)
 *
 * 산출세액만 바꿔 두 번(전체 · §73 등 1차 감면 뒤 남은 세액) 부를 수 있다. 판정은 4개 판정 함수가 하고 여기서는 후보로 감싼다.
 */
import { ACQUISITION_REGIONAL as L } from "./legal-codes";
import { ACQUISITION_REGIONAL_CONST as C } from "./legal-codes";
import { assessPopDeclineReduction, assessUnsoldAptReduction, type RegionalAssessArgs } from "./acquisition-pop-decline-reduction";
import { assessRuralHousingReduction, assessVacantHouseReduction } from "./acquisition-rural-vacant-reduction";
import { resolvePopDeclineRegime } from "./acquisition-regional-housing-era";
import type { ReductionCandidate } from "./acquisition-reduction-select";
import type { RegionalHousingDetail } from "./types/acquisition-regional-housing.types";

export interface RegionalCollected {
  candidates: ReductionCandidate[];
  warnings: string[];
  popDeclineDetail?: RegionalHousingDetail;
  unsoldAptDetail?: RegionalHousingDetail;
  ruralHousingDetail?: RegionalHousingDetail;
  vacantHouseDetail?: RegionalHousingDetail;
}

const shareOf = (s: number | undefined) => (s !== undefined && s > 0 && s < 1 ? s : undefined);

export function collectRegionalHousingCandidates(args: RegionalAssessArgs): RegionalCollected {
  const { input } = args;
  const out: RegionalCollected = { candidates: [], warnings: [] };
  const share = shareOf(input.acquisitionOwnershipShare);
  const note = (name: string, d: RegionalHousingDetail) =>
    out.warnings.push(...d.warnings, ...d.ineligibleReasons.map((r) => `${name} 감면 불성립 — ${r}`));

  if (input.isPopDeclineReduction) {
    const d = assessPopDeclineReduction(args);
    out.popDeclineDetail = d;
    note("인구감소지역 주택", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "population_decline", legalBasis: L.SECTION_75_5_4, label: "인구감소지역 주택 감면 (25%)", formula: d.formula,
        reductionRate: d.reductionRate,
        limited25: { ordinanceRate: input.popDeclineOrdinanceRate ?? 0, share, capped: resolvePopDeclineRegime(args.acquisitionDate).clause4 },
      });
    }
  }
  if (input.isUnsoldAptReduction) {
    const d = assessUnsoldAptReduction(args);
    out.unsoldAptDetail = d;
    note("지방 미분양 아파트", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "unsold_apt", legalBasis: L.SECTION_33_3_4, label: "지방 미분양 아파트 감면 (25%)", formula: d.formula,
        reductionRate: d.reductionRate, limited25: { ordinanceRate: input.unsoldAptOrdinanceRate ?? 0, capped: false },
      });
    }
  }
  if (input.isRuralHousingReduction) {
    const d = assessRuralHousingReduction(args);
    out.ruralHousingDetail = d;
    note("농어촌 주택개량", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "rural_housing", legalBasis: L.SECTION_16_1, label: "농어촌 주택개량 감면", formula: d.formula,
        reductionRate: d.reductionRate, fixedDeductionCap: C.RURAL_CAP,
      });
    }
  }
  if (input.isVacantHouseReduction) {
    const d = assessVacantHouseReduction(args);
    out.vacantHouseDetail = d;
    note("빈집 정비", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "vacant_house", legalBasis: L.SECTION_75_6_1, label: "빈집 정비 감면 (25%)", formula: d.formula,
        reductionRate: d.reductionRate, limited25: { ordinanceRate: input.vacantHouseOrdinanceRate ?? 0, share, capped: true },
      });
    }
  }
  return out;
}
