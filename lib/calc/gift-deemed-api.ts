/**
 * 증여로 보는 경우 — 폼 → 엔진 입력 변환 + 증여세 마법사 prefill 어댑터 (④ 동기화).
 */
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";
import type { ContributionParty } from "@/lib/tax-engine/gift-deemed/types";
import type { MergerShareholders } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { resolveFreeLoanRate } from "@/lib/tax-engine/data/gift-deemed-rates";
import { applyRateFraction } from "@/lib/tax-engine/tax-utils";
import {
  bondInterestLoss,
  computeExcessRatio,
  applyExcessRatio,
  PV_FACTOR_SCALE,
} from "@/lib/tax-engine/gift-deemed/convertible-bond-helpers";
import {
  type DeemedFormState,
} from "@/components/calc/deemed-gift/shared";

/** 폼 상태 → 와이어 입력 (단건 의제 + 증자 cap-table은 캐스트 — route가 Zod 재검증 후 dispatch) */
import { buildPhase3DeemedInput } from "./gift-deemed-api-phase3";
import { commonForProfitDoneeGateApplies } from "@/lib/tax-engine/gift-deemed/taxpayer-gate";
import { capitalBranchNeedsRelatedParty } from "@/lib/tax-engine/gift-deemed/capital-helpers";
import { sameClauseGainsFor, rowPriorSameClauseGain, sameClauseFields } from "./gift-deemed-43-2";


/** 영 §27② 여러 명이 함께 무상사용 — free_use·토글 ON일 때만. ⑧ `validateDeemedInput`이 같은 조건으로 값을 검사한다 */
export function freeJointUse(form: DeemedFormState) {
  if (form.freeSubType !== "free_use" || !form.freeJointOn) return undefined;
  return form.freeJointBasis === "area"
    ? { basis: "area" as const, ownArea: parseDecimal(form.freeJointOwnArea), totalArea: parseDecimal(form.freeJointTotalArea) }
    : { basis: "equal" as const, ownCount: parseAmount(form.freeJointOwnCount), userCount: parseAmount(form.freeJointUserCount) };
}

/** 폼 상태 → 와이어 입력 (단건 의제 + 증자 cap-table은 캐스트 — route가 Zod 재검증 후 dispatch) */
/**
 * 합병이 주주 매트릭스 모드인가 — 매트릭스 토글은 주식 교부 화면에만 있다. 켠 뒤 「주식 외 재산 교부」로
 * 바꾸면 값이 남으므로 `mrgUseShareholders`만 보면 안 된다(단일 모드 토글·입력이 숨는다).
 */
export function isMergerMatrixMode(form: DeemedFormState): boolean {
  return form.mrgCaseType !== "non_stock" && form.mrgUseShareholders;
}

/** 단일 모드 합병 의제배당 과세금액 — 빈 칸·0은 싣지 않는다 */
function mergerDeemedDividend(form: DeemedFormState): { deemedDividendAmount?: number } {
  const v = parseAmount(form.mrgDeemedDividend ?? "");
  return v > 0 && !isMergerMatrixMode(form) ? { deemedDividendAmount: v } : {};
}

/**
 * 합병 §38 주주 매트릭스 — 폼 행 → 엔진 `MergerShareholders`. ④와 ⑧(대주주등 판정 불가 차단)이 같이 쓴다.
 * 특수관계인 주식수·1주당 액면가액은 비우면 싣지 않는다(「상증령」§28② 판정 입력 — 0과 미입력을 구별).
 */
export function buildMergerShareholders(form: DeemedFormState): MergerShareholders {
  return {
    overvalued: form.mrgOverShareholders.map((s) => ({
      id: s.name.trim(),
      name: s.name.trim(),
      shares: parseAmount(s.shares),
      // 수증자(과대평가) 행만 — 증여자(과소평가) 행에는 싣지 않는다
      ...(s.isForProfitCorp === true && { isForProfitCorp: true }),
      ...(parseAmount(s.deemedDividend ?? "") > 0 && { deemedDividendAmount: parseAmount(s.deemedDividend ?? "") }),
      priorSameClauseGain: rowPriorSameClauseGain(s.priorSameClauseGain),
      ...(parseAmount(s.relatedShares ?? "") > 0 && { relatedShares: parseAmount(s.relatedShares ?? "") }),
      // 신설합병일 때만 — 토글을 끈 뒤 남은 값이 판정에 새지 않게 한다
      ...(form.mrgIsNewCompanyMerger &&
        parseAmount(s.newCompanyRelatedShares ?? "") > 0 && { newCompanyRelatedShares: parseAmount(s.newCompanyRelatedShares ?? "") }),
    })),
    undervalued: form.mrgUnderShareholders.map((s) => ({
      id: s.name.trim(),
      name: s.name.trim(),
      shares: parseAmount(s.shares),
      ...(parseAmount(s.relatedShares ?? "") > 0 && { relatedShares: parseAmount(s.relatedShares ?? "") }),
    })),
    exchangeRatio: { numer: parseAmount(form.mrgExchangeNumer), denom: parseAmount(form.mrgExchangeDenom) },
    overFaceValuePerShare: parseAmount(form.mrgOverFaceValuePerShare) || undefined,
    underFaceValuePerShare: parseAmount(form.mrgUnderFaceValuePerShare) || undefined,
    ...(form.mrgIsNewCompanyMerger && {
      isNewCompanyMerger: true,
      underExchangeRatio: { numer: parseAmount(form.mrgUnderExchangeNumer), denom: parseAmount(form.mrgUnderExchangeDenom) },
      newCompanyFaceValuePerShare: parseAmount(form.mrgNewCompanyFaceValuePerShare) || undefined,
    }),
  };
}

