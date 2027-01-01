/**
 * 다주택 중과 판정 응답 조립 — 순수 함수(계획서 §4.1 단계 6~11 · §4.4 · §4.6 · §4.8).
 *
 * 양도 예정 주택은 계산기와 **같은 함수·같은 인자**로 판정한다(T2 — `transfer-tax-precalc.ts` `runSurchargeAndLandSteps`):
 * `resolveSurchargeExclusionByReduction` → `runMultiHouseSurchargeStep(…, resolveHceGeneralHouseAcquisitionDate)` →
 * `resolveSurchargeApplication`. 다른 행·설명문은 P3b·P3c의 순수 함수를 그대로 부른다. 화면은 다시 계산하지 않는다(T5).
 *
 * 시뮬레이션(D3c)은 route가 요청을 받았을 때 따로 붙인다(`surcharge-simulation.ts`).
 */
import { format } from "@/lib/tax-engine/utc-date";
import { isRegulatedByBjdCode, type RegulatedAreaJudgment } from "@/lib/tax-engine/data/regulated-areas";
import { resolveSurchargeAddonRate, MULTI_HOUSE_SURCHARGE_START_DATE } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { isMultiHouseLthdExclusionEra } from "@/lib/tax-engine/data/lthd-multi-house-exclusion-era";
import { DEMOLISHED_HOUSE_SALE_DECISIONS } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { isDemolishedLandSale } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { isUsageChangedNonHouseSaleForSurcharge } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { isUsageChangedContractDateRuleContract } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { USAGE_CHANGED_SURCHARGE_NO_RULING_NOTICE } from "@/lib/calc/one-house-usage-changed";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { judgeCarryoverEligibility } from "@/lib/tax-engine/transfer-tax-carryover-eligibility";
import { CRISIS_ACQ_EXCLUSION_WINDOW } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import {
  classifyRegionCriteriaDetail,
  presaleRightCountReason,
  type RegionCriteriaDetail,
} from "@/lib/tax-engine/multi-house-surcharge-count";
import {
  buildSurchargeNarrative,
  decisionStageOf,
  judgeSurchargeRows,
  rightSaleRowInput,
  type DecisionStage,
  type SurchargeRowJudgment,
} from "@/lib/tax-engine/multi-house-surcharge-narrative";
import type { SurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import type { SurchargeNarrativeFacts } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { resolveSurchargeExclusionByReduction } from "@/lib/tax-engine/transfer-reductions/income-deduction-router";
import { reductionAcquisitionCauseOf } from "@/lib/tax-engine/transfer-reductions/new-99-acquisition-cause";
import { isRedevelopmentActive } from "@/lib/tax-engine/redevelopment-dispatch";
import { redevMemberNewHouseOf } from "@/lib/tax-engine/transfer-reductions/new-99-redev-member";
import {
  resolveSurchargeApplication,
  SURCHARGE_SUBJECT_PROPERTY_TYPES,
  type SurchargeApplication,
} from "@/lib/tax-engine/transfer-tax-surcharge-predicate";
import { SAME_DAY_RIGHT_NOTICE } from "@/lib/tax-engine/one-house/same-day-right";
import { SAME_DAY_RIGHT_UNVERIFIED_ID } from "@/lib/tax-engine/one-house/same-day-right";
import { withSameDayRightsHeld } from "@/lib/tax-engine/one-house/same-day-right";
import { withMergeRentalCarveout } from "@/lib/tax-engine/one-house/merge-rental-carveout";
import { NON_RESIDENT_SURCHARGE_NOTICE } from "@/lib/tax-engine/surcharge-non-resident";
import { NON_RESIDENT_ROWS_ONLY_NOTICE } from "@/lib/tax-engine/surcharge-non-resident";
import { nonResidentClosedSelling3ho } from "@/lib/tax-engine/surcharge-non-resident";
import { nonResidentSelling3hoNotice } from "@/lib/tax-engine/surcharge-non-resident";
import { buildSurchargeRateFacts } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import { shortTermRateNote } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import type { SurchargeRateFacts } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import type { ParsedRates } from "@/lib/tax-engine/transfer-tax-helpers";
import type { ExcludedHouse, MultiHouseSurchargeResult, PresaleRight } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { OneHouseExemptionResponse } from "../one-house-exemption/judgment-request";
import type { SurchargeSimulation } from "./surcharge-simulation";
import { amendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import { surchargeReliefSentence } from "@/lib/tax-engine/transfer-surcharge-relief";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

/**
 * 판정하지 않는 범위.
 * - `before_2018_04_01` — 「소득세법」 §104⑦ 다주택 중과 시행 전 양도(T12)
 * - `rules_not_loaded` — 주택 수 산정 규칙이 없다(근사 판정 금지)
 * - `non_housing_sale` — 양도 대상이 조합원입주권·분양권이다. §104⑦은 「주택」을 양도하는 경우라 중과가 없다
 *   (자산 게이트 `SURCHARGE_SUBJECT_PROPERTY_TYPES`). 조합원입주권 양도면 보유 주택별 표(`rows` — 모두 간이 판정)는 싣는다(V-5).
 * - `no_house_roster` — 본문에 명부(`houses`)가 없다. 판정 메뉴 본문은 양도 주택 행을 늘 싣는다(`buildMultiHouseSurchargeApiBody`).
 * - `demolished_before_balance` — 매매특약에 따라 잔금청산 전에 멸실하고 계약이 2022.12.20. 이후라 잔금청산일 현재 나대지를 양도한 것으로 본다
 *   (기획재정부 재산세제과-1543). §104⑦은 주택 양도라 판정하지 않는다(MHS2612-MS-01).
 * - `usage_changed_before_balance` — 매매특약에 따라 잔금청산 전에 주택 외 용도로 용도변경하고 계약이 2022.10.21. 이후라
 *   잔금청산일 현재 주택이 아닌 건물을 양도한 것으로 본다(기획재정부 재산세제과-1322 — 다주택 중과 판정 포함). SR1225-08 — 2025.2.28. 이후 계약도
 *   같다(그 매매계약일 기준은 영 §154① · §159의4의 규정이고 §104⑦에는 없다 · 정면 해석례 없음 — 확인 필요).
 */
export type SurchargeJudgmentScopeReason =
  | "before_2018_04_01"
  | "rules_not_loaded"
  | "non_housing_sale"
  | "no_house_roster"
  | "demolished_before_balance"
  | "usage_changed_before_balance";

/** 표 ①~⑤의 주택 행 — 행 판정(⑤)에 셀 사실을 붙인다(§4.4). */
export interface SurchargeHouseRow extends SurchargeRowJudgment {
  /** ① 판정기준과 이유 — 소재지 코드가 없으면 null(화면이 「주소 미입력」) */
  regionCriteria: RegionCriteriaDetail | null;
  /** ④ 양도일 현재 조정대상지역 — 코드가 없으면 null */
  regulated: RegulatedAreaJudgment | null;
  /** ③ 주택 수에서 빠졌으면 그 사유(정밀 판정 headline 기준) */
  countExclusion: Pick<ExcludedHouse, "reason" | "detail"> | null;
}

/** 표의 조합원입주권·분양권 행 — 주택이 아니라 ⑤는 언제나 「중과 없음」(자산 게이트) */
export interface SurchargeRightRow {
  rightId: string;
  type: PresaleRight["type"];
  /** ③ 주택 수 산입 사유 */
  countReason: ReturnType<typeof presaleRightCountReason>;
  /** §167의4⑤ 혼인 배우자 보유 권리 차감(3 이상) */
  spouseSubtracted: boolean;
}

/** 세율 영향(D3b · §4.6) — 장특 축과 세율 축을 따로 싣는다(위기 취득은 세율만 빠진다) */
export interface SurchargeRateImpact {
  surchargeType: SurchargeApplication["effectiveSurchargeType"];
  /** §95② 장기보유특별공제 배제 축 */
  isSurchargeCase: boolean;
  /** 세율 가산 축 */
  isRateSurchargeApplied: boolean;
  /** 기본세율에 더하는 율(0.1~0.3). 세율 가산이 없으면 null */
  addonRate: number | null;
  /** 가산율 완화(§104⑧) 줄 — 완화 기간의 중과 주택이고 「아님」으로 답하지 않았을 때만. 설명문 결론과 같은 문장 */
  reliefNote?: string;
  /** 장기보유특별공제를 배제하는가 — 중과 대상 · 유예 아님 · §95② 괄호가 §104⑦ 자산을 담는 시기 */
  lthdExcluded: boolean;
  /** 한시 유예 근거 목 · 나·다목 양도 기한 */
  suspension: { basis: "a" | "na" | "da"; deadline?: string } | null;
  rateSurchargeStatutoryExcluded: boolean;
  /** 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) echo — 있으면 `rateSurchargeStatutoryExcluded`는 false이고 세율 가산·장특 배제가 그대로다. 안내문은 headline `warnings`에 있다. */
  crisisOriginBar?: NonNullable<MultiHouseSurchargeResult["crisisOriginBar"]>;
  /** MHS2612-MS-28 — 미등기양도(§104①10호 70% 단일세율). 세율·장특 줄이 이것을 먼저 따른다 */
  isUnregistered: boolean;
  /** MHS2612-MS-28 — 단기 보유 비교(§104⑦ 후단). 미등기·전액 비과세·시행 전 양도·단기세율 없는 보유면 null */
  shortTerm: { holdingMonths: number; clause: "104-1-2" | "104-1-3"; thresholdMonths: 12 | 24 } | null;
  /** MHS2612-MS-28 — 카드가 그대로 그리는 단기 줄 문장. 설명문 결론 추가 문장과 같은 문자열(`shortTermRateNote`) */
  shortTermNote: string | null;
}

export interface MultiHouseSurchargeJudgmentResponse {
  scope: { supported: true } | { supported: false; reason: SurchargeJudgmentScopeReason };
  /** 중과 판정 기준일(양도일, YYYY-MM-DD) */
  transferDate: string;
  /** D3a 비과세 판정의 기한 기준일(오늘, YYYY-MM-DD) */
  judgmentBaseDate: string;
  /** D3a 1세대1주택 비과세 요약 — 1주택 route와 같은 조립(`buildOneHouseExemptionPayload`) */
  exemption: OneHouseExemptionResponse;
  /** 양도 예정 주택 정밀 판정 — `scope.supported`일 때만 */
  headline?: {
    result: MultiHouseSurchargeResult;
    application: SurchargeApplication;
    decisionStage: DecisionStage;
    narrative: SurchargeNarrative;
  };
  /** 표 ①~⑤ — `scope.supported`이거나 조합원입주권 양도(`non_housing_sale` · V-5)일 때 */
  rows?: { houses: SurchargeHouseRow[]; rights: SurchargeRightRow[] };
  /**
   * 조합원입주권 양도의 중과 판정 주택 수(입주권 포함) — 주택 행 간이 판정이 모두 같은 수일 때만 싣는다.
   * 양도 예정 주택이 있으면 headline이 그 수를 갖는다.
   */
  rightSaleHouseCount?: number;
  rateImpact?: SurchargeRateImpact;
  /** D3c 세부담 시뮬레이션 — 요청에 `simulation`이 있고 `scope.supported`일 때만 */
  simulation?: SurchargeSimulation;
  notices: string[];
  /**
   * [echo] 2026.12.22. 공포 개정세법 중 이 결과에 닿지만 **아직 반영하지 않은** 항목(`data/amendment-2027-notice.ts`). 세액 불변.
   * 해당이 없으면 키가 없다.
   */
  lawChangeNotices?: Amendment2027Notice[];
}

/**
 * 개정 미반영 고지 — 가산율이 실제로 더해지는 판정에만(유예·배제·위기 취득·미등기 70% 단일세율이면 없음).
 * 전액 비과세 술어는 결과뷰의 「중과는 세액에 영향 없음」과 같다.
 */
function surchargeAmendmentNotices(
  transferDate: Date,
  rateImpact: SurchargeRateImpact,
  exemption: OneHouseExemptionResponse["judgment"],
): Pick<MultiHouseSurchargeJudgmentResponse, "lawChangeNotices"> {
  if (!rateImpact.isRateSurchargeApplied || rateImpact.isUnregistered) return {};
  const lawChangeNotices = amendment2027Notices({
    transferDate,
    assetClass: "housing",
    isFullyExempt: exemption.isExempt && !exemption.isPartialExempt,
    isOneHouse: false,
    isMultiHouseSurchargeApplied: true,
    // 가산율이 더해지는 판정은 조정대상지역의 주택이다 — 매입임대아파트 특례 고지(§97의11)
    isRegulatedArea: true,
    // 완화(§104⑧)는 세율 영향 카드 · 설명문 결론이 `reliefNote`로 이미 말한다
    surchargeRelief: "no",
    isNonBusinessLand: false,
    isUnregistered: false,
  });
  return lawChangeNotices.length > 0 ? { lawChangeNotices } : {};
}

const FUTURE_TRANSFER_NOTICE =
  "양도일이 오늘보다 뒤입니다 — 조정대상지역 지정·해제와 한시 유예는 오늘까지 고시된 내용으로 판정했습니다";

const ymd = (d: Date) => format(d, "yyyy-MM-dd");

/** "2012-12-31" → "2012.12.31." — 화면 고지의 날짜 표기 관례(0 채움 없는 점 표기). */
const dotYmd = (iso: string) => `${iso.split("-").map(Number).join(".")}.`;

/**
 * MHS2612-MS-01 — 멸실을 지운 같은 입력(주택 양도로 본 반사실)이 중과 결론을 가를 때 싣는 확인 필요 고지.
 * 세율 가산과 장특 배제 두 축을 따로 적는다 — 위기 취득 특례(2009.3.16.~2012.12.31. 취득)는 세율 가산이 빠지고 장특 배제만 남는다.
 */
function demolishedLandSaleNotice(r: SurchargeRateImpact): string {
  const axes = [r.isRateSurchargeApplied ? "중과세율 가산" : null, r.lthdExcluded ? "장기보유특별공제 배제" : null].filter(Boolean).join(" · ");
  return (
    "확인 필요: 잔금청산 전 멸실 특약 양도를 토지 양도로 보아 다주택 중과를 판정하지 않았습니다. " +
    `다만 사실관계에 따라 결론이 갈린 결정이 있습니다 — ${DEMOLISHED_HOUSE_SALE_DECISIONS} ` +
    `주택 양도로 보면 ${r.surchargeType === "multi_house_2" ? "2주택" : "3주택 이상"} 중과 대상(${MULTI_HOUSE.SURCHARGE_RATE})으로 ${axes}입니다.` +
    (r.rateSurchargeStatutoryExcluded
      ? ` 취득일이 ${dotYmd(CRISIS_ACQ_EXCLUSION_WINDOW.start)}~${dotYmd(CRISIS_ACQ_EXCLUSION_WINDOW.end)}이라 세율 가산은 없습니다.`
      : "")
  );
}

/**
 * MHS2612-MS-02 — 이월과세(§97의2) 대상 증여 주택의 증여자 취득일 기산 반사실. 결론(headline)은 바꾸지 않는다.
 *
 * 메뉴는 §97의2②3호 비교(결정세액)에 필요한 가액을 받지 않아 이월과세를 스스로 채택하지 못한다. 그래서 증여 등기일부터 센 결과(headline)가
 * 증여자 취득일부터 센 결과(반사실 — §95④ 단서)와 결정 단계가 갈리면 headline에 「확인 필요」를 한 줄 더하고 설명문에 같은 사실을 알린다.
 * 대상 판정은 핸드오프 `giftHandoffAsset`과 같은 leaf(`judgeCarryoverEligibility`)·같은 인자다 — 관계가 배우자·직계존비속이 아니거나 기간 밖·증여자 사망(배우자)이면 반사실을 내지 않는다.
 */
function withCarryoverCounterfactual(
  engineInput: TransferTaxInput,
  parsedRates: ParsedRates,
  exclusionByReduction: Parameters<typeof runMultiHouseSurchargeStep>[3],
  hce: Date | undefined,
  headline: MultiHouseSurchargeResult,
): { headline: MultiHouseSurchargeResult; facts: SurchargeNarrativeFacts } {
  const basis = engineInput.giftHouseholdBasis;
  const relation = basis?.donorRelation;
  if (!basis || (relation !== "spouse" && relation !== "lineal") || engineInput.carryoverHoldingStartDate) return { headline, facts: {} };
  const eligibility = judgeCarryoverEligibility(
    {
      giftRegistryDate: basis.giftDate,
      donorAcquisitionDate: basis.donorAcquisitionDate,
      useEstimatedAcquisition: false,
      giftTaxAmount: 0,
      giftDateValuation: 0,
      donorRelation: relation,
      donorDeceased: basis.donorDeceased,
    },
    engineInput.transferDate,
  );
  if (!eligibility.isEligible) return { headline, facts: {} };
  const counterfactual = runMultiHouseSurchargeStep({ ...engineInput, carryoverHoldingStartDate: basis.donorAcquisitionDate }, parsedRates, [], exclusionByReduction, hce);
  if (!counterfactual) return { headline, facts: {} };
  const stage = decisionStageOf(counterfactual);
  if (stage === decisionStageOf(headline)) return { headline, facts: {} };
  const conclusion =
    stage === "suspended"
      ? "한시 유예"
      : counterfactual.exclusionReasons.some((r) => r.type === "long_holding_10y_until_2020_06_30")
        ? "2020.6.30.까지 10년 보유 중과 배제"
        : "중과 배제";
  const notice =
    `배우자·직계존비속에게서 받은 주택이라 이월과세가 적용되면 보유기간을 증여자 취득일부터 세어 결론이 달라집니다(${conclusion}). ` +
    `적용 여부는 이월과세를 적용한 결정세액과 적용하지 않은 결정세액의 비교 등(${TRANSFER.CARRYOVER_EXCLUSION})으로 정해지므로 양도세 계산기에서 확인하세요.`;
  return { headline: { ...headline, warnings: [...headline.warnings, notice] }, facts: { carryoverCounterfactualStage: stage } };
}

function rateImpactOf(
  headline: MultiHouseSurchargeResult,
  app: SurchargeApplication,
  transferDate: Date,
  rateFacts: SurchargeRateFacts,
): SurchargeRateImpact {
  const type = app.effectiveSurchargeType;
  const reliefNote = app.reliefHouse && type !== "none" ? surchargeReliefSentence(app.reliefHouse, transferDate, type) : null;
  return {
    surchargeType: type,
    isSurchargeCase: app.isSurchargeCase,
    isRateSurchargeApplied: app.isRateSurchargeApplied,
    addonRate: app.isRateSurchargeApplied && type !== "none" ? resolveSurchargeAddonRate(transferDate, type, app.reliefHouse) : null,
    ...(reliefNote && !rateFacts.isUnregistered ? { reliefNote } : {}),
    // `transfer-tax-lthd.ts` L-1과 같은 조건
    lthdExcluded: app.isSurchargeCase && !app.isSuspended && isMultiHouseLthdExclusionEra(transferDate),
    suspension: headline.isSurchargeSuspended
      ? {
          // 엔진은 나·다목 입력(`gracePeriod`)이 있을 때만 목을 싣는다 — 없으면 양도일 창(가목) 판정이다
          //   (`determineSurchargeExclusion` → `isSurchargeSuspended`, 창 상한 = 가목 2026.5.9.).
          basis: headline.surchargeSuspensionBasis ?? "a",
          ...(headline.surchargeSuspensionDeadline ? { deadline: ymd(headline.surchargeSuspensionDeadline) } : {}),
        }
      : null,
    rateSurchargeStatutoryExcluded: headline.rateSurchargeStatutoryExcluded === true,
    ...(headline.crisisOriginBar ? { crisisOriginBar: headline.crisisOriginBar } : {}),
    isUnregistered: rateFacts.isUnregistered,
    shortTerm: rateFacts.shortTerm,
    shortTermNote: shortTermRateNote(rateFacts),
  };
}

/**
 * 표 주택 행의 셀(①④③) — 행 판정에 입력 사실을 붙인다. ③ 불산입 사유는 그 행을 판정한 결과에서 찾는다:
 * 양도 예정 주택이 있으면 정밀 판정(headline), 없으면(입주권 양도) 그 행 자신의 간이 판정.
 */
function houseRowsOf(
  workingInput: TransferTaxInput,
  rows: SurchargeRowJudgment[],
  headline: MultiHouseSurchargeResult | undefined,
): SurchargeHouseRow[] {
  const rawHouses = new Map((workingInput.houses ?? []).map((h) => [h.id, h]));
  const transferDate = ymd(workingInput.transferDate);
  return rows.map((row) => {
    const h = rawHouses.get(row.houseId);
    const code = h?.regionCode;
    const excluded = (headline ?? row.result).excludedHouses.find((e) => e.houseId === row.houseId);
    return {
      ...row,
      regionCriteria: code ? classifyRegionCriteriaDetail(code) : null,
      // MHS2612-MS-76 — 지구 한정 동의 지구 안 선언을 4번째 인자로 넘긴다(미응답이면 districtOnly·medium). 안전망: MH-D1~D3
      regulated: code ? isRegulatedByBjdCode(code, transferDate, h?.inDesignatedDistrict) : null,
      countExclusion: excluded ? { reason: excluded.reason, detail: excluded.detail } : null,
    };
  });
}

/** 표 권리 행 — ③ 산입 사유와 §167의4⑤ 혼인 배우자 차감(세대·양도일 사실이라 어느 행 판정에서 읽어도 같다) */
function rightRowsOf(
  workingInput: TransferTaxInput,
  parsedRates: ParsedRates,
  judged: MultiHouseSurchargeResult | undefined,
): SurchargeRightRow[] {
  const presaleStart = new Date(parsedRates.houseCountExclusionRules!.presaleRightStartDate);
  const spouseSubtracted = new Set((judged?.excludedPresaleRights ?? []).map((r) => r.id));
  return (workingInput.presaleRights ?? []).map((r) => ({
    rightId: r.id,
    type: r.type,
    countReason: presaleRightCountReason(r, presaleStart),
    spouseSubtracted: spouseSubtracted.has(r.id),
  }));
}

/**
 * 조합원입주권 양도의 보유 주택별 표(V-5) — 중과는 없지만(자산 게이트) 「같은 양도일에 다른 주택을 대신 양도한다면」을 보인다.
 * 양도 입주권은 보유 권리 행이 된다(`rightSaleRowInput`). 분양권 양도·주택 수 규칙 없음·2018.4.1. 전은 싣지 않는다.
 */
function rightSaleTable(
  engineInput: TransferTaxInput,
  parsedRates: ParsedRates,
  sellingRightValue: number | undefined,
): Pick<MultiHouseSurchargeJudgmentResponse, "rows" | "rightSaleHouseCount"> {
  if (engineInput.propertyType !== "right_to_move_in" || !parsedRates.houseCountExclusionRules) return {};
  const rowInput = rightSaleRowInput(engineInput, sellingRightValue);
  const judged = judgeSurchargeRows(rowInput, parsedRates, undefined, resolveHceGeneralHouseAcquisitionDate(engineInput));
  // MHS2612-MS-75 — 행마다 주택 수가 다르면 요약 수를 싣지 않는다(화면이 줄을 그리지 않는다). 안전망: RS-7 · RS-7u(`surcharge-right-sale-table-v5.anchor.test.ts`)
  const counts = new Set(judged.map((r) => r.result.effectiveHouseCount));
  return {
    rows: { houses: houseRowsOf(rowInput, judged, undefined), rights: rightRowsOf(rowInput, parsedRates, judged[0]?.result) },
    ...(counts.size === 1 ? { rightSaleHouseCount: [...counts][0] } : {}),
  };
}

/** MHS2612-MS-42 — 비거주자 고지 ①(늘) · ②(양도 주택 3호 선언을 닫았을 때만) */
function nonResidentNotices(engineInput: TransferTaxInput, transferDate: Date): string[] {
  if (engineInput.transferorNonResidentAtTransfer !== true) return [];
  const closed = nonResidentClosedSelling3ho(
    engineInput.houses ?? [],
    engineInput.sellingHouseId ?? engineInput.houses?.[0]?.id,
    transferDate,
    true,
  );
  return [NON_RESIDENT_SURCHARGE_NOTICE, ...(closed.closed ? [nonResidentSelling3hoNotice(closed)] : [])];
}

export function buildSurchargeJudgmentPayload(
  rawEngineInput: TransferTaxInput,
  parsedRates: ParsedRates,
  judgmentBaseDate: Date,
  exemption: OneHouseExemptionResponse,
  /** 양도 조합원입주권의 종전 주택의 가격(「도시 및 주거환경정비법」 §74①5호) — 입주권 양도 표(V-5)에만 쓴다 */
  sellingRightValue?: number,
): MultiHouseSurchargeJudgmentResponse {
  // MHS2612-MS-03 — 계산기(`transfer-tax.ts`)·같은 응답의 비과세 요약·시뮬레이션과 같은 입력으로 판정한다. 0061 합가 × ⑳ 상대 쪽 임대 1호이면
  //   ⑳ 선언을 걷고 표식을 단 입력이다(불성립이면 같은 참조). 이 입력 하나를 아래 모든 판정(감면 배제·집합·행별·세율 영향·설명문)에 넘긴다.
  const engineInput = withMergeRentalCarveout(rawEngineInput);
  const transferDate = engineInput.transferDate;
  const base = {
    transferDate: ymd(transferDate),
    judgmentBaseDate: ymd(judgmentBaseDate),
    exemption,
    notices: ymd(transferDate) > ymd(judgmentBaseDate) ? [FUTURE_TRANSFER_NOTICE] : [],
  };
  const unsupported = (reason: SurchargeJudgmentScopeReason): MultiHouseSurchargeJudgmentResponse => ({
    scope: { supported: false, reason },
    ...base,
  });

  if (ymd(transferDate) < MULTI_HOUSE_SURCHARGE_START_DATE) return unsupported("before_2018_04_01");
  if (!SURCHARGE_SUBJECT_PROPERTY_TYPES.has(engineInput.propertyType)) {
    const table = rightSaleTable(engineInput, parsedRates, sellingRightValue);
    // MHS2612-MS-42 — 보유 주택별 표(⑤)는 비거주자 사실 없이 간이 판정된다. 판정한 표가 있을 때만 고지한다(판정한 것이 없으면 「같은 방법으로 판정했다」가 성립하지 않는다).
    const rowsNotices = table.rows?.houses.length && engineInput.transferorNonResidentAtTransfer === true ? [NON_RESIDENT_ROWS_ONLY_NOTICE] : [];
    return { ...unsupported("non_housing_sale"), ...table, notices: [...base.notices, ...rowsNotices] };
  }
  if (!parsedRates.houseCountExclusionRules) return unsupported("rules_not_loaded");

  // MHS2612-MS-01 — 잔금청산일 현재 나대지 양도는 §104⑦ 주택 양도가 아니다. 주택으로 본 반사실이 결론을 가를 때만(세율 가산·장특 배제) 확인 필요를 싣는다.
  //   반사실은 멸실 키를 지운 같은 입력이라 이 분기에 다시 들어오지 않는다(재귀 1회).
  if (isDemolishedLandSale(engineInput)) {
    const asHouse = buildSurchargeJudgmentPayload(
      { ...engineInput, demolishedBeforeBalance: undefined },
      parsedRates,
      judgmentBaseDate,
      exemption,
      sellingRightValue,
    ).rateImpact;
    const houseView = asHouse && asHouse.surchargeType !== "none" && (asHouse.isRateSurchargeApplied || asHouse.lthdExcluded) ? asHouse : null;
    return { ...unsupported("demolished_before_balance"), notices: [...base.notices, ...(houseView ? [demolishedLandSaleNotice(houseView)] : [])] };
  }
  // 잔금 전 용도변경 특약(2022.10.21. 이후 계약) — 양도일 현재 주택이 아니라 §104⑦ 주택 양도가 아니다(재산세제과-1322).
  //   SR1225-08 (결정 Q-6) — 2025.2.28. 이후 계약도 같다(매매계약일 기준은 §154① · §159의4의 규정) · 정면 해석례가 없어 확인 필요를 단다.
  const usageChanged = engineInput.usageChangedBeforeBalance;
  if (usageChanged && isUsageChangedNonHouseSaleForSurcharge(engineInput)) {
    const contractDateRule = isUsageChangedContractDateRuleContract(usageChanged.contractDate);
    return { ...unsupported("usage_changed_before_balance"), notices: [...base.notices, ...(contractDateRule ? [USAGE_CHANGED_SURCHARGE_NO_RULING_NOTICE] : [])] };
  }

  // 계산기와 같은 인자(`transfer-tax-precalc.ts` `runSurchargeAndLandSteps`)
  const exclusionByReduction = resolveSurchargeExclusionByReduction(engineInput.reductions, {
    transferDate: engineInput.transferDate,
    acquisitionDate: engineInput.acquisitionDate,
    assetContractDate: engineInput.assetContractDate,
    transferPrice: engineInput.transferPrice,
    // 지분 양도의 고가주택 판정은 물건 전체 가액 (NH-26) · 부담부증여는 증여가액 (NH-10) · 토지만 본인 소유는 감면 불성립 (NH-08)
    totalPropertyTransferPrice: engineInput.totalPropertyTransferPrice,
    burdenedGiftDenominator: engineInput.burdenedGiftDenominator,
    selfOwns: engineInput.selfOwns,
    standardPriceAtTransfer: engineInput.standardPriceAtTransfer,
    // 취득 원인·승계조합원 게이트 — 계산기 STEP 0.45와 같은 값 (NH-03 · NH-17 · NH-40 · NH-16 · L1c)
    acquisitionCause: reductionAcquisitionCauseOf(engineInput),
    isRedevSuccessorMember:
      isRedevelopmentActive(engineInput.propertyType, engineInput.redevelopment, engineInput.isSuccessorRightToMoveIn) &&
      engineInput.redevelopment?.isSuccessorMember === true,
    // 완공 아파트 조합원 갈래 — 계산기 STEP 0.45와 같은 분기 조건·같은 인자 (NH-36 · L14 Q-4 a). 빠지면 판정 메뉴만 조합원이 아닌 갈래로 감면을 판정한다.
    redevMemberNewHouse: isRedevelopmentActive(engineInput.propertyType, engineInput.redevelopment, engineInput.isSuccessorRightToMoveIn)
      ? redevMemberNewHouseOf(engineInput.redevelopment, engineInput.acquisitionDate)
      : undefined,
    // 조특법 §129② 미등기 게이트 (NH-58)
    isUnregistered: engineInput.isUnregistered,
  });
  const hce = resolveHceGeneralHouseAcquisitionDate(engineInput);
  const plainHeadline = runMultiHouseSurchargeStep(engineInput, parsedRates, [], exclusionByReduction, hce);
  if (!plainHeadline) return unsupported("no_house_roster");
  // MHS2612-MS-02 — 이월과세 증여 반사실 확인 필요(결론 불변). 이후 모든 판정은 확인 필요가 더해진 같은 headline을 읽는다.
  const { headline, facts: narrativeFacts } = withCarryoverCounterfactual(engineInput, parsedRates, exclusionByReduction, hce, plainHeadline);

  // `transfer-tax.ts` 장특 축 호출과 같은 입력
  // MHS2612-MS-20 — 메뉴는 `redevelopment_apt`를 받지 않아(#144) `redevelopment`·`carryoverHoldingStartDate`(fallback 전용 칸)를 싣지 않는다(미도달). headline이 있어 fallback 날짜는 읽히지도 않는다.
  const application = resolveSurchargeApplication(
    {
      propertyType: engineInput.propertyType,
      isRegulatedArea: engineInput.isRegulatedArea,
      householdHousingCount: engineInput.householdHousingCount,
      transferDate,
      surchargeReliefHouse: engineInput.surchargeReliefHouse,
      filedFrom2027: engineInput.filedFrom2027,
    },
    headline,
    parsedRates.surchargeSpecialRules,
  );

  // MHS2612-MS-28 — 카드(`rateImpactOf`)와 설명문 결론이 같은 사실 묶음을 읽는다. 전액 비과세만 단기 줄을 끈다(부분 과세는 과세분에 단기세율이 걸린다).
  const rateFacts = buildSurchargeRateFacts(engineInput, application, exemption.judgment.isExempt);

  // MHS2612-MS-46 (나) — 같은 날 취득 권리를 보유로 세면 결론 카드 라벨의 입력 셋이 달라질 때만 알린다(주택 수·단계만 바뀌면 알리지 않는다).
  //   계산기 `withSameDayRightWarning`과 같은 「같은 파이프라인을 한 번 더」 방식 — 입주권 양도 경로는 headline이 없어 해당하지 않는다.
  //   비과세 판정이 같은 날 권리 확인 필요를 이미 올렸으면(같은 문구) 한 화면에 두 번 나오지 않게 여기서는 싣지 않는다.
  const sameDayNotices: string[] = [];
  if (
    (engineInput.sameDayAcquiredPresaleRights?.length ?? 0) > 0 &&
    !exemption.judgment.undetermined.some((u) => u.id === SAME_DAY_RIGHT_UNVERIFIED_ID)
  ) {
    const alt = runMultiHouseSurchargeStep(withSameDayRightsHeld(engineInput), parsedRates, [], exclusionByReduction, hce);
    if (
      alt &&
      (alt.surchargeType !== headline.surchargeType ||
        !!alt.isSurchargeSuspended !== !!headline.isSurchargeSuspended ||
        !!alt.rateSurchargeStatutoryExcluded !== !!headline.rateSurchargeStatutoryExcluded)
    ) {
      sameDayNotices.push(SAME_DAY_RIGHT_NOTICE);
    }
  }

  const houses = houseRowsOf(engineInput, judgeSurchargeRows(engineInput, parsedRates, headline, hce), headline);
  const rights = rightRowsOf(engineInput, parsedRates, headline);
  const rateImpact = rateImpactOf(headline, application, transferDate, rateFacts);

  return {
    scope: { supported: true },
    ...base,
    headline: {
      result: headline,
      application,
      decisionStage: decisionStageOf(headline),
      narrative: buildSurchargeNarrative(engineInput, parsedRates, headline, hce, { ...narrativeFacts, rateFacts, surchargeExclusionByReduction: exclusionByReduction })!,
    },
    rows: { houses, rights },
    rateImpact,
    ...surchargeAmendmentNotices(transferDate, rateImpact, exemption.judgment),
    // MHS2612-MS-42 — 비거주자면 거주자와 같은 방법으로 판정했다는 고지(①) + 양도 주택의 3호 선언을 닫았으면 그 사실(②)
    notices: [...base.notices, ...nonResidentNotices(engineInput, transferDate), ...sameDayNotices],
  };
}
