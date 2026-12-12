/**
 * 증여로 보는 경우 — **Phase 3 추정·의제**의 폼 → 엔진 입력 변환(④ 동기화).
 * §45 재산취득자금 · §45의2 명의신탁 · §41의2 초과배당 · §41의3 상장이익 ·
 * §42 재산사용 · §42의2 조직변경 · §42의3 가치증가 · §45의5 특정법인 · §45의3 일감몰아주기.
 *
 * gift-deemed-api.ts에서 분리(800줄 정책 선제 대응) — 신규 필드 변환은 이 파일에 추가한다.
 * 해당 유형이 아니면 null을 돌려주고 호출자가 Phase 1·2 switch로 넘어간다.
 */
import type { DeemedGiftInput, RcExclusionType } from "@/lib/tax-engine/gift-deemed/types";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { excessDividendUsesPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { resolveExcessDividendIncomeTaxMode } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { toExcessDividendPriorInput } from "./gift-deemed-excess-dividend-prior";
import { sameClauseFields } from "./gift-deemed-43-2";
import { psuIsCollateral } from "./gift-deemed-psu";
import { listingFactsFromForm } from "./gift-deemed-listing-facts";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildBoStatement } from "./gift-deemed-bo-statement";
import { boRosterRatios } from "./gift-deemed-bo-roster";
import { buildBoRoster } from "./gift-deemed-bo-roster";
import { isBoRosterMode } from "./gift-deemed-bo-roster";
import { buildRcIntermediaryCorps } from "./gift-deemed-rc-graph-gate";
import { isRcGraphVisible } from "./gift-deemed-rc-graph-gate";
import { isRcSec14Visible } from "./gift-deemed-rc-graph-gate";
import { rcParseRatio } from "./gift-deemed-rc-graph-gate";

