/**
 * besshi-buppyo-2-data — 별지 제9호서식 부표 2 「상속인별 상속재산 및 평가명세서」 데이터 어댑터
 *
 * 단일 진실 게이트웨이 (filing-form-9-data.ts 패턴): InheritanceTaxResult + 입력(heirs·estateItems·
 * priorGifts)만 읽어 상속인별 N장(가/나/계) 표시값을 산출. 엔진 변경 0, 자체 산식 최소(법정상속분
 * 도출·집계만). 화면(BesshiBuppyo2Section)·PDF가 이 결과만 소비 → dual-truth 0.
 *
 * Plan: docs/00-pm/inheritance-besshi-9-buppyo-2-property-valuation.plan.md
 * Design: docs/02-design/features/inheritance-besshi-9-buppyo-2-property-valuation.engine.design.md
 *
 * 근거: KoreanLaw MCP get_annexes (시행규칙 별지 제9호서식 부표 2, 개정 2024.3.22.)
 *   - 가. 상속인별 상속현황: 관계·성명·주민번호·주소·법정상속지분율·법정상속재산가액·실제상속지분율·실제상속재산가액
 *   - 나. 상속인별 상속재산명세: 재산구분코드·재산종류코드·소재지·국외여부·사업자번호(지분)·수량·단가·평가가액·평가기준코드
 *   - 계: 상속재산가액·추정상속재산 산입액·비과세 3종·과세가액불산입 3종·가산증여재산 3종·합계
 */

import { priorGiftValuationMethodCode } from "@/lib/calc/gift-valuation-besshi";
import { buildLegacyCulturalNonTaxable } from "@/lib/tax-engine/inheritance-legacy-cultural-nontaxable";
import type {
  InheritanceTaxResult,
  Heir,
  EstateItem,
  PriorGift,
  AssetCategory,
  PropertyValuationResult,
  EstatePropertyKindCode,
  ExemptionCheckedItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  computeLegalShares,
  distributeByLegalShares,
} from "@/lib/tax-engine/inheritance-legal-share";
import { heirsAsIfNotRenounced } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { scaleMapToTotal } from "@/lib/tax-engine/inheritance-allocation-deductions";
import { findExemptionRuleById } from "@/lib/tax-engine/exemption-rules";
import { sortHeirs } from "@/lib/calc/heir-allocation-summary";
import { heirRelationToDecedentLabel } from "@/lib/calc/filing-form-9-data";
import {
  estateTypeCodeOf,
  toEstateItemValuationMethodCode,
  inferPropertyKindCode,
  toPriorGiftPropertyTypeCode,
} from "@/components/calc/results/inheritance-filing-form-helpers";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";

/** locationOrName fallback용 — 자산명 미입력 시 내부 id 대신 한글 카테고리 라벨 (feedback_no_internal_id_in_result) */
const CATEGORY_LABEL_KO: Record<AssetCategory, string> = {
  real_estate_land: "토지",
  real_estate_building: "건물",
  real_estate_apartment: "아파트",
  listed_stock: "상장주식",
  unlisted_stock: "비상장주식",
  cash: "현금",
  financial: "금융재산",
  deposit: "전세보증금",
  superficies: "지상권",
  intangible_ip: "무체재산권",
  receivable: "채권",
  convertible_bond: "전환사채등",
  trust_benefit: "신탁수익권",
  periodic_payment: "정기금받을권리",
  crypto_asset: "가상자산",
  other: "기타재산",
};

/** 부표2 계 ⑲~㉔ 비과세·불산입 6항목 필드 키 */
type ExemptField =
  | "nonTaxableFarmland" // ⑲
  | "nonTaxablePublic" // ⑳
  | "nonTaxableOther" // ㉑
  | "exclusionPublicCorp" // ㉒
  | "exclusionPublicTrust" // ㉓
  | "exclusionOther"; // ㉔

