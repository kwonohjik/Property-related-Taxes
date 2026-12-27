/**
 * 직전연도 종합부동산세상당액 계산 (세부담상한 — 종합부동산세법 시행령 §5②)
 *
 * 별지 제35호서식 부표("직전연도 종합부동산세상당액 계산서", 구 별지 제5호서식 부표 — 칸 번호 ①~⑫ 같음) 재현 모듈.
 * 직전연도 공시가격으로부터 직전연도 세법(공정시장가액비율·세율·기본공제)을 적용해
 * 재산세상당액 + 종합부동산세상당액을 산출한다.
 *
 * 시행령 §5② 축자 (KoreanLaw 2026-06-12·2026-12-16):
 *   - 직전 연도 「지방세법」(§110③·§111③·§112①2호 제외)을 적용한 재산세액상당액
 *     → §111의2(1세대 1주택 세율 특례)는 제외 목록에 없으므로 직전연도 상당액에 포함된다(②2호 후단도 같다).
 *   - 직전 연도 종부세법(§10 제외)을 적용한 종부세액상당액
 *   - 1세대1주택자는 "직전 연도 과세기준일 현재 연령 및 주택 보유기간"을 적용 (재판정)
 *
 * G-5 (Min): 종부세법 §9③ 괄호 + 구 지방세법 §122 단서 — 당해연도 ⓐ(부과 재산세)의 상한.
 *   ⓐ = min(당해 표준세율 재산세, 직전 재산세상당액 × §122 구간 상한율).
 *
 * 범위: 직전연도 일반/1세대1주택 + 다주택 중과(isMultiHouseRate 자동 판정 — taxableHouseCount·isMultiHouseInAdjustedArea 입력 시 housingBracketsMulti 분기).
 */

import { applyRate, truncateToTenThousand, safeMulDivRound, safeMultiplyThenDivide } from "./tax-utils";
import { PROPERTY_CONST } from "./legal-codes";
import { getPriorYearParams } from "./data/comprehensive-historical";
import { getPropertyFmrForProration } from "./data/comprehensive-historical";
import { isMultiHouseRate } from "./data/comprehensive-historical";
import {
  calcHousingTax,
  getHousingStandardRateBracket,
  getHousingSpecialRateBracket,
  isOneHouseSpecialRateYear,
} from "./property-tax";
import { calcHousingTaxAmount } from "./comprehensive-tax";
import { getSeniorRate, getLongTermRate, applyEffectiveFactor, toAppurtenantFraction } from "./comprehensive-tax-helpers";
import { applyOneHouseDeductionFrom2027 } from "./comprehensive-tax-helpers";
import { RESIDENCE_DEDUCTION_FIRST_YEAR, resolveHousingDeduction2027 } from "./comprehensive-basic-deduction";
import { PERIOD_CREDIT_FIRST_YEAR } from "./comprehensive-period-credit";
import { COMPREHENSIVE_CONST } from "./legal-codes";
import type {
  PreviousYearAutoInput,
  PreviousYearEquivalentResult,
  PriorPropertyTaxLine,
  PropertyTaxCredit,
} from "./types/comprehensive.types";

/**
 * 직전연도 종합부동산세상당액 계산.
 *
 * @param auto        직전연도 자동계산 입력 (공시가격·1주택 여부·연령·취득일·감면율)
 * @param currentYear 당해 과세귀속연도 (직전연도 = currentYear − 1)
 *
 * @param opts.oneHouseSpecial 직전연도 재산세상당액에 지방세법 §111의2 1세대 1주택 특례세율을 적용할지.
 *        호출측이 당해 재산세 경로와 같은 술어(개인·1세대1주택·합산배제 포함 주택 1채)로 판정해 전달한다.
 *        직전연도가 [FIRST_YEAR, LAST_YEAR] 밖이면 값과 무관하게 표준세율. 기본 false(직접 호출 하위호환).
 *
 * 법령 원칙3: 세부담상한 직전연도 상당액 계산 시, 직전연도 감면 여부와 무관하게
 * "해당연도 감면비율"을 적용한다 (교재 사례2 ④나① 1,530,000 × (1−25%) = 1,147,500).
 * → auto.reductionRate에 해당연도 감면율을 전달할 것 (PreviousYearAutoInput.reductionRate).
 */
