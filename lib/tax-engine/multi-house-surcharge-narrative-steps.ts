/**
 * 다주택 중과 판정 메뉴 — 양도 예정 주택 상세 설명문 (계획서 §4.5 · P3c).
 *
 * 교재 순서(① 조정대상지역 → ② 판정기준 → ③ 주택 수 → ④ 배제 → ⑤ 유예·부칙 → ⑥ 결론)로 정밀 판정 결과(headline)를
 * 풀어 쓴다. 엔진을 다시 돌리지 않고 결과 신호만 읽는다 — 결론은 언제나 headline이다.
 *
 * - ①②③은 엔진이 늘 계산하는 사실이라 언제나 싣는다. ④⑤는 엔진이 그 단계까지 갔을 때만 싣는다(판정이 끝난 뒤는 서술하지 않는다).
 * - 판정이 끝난 단계에 `decisive`를 단다(`decisionStageOf`).
 * - 판정하지 못한 사실(F-7)은 `headline.warnings` 전건을 `checks`에 싣는다 — 배제가 없을 때도 「해당 없음」과 함께 적는다.
 * - 주택은 내부 id로만 가리킨다(`houseNotes`) — 문장에 id를 넣지 않는다. 화면이 행 이름으로 바꿔 보여 준다.
 * - 「유리/불리·절감」 표현과 금액의 「원」 접미는 쓰지 않는다.
 */