/** 비과세/불산입 룰 id → 부표2 계 행 (exemption-rules.ts 룰 id 기준). 미등록은 treatment fallback. */
const EXEMPT_RULE_TO_FIELD: Record<string, ExemptField> = {
  inh_forest_burial: "nonTaxableFarmland", // 금양임야
  inh_grave_land: "nonTaxableFarmland", // 묘토
  inh_ritual_items: "nonTaxableFarmland", // 족보·제구
  inh_state_bequest: "nonTaxablePublic", // 국가·지자체·공공단체 유증 §12 1호
  inh_disaster_relief: "nonTaxableOther", // 이재구호금품 §12 6호
  inh_political_party: "nonTaxableOther", // 정당 유증 §12 4호
  inh_welfare_fund_bequest: "nonTaxableOther", // 근로복지기금 등 유증 §12 5호
  inh_state_donation: "nonTaxableOther", // 상속인 증여 §12 7호 — ⑳은 「유증」 칸이라 기타
  inh_public_interest: "exclusionPublicCorp", // 공익법인 출연 §16
  inh_public_trust: "exclusionPublicTrust", // 공익신탁 §17
};

/** 룰 id → 부표2 필드. 미등록 룰은 taxTreatment(§12 vs §16·§17)로 기타행 fallback. */
export function resolveExemptField(ruleId: string): ExemptField {
  const mapped = EXEMPT_RULE_TO_FIELD[ruleId];
  if (mapped) return mapped;
  const rule = findExemptionRuleById(ruleId);
  return rule?.taxTreatment === "not_included"
    ? "exclusionOther"
    : "nonTaxableOther";
}

/** 가. 상속인별 상속현황 */
export interface Buppyo2SectionA {
  relation: string;
  name: string;
  residentId?: string;
  address?: string;
  /** "3/7" 형태. legatee·corporate(법정상속분 없음) → null */
  legalShareLabel: string | null;
  /** 법정상속재산가액 (작성방법 #3 — 과세가액 base × 법정지분). 비대상 → null */
  legalShareAmount: number | null;
  /** 실제상속지분율 (0~1) = ⑧ ÷ 상속인들의 ⑧ 합 */
  actualShareRatio: number;
  /** 실제상속재산가액 = perHeir.grossInheritance */
  actualShareAmount: number;
}

/** 나. 상속인별 상속재산명세 행 (본래상속 + 사전증여 2원) */
export interface Buppyo2ItemRow {
  /** 재산구분코드 — 본래상속 A11/A12 · 사전증여 A21~A24 (그 외 코드는 본 양식 미사용) */
  kindCode: EstatePropertyKindCode;
  typeCode: string; // 01~14, 모르면 ""
  locationOrName: string;
  isOverseasAsset: boolean;
  overseasCountry?: string;
  /** 사업자등록번호(계좌번호,지분) — 부동산은 실제 상속지분 (작성방법 #6) */
  ownershipShareLabel?: string;
  quantityOrArea: number | null;
  unitPrice: number | null;
  valuatedAmount: number;
  valuationMethodCode: string; // 01~08, 추정상속 행은 ""
}

/** 계 (12행) */
export interface Buppyo2SectionTotal {
  grossEstateValue: number;
  presumedAmount: number;
  /** ⑲ 금양임야 등 가액 (§12 3호 — 금양임야·묘토·족보·제구) per-heir 인정 비과세액 */
  nonTaxableFarmland: number;
  /** ⑳ 공공단체 유증 (§12 1호) */
  nonTaxablePublic: number;
  /** ㉑ 기타 비과세 (§11 전사자·§12 이재구호·정당 유증 등) */
  nonTaxableOther: number;
  /** ㉒ 공익법인 출연재산 가액 (§16 과세가액 불산입) */
  exclusionPublicCorp: number;
  /** ㉓ 공익신탁 재산가액 (§17 과세가액 불산입) */
  exclusionPublicTrust: number;
  /** ㉔ 기타 과세가액 불산입 */
  exclusionOther: number;
  /** 가산증여재산 §13 (= A21 상속인 + A22 상속인 외) */
  priorGift13: number;
  /** ㉖ 조특 §30의5 창업자금 특례 증여 (specialTreatmentType="startup") */
  priorGift30_5: number;
  /** ㉗ 조특 §30의6 가업승계 특례 증여 (specialTreatmentType="family_business") */
  priorGift30_6: number;
  total: number; // taxableValueShare
}

