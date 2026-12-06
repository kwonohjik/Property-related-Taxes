/**
 * estate-item-valuation — EstateItem 평가액 도출 헬퍼
 *
 * Plan estate-card-followup §FU-1 사전 분리.
 * PropertyValuationForm·chip-config 등 다수 모듈이 공유.
 * 순환 의존 회피 + [[single-source-engine-helper]] 정책.
 */

import { parseISO, differenceInYears } from "@/lib/tax-engine/utc-date";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { computeStockValuation } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import {
  evaluateEstateItem,
  resolveSuperficiesTenureYears,
  resolveIntangibleRemainingYears,
  injectSavingsAccrualIfAuto,
  computeCryptoUnitPrice,
  injectCryptoUnitPriceIfTimeseries,
} from "@/lib/tax-engine/property-valuation";
import { computeCryptoValuatedAmount } from "@/lib/tax-engine/property-valuation";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import type { ValuationMethod } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveAnnuityYears } from "@/lib/tax-engine/valuation-annuity-core";
import { resolvePeriodicYears } from "@/lib/tax-engine/property-valuation-periodic";
import { computeCollectiveInvestmentValue } from "@/lib/tax-engine/property-valuation-fund";
import { resolveSavingsStatutoryValue } from "@/lib/tax-engine/property-valuation-deposit";
import { resolveStockMarketValuePremium } from "@/lib/tax-engine/property-valuation/stock-market-value-premium";

// Re-export so buildInput / buildGiftTaxInput callers use a single import source
export { injectSavingsAccrualIfAuto, injectCryptoUnitPriceIfTimeseries };

/**
 * 자산 카드별 "효과 평가액" — **부동산 엔진 단일 진실 위임**(estate-valuation-single-source).
 * TotalEstimatedValue·사이드바·chip-config·테이블·협의분할 배분 공통 사용.
 *
 * hybrid 위임 (2026-06-22, Do 환류):
 *   - 부동산(land/building/apartment): evaluateEstateItem(item, valuationDate).valuatedAmount로 위임 →
 *     §61⑤ 임대료환산·미임대(공실) 특례·§66 담보채권 하한·부수토지(경로 B)·§60 우선순위까지 엔진과
 *     동일 반영. 종전 경량 추정은 이들을 누락해 사이드바·칩·미리보기가 결과 화면(엔진값)과 어긋났음(dual-truth 해소).
 *   - 주식(listed/unlisted): §60 명시 시가/감정/매매 우선(최대주주면 §63③ 할증 — resolveStockMarketValuePremium), 없으면 computeStockValuation(item, valuationDate).
 *     evaluateAllEstateItems는 valuationDate 인자가 없어 V2 evaluationDate fallback이 소실되므로 위임 안 함.
 *   - deposit: leaseDeposit (evaluateRentalConversion은 leaseDeposit<=0 throw → 직접 처리로 회피).
 *   - cash·financial·기타: §60 명시값 우선 chain (엔진 evaluateCash/Financial=marketValue만과 실무 정합).
 *
 * 설계 환류: 초안의 "전 카테고리 evaluateEstateItem 위임"은 financial·무효 category에서 §60 chain과 갈려
 *   기존 동작(전 category 공통 우선순위)을 깸 → **부동산만 위임**으로 축소(나머지 §60 chain 보존).
 */
/**
 * 지상권 잔존연수 합성 (§61③) — 엔진 단일진실 resolveSuperficiesTenureYears 위임.
 * override 우선, 미입력은 0(validate가 차단). 엔진 evaluateSuperficies가 소비할 superficiesRemainingYears 주입.
 * lib/calc 입력빌드(buildInput/buildGiftTaxInput)·사이드바 추정 공용. (mirror-pattern: store 미러링 아님 — 빌드시 합성)
 */
