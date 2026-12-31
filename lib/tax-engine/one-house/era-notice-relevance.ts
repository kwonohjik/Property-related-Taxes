/**
 * 판정 메뉴 「판정하지 않은 부분」 고지의 **결론 가름 게이트**(`EraNoticeRelevance`) 조립 — `transfer-tax-exemption.ts`
 * 800줄 정책 분리. 로직은 그대로 옮겼다(동작 변경 없음).
 *
 * 각 게이트는 모르는 사실을 바꾼 **반사실 판정**이 현재 판정과 다를 때만 참이다. 반사실 결론 키(`verdictKey`)와 본체 판정
 * (`checkExemptionCore`)는 순환 import를 피하려고 호출부가 콜백으로 넘긴다.
 */
import { differenceInMonths, subYears } from "../utc-date";
import type { OneHouseSpecialRulesData } from "../schemas/rate-table.schema";
import { describeOneHouseHoldingRequirement } from "../transfer-tax-exemption-holding";
import type { EraNoticeRelevance } from "./era-undetermined";
import { RENTAL_4HO_REASON, RENTAL_4HO_REGISTRATION_DEADLINE } from "./rental-registration-4ho";
import type { GiftHouseholdBasis } from "./gift-household-basis";
import { giftHouseholdFactDecides, giftPriorResidenceDecides } from "./gift-household-notice";
import { meetsTable2ResidenceRequirement } from "../transfer-tax-exemption-residence-waivers";
import { resolveExemptionRequirementResidenceMonths, resolveTable2SubjectBaseResidenceMonths } from "./residence-months";
import { calculateHoldingPeriod } from "../tax-utils";
import { selfRebuildAggregation } from "./self-rebuild-aggregation";
import { withUnconfirmedFactsFavorable } from "./rural-return-to-farm-facts";
import { counterfactualVerdictDiffers, withMoveInWithinYear, withNotBothRegulated } from "./temp-two-house-counterfactual";
import { withDisposalDelayByThatMethod } from "./temp-two-house-counterfactual";
import type { OneHouseCoreVerdict, OneHouseJudgeInput } from "./types";

/** 거주 요건을 채운 반사실 판정에 넣는 거주 개월 — 어떤 거주요건(2년·신도시 2년)도 넘는 값이다. */
const RESIDENCE_COUNTERFACTUAL_MONTHS = 1200;

/**
 * 거주기간 요건이 비과세 **결론을 가르는가** (S07-10) — 판정 보류 고지 게이트.
 *
 * 거주 개월만 채워 `checkExemptionCore`(본체 판정)를 다시 돌려 비과세·부분과세가 되면 거주가 결론을 가른다. 3주택·특례 없는
 * 2주택·§155① 처분기한 경과처럼 거주와 무관한 사유로 과세가 정해졌으면 채워도 과세라 가르지 않는다. 결론을 따로 쓰지 않는다.
 *
 * - §89② 배제가 확정이면 본체 판정과 무관하게 과세라 가르지 않는다.
 * - 보유도 모자란 1주택(PD-15)은 거주를 채워도 아직 과세지만 둘 다 시간이 해소하므로 고지를 유지한다.
 */
function residenceDecidesConclusion(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
  article89Excluded: boolean,
  core: (input: OneHouseJudgeInput) => OneHouseCoreVerdict,
): boolean {
  if (article89Excluded) return false;
  const withResidence = core({ ...input, residencePeriodMonths: RESIDENCE_COUNTERFACTUAL_MONTHS });
  if (withResidence.isExempt || withResidence.isPartialExempt) return true;
  const holding = describeOneHouseHoldingRequirement(input, oneHouseRules.one_house_exemption);
  return input.householdHousingCount === 1 && !holding.met && !holding.provisoWaives;
}

/**
 * 삭제 전 §154①4호가 성립한다고 채운 단서 입력 — 미선택 고지 게이트(`rental4hoDecides`)의 반사실 입력.
 * 두 신청일 = min(2019-12-16, 양도일) · 신청 당시 조정대상지역 1주택 · 자동말소. 일반 경로와 겸용 경로가 같은 값을 쓴다.
 */
