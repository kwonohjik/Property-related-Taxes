/**
 * 재산세 — 전세사기피해주택 경감 (지방세특례제한법 §36의4②)
 *
 *   전세사기피해자가 전세사기피해주택을 보유하고 있는 경우 재산세 납세의무가 최초로 성립하는 날부터 3년간
 *   전용면적 60㎡ 이하 재산세의 50%, 60㎡ 초과 25%를 경감한다.
 *
 * 설계(계획서 docs/00-pm/property-jeonse-fraud-36-4-2.plan.md):
 *   · 경감은 세부담상한(§122 · 주택은 적용 안 함) **뒤** 본세에 적용한다 — `determinedTax`를 줄여 `calcSurtax`에 넘기면
 *     지방교육세(= 감면 후 본세 × 20%, 지방세법 §151①6호)도 법대로 감면 후 세액 기준이 된다.
 *   · 도시지역분도 같은 경감률로 경감 — 지방세법 §112①이 합산액을 «재산세액»으로 부과하는 구조라서(해석례 없음 → «확인 필요» 고지).
 *   · 경감 후 세액 = floor(세액 × (100 − 경감률%) / 100) — 종부세 `reductionRate` 경로(`floor(propTax × (1−rate))`)와 같은 산식.
 *   · 최초 성립 연도는 **연도 직접 입력**(취득일에서 도출하면 6.1. 당일 취득 경계를 추정하게 된다).
 *   · 1세대 1주택 특례세율(지방세법 §111의2)과는 중복하지 않는다(§111의2④) — `chooseOneHouseSpecialOrReduction`.
 *   · 입력 누락은 불성립 + «확인 필요»(자동 추정·안분 금지). 다가구 일부 호는 계산하지 않고 고지.
 */

import { PROPERTY, PROPERTY_CONST, PROPERTY_EXEMPT } from "./legal-codes";
import { round2 } from "./area-utils";
import { applyRateFraction } from "./tax-utils";
import type { PropertyTaxInput, PropertyTaxResult } from "./types/property.types";
import type { PropertyJeonseFraudReductionEcho } from "./types/property-jeonse-fraud.types";

export interface JeonseFraudPropertyReductionArgs {
  objectType: PropertyTaxInput["objectType"];
  /** 과세연도 (targetDate 연도) */
  taxYear: number;
  isVictimHouse?: boolean;
  exclusiveArea?: number;
  firstLiabilityYear?: number;
  /** 세부담상한 적용 후 재산세 본세 (원) */
  determinedTax: number;
  /** 도시지역분 (원) — 부과 안 하면 0 */
  urbanAreaTax: number;
  /** 도시지역분 부과 여부 */
  urbanApplies: boolean;
}

export interface JeonseFraudPropertyReductionResult {
  applied: boolean;
  /** 경감 후 본세 — 미적용이면 입력 그대로 */
  determinedTax: number;
  /** 경감 후 도시지역분 — 미적용이면 입력 그대로 */
  urbanAreaTax: number;
  /** 입력 토글이 OFF면 undefined */
  echo?: PropertyJeonseFraudReductionEcho;
  warnings: string[];
  legalBasis: string[];
}

/** 경감 후 세액 — floor(세액 × (100 − 경감률%) / 100). 부동소수 곱 회피. */
export function reduceByPercent(amount: number, percent: number): number {
  return applyRateFraction(amount, 100 - percent, 100);
}