export function calcPreviousYearEquivalent(
  auto: PreviousYearAutoInput,
  currentYear: number,
  opts?: {
    oneHouseSpecial?: boolean;
    /** 부부 공동명의 1주택자 특례(§10의2) / 특례 없이 각자 납부(§8①2호) — 직전연도 2027 이후의 공제를 가른다 */
    isJointSpecial?: boolean;
    isSpouseJointSeparate?: boolean;
    /** 과세표준합산주택의 §8⑤ 의제 유형 — priorHouseValues와 같은 순서 */
    section8para4Types?: (string | undefined)[];
    /** 의제 문언이 §7①1호를 인용하는 조특법 주택인가 — 납세의무 기준 14억 */
    deemedBySection7?: boolean;
  },
): PreviousYearEquivalentResult {
  const py = currentYear - 1;
  const p = getPriorYearParams(py);
  // 직전연도 과세기준일 = 직전연도 6월 1일 (연령·보유기간 재판정)
  const priorAssessmentDate = new Date(Date.UTC(py, 5, 1));

  // D-4 (D 지점): 감면율·지분율 결합 effectiveFactor 적용
  // 직전연도 공시가격에 해당연도 감면율+지분율을 effectiveFactor로 결합 (종부세 과표·②ⓒ분모용)
  const rate = auto.reductionRate ?? 0;
  const ratio = auto.ownershipRatio;
  // 사례6: 직전 건물·부속토지 시가표준액 안분 분수 (당해와 독립 — 직전 시가표준액 기준)
  const appurtenant = toAppurtenantFraction(auto.appurtenantSplit);
  // 직전 주택군 — priorHouseValues 우선, 미입력 시 [assessedValue] 단일(하위호환).
  // priorSum = 종부세 과표·ⓑ분모용 합산(단일 원천 — assessedValue와의 이중 입력 불일치 차단).
  const priorHouses =
    auto.priorHouseValues && auto.priorHouseValues.length > 0
      ? auto.priorHouseValues
      : [auto.assessedValue];
  const priorSum = priorHouses.reduce((a, b) => a + b, 0);
  // 주택별 감면율·지분율 — priorHouse{ReductionRates,OwnershipRatios} 인덱스 정합.
  //   미입력 시 단일 rate/ratio fallback(하위호환 — 단일 감면 사례4 등 동작 보존).
  //   주택별 감면이 다른 다주택(사례9 서초 30%·강남 0%·안양 0%)을 정확 반영.
  const houseRate = (i: number) => auto.priorHouseReductionRates?.[i] ?? rate;
  const houseRatio = (i: number) => auto.priorHouseOwnershipRatios?.[i] ?? ratio ?? 1;
  // 종부세 과표·ⓑ분모용 = 주택별(감면후·지분반영) 공시 Σ (합산 단일 감면 아님 — 주택별 감면 결합 후 합).
  const effectiveAssessedValue = priorHouses.reduce(
    (sum, v, i) => sum + applyEffectiveFactor(v, houseRate(i), houseRatio(i), appurtenant),
    0,
  );

  // ── (1) 재산세 공제 전 종부세액 ──
  // ② 공제금액 (1주택 시 추가공제 포함 합계)
  //   직전연도가 2027 이후면 그 해의 법대로 거주별 공제와 납세의무 기준(§7①·§8①)을 쓴다. 영 §5②은 「해당 연도의
  //   과세표준합산주택」만 직전연도에 소유한 것으로 보므로 기준과 비교하는 금액에도 그 주택만 넣는다.
  const priorS84 = auto.priorSection8Para4Value ?? 0;
  const deduction2027 =
    py >= RESIDENCE_DEDUCTION_FIRST_YEAR
      ? resolveHousingDeduction2027({
          oneHouseBasis: !auto.isOneHouseOwner ? null : opts?.isJointSpecial ? "joint_special" : priorS84 > 0 && !opts?.deemedBySection7 ? "deemed" : "actual",
          isSpouseJointSeparate: opts?.isSpouseJointSeparate ?? false,
          thresholdValue: effectiveAssessedValue,
          houses: priorHouses.map((v, i) => ({
            value: applyEffectiveFactor(v, houseRate(i), houseRatio(i), appurtenant),
            residenceStatus: auto.priorHouseResident?.[i] ? "resident" : "non_resident",
            section8para4Type: opts?.section8para4Types?.[i],
          })),
        })
      : undefined;
  const basicDeduction =
    deduction2027?.amount ?? (auto.isOneHouseOwner ? p.basicDeductionOneHouse : p.basicDeductionGeneral);
  // ③ 공정시장가액비율 (2021 = 0.95)
  const fairMarketRatio = p.fairMarketRatioHousing;
  // ④ 종부세 과세표준 = trunc10k(floor((감면후 ① − ②) × ③)) — applyRate: 0.7 실수 곱은 만원을 잃는다
  // D 지점: effectiveAssessedValue 기준으로 taxBase 산정
  const belowThreshold = deduction2027 !== undefined && !deduction2027.exceedsThreshold;
  const afterDeduction = belowThreshold ? 0 : Math.max(effectiveAssessedValue - basicDeduction, 0);
  const taxBase = truncateToTenThousand(applyRate(afterDeduction, fairMarketRatio));
  // ⑤⑥ 누진세율 — 직전연도 다주택 중과 분기 (시행령 §5② 직전연도 세법 적용)
  //   조정 2주택(≤2022) 또는 3주택 이상 → housingBracketsMulti. 미입력 = 일반(하위호환).
  const houseCount =
    auto.taxableHouseCount ?? auto.priorHouseValues?.length ?? 1;
  const useMulti = isMultiHouseRate(
    py,
    houseCount,
    auto.isMultiHouseInAdjustedArea ?? false,
  );
  const { calculatedTax, appliedRate, progressiveDeduction } = calcHousingTaxAmount(
    taxBase,
    useMulti ? p.housingBracketsMulti : p.housingBracketsGeneral,
  );

  // ── (2) 종합부동산세 상당액 ──
  // 직전연도 재산세 FMR (2021 1주택 특례 없음 → 60%, getPropertyFmrForProration이 분기)
  //   부부 각자 납부도 재산세에서는 세대가 1주택이라 1세대1주택 비율을 쓴다(지방세법 시행령 §109①2호 단서·§110의2)
  const propertyFMR = getPropertyFmrForProration(py, auto.isOneHouseOwner || opts?.isSpouseJointSeparate === true);
  // §111의2 특례세율 적용 연도 — 법률 제17769호 부칙(2021~2026 성립분). v ≤ 9억 판정은 calcHousingTax가 수행.
  const specialRateYear = isOneHouseSpecialRateYear(py);
  const useSpecialRate = (opts?.oneHouseSpecial ?? false) && specialRateYear;
  // ⑦ 재산세상당액 = 직전연도 지방세법 재산세 (영 §5②1호 — 1세대1주택은 §111의2 특례세율, 그 외 표준세율. 감면전 원공시 기준으로 먼저 산출)
  //   ★ 주택별 합산 — 누진세율이므로 합산 단일(priorSum) ≠ 주택별 합산. 교재 사례4 나① 4,740,000
  //     = 12억(2,250,000) + 13억(2,490,000). 단일 25억(5,370,000) 아님.
  //   C 지점: 세율(표준 또는 §111의2 특례) 산출 후 × factor = 감면후 재산세상당액 (교재 1,530,000 × 0.75 = 1,147,500)
  // D-5 (C 지점): 주택별 표준세율 재산세 산출 후 주택별 감면·지분 결합 → 합산
  //   (④나① = Σ 주택별[표준세율 재산세 × factor_i]). 주택별 감면율 상이 케이스 정확(사례9).
  //   주택별 내역(propertyTaxBreakdown)은 산출근거 표시용 echo — 합계(propertyTaxEquiv)는 동일.
  const propertyTaxBreakdown: PriorPropertyTaxLine[] = [];
  const propertyTaxEquiv = priorHouses.reduce((sum, v, i) => {
    const base = Math.floor((v * Math.round(propertyFMR * 100)) / 100);
    const housing = calcHousingTax(base, v, useSpecialRate);
    const std = housing.tax; // 변수명은 이력 호환 — 특례 적용 시 특례세율 산출세액(PriorPropertyTaxLine.standardTax 주석)
    const bracket = housing.oneHouseSpecialApplied
      ? getHousingSpecialRateBracket(base)
      : getHousingStandardRateBracket(base);
    const reduced = applyEffectiveFactor(std, houseRate(i), houseRatio(i), appurtenant);
    propertyTaxBreakdown.push({
      assessedValue: v,
      taxBase: base,
      standardTax: std,
      reductionRate: houseRate(i),
      ownershipRatio: houseRatio(i),
      reducedTax: reduced,
      oneHouseSpecialApplied: housing.oneHouseSpecialApplied,
      appliedRate: bracket.rate,
      progressiveDeduction: bracket.deduction,
    });
    return sum + reduced;
  }, 0);

  // ②ⓒ 분모(총표준세율재산세액)도 감면후 유효 공시가격 기준 (D 지점 연쇄)
  // 교재 ④나②ⓑ 분모 = 990,000 = 6.75억 × 60% × 표준세율 (9억×(1−25%))
  const propertyTaxBase = Math.floor(
    (effectiveAssessedValue * Math.round(propertyFMR * 100)) / 100,
  );
  // ⑧ 과세표준 표준세율 재산세액 = 과표(종부세 과표) × FMR × 0.4% (분수 정수)
  const stdTaxNumerator = Math.floor(
    (taxBase * Math.round(propertyFMR * 100) * 4) / 100_000,
  );
  // ⑨ 총표준세율 재산세액 = 감면후 유효 공시기준 표준세율 재산세 (D 지점: effectiveAssessedValue 기준)
  //   영 §4의3① 분모 「주택분 재산세 표준세율로 계산한 재산세 상당액」 — §111의2 특례세율이 아니라 표준세율 유지(⑦과 다름).
  const stdTaxDenominator = calcHousingTax(
    propertyTaxBase,
    effectiveAssessedValue,
    false, // 영 §4의3① 표준세율 — 특례세율 배제(⑦ 분자만 §111의2 반영)
  ).tax;
  // ⑩ 공제할 재산세액 = round-half-up(propertyTaxEquiv × ⑧ / ⑨), ⑥ 상한 (§4의3 교재·실무 반올림)
  const creditRaw =
    stdTaxDenominator > 0
      ? safeMulDivRound(propertyTaxEquiv, stdTaxNumerator, stdTaxDenominator)
      : 0;
  const creditAmount = Math.min(creditRaw, calculatedTax);
  // ⑥ − ⑩ (재산세 공제 후)
  const afterPropertyCredit = Math.max(calculatedTax - creditAmount, 0);
  // ⑪ 1세대1주택 세액공제 (직전연도 기준일 연령·보유기간 재판정)
  //   직전연도가 2027 이후면 거주기간·금액 한도(§9⑤⑧⑨)를 쓰는 당해연도 함수를 직전연도 기준으로 그대로 부른다
  const deductionFrom2027 =
    py >= PERIOD_CREDIT_FIRST_YEAR && auto.isOneHouseOwner && !belowThreshold
      ? applyOneHouseDeductionFrom2027(
          afterPropertyCredit,
          {
            assessmentYear: py,
            birthDate: auto.birthDate,
            acquisitionDate: auto.acquisitionDate,
            residenceYears: auto.residenceYears,
          },
          priorAssessmentDate,
          priorS84 > 0 && priorS84 < priorSum
            ? { mainHouseAssessedValue: priorSum - priorS84, totalAssessedValue: priorSum }
            : undefined,
        )
      : undefined;
  let oneHouseDeductionRate = deductionFrom2027?.combinedRate ?? 0;
  if (py < PERIOD_CREDIT_FIRST_YEAR && auto.isOneHouseOwner) {
    // 고령자(§9⑥)와 장기보유(§9⑧) 공제는 요건이 따로라, 한쪽 날짜만 있어도 그쪽은 계산한다
    // 2020 귀속은 고령자 공제율과 합산 한도가 다르다 (구 §9⑤⑥)
    const is2020 = py === 2020;
    const seniorRate = auto.birthDate
      ? getSeniorRate(
          auto.birthDate,
          priorAssessmentDate,
          is2020
            ? {
                at60: COMPREHENSIVE_CONST.SENIOR_RATE_60_2020,
                at65: COMPREHENSIVE_CONST.SENIOR_RATE_65_2020,
                at70: COMPREHENSIVE_CONST.SENIOR_RATE_70_2020,
              }
            : undefined,
        )
      : 0;
    const longTermRate = auto.acquisitionDate ? getLongTermRate(auto.acquisitionDate, priorAssessmentDate) : 0;
    oneHouseDeductionRate = Math.min(
      seniorRate + longTermRate,
      is2020 ? COMPREHENSIVE_CONST.ONE_HOUSE_MAX_CREDIT_RATE_2020 : COMPREHENSIVE_CONST.ONE_HOUSE_MAX_CREDIT_RATE,
    );
  }
  // §9⑦⑨: 직전 §8④ 해당 1세대1주택 고령자·장기보유 공제는 §8④분(공시 안분) 제외 후 공제율.
  //   당해 applyOneHouseDeduction과 동일 정수연산(safeMultiplyThenDivide 단일식). main = priorSum − §8④ 공시.
  const oneHouseDeductionAmount = deductionFrom2027
    ? deductionFrom2027.deductionAmount
    : priorS84 > 0 && priorS84 < priorSum && oneHouseDeductionRate > 0
      ? safeMultiplyThenDivide(
          afterPropertyCredit * Math.round(oneHouseDeductionRate * 100),
          priorSum - priorS84,
          priorSum * 100,
        )
      : py === 2020
        ? // 70% 한도는 실수 곱이 1원을 잃는다 (329,940 × 0.7 → 230,957.99…)
          Math.floor((afterPropertyCredit * Math.round(oneHouseDeductionRate * 100)) / 100)
        : Math.floor(afterPropertyCredit * oneHouseDeductionRate); // §8④ 없음 = 전체(기존)
  // ⑫ 종합부동산세 상당액 = ⑥ − ⑩ − ⑪
  const comprehensiveTaxEquiv = Math.max(afterPropertyCredit - oneHouseDeductionAmount, 0);

  return {
    propertyTaxEquiv,
    comprehensiveTaxEquiv,
    total: propertyTaxEquiv + comprehensiveTaxEquiv,
    detail: {
      assessedValue: priorSum,  // echo = 직전 공시 합산 (priorHouseValues 입력 시도 정확)
      basicDeduction,
      basicDeductionGeneral: p.basicDeductionGeneral, // 연도별 일반 기본공제(6억/9억) echo — 구 병기 라벨용(현행 서식 화면은 ② 한 칸만 — 이력 호환)

      fairMarketRatio,
      taxBase,
      appliedRate,
      calculatedTax,
      stdTaxNumerator,
      stdTaxDenominator,
      creditAmount,
      oneHouseDeductionRate,
      oneHouseDeductionAmount,
      progressiveDeduction,                     // ②ⓐ 종부세액 누진공제액 echo (산식 표시용)
      propertyFairMarketRatio: propertyFMR,     // 교재 ⑤나 "× 60%" echo
      propertyTaxBaseAmount: propertyTaxBase,   // 교재 ⑤나 감면후 재산세 과세표준 echo
      effectiveAssessedValue,                   // ②ⓐⓑ 라벨용 — 감면후 공시 합 echo
      propertyTaxBreakdown,                     // ① 주택별 산출 내역 (산출근거 표시용 — oneHouseSpecialApplied·appliedRate·progressiveDeduction echo 포함)
      ...(deduction2027 && { housingDeduction2027: deduction2027 }),
      ...(deductionFrom2027 && { oneHouseDeduction: deductionFrom2027 }),
    },
  };
}

