/**
 * SR1225-136(결정 Q-54 · 추가 결정 4·5·6) — 겸용주택에서 상가를 주택으로 바꾼 날(용도변경일)을 1세대1주택 비과세 판정에 쓴다.
 *
 * 「소득세법 시행령」 §154⑤ 단서: 「주택이 아닌 건물을 사실상 주거용으로 사용하거나 공부상의 용도를 주택으로 변경하는 경우 그 보유기간은
 * 해당 자산을 사실상 주거용으로 사용한 날 … 부터 양도한 날까지로 한다」(2024.2.29. 개정 — `CONVERSION_EXEMPTION_CUTOFF`).
 *
 * 건물 모양 셋으로 가른다(취득 때 면적 — `partialUsageChange.acqResidentialArea` · `acqCommercialArea`, 비우면 전부 상가):
 *   · 전부 상가였던 건물(`all_commercial`) — 주택 부분 전체가 바꾼 부분이다. 정본과 같은 입력(`nonHousingToHousingConversion`)으로 보유 · 거주를
 *     판정하고, 정본 게이트(2024.2.29. 이후 양도분)를 그대로 따른다. §155① 종전 · 신규 순서도 그 게이트 안에서 용도변경일로 본다(서면-2024-법규재산-0823 질의3).
 *   · 일부가 이미 주택이던 건물(`partial`) — 당초 주택분은 취득일부터 판정하고, 바꾼 부분만 용도변경일부터 정본으로 한 번 더 판정한다. 보유요건에
 *     못 미치면 바꾼 부분과 남은 상가를 과세한다(부동산거래관리과-1405 · 양도일과 무관 — 추가 결정 6).
 *   · 취득 때도 주택 연면적이 상가보다 컸던 건물(`housing_dominant`) — 영 §154③ 본문으로 처음부터 건물 전체가 주택으로 보여 바꾼 부분을 떼지 않는다 +
 *     확인 필요(추가 결정 4).
 * 장기보유특별공제는 모든 모양에서 취득일부터 센다(Q-54 (4)).
 */
import { calculateHoldingPeriod, CONVERSION_EXEMPTION_CUTOFF, LTHD_CONVERSION_95_5_CUTOFF } from "./tax-utils";
import { meetsOneHouseHoldingResidence } from "./transfer-tax-exemption";
import type { ExemptionReqInput } from "./transfer-tax-exemption-holding";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";

export type MixedUsageChangeShape = "all_commercial" | "partial" | "housing_dominant";

export interface MixedUsageChange {
  shape: MixedUsageChangeShape;
  /** 상가를 주택으로 바꾼 날 */
  date: Date;
  /** 바꾼 면적(㎡) = 양도 때 주택 연면적 − 취득 때 주택 연면적 */
  changedArea: number;
}

/** 상가 → 주택 용도변경일이 있는 겸용만. 주택 → 상가 · 날짜 없음(⑧ · ⑫가 막는다)은 undefined. */
export function resolveMixedUsageChange(
  asset: Pick<MixedUseAssetInput, "partialUsageChange" | "residentialFloorArea" | "nonResidentialFloorArea">,
): MixedUsageChange | undefined {
  const c = asset.partialUsageChange;
  if (c?.direction !== "commercial_to_house" || !c.usageChangeDate) return undefined;
  // 취득 때 면적 — `computeAcqDerivedAreas`와 같은 대체(주택 0 · 상가 = 양도 때 합계)
  const acqRes = c.acqResidentialArea ?? 0;
  const acqComm = c.acqCommercialArea ?? asset.residentialFloorArea + asset.nonResidentialFloorArea;
  const shape: MixedUsageChangeShape = acqRes <= 0 ? "all_commercial" : acqRes > acqComm ? "housing_dominant" : "partial";
  return { shape, date: c.usageChangeDate, changedArea: Math.max(asset.residentialFloorArea - acqRes, 0) };
}