export function applyJeonseFraudPropertyReduction(
  args: JeonseFraudPropertyReductionArgs,
): JeonseFraudPropertyReductionResult {
  const unchanged = {
    determinedTax: args.determinedTax,
    urbanAreaTax: args.urbanAreaTax,
  };

  // 토글 OFF · 주택 아님 → 아무 것도 하지 않는다(입력이 stale로 남아도 ⑫·④가 막는다 — 엔진 방어선)
  if (!args.isVictimHouse || args.objectType !== "housing") {
    return { applied: false, ...unchanged, warnings: [], legalBasis: [] };
  }

  const warnings: string[] = [];
  const legalBasis: string[] = [PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE];
  const fail = (
    reason: string,
    echo: Partial<PropertyJeonseFraudReductionEcho> = {},
  ): JeonseFraudPropertyReductionResult => {
    warnings.push(reason);
    return { applied: false, ...unchanged, echo: { applied: false, ...echo }, warnings, legalBasis };
  };

  const area = args.exclusiveArea;
  const first = args.firstLiabilityYear;
  if (area == null || !Number.isFinite(area) || area <= 0) {
    return fail(
      `전세사기피해주택 재산세 경감(${PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE})은 전용면적이 필요합니다 — 미입력이라 경감하지 않았습니다. 전용면적 60㎡ 이하 50%·초과 25%라서 추정하지 않습니다 · 확인 필요`,
    );
  }
  if (first == null || !Number.isInteger(first)) {
    return fail(
      `전세사기피해주택 재산세 경감(${PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE})은 재산세 납세의무가 최초로 성립한 과세기준일 연도가 필요합니다 — 미입력이라 경감하지 않았습니다 · 확인 필요`,
      { exclusiveArea: round2(area) },
    );
  }

  const areaR = round2(area);
  const periodEnd = first + PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEARS - 1;
  const echoBase = { exclusiveArea: areaR, firstLiabilityYear: first, periodEndYear: periodEnd };

  if (args.taxYear < PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_FROM_YEAR) {
    legalBasis.push(PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE_APPLICATION);
    return fail(
      `전세사기피해주택 재산세 경감은 2023.6.1. 시행 이후 과세기준일분부터 적용합니다 — ${args.taxYear}년분은 경감하지 않았습니다(${PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE_APPLICATION}).`,
      echoBase,
    );
  }
  if (args.taxYear < first) {
    return fail(
      `과세연도(${args.taxYear}년)가 재산세 납세의무 최초 성립 연도(${first}년)보다 앞서 경감하지 않았습니다.`,
      echoBase,
    );
  }
  if (args.taxYear > periodEnd) {
    return fail(
      `경감기간(최초 납세의무 성립일부터 3년 — ${first}~${periodEnd}년분)이 지나 ${args.taxYear}년분은 경감하지 않았습니다.`,
      echoBase,
    );
  }

  const percent =
    areaR <= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_AREA_LIMIT
      ? PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_PERCENT_SMALL
      : PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_PERCENT_LARGE;

  const determinedTax = reduceByPercent(args.determinedTax, percent);
  const urbanAreaTax = args.urbanApplies ? reduceByPercent(args.urbanAreaTax, percent) : args.urbanAreaTax;

  warnings.push(
    `전세사기피해주택 재산세 경감 적용 — 전용면적 ${areaR}㎡ ${areaR <= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_AREA_LIMIT ? "60㎡ 이하" : "60㎡ 초과"}라 ${percent}% 경감(${PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE}) · 경감기간 ${first}~${periodEnd}년분. ` +
      `지방교육세는 경감 후 본세 기준입니다(${PROPERTY.LOCAL_EDUCATION_TAX}).`,
  );
  if (args.urbanApplies) {
    warnings.push(
      `도시지역분(${PROPERTY.URBAN_AREA_TAX})도 같은 경감률로 경감했습니다 — 도시지역분이 경감 대상인지 다룬 해석례를 확인하지 못했습니다 · 확인 필요`,
    );
  }
  warnings.push(
    "다가구주택은 전세사기피해자 결정문에 적힌 특정 호만 대상이고 호별 안분은 계산하지 않습니다 — 과세권자 사실조사 사항 · 확인 필요",
  );
  legalBasis.push(PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE_APPLICATION);

  return {
    applied: true,
    determinedTax,
    urbanAreaTax,
    echo: {
      applied: true,
      reductionRate: percent / 100,
      ...echoBase,
      determinedTaxBeforeReduction: args.determinedTax,
      reductionAmount: args.determinedTax - determinedTax,
      ...(args.urbanApplies && {
        urbanAreaTaxBeforeReduction: args.urbanAreaTax,
        urbanReductionAmount: args.urbanAreaTax - urbanAreaTax,
      }),
    },
    warnings,
    legalBasis,
  };
}

const won = (n: number) => n.toLocaleString("ko-KR");