export function rental4hoFavorableProviso(transferDate: Date): NonNullable<OneHouseJudgeInput["oneHouseExemptionProviso"]> {
  const applied = new Date(Math.min(RENTAL_4HO_REGISTRATION_DEADLINE.getTime(), transferDate.getTime()));
  return {
    reason: RENTAL_4HO_REASON,
    rentalRegistration4ho: {
      businessRegistrationApplicationDate: applied,
      rentalRegistrationApplicationDate: applied,
      regulatedOneHouseAtApplication: true,
      statusAtTransfer: "auto_cancelled",
    },
  };
}

/**
 * 주소가 없으면 「취득 당시 조정」은 폼이 넘긴 값이라 기준일을 바꿔도 따라 움직이지 않는다 — 다른 값인 경우도 함께 본다.
 */
function regulatedReadings(input: OneHouseJudgeInput): OneHouseJudgeInput[] {
  return input.regionCode ? [input] : [input, { ...input, wasRegulatedAtAcquisition: !input.wasRegulatedAtAcquisition }];
}

export function buildEraNoticeRelevance(ctx: {
  input: OneHouseJudgeInput;
  oneHouseRules: OneHouseSpecialRulesData;
  /** §89② 배제 확정 여부 — 확정이면 본체 판정과 무관하게 과세라 반사실 게이트는 거짓이다. */
  article89Excluded: boolean;
  settled: boolean;
  /** 현재 판정(§89② 배제 반영 후). */
  verdict: OneHouseCoreVerdict;
  /**
   * 반사실 입력의 결론 키(`isExempt|isPartialExempt`) — 전체 판정(`checkExemption`)과 같은 값이지만 고지 술어를 다시 부르지 않는다
   * (D-01 — 전체 판정을 넘기면 남은 미선언 축마다 재귀해 계승급 비용이었다).
   */
  verdictKey: (input: OneHouseJudgeInput) => string;
  /** `checkExemptionCore`(본체 판정). */
  core: (input: OneHouseJudgeInput) => OneHouseCoreVerdict;
}): EraNoticeRelevance {
  const { input, oneHouseRules, article89Excluded, settled, verdict, verdictKey, core } = ctx;
  return {
    // 거주기간 요건 고지(`154-1-residence-deadline-unavailable` · `154-1-capital-newtown-location-unverified`)는 그 요건이
    // 결론을 가를 때만 낸다(S07-10). 판정은 엔진 본체(`checkExemptionCore`) 그대로다 — 거주 개월만 채워 다시 돌린다.
    residenceDecides: () => residenceDecidesConclusion(input, oneHouseRules, article89Excluded, core),
    // §154⑤ 단서 처분 이력 미답(결정 #36) — 「없음」으로 답한 본체 판정이 비과세·부분 비과세일 때만 확인 필요(채우면 고지가 없어 재귀 없음).
    finalHouseRestartNone: () => {
      if (article89Excluded) return false;
      const r = core({ ...input, finalOneHouseRestart: { hadOtherHouseDisposal: false, disposals: [] } });
      return r.isExempt || r.isPartialExempt;
    },
    // 결정 #33·#34·#38 — 증여받은 주택의 세대 사실을 바꾼 반사실 판정이 현재 판정과 다를 때만 확인 필요를 낸다.
    //   반사실 판정은 결론 키(`verdictKey`)만 계산하므로 고지 게이트를 다시 부르지 않는다(D-01).
    giftHouseholdDecides: () => {
      const g = input.giftHouseholdBasis;
      const verdictOf = (basis: GiftHouseholdBasis) => verdictKey({ ...input, giftHouseholdBasis: basis });
      if (!g) {
        // 일반 증여 화면(세대 사실·증여자 취득일 미입력) — 통산 성립 가정으로 다시 판정할 사실이 없다. 증여로 취득한 주택이
        // 비과세가 아닐 때만 알린다(비과세면 통산이 결론을 바꾸지 못한다 — 통산은 혜택을 늘리는 방향으로만 작용한다).
        if (input.acquisitionCause !== "gift") return false;
        // 토지만 출자한 원조합원 완공APT — 보유 기산일이 사용승인일로 정해져(`exemptionHoldingStartDate` · G3-4) 증여받은 토지에는
        //   통산할 세대의 주택 보유가 없다. 세대 사실이 결론을 가르지 않으므로 알리지 않는다(계획서 redev-apt-gift-household-fact Q-4 a).
        if (input.exemptionHoldingStartDate) return false;
        // 재개발 승계조합원 증여 승계 — 증여자와 같은 세대가 아니거나 증여자가 주택을 출자한 원조합원이 아니라고 답했으면 통산할 세대의
        //   주택 보유가 없다(계획서 redev-successor-gift-holding D-6).
        if (input.redevSuccessorGift?.declinedConsolidation) return false;
        if (settled || article89Excluded) return false;
        // I-26 — 세대 사실이 없어 통산할 날짜도 모른다. 가장 유리한 통산(증여자가 양도일 20년 전 취득 · 그때부터 같은 세대로 거주)으로 다시 판정해도
        //   결론이 같으면 다른 사유로 과세가 정해진 것이다 — 「같은 세대였다면 결론이 달라질 수 있다」고 말하지 않는다. 판정 모양은 엔진 통산 경로 그대로다.
        const earliest = subYears(input.transferDate, 20);
        const best: GiftHouseholdBasis = {
          giftDate: input.acquisitionDate,
          donorAcquisitionDate: earliest,
          continuousSameHousehold: true,
          householdHoldingStartDate: earliest,
          priorHouseholdResidenceMonths: Math.max(0, differenceInMonths(input.acquisitionDate, earliest)),
        };
        return verdictKey({ ...input, giftHouseholdBasis: best }) !== `${verdict.isExempt}|${verdict.isPartialExempt}`;
      }
      return giftHouseholdFactDecides(g, `${verdict.isExempt}|${verdict.isPartialExempt}`, verdictOf);
    },
    // 결정 #38-7 — 증여 전 동일세대 거주 개월. 통산 성립 입력에서만 의미가 있다 — 개월을 바꾼 반사실 판정이 현재 판정과 다를 때만 확인 필요.
    giftPriorResidenceDecides: () => {
      const g = input.giftHouseholdBasis;
      if (!g || article89Excluded) return false;
      // 재개발 승계조합원 — 증여 전 거주는 종전주택 거주 칸(사전-2020-법령해석재산-0691)이 받는다(계획서 redev-successor-gift-holding Q-2 a).
      if (input.redevSuccessorGift) return false;
      return giftPriorResidenceDecides(g, `${verdict.isExempt}|${verdict.isPartialExempt}`, (basis) =>
        verdictKey({ ...input, giftHouseholdBasis: basis }),
      );
    },
    // §154①2호 가목 괄호 「사업인정 고시일 전 취득」 — 고시일이 비어 있어 단서를 적용하지 않았다. 고시일을 취득 뒤/앞으로 가정한
    // 두 판정이 다를 때만 확인 필요를 낸다(S02-2). 두 판정은 결론 키(`verdictKey`)만 계산한다(D-01).
    expropriationNoticeDate: () => {
      const p = input.oneHouseExemptionProviso;
      if (!p) return false;
      const verdictIf = (businessApprovalDate: Date) => verdictKey({ ...input, oneHouseExemptionProviso: { ...p, businessApprovalDate } });
      return verdictIf(new Date(input.acquisitionDate.getTime() + 86_400_000)) !== verdictIf(input.acquisitionDate);
    },
    // 삭제 전 §154①4호(1주택 밖 맥락) — 4호가 성립한다고 채운 본체 판정이 비과세·부분과세일 때만 고지한다. 채운 입력은 `applies`라 고지가 생기지 않는다.
    rental4hoDecides: () => {
      if (article89Excluded) return false;
      const v = core({ ...input, oneHouseExemptionProviso: rental4hoFavorableProviso(input.transferDate) });
      return v.isExempt || v.isPartialExempt;
    },
    // 귀농주택 ⑩4호·⑪·귀농 전 취득 「모름」·미응답(결정 #44) — 그 사실만 유리하게 채운 본체 판정이 비과세일 때만 확인 필요를 낸다.
    ruralFarmFactsDecide: () => {
      if (!input.ruralHouse || article89Excluded) return false;
      const v = core({ ...input, ruralHouse: withUnconfirmedFactsFavorable(input.ruralHouse) });
      return v.isExempt || v.isPartialExempt;
    },
    // 조특법 §71의2① 인구감소지역주택 후보(모름·해석 미확보로 불성립) — 그 후보를 소유주택에서 뺀 본체 판정이 비과세일 때만 확인 필요를 낸다(결정 #42).
    popDeclineDecides: () => {
      if (!input.popDecline71_2Unconfirmed || article89Excluded) return false;
      const v = core({ ...input, householdHousingCount: Math.max(input.householdHousingCount - 1, 0) });
      return v.isExempt || v.isPartialExempt;
    },
    // 신규 주택 취득 경위 「모름」·미입력·3년 경과 예외 미선언(결정 #43) — 경위를 일반 취득으로 채운 본체 판정이 비과세일 때만 확인 필요를 낸다.
    newHouseOriginDecides: () => {
      const tth = input.temporaryTwoHouse;
      if (!tth?.newHouseOrigin || article89Excluded) return false;
      const v = core({ ...input, temporaryTwoHouse: { ...tth, newHouseOrigin: { kind: "general" } } });
      return v.isExempt || v.isPartialExempt;
    },
    // §155①2호 조정 여부·가목 전입일 고지(#30·#32) — 모르는 사실을 유리하게 읽은 반사실 판정이 비과세·부분과세 결론을 바꿀 때만.
    regulatedReadingDecides: () =>
      counterfactualVerdictDiffers(input, core, article89Excluded, withNotBothRegulated),
    moveInDecides: () =>
      counterfactualVerdictDiffers(input, core, article89Excluded, withMoveInWithinYear),
    // §155⑱ 「그 방법으로 양도」 미확인(S15-14) — 방법을 확인했다고 읽은 반사실 판정이 결론을 바꿀 때만(리뷰 J-6).
    disposalMethodDecides: () =>
      counterfactualVerdictDiffers(input, core, article89Excluded, withDisposalDelayByThatMethod),
    // §154⑧1호 멸실일 미입력 — 가장 이른 날(헐기 전 취득일)과 가장 늦은 날(새 주택 취득일)을 채운 반사실. 보유·거주가 그 사이에서 단조라 두 끝만 본다.
    //   고가주택은 통산 거주가 표2 대상(거주 2년)을 가를 수 있어 결론 키가 같아도 함께 본다.
    selfRebuildDemolitionDecides: () => {
      const f = input.selfRebuiltHouse;
      if (!f || article89Excluded || f.previousAcquisitionDate > input.acquisitionDate) return false;
      const table2 = (i: OneHouseJudgeInput) =>
        meetsTable2ResidenceRequirement(i, Math.floor(resolveExemptionRequirementResidenceMonths(i) / 12));
      return [f.previousAcquisitionDate, input.acquisitionDate]
        .flatMap((demolitionDate) => regulatedReadings({ ...input, selfRebuiltHouse: { ...f, demolitionDate } }))
        .some((i) => {
          const v = core(i);
          if (v.isExempt !== verdict.isExempt || v.isPartialExempt !== verdict.isPartialExempt) return true;
          return v.isPartialExempt && table2(i) !== table2(input);
        });
    },
    // §154⑧1호 원조합원 — 헐린 주택 거주를 표2 대상 판정에도 더하면 대상이 되는 고가주택(새 주택 보유 3년 이상이어야 표2가 선다).
    memberRebuildTable2Decides: () => {
      const a = selfRebuildAggregation(input);
      if (!input.selfRebuiltHouse?.originalMember || !a || article89Excluded || !verdict.isPartialExempt) return false;
      if (calculateHoldingPeriod(input.acquisitionDate, input.transferDate).years < 3) return false;
      const own = resolveTable2SubjectBaseResidenceMonths(input);
      return (
        !meetsTable2ResidenceRequirement(input, Math.floor(own / 12)) &&
        meetsTable2ResidenceRequirement(input, Math.floor((own + a.residenceMonths) / 12))
      );
    },
    // §154⑧1호 원조합원 늘어난 부수토지(재산세과-3271) — 새 주택 취득일부터 세면 보유요건이 서지 않는가. §154① 단서가 보유 제한을 풀면 아니다.
    memberRebuildIncreasedLandDecides: () => {
      if (!input.selfRebuiltHouse?.originalMember || !selfRebuildAggregation(input) || article89Excluded) return false;
      if (!verdict.isExempt && !verdict.isPartialExempt) return false;
      const holding = describeOneHouseHoldingRequirement(input, oneHouseRules.one_house_exemption);
      return (
        !holding.provisoWaives && holding.met &&
        !describeOneHouseHoldingRequirement({ ...input, selfRebuiltHouse: undefined }, oneHouseRules.one_house_exemption).met
      );
    },
    // §154⑧1호 거주요건 기준일 — 새 주택 취득일로 읽은 반사실의 결론이 다를 때만.
    selfRebuildReferenceDateDecides: () => {
      const f = input.selfRebuiltHouse;
      if (!f || article89Excluded || !selfRebuildAggregation(input)) return false;
      return regulatedReadings({ ...input, selfRebuiltHouse: { ...f, referenceDateReading: "rebuilt" } }).some((i) => {
        const v = core(i);
        return v.isExempt !== verdict.isExempt || v.isPartialExempt !== verdict.isPartialExempt;
      });
    },
    // I-31 — ⑧2호 「3년」 기산(취득일 vs 비거주 기간) 두 독법이 갈리는 입력에서만 통산 불성립 반사실 1회.
    nonResidentThreeYearReadingDecides: () => {
      const p = input.nonResidentHoldingPeriod;
      if (!p || article89Excluded) return false;
      const v = core({ ...input, nonResidentHoldingPeriod: { ...p, residedAtConversion: false } });
      return `${v.isExempt}|${v.isPartialExempt}` !== `${verdict.isExempt}|${verdict.isPartialExempt}`;
    },
    // 집행기준 89-154-24 통산 ↔ §154⑤ 단서 문언 — 주택 외 용도 기간의 시작을 취득일로 당겨 「다시 주택이 된 날부터」로 센 반사실이 결론을 바꿀 때만.
    nonHousingUseReadingDecides: () => {
      const p = input.nonHousingUsePeriod;
      if (!p || article89Excluded) return false;
      // 「다시 주택이 된 날부터」 = 시작을 어떤 기산일보다 앞으로 둔다(엔진이 기산일로 자른다 — 동일세대 통산은 취득일 전이 기산일이다).
      const v = core({ ...input, nonHousingUsePeriod: { ...p, startDate: new Date(0) } });
      return `${v.isExempt}|${v.isPartialExempt}` !== `${verdict.isExempt}|${verdict.isPartialExempt}`;
    },
    // Q-6 — 취득일 전 사용분을 빼지 않은 반사실.
    nonHousingUsePreAcquisitionDecides: () => {
      const p = input.nonHousingUsePeriod;
      if (!p || article89Excluded) return false;
      const v = core({ ...input, nonHousingUsePeriod: { ...p, startDate: input.acquisitionDate } });
      return `${v.isExempt}|${v.isPartialExempt}` !== `${verdict.isExempt}|${verdict.isPartialExempt}`;
    },
    // I-25 — 거주 구간을 날수로 이어 붙인 개월로 본체 판정 1회. 과세 → 비과세·부분과세 방향만(Q-26).
    residenceConsolidationDecides: (months) => {
      if (article89Excluded || verdict.isExempt || verdict.isPartialExempt) return false;
      const v = core({ ...input, residencePeriodMonths: months });
      return v.isExempt || v.isPartialExempt;
    },
    // D-68 — §155① 축 고지(⑯ 통합특별시·군위 · J-3)는 두 갈래 본체 판정의 결론이 다를 때만.
    // I-26 — 공휴일 표 한계: 기한을 지킨 쪽·넘긴 쪽으로 양도일을 옮긴 반사실의 결론 키가 다를 때만. 기한이 §89② 배제를 가르기도 해
    //   (권리 3년) 배제 확정으로 일찍 거르지 않고 전체 판정 키(`verdictKey`)로 본다. §155① 조정 여부를 모르면 비조정 독법에서도 본다(두 독법의
    //   말일이 모두 후보 — S07-9). 양도일을 옮기면 보유 개월도 바뀌지만 그 차이는 공휴일 연휴 일수 안이다.
    holidayDeadlineDecides: (dates) => {
      const readings = [input, withNotBothRegulated(input)].filter((v): v is OneHouseJudgeInput => v !== undefined);
      return readings.some((v) => {
        const base = verdictKey(v);
        return dates.some((d) => verdictKey({ ...v, transferDate: d }) !== base);
      });
    },
    temporaryTwoHouseVariantsDecide: (a, b) => {
      if (article89Excluded) return false;
      const key = (tt: typeof a) => {
        const v = core({ ...input, temporaryTwoHouse: tt });
        return `${v.isExempt}|${v.isPartialExempt}`;
      };
      return key(a) !== key(b);
    },
  };
}