export function injectSuperficiesRemainingYears(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "superficies") return item;
  if (item.superficiesRemainingYearsOverride != null) {
    // 음수/소수 override 정규화 — 엔진(Math.max(0,trunc))·validate(int positive)와 3중 일관
    return {
      ...item,
      superficiesRemainingYears: Math.max(0, Math.trunc(item.superficiesRemainingYearsOverride)),
    };
  }
  if (!item.superficiesSetDate || !valuationDateISO || item.superficiesStructureType == null) {
    return { ...item, superficiesRemainingYears: 0 }; // 미입력 — validate 차단
  }
  const setDate =
    typeof item.superficiesSetDate === "string"
      ? parseISO(item.superficiesSetDate)
      : item.superficiesSetDate;
  const years = resolveSuperficiesTenureYears({
    agreed: !!item.superficiesAgreed,
    structureType: item.superficiesStructureType,
    agreedYears: item.superficiesAgreedYears,
    setDate,
    valuationDate: parseISO(valuationDateISO),
  });
  return { ...item, superficiesRemainingYears: years };
}

/**
 * 무체재산권 잔존연수 합성 (§64·규§19③) — 엔진 단일진실 resolveIntangibleRemainingYears 위임.
 * override 우선, appraisal 모드·미입력은 0(validate 차단). evaluateIntangibleIp가 소비.
 * (mirror-pattern: store 미러링 아님 — 빌드시 합성)
 */
export function injectIntangibleRemainingYears(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "intangible_ip") return item;
  if (item.intangibleRemainingYearsOverride != null) {
    // 엔진(clamp 0~20)·validate(int positive)와 3중 일관
    return {
      ...item,
      intangibleRemainingYears: Math.max(0, Math.min(20, Math.trunc(item.intangibleRemainingYearsOverride))),
    };
  }
  // 감정가액 모드는 잔존연수 무관
  if (!item.intangibleIpType || item.intangibleIncomeMode === "appraisal") {
    return { ...item, intangibleRemainingYears: 0 };
  }
  const isCopyright = item.intangibleIpType === "copyright";
  const base = isCopyright ? item.intangibleAuthorDeathDate : item.intangibleOriginDate;
  if (!base || !valuationDateISO) {
    return { ...item, intangibleRemainingYears: 0 }; // 미입력 — validate 차단
  }
  const baseDate = typeof base === "string" ? parseISO(base) : base;
  const years = resolveIntangibleRemainingYears({
    type: item.intangibleIpType,
    originDate: isCopyright ? undefined : baseDate,
    authorDeathDate: isCopyright ? baseDate : undefined,
    valuationDate: parseISO(valuationDateISO),
  });
  return { ...item, intangibleRemainingYears: years };
}

/**
 * 채권 평가기준일 주입 — 엔진 evaluateReceivable이 회수일 연수(n)·적정할인율 lookup에 사용.
 * gift-api/InheritanceTaxForm 입력빌드에서 superficies 합성과 동시 호출 (engine 경로 단일화).
 */
export function injectReceivableValuationDate(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "receivable") return item;
  return { ...item, receivableValuationDate: valuationDateISO };
}

/**
 * 전환사채등 평가기준일 주입 — 엔진 evaluateConvertibleBond이 적정할인율 lookup·발생이자/배당차액 일수 산정에 사용.
 * gift-api/InheritanceTaxForm 입력빌드에서 superficies·receivable 합성과 동시 호출 (engine 경로 단일화).
 */
export function injectCbValuationDate(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "convertible_bond") return item;
  return { ...item, cbValuationDate: valuationDateISO };
}

const toUtcDate = (d: Date | string): Date => (d instanceof Date ? d : parseISO(d));

/**
 * 신탁수익권 수익 회차수(연수) 합성 (§61②) — 엔진 단일진실 resolveAnnuityYears 위임.
 * 평가기준일~수익만기 / 미정 시 §62 준용(무기 20·종신 기대여명). override 우선.
 * 첫 수익 지급일이 있으면(유기·override 없음): 회차 = 첫 지급일~만기일 매년 1회(만기일 포함),
 *   첫 수익까지 연수 = 평가기준일~첫 지급일(1년 미만 버림 — 국세청 재삼46014-3077 「1년미만의 기간은
 *   경과연수에 포함되지 아니」, 구 상증칙 §16② 산식 회신. 현행 규정에서도 국세청이 같은 회신을 참고로 제시:
 *   서면-2019-상속증여-0012(상속증여세과-247, 2019.3.20.) 상증령 §62 유기정기금 경과연수 질의.
 *   n의 기산점은 평가기준일(증여일) — 재삼46014-1913(1997.8.7.) 「n은 증여일부터의 경과연수」).
 * (mirror-pattern: store 미러링 아님 — 빌드시 합성. evaluateTrustBenefit가 소비)
 */