/** 전부 상가였던 건물 — 정본 입력 모양(보유 기산 게이트는 정본 `resolveBaseHoldingStartDate`가 건다). */
export function mixedConversionReqInput(change: MixedUsageChange | undefined): Pick<ExemptionReqInput, "nonHousingToHousingConversion"> {
  return change?.shape === "all_commercial"
    ? { nonHousingToHousingConversion: { residentialUseStartDate: change.date, residenceMonthsTrimmed: 0 } }
    : {};
}

/**
 * §155① 종전 · 신규 순서 — 전부 상가였던 건물은 정본 게이트(2024.2.29. 이후 양도분) 안에서 종전주택 취득일을 용도변경일로 본다(0823 질의3 · Q-54 (2)).
 * 종전주택이 명부 행(합가 상대 쪽 짝)이면 양도 주택이 아니라 그대로 둔다 — 선례 `one-house/redev-apt-judgment-input.ts`.
 */
export function mixedConversionTemporaryTwoHouse(
  tt: MixedUseAssetInput["temporaryTwoHouse"],
  change: MixedUsageChange | undefined,
  transferDate: Date,
): MixedUseAssetInput["temporaryTwoHouse"] {
  if (!tt || change?.shape !== "all_commercial" || transferDate < CONVERSION_EXEMPTION_CUTOFF || tt.previousHouseIsRosterRow === true) return tt;
  return { ...tt, previousAcquisitionDate: change.date };
}

/**
 * 일부가 이미 주택이던 건물의 바꾼 부분 — 정본(보유 · 거주 · 영 §154① 단서 면제를 한 번에)으로 용도변경일부터 판정한다.
 * 기산일은 정본의 2024.2.29. 게이트를 거치지 않게 `exemptionHoldingStartDate`로 준다(추가 결정 6). 거주 「취득 당시」도 같은 날이다.
 */
export function changedPartMeetsOneHouse(
  exemptionReqInput: ExemptionReqInput,
  change: MixedUsageChange,
  rule: OneHouseSpecialRulesData["one_house_exemption"],
): boolean {
  return meetsOneHouseHoldingResidence(
    {
      ...exemptionReqInput,
      exemptionHoldingStartDate: change.date,
      nonHousingToHousingConversion: { residentialUseStartDate: change.date, residenceMonthsTrimmed: 0 },
    },
    rule,
  );
}

/**
 * SR1225-136 — 법정동 코드 없이 주소 문자열만 있는 겸용은 용도변경일의 조정대상지역을 판정하지 못해(`resolveWasRegulatedAtAcquisition` 불리언 대체)
 * 바꾼 부분의 거주요건을 취득일 기준 답으로 판정한다. 판정 · 세액은 그대로 두고, 그 답을 뒤집으면 결론(비과세 · 바꾼 부분 떼기)이 바뀔 때만 고지한다.
 *   · 전부 상가 — 주택분 전체의 보유 · 거주 판정(`exemptionEligible` = 주택 수 · 미등기 · §89② 축을 통과)
 *   · 일부 주택 — 비과세인 겸용의 바꾼 부분 판정(당초 주택분은 취득일 기준이라 그 답이 맞다). 떼지 않는 `housing_dominant`는 세액이 갈리지 않아 제외.
 */
export function mixedUsageChangeRegionUnknownNotice(p: {
  exemptionReqInput: ExemptionReqInput;
  change: MixedUsageChange;
  rule: OneHouseSpecialRulesData["one_house_exemption"];
  exemptionEligible: boolean;
  isOneHouseExempt: boolean;
}): string | undefined {
  const { exemptionReqInput: input, change, rule } = p;
  if (input.regionCode) return undefined;
  const meets = (regulated: boolean) => {
    const flipped = { ...input, wasRegulatedAtAcquisition: regulated };
    return change.shape === "all_commercial" ? meetsOneHouseHoldingResidence(flipped, rule) : changedPartMeetsOneHouse(flipped, change, rule);
  };
  const applies =
    change.shape === "all_commercial"
      ? p.exemptionEligible
      : change.shape === "partial" && change.changedArea > 0 && p.isOneHouseExempt;
  if (!applies || meets(true) === meets(false)) return undefined;
  return (
    `소재지의 법정동 코드가 없어 상가를 주택으로 바꾼 날(${fmt(change.date)})의 조정대상지역 여부를 판정하지 못해, 바꾼 부분의 거주요건(「소득세법 시행령」 제154조 제1항 · 제5항 단서)을 ` +
    `「취득일 기준 조정대상지역」 답(${input.wasRegulatedAtAcquisition === true ? "해당" : "미해당"})으로 판정했습니다 — 주소 검색으로 소재지를 고르면 용도변경일 기준으로 다시 판정합니다 — 확인 필요`
  );
}