import { format } from "./utc-date";
import { TRANSFER_RENTAL_HOUSING } from "./legal-codes/transfer";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import { surchargeReliefSentence } from "./transfer-surcharge-relief";
import { shortTermRateNote, type SurchargeRateFacts } from "./multi-house-surcharge-rate-facts";
import { marriageSubtractionStatusSentences } from "./multi-house-surcharge-marriage-subtraction";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { resolveSurchargeAddonRate } from "./data/multi-house-surcharge-rate-history";
import { isRetroSurchargeReliefPeriod } from "./data/multi-house-surcharge-rate-history";
import { classifyRegionCriteriaDetail, resolveLowPriceLocalHouse, type RegionCriteriaReason } from "./multi-house-surcharge-count";
import { REGION_CODE_MISSING_WARNING } from "./multi-house-surcharge";
import { crisisOriginNotice, crisisOriginSources } from "./multi-house-surcharge-crisis-origin";
import {
  CRISIS_ACQ_EXCLUSION_WINDOW,
  CRISIS_ACQ_SOURCES,
  MULTI_HOUSE,
  SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW,
  SURCHARGE_TRANSITION,
  TRANSFER,
  surchargeTransitionClause,
  transitionItemCitation,
} from "./legal-codes";
import type { DecisionStage } from "./multi-house-surcharge-narrative";
import type { HouseCountExclusionRules, HouseInfo, MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";

/** 조합원입주권을 양도할 때 표에 넣는 양도 예정 입주권 행 id(V-5 — `rightSaleRowInput`). 화면 표도 이 값으로 그 행을 찾는다. */
export const SELLING_RIGHT_ROW_ID = "selling-right";
export type NarrativeStepId = "regulated" | "criteria" | "count" | "exclusion" | "suspension" | "conclusion";

export interface NarrativeStep {
  id: NarrativeStepId;
  title: string;
  /** 이 단계의 한 줄 판정 */
  verdict: string;
  /** 판정이 이 단계에서 끝났다 */
  decisive: boolean;
  sentences: string[];
  /** 주택별 서술 — 화면이 `houseId`를 행 이름으로 바꾼다 */
  houseNotes: Array<{ houseId: string; text: string }>;
  /** 근거 법령 조문 — 법령명+조항 인용만(`LawArticleModal`이 연다). 고시·지정 이력은 `sources` */
  basis: string[];
  /** MHS2612-MS-52 — 법령 조문이 아닌 출처(고시·지정 이력·부칙·해석례) — 일반 텍스트로 그린다 */
  sources: string[];
}

export interface SurchargeNarrative {
  stage: DecisionStage;
  steps: NarrativeStep[];
  /** 확인 필요 — 판정에 쓰지 못했거나 모름으로 처리한 사실(엔진 warnings 전건 + 소재지 판정) */
  checks: string[];
}

const DECISIVE_STEP: Record<DecisionStage, NarrativeStepId> = {
  not_regulated: "regulated",
  self_low_price: "criteria",
  one_house_or_less: "count",
  only_one_remaining: "exclusion",
  excluded: "exclusion",
  suspended: "suspension",
  surcharged: "conclusion",
};

/** 엔진이 ④ 배제 판정까지 간 단계 */
const REACHED_EXCLUSION: ReadonlySet<DecisionStage> = new Set(["only_one_remaining", "excluded", "suspended", "surcharged"]);

export const REGION_REASON_TEXT: Record<Exclude<RegionCriteriaReason, "no_code">, string> = {
  eup_myeon: "읍·면 지역이라",
  seoul: "서울특별시라",
  capital_city: "수도권(경기도) 시의 동 지역이라",
  capital_county: "수도권의 군 지역이라",
  metro_district: "광역시 자치구라",
  metro_county: "광역시에 소속된 군이라",
  sejong: "세종특별자치시의 동 지역이라",
  integrated_si_gun: "광역시 자치구가 아닌 시·군 지역이라",
  province: "수도권·광역시·특별자치시 밖 지역이라",
};

const won = (n: number) => n.toLocaleString("ko-KR");
const ymd = (d: Date) => format(d, "yyyy-MM-dd");

/**
 * MHS2612-MS-35 · MS-76 — 소재지 동 안의 일부 지구만 조정대상지역인데 지구 안인지 답하지 않았을 때의 확인 필요 문장.
 * 설명문 checks와 표 ⑤ 민감도 S6이 같은 문장을 쓴다(단일 소스).
 */
export function districtOnlyUnansweredCheck(district: string): string {
  return `소재지 동 안의 일부 지구(${district})만 조정대상지역입니다 — 지구 안인지 답하지 않아 지정으로 보았습니다. 주택이 지구 밖이면 판정이 달라질 수 있습니다`;
}

/**
 * MHS2612-MS-30 · MHS2612-C37 — 위기 취득(소득세법 부칙(2008.12.26.) 제14조①) 행의 결론 꼬리. 설명문 결론 verdict와 표 ⑤·결론 카드 라벨(`rowConclusionLabel`)이 같은 문구를 쓴다(단일 소스).
 */
export const RATE_SURCHARGE_EXCLUDED_SUFFIX = "대상 — 세율 가산 없음";

function regulatedStep(
  headline: MultiHouseSurchargeResult,
  selling: HouseInfo | undefined,
  transferDate: Date,
  checks: string[],
): Omit<NarrativeStep, "decisive"> {
  const regulated = headline.isRegulatedAtTransfer;
  const status = regulated ? "조정대상지역입니다" : "조정대상지역이 아닙니다";
  const basis: string[] = [];
  const sources: string[] = [];
  const sentences: string[] = [];
  if (selling?.regionCode) {
    const j = isRegulatedByBjdCode(selling.regionCode, ymd(transferDate), selling.inDesignatedDistrict);
    sentences.push(`양도일(${ymd(transferDate)}) 현재 양도 예정 주택의 소재지는 ${status}.`);
    sources.push(j.basis); // MHS2612-MS-52 — 고시·미수록·미지정 문구는 법령 인용이 아니라 출처
    if (j.districtOnly && selling.inDesignatedDistrict === undefined) {
      checks.push(districtOnlyUnansweredCheck(j.districtOnly.district));
    } else if (j.confidence !== "high") {
      checks.push(`조정대상지역 여부 확인 필요 — ${j.basis}`);
    }
  } else {
    sentences.push(`소재지 법정동코드가 없어 입력하신 조정대상지역 여부로 판정했습니다 — 양도일(${ymd(transferDate)}) 현재 ${status}.`);
    checks.push("양도 예정 주택의 주소(법정동코드)가 입력되지 않아 조정대상지역 여부를 입력값으로 판정했습니다 — 주소를 입력하면 지정·해제 이력으로 판정합니다");
  }
  if (!regulated) sentences.push("양도일 현재 조정대상지역에 있지 않은 주택은 다주택 중과 대상이 아닙니다.");
  return { id: "regulated", title: "조정대상지역", verdict: regulated ? "조정대상지역" : "조정대상지역 아님", sentences, houseNotes: [], basis, sources };
}

function criteriaStep(
  selling: HouseInfo,
  rules: HouseCountExclusionRules,
  checks: string[],
  /** MHS2612-MS-38 — 양도 주택 자체가 1호일 때 엔진이 고른 근거(`headline.lowPriceSelfBasis`). 없으면 1호 일반 근거 */
  lowPriceSelfBasis: string | undefined,
): Omit<NarrativeStep, "decisive"> {
  const sentences: string[] = [];
  let criteria: "REGION" | "VALUE";
  if (selling.regionCriteria) {
    criteria = selling.regionCriteria;
    sentences.push(`이 주택에는 ${criteria === "REGION" ? "지역기준" : "가액기준"}이 적용됩니다.`);
  } else if (selling.regionCode) {
    const d = classifyRegionCriteriaDetail(selling.regionCode);
    criteria = d.criteria;
    const why = d.reason === "no_code" ? "" : `${REGION_REASON_TEXT[d.reason]} `;
    sentences.push(`소재지가 ${why}${criteria === "REGION" ? "지역기준" : "가액기준"}이 적용됩니다.`);
  } else {
    criteria = selling.region === "capital" ? "REGION" : "VALUE";
    // MHS2612-MS-51 — 판정 메뉴에 없는 「입력하신 지역 구분」이라 하지 않는다(직접 API는 region을 명시해 보낼 수도 있다). 틀릴 수 있는 방향을 확인 필요로 가리킨다.
    sentences.push(
      `소재지 법정동코드가 없어 ${criteria === "REGION" ? "지역기준(수도권·광역시 등)" : "가액기준(그 밖의 지역)"}으로 보았습니다 — 주소를 입력하면 소재지로 지역기준·가액기준을 판정합니다.`,
    );
    checks.push(
      criteria === "REGION"
        ? "양도 예정 주택의 주소(법정동코드)가 없어 지역기준으로 보았습니다 — 읍·면·군 지역이면 가액기준일 수 있으니 주소를 입력하세요"
        : "양도 예정 주택의 주소(법정동코드)가 없어 가액기준으로 보았습니다 — 수도권·광역시·특별자치시의 동 지역이면 지역기준이라 주택 수에 산입됩니다. 주소를 입력하세요",
    );
  }
  const low = resolveLowPriceLocalHouse(selling, rules);
  if (criteria === "REGION") {
    sentences.push("지역기준 지역의 주택은 기준시가와 관계없이 주택 수에 산입하고 중과 판정 대상이 됩니다.");
  } else if ((selling.transferOfficialPrice ?? selling.officialPrice) <= 0) {
    sentences.push(
      "양도 당시 기준시가가 입력되지 않아 한도 이하인지 판정하지 못했습니다 — 주택 수에 산입하고 중과 판정 대상으로 보았습니다.",
    );
  } else if (low) {
    sentences.push(
      `양도 당시 기준시가(${won(low.price)})가 한도(${won(low.threshold)}) 이하이므로 주택 수에 산입하지 않고, 이 주택을 양도할 때 다주택 중과를 적용하지 않습니다.`,
    );
  } else {
    const price = selling.transferOfficialPrice ?? selling.officialPrice;
    const threshold = rules.lowPriceThreshold.local ?? rules.lowPriceThreshold.non_capital;
    sentences.push(`양도 당시 기준시가(${won(price)})가 한도(${won(threshold)})를 넘으므로 주택 수에 산입하고 중과 판정 대상이 됩니다.`);
  }
  return {
    id: "criteria",
    title: "판정기준(지역기준·가액기준)",
    verdict:
      criteria === "REGION"
        ? "지역기준"
        : low
          ? "가액기준 — 기준시가 이하"
          : (selling.transferOfficialPrice ?? selling.officialPrice) <= 0
            ? "가액기준 — 기준시가 미입력"
            : "가액기준 — 기준시가 초과",
    sentences,
    houseNotes: [],
    basis: [lowPriceSelfBasis ?? MULTI_HOUSE.LOW_PRICE_LOCAL_BASIS], // MHS2612-MS-38
    sources: [],
  };
}

function countStep(headline: MultiHouseSurchargeResult): Omit<NarrativeStep, "decisive"> {
  const n = headline.effectiveHouseCount;
  const sentences = [
    `세대가 보유한 주택·조합원입주권·분양권 ${headline.rawHouseCount}개 중 주택 수에서 빠지는 것을 제외하면, 중과 판정에 쓰는 주택 수(조합원입주권·분양권 포함)는 ${n}입니다.`,
  ];
  const excludedRights = headline.excludedPresaleRights?.length ?? 0;
  if (excludedRights > 0) {
    sentences.push(`혼인한 날부터 5년 안의 양도라 배우자가 보유한 조합원입주권·분양권 ${excludedRights}개를 뺐습니다.`);
  }
  // MHS2612-MS-55 — 혼인 배우자 차감 창이 닫힌 사유(5년 경과·혼인일 현재 수·단서·출처 모름)를 적는다.
  const marriage = headline.marriageSubtractionStatus;
  if (marriage) sentences.push(...marriageSubtractionStatusSentences(marriage));
  // MHS2612-MS-45 — 카드 임대 호 출처. 「집합에 넣었다」와 「주택 수에 산입했다」를 나눠 쓴다 — 지방 3억 이하 저가 주택 같은 호는 수에서 빠진다.
  const cardIds = headline.cardRentalHouseIds ?? [];
  if (cardIds.length > 0) {
    sentences.push(
      `${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 장기임대주택 카드에 입력한 임대주택 ${cardIds.length}호도 중과 판정 주택 집합에 넣어 판정했습니다` +
        `(표에는 행이 없습니다 · 가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택처럼 주택 수에서 빠지는 호는 제외 목록에 따로 적습니다) — ` +
        `그 임대주택이 중과에서 빠지는 장기임대주택(${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS})인지는 카드의 등록·임대 사실로 따로 판정했습니다.`,
    );
  }
  if (n <= 1) sentences.push("중과 판정 주택 수가 1 이하라 다주택 중과 대상이 아닙니다.");
  // MHS2612-MS-40 — 차감한 경로의 근거(⑨ 또는 ⑤)를 더한다. 3호 축으로 결론을 정했으면 ⑨다.
  const marriageBasis =
    marriage?.state === "open" && marriage.subtractedHouseIds.length + marriage.subtractedRightIds.length > 0
      ? [marriage.path === "house_and_right" ? MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS : MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS]
      : marriage?.state === "closed" && marriage.houseAxisGoverned
        ? [MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS]
        : [];
  return {
    id: "count",
    title: "중과 판정 주택 수",
    verdict: n <= 1 ? `${n} — 1 이하` : `${n}`,
    sentences,
    houseNotes: headline.excludedHouses.map((e) => ({ houseId: e.houseId, text: e.detail })),
    basis: [headline.lowPriceSelfBasis ?? MULTI_HOUSE.HOUSE_COUNT_RULE, ...marriageBasis], // MHS2612-MS-38
    sources: [],
  };
}

function exclusionStep(
  headline: MultiHouseSurchargeResult,
  stage: DecisionStage,
  oneHouseholdCounterfactual: MultiHouseSurchargeResult | undefined,
): Omit<NarrativeStep, "decisive"> {
  const sentences = headline.exclusionReasons.map((r) => `${r.detail}.`);
  const excluded = stage === "excluded" || stage === "only_one_remaining";
  if (excluded) sentences.push("이 사유로 다주택 중과가 배제됩니다.");
  else if (headline.exclusionReasons.length === 0) sentences.push("검토한 중과 배제 사유 중 해당하는 것이 없습니다.");
  // MHS2612-MS-43 (Q-4) — 1세대로 판정하면 중과가 아니게 되는 입력: 그 판정이 낸 배제 사유(엔진 detail — 그 양도일·세대의 실제 호)를 적는다. 결론은 중과 그대로다.
  //   배제 사유가 0건인데 중과가 아니게 된 경우는 P-12-V12 실측으로 닿는다 — §155⑳ 시나리오 B 성립 카드(918 제외 호)는 1세대 ON에서 카드 행을 더하지 않아(R2) 주택 1채가 된다. 대체 문장을 둔다.
  if (oneHouseholdCounterfactual) {
    for (const r of oneHouseholdCounterfactual.exclusionReasons) sentences.push(`1세대가 아니라고 선택해 적용하지 않은 중과 배제: ${r.detail}.`);
    if (oneHouseholdCounterfactual.exclusionReasons.length === 0) {
      sentences.push("1세대가 아니라고 선택해 1세대를 전제로 한 규정을 적용하지 않았습니다 — 1세대로 판정하면 다주택 중과 대상이 아닙니다.");
    }
  }
  if (headline.warnings.length > 0) sentences.push("판정에 쓰지 못한 사실은 「확인 필요」에 적었습니다.");
  return {
    id: "exclusion",
    title: "중과 배제",
    verdict: excluded ? "배제" : "해당 없음",
    sentences,
    houseNotes: (headline.onlyOneRemainingDetail?.otherHousesExcluded ?? []).map((o) => ({ houseId: o.houseId, text: o.reason })),
    basis: [],
    sources: [],
  };
}

function suspensionStep(headline: MultiHouseSurchargeResult, transferDate: Date, graceContractDate: Date | undefined): Omit<NarrativeStep, "decisive"> | null {
  const sentences: string[] = [];
  const basis: string[] = [];
  const sources: string[] = [];
  let verdict: string;
  if (headline.isSurchargeSuspended) {
    const b = headline.surchargeSuspensionBasis;
    // 근거 호는 세대의 주택·권리 수로 고른 호(`surchargeSuspensionClause`) — 없으면 주택 2·3 이상 두 호 병기로 후퇴한다.
    const clause = headline.surchargeSuspensionClause;
    if (b === "na" || b === "da") {
      const deadline = headline.surchargeSuspensionDeadline ? ymd(headline.surchargeSuspensionDeadline) : "기한";
      sentences.push(
        b === "na"
          ? // MHS2612-MS-54 — 날짜는 허가 「신청」에만 붙는다(나목1)). 계약은 5.10. 이후일 수 있고, 그러면 기한은 절대기한이다(나목 넷째 요건 단서).
            `토지거래허가 대상 주택으로, ${SURCHARGE_TRANSITION.DEADLINE}까지 토지거래허가를 신청해 그 허가를 받았고 계약금 증빙이 있는 매매계약을 맺은 뒤 양도 기한(${deadline}) 안에 양도해 한시 유예됩니다.`
          : `${SURCHARGE_TRANSITION.DEADLINE}까지 매매계약을 하고 양도 기한(${deadline}) 안에 양도해 한시 유예됩니다.`,
      );
      if (b === "na" && graceContractDate && ymd(graceContractDate) > SURCHARGE_TRANSITION.DEADLINE) {
        sentences.push(
          `매매계약을 ${SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_CONTRACT_FROM} 이후에 맺어, 양도 기한은 계약일부터 센 개월 수가 아니라 나목의 넷째 요건 단서가 정한 절대기한(${deadline})입니다.`,
        );
      }
      basis.push(clause ? `${clause} ${b === "na" ? "나목" : "다목"}` : SURCHARGE_TRANSITION.BASIS);
    } else {
      sentences.push(`보유기간 2년 이상인 주택을 ${SURCHARGE_TRANSITION.DEADLINE}까지 양도해 한시 유예됩니다.`);
      basis.push(clause ? transitionItemCitation(clause, "가목", ymd(transferDate)) : SURCHARGE_TRANSITION.BASIS_A);
    }
    sentences.push("중과 대상이지만 한시 유예 기간이라 다주택 중과를 적용하지 않습니다.");
    verdict = "한시 유예";
  } else if (ymd(transferDate) >= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start) {
    sentences.push("다주택 중과 한시 유예(보유기간 2년 이상 · 2026-05-09까지 양도 또는 그날까지의 계약·허가 신청)에 해당하지 않습니다.");
    // MHS2612-MS-39 — 성립 경로와 같은 호 선택(세대의 주택·권리 수). 이 분기는 중과 대상(effectiveHouseCount ≥ 2)이다.
    const clause = surchargeTransitionClause(headline.effectiveHouseCount, headline.countedRightCount ?? 0);
    basis.push(
      ...(ymd(transferDate) >= SURCHARGE_TRANSITION.ITEMS_FROM ? [`${clause} 가목`, `${clause} 나·다목`] : [clause]),
    );
    verdict = "해당 없음";
  } else {
    verdict = "해당 없음";
  }
  if (headline.rateSurchargeStatutoryExcluded) {
    // MHS2612-MS-20 (O-37) — 블록 모델 입력(취득일 = 완공일)에서 아래 「양도 주택을 …취득해」가 입력한 취득일과 달라 보이지 않게 판정일을 먼저 밝힌다.
    if (headline.crisisAcquisition?.kind === "original_member_house") {
      sentences.push(`주택을 출자한 원조합원 주택이라 헐기 전 종전주택 취득일(${headline.crisisAcquisition.date})로 보았습니다.`);
    } else if (headline.crisisAcquisition?.kind === "self_rebuild_house") {
      // SR1225-144 (결정 Q-52) — 자가 재건축도 헐기 전 종전주택 취득일로 판정한다
      sentences.push(`헐고 다시 지은 주택이라 헐기 전 종전주택 취득일(${headline.crisisAcquisition.date})로 보았습니다.`);
    }
    sentences.push(
      `양도 주택을 ${CRISIS_ACQ_EXCLUSION_WINDOW.start}부터 ${CRISIS_ACQ_EXCLUSION_WINDOW.end}까지 취득해 다주택 중과세율 대신 기본세율을 적용합니다. ` +
        "중과 대상이라는 판정은 그대로라 장기보유특별공제 배제 여부는 따로 판단합니다.",
    );
    verdict = headline.isSurchargeSuspended ? verdict : "취득 시기 특례 — 세율 가산 없음";
    // MHS2612-C37 — 위기 취득 특례 근거는 법령 배지(basis)가 아니라 출처(sources)로 싣는다(부칙은 조문 API 대상이 아니다).
    sources.push(CRISIS_ACQ_SOURCES.ADDENDUM, CRISIS_ACQ_SOURCES.RULING);
  }
  // 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) — 창 안 취득인데 경위가 세율 배제를 막았다. 한시 유예 중이면 세액에 닿지 않아 적지 않는다.
  if (headline.crisisOriginBar && !headline.isSurchargeSuspended) {
    sentences.push(crisisOriginNotice(headline.crisisOriginBar));
    verdict = "취득 시기 특례 적용 제외";
    sources.push(...crisisOriginSources(headline.crisisOriginBar.kind));
  }
  if (sentences.length === 0) return null;
  return { id: "suspension", title: "한시 유예·취득 시기 특례", verdict, sentences, houseNotes: [], basis, sources };
}

function conclusionStep(headline: MultiHouseSurchargeResult, transferDate: Date, rateFacts: SurchargeRateFacts | undefined): Omit<NarrativeStep, "decisive"> {
  const type = headline.surchargeType;
  // 위기 취득 특례는 `surchargeApplicable`을 끄지만 중과 유형은 남긴다 — 「중과 없음」보다 먼저 가린다.
  const noSurcharge = type === "none" || headline.isSurchargeSuspended || (!headline.surchargeApplicable && !headline.rateSurchargeStatutoryExcluded);
  const label = type === "multi_house_3plus" ? "3주택 이상" : "2주택";
  // MHS2612-MS-28 — 미등기는 엔진 T-1이 중과·단기 비교 전에 70%로 끝낸다. verdict는 기존 첫 분기와 같은 술어(noSurcharge)로 가른다 — 12의2로 배제된 주택을 「중과 대상」이라 하지 않는다.
  if (rateFacts?.isUnregistered) {
    const unregistered = `미등기양도자산이라 양도소득 과세표준의 70%(${TRANSFER.UNREGISTERED_SURCHARGE})로 계산`;
    return noSurcharge
      ? {
          id: "conclusion",
          title: "결론",
          verdict: "중과 없음 — 미등기 70%",
          sentences: [headline.isSurchargeSuspended ? "한시 유예로 다주택 중과를 적용하지 않습니다." : "다주택 중과를 적용하지 않습니다.", `${unregistered}합니다.`],
          houseNotes: [],
          basis: [TRANSFER.UNREGISTERED_SURCHARGE],
          sources: [],
        }
      : {
          id: "conclusion",
          title: "결론",
          verdict: `${label} 중과 대상 — 미등기 70% 단일세율`,
          sentences: [`${unregistered}하고 다주택 가산세율(${MULTI_HOUSE.SURCHARGE_RATE})과 비교하지 않습니다.`],
          houseNotes: [],
          basis: [TRANSFER.UNREGISTERED_SURCHARGE],
          sources: [],
        };
  }
  // MHS2612-MS-28 — 단기 보유 비교 한 문장(카드 단기 줄과 같은 문자열). 판정 결론(verdict)은 바꾸지 않는다.
  const shortTermNote = rateFacts ? shortTermRateNote(rateFacts) : null;
  const shortTermSentence = shortTermNote === null ? [] : [shortTermNote];
  const noteBasis = shortTermNote === null ? [] : [rateFacts?.isRateSurchargeApplied ? rateFacts.compareCitation : TRANSFER.HIGHER_TAX_RULE];
  if (noSurcharge) {
    return {
      id: "conclusion",
      title: "결론",
      verdict: "중과 없음",
      sentences: [headline.isSurchargeSuspended ? "한시 유예로 다주택 중과를 적용하지 않습니다." : "다주택 중과를 적용하지 않습니다.", ...shortTermSentence],
      houseNotes: [],
      basis: noteBasis,
      sources: [],
    };
  }
  if (headline.rateSurchargeStatutoryExcluded) {
    return {
      id: "conclusion",
      title: "결론",
      verdict: `${label} 중과 ${RATE_SURCHARGE_EXCLUDED_SUFFIX}`, // MHS2612-MS-30
      sentences: [`${label} 중과 대상이지만 취득 시기 특례로 세율은 기본세율을 적용합니다.`, ...shortTermSentence],
      houseNotes: [],
      basis: [MULTI_HOUSE.SURCHARGE_RATE, ...noteBasis],
      sources: [],
    };
  }
  const addon = resolveSurchargeAddonRate(transferDate, type, rateFacts?.reliefHouse);
  const reliefSentence = rateFacts?.reliefHouse ? surchargeReliefSentence(rateFacts.reliefHouse, transferDate, type) : null;
  const addonText = addon === null ? "" : `(기본세율 +${Math.round(addon * 100)}%p)`;
  return {
    id: "conclusion",
    title: "결론",
    verdict: `${label} 중과${addonText}`,
    sentences: [`${label} 중과${addonText}를 적용합니다.`, ...(reliefSentence ? [reliefSentence] : []), ...shortTermSentence],
    houseNotes: [],
    basis: [MULTI_HOUSE.SURCHARGE_RATE, ...(reliefSentence ? [TRANSFER_AMENDMENT_2027.SURCHARGE_RELIEF] : []), ...noteBasis],
    // SR1225-123 — 2026년 소급분의 부칙 §14②는 조문 팝업이 열 수 없어 출처(일반 텍스트)로 싣는다(PB-5)
    sources: reliefSentence && isRetroSurchargeReliefPeriod(transferDate) ? [TRANSFER_AMENDMENT_2027.SURCHARGE_RELIEF_RETRO] : [],
  };
}

/**
 * 설명문 사실 묶음(00-main S-14) — `buildSurchargeNarrative`·`buildNarrativeSteps`의 마지막 인자. 헤드라인 결과만으로 알 수 없는 사실을 싣는다.
 * 뒤 PR은 위치 인자를 쌓지 않고 이 객체에 필드를 더한다.
 */
export interface SurchargeNarrativeFacts {
  /** MHS2612-MS-02 — 이월과세가 적용되면(증여자 취득일 기산) 갈리는 결정 단계. 있으면 그 단계 문장 끝에 확인 필요 참조 한 문장을 붙인다. */
  carryoverCounterfactualStage?: DecisionStage;
  /** MHS2612-MS-28 — 세율 영향 사실 묶음(미등기·단기 보유 비교). 카드(`rateImpact`)와 같은 묶음이다. 없으면 새 문장을 내지 않는다. */
  rateFacts?: SurchargeRateFacts;
  /** MHS2612-MS-54 — 나목 유예 문장이 읽는 매매계약 체결일(`gracePeriod.contractDate`). 2026-05-10 이후면 절대기한 문장을 더한다. */
  graceContractDate?: Date;
}

const CARRYOVER_COUNTERFACTUAL_SENTENCE = "이월과세가 적용되면 달라질 수 있습니다 — 보유기간을 증여자 취득일부터 센 결론은 「확인 필요」에 적었습니다.";

export function buildNarrativeSteps(
  headline: MultiHouseSurchargeResult,
  stage: DecisionStage,
  selling: HouseInfo | undefined,
  transferDate: Date,
  rules: HouseCountExclusionRules,
  /** MHS2612-MS-43 — `oneHouseholdCounterfactual`은 필수 키(값은 undefined 가능): 빠뜨리면 컴파일 오류. 이 파일은 엔진을 다시 돌리지 않고 결과만 읽는다. */
  facts: SurchargeNarrativeFacts & { oneHouseholdCounterfactual: MultiHouseSurchargeResult | undefined },
): SurchargeNarrative {
  const checks: string[] = [];
  const drafts: Array<Omit<NarrativeStep, "decisive">> = [regulatedStep(headline, selling, transferDate, checks)];
  if (selling) drafts.push(criteriaStep(selling, rules, checks, headline.lowPriceSelfBasis));
  drafts.push(countStep(headline));
  if (REACHED_EXCLUSION.has(stage)) {
    drafts.push(exclusionStep(headline, stage, facts.oneHouseholdCounterfactual));
    const s = stage === "only_one_remaining" || stage === "excluded" ? null : suspensionStep(headline, transferDate, facts.graceContractDate);
    if (s) drafts.push(s);
  }
  // MHS2612-MS-02 — 반사실이 갈린 단계(한시 유예 → 유예 단계, 그 밖의 배제 → 배제 단계)의 끝에 확인 필요 참조 한 문장.
  if (facts.carryoverCounterfactualStage !== undefined && facts.carryoverCounterfactualStage !== stage) {
    drafts.find((d) => d.id === (facts.carryoverCounterfactualStage === "suspended" ? "suspension" : "exclusion"))?.sentences.push(CARRYOVER_COUNTERFACTUAL_SENTENCE);
  }
  drafts.push(conclusionStep(headline, transferDate, facts.rateFacts));
  // 코드 없음 경고는 ①이 풀어 쓴 확인 필요로 대신한다(같은 사실 — 내부 필드명이 화면에 나가지 않게).
  checks.push(...headline.warnings.filter((w) => !(w === REGION_CODE_MISSING_WARNING && !selling?.regionCode)));
  const decisive = DECISIVE_STEP[stage];
  return { stage, steps: drafts.map((d) => ({ ...d, decisive: d.id === decisive })), checks };
}