export interface Buppyo2HeirData {
  heirId: string;
  sectionA: Buppyo2SectionA;
  itemRows: Buppyo2ItemRow[];
  /** 2쪽 「상속인별 상속재산명세」 계 행 — ⑮평가가액 합계 (Σ itemRows.valuatedAmount). UI 무산술 */
  itemRowsTotal: number;
  sectionTotal: Buppyo2SectionTotal;
  /** 협의분할 미입력 자산이 법정상속분 fallback으로 계 합계에 반영됨 (안내 배지용) */
  usedLegalShareFallback: boolean;
  /** 「신고서 항목 주석」 — 서식 밖에 적는다. 전 시트 공통이라 화면·PDF는 한 번만 싣는다 */
  notes: string[];
}

/** 자산명 표시 — 내부 id 노출 금지 (feedback_no_internal_id_in_result) */
export function estateLocationOrName(item: EstateItem): string {
  return item.name?.trim() || CATEGORY_LABEL_KO[item.category] || "재산";
}

/** 사전증여 행의 「소재지·법인명 등」 — 부표 1·2 공용 */
export function priorGiftLocationOrName(gift: PriorGift): string {
  return gift.propertyLocation?.trim() || gift.propertyName?.trim() || `사전증여 (${gift.giftDate})`;
}

/** 부동산 지분 라벨 — 작성방법 #6 (해당 상속인의 실제 상속지분). 부동산만, itemTotal 0 시 undefined */
function ownershipShareLabel(
  item: EstateItem,
  allocationAmount: number,
): string | undefined {
  if (
    item.category !== "real_estate_land" &&
    item.category !== "real_estate_building" &&
    item.category !== "real_estate_apartment"
  ) {
    return undefined;
  }
  const itemTotal = (item.heirAllocations ?? []).reduce((s, a) => s + a.amount, 0);
  if (itemTotal <= 0) return undefined;
  const pct = (allocationAmount / itemTotal) * 100;
  return `${parseFloat(pct.toFixed(2))}%`;
}

/**
 * 별지 제9호서식 부표 2 데이터 조립 — 상속인 N명 → N장.
 */
