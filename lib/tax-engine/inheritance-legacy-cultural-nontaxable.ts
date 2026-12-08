/**
 * 구 상증법 §12 2호 — 2022.12.31. 이전 상속개시분의 국가지정·시도지정문화재 비과세 (시기 게이트).
 *
 * 구 상증법 §12 2호(시행 2022.1.1. 본 등, KoreanLaw MST 237879 확인 2026-12-08):
 *   「「문화재보호법」에 따른 국가지정문화재 및 시ㆍ도지정문화재와 같은 법에 따른 보호구역에 있는 토지로서
 *    대통령령으로 정하는 토지」 — 상속세를 부과하지 아니한다.
 * 법률 제19195호(2022.12.31.)가 2호를 삭제하고 §74①3호(국가지정문화재등 징수유예)를 신설했다. 같은 법 부칙 제6조:
 *   「이 법 시행 전에 상속이 개시된 종전의 제12조제2호의 재산에 대한 상속세 비과세에 관하여는 제12조제2호의
 *    개정규정에도 불구하고 종전의 규정에 따른다.」 (시행 2023.1.1.)
 *
 * 입력 매핑(EstateItem.culturalHeritageType):
 *   - designated(현 §74①3호 국가지정·시도지정문화유산등) → 2023.1.1. 전 개시분은 비과세.
 *   - natural_monument(현 §74①4호 천연기념물등 — 자연유산법 2024.3.22. 시행 전에는 문화재보호법 §2① 3호 기념물로서
 *     국가지정(§25)·시도지정(§70①)된 지정문화재) → 같은 이유로 비과세.
 *   - heritage_data(1호 문화재자료·국가등록문화재)·museum(2호 박물관자료)은 2023 전에도 §74 징수유예 — 이 게이트 밖.
 *
 * 비과세 처리는 사용자가 입력한 비과세 항목(§12 체크리스트)과 같은 경로를 탄다: exemptionDetail.itemResults에 항목을 더하고
 * (과세가액·§19 법정상속분 분자·결과 카드·PDF·부표2가 함께 따라온다) 상속인별 배부의 비과세 차감(computeExemptByHeir)에도
 * 같은 항목을 넘긴다. 항목별 ruleId는 자산 id를 붙여 유일하게 둔다(배부 엔진의 ruleId 키 맵이 항목을 덮어쓰지 않게).
 *
 * Pure Engine.
 */

import { EXEMPTION } from "./legal-codes";
import type {
  CalculationStep,
  EstateItem,
  ExemptionCheckedItem,
  ExemptionItemResult,
  ExemptionResult,
} from "./types/inheritance-gift.types";

/** 구 §12 2호 비과세가 적용되는 마지막 상속개시일의 다음 날 (법률 제19195호 시행일) */
const LEGACY_NONTAXABLE_END = "2023-01-01";

/** 합성 비과세 항목 ruleId 접두사 — 체크리스트 룰 목록에는 없다(화면에 고를 수 있는 항목이 아님) */
export const LEGACY_CULTURAL_RULE_PREFIX = "inh_legacy_cultural_designated";

/** 2023.1.1. 전 상속개시 + 국가지정·시도지정(천연기념물 포함) 항목이면 §74 징수유예가 아니라 구 §12 2호 비과세 */
export function isLegacyNonTaxableCulturalHeritage(
  item: Pick<EstateItem, "culturalHeritageType">,
  deathDate: string | undefined,
): boolean {
  if (!deathDate || deathDate >= LEGACY_NONTAXABLE_END) return false;
  return item.culturalHeritageType === "designated" || item.culturalHeritageType === "natural_monument";
}

export interface LegacyCulturalNonTaxable {
  /** 상속인별 배부의 비과세 차감에 넘길 항목 (claimedAmount = 평가액, heirAllocations = 자산 협의분할) */
  exemptionItems: ExemptionCheckedItem[];
  itemResults: ExemptionItemResult[];
  total: number;
}

export function buildLegacyCulturalNonTaxable(
  estateItems: EstateItem[],
  valuatedAmountById: Map<string, number>,
  deathDate: string | undefined,
): LegacyCulturalNonTaxable {
  const exemptionItems: ExemptionCheckedItem[] = [];
  const itemResults: ExemptionItemResult[] = [];
  for (const item of estateItems) {
    if (!isLegacyNonTaxableCulturalHeritage(item, deathDate)) continue;
    const amount = valuatedAmountById.get(item.id) ?? 0;
    if (amount <= 0) continue;
    const ruleId = `${LEGACY_CULTURAL_RULE_PREFIX}:${item.id}`;
    exemptionItems.push({ ruleId, claimedAmount: amount, heirAllocations: item.heirAllocations });
    const step: CalculationStep = {
      label: `국가지정·시도지정문화재 등 비과세 — ${item.name?.trim() || item.id}`,
      amount: -amount,
      lawRef: EXEMPTION.INH_LEGACY_CULTURAL_NONTAXABLE,
      note: "2022.12.31. 이전 상속개시분은 §74 징수유예가 아니라 비과세 (법률 제19195호 부칙 §6 경과조치)",
    };
    itemResults.push({
      ruleId,
      ruleName: `국가지정·시도지정문화재 등 (${EXEMPTION.INH_LEGACY_CULTURAL_NONTAXABLE}) — ${item.name?.trim() || item.id}`,
      claimedAmount: amount,
      treatment: "non_taxable",
      exemptAmount: amount,
      taxableOverflow: 0,
      breakdown: [step],
      warnings: [],
    });
  }
  return { exemptionItems, itemResults, total: itemResults.reduce((s, r) => s + r.exemptAmount, 0) };
}

/** 사용자 입력 비과세 결과(없을 수 있음)에 구 §12 2호 항목을 더한 exemptionDetail */
export function mergeLegacyCulturalIntoExemption(
  detail: (ExemptionResult & { itemResults: ExemptionItemResult[] }) | undefined,
  legacy: LegacyCulturalNonTaxable,
): ExemptionResult & { itemResults: ExemptionItemResult[] } {
  const base = detail ?? {
    totalExemptAmount: 0,
    nonTaxableTotal: 0,
    notIncludedTotal: 0,
    breakdown: [],
    appliedLaws: [],
    itemResults: [],
  };
  return {
    ...base,
    totalExemptAmount: base.totalExemptAmount + legacy.total,
    nonTaxableTotal: (base.nonTaxableTotal ?? 0) + legacy.total,
    breakdown: [...base.breakdown, ...legacy.itemResults.flatMap((r) => r.breakdown)],
    appliedLaws: [...base.appliedLaws, EXEMPTION.INH_LEGACY_CULTURAL_NONTAXABLE],
    itemResults: [...base.itemResults, ...legacy.itemResults],
  };
}