const fmt = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;

const CHANGED_PART_TABLE1 = "장기보유특별공제는 취득일부터 표1을 적용했습니다";

/**
 * D2-S1 후속 — 바꾼 부분 고지(`carved`)는 중과 판정 전에 만든다. 바꾼 부분이 다주택 중과로 장특 배제(결정 14)면 그 구절을 고친다 —
 * 장특 0인데 「표1을 적용했습니다」가 남아 결정 14 고지(「표1 대신 배제」)와 어긋났다. `notices`를 그 자리에서 바꾼다.
 */
export function rewriteChangedPartLthdExcluded(notices: string[]): void {
  notices.forEach((n, i) => (notices[i] = n.replace(CHANGED_PART_TABLE1, "장기보유특별공제는 다주택 중과로 배제했습니다")));
}

/** 결과 고지 — 보유 기산일과 기간(전부 상가), 바꾼 부분을 과세했으면 그 면적 비율과 근거. */
export function mixedUsageChangeNotices(p: {
  change: MixedUsageChange;
  transferDate: Date;
  residentialFloorArea: number;
  /** 바꾼 부분을 비과세에서 떼어 과세했다(일부가 이미 주택이던 건물) */
  carved: boolean;
  /** 바꾼 부분이 용도변경일부터 보유요건에 못 미친다(떼지 않은 `housing_dominant` 고지용) */
  changedPartUnmet: boolean;
  isOneHouseExempt: boolean;
}): string[] {
  const { change, transferDate } = p;
  const h = calculateHoldingPeriod(change.date, transferDate);
  const span = `${fmt(change.date)}부터 ${h.years}년 ${h.months}개월`;
  if (change.shape === "all_commercial") {
    return transferDate >= CONVERSION_EXEMPTION_CUTOFF
      ? [
          `취득 때 전부 상가였던 겸용주택이라 1세대1주택 비과세 보유기간을 상가를 주택으로 바꾼 날부터 셌습니다(${span} · 「소득세법 시행령」 제154조 제5항 단서) — ` +
            "§155① 종전·신규 주택 순서도 이 날로 봅니다(서면-2024-법규재산-0823). 장기보유특별공제는 취득일부터 셉니다.",
        ]
      : [
          "2024.2.29. 전 양도라 「소득세법 시행령」 제154조 제5항 단서(주택이 아닌 건물을 주택으로 바꾼 경우 보유기간을 주거용으로 사용한 날부터 셈) 시행 전이어서 " +
            "1세대1주택 비과세 보유기간을 취득일부터 셌습니다 — 용도변경일을 보유기간에 반영하지 않았습니다 — 확인 필요",
        ];
  }
  if (p.carved) {
    return [
      `취득 때 상가였다가 주택으로 바꾼 부분(${change.changedArea}㎡ / 양도 때 주택 ${p.residentialFloorArea}㎡)은 바꾼 날부터 ${h.years}년 ${h.months}개월이라 ` +
        "1세대1주택 비과세 요건(「소득세법 시행령」 제154조 제1항 · 제5항 단서)을 채우지 못해 그 부분과 남은 상가를 과세했습니다(부동산거래관리과-1405) — " +
        "건물 전부를 주택으로 보지 않았습니다(같은 영 제154조 제3항). 바꾼 부분의 양도차익은 주택 양도차익을 양도 때 주택 연면적 중 바꾼 면적의 비율로 나눴고, " +
        `${CHANGED_PART_TABLE1} — 면적 비율로 나눈 산식은 정면 해석이 없어 확인 필요`,
    ];
  }
  if (change.shape === "housing_dominant" && p.changedPartUnmet && p.isOneHouseExempt) {
    return [
      `취득 때도 주택 연면적이 상가보다 커 건물 전부를 주택으로 보는 겸용주택(「소득세법 시행령」 제154조 제3항 본문)이라 상가를 주택으로 바꾼 부분(${change.changedArea}㎡ · ${span})을 ` +
        "비과세에서 떼지 않았습니다 — 부동산거래관리과-1405는 취득 때 주택이 더 작았던 사안이어서 이 건물에 같은 결론이 서는지 확인 필요",
    ];
  }
  return [];
}