export function buildBuppyo2Data(
  result: InheritanceTaxResult,
  heirs: Heir[],
  estateItems: EstateItem[],
  priorGifts: PriorGift[],
  exemptions: ExemptionCheckedItem[] = [],
  /** 상속개시일 — §13 합산 기간(상속인 10년·비상속인 5년) 판정. 없으면 기간을 가릴 수 없어 전부 싣는다. */
  deathDate?: string,
): Buppyo2HeirData[] {
  // 상속인만 — 비상속인(수유자·법인·비상속인 「기타」·뒤 순위 친족)은 부표2 미작성 (시트·번호·⑦ 분모 모두 상속인 기준)
  //   상속포기자도 상속인(상증법 §2 4호)·§3의2① 납부의무자라 시트를 둔다
  //   (사전증여 A21 가산분이 있으면 그 행만, 상속재산 0).
  const statutoryIds = statutoryHeirIds(heirs);
  const sorted = sortHeirs(heirs).filter((h) => statutoryIds.has(h.id));
  const perHeir = result.heirAllocationResult?.perHeir ?? {};
  // 「협의분할 미입력 자산은 명세(나)에서 생략」 안내 — 자산 기준. 엔진 플래그는 채무(합산 입력 포함)·추정상속
  //   미분할에도 true라 그대로 쓰면 생략된 자산이 없는데도 안내가 나온다.
  const usedLegalShareFallback =
    (result.heirAllocationResult?.usedLegalShareFallback ?? false) &&
    estateItems.some((it) => !it.heirAllocations || it.heirAllocations.length === 0);

  // 법정상속분 (legatee·corporate 제외)
  const legal = computeLegalShares(heirs);

  // ── 비과세·과세가액불산입 per-heir·6항목 분해 (⑲~㉔) ──────────────
  //   인정액 단일진실 = result.exemptionDetail.itemResults(exemptAmount), 룰 합산.
  //   per-heir 귀속 = exemptions.heirAllocations(있으면) → scaleMapToTotal, 없으면 법정상속분.
  const recognizedByRuleId = new Map<string, number>();
  for (const r of result.exemptionDetail?.itemResults ?? []) {
    recognizedByRuleId.set(
      r.ruleId,
      (recognizedByRuleId.get(r.ruleId) ?? 0) + r.exemptAmount,
    );
  }
  // heirId → (field → 금액)
  const exemptByHeir = new Map<string, Record<ExemptField, number>>();
  const addExempt = (heirId: string, field: ExemptField, amt: number) => {
    const cur =
      exemptByHeir.get(heirId) ??
      ({
        nonTaxableFarmland: 0,
        nonTaxablePublic: 0,
        nonTaxableOther: 0,
        exclusionPublicCorp: 0,
        exclusionPublicTrust: 0,
        exclusionOther: 0,
      } as Record<ExemptField, number>);
    cur[field] += amt;
    exemptByHeir.set(heirId, cur);
  };
  // 구 상증법 §12 2호(2022.12.31. 이전 개시분 국가·시도지정문화재) — 엔진이 itemResults에 합친 항목과 같은 합성 항목
  //   (estateItems·평가액·상속개시일로 같은 헬퍼가 다시 만든다 — ruleId 동일, 결과 echo가 인정액 단일진실)
  const legacyCultural = buildLegacyCulturalNonTaxable(
    estateItems,
    new Map((result.valuationResults ?? []).map((v) => [v.estateItemId, v.valuatedAmount])),
    deathDate ?? result.appliedLawDate,
  ).exemptionItems;
  for (const ex of [...exemptions, ...legacyCultural]) {
    const recognized = recognizedByRuleId.get(ex.ruleId) ?? 0;
    if (recognized <= 0) continue;
    const field = resolveExemptField(ex.ruleId);
    const raw =
      ex.heirAllocations && ex.heirAllocations.length > 0
        ? new Map(ex.heirAllocations.map((a) => [a.heirId, a.amount]))
        : distributeByLegalShares(ex.claimedAmount, legal);
    const scaled = scaleMapToTotal(raw, recognized);
    for (const [heirId, v] of scaled) addExempt(heirId, field, v);
  }
  // 작성방법 #2 법정상속지분율 — #3 base가 엔진 §19①1호 (A−B+C) echo이므로 지분도 §19①1호 D
  //   「포기하지 아니한 경우의 배우자 법정상속분」과 같은 기준(포기자를 되돌려 센다). 엔진 legalShareTable과 일치.
  //   비과세 per-heir 배분(위 distributeByLegalShares)은 실제 귀속이라 `legal`(포기자 제외)을 그대로 쓴다.
  const legalForColumn = computeLegalShares(heirsAsIfNotRenounced(heirs));
  const numeratorByHeir = new Map<string, number>();
  for (const s of legalForColumn.shares) numeratorByHeir.set(s.heirId, s.numerator);

  // 작성방법 #3 법정상속재산가액 base — 엔진 §19 echo(numeratorCorrected) 단일 진실.
  //   = (총상속+추정) + 상속인사전증여 − 상속인외유증 − 채무 − 비과세 (heir-독립 공유 base).
  //   배우자 부재(Phase D 미발동) 시 taxableEstateValue fallback (근사). 어댑터 재계산 금지.
  const spouseLimitBase = result.deductionDetail?.spouseDeductionDetail?.legalShareTable?.numerator;
  const legalShareBase = spouseLimitBase ?? result.taxableEstateValue;

  // 평가기준코드용 vr 매칭 맵
  const vrByItemId = new Map<string, PropertyValuationResult>();
  for (const vr of result.valuationResults ?? []) {
    vrByItemId.set(vr.estateItemId, vr);
  }

  const sheets = sorted.map((heir) => {
    const breakdown = perHeir[heir.id];
    const grossInheritance = breakdown?.grossInheritance ?? 0;
    const presumedAmount = breakdown?.presumedAmount ?? 0;
    // 사전증여 (doneeId 매칭) — 나 행·계 가산증여·⑧ 명세합계 공용 단일 소스.
    //   엔진 STEP 4와 같은 isWithin13Cutoff로 §13 기간이 지난 증여를 뺀다(특례 증여는 기간 무관 가산 — 조특법 §30의5⑨·§30의6⑤).
    const myPriorGifts = priorGifts.filter(
      (g) => g.doneeId === heir.id && (!deathDate || isWithin13Cutoff(g, deathDate)),
    );
    // 계 ㉕ §13 · ㉖ 조특 §30의5(창업자금) · ㉗ 조특 §30의6(가업승계) — 나 행 재산구분코드(A21·A22/A23/A24)와 같은 분류
    const sumGifts = (pred: (g: PriorGift) => boolean) =>
      myPriorGifts.filter(pred).reduce((s, g) => s + g.giftAmount, 0);
    const priorGift30_5 = sumGifts((g) => g.specialTreatmentType === "startup");
    const priorGift30_6 = sumGifts((g) => g.specialTreatmentType === "family_business");
    const priorGift13 = sumGifts((g) => g.specialTreatmentType === undefined);
    const priorGiftTotal = priorGift13 + priorGift30_5 + priorGift30_6;

    // ── 가 섹션 ──
    const numerator = numeratorByHeir.get(heir.id);
    const legalShareLabel =
      numerator !== undefined ? `${numerator}/${legalForColumn.denominator}` : null;
    // 작성방법 #3 — base(엔진 §19 echo) × 법정지분. legatee·corporate(numerator 없음) → null
    const legalShareAmount =
      numerator !== undefined
        ? Math.floor((legalShareBase * numerator) / legalForColumn.denominator)
        : null;
    const sectionA: Buppyo2SectionA = {
      // 수유자 카드가 시트를 갖는 것은 자녀 전원의 포기로 상속인이 된 손자녀·증손뿐이다
      relation:
        heir.relation === "legatee"
          ? heir.kinshipDegree === 3 ? "증손" : heir.kinshipDegree === 4 ? "고손" : "손자녀"
          : heirRelationToDecedentLabel(heir),
      name: heir.name?.trim() ?? "",
      residentId: heir.residentNumber?.trim() || undefined,
      legalShareLabel,
      legalShareAmount,
      actualShareRatio: 0, // 전 상속인의 ⑧을 모은 뒤 채운다
      // ⑧ 실제상속재산가액 = 명세합계(본래+추정+사전증여), 작성방법 #5. 완전입력 시 itemRowsTotal과 동치
      actualShareAmount: grossInheritance + presumedAmount + priorGiftTotal,
    };

    // ── 나 섹션: 본래상속 행 (협의분할 입력분만, 자동 안분 금지) ──
    const itemRows: Buppyo2ItemRow[] = [];
    for (const item of estateItems) {
      const alloc = (item.heirAllocations ?? []).find(
        (a) => a.heirId === heir.id,
      );
      if (!alloc) continue; // 미입력 자산 행 생략 (feedback_no_silent_apportion_fallback)
      itemRows.push({
        kindCode: "A11", // 시트는 상속인에게만 있다 — 상속인 외(A12)는 나오지 않는다
        typeCode: estateTypeCodeOf(item),
        locationOrName: estateLocationOrName(item),
        isOverseasAsset: false,
        ownershipShareLabel: ownershipShareLabel(item, alloc.amount),
        quantityOrArea:
          item.areaSqm ?? alloc.areaM2 ?? item.quantityCount ?? null,
        unitPrice:
          item.category === "listed_stock"
            ? (item.listedStockAvgPrice ?? null)
            : null,
        valuatedAmount: alloc.amount,
        valuationMethodCode: toEstateItemValuationMethodCode(
          item,
          vrByItemId.get(item.id),
        ),
      });
    }

    // ── 나 섹션: 추정상속재산 행 (§15 일괄 추정 — 상속인별 단일 행) ──
    if (presumedAmount > 0) {
      itemRows.push({
        kindCode: "A13", // 상속개시 전 처분재산등 (§15 추정상속재산)
        // ⑩·⑯ 빈칸(부표 1과 같다) — 여러 구분을 합친 금액이라 재산종류·평가방법을 정할 수 없고, 추정상속 행의 코드를 정한 작성방법도 없다
        typeCode: "",
        locationOrName: "추정상속재산",
        isOverseasAsset: false,
        quantityOrArea: null,
        unitPrice: null,
        valuatedAmount: presumedAmount,
        valuationMethodCode: "",
      });
    }

    // ── 나 섹션: 사전증여 행 (doneeId 매칭분만) ──
    for (const gift of myPriorGifts) {
      itemRows.push({
        kindCode: inferPropertyKindCode(gift, gift.specialTreatmentType),
        typeCode: toPriorGiftPropertyTypeCode(gift),
        locationOrName: priorGiftLocationOrName(gift),
        isOverseasAsset: false,
        quantityOrArea: null,
        unitPrice: null,
        valuatedAmount: gift.giftAmount,
        valuationMethodCode: priorGiftValuationMethodCode(gift),
      });
    }

    // ── 계 섹션 ── (priorGift13·presumedAmount는 위에서 산출 — 단일 소스)
    const ex = exemptByHeir.get(heir.id);
    const sectionTotal: Buppyo2SectionTotal = {
      grossEstateValue: grossInheritance,
      presumedAmount,
      // ⑲~㉔ 비과세·불산입 6항목 (메모 행 — ㉘ 합계에 미차감, ⑰에 이미 포함)
      nonTaxableFarmland: ex?.nonTaxableFarmland ?? 0,
      nonTaxablePublic: ex?.nonTaxablePublic ?? 0,
      nonTaxableOther: ex?.nonTaxableOther ?? 0,
      exclusionPublicCorp: ex?.exclusionPublicCorp ?? 0,
      exclusionPublicTrust: ex?.exclusionPublicTrust ?? 0,
      exclusionOther: ex?.exclusionOther ?? 0,
      priorGift13,
      priorGift30_5,
      priorGift30_6,
      // ㉘ 합계 = ⑰+⑱+㉕+㉖+㉗ (비과세·불산입은 ⑰에 포함된 메모 행 → 미차감) = ⑧ 실제상속재산가액
      total: grossInheritance + presumedAmount + priorGiftTotal,
    };

    return {
      heirId: heir.id,
      sectionA,
      itemRows,
      itemRowsTotal: itemRows.reduce((s, r) => s + r.valuatedAmount, 0),
      sectionTotal,
      usedLegalShareFallback,
    };
  });

  // ⑦ (작성방법 #4) 분자 = ⑧. 분모는 상속인들의 ⑧ 합(비상속인 제외 — 합 100%)
  const totalActual = sheets.reduce((s, d) => s + d.sectionA.actualShareAmount, 0);
  const notes = [
    spouseLimitBase !== undefined
      ? "⑥ 법정상속재산가액은 배우자 상속공제 한도의 법정상속분 기준 금액에 ⑤ 지분율을 곱한 금액입니다."
      : "⑥ 법정상속재산가액은 상속세 과세가액에 ⑤ 지분율을 곱한 금액입니다.",
    "⑦ 실제상속지분율은 ⑧ 실제상속재산가액을 상속인들의 ⑧ 합계로 나눈 비율입니다.",
    ...(usedLegalShareFallback ? ["협의분할 미입력 자산은 명세(나)에서 생략되며, 계 합계에는 법정상속분 기준으로 포함됩니다."] : []),
    ...(sheets.some((d) => d.itemRows.some((r) => r.typeCode === "" && r.kindCode !== "A13"))
      ? ["주택·상업용 건물의 ⑩ 재산종류코드는 구분(개별주택 04·공동주택 05·오피스텔·상업용건물 06·일반건물 07)을 입력받지 않아 비웠습니다. 인쇄 후 작성합니다."]
      : []),
    ...(sheets.some((d) => d.itemRows.some((r) => r.kindCode === "A13"))
      ? ["추정상속재산 행의 ⑩ 재산종류코드와 ⑯ 평가기준코드는 비웠습니다. 인쇄 후 작성합니다."]
      : []),
  ];
  return sheets.map((d) => ({
    ...d,
    sectionA: {
      ...d.sectionA,
      actualShareRatio: totalActual > 0 ? d.sectionA.actualShareAmount / totalActual : 0,
    },
    notes,
  }));
}