/** 직전 공시가격으로 다시 계산한 직전 연도 세액 (시행령 §118 3호) */
export interface PriorYearTaxes {
  standardBaseTax: number;
  specialBaseTax: number;
  /** 도시지역분 — 과세표준 × 0.14% (감면 전) */
  urbanTax: number;
}

/**
 * 지방세법 §111의2④ — 1세대 1주택 특례세율과 전세사기피해주택 경감은 중복하지 않고 경감 효과가 큰 것 하나만.
 *   (가) 특례세율 · 경감 없음  (나) 표준세율 + 경감
 * 후보마다 세율 → 세부담상한 → 경감까지 계산한 뒤 **본세 + 도시지역분**(§112① 합산 재산세액)이 적은 쪽을 고른다(같으면 특례).
 * 상한의 직전 세액은 시행령 §118 3호에 따라 후보마다 본세·도시지역분 **각각** 다르다.
 *   (나)는 입력값(고지액)을 쓰지 않고 직전 공시가격에 표준세율을 적용해 다시 계산한다(직전 공시가격이 없으면 상한 없이 고지).
 *   (가)는 입력한 고지액을 쓴다. 다만 직전 연도도 경감기간이고 직전 연도 비교에서 경감 쪽 세액이 적었으면
 *   고지액은 경감 후 금액이므로, 직전 공시가격에 특례세율을 적용해 다시 계산한다.
 */