/**
 * 1-A — 비율 인자 개방. 어느 갈래에 어떤 인자가 필요한지 한 곳에서 정한다.
 *  · 고가(§39①2호) **전 subType**: 가목=§29②3호 다목 · 나목=§29②4호 · 다·라목=§29②5호 —
 *    모두 `relatedAcquiredShares ÷ ratioDenomShares`로 가중한다(종전엔 가목이 빠져 있었다).
 *  · 저가 나목(§39①1호 나목): §29②2호 다목 = 증자후 지분비율 × 특수관계인 실권주수.
 */
function capitalRatioNeeds(direction: "low" | "high", subType: DeemedFormState["ciSubType"]) {
  const isHigh = direction === "high";
  return { needsRatio: isHigh, needsLowDanmok: !isHigh && subType === "no_realloc" };
}

/**
 * ④ 「상증법」§4의2①·③ 공통 축(7-12) — 유형별 case에 흩지 않고 **진입점 한 곳**에서 싣는다.
 *
 * 판정은 폼 유형이 아니라 **실제로 만들어진 페이로드의 type**으로 한다 — `free_loan` 화면은 다건
 * 토글에 따라 `free_loan_aggregated`를 만들고, 두 유형 모두 게이트 대상이다.
 * ⚠️ 켜졌을 때만 싣는다(`true` 또는 부재). 미입력은 「영리법인 아님」이다.
 */
export function buildDeemedGiftInput(form: DeemedFormState): DeemedGiftInput {
  const payload = buildDeemedGiftInputByType(form);
  // ⑤와 **같은 함수**로 거른다 — 토글이 숨은 모드(명부·유형 밖)의 stale 값을 싣지 않는다.
  // 엔진 판정(forProfitDoneeGateApplies)과의 일치는 parity anchor SFW-0이 모드 조합 전부로 고정한다
  // (둘을 AND로 겹치면 도달 가능한 상태에서 구별력이 0이라 뮤테이션이 어느 쪽도 증명하지 못했다 — 7-15 SM9·SM10).
  const withForProfit =
    form.doneeIsForProfitCorp && forProfitDoneeToggleVisible(form)
      ? ({ ...payload, doneeIsForProfitCorp: true } as DeemedGiftInput)
      : payload;
  // §4의2③ — ⑤와 같은 함수로 거른다(명부 모드·법이 배제한 유형의 stale 값 차단). 엔진 판정과의 일치는 ITW-0b
  return form.doneeIncomeTaxed && incomeTaxedToggleVisible(form)
    ? ({ ...withForProfit, doneeIncomeOrCorporateTaxed: true } as DeemedGiftInput)
    : withForProfit;
}

/**
 * ⑤ §4의2③ 토글 노출 — 수증자 1명(한 묶음) 입력(7-16). 엔진 `incomeTaxedDoneeGateApplies`와 같은 판정이며
 * parity는 anchor ITW-0b가 모드 조합별로 고정한다. 명부 모드는 범위 밖(사용자 결정) — 모달이 안내를 보인다.
 */
export function incomeTaxedToggleVisible(form: DeemedFormState): boolean {
  if (forProfitDoneeToggleVisible(form)) return true;
  switch (form.type) {
    case "capital_increase":
    case "convertible_stock":
      return true;
    case "specific_corp":
      return form.scMode !== "roster";
    default:
      return false;
  }
}

/** 명부 모드라 ③ 토글이 없는 폼 — 모달이 「반영되지 않는다」 안내를 보인다(조용히 빠지지 않게) */
export function incomeTaxedRosterNotice(form: DeemedFormState): boolean {
  switch (form.type) {
    case "merger":
      return isMergerMatrixMode(form);
    case "capital_decrease":
      return form.cdMode === "multi";
    case "contribution":
      return form.conCaseType === "high" && form.conParties !== undefined;
    case "specific_corp":
      return form.scMode === "roster";
    case "related_corp":
    case "business_opportunity":
    case "capital_increase_allocation":
      return true;
    default:
      return false;
  }
}

/**
 * ⑤ 공통 토글(§2 9호·§4의2①·③) 노출 — 유형 단위 13종 + 명부형 3종의 **단일 모드**.
 * 폼 모드 플래그로 엔진 `forProfitDoneeGateApplies`(페이로드 모양)와 **같은 판정**을 낸다 — parity는
 * anchor(SFW-0)가 검증 통과 모드 조합 전부로 고정한다. 빈 명부는 ⑧이 막으므로 판정 대상이 아니다.
 */
export function forProfitDoneeToggleVisible(form: DeemedFormState): boolean {
  if (!form.type) return false;
  if (commonForProfitDoneeGateApplies(form.type)) return true;
  switch (form.type) {
    case "merger":
      return !isMergerMatrixMode(form);
    case "capital_decrease":
      return form.cdMode !== "multi";
    case "contribution":
      return form.conCaseType !== "high" || form.conParties === undefined;
    default:
      return false;
  }
}