export function buildPhase3DeemedInput(form: DeemedFormState): DeemedGiftInput | null {
  switch (form.type) {
    case "acquisition_fund_presumption": {
      const afDate = toOptionalDate(form.giftDate);
      return {
        type: "acquisition_fund_presumption",
        subType: form.afSubType,
        acquisitionValue: parseAmount(form.afAcquisitionValue),
        provenAmount: parseAmount(form.afProvenAmount),
        ...(form.afAgeBand && afDate
          ? {
              exclusionCheck: {
                acquisitionDate: afDate,
                ageBand: form.afAgeBand,
                assetClass: form.afSubType === "acquisition" ? form.afAssetClass || undefined : undefined,
                priorHouseAmount: parseAmount(form.afPriorHouse),
                priorOtherAmount: parseAmount(form.afPriorOther),
                priorDebtAmount: parseAmount(form.afPriorDebt),
              },
            }
          : {}),
      };
    }
    case "nominee_trust": {
      const ntPerShare = form.ntValuationMode === "per_share";
      return {
        type: "nominee_trust",
        // per_share 모드는 propertyValue 미전송 — 엔진이 perSharePrice×nomineeShares로 단일 도출(dual-truth 금지)
        ...(ntPerShare ? {} : { propertyValue: parseAmount(form.ntPropertyValue) }),
        hasTaxAvoidancePurpose: form.ntTaxAvoidance,
        isExcluded: form.ntExcluded,
        giftDate: toOptionalDate(form.giftDate || undefined),
        valuationMode: form.ntValuationMode,
        ...(ntPerShare
          ? {
              perSharePrice: parseAmount(form.ntPerSharePrice),
              nomineeShares: parseAmount(form.ntNewShares),
              subscriptionPrice: parseAmount(form.ntSubscriptionPrice) || undefined,
              theoreticalExRightsPrice: parseAmount(form.ntTheoreticalExRights) || undefined,
              preIncreasePerShare: parseAmount(form.ntPreIncreasePerShare) || undefined,
              actualOwnerName: form.ntActualOwner?.trim() || undefined,
              nomineeName: form.ntNominee?.trim() || undefined,
            }
          : {}),
      };
    }
    case "excess_dividend": {
      // ① 주주 배열 → shareholders 변환 (ownershipRatioPct → 분수)
      const edRows = form.edShareholders ?? [];
      const shareholders = edRows.map((row) => {
        const pct = parseDecimal(row.ownershipRatioPctStr);
        return {
          id: row.id,
          role: row.role,
          // 소수점 3자리까지 지원: 10.5% → {1050, 10000}
          ownershipRatio: {
            numer: Math.round(pct * 100),
            denom: 10_000,
          },
          actualDividend: parseAmount(row.actualDividendStr),
          name: row.name || undefined,
          // 수증자(특수관계인) 행에만 — 역할을 바꿔 남은 stale 표지는 싣지 않는다
          ...(row.role === "related_party" && row.isForProfitCorp === true && { isForProfitCorp: true }),
        };
      });
      // 계산 대상 — 지금도 특수관계인 행인 id만. 행을 지우거나 역할을 바꾼 stale 값은 싣지 않는다(엔진 기본값)
      const targetDoneeId = edRows.some((r) => r.role === "related_party" && r.id === form.edTargetDoneeId)
        ? form.edTargetDoneeId
        : undefined;

      // ② 소득세 모드별 조건부 필드
      const incomeTaxMode = resolveExcessDividendIncomeTaxMode(form.giftDate, form.edIncomeTaxMode ?? "undetermined");
      const separateIncomeTax =
        incomeTaxMode === "separate"
          ? parseAmount(form.edSeparateTaxAmount)
          : undefined;
      const comprehensiveTaxBase =
        incomeTaxMode === "comprehensive"
          ? parseAmount(form.edComprehensiveTaxBase)
          : undefined;
      // ⓑ기준 — 미입력 시 엔진 자동 추정
      const comprehensiveTaxBaseExcluding =
        incomeTaxMode === "comprehensive" && form.edComprehensiveTaxBaseExcluding
          ? parseAmount(form.edComprehensiveTaxBaseExcluding)
          : undefined;
      // 소득 귀속연도 override — 미입력 시 배당지급일 연도
      const incomeTaxYear =
        form.edIncomeTaxYear ? Number(form.edIncomeTaxYear) : undefined;

      // ③ 정산 2-pass 입력
      const actualIncomeTax = form.edSettlementMode
        ? parseAmount(form.edActualIncomeTax)
        : undefined;

      // ④ 증여세 과세 맥락 (giftTaxContext) — 증여자관계가 선택된 경우에만 전달
      const giftTaxContext = form.edDonorRelationship
        ? {
            donorRelationship: form.edDonorRelationship,
            priorDeductionApplied: form.edPriorDeductionApplied
              ? parseAmount(form.edPriorDeductionApplied)
              : undefined,
            isGenerationSkip: form.edIsGenerationSkip || undefined,
            isMinorGenerationSkip: form.edIsMinorGenerationSkip || undefined,
            isWithinFilingDeadline: form.edIsWithinFilingDeadline,
            // 증여세를 계산하는 경우만(구법 비교·현행 정산) — 정산을 끄거나 날짜를 바꿔 남은 stale 행은 싣지 않는다
            ...(excessDividendUsesPriorGifts(toOptionalDate(form.giftDate) ?? new Date(), shareholders, targetDoneeId, form.edSettlementMode) &&
              (form.edPriorGifts?.length ?? 0) > 0 && {
                priorGifts: toExcessDividendPriorInput(form),
              }),
          }
        : undefined;

      // ⑤ 배당지급일 = 증여일 = 공통 giftDate (§41의2①). edDividendDate 폐지 — 다른 의제 유형과 일관.
      // buildDeemedGiftInput()은 Server Action 경로에서 직접 엔진을 호출할 수도 있어 Date로 변환 후 전달.
      const dividendDate = toOptionalDate(form.giftDate) ?? new Date();

      return {
        type: "excess_dividend" as const,
        shareholders,
        ...(targetDoneeId && { targetDoneeId }),
        dividendDate,
        incomeTaxMode,
        separateIncomeTax,
        comprehensiveTaxBase,
        comprehensiveTaxBaseExcluding,
        incomeTaxYear,
        actualIncomeTax,
        giftTaxContext,
      };
    }
    case "listing_gain":
      return {
        type: "listing_gain",
        eventType: form.lgEventType,
        settlementPerSharePrice: parseAmount(form.lgSettlementPrice),
        perShareAcqValue: parseAmount(form.lgAcqValue),
        perShareCorpGrowth: parseAmount(form.lgCorpGrowth),
        shares: parseAmount(form.lgShares),
        // 환급세액 추정용 당초 납부 증여세(선택) — 양수일 때만 전송
        ...(parseAmount(form.lgOriginalGiftTax) > 0 ? { originalGiftTaxPaid: parseAmount(form.lgOriginalGiftTax) } : {}),
        ...(form.lgMajorShareholder ? { isMajorShareholder: true } : {}),
        // §63③ 100분의 50 초과 — 최대주주일 때만, 선택했을 때만(미선택은 ⑧이 막는다 · 기본값 fallback 없음)
        ...(form.lgMajorShareholder && form.lgMajorShareholderOver50
          ? { isMajorShareholderOver50: form.lgMajorShareholderOver50 === "over" }
          : {}),
        // §63③ 단서 배제 — 사유 구분 미선택은 ⑧이 막는다(기본값 fallback 없음)
        ...(form.lgSurchargeExempt
          ? {
              isSurchargeExemptEntity: true,
              ...(form.lgSurchargeExemptKind ? { surchargeExemptKind: form.lgSurchargeExemptKind } : {}),
            }
          : {}),
        // 령§31의3⑤ 자동계산 모드 — corpGrowthAuto 지정 시 엔진이 perShareCorpGrowth 무시
        ...(form.lgCorpGrowthMode === "auto"
          ? {
              corpGrowthAuto: {
                totalNetIncomePerShare: parseAmount(form.lgTotalNetIncome),
                monthsBusinessStartToListingPrevDay: parseAmount(form.lgMonthsBusinessStart),
                monthsAcqToSettlement: parseAmount(form.lgMonthsAcqToSettlement),
              },
            }
          : {}),
        // 요건 판정(S1) — 취득일은 공통 증여일(D-5). 공란은 ⑧이 막는다
        acquisitionDate: form.giftDate,
        eventDate: form.lgEventDate,
        ...(form.lgEventType === "listing" && form.lgListedMarket ? { listedMarket: form.lgListedMarket } : {}),
        ...(form.lgSettlementKind === "death" || form.lgSettlementKind === "gift" || form.lgSettlementKind === "transfer"
          ? { settlementEvent: { kind: form.lgSettlementKind, date: form.lgSettlementDate } }
          : {}),
        // 요건 판정(S2) — 경로가 묻는 사실만 싣는다(⑤·⑧·⑫와 같은 `listingRequiredFacts`). 공란은 ⑧이 막는다
        ...(form.lgAcqRoute ? { acquisitionRoute: form.lgAcqRoute, ...listingFactsFromForm(form) } : {}),
      };
    case "property_service_use":
      return {
        type: "property_service_use",
        subType: form.psuSubType,
        // 영 §32①1호 가목(무상담보)은 시가 상당액을 읽지 않는다 — 칸도 숨기므로 0을 싣는다(⑤·⑧·⑫와 같은 술어 `psuIsCollateral`)
        marketValue: psuIsCollateral(form) ? 0 : parseAmount(form.psuMarketValue),
        consideration: form.psuSubType === "free_use" ? undefined : parseAmount(form.psuConsideration),
        ...(psuIsCollateral(form)
          ? { collateralLoan: { loanAmount: parseAmount(form.psuLoanAmount), actualInterest: parseAmount(form.psuActualInterest) } }
          : {}),
        // §42③ — 비특수관계인의 정당한 사유는 칸이 보일 때만 싣는다(⑤와 같은 술어)
        isRelatedParty: form.psuRelated,
        hasJustifiableReason: form.psuRelated ? undefined : form.psuJustifiable,
        // 행위시법(상증령 §32 시행 2016.2.5.) 판정용 — 선행 이익 행이 없어도 항상 싣는다
        giftDate: toOptionalDate(form.giftDate || undefined),
        // §43²·영 §32의4 10호 — 무상(1천만원 기준)에서만 싣는다(⑤·⑧과 같은 술어)
        ...sameClauseFields(form, "psuPriorSameClauseRows"),
      };
    case "org_change":
      return {
        type: "org_change",
        subType: form.ocSubType,
        baseValue: parseAmount(form.ocBaseValue),
        preShares: parseAmount(form.ocPreShares),
        postShares: parseAmount(form.ocPostShares),
        postPerSharePrice: parseAmount(form.ocPostPerShare),
        preValue: parseAmount(form.ocPreValue),
        postValue: parseAmount(form.ocPostValue),
        // §42의2② — 비특수관계인의 정당한 사유는 칸이 보일 때만 싣는다(⑤와 같은 술어)
        isRelatedParty: form.ocRelated,
        hasJustifiableReason: form.ocRelated ? undefined : form.ocJustifiable,
      };
    case "value_increase":
      return {
        type: "value_increase",
        currentValue: parseAmount(form.viCurrentValue),
        acquisitionCost: parseAmount(form.viAcqCost),
        normalIncrease: parseAmount(form.viNormalIncrease),
        contribution: parseAmount(form.viContribution),
        acquisitionCause: form.viAcqCause || undefined,
        valueIncreaseReason: form.viReason,
        acquisitionDate: form.viAcqDate || undefined,
        eventDate: form.viEventDate || undefined,
        isFraudulent: form.viFraud || undefined,
      };
    case "specific_corp": {
      const isRoster = form.scMode === "roster";
      const isAuto = form.scCorporateTaxMode === "auto";
      const transactionBenefit = parseAmount(form.scTransactionBenefit);
      const giftDeduction = parseAmount(form.scGiftDeduction) || undefined; // 0이면 undefined(엔진 default 0)
      // ⓐ §45의5① 특정법인 해당성 신고값(직접+간접 합계). 미입력이면 «전달하지 않는다» —
      // 0을 보내면 single 모드에서 "판정 보류(unknown)"가 "미충족(no)"으로 뒤집혀 정상 계산이 죽는다.
      // 법 §45의5① 거래상대방·거래유형 (영 §34의5②④⑥⑦). 미선택이면 «보내지 않는다» —
      // 엔진이 "unknown"으로 판정을 보류하고 결과뷰가 고지한다(⑧이 제품 경로에서 강제한다).
      const counterparty = form.scCounterparty === "" ? undefined : form.scCounterparty;
      const transactionType = form.scTransactionType;
      const isPriceType = transactionType === "low_price" || transactionType === "high_price";
      // §43②·영 §32의4 11호 — 소급 1년 이내 «같은 호» 선행거래. 윈도 판정은 엔진이 한다
      // (UI 재계산 금지). 날짜·이익이 비면 그 행은 보내지 않는다.
      const priorTransactions = (form.scPriorTransactions ?? [])
        .filter((t) => t.date.trim() !== "" && parseAmount(t.benefit) > 0)
        .map((t) => ({ date: t.date, benefit: parseAmount(t.benefit), label: t.label.trim() || undefined }));
      const txFields = {
        counterparty,
        transactionType,
        // §45의5① 「거래한 날을 증여일로 하여」 — 폼의 공통 증여일이 곧 거래일이다.
        // §43② 1년 윈도 기준일 + §69 신고세액공제율 기준일 두 곳에 쓰인다.
        ...(form.giftDate ? { transactionDate: form.giftDate } : {}),
        ...(priorTransactions.length > 0 ? { priorTransactions } : {}),
        ...(isPriceType
          ? { marketValue: parseAmount(form.scMarketValue), consideration: parseAmount(form.scConsideration) }
          : {}),
        ...(transactionType === "debt_relief"
          ? { isDissolvingWithoutResidual: form.scIsDissolvingNoResidual }
          : {}),
      };
      const groupRatioPct = parseDecimal(form.scGroupRatioPct);
      const controllingGroupRatio =
        form.scGroupRatioPct.trim() === ""
          ? undefined
          : { numer: Math.round(groupRatioPct * 100), denom: 10_000 };

      if (isRoster && form.scShareholders && form.scShareholders.length > 0) {
        const totalShares = parseAmount(form.scTotalShares);
        const shareholders = form.scShareholders.map((sh) => ({
          id: sh.id,
          name: sh.name,
          relation: sh.relation,
          shares: parseAmount(sh.shares),
          totalShares,
          isDonor: sh.isDonor,
          // 법인주주는 「지배주주와 그 친족」(법 §45의4①)이 아니다 — relation과 무관하게 지배주주등에서 뺀다
          isRelated: !sh.isCorporate && sh.relation !== "other", // "other"=타인 → 비특수관계인
          isCorporate: sh.isCorporate,
          // §53 공제 구분 — ""(미지정)이면 «보내지 않는다». 엔진이 단일 giftDeduction으로 떨어진다
          ...(sh.donorRelation ? { donorRelation: sh.donorRelation } : {}),
          isGenerationSkip: sh.isGenerationSkip,
        }));
        // 간접출자관계 — 경유 법인의 특정법인 지분은 그 법인 «행»의 주식수다(중복 입력 금지, RC-L 회피)
        const sharesById = new Map(form.scShareholders.map((sh) => [sh.id, parseAmount(sh.shares)]));
        const intermediaryCorps = (form.scIntermediaryCorps ?? [])
          .filter((c) => c.corpShareholderId && sharesById.has(c.corpShareholderId))
          .map((c) => ({
            corpShareholderId: c.corpShareholderId,
            stakeInBeneficiary: { numer: sharesById.get(c.corpShareholderId) ?? 0, denom: totalShares },
            owners: c.owners
              .filter((o) => o.individualId)
              .map((o) => ({
                individualId: o.individualId,
                ratio: { numer: Math.round(parseDecimal(o.ratioPctStr) * 100), denom: 10_000 },
              })),
          }));
        if (isAuto) {
          // auto: 엔진이 안분. raw 4필드 전달. UI 재계산 금지.
          return {
            type: "specific_corp",
            transactionBenefit,
            shareholders,
            annualIncome: parseAmount(form.scCorpIncome),
            corporateTaxComputed: parseAmount(form.scCorpTaxAssessed),
            corporateTaxOnLandTransfer: parseAmount(form.scCorpTaxLandTransfer) || undefined,
            corporateTaxCredit: parseAmount(form.scCorpTaxDeduction) || undefined,
            giftDeduction,
            controllingGroupRatio,
            ...txFields,
            intermediaryCorps,
          };
        } else {
          // direct: corporateTax = 직접 입력 (이월결손금 0 허용 → 0 전달)
          return {
            type: "specific_corp",
            transactionBenefit,
            corporateTax: parseAmount(form.scCorporateTax),
            shareholders,
            giftDeduction,
            controllingGroupRatio,
            ...txFields,
            intermediaryCorps,
          };
        }
      }
      // single 경로 (지분율 직접 입력)
      const singleRatio = {
        numer: Math.round(parseDecimal(form.scRatioPct) * 100),
        denom: 10_000,
      };
      if (isAuto) {
        // auto: 엔진이 §34의5④2호로 안분한다. corporateTax를 «보내지 않아야» 한다 —
        // 0을 보내면 엔진의 `input.corporateTax ?? apportion(...)`이 0을 채택해 안분이 죽는다.
        // (UI가 auto에서 직접입력 칸을 숨기므로 scCorporateTax는 항상 ""→0이다.)
        return {
          type: "specific_corp",
          transactionBenefit,
          ownershipRatio: singleRatio,
          annualIncome: parseAmount(form.scCorpIncome),
          corporateTaxComputed: parseAmount(form.scCorpTaxAssessed),
          corporateTaxOnLandTransfer: parseAmount(form.scCorpTaxLandTransfer) || undefined,
          corporateTaxCredit: parseAmount(form.scCorpTaxDeduction) || undefined,
          giftDeduction,
          controllingGroupRatio,
          ...txFields,
        };
      }
      return {
        type: "specific_corp",
        transactionBenefit,
        corporateTax: parseAmount(form.scCorporateTax),
        ownershipRatio: singleRatio,
        giftDeduction,
        controllingGroupRatio,
        ...txFields,
      };
    }
    case "related_corp": {
      // string → 분수(분모 10000) 변환. ⚠️ discriminated union이라 roster 누락을 TS가 못 잡음 → grep 자가점검.
      const parseRatio = rcParseRatio;
      // §⑮ 배당공제는 고급 토글(⑤) 뒤에 있다 — 토글이 꺼져 있으면 **화면에 없는 값**이
      //   엔진에 도달하지 않도록 ④에서도 같은 술어로 막는다(3중 패턴).
      //   종전 W9 RC-E에서 매출처 행이 정확히 이 방식으로 새어 나갔다.
      const dividendOn = form.rcShowDividendDeduction;
      const shareholders = form.rcShareholders.map((row) => ({
        id: row.id,
        name: row.name,
        relation: (row.relation as "self" | "relative" | "other") || "other",
        directRatio: parseRatio(row.directRatioPctStr),
        isCorporate: row.isCorporate,
        ...(dividendOn && !row.isCorporate
          ? { dividendFromBeneficiary: parseAmount(row.dividendFromBeneficiaryStr) }
          : {}),
      }));
      //  노드 변환은 ⑧과 **같은 함수**(`buildRcIntermediaryCorps`)다 — 섹션 3 게이트(`isRcGraphVisible`)가 닫히면 빈 목록,
      //  상위 전용 법인은 `name` + 직접지분 0/1, `corpOwners`는 폼 행 id → `corpShareholderId`로 번역한다.
      const intermediaryCorps = buildRcIntermediaryCorps(form, dividendOn);
      // 폼 via(= 노드 행 id) → 엔진 via(= 그 행의 corpShareholderId). 행이 없으면 ""(⑧이 먼저 막고, 못 막은 입력은 ⑫가 막는다)
      const corpIdOfRow = new Map(form.rcIntermediaryCorps.map((r) => [r.id, r.corpShareholderId]));
      const toSec14Link = <F,>(f: { viaRowId: string; stakePctStr: string; facts: F }) => ({
        viaCorpShareholderId: corpIdOfRow.get(f.viaRowId) ?? "",
        stakeInPartner: parseRatio(f.stakePctStr),
        facts: f.facts,
      });
      const salesPartners = form.rcSalesPartners.map((row) => {
        // 빈 슬롯(«없음»)만 걷어낸 «실제로 고른 호» — ⑤·⑧이 같은 집합을 본다.
        // ⚠️ 중복은 여기서 **정규화하지 않는다**. 조용히 지우면 ⑧·⑫의 중복 가드가 UI 경로에서
        //    영원히 발화하지 못하는 「구별력 0」 코드가 된다(RC-3-i가 바로 그 형태였다).
        const rowTypes = row.exclusionTypes.filter((t) => t !== "") as RcExclusionType[];
        return {
        id: row.id,
        name: row.name,
        salesAmount: parseAmount(row.salesAmountStr),
        isRelated: row.isRelated,
        // ⑤ 렌더 게이트를 그대로 미러링한다(3중 패턴) —
        //   과세제외유형 select: `row.isRelated &&`
        //   §⑭ 블록(1·2·3·4호): `isRcSec14Visible(row)` = 특수관계 && ⑩ 호가 없거나 전부 ⑩3호(재산세제과-228 — ⑩3호 잔여에 ⑭)
        // 종전에는 게이트 없이 그대로 보내, 특수관계를 껐다 켜며 남은 **화면에 없는 값**이
        // 엔진까지 도달했다(⑧validate도 같은 술어로 건너뛰어 차단되지 않았다).
        // 🔴 RC-3-i: 영 §34의3⑩ 후단 「동시에 해당하는 경우에는 더 큰 금액으로 한다」 —
        //    한 매출액이 여러 호에 동시 해당할 수 있으므로 배열로 보낸다.
        exclusionTypes: row.isRelated && rowTypes.length > 0 ? rowTypes : undefined,
        // §⑩3호가 «선택된 호 중에 있으면» 의미가 있다(다른 호는 전액 제외라 곱할 비율이 없다).
        beneficiaryStakeInPartner:
          row.isRelated && rowTypes.includes("sec10_3")
            ? parseRatio(row.beneficiaryStakePctStr)
            : undefined,
        // §⑭1호 — ⑭는 ⑩ 미해당 매출처만 대상이므로 ⑭3호 블록과 같은 렌더 게이트를 쓴다.
        intermediaryCorpShareholderId: isRcSec14Visible(row) ? row.intermediaryCorpShareholderId || undefined : undefined,
        rulingShareholderStakes:
          isRcSec14Visible(row) && row.rulingStakes.length > 0
            ? row.rulingStakes.map((s) => ({
                shareholderId: s.shareholderId,
                ratio: parseRatio(s.ratioPctStr),
              }))
            : undefined,
        // §⑭2호·4호 — ⑭ 박스의 렌더 게이트(`isRcSec14Visible`)와 같은 술어로만 전송한다(3중 패턴). 선언(facts) OFF도 그대로
        // 전송한다 — 불성립 판정은 엔진이 하고 ⑧은 차단하지 않는다(「모름」=혜택 불성립). 값이 없으면 키 자체가 없다.
        ...(isRcGraphVisible(form) && isRcSec14Visible(row) && row.sec14n2 ? { sec14n2: toSec14Link(row.sec14n2) } : {}),
        ...(isRcGraphVisible(form) && isRcSec14Visible(row) && row.sec14n4 ? { sec14n4: toSec14Link(row.sec14n4) } : {}),
        };
      });
      return {
        type: "related_corp",
        // §45의3③ 「수혜법인의 해당 사업연도 종료일을 증여시기로 본다」 — 폼의 공통 날짜가
        //   이 조문에서는 «거래일»이 아니라 «사업연도 종료일»이다(⑤ 라벨이 그렇게 안내한다).
        ...(form.giftDate ? { fiscalYearEndDate: form.giftDate } : {}),
        enterpriseSize: (form.rcEnterpriseSize || "small") as "small" | "medium" | "large",
        totalSales: parseAmount(form.rcTotalSalesStr),
        preTaxAdjOperatingIncome: parseAmount(form.rcPreTaxAdjOperatingIncomeStr),
        taxableIncome: parseAmount(form.rcTaxableIncomeStr),
        corporateTaxNet: parseAmount(form.rcCorporateTaxNetStr),
        // 외국법인·외국인투자기업 수혜법인 사실 선언(영 §34의3① 본문) — ON일 때만 키를 보낸다(OFF·누락 = 현행 계산)
        ...(form.rcBeneficiaryForeign ? { beneficiaryForeignExcluded: true } : {}),
        ...(dividendOn ? { distributableProfit: parseAmount(form.rcDistributableProfitStr) } : {}),
        shareholders,
        intermediaryCorps,
        salesPartners,
      };
    }
    case "business_opportunity": {
      const sales = form.boProfitMode === "sales_ratio";
      const settle = form.boCalcMode === "settlement";
      const byStatement = form.boProfitInputMode === "statement";
      const rosterRatios = isBoRosterMode(form) ? boRosterRatios(form) : null;
      // 정산 모드에서는 당초 배당 공제(영 ⑤)를 싣지 않는다 — 정산은 영 ⑥(합계 배당·사업연도별 배당가능이익)만 쓴다
      const dividendOn = !settle && form.boShowDividend && parseAmount(form.boDividendIncome) > 0;
      const settleDividendOn = settle && form.boSettleShowDividend && parseAmount(form.boSettleDividendIncome) > 0;
      return {
        type: "business_opportunity",
        // 법 §45의4① 증여시기 = 개시사업연도 종료일 — 폼의 공통 날짜(⑤ 라벨이 그렇게 안내한다)
        ...(form.giftDate ? { fiscalYearEndDate: form.giftDate } : {}),
        fiscalYearMonths: parseAmount(form.boFiscalYearMonths),
        profitMode: form.boProfitMode,
        // 손익 명세면 이익 칸 대신 명세만 싣는다 — 엔진이 이익을 계산한다(boEffectiveProfitFields)
        ...(byStatement
          ? { statement: buildBoStatement(form.boProfitMode, form.boTotalSales, form.boDivisionSales, form.boStatement) }
          : sales
            ? {
                totalOperatingProfit: parseAmount(form.boTotalOperatingProfit),
                divisionSales: parseAmount(form.boDivisionSales),
                totalSales: parseAmount(form.boTotalSales),
              }
            : { divisionProfit: parseAmount(form.boDivisionProfit) }),
        corpTaxComputed: parseAmount(form.boCorpTaxComputed),
        corpTaxCredits: parseAmount(form.boCorpTaxCredits),
        corpIncome: parseAmount(form.boCorpIncome),
        // 주주 명부 모드면 명부를 싣고 비율 3종은 명부에서 계산한 값을 보낸다(엔진도 명부로 다시 계산해 이 값은 쓰지 않는다).
        // 명부에 오류가 있으면 0/1 — ⑧이 먼저 막고 못 막은 입력은 ⑫가 막는다
        ...(isBoRosterMode(form)
          ? {
              roster: buildBoRoster(form),
              doneeRatio: rosterRatios?.doneeRatio ?? { numer: 0, denom: 1 },
              doneeIndirectRatio: rosterRatios?.doneeIndirectRatio ?? { numer: 0, denom: 1 },
              groupRatio: rosterRatios?.groupRatio ?? { numer: 0, denom: 1 },
            }
          : {
              doneeRatio: { numer: Math.round(parseDecimal(form.boDoneeRatioPct) * 100), denom: 10_000 },
              // 빈칸 = 직접·간접 구분 없음(합계 한 칸) — 0을 넣으면 전부 직접보유로 적는다
              ...(form.boDoneeIndirectRatioPct.trim() !== ""
                ? { doneeIndirectRatio: { numer: Math.round(parseDecimal(form.boDoneeIndirectRatioPct) * 100), denom: 10_000 } }
                : {}),
              groupRatio: { numer: Math.round(parseDecimal(form.boGroupRatioPct) * 100), denom: 10_000 },
            }),
        providerRelated: form.boProviderRelated,
        providerIsSme: form.boProviderIsSme,
        providerOwnedByBeneficiary50: form.boProviderOwnedByBeneficiary50,
        provisionMethodMet: form.boProvisionMethodMet,
        ...(dividendOn
          ? { dividendIncome: parseAmount(form.boDividendIncome), distributableProfit: parseAmount(form.boDistributableProfit) }
          : {}),
        ...(settleDividendOn ? { distributableProfit: parseAmount(form.boDistributableProfit) } : {}),
        ...(settle
          ? {
              settlement: {
                provisionDate: form.boProvisionDate,
                years: form.boSettleYears.map((y) => ({
                  fiscalYearEndDate: y.endDate,
                  months: parseAmount(y.months),
                  ...(byStatement
                    ? { statement: buildBoStatement(form.boProfitMode, y.totalSales, y.divisionSales, y.statement) }
                    : sales
                      ? {
                          totalOperatingProfit: parseAmount(y.totalOperatingProfit),
                          divisionSales: parseAmount(y.divisionSales),
                          totalSales: parseAmount(y.totalSales),
                        }
                      : { divisionProfit: parseAmount(y.divisionProfit) }),
                  corpTaxComputed: parseAmount(y.corpTaxComputed),
                  corpTaxCredits: parseAmount(y.corpTaxCredits),
                  corpIncome: parseAmount(y.corpIncome),
                  ...(settleDividendOn ? { distributableProfit: parseAmount(y.distributableProfit) } : {}),
                })),
                ...(settleDividendOn ? { dividendIncome: parseAmount(form.boSettleDividendIncome) } : {}),
                ...(form.boSettleShow453 && parseAmount(form.boSettle453Profit) > 0
                  ? { concurrent45_3Profit: parseAmount(form.boSettle453Profit) }
                  : {}),
                initialDeemedValue: parseAmount(form.boInitialDeemedValue),
                initialTaxPaid: parseAmount(form.boInitialTaxPaid),
                filedOnTime: form.boSettleFiledOnTime,
                honestFilingConfirm: form.corpHonestFilingConfirm,
              },
            }
          : {}),
      };
    }
    default:
      return null;
  }
}