export function chooseOneHouseSpecialOrReduction(
  input: PropertyTaxInput,
  compute: (candidate: PropertyTaxInput, standardRateOnly?: boolean) => PropertyTaxResult,
  priorTaxes: (priorYear: number, priorPublishedPrice: number) => PriorYearTaxes,
): PropertyTaxResult {
  if (!input.isJeonseFraudVictimHouse || input.objectType !== "housing" || !input.isOneHousehold) {
    return compute(input);
  }
  let special = compute({ ...input, isJeonseFraudVictimHouse: false });
  // 9억 초과·유효기간 밖이면 특례가 없어 겹치지 않는다
  if (!special.oneHouseSpecialApplied) return compute(input);

  const taxYear = Number(special.targetDate.slice(0, 4));
  // 직전 세액이 쓰이는 것은 주택 세부담상한 경과조치 기간(2024~2028)뿐이다
  const capYear =
    taxYear >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR &&
    taxYear <= PROPERTY_CONST.HOUSING_TAX_CAP_EXPIRY_YEAR;
  const hasPriorBase = capYear && (input.previousYearHousingBaseTax ?? 0) > 0;
  const hasPriorUrban = capYear && !!input.isUrbanArea && (input.previousYearHousingUrbanTax ?? 0) > 0;
  const hasPrior = hasPriorBase || hasPriorUrban;
  const priorPrice = input.priorYearPublishedPrice;
  const prior = hasPrior && priorPrice != null ? priorTaxes(taxYear - 1, priorPrice) : undefined;
  const reduced = compute(
    {
      ...input,
      ...(hasPriorBase && { previousYearHousingBaseTax: prior?.standardBaseTax }),
      ...(hasPriorUrban && { previousYearHousingUrbanTax: prior?.urbanTax }),
    },
    true,
  );
  // 경감 요건 불성립(면적·연도 미입력, 기간 경과) — 특례세율에 불성립 사유를 붙인 원래 계산
  const reducedEcho = reduced.jeonseFraudReduction;
  if (!reducedEcho?.applied) return compute(input);

  const priorInPeriod =
    hasPrior &&
    taxYear - 1 >= Math.max(reducedEcho.firstLiabilityYear!, PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_FROM_YEAR);
  let priorSpecialBaseTax: number | undefined;
  if (priorInPeriod && prior) {
    const percent = Math.round(reducedEcho.reductionRate! * 100);
    const urban = input.isUrbanArea ? prior.urbanTax : 0;
    const priorReduced =
      reduceByPercent(prior.standardBaseTax, percent) + reduceByPercent(urban, percent);
    if (priorReduced < prior.specialBaseTax + urban) {
      if (hasPriorBase) priorSpecialBaseTax = prior.specialBaseTax;
      special = compute({
        ...input,
        isJeonseFraudVictimHouse: false,
        ...(hasPriorBase && { previousYearHousingBaseTax: prior.specialBaseTax }),
        ...(hasPriorUrban && { previousYearHousingUrbanTax: prior.urbanTax }),
      });
    }
  }

  const oneHouseSpecialTax = special.determinedTax + special.surtax.urbanAreaTax;
  const jeonseReductionTax = reduced.determinedTax + reduced.surtax.urbanAreaTax;
  const priorMissing = hasPrior && prior == null;
  const priorStandard = hasPriorBase ? prior?.standardBaseTax : undefined;
  const compared =
    `1세대 1주택 특례세율과 전세사기피해주택 경감은 중복 적용하지 않습니다(${PROPERTY.ONE_HOUSE_SPECIAL_NO_DUPLICATE}). ` +
    `재산세(도시지역분 포함)가 특례세율 ${won(oneHouseSpecialTax)}원 · 경감 ${won(jeonseReductionTax)}원이라 `;
  const priorMissingNotice = priorMissing
    ? [
        "직전 공시가격이 없어 경감 쪽 재산세(표준세율)의 직전 연도 세액을 계산하지 못해 세부담상한을 적용하지 않고 비교했습니다 — 확인 필요." +
          (priorInPeriod
            ? " 직전 연도에 경감 후 금액이 고지됐다면 특례세율 쪽 세부담상한도 낮게 계산됩니다 — 직전 공시가격을 입력하세요."
            : ""),
      ]
    : [];
  const duplicate = {
    oneHouseSpecialTax,
    jeonseReductionTax,
    ...(priorStandard != null && { priorStandardBaseTax: priorStandard }),
    ...(priorSpecialBaseTax != null && { priorSpecialBaseTax }),
  };

  if (jeonseReductionTax < oneHouseSpecialTax) {
    return {
      ...reduced,
      jeonseFraudReduction: { ...reducedEcho, duplicate },
      legalBasis: [...new Set([...reduced.legalBasis, PROPERTY.ONE_HOUSE_SPECIAL_NO_DUPLICATE])],
      warnings: [
        // 직전 본세를 입력했는데 「미입력」이라고 안내하지 않는다 — 아래 고지로 대신
        ...reduced.warnings.filter(
          (w) => !(priorMissing && hasPriorBase && w.startsWith("직전연도 본세 미입력")),
        ),
        ...priorMissingNotice,
        `${compared}특례세율 대신 표준세율에 경감을 적용했습니다.` +
          (priorStandard != null
            ? ` 세부담상한의 직전 연도 본세는 입력값 대신 직전 공시가격에 표준세율을 적용한 ${won(priorStandard)}원입니다(${PROPERTY.TAX_CAP_URBAN_METHOD} 3호).`
            : ""),
      ],
    };
  }
  return {
    ...special,
    jeonseFraudReduction: {
      applied: false,
      exclusiveArea: reducedEcho.exclusiveArea,
      firstLiabilityYear: reducedEcho.firstLiabilityYear,
      periodEndYear: reducedEcho.periodEndYear,
      duplicate,
    },
    legalBasis: [
      ...new Set([
        ...special.legalBasis,
        PROPERTY_EXEMPT.JEONSE_FRAUD_VICTIM_HOUSE,
        PROPERTY.ONE_HOUSE_SPECIAL_NO_DUPLICATE,
      ]),
    ],
    warnings: [
      ...special.warnings,
      ...priorMissingNotice,
      `${compared}특례세율만 적용하고 경감은 적용하지 않았습니다.` +
        (priorSpecialBaseTax != null
          ? ` 직전 연도는 같은 비교에서 경감 쪽 세액이 적어, 세부담상한의 직전 연도 본세는 입력값 대신 직전 공시가격에 특례세율을 적용한 ${won(priorSpecialBaseTax)}원입니다(${PROPERTY.TAX_CAP_URBAN_METHOD} 3호) — 직전 연도 고지 내용 확인 필요.`
          : hasPriorBase
            ? " 입력한 직전 연도 본세는 특례세율로 고지된 금액으로 보았습니다."
            : ""),
    ],
  };
}