/**
 * 당해연도 ⓐ(부과 재산세) Min 상한율 — 구 지방세법 §122 단서 (공시가격 구간).
 * 직전연도 자동계산 모드에서 ⓐ = min(표준세율 재산세, 직전 재산세상당 × pct/100)에 사용.
 *
 * 법인(국세기본법 §13 단체 포함) 소유 주택은 2022 귀속부터 단서가 아니라 본문 150% — 단서가 「주택[법인 소유의 주택은 제외]」
 * (법률 제18655호). 2021 귀속 단서에는 그 괄호가 없어 법인도 구간별 105/110/130%. 기본값 false = 개인.
 *
 * @returns 상한율(%) 또는 null (2024+ 폐지 — Min 미적용)
 */
export function getHousingTaxCapPct(
  assessmentYear: number,
  assessedValue: number,
  isCorporate = false,
): number | null {
  if (assessmentYear >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR) return null;
  if (isCorporate && assessmentYear >= PROPERTY_CONST.HOUSING_TAX_CAP_CORPORATE_FIRST_YEAR) {
    return PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE;
  }
  if (assessedValue <= PROPERTY_CONST.HOUSING_TAX_CAP_BRACKET_1) {
    return PROPERTY_CONST.HOUSING_TAX_CAP_PCT_1;
  }
  if (assessedValue <= PROPERTY_CONST.HOUSING_TAX_CAP_BRACKET_2) {
    return PROPERTY_CONST.HOUSING_TAX_CAP_PCT_2;
  }
  return PROPERTY_CONST.HOUSING_TAX_CAP_PCT_3;
}