/** 12억원 판정 가액 · 안분 범위 고지(추가 결정 5) — 바꾼 부분을 뗐고 고가주택 안분이 걸렸을 때만. */
export const MIXED_USAGE_CHANGE_HIGH_VALUE_NOTICE =
  "고가주택(12억원) 판정은 양도 당시 주택으로 쓰는 부분 전체의 가액으로 하고, 12억원 초과분 안분은 당초 주택분에만 했습니다(바꾼 부분은 전액 과세) — " +
  "부동산거래관리과-1405는 고가주택을 다루지 않아 확인 필요";

/**
 * 「소득세법」 §95⑤ 혼합 공제율(주택이 아닌 기간 표1 + 주택 기간 표2)을 겸용주택에 적용하지 않은 사실(Q-54 (4)) — 2025.1.1. 이후 양도이고
 * 주택분에 표2가 걸렸을 때만(그 밖에는 같은 항이 닿지 않는다).
 */
export function mixedConversionLthdNotice(change: MixedUsageChange | undefined, transferDate: Date, table2Applied: boolean): string | undefined {
  if (!change || change.shape === "housing_dominant" || !table2Applied || transferDate < LTHD_CONVERSION_95_5_CUTOFF) return undefined;
  return (
    "「소득세법」 제95조 제5항의 혼합 공제율(주택이 아닌 건물로 보유한 기간 표1 + 주택으로 보유한 기간 표2)을 겸용주택의 바꾼 부분에 적용하지 않고 " +
    "취득일부터 표2를 적용했습니다 — 확인 필요"
  );
}

/**
 * SR1225-136(사용자 결정 15) — 조특법 §97의3 · §97의4 · §98의2 장특 특례는 당초 주택분에만 적용하고, 비과세에서 뗀 바꾼 부분(취득 때 상가였던 면적)은
 * 취득일부터 표1을 적용했다(`assembleMixedHousingPart`). 바꾼 부분에 이 특례를 적용할 수 있는지 정한 해석례가 없다 → 확인 필요.
 * `articles`는 실제로 당초 주택분 공제를 다시 쓴 조문(「조특법 §97의3」 등)이다. 단건과 함께 양도가 같은 문장을 쓴다.
 * 바꾼 부분이 다주택 중과로 장특 배제면(결정 14 · `surchargeExcluded`) 표1 대신 배제라고 적는다(D2-R5).
 */
export function mixedUsageChangeLthdSpecialNotice(articles: string[], surchargeExcluded = false): string {
  const changedPart = surchargeExcluded ? "다주택 중과로 장기보유특별공제를 배제했습니다" : "취득일부터 표1을 적용했습니다";
  return (
    `${articles.map((a) => `${a}①`).join(" · ")} 장기보유특별공제 특례는 상가에서 주택으로 바꾼 부분(취득 때 상가였던 면적)에 적용하지 않고 ` +
    `그 부분은 ${changedPart}(특례는 당초 주택분에만) — 바꾼 부분에 이 특례를 적용할 수 있는지 정한 해석례를 찾지 못해 확인 필요`
  );
}
