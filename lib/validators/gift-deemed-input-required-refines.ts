/**
 * 증여로 보는 경우 ⑫ — 엔진이 필요로 하는데 스키마가 비워 두게 두던 값 (2026-09-30 Zod↔엔진 필수 점검 2차 · #19~#32).
 *
 * 비우면 400이 아니라 **200 + 조용한 0·다른 값**이었다(엔진이 `?? 0`·기본 분기로 읽는다).
 * ⑧(`lib/calc/gift-deemed-validate.ts`·`-phase3.ts`)은 모두 이미 요구한다 — 여기의 조건은 그 **거울**이다.
 * 화면은 ④가 빈 칸도 0으로 싣기 때문에 ⑧의 `parseAmount(x) <= 0`은 와이어의 `!(x > 0)`과 같다.
 * ⑧이 공란만 막고 0을 허용하는 칸(증자 전 가액·인수가 등)은 여기서도 막지 않는다.
 *
 * discriminatedUnion 브랜치에는 superRefine을 걸 수 없어 union 전체의 superRefine이 이 함수를 부른다.
 */
import { z } from "zod";
import type { DeemedGiftUnionData } from "./gift-deemed-input";
import { excessDividendNeedsGiftContext } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { valueIncreasePre2016Blocked } from "@/lib/tax-engine/gift-deemed/value-increase";
import { VI_PRE2016_BLOCK_MESSAGE } from "@/lib/tax-engine/gift-deemed/value-increase";
import { businessOpportunityEraBlock } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { businessOpportunitySettlementBlock } from "@/lib/tax-engine/gift-deemed/business-opportunity-settlement";
import { boRosterIssue } from "@/lib/tax-engine/gift-deemed/business-opportunity-roster";
import { boEffectiveProfitFields } from "@/lib/tax-engine/gift-deemed/business-opportunity-calc";
import { resolveExcessDividendIncomeTaxMode } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { excessDividendDonor } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { toExcessDividendPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend-prior";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import { excessDividendRoundMarriageBirthIssue } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { checkDeceasedDonorRule } from "@/lib/calc/prior-gift-deceased-rule";
import { capitalBranchNeedsRelatedParty } from "@/lib/tax-engine/gift-deemed/capital-helpers";
import { judgeMergerRecipientMajor } from "@/lib/tax-engine/gift-deemed/merger-valuation";
import { mergerMajorFaceValueMessage } from "./gift-deemed-required-gates";
import { mergerUnderRatioValid } from "./gift-deemed-required-gates";
import { MERGER_UNDER_RATIO_MESSAGE } from "./gift-deemed-required-gates";
import { listingGainDateError } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { isFundRoute } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { listingRequiredFacts } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { LISTING_FACT_BLANK_MESSAGE } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { isListingGainOver50Required } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import { LISTING_GAIN_OVER_50_REQUIRED_MESSAGE } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import { LISTING_GAIN_EXEMPT_KIND_REQUIRED_MESSAGE } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import { trustLifetimeTableGapMessage } from "./gift-deemed-required-gates";
import { isListingGainExemptKindMissing } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import {
  bondNeedsConversionInputs,
  convertibleStockNeedsRatioInputs,
  mergerSplitUsesNetAssetRatio,
  trustLifetimeInputsComplete,
  trustNeedsIncomeGiftDate,
  trustNeedsPrincipalGiftDate,
  trustDeemedRateEraField,
  TRUST_DEEMED_RATE_ERA_MESSAGE,
} from "./gift-deemed-required-gates";

type Path = (string | number)[];
const pos = (v: number | undefined | null): boolean => v != null && v > 0;

export function refineDeemedRequired(data: DeemedGiftUnionData, ctx: z.RefinementCtx): void {
  const need = (ok: boolean, path: Path, message: string) => {
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  };
  // §45의4 손익 명세 — 나-1(부문)은 부문 매출원가·판매관리비까지, 두 방식 모두 부문 매출 ≤ 총매출
  const boStatementNeeds = (
    mode: "division" | "sales_ratio",
    st: { totalSales: number; divisionSales: number; divisionCostOfSales?: number; divisionSga?: number },
    path: Path,
    rowLabel: string,
  ) => {
    if (mode === "division")
      need(st.divisionCostOfSales !== undefined && st.divisionSga !== undefined, path, `${rowLabel}부문 매출원가·판매관리비가 필요합니다 (손익 명세 — 상증령 §34의4③)`);
    need(st.totalSales > 0, path, `${rowLabel}총매출액이 필요합니다 (손익 명세)`);
    need(st.divisionSales <= st.totalSales, path, `${rowLabel}부문 매출액이 총매출액보다 클 수 없습니다`);
  };

  // #19 §43②·영 §32의4 — 선행 이익을 합산하려면 1년 윈도의 기준일(증여일)이 있어야 한다.
  //   없으면 엔진이 합산을 건너뛴다(`sameClausePriorTotal` — giftDate == null). ⑧은 공통 증여일로 강제한다.
  //   (증자는 아래에서 증여일을 항상 요구한다 — 같은 경로에 이슈를 두 번 싣지 않는다)
  if (data.type !== "capital_increase" && "priorSameClauseGains" in data && (data.priorSameClauseGains?.length ?? 0) > 0) {
    need(data.giftDate != null, ["giftDate"], "선행 이익을 합산하려면 증여일이 필요합니다 (§43② 소급 1년)");
  }

  switch (data.type) {
    // #20 행위시법 기준일 — 없으면 시기 게이트(구법 제외·§29③ 간주모집·부칙 §5②)가 전부 건너뛰어진다
    case "capital_increase":
      need(data.giftDate != null, ["giftDate"], "증여일(증자일)이 필요합니다 — 적용 법령 판정 기준일 (§39①)");
      // #31 증자
      need(pos(data.forfeitedShares), ["forfeitedShares"], "1주당 이익에 곱할 주식수(실권주·배정 신주수)가 필요합니다 (상증령 §29②)");
      if ((data.direction ?? "low") === "high") {
        need(pos(data.ratioDenomShares), ["ratioDenomShares"], "분모 신주수가 필요합니다 (상증령 §29②3·4·5호)");
        need(pos(data.relatedAcquiredShares), ["relatedAcquiredShares"], "특수관계인이 인수한 신주수가 필요합니다 (상증령 §29②3·4·5호)");
      } else if ((data.subType ?? "forfeited_realloc") === "no_realloc") {
        need(pos(data.equalIssueShares), ["equalIssueShares"], "균등증자 가정 증가주식수가 필요합니다 (상증령 §29②2호 가목)");
        need(pos(data.relatedAcquiredShares), ["relatedAcquiredShares"], "신주인수자의 특수관계인의 실권주수가 필요합니다 (상증령 §29②2호 다목)");
        need(pos(data.postIssueSubscriberRatio?.numer), ["postIssueSubscriberRatio"], "증자 후 신주인수자 보유주식수·발행주식총수가 필요합니다 (상증령 §29②2호 다목)");
      }
      break;
    case "capital_increase_allocation":
      need(data.giftDate != null, ["giftDate"], "증여일(증자일)이 필요합니다 — 적용 법령 판정 기준일 (§39①)");
      break;
    case "convertible_stock":
      need(data.atConversion.giftDate != null, ["atConversion", "giftDate"], "전환일(증여일)이 필요합니다 (§39①3호)");
      need(data.atIssuance.giftDate != null, ["atIssuance", "giftDate"], "전환주식 발행일이 필요합니다 (상증법 법률 제14388호 부칙 §5②)");
      for (const leg of ["atConversion", "atIssuance"] as const) {
        const s = data[leg];
        // 시점별 특수관계 「없음」 — 그 시점은 특수관계 전용 칸을 요구하지 않는다(엔진이 그 시점 산식을
        //   부르지 않는다). 술어는 엔진과 같다 — 인자가 없는 갈래의 stale false는 요구를 풀지 않는다.
        const flag = leg === "atConversion" ? data.relatedAtConversion : data.relatedAtIssuance;
        const relOff = flag === false && capitalBranchNeedsRelatedParty(s.direction, s.subType);
        // 증자 단건 #31과 같다 — 0이면 그 시점 이익이 0이 되어 「전환 − 발행」 차가 조용히 틀어진다
        //   (발행 시점이 비면 차감할 이익이 사라져 과다과세). 갈래별 수량 의미는 증자 단건 라벨과 같다.
        need(pos(s.forfeitedShares), [leg, "forfeitedShares"], "1주당 이익에 곱할 주식수(실권주·배정 신주수)가 필요합니다 (상증령 §29②6호·§29②)");
        // 저가 나목 — 증자 단건(위 capital_increase)과 같은 세 축을 시점마다 요구한다(§29②6호 → §29②2호 가·다목)
        if (relOff) continue;
        if ((s.direction ?? "low") === "low" && (s.subType ?? "forfeited_realloc") === "no_realloc") {
          need(pos(s.equalIssueShares), [leg, "equalIssueShares"], "균등증자 가정 증가주식수가 필요합니다 (상증령 §29②6호·§29②2호 가목)");
          // 0 허용·누락만 차단(⑧은 공란 차단 — ④가 공란을 0으로 싣는다). 한 시점만 특수관계가 없으면 그 시점 이익이 0이다.
          need(s.relatedAcquiredShares != null, [leg, "relatedAcquiredShares"], "신주인수자의 특수관계인의 실권주수가 필요합니다 (상증령 §29②6호·§29②2호 다목)");
          need(pos(s.postIssueSubscriberRatio?.numer), [leg, "postIssueSubscriberRatio"], "증자 후 신주인수자 보유주식수·발행주식총수가 필요합니다 (상증령 §29②6호·§29②2호 다목)");
        }
        if (!convertibleStockNeedsRatioInputs(s.direction ?? "low")) continue;
        need(pos(s.ratioDenomShares), [leg, "ratioDenomShares"], "분모 신주수가 필요합니다 (상증령 §29②6호)");
        // 0 허용·누락만 차단 — 위 저가 나목과 같은 이유(사용자 결정 2026-12-03)
        need(s.relatedAcquiredShares != null, [leg, "relatedAcquiredShares"], "특수관계인이 인수한 신주수가 필요합니다 (상증령 §29②6호)");
      }
      break;
    case "specific_corp": {
      need(data.transactionDate != null && data.transactionDate !== "", ["transactionDate"], "거래일(증여일)이 필요합니다 (§45의5① 「거래한 날을 증여일로 하여」)");
      // #21 거래상대방 — 없으면 엔진이 「판정 보류」로 두고 그대로 과세한다(제3자 거래도 과세)
      need(data.counterparty !== undefined, ["counterparty"], "거래상대방을 선택하세요 (§45의5①)");
      // #22 거래 입력
      if (data.transactionType === "low_price" || data.transactionType === "high_price") {
        need(pos(data.marketValue), ["marketValue"], "시가가 필요합니다 (상증령 §34의5⑧)");
        need(pos(data.consideration), ["consideration"], "대가가 필요합니다 (상증령 §34의5④1호다목)");
      } else {
        need(pos(data.transactionBenefit), ["transactionBenefit"], "거래이익이 필요합니다 (§45의5①)");
      }
      // 법인세 자동 안분(직접 입력 `corporateTax`가 없을 때 엔진이 §34의5④2호로 안분한다)
      if (data.corporateTax === undefined) {
        need(pos(data.corporateTaxComputed), ["corporateTaxComputed"], "법인세 산출세액이 필요합니다 (상증령 §34의5④2호가목)");
        need(pos(data.annualIncome), ["annualIncome"], "각 사업연도 소득금액이 필요합니다 (상증령 §34의5④2호 — 분모)");
      }
      (data.shareholders ?? []).forEach((sh, i) => {
        need(sh.shares > 0, ["shareholders", i, "shares"], `주주 ${i + 1}의 주식수가 필요합니다`);
        need(sh.totalShares > 0, ["shareholders", i, "totalShares"], "발행주식 총수가 필요합니다 (§45의5① 주식보유비율의 분모)");
      });
      break;
    }
    case "related_corp": {
      // #23 §45의3③ 증여시기 = 수혜법인의 사업연도 종료일 — 구법(~2017) 판정 기준일
      need(data.fiscalYearEndDate != null && data.fiscalYearEndDate !== "", ["fiscalYearEndDate"], "수혜법인의 사업연도 종료일이 필요합니다 (§45의3③)");
      need(data.shareholders.length >= 2, ["shareholders"], "주주를 2명 이상 입력하세요");
      if (data.shareholders.some((s) => !s.isCorporate && (s.dividendFromBeneficiary ?? 0) > 0))
        need(pos(data.distributableProfit), ["distributableProfit"], "수혜법인의 배당가능이익이 필요합니다 (상증령 §34의3⑮1호 — 분모)");
      if (data.shareholders.some((s) => s.isCorporate))
        data.intermediaryCorps.forEach((c, i) => {
          if (c.owners.some((o) => (o.dividendIncome ?? 0) > 0))
            need(pos(c.distributableProfit), ["intermediaryCorps", i, "distributableProfit"], `간접출자법인 ${i + 1}의 배당가능이익이 필요합니다 (상증령 §34의3⑮2호 — 분모)`);
        });
      break;
    }
    // #24 합병 평가액·수량
    case "merger": {
      if ((data.caseType ?? "stock") === "non_stock") {
        need(pos(data.faceValue), ["faceValue"], "액면가액이 필요합니다 (상증령 §28③2호)");
        need(pos(data.overvaluedSharePrice), ["overvaluedSharePrice"], "합병당사법인 1주당 평가가액이 필요합니다 (상증령 §28③2호)");
        need(pos(data.majorShares), ["majorShares"], "대주주등 주식수가 필요합니다 (상증령 §28③2호)");
        break;
      }
      if (mergerSplitUsesNetAssetRatio(data.isSplitMerger, data.splitValuationMode)) {
        need(pos(data.splitCompanyPreSharePrice), ["splitCompanyPreSharePrice"], "분할법인 분할직전 1주당 평가가액이 필요합니다 (상증령 §28⑦)");
        need(pos(data.splitBusinessNetAsset), ["splitBusinessNetAsset"], "분할사업부문 순자산가액이 필요합니다 (상증령 §28⑦)");
        need(pos(data.splitCompanyNetAsset), ["splitCompanyNetAsset"], "분할법인 순자산가액이 필요합니다 (상증령 §28⑦)");
      } else {
        need(pos(data.overvaluedSharePrice), ["overvaluedSharePrice"], "과대평가법인 1주당 평가가액이 필요합니다 (상증령 §28③1호)");
      }
      if (data.shareholders) {
        const sh = data.shareholders;
        need(pos(data.underSharePrice), ["underSharePrice"], "과소평가법인 1주당 평가가액이 필요합니다 (상증령 §28⑤)");
        need(pos(data.postMergerTotalShares), ["postMergerTotalShares"], "합병 후 존속법인 주식수가 필요합니다 (상증령 §28⑤)");
        need(sh.exchangeRatio.numer > 0 && sh.exchangeRatio.denom > 0, ["shareholders", "exchangeRatio"], "교부 환산비가 필요합니다 (상증령 §28③1호)");
        need(sh.overvalued.some((s) => s.name.trim() !== "" && s.shares > 0), ["shareholders", "overvalued"], "과대평가(이익측)법인 주주를 1명 이상 입력하세요");
        need(sh.undervalued.some((s) => s.name.trim() !== "" && s.shares > 0), ["shareholders", "undervalued"], "과소평가(증여자측)법인 주주를 1명 이상 입력하세요");
        // 「상증령」§28② — 지분 1% 미만 수증자는 액면가 3억 기준으로 대주주등을 가린다. 액면가가 없으면 엔진이
        //   판정하지 못하고 과세에 남긴다(조용한 과세) ⇒ 판정 불가 행이 있으면 막는다. 판정은 엔진 헬퍼 단일 소스.
        //   신설합병이면 과소평가법인 교부 환산비가 먼저다(없으면 합병 후 주식수를 못 구해 아래 문구가 엉뚱해진다).
        if (sh.isNewCompanyMerger && !mergerUnderRatioValid(sh.underExchangeRatio)) {
          need(false, ["shareholders", "underExchangeRatio"], MERGER_UNDER_RATIO_MESSAGE);
          break;
        }
        for (const k of sh.overvalued) {
          if (k.shares > 0 && judgeMergerRecipientMajor(sh, k, data.postMergerTotalShares) === undefined) {
            need(false, ["shareholders"], mergerMajorFaceValueMessage(k.name));
            break;
          }
        }
        break;
      }
      // 단일 대주주 — 합병 전·교부 주식수는 union superRefine이 이미 요구한다
      need(pos(data.majorShares), ["majorShares"], "대주주등이 합병으로 교부받은 주식수가 필요합니다 (상증령 §28③1호)");
      if ((data.mergedPriceMode ?? "direct") === "auto") {
        need(pos(data.underSharePrice), ["underSharePrice"], "과소평가법인 1주당 평가가액이 필요합니다 (상증령 §28⑤)");
        need(pos(data.underPreShares), ["underPreShares"], "과소평가법인 합병 전 주식수가 필요합니다 (상증령 §28⑤)");
        need(pos(data.postMergerTotalShares), ["postMergerTotalShares"], "합병 후 존속법인 주식수가 필요합니다 (상증령 §28⑤)");
        if (data.isListed) need(pos(data.listedPostAvgPrice), ["listedPostAvgPrice"], "합병등기일 후 2개월 종가평균이 필요합니다 (상증령 §28⑤ 단서)");
      } else {
        need(pos(data.mergedSharePrice), ["mergedSharePrice"], "합병 후 1주당 평가가액이 필요합니다 (상증령 §28③1호)");
      }
      break;
    }
    // #25 감자
    case "capital_decrease": {
      need(pos(data.sharePrice), ["sharePrice"], "감자주식 1주당 평가액이 필요합니다 (상증령 §29의2)");
      if (data.shareholders) {
        need(pos(data.preTotalShares), ["preTotalShares"], "감자 전 발행주식총수가 필요합니다");
        need(data.shareholders.length >= 2, ["shareholders"], "주주를 2명 이상 입력하세요");
        data.shareholders.forEach((r, i) => {
          need(r.preShares > 0, ["shareholders", i, "preShares"], `${i + 1}번째 주주의 감자 전 주식수가 필요합니다`);
          if (r.redeemedShares > 0)
            // 0은 무상감자(대가 없는 소각)라 정당하다 — 음수는 Zod가 막으므로 필드 존재만 요구한다
            need(r.redemptionPricePerShare != null, ["shareholders", i, "redemptionPricePerShare"], `${i + 1}번째 주주는 감자주주이므로 소각대가가 필요합니다`);
          need((r.relationGroup ?? "").trim() !== "", ["shareholders", i, "relationGroup"], `${i + 1}번째 주주의 특수관계 그룹이 필요합니다`);
        });
        break;
      }
      if ((data.caseType ?? "low") === "high") {
        need(pos(data.ownRedeemedShares), ["ownRedeemedShares"], "해당 주주등 감자 주식수가 필요합니다 (상증령 §29의2①2호)");
        need(pos(data.faceValue), ["faceValue"], "액면가액이 필요합니다 (상증령 §29의2①2호 액면 게이트)");
      } else {
        need(pos(data.totalRedeemedShares), ["totalRedeemedShares"], "총감자 주식수가 필요합니다");
        need(pos(data.majorPostRatio?.numer), ["majorPostRatio"], "대주주등 감자후 지분비율이 필요합니다 (상증령 §29의2①1호)");
        need(pos(data.relatedRedeemedShares), ["relatedRedeemedShares"], "대주주등 특수관계인 감자 주식수가 필요합니다 (상증령 §29의2①1호)");
      }
      break;
    }
    // #31 현물출자
    case "contribution":
      need(data.contributedShares > 0, ["contributedShares"], "현물출자 주식수가 필요합니다 (상증령 §29의3①)");
      need(data.allocatedShares > 0, ["allocatedShares"], "배정·인수 신주수가 필요합니다 (상증령 §29의3①)");
      if ((data.caseType ?? "low") === "high" && data.parties === undefined)
        need(data.relatedRatio !== undefined, ["relatedRatio"], "현물출자자 특수관계인 주주등 지분비율이 필요합니다 (상증령 §29의3①2호)");
      (data.parties ?? []).forEach((p, i) => {
        need(p.preShares > 0, ["parties", i, "preShares"], `${i + 1}번째 당사자의 주식수가 필요합니다`);
        need(p.relation !== undefined, ["parties", i, "relation"], `${i + 1}번째 당사자의 관계가 필요합니다 (§53·§47② 동일인 합산 단위)`);
      });
      break;
    // #26 전환사채
    case "convertible_bond": {
      const ct = data.caseType ?? "acquisition";
      if (bondNeedsConversionInputs(ct)) {
        need(pos(data.preConvPrice), ["preConvPrice"], "전환등 전 1주당 평가가액이 필요합니다 (상증령 §30⑤1)");
        need(pos(data.conversionPrice), ["conversionPrice"], "1주당 전환가액등이 필요합니다 (상증령 §30①2·3)");
        need(pos(data.increasedShares), ["increasedShares"], "전환등 증가주식수가 필요합니다 (상증령 §30⑤1)");
        if (data.isListed) need(pos(data.listedMarketAvg), ["listedMarketAvg"], "전환일 이후 2개월 종가평균이 필요합니다 (상증령 §30⑤1 단서)");
      }
      if (ct === "conversion_reverse")
        need(pos(data.relatedPreRatio?.numer), ["relatedPreRatio"], "특수관계인 전환 전 지분비율이 필요합니다 (상증령 §30①3)");
      if (ct === "transfer" || ct === "acquisition")
        need(data.bondMarketValue > 0, ["bondMarketValue"], "전환사채등 시가가 필요합니다 (상증령 §30①1·4)");
      if (ct === "transfer") need(pos(data.transferPrice), ["transferPrice"], "양도가액이 필요합니다 (상증령 §30①4)");
      break;
    }
    // #27 조직변경
    case "org_change":
      need(data.baseValue > 0, ["baseValue"], "변동 전 해당 재산가액이 필요합니다 (상증령 §32의2② — 기준금액)");
      if (data.subType === "share_change")
        need(pos(data.postPerSharePrice), ["postPerSharePrice"], "변동 후 1주당 가액이 필요합니다 (상증령 §32의2①)");
      break;
    // #28 신탁이익
    case "trust_benefit": {
      need(data.trustPropertyValue > 0, ["trustPropertyValue"], "신탁재산(원본) 가액이 필요합니다 (§33)");
      if (trustNeedsIncomeGiftDate(data.beneficiaryType))
        need(data.incomeGiftDate != null, ["incomeGiftDate"], "수익권 증여시기가 필요합니다 (§33①2호·상증령 §25①)");
      if (trustNeedsPrincipalGiftDate(data.beneficiaryType))
        need(data.principalGiftDate != null, ["principalGiftDate"], "원본권 증여시기가 필요합니다 (§33①1호·상증령 §25①)");
      {
        const eraField = trustDeemedRateEraField(data.beneficiaryType, data.incomeGiftDate, data.principalGiftDate);
        if (eraField) need(false, [eraField], TRUST_DEEMED_RATE_ERA_MESSAGE);
      }
      const annuity = data.incomeAnnuityType ?? "finite";
      if (annuity === "finite") need(pos(data.installments), ["installments"], "수익 분할 횟수가 필요합니다 (상증령 §62 1호)");
      if (annuity === "lifetime")
        need(
          trustLifetimeInputsComplete(data.expectedRemainingYears ?? 0, data.beneficiaryGender, data.beneficiaryAge ?? 0),
          ["expectedRemainingYears"],
          "종신정기금은 기대여명 또는 성별·연령이 필요합니다 (상증령 §62 2호)",
        );
      {
        // 생명표 없는 구간 — 기대여명 직접 입력 필수 (⑧↔⑫ 같은 게이트)
        const gap = trustLifetimeTableGapMessage(
          annuity,
          data.expectedRemainingYears ?? 0,
          data.beneficiaryType,
          data.incomeGiftDate,
          data.principalGiftDate,
        );
        if (gap) need(false, ["expectedRemainingYears"], gap);
      }
      break;
    }
    // #29 초과배당
    case "excess_dividend":
      need(data.shareholders.some((s) => s.role === "major_shareholder"), ["shareholders"], "최대주주등(배당 포기·과소수령) 주주가 1명 이상 필요합니다 (§41의2①)");
      need(data.shareholders.some((s) => s.role === "related_party"), ["shareholders"], "초과배당을 수령한 특수관계인 주주가 1명 이상 필요합니다 (§41의2①)");
      data.shareholders.forEach((s, i) => need(s.ownershipRatio.numer > 0, ["shareholders", i, "ownershipRatio"], `${i + 1}번째 주주의 지분율이 필요합니다`));
      need(resolveExcessDividendIncomeTaxMode(data.dividendDate.toISOString(), data.incomeTaxMode) === data.incomeTaxMode, ["incomeTaxMode"], "2020.12.31. 이전 배당의 소득세 상당액은 율표(미확정)로만 산정합니다 (시행규칙 §10의3)");
      if (data.incomeTaxMode === "comprehensive")
        need(pos(data.comprehensiveTaxBase), ["comprehensiveTaxBase"], "종합과세 과세표준이 필요합니다 (상증령 §31의2②)");
      if (data.actualIncomeTax !== undefined)
        need(data.giftTaxContext !== undefined, ["giftTaxContext"], "정산 계산에는 증여자와의 관계가 필요합니다 (§41의2③)");
      if (excessDividendNeedsGiftContext(data.dividendDate, data.shareholders, data.targetDoneeId))
        need(data.giftTaxContext !== undefined, ["giftTaxContext"], "2020.12.31. 이전 배당은 과세 여부 판정에 증여자와의 관계가 필요합니다 (개정 전 §41의2③)");
      data.giftTaxContext?.priorGifts?.forEach((p, i) => {
        const at = (field: string) => ["giftTaxContext", "priorGifts", i, field];
        need(p.giftDate <= data.dividendDate.toISOString().slice(0, 10), at("giftDate"), "사전증여일은 배당 지급일 이전이어야 합니다 (§47②)");
        need(p.computedTax === 0 || p.giftTaxBase > 0, at("giftTaxBase"), "산출세액이 있으면 과세표준도 0보다 커야 합니다");
        if (excessDividendDonor(data.giftTaxContext!) === "grandparent")
          need(p.additionalGenerationSkipSurcharge !== undefined, at("additionalGenerationSkipSurcharge"), "당시 세대생략 할증세액이 필요합니다 (§57)");
        if (p.excessDividendCreditedIncomeTax !== undefined) {
          need(p.excessDividendCreditedIncomeTax <= p.giftAmount, at("excessDividendCreditedIncomeTax"), "공제한 소득세 상당액은 초과배당금액보다 클 수 없습니다");
        }
        const deceasedError = checkDeceasedDonorRule({ giftDate: p.giftDate, donorDeceasedDate: p.donorDeceasedDate });
        need(deceasedError === null, at("donorDeceasedDate"), deceasedError ?? "");
      });
      // §58 R-6 — ⑧ `validateExcessDividendPriorGifts`와 같은 함수(엔진과 같은 행 매핑 `toExcessDividendPriorGifts`)
      if (data.giftTaxContext?.priorGifts?.length) {
        const r6Date = data.dividendDate.toISOString().slice(0, 10);
        const r6Donor = excessDividendDonor(data.giftTaxContext);
        // "none"(비친족)도 엔진 매핑이 받는다(excessDividendDonor → "other") — 타입만 좁힌다
        const r6Rows = toExcessDividendPriorGifts(data.giftTaxContext as Parameters<typeof toExcessDividendPriorGifts>[0]);
        const r6 = giftDropoutPriorDeductionIssue(r6Date, r6Donor, r6Rows) ?? giftPriorTimeBarredIssue(r6Date, r6Donor, r6Rows);
        // 부표 3 ⑨ — ⑧ `validateExcessDividendPriorGifts`와 같은 술어(필수 공란·쓰이지 않는 값·통산 1억)
        const mb = excessDividendRoundMarriageBirthIssue(r6Rows, r6Donor, r6Date);
        if (mb) need(false, ["giftTaxContext", "priorGifts", mb.index, "roundMarriageBirthDeduction"], mb.message);
        need(r6 === undefined, ["giftTaxContext", "priorGifts"], r6 ?? "");
      }
      break;
    // #30 상장차익
    case "listing_gain":
      need(data.settlementPerSharePrice > 0, ["settlementPerSharePrice"], "정산기준일 1주당 평가가액이 필요합니다 (상증령 §31의3①)");
      need(data.shares > 0, ["shares"], "증여·유상취득 주식수가 필요합니다 (상증령 §31의3①)");
      if (data.corpGrowthAuto) {
        need(data.corpGrowthAuto.monthsBusinessStartToListingPrevDay > 0, ["corpGrowthAuto", "monthsBusinessStartToListingPrevDay"], "사업연도개시일~상장전일 월수가 필요합니다 (상증령 §31의3⑤)");
        need(data.corpGrowthAuto.monthsAcqToSettlement > 0, ["corpGrowthAuto", "monthsAcqToSettlement"], "증여·취득일~정산기준일 월수가 필요합니다 (상증령 §31의3⑤)");
      }
      // 요건 판정(S1) — ⑧ `gift-deemed-validate-phase3`와 같은 칸·같은 술어(`listingGainDateError`)
      need(!!data.acquisitionDate, ["acquisitionDate"], "주식등을 증여받거나 취득한 날이 필요합니다 (§41의3①)");
      need(!!data.eventDate, ["eventDate"], (data.eventType ?? "listing") === "merger" ? "합병등기일이 필요합니다 (§41의5①)" : "상장일이 필요합니다 (§41의3⑤)");
      if ((data.eventType ?? "listing") === "listing")
        need(data.listedMarket !== undefined, ["listedMarket"], "상장한 시장이 필요합니다 (상증령 §31의3②)");
      if (data.acquisitionDate && data.eventDate) {
        const dateError = listingGainDateError(
          data.acquisitionDate,
          data.eventDate,
          data.eventType ?? "listing",
          data.settlementEvent,
          isFundRoute(data.acquisitionRoute) ? data.fundGiftDate : undefined,
        );
        need(dateError === undefined, ["eventDate"], dateError ?? "");
      }
      // §63③ 최대주주 할증 — 정산기준일 2019.12.31. 이전이면 50% 초과 여부 필수(⑧ `validateDeemedGiftPhase3`와 같은 `isListingGainOver50Required`)
      need(
        !isListingGainOver50Required(data) || data.isMajorShareholderOver50 !== undefined,
        ["isMajorShareholderOver50"],
        LISTING_GAIN_OVER_50_REQUIRED_MESSAGE,
      );
      // §63③ 단서 배제 사유 구분 — 중견기업은 정산기준일 2023.1.1. 이후만 배제(⑧과 같은 `isListingGainExemptKindMissing`)
      need(!isListingGainExemptKindMissing(data), ["surchargeExemptKind"], LISTING_GAIN_EXEMPT_KIND_REQUIRED_MESSAGE);
      // 요건 판정(S2) — 경로·경로별 사실(⑧ `listingFactsBlankError`와 같은 `listingRequiredFacts`)
      if (data.acquisitionRoute === undefined) {
        need(false, ["acquisitionRoute"], "취득 경로가 필요합니다 (§41의3② · §41의5①)");
      } else {
        const keys = listingRequiredFacts(data.eventType ?? "listing", data.acquisitionRoute);
        need(keys !== undefined, ["acquisitionRoute"], "다른 법인 주식 취득(3호)은 합병상장이익에만 있습니다 (§41의5①3호)");
        for (const key of keys ?? []) need(!!data[key], [key], LISTING_FACT_BLANK_MESSAGE[key]);
      }
      break;
    // #32 기타
    case "property_service_use":
      if (data.collateralLoan) {
        // 영 §32①1호 가목 — 무상에서만. 차입일(증여일)의 적정 이자율이 필요하다(⑧·엔진과 같은 요건)
        need(data.subType === "free_use", ["collateralLoan"], "무상담보 차입은 무상 사용·용역제공에서만 입력합니다 (영 §32①1호 가목)");
        need(data.collateralLoan.loanAmount > 0, ["collateralLoan", "loanAmount"], "차입금이 필요합니다 (영 §32①1호 가목)");
        need(!!data.giftDate, ["giftDate"], "차입일(증여일)이 필요합니다 (영 §32①1호 가목)");
        break;
      }
      need(data.marketValue > 0, ["marketValue"], "시가(시가 상당액)가 필요합니다 (§42)");
      break;
    case "value_increase":
      // ⑧과 같은 순서 — 두 날짜 필수·선후·2016.1.1. 전 차단(사용자 결정 2026-12-09)
      need(!!data.acquisitionDate, ["acquisitionDate"], "취득일이 필요합니다 (§42의3① 5년 요건)");
      need(!!data.eventDate, ["eventDate"], "재산가치증가사유 발생일이 필요합니다 (§42의3)");
      if (data.acquisitionDate && data.eventDate)
        need(data.acquisitionDate <= data.eventDate, ["eventDate"], "재산가치증가사유 발생일이 취득일보다 앞설 수 없습니다");
      need(!valueIncreasePre2016Blocked(data.eventDate), ["eventDate"], VI_PRE2016_BLOCK_MESSAGE);
      need(data.currentValue > 0, ["currentValue"], "사유발생일 현재 재산가액이 필요합니다 (§42의3)");
      break;
    case "business_opportunity": {
      // ⑧(`gift-deemed-validate-phase3.ts`)과 같은 요건 — 엔진은 미입력을 판정 보류로 읽는다
      const boEnd = data.fiscalYearEndDate;
      need(!!boEnd, ["fiscalYearEndDate"], "개시사업연도 종료일이 필요합니다 (§45의4① 증여시기)");
      const boEra = businessOpportunityEraBlock({
        fiscalYearEndDate: boEnd,
        months: data.fiscalYearMonths,
        profitMode: data.profitMode,
        providerOwnedByBeneficiary50: data.providerOwnedByBeneficiary50,
      });
      need(!boEra, ["fiscalYearEndDate"], boEra ?? "");
      // 손익 명세가 있으면 이익 칸은 명세에서 계산한 값으로 본다(엔진과 같은 헬퍼)
      const boEff = boEffectiveProfitFields(data.profitMode, data);
      if (data.statement) boStatementNeeds(data.profitMode, data.statement, ["statement"], "");
      if (data.profitMode === "division")
        need(boEff.divisionProfit !== undefined, ["divisionProfit"], "사업부문 영업이익이 필요합니다 (상증령 §34의4③)");
      else {
        need(boEff.totalOperatingProfit !== undefined, ["totalOperatingProfit"], "전체 영업이익이 필요합니다 (상증칙 §10의9②1호)");
        need((boEff.totalSales ?? 0) > 0, ["totalSales"], "전체 매출액이 필요합니다 (상증칙 §10의9②2호)");
        need((boEff.divisionSales ?? 0) > 0, ["divisionSales"], "사업기회를 제공받은 부문의 매출액이 필요합니다 (상증칙 §10의9②2호)");
        need((boEff.divisionSales ?? 0) <= (boEff.totalSales ?? 0), ["divisionSales"], "부문 매출액이 전체 매출액보다 클 수 없습니다");
      }
      // 주주 명부 — ⑧과 같은 함수. 오류가 없으면 아래 비율 검사는 엔진이 명부로 바꿀 값이 아니라 전송된 값을 본다
      if (data.roster) {
        const rosterIssue = boRosterIssue(data.roster);
        need(!rosterIssue, ["roster"], rosterIssue ? `주주 명부: ${rosterIssue}` : "");
      }
      need(data.doneeRatio.numer > 0, ["doneeRatio"], "수증자의 주식보유비율이 필요합니다 (§45의4①)");
      need(
        data.doneeRatio.numer * data.groupRatio.denom <= data.groupRatio.numer * data.doneeRatio.denom,
        ["doneeRatio"],
        "수증자 비율이 지배주주등 합계 비율보다 클 수 없습니다",
      );
      need(data.groupRatio.numer <= data.groupRatio.denom, ["groupRatio"], "지배주주등 합계 비율은 100%를 넘을 수 없습니다");
      if (data.doneeIndirectRatio)
        need(
          data.doneeIndirectRatio.numer * data.doneeRatio.denom <= data.doneeRatio.numer * data.doneeIndirectRatio.denom,
          ["doneeIndirectRatio"],
          "간접보유비율이 수증자의 주식보유비율(직접+간접)보다 클 수 없습니다",
        );
      if ((data.dividendIncome ?? 0) > 0)
        need((data.distributableProfit ?? 0) > 0, ["distributableProfit"], "수혜법인의 배당가능이익이 필요합니다 (상증령 §34의4⑤ — 분모)");
      if (data.settlement) {
        // ⑧(`gift-deemed-validate-phase3.ts`)과 같은 순서 — 기간 판정은 엔진과 같은 술어
        const st = data.settlement;
        const blk = businessOpportunitySettlementBlock({ fiscalYearEndDate: boEnd, fiscalYearMonths: data.fiscalYearMonths, settlement: st });
        need(!blk, ["settlement", "years"], blk ?? "");
        st.years.forEach((raw, i) => {
          const y = boEffectiveProfitFields(data.profitMode, raw);
          if (raw.statement) boStatementNeeds(data.profitMode, raw.statement, ["settlement", "years", i, "statement"], `정산 사업연도 ${i + 1}행의 `);
          if (data.profitMode === "division")
            need(y.divisionProfit !== undefined, ["settlement", "years", i, "divisionProfit"], `정산 사업연도 ${i + 1}행의 사업부문 영업이익이 필요합니다 (상증령 §34의4③)`);
          else {
            need((y.totalSales ?? 0) > 0, ["settlement", "years", i, "totalSales"], `정산 사업연도 ${i + 1}행의 전체 매출액이 필요합니다 (상증칙 §10의9②2호)`);
            need((y.divisionSales ?? 0) <= (y.totalSales ?? 0), ["settlement", "years", i, "divisionSales"], `정산 사업연도 ${i + 1}행의 부문 매출액이 전체 매출액보다 클 수 없습니다`);
          }
        });
        if ((st.dividendIncome ?? 0) > 0) {
          const dist = (data.distributableProfit ?? 0) + st.years.reduce((a, y) => a + (y.distributableProfit ?? 0), 0);
          need(dist > 0, ["settlement", "dividendIncome"], "사업연도별 배당가능이익이 필요합니다 (상증령 §34의4⑥ — 분모)");
        }
        // 당초 증여의제이익은 0도 유효하다(재산세제과-354 — 개시사업연도 이익이 없어도 정산 때 과세). 음수는 스키마 `min(0)`이 막는다.
      }
      break;
    }
    case "free_loan":
      if (data.loanStartDate || data.loanEndDate) {
        need(!!data.loanStartDate, ["loanStartDate"], "대출 시작일이 필요합니다 (§41의4②)");
        need(!!data.loanEndDate, ["loanEndDate"], "대출 종료일이 필요합니다 (§41의4②)");
        if (data.loanStartDate && data.loanEndDate)
          need(data.loanStartDate <= data.loanEndDate, ["loanEndDate"], "대출 종료일이 시작일보다 앞설 수 없습니다");
      }
      break;
    case "free_realestate":
      (data.periods ?? []).forEach((p, i) => {
        if (data.subType === "free_use") need(pos(p.propertyValue), ["periods", i, "propertyValue"], `${i + 1}번째 기간의 부동산 가액이 필요합니다 (§37①)`);
        else need(pos(p.loanAmount), ["periods", i, "loanAmount"], `${i + 1}번째 기간의 차입금이 필요합니다 (§37②)`);
      });
      if (data.rectification)
        need(data.rectification.giftTaxCalculated > 0, ["rectification", "giftTaxCalculated"], "경정청구: 증여세 산출세액이 필요합니다 (§79②1호)");
      break;
    default:
      break;
  }
}