/**
 * 직전연도 상당액 입력을 「해당 연도의 과세표준합산주택」으로 좁힌다 (시행령 §5②, 집행기준 10-5-8).
 *
 * 화면은 주택 카드 순서대로 직전 공시가격(priorHouseValues)을 모든 주택에 대해 보낸다 — 합산배제는 엔진이
 * 판정하므로 화면이 미리 거를 수 없다. 배열 길이가 당해 주택 수와 같을 때만 인덱스로 대응시켜
 * 합산배제로 판정된 주택의 공시·감면율·지분율을 빼고, 세율 주택 수도 그만큼 줄인다.
 * 길이가 다르면(교재 사례 등 직접 구성 입력) 대응을 알 수 없어 그대로 둔다.
 */
export function restrictPriorAutoToIncluded(
  auto: PreviousYearAutoInput,
  propertyIds: string[],
  excludedIds: ReadonlySet<string>,
): PreviousYearAutoInput {
  const values = auto.priorHouseValues;
  if (!values || values.length !== propertyIds.length) return auto;
  const keep = propertyIds.map((id) => !excludedIds.has(id));
  const removed = keep.filter((k) => !k).length;
  if (removed === 0) return auto;
  const pick = <T,>(arr: T[] | undefined) =>
    arr && arr.length === propertyIds.length ? arr.filter((_, i) => keep[i]) : arr;
  const priorHouseValues = values.filter((_, i) => keep[i]);
  return {
    ...auto,
    assessedValue: priorHouseValues.reduce((a, b) => a + b, 0),
    priorHouseValues,
    priorHouseReductionRates: pick(auto.priorHouseReductionRates),
    priorHouseOwnershipRatios: pick(auto.priorHouseOwnershipRatios),
    priorHouseResident: pick(auto.priorHouseResident),
    taxableHouseCount: Math.max((auto.taxableHouseCount ?? values.length) - removed, 0),
  };
}