export function injectTrustBenefitRemainingYears(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "trust_benefit") return item;
  const finite = (item.trustAnnuityType ?? "finite") === "finite";
  if (finite && item.trustRemainingYearsOverride == null && item.trustFirstIncomeDate && valuationDateISO) {
    const first = toUtcDate(item.trustFirstIncomeDate);
    const count = item.trustIncomeMaturityDate
      ? Math.max(0, differenceInYears(toUtcDate(item.trustIncomeMaturityDate), first) + 1)
      : 0;
    const offset = Math.max(0, differenceInYears(first, parseISO(valuationDateISO)));
    return { ...item, trustRemainingYears: count, trustFirstIncomeYears: offset, trustValuationDate: valuationDateISO };
  }
  const years = resolveAnnuityYears({
    kind: item.trustAnnuityType ?? "finite",
    override: item.trustRemainingYearsOverride,
    maturityDate: item.trustIncomeMaturityDate,
    valuationDate: valuationDateISO,
    gender: item.trustBeneficiaryGender,
    age: item.trustBeneficiaryAge,
  });
  return { ...item, trustRemainingYears: years, trustFirstIncomeYears: undefined, trustValuationDate: valuationDateISO };
}

/**
 * 정기금 잔존연수·평가기준일 합성 (§62) — 엔진 단일진실 resolvePeriodicYears 위임.
 * 유기=평가기준일~만기 / 종신=기대여명 floor(2011.1.1. 전 75세까지) / 무기=미사용(1년분×20). override 우선.
 * 평가기준일은 엔진의 시기 판정(이자율·일시금 단서)용으로 함께 주입.
 */
export function injectPeriodicRemainingYears(
  item: EstateItem,
  valuationDateISO?: string,
): EstateItem {
  if (item.category !== "periodic_payment") return item;
  const years = resolvePeriodicYears(item, valuationDateISO);
  return { ...item, periodicRemainingYears: years, periodicValuationDate: valuationDateISO };
}