function buildDeemedGiftInputByType(form: DeemedFormState): DeemedGiftInput {
  // Phase 3 추정·의제는 별도 파일로 분리했다(800줄 정책). 해당 없으면 null.
  const phase3 = buildPhase3DeemedInput(form);
  if (phase3) return phase3;
  switch (form.type) {
    case "trust_benefit":
      return {
        type: "trust_benefit",
        beneficiaryType: form.tbBeneficiaryType,
        trustPropertyValue: parseAmount(form.tbPropertyValue),
        // 확정 시 % → 분수 (10%→{1000,10000}). 미확정이면 undefined → 엔진이 칙§19의2② 3% 적용
        yieldRate: form.tbYieldDetermined
          ? { numer: Math.round(parseDecimal(form.tbYieldRatePct) * 100), denom: 10_000 }
          : undefined,
        withholdingRate: { numer: Math.round(parseDecimal(form.tbWithholdingPct) * 100), denom: 10_000 },
        incomeAnnuityType: form.tbAnnuityType,
        installments: form.tbAnnuityType === "finite" ? Math.round(parseDecimal(form.tbInstallments)) : undefined,
        incomeIntervalYears: form.tbIntervalYears ? parseDecimal(form.tbIntervalYears) : undefined,
        expectedRemainingYears: form.tbExpectedRemainingYears ? parseDecimal(form.tbExpectedRemainingYears) : undefined,
        beneficiaryGender: form.tbBeneficiaryGender || undefined,
        beneficiaryAge: form.tbBeneficiaryAge ? parseDecimal(form.tbBeneficiaryAge) : undefined,
        incomeGiftDate: toOptionalDate(form.tbIncomeGiftDate || undefined),
        principalGiftDate: toOptionalDate(form.tbPrincipalGiftDate || undefined),
        surrenderValue: form.tbSurrenderValue ? parseAmount(form.tbSurrenderValue) : undefined,
        giftTimingType: form.tbGiftTiming,
      };
    case "insurance":
      return {
        type: "insurance",
        caseType: form.insCaseType,
        insuranceProceeds: parseAmount(form.insProceeds),
        totalPremiumPaid: parseAmount(form.insTotalPremium),
        relevantPremium: parseAmount(form.insRelevantPremium),
        isInheritanceInsurance: form.insIsInheritance,
      };
    case "bargain_transfer":
      return {
        type: "bargain_transfer",
        marketValue: parseAmount(form.bargMarketValue),
        transactionPrice: parseAmount(form.bargPrice),
        isRelatedParty: form.bargRelated,
        transactionType: form.bargType,
        hasJustifiableReason: form.bargJustifiable,
        isExcludedTransaction: form.bargExcluded,
        giftDate: toOptionalDate(form.giftDate || undefined),
      };
    case "debt_forgiveness":
      return {
        type: "debt_forgiveness",
        forgivenDebt: parseAmount(form.debtForgiven),
        compensation: parseAmount(form.debtCompensation),
        occurType: form.debtOccurType,
      };
    case "free_realestate":
      return {
        type: "free_realestate",
        subType: form.freeSubType,
        propertyValue: form.freeSubType === "free_use" ? parseAmount(form.freePropertyValue) : undefined,
        loanAmount: form.freeSubType === "collateral" ? parseAmount(form.freeLoanAmount) : undefined,
        actualInterestPaid: parseAmount(form.freeInterest),
        isRelatedParty: form.freeRelated,
        hasJustifiableReason: form.freeJustifiable,
        cohabitsWithOwner: form.freeCohabit,
        jointUse: freeJointUse(form),
        // 다기간(G2/G3) — 토글 ON 시에만 전달(undefined=단일). value=subType별 의미
        periods: form.freePeriods?.map((p) => ({
          startDate: p.startDate,
          propertyValue: form.freeSubType === "free_use" ? parseAmount(p.value) : undefined,
          loanAmount: form.freeSubType === "collateral" ? parseAmount(p.value) : undefined,
          actualInterestPaid: form.freeSubType === "collateral" ? parseAmount(p.interest) : undefined,
        })),
        // 경정청구(G1) — 무상사용(분모 60)·담보(분모 12) 공통 (§79②1호·§81⑤)
        rectification: form.freeRectOn
          ? {
              giftTaxCalculated: parseAmount(form.freeRectTax),
              giftDate: form.freeRectGiftDate,
              terminationDate: form.freeRectTermDate,
            }
          : undefined,
        // 증여일 = 무상사용·담보 이용 개시일 — §37② 적정 이자율·2016.1.1. 개정·영 §27② 시기 판정에 항상 싣는다
        //   (sameClauseFields는 선행 이익이 있을 때만 giftDate를 싣는다)
        giftDate: toOptionalDate(form.giftDate || undefined),
        // §43²·영 §32의4 2호·2의2호 — 기준금액 판정용 1년 이내 선행 이익(다기간이면 첫 기간만)
        ...sameClauseFields(form, "freePriorSameClauseRows"),
      };
    case "free_loan": {
      // §43² 다건 합산 (loanLoans 토글 ON) → free_loan_aggregated 별도 type dispatch
      if (form.loanLoans !== undefined) {
        return {
          type: "free_loan_aggregated",
          loans: form.loanLoans.map((item) => ({
            loanDate: item.loanDate,
            loanAmount: parseAmount(item.amount),
            actualInterestPaid: parseAmount(item.interest),
            appropriateRate: resolveFreeLoanRate(item.loanDate || form.giftDate || "2024-01-01"),
            isRelatedParty: form.loanRelated,
            hasJustifiableReason: form.loanJustifiable,
          })),
        };
      }
      // 단건 + §41의4② 다년(기간 양끝 입력 시만 — date-coerce N/A, 문자열 그대로)
      return {
        type: "free_loan",
        loanAmount: parseAmount(form.loanAmount),
        actualInterestPaid: parseAmount(form.loanInterest),
        appropriateRate: resolveFreeLoanRate(form.giftDate || "2024-01-01"),
        isRelatedParty: form.loanRelated,
        hasJustifiableReason: form.loanJustifiable,
        ...(form.loanStartDate && form.loanEndDate
          ? { loanStartDate: form.loanStartDate, loanEndDate: form.loanEndDate }
          : {}),
      };
    }
    case "merger":
      if (form.mrgCaseType === "non_stock") {
        return {
          type: "merger",
          caseType: "non_stock",
          overvaluedSharePrice: parseAmount(form.mrgOvervaluedPrice),
          majorShares: parseAmount(form.mrgMajorShares),
          faceValue: parseAmount(form.mrgFaceValue),
          // 🔴 IG-014: 라벨이 「합병대가 (액면 미달 시 적용)」이라 대가가 액면 이상인 사용자는 비워 둔다.
          // 0을 그대로 보내면 엔진의 `const consideration = input.mergeConsideration ?? face;`가
          // 0은 nullish가 아니라서 발동하지 않고 `base = Math.min(face, 0) = 0` → 증여이익이
          // 항상 0원이 된다. 같은 파일의 다른 분기 관례(`|| undefined`)를 적용해 `?? face`를 살린다.
          mergeConsideration: parseAmount(form.mrgConsideration) || undefined,
          isRelatedCompany: form.mrgIsRelatedCompany,
          ...mergerDeemedDividend(form),
          ...sameClauseFields(form, "mrgPriorSameClauseRows"),
        };
      }
      {
        const useSh = form.mrgUseShareholders;
        const mergerSh = buildMergerShareholders(form);
        const overSh = mergerSh.overvalued;
        const underSh = mergerSh.undervalued;
        // 매트릭스 모드는 auto 강제(㉮ 단순평균액). preShares는 주주 합으로 도출(단일소스).
        const autoEval = useSh || form.mrgMergedPriceMode === "auto";
        return {
          type: "merger",
          caseType: "stock",
          overvaluedSharePrice: parseAmount(form.mrgOvervaluedPrice),
          preMergerShares: useSh ? overSh.reduce((a, b) => a + b.shares, 0) : parseAmount(form.mrgPreShares),
          exchangedShares: parseAmount(form.mrgExchangedShares),
          majorShares: useSh ? 0 : parseAmount(form.mrgMajorShares),
          mergedPriceMode: autoEval ? "auto" : "direct",
          isRelatedCompany: form.mrgIsRelatedCompany,
          ...mergerDeemedDividend(form),
          ...(autoEval
            ? {
                underSharePrice: parseAmount(form.mrgUnderSharePrice),
                underPreShares: useSh ? underSh.reduce((a, b) => a + b.shares, 0) : parseAmount(form.mrgUnderPreShares),
                postMergerTotalShares: parseAmount(form.mrgPostMergerTotalShares),
                isListed: form.mrgIsListed,
                ...(form.mrgIsListed && { listedPostAvgPrice: parseAmount(form.mrgListedPostAvgPrice) }),
              }
            : { mergedSharePrice: parseAmount(form.mrgMergedPrice) }),
          ...sameClauseFields(form, "mrgPriorSameClauseRows"),
          ...(useSh && {
            shareholders: mergerSh,
          }),
          ...(form.mrgIsSplitMerger && {
            isSplitMerger: true,
            splitValuationMode: form.mrgSplitMode,
            ...(form.mrgSplitMode === "net_asset_ratio" && {
              splitCompanyPreSharePrice: parseAmount(form.mrgSplitPrePrice),
              splitBusinessNetAsset: parseAmount(form.mrgSplitBusinessNetAsset),
              splitCompanyNetAsset: parseAmount(form.mrgSplitCompanyNetAsset),
            }),
          }),
        };
      }
    case "capital_increase": {
      const isHigh = form.ciDirection === "high";
      const { needsRatio, needsLowDanmok } = capitalRatioNeeds(form.ciDirection, form.ciSubType);
      const ciPostDenom = parseAmount(form.ciPostTotalShares);
      return {
        type: "capital_increase",
        // 1-C — 행위시법 판정용(§29③ 시기 게이트). 산식에는 접촉하지 않는다.
        giftDate: toOptionalDate(form.giftDate || undefined),
        direction: form.ciDirection,
        subType: form.ciSubType,
        preIssuePrice: parseAmount(form.ciPrePrice),
        preIssueShares: parseAmount(form.ciPreShares),
        newSharePrice: parseAmount(form.ciNewPrice),
        // §29④ 인수인 매입가 — ⑤와 같은 술어(저가 다목)일 때만. 공란은 보내지 않는다(발행가로 차감 = 종전).
        underwriterAcquisitionPrice:
          !isHigh && form.ciSubType === "third_party" && form.ciUnderwriterPrice.trim() !== ""
            ? parseAmount(form.ciUnderwriterPrice)
            : undefined,
        issuedShares: parseAmount(form.ciIssuedShares),
        forfeitedShares: parseAmount(form.ciForfeitedShares),
        relatedAcquiredShares:
          needsRatio || needsLowDanmok ? parseAmount(form.ciRelatedAcquiredShares) : undefined,
        ratioDenomShares: needsRatio ? parseAmount(form.ciRatioDenomShares) : undefined,
        // 0은 「미입력」과 같게 다룬다 — 엔진이 실제 증가주식수로 되돌아간다.
        equalIssueShares:
          needsLowDanmok && parseAmount(form.ciEqualIssueShares) > 0
            ? parseAmount(form.ciEqualIssueShares)
            : undefined,
        // 분모가 0이면 비율이 성립하지 않으므로 아예 보내지 않는다 — 엔진이 종전 동작으로 되돌아간다.
        postIssueSubscriberRatio:
          needsLowDanmok && ciPostDenom > 0
            ? { numer: parseAmount(form.ciPostHeldShares), denom: ciPostDenom }
            : undefined,
        smallShareholderImputation: !isHigh ? form.ciSmallImputation : undefined,
        // §43²·영 §32의4 4호 — 금액기준(3억)이 있는 나목에서만 보낸다(⑤·⑧과 같은 술어 · #19).
        priorSameClauseGains: sameClauseGainsFor(form, "ciPriorSameClauseRows"),
        isListed: form.ciIsListed,
        listedMarketAvg: form.ciIsListed ? parseAmount(form.ciListedMarketAvg) : undefined,
        allocationMethod: form.ciAllocationMethod,
        // 「상증법」§2 9호·§4의2①·③ — 수증자가 영리법인이면 납세의무자가 아니다
        doneeIsForProfitCorp: form.ciDoneeIsForProfitCorp || undefined,
        // 「상증법」§4의2④ — 법인세가 부과된 영리법인의 «주주등»에는 부과하지 아니한다
        issuerGainCorporateTaxed: form.ciIssuerGainCorporateTaxed || undefined,
        doneeIsShareholderOfIssuer: form.ciDoneeIsShareholderOfIssuer || undefined,
      };
    }
    case "capital_increase_allocation":
      // cap-table은 DeemedGiftInput(단건 엔진) 멤버가 아님 — route가 Zod 재검증 후 별도 dispatch
      return {
        type: "capital_increase_allocation",
        direction: form.ciAllocDirection,
        // #37·#94 — 행위시법 판정 전용(기준일 echo · §29③ 간주모집 시기 게이트). 종전에는 전송하지 않아
        //   cap-table만 2016.2.5. 전 간주모집을 과세했다(단건 경로는 #5에서 이미 판정).
        giftDate: toOptionalDate(form.giftDate || undefined),
        // §39① 괄호 「주권상장법인이」 — 공모 배정 제외 AND 조건. ㉯ 계산에는 쓰이지 않는다(안 C)
        isListed: form.ciAllocIsListed,
        // 「상증법」§4의2④ 요건 ㉠(건 단위). 요건 ㉡은 행의 preShares로 판정하므로 여기 없다.
        issuerGainCorporateTaxed: form.ciAllocIssuerGainCorporateTaxed || undefined,
        preIssuePrice: parseAmount(form.ciAllocPrePrice),
        newSharePrice: parseAmount(form.ciAllocNewPrice),
        shareholders: form.ciAllocRows.map((r) => ({
          id: r.id,
          name: r.name.trim() || undefined,
          preShares: parseAmount(r.preShares),
          entitledShares: parseAmount(r.entitledShares),
          subscribedShares: parseAmount(r.subscribedShares),
          reallocatedShares: parseAmount(r.reallocatedShares) || undefined,
          relatedTo: r.relatedTo.length > 0 ? r.relatedTo : undefined,
          // §43② — 증여자·수증자 쌍별(사용자 결정 2026-12-03). 지금 특수관계로 묶인 주주 몫만, 0·빈 칸은 빼고 보낸다
          //   (관계를 끄거나 행을 지운 뒤 남은 값은 화면에 보이지 않으므로 싣지 않는다 · 구 record엔 필드가 없다 · #19)
          priorSameClauseGainByDonor: priorByRelatedDonor(r, form.ciAllocRows),
          allocationMethod: r.allocationMethod,
          isCorporate: r.isCorporate || undefined,
          // 「상증령」§29⑤ 액면 요건 — 0·공란은 「미입력」이라 undefined로 보낸다(판정 불가 → 의제 없음)
          faceValueSum: parseAmount(r.faceValueSum) || undefined,
        })),
      } as unknown as DeemedGiftInput;
    case "capital_decrease":
      if (form.cdMode === "multi") {
        // 멀티(불균등 감자 N:N) — 주주 테이블. 저가/고가는 엔진이 자동 판정.
        return {
          type: "capital_decrease",
          sharePrice: parseAmount(form.cdSharePrice),
          faceValue: parseAmount(form.cdFaceValue) || undefined,
          preTotalShares: parseAmount(form.cdPreTotalShares),
          shareholders: form.cdShareholders.map((row) => ({
            id: row.id,
            name: row.name,
            preShares: parseAmount(row.preShares),
            redeemedShares: parseAmount(row.redeemedShares),
            // 빈 칸만 미입력. 0은 무상감자(대가 없는 소각)다 — `|| undefined`로 0을 지우면 ⑫가 막는다
            redemptionPricePerShare: row.redemptionPrice.trim() === "" ? undefined : parseAmount(row.redemptionPrice),
            // 고가소각 의제배당 차감(§4의2③) — 빈 칸만 미입력. 0은 취득가액 0(전액 의제배당)이다
            acquisitionPricePerShare: (row.acquisitionPrice ?? "").trim() === "" ? undefined : parseAmount(row.acquisitionPrice ?? ""),
            relationGroup: row.relationGroup || undefined,
            ...(row.isForProfitCorp === true && { isForProfitCorp: true }),
            priorSameClauseGain: rowPriorSameClauseGain(row.priorSameClauseGain),
          })),
        };
      }
      return form.cdCaseType === "high"
        ? {
            type: "capital_decrease",
            caseType: "high",
            sharePrice: parseAmount(form.cdSharePrice),
            redemptionPrice: parseAmount(form.cdRedemptionPrice),
            ownRedeemedShares: parseAmount(form.cdOwnRedeemedShares),
            faceValue: parseAmount(form.cdFaceValue) || undefined, // §29의2①2호 액면 게이트
            acquisitionPricePerShare: form.cdAcquisitionPrice.trim() === "" ? undefined : parseAmount(form.cdAcquisitionPrice), // §4의2③ 의제배당 차감
            ...sameClauseFields(form, "cdPriorSameClauseRows"),
          }
        : {
            type: "capital_decrease",
            caseType: "low",
            sharePrice: parseAmount(form.cdSharePrice),
            redemptionPrice: parseAmount(form.cdRedemptionPrice),
            totalRedeemedShares: parseAmount(form.cdTotalShares),
            majorPostRatio: { numer: Math.round(parseDecimal(form.cdMajorRatioPct) * 100), denom: 10_000 },
            relatedRedeemedShares: parseAmount(form.cdRelatedShares),
            ...sameClauseFields(form, "cdPriorSameClauseRows"),
          };
    case "contribution": {
      const isHigh = form.conCaseType === "high";
      // conParties 3-state: undefined=미전달 / []=빈(validate 차단됨) / [...]=데이터
      const parties: ContributionParty[] | undefined =
        form.conParties === undefined
          ? undefined
          : form.conParties.map((p) => ({
              name: p.name || undefined,
              preShares: parseAmount(p.shares),
              relation: (p.relation || undefined) as GiftDonorRelation | undefined,
              // 고가 명부만 수증자 명부다 — UI 토글과 같은 술어(isHigh). 저가로 바꾼 stale 값은 거른다
              ...(isHigh && p.isForProfitCorp === true && { isForProfitCorp: true }),
              // §43² — 고가 명부만 금액기준(3억)이 있다(영 §29의3②). 저가 stale 값은 거른다
              ...(isHigh && { priorSameClauseGain: rowPriorSameClauseGain(p.priorSameClauseGain) }),
            }));
      return {
        type: "contribution",
        caseType: form.conCaseType,
        preContribPrice: parseAmount(form.conPrePrice),
        preContribShares: parseAmount(form.conPreShares),
        newSharePrice: parseAmount(form.conNewPrice),
        contributedShares: parseAmount(form.conContributedShares),
        allocatedShares: parseAmount(form.conAllocatedShares),
        // 고가 + roster無 경로만 relatedRatio 전달 (roster有면 parties 경로)
        relatedRatio: isHigh && !form.conParties
          ? { numer: Math.round(parseDecimal(form.conRelatedRatioPct) * 100), denom: 10_000 }
          : undefined,
        // UI 게이트와 «같은 술어»로 전달한다 — contribution-form.tsx의 토글은
        // `!isHigh && !hasRoster`(hasRoster = conParties)일 때만 렌더된다.
        // 바로 위 형제 필드 relatedRatio는 이미 그 형태다. 종전에는 roster를 안 봐서,
        // 토글을 켠 뒤 명부를 켜면 토글이 사라져 되돌릴 수 없는데도 결과 note에
        // 「§39의3② 소액주주 1인 의제」가 계속 붙었다(적용되지 않은 조항의 표시).
        smallShareholderImputation:
          !isHigh && !form.conParties ? form.conSmallImputation : undefined,
        parties,
        isListed: form.conIsListed,
        listedMarketAvg: form.conIsListed ? parseAmount(form.conListedMarketAvg) : undefined,
        publicOfferingShares: form.conIsListed ? parseAmount(form.conPublicOfferingShares) : undefined,
        ...sameClauseFields(form, "conPriorSameClauseRows"),
      };
    }
    case "convertible_bond": {
      const ct = form.cbCaseType;
      const ratioFromPct = (pct: string) => ({ numer: Math.round(parseDecimal(pct) * 100), denom: 10_000 });
      const optAmount = (s: string) => (s.trim() ? parseAmount(s) : undefined);
      // §40①1호·2호 각 목 + 발행 방법 — 라목(conversion_reverse)·3호(transfer)는 제외 대상이 아니라 미전달
      const clauseFields = { clause: form.cbClause, issuanceMethod: form.cbIssuanceMethod };
      if (ct === "transfer")
        return { type: "convertible_bond", caseType: "transfer", bondMarketValue: parseAmount(form.cbMarketValue), transferPrice: parseAmount(form.cbTransferPrice), ...sameClauseFields(form, "cbPriorSameClauseRows") };
      if (ct === "conversion") {
        const increasedShares = parseAmount(form.cbIncreasedShares);
        // 초과분 자동산정(⑤) — creditedShares·이자손실분 안분. 미입력 시 직접입력(또는 전부=증가주식수)
        let creditedShares = optAmount(form.cbCreditedShares) ?? increasedShares;
        let excessRatio: { numer: number; denom: number } | undefined;
        if (form.cbAutoExcess) {
          excessRatio = computeExcessRatio({
            subscribedShares: parseAmount(form.cbSubscribedShares),
            totalSubscribableShares: parseAmount(form.cbTotalSubscribable),
            ownPreRatio: ratioFromPct(form.cbOwnPreRatioPct),
          });
          creditedShares = excessRatio.numer;
        }
        // 이자손실분 자동계산(PV §10의2) — full × 초과분비율. 미입력 시 직접입력
        let interestLoss: number;
        if (form.cbAutoInterestLoss) {
          const maturity = parseAmount(form.cbBondMaturity);
          const annualCoupon = applyRateFraction(maturity, Math.round(parseDecimal(form.cbCouponRatePct) * 100), 10_000);
          const full = bondInterestLoss({
            maturityAmount: maturity,
            annualCoupon,
            pvFactorAppropriate: Math.round(parseDecimal(form.cbPvFactorAppr) * PV_FACTOR_SCALE),
            annuityFactorAppropriate: Math.round(parseDecimal(form.cbAnnuityFactorAppr) * PV_FACTOR_SCALE),
          });
          interestLoss = excessRatio ? applyExcessRatio(full, excessRatio) : full;
        } else {
          interestLoss = parseAmount(form.cbInterestLoss);
        }
        return {
          type: "convertible_bond",
          caseType: "conversion",
          ...clauseFields,
          bondMarketValue: parseAmount(form.cbMarketValue),
          preConvPrice: parseAmount(form.cbPreConvPrice),
          preConvShares: parseAmount(form.cbPreConvShares),
          conversionPrice: parseAmount(form.cbConversionPrice),
          increasedShares,
          creditedShares,
          isListed: form.cbIsListed,
          listedMarketAvg: form.cbIsListed ? parseAmount(form.cbListedMarketAvg) : undefined,
          interestLoss,
          acquisitionGainPrior: parseAmount(form.cbAcqGainPrior),
          bondTransferGainForCap: optAmount(form.cbTransferGainForCap),
          ...sameClauseFields(form, "cbPriorSameClauseRows"),
        };
      }
      if (ct === "conversion_reverse")
        return {
          type: "convertible_bond",
          caseType: "conversion_reverse",
          bondMarketValue: parseAmount(form.cbMarketValue),
          preConvPrice: parseAmount(form.cbPreConvPrice),
          preConvShares: parseAmount(form.cbPreConvShares),
          conversionPrice: parseAmount(form.cbConversionPrice),
          increasedShares: parseAmount(form.cbIncreasedShares),
          isListed: form.cbIsListed,
          listedMarketAvg: form.cbIsListed ? parseAmount(form.cbListedMarketAvg) : undefined,
          relatedPreRatio: ratioFromPct(form.cbRelatedPreRatioPct),
        };
      // 1호 — isListed는 공모 발행 제외의 AND 조건이라 acquisition 경로에도 전달한다(종전 미전달)
      return {
        type: "convertible_bond",
        caseType: "acquisition",
        ...clauseFields,
        isListed: form.cbIsListed,
        bondMarketValue: parseAmount(form.cbMarketValue),
        acquisitionPrice: parseAmount(form.cbAcquisitionPrice),
        ...sameClauseFields(form, "cbPriorSameClauseRows"),
      };
    }
    case "convertible_stock": {
      const isHigh = form.csDirection === "high";
      const { needsRatio, needsLowDanmok } = capitalRatioNeeds(form.csDirection, form.csSubType);
      // 전환주식은 시점마다 적용법이 다르다 — 전환 시점은 증여일(§29①2호 「전환한 날」),
      //   발행 시점은 「전환주식 발행 당시」(§29②6호 나목)다. 한 날짜를 양쪽에 쓰면 안 된다.
      // 시점별 특수관계(사용자 결정 2026-12-03) — 엔진과 같은 술어로만 OFF가 듣는다. OFF 시점은 특수관계
      //   전용 칸을 보내지 않는다: 숨겨진 stale 값이 ⑫ 분자≤분모·나목 하한에 걸려 400이 나지 않게.
      const legOff = (hasRelated: boolean) =>
        !hasRelated && capitalBranchNeedsRelatedParty(form.csDirection, form.csSubType);
      const convOff = legOff(form.csConvHasRelated);
      const issueOff = legOff(form.csIssueHasRelated);
      const side = (k: { off: boolean; prePrice: string; preShares: string; newPrice: string; issuedShares: string; forfeitedShares: string; relatedAcquired: string; ratioDenom: string; equalIssue: string; postHeld: string; postTotal: string; asOf: string; isListed: boolean; listedMarketAvg: string; allocationMethod: DeemedFormState["ciAllocationMethod"] }) => ({
        direction: form.csDirection,
        subType: form.csSubType,
        giftDate: toOptionalDate(k.asOf || undefined),
        preIssuePrice: parseAmount(k.prePrice),
        preIssueShares: parseAmount(k.preShares),
        newSharePrice: parseAmount(k.newPrice),
        issuedShares: parseAmount(k.issuedShares),
        forfeitedShares: parseAmount(k.forfeitedShares),
        relatedAcquiredShares: !k.off && (needsRatio || needsLowDanmok) ? parseAmount(k.relatedAcquired) : undefined,
        ratioDenomShares: !k.off && needsRatio ? parseAmount(k.ratioDenom) : undefined,
        equalIssueShares:
          !k.off && needsLowDanmok && parseAmount(k.equalIssue) > 0 ? parseAmount(k.equalIssue) : undefined,
        postIssueSubscriberRatio:
          !k.off && needsLowDanmok && parseAmount(k.postTotal) > 0
            ? { numer: parseAmount(k.postHeld), denom: parseAmount(k.postTotal) }
            : undefined,
        // §29②6이 §29②1~5를 상속하므로 시점별로 단서가 각각 걸린다
        isListed: k.isListed,
        listedMarketAvg: k.isListed ? parseAmount(k.listedMarketAvg) : undefined,
        allocationMethod: k.allocationMethod,
        // 수증자는 두 시점에 걸쳐 **같은 사람**이다 — 시점별 값이 아니라 건 단위 축이라 공용 키를 쓴다.
        doneeIsForProfitCorp: form.ciDoneeIsForProfitCorp || undefined,
        // §4의2④도 건 단위 축이다. 엔진은 이 값을 **가목(전환 후)에서만** 읽고 두 leg 호출에는
        // false를 강제한다 — 차감항(기준선)에서 발동하면 결과가 부풀기 때문이다.
        issuerGainCorporateTaxed: form.ciIssuerGainCorporateTaxed || undefined,
        doneeIsShareholderOfIssuer: form.ciDoneeIsShareholderOfIssuer || undefined,
      });
      return {
        type: "convertible_stock",
        ...(convOff ? { relatedAtConversion: false } : {}),
        ...(issueOff ? { relatedAtIssuance: false } : {}),
        atConversion: side({ off: convOff, prePrice: form.csConvPrePrice, preShares: form.csConvPreShares, newPrice: form.csConvNewPrice, issuedShares: form.csConvIssuedShares, forfeitedShares: form.csConvForfeitedShares, relatedAcquired: form.csConvRelatedAcquiredShares, ratioDenom: form.csConvRatioDenomShares, equalIssue: form.csConvEqualIssueShares, postHeld: form.csConvPostHeldShares, postTotal: form.csConvPostTotalShares, asOf: form.giftDate, isListed: form.csConvIsListed, listedMarketAvg: form.csConvListedMarketAvg, allocationMethod: form.csConvAllocationMethod }),
        // §29④ 인수인 매입가 — 발행 시점 leg에만, ⑤와 같은 술어(저가 다목)일 때만. 공란은 보내지 않는다.
        atIssuance: {
          ...side({ off: issueOff, prePrice: form.csIssuePrePrice, preShares: form.csIssuePreShares, newPrice: form.csIssueNewPrice, issuedShares: form.csIssueIssuedShares, forfeitedShares: form.csIssueForfeitedShares, relatedAcquired: form.csIssueRelatedAcquiredShares, ratioDenom: form.csIssueRatioDenomShares, equalIssue: form.csIssueEqualIssueShares, postHeld: form.csIssuePostHeldShares, postTotal: form.csIssuePostTotalShares, asOf: form.csIssuanceDate, isListed: form.csIssueIsListed, listedMarketAvg: form.csIssueListedMarketAvg, allocationMethod: form.csIssueAllocationMethod }),
          underwriterAcquisitionPrice:
            !isHigh && form.csSubType === "third_party" && form.csIssueUnderwriterPrice.trim() !== ""
              ? parseAmount(form.csIssueUnderwriterPrice)
              : undefined,
        },
      };
    }
    default:
      throw new Error("증여 유형을 선택하세요");
  }
}


/** cap-table 행의 쌍별 선행 이익 — 현재 특수관계인 행(양방향 기록)의 양수 값만. 비면 undefined */
function priorByRelatedDonor(
  r: DeemedFormState["ciAllocRows"][number],
  rows: DeemedFormState["ciAllocRows"],
): Record<string, number> | undefined {
  const out: Record<string, number> = {};
  for (const o of rows) {
    if (o.id === r.id || !(r.relatedTo.includes(o.id) || o.relatedTo.includes(r.id))) continue;
    const v = parseAmount(r.priorSameClauseGainByDonor?.[o.id] ?? "");
    if (v > 0) out[o.id] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

// prefill 어댑터는 800줄 정책으로 분리 — import 경로 보존을 위해 re-export한다.
export { buildGiftWizardPrefill } from "./gift-deemed-prefill";
