/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 후보 수집
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md D-2 — `acquisition-reduction-select.ts`가 호출만 한다)
 *
 * 산출세액만 바꿔 두 번(전체 · §73 등 1차 감면 뒤 남은 세액) 부를 수 있다. 판정은 3개 판정 함수가 하고 여기서는 후보로 감싼다.
 */
import { ACQUISITION_BUSINESS as L } from "./legal-codes";
import { assessKnowledgeCenterReduction } from "./acquisition-knowledge-center-reduction";
import { assessStartupReduction } from "./acquisition-startup-reduction";
import { assessFactoryRelocReduction } from "./acquisition-factory-reloc-reduction";
import type { ReductionCandidate } from "./acquisition-reduction-select";
import type { BusinessReductionDetail, FactoryRelocAssessArgs } from "./types/acquisition-business.types";

export interface BusinessCollected {
  candidates: ReductionCandidate[];
  warnings: string[];
  knowledgeCenterDetail?: BusinessReductionDetail;
  startupDetail?: BusinessReductionDetail;
  factoryRelocDetail?: BusinessReductionDetail;
}

export function collectBusinessCandidates(args: FactoryRelocAssessArgs): BusinessCollected {
  const { input } = args;
  const out: BusinessCollected = { candidates: [], warnings: [] };
  const note = (name: string, d: BusinessReductionDetail) =>
    out.warnings.push(...d.warnings, ...d.ineligibleReasons.map((r) => `${name} 감면 불성립 — ${r}`));

  if (input.isKnowledgeCenterReduction) {
    const d = assessKnowledgeCenterReduction(args);
    out.knowledgeCenterDetail = d;
    note("지식산업센터", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "knowledge_center", legalBasis: d.path === "first_buyer" ? L.SECTION_58_2_2 : L.SECTION_58_2_1,
        label: `지식산업센터 감면 (${Math.round((d.reductionRate ?? 0) * 100)}%)`, formula: d.formula, reductionRate: d.reductionRate,
      });
    }
  }
  if (input.isStartupReduction) {
    const d = assessStartupReduction(args);
    out.startupDetail = d;
    note("창업중소기업", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "startup", legalBasis: input.startupKind === "startup_venture" ? L.SECTION_58_3_2 : L.SECTION_58_3_1,
        label: d.exempt ? "창업중소기업 감면 (인구감소지역 면제)" : "창업중소기업 감면 (75%)", formula: d.formula, reductionRate: d.reductionRate,
      });
    }
  }
  if (input.isFactoryRelocReduction) {
    const d = assessFactoryRelocReduction(args);
    out.factoryRelocDetail = d;
    note("공장 지방 이전", d);
    if (d.isEligible) {
      out.candidates.push({
        amount: d.amount, type: "factory_relocation", legalBasis: L.SECTION_80_1, label: "공장 지방 이전 감면", formula: d.formula,
        reductionRate: d.reductionRate,
        excessSurtax: (d.excess ?? 0) > 0
          ? { localEducationTaxReduction: d.localEducationTaxReduction ?? 0, ruralSpecialTaxReduction: d.ruralSpecialTaxReduction ?? 0 }
          : undefined,
      });
    }
  }
  return out;
}