export function computeEffectiveValuation(
  item: EstateItem,
  valuationDate?: string,
): number {
  // 부동산: 엔진 권위값 위임 (임대료환산·미임대·담보하한·부수토지·§60 우선순위 전부 반영)
  if (
    item.category === "real_estate_land" ||
    item.category === "real_estate_building" ||
    item.category === "real_estate_apartment"
  ) {
    try {
      return evaluateEstateItem(item, valuationDate).valuatedAmount;
    } catch {
      return 0; // 부분입력 throw 가드 — 입력 단계 추정
    }
  }
  // 주식: §60 시가 우선 후 §63 보충평가(valuationDate fallback 보존)
  if (item.category === "listed_stock" || item.category === "unlisted_stock") {
    // §60② 시가 — 최대주주면 §63③ 할증까지(엔진 resolveEstateItemValue와 같은 헬퍼)
    const stockMv = resolveStockMarketValuePremium(item, valuationDate);
    if (stockMv) return stockMv.amount;
    return computeStockValuation(item, valuationDate);
  }
  // 지상권: 잔존연수 합성 후 엔진 위임 (§61③, single-source — dual-truth 아님)
  if (item.category === "superficies") {
    try {
      return evaluateEstateItem(injectSuperficiesRemainingYears(item, valuationDate)).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // 무체재산권: 잔존연수 합성 후 엔진 위임 (§64, single-source)
  if (item.category === "intangible_ip") {
    try {
      return evaluateEstateItem(injectIntangibleRemainingYears(item, valuationDate)).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // 채권: 평가기준일 주입 후 엔진 위임 (§58②, single-source — n·할인율 산정)
  if (item.category === "receivable") {
    try {
      return evaluateEstateItem({ ...item, receivableValuationDate: valuationDate }).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // 전환사채등: 평가기준일 주입 후 엔진 위임 (§58의2, single-source — 할인율·일수 산정)
  if (item.category === "convertible_bond") {
    try {
      return evaluateEstateItem({ ...item, cbValuationDate: valuationDate }).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // 신탁수익권: 수익 회차수 합성 후 엔진 위임 (§61, single-source)
  if (item.category === "trust_benefit") {
    try {
      return evaluateEstateItem(injectTrustBenefitRemainingYears(item, valuationDate)).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // 정기금받을권리: 잔존연수 합성 후 엔진 위임 (§62, single-source)
  if (item.category === "periodic_payment") {
    try {
      return evaluateEstateItem(injectPeriodicRemainingYears(item, valuationDate)).valuatedAmount;
    } catch {
      return 0; // 부분입력 가드
    }
  }
  // deposit: 임대보증금 액면
  if (item.category === "deposit") {
    return item.leaseDeposit ?? 0;
  }
  // financial: §63④ 예금·저금·적금 평가 (mode 분기 — 정밀평가는 §22 기준액과 같은 헬퍼)
  if (item.category === "financial") {
    // 집합투자증권(상증령 §58③): 기준가격 × 좌수 — 엔진과 같은 헬퍼
    if (item.financialKind === "collective_investment") return computeCollectiveInvestmentValue(item);
    return resolveSavingsStatutoryValue(item, valuationDate) ?? item.marketValue ?? 0;
  }
  // 가상화폐(가상자산): §60② 단가 × 수량 (엔진 computeCryptoUnitPrice 재사용 — dual-truth 아님)
  if (item.category === "crypto_asset") {
    const mode = item.cryptoValuationMode ?? "direct";
    let unit: number | undefined;
    if (mode === "timeseries") {
      unit =
        item.cryptoUnitPriceComputed ??
        (item.cryptoDailyPrices?.length
          ? computeCryptoUnitPrice(item.cryptoDailyPrices)
          : undefined);
    } else {
      unit = item.cryptoUnitPrice;
    }
    return unit != null
      ? computeCryptoValuatedAmount(unit, item.cryptoQuantity ?? 0) // 엔진과 같은 산식(부동소수 곱 1원 절사오차 회피)
      : (item.marketValue ?? 0);
  }
  // cash·기타: §60 명시값 우선 (marketValue > 감정 > 매매 > 기준시가)
  return (
    item.marketValue ?? item.appraisedValue ?? item.similarSalesValue ?? item.standardPrice ?? 0
  );
}

/**
 * 재산 카드 「적용 방법」 — 서버 결과(evaluateEstateItem)와 같은 평가방법.
 *
 * 평가기준일에서 파생되는 값(잔존연수·평가기준일)을 computeEffectiveValuation과 같은 헬퍼로 주입한 뒤
 * 엔진에 위임한다. 재산 종류를 보지 않는 resolveValuationMethod로 정하면 가상자산·예금 법정평가·
 * 집합투자증권·무체재산권 취득가액이 「보충적 평가」로 보였다.
 * 주식은 서버와 같은 evaluateAllEstateItems 경로(상장=시가 · 비상장=보충적 평가).
 *
 * @returns 엔진이 부분입력으로 던지면 null — 화면은 「적용 방법」 줄을 숨긴다(추정 라벨을 보이지 않는다).
 */
export function computeEffectiveValuationMethod(
  item: EstateItem,
  valuationDate?: string,
): ValuationMethod | null {
  if (item.category === "listed_stock" || item.category === "unlisted_stock") {
    // 주식은 evaluateEstateItem이 아니라 서버와 같은 evaluateAllEstateItems 경로(V1·V2 라우팅 포함)
    try {
      return evaluateAllEstateItems([item], valuationDate)[0].method;
    } catch {
      return null;
    }
  }
  const prepared =
    item.category === "superficies"
      ? injectSuperficiesRemainingYears(item, valuationDate)
      : item.category === "intangible_ip"
        ? injectIntangibleRemainingYears(item, valuationDate)
        : item.category === "receivable"
          ? { ...item, receivableValuationDate: valuationDate }
          : item.category === "convertible_bond"
            ? { ...item, cbValuationDate: valuationDate }
            : item.category === "trust_benefit"
              ? injectTrustBenefitRemainingYears(item, valuationDate)
              : item.category === "periodic_payment"
                ? injectPeriodicRemainingYears(item, valuationDate)
                : item;
  try {
    return evaluateEstateItem(prepared, valuationDate).method;
  } catch {
    return null;
  }
}