/** 혼재 ⓐ 구성 결과 — `PropertyTaxCredit.mixedDirectAuto`와 같은 모양 */
export type MixedDirectAutoCap = NonNullable<PropertyTaxCredit["mixedDirectAuto"]>;

/**
 * 혼재(과세 주택 중 일부만 고지서 직접입력)의 ⓐ 구성 — 직접입력분은 고지서 금액 그대로(법 §9③ 「부과된 세액」, 이미 상한 적용 후),
 * **자동 산출 주택분에만** 구 지방세법 §122 단서 상한(직전연도 상당액 × 105/110/130%)을 건다.
 *
 * 직전연도 상당액은 주택별로 계산되므로(`detail.propertyTaxBreakdown`) 자동 주택들의 합을 따로 구할 수 있다 — 안분이 아니다.
 * 상한율 구간은 자동 주택들의 감면후 공시 합 기준(전부 자동이면 종전 집계 Min과 같은 값).
 *
 * @param houses 과세표준합산주택(합산배제 제외)을 당해 입력 순서대로
 * @param priorLines 같은 순서의 직전연도 주택별 상당액. 대응을 알 수 없으면 null — 상한 없이 합계만 돌려준다
 */
export function calcMixedDirectAutoCap(
  assessmentYear: number,
  houses: ReadonlyArray<{ isAuto: boolean; tax: number; effectiveAssessedValue: number }>,
  priorLines: ReadonlyArray<{ reducedTax: number }> | null,
): MixedDirectAutoCap {
  let directTotal = 0;
  let autoTotal = 0;
  let autoValue = 0;
  let priorEquiv = 0;
  houses.forEach((h, i) => {
    if (!h.isAuto) {
      directTotal += h.tax;
      return;
    }
    autoTotal += h.tax;
    autoValue += h.effectiveAssessedValue;
    if (priorLines) priorEquiv += priorLines[i].reducedTax;
  });
  const capPct = priorLines ? getHousingTaxCapPct(assessmentYear, autoValue) : null;
  if (capPct === null) return { directTotal, autoTotal };
  return { directTotal, autoTotal, cap: { priorEquiv, capPct, capAmount: Math.floor((priorEquiv * capPct) / 100) } };
}
