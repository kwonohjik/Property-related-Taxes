/**
 * 별지 제84호서식 — **라벨 헬퍼** 모음
 *
 * `StockFilingFormTableHelpers.ts`가 800줄 정책을 넘겨 분리했다.
 * 이음매는 **역할**이다 — 이쪽은 enum·세율을 사람이 읽는 문자열로 옮기기만 하고
 * 행값 계산(`buildRows`)에는 관여하지 않는다.
 *
 * 🔑 이 파일의 `Record<>`는 전부 **union을 키로** 받는다. `Record<string, string>` +
 *    `?? 원본` 폴백이면 값이 늘어나도 tsc가 잡지 못하고, 그 폴백이 그대로
 *    **내부 enum id를 신고서에 인쇄**한다 (memory `feedback_no_internal_id_in_result`).
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { resolveStockRateKey } from "@/lib/tax-engine/stock-transfer/stock-transfer-rate-calc";
import { resolveMajorStockFlatRate } from "@/lib/tax-engine/stock-transfer/stock-major-rate-era";
import type { StockLateFilingEcho } from "@/lib/tax-engine/stock-transfer/stock-late-filing";

// ── 라벨 헬퍼 ─────────────────────────────────────────────────

/**
 * 조문 라벨.
 *
 * ⚠️ `Record<string, string>`이 아니라 **union을 키로** 받는다 — 그래야 `appliedSection94`에
 *    값이 추가될 때 컴파일러가 누락을 잡는다. 종전에는 `Record<string, string>`이라
 *    가목 1)·2)의 라벨이 **서로 뒤바뀐 채로** 아무도 모르게 남아 있었다
 *    (안전망 실측 P-2: 두 라벨을 교환해도 반응하는 테스트 0건).
 *
 * 소득세법 §94①3 가목 (KoreanLaw 실측, mst 280405):
 *   1) … **대주주가 양도하는** 주식등
 *   2) 1)에 따른 **대주주에 해당하지 아니하는 자가 증권시장에서의 거래에 의하지 아니하고**
 *      양도하는 주식등
 */
export function sectionLabel(appliedSection94: StockTransferResult["appliedSection94"]): string {
  const map: Record<StockTransferResult["appliedSection94"], string> = {
    "①3가1)": "§94①3 가목1) — 상장 대주주",
    "①3가2)": "§94①3 가목2) — 상장 비대주주 장외",
    "해당없음": "§94①3 비해당 — 상장 비대주주 장내 (과세대상 아님)",
    "①3나_본문": "§94①3 나목 본문 — 비상장",
    "①3나_단서": "§94①3 나목 단서 — K-OTC",
    "①3다": "§94①3 다목 — 국외주식",
    "①4나": "§94①4 나목 — 시설물이용권(회원권)",
    "①4다": "§94①4 다목 — 과점주주",
    "①4라": "§94①4 라목 — 부동산과다보유",
    // §94 각 호의 「양도」가 아니라 §118의9 **간주양도**다.
    "118의9": "§118의9 — 국외전출 간주양도 (§94①3 가·나목 및 §94①4 다·라목 주식)",
  };
  return map[appliedSection94] ?? `§94 ${appliedSection94}`;
}

/** 국외전출세 2호(2027.1.1. 이후 출국 국외주식등 — §118의11 2호) 단일 구분인가. 엔진 echo(`exitDetail.rateBucket`)로만 판정한다. */
function exitClause2Bucket(result: StockTransferResult): "clause2a" | "clause2b" | undefined {
  const b = result.exitDetail?.rateBucket;
  return b === "clause2a" || b === "clause2b" ? b : undefined;
}

/**
 * 01행 조문 라벨 — 국외전출세 2호(국외주식) 단일 구분이면 대상이 §94①3 **다목**이다(RO2612 view-stock-08).
 * 그 밖에는 `sectionLabel` 그대로.
 */
export function filingSectionLabel(result: StockTransferResult): string {
  if (isExitTaxCategory(result) && exitClause2Bucket(result)) {
    return "§118의9 — 국외전출 간주양도 (§94①3 다목 국외주식)";
  }
  return sectionLabel(result.appliedSection94);
}

/** 24행(누진공제) 라벨의 국외전출세 근거 — 연혁(2018 단일세율)·구분(2호 단일세율)에 따라 고른다. */
export function exitProgressiveDeductionBasis(result: StockTransferResult): string {
  if (result.exitDetail?.flatRateBefore2019) return "§118의11 단일세율 — 누진공제 없음";
  if (exitClause2Bucket(result)) return "§118의11 2호 — 단일세율, 누진공제 없음";
  return "§118의11 → §104①11 가목2) 준용";
}

const isMajorStock = (r: StockTransferResult) => r.taxCategory === "listed_major" || r.taxCategory === "unlisted_major";
const wholePct = (rate: number) => `${Number((rate * 100).toFixed(1))}%`;

/** 이익이 난 단기 행 — 그 행의 세율이 30%면 세율이 보유기간으로 갈리는 종목이다(옛 저장 결과 판별용) */
const gainedShortRow = (r: StockTransferResult) => r.lotMatchingDetail?.matched.find((m) => m.isShortTerm && m.perLotGain > 0);

/**
 * 매수 건의 단기·장기 혼합 판정 — 신고서 05·06·23·23-1행과 합산 카드가 함께 쓴다.
 * 엔진 echo(`lotHoldingMix`·`lotHoldingSplitsRate`)가 없는 옛 저장 결과는 매칭 행으로 정한다.
 *
 * - `mixed` 단기·장기 매수 건을 함께 팔았다
 * - `splitsRate` 섞였고 그 보유기간이 세율을 가른다(중소기업·비대주주는 섞여도 세율이 하나다)
 * - `twoRates` 단기분 30%와 장기분 세율을 실제로 함께 썼다(통산으로 한쪽이 사라지면 아니다)
 */
export function holdingMixOf(r: StockTransferResult): { mixed: boolean; splitsRate: boolean; twoRates: boolean } {
  const matched = r.lotMatchingDetail?.matched ?? [];
  const mixed = r.lotHoldingMix
    ? r.lotHoldingMix === "mixed"
    : matched.some((m) => m.isShortTerm) && matched.some((m) => !m.isShortTerm);
  const noSingleRate = r.appliedRate === 0 && r.taxBase > 0;
  const splitsRate =
    mixed && (r.lotHoldingSplitsRate ?? (isMajorStock(r) && (noSingleRate || gainedShortRow(r)?.appliedRate === 0.3)));
  return { mixed, splitsRate, twoRates: r.mixedRateDetail !== undefined || (splitsRate && noSingleRate) };
}

/** 단기·장기 매수 건이 섞였고 그 보유기간이 세율을 가르는 종목인가 */
export const isMixedRateHolding = (r: StockTransferResult): boolean => holdingMixOf(r).splitsRate;

/** 05행 「(최장)」 — 옛 저장 결과의 보유기간은 1단계 취득일로 잰 값일 수 있어 가장 오래 보유한 매칭 행과 같을 때만 붙인다 */
export function isLongestHoldingShown(r: StockTransferResult): boolean {
  if (!holdingMixOf(r).mixed) return false;
  return r.lotHoldingMix !== undefined || r.holdingPeriodDays === Math.max(...r.lotMatchingDetail!.matched.map((m) => m.holdingDays));
}

/**
 * 단기분 30%와 장기분 세율을 함께 쓴 종목이면 장기분 세율 문구를 돌려준다(아니면 undefined).
 * `mixedRateDetail`이 없는 옛 저장 결과는 장기분 과세표준을 모르므로 세율을 범위로 적는다.
 */
function mixedLongRateText(r: StockTransferResult): string | undefined {
  if (r.mixedRateDetail) return wholePct(r.mixedRateDetail.long.rate);
  return holdingMixOf(r).twoRates ? longRateText(r) : undefined;
}

const longRateText = (r: StockTransferResult) => (r.majorFlatRate ? wholePct(r.majorFlatRate.rate) : "20~25%");

/**
 * 로트별 매칭 표의 「세율 구분」 열 — 그 행이 속한 세율 묶음. 세율은 묶음별 과세표준 합계에 한 번 적용하므로
 * 행마다 세율을 고르지 않는다(엔진의 행 `appliedRate`는 로트 차익만 본 참고값이다).
 */
export function lotRateGroupLabels(r: StockTransferResult): { short: string; long: string } {
  const same = (label: string) => ({ short: label, long: label });
  if (r.isExempt) return same("-");
  if (isClause9Category(r)) return same("§104①9호 세율(누진)");
  if (isOtherAssetStock(r)) return same("기본세율(누진)");
  if (!isMajorStock(r)) return same(r.appliedRate > 0 ? wholePct(r.appliedRate) : "-");

  const matched = r.lotMatchingDetail?.matched ?? [];
  if (r.lotHoldingSplitsRate === undefined) {
    // 옛 저장 결과 — 이익이 난 단기 행의 세율로 중소기업인지 가른다. 그런 행이 없으면 단기 행은 정할 수 없다
    const gained = gainedShortRow(r);
    return { short: gained ? (gained.appliedRate === 0.3 ? "30%" : longRateText(r)) : "-", long: longRateText(r) };
  }
  // 장기분이 차손이라 단일세율 echo가 없어도 그 행의 세율 묶음은 양도 연도로 정해진다
  const flat =
    r.majorFlatRate ??
    (matched[0] && resolveMajorStockFlatRate(new Date(matched[0].saleDate), !r.lotHoldingSplitsRate, false));
  const long = flat ? wholePct(flat.rate) : "20~25%";
  return { short: r.lotHoldingSplitsRate ? "30%" : long, long };
}

/**
 * ③ 세율구분 그룹 라벨 — 별지 제84호서식 작성요령 4번의 「세율이 같은 자산」 축.
 *
 * 엔진의 `resolveStockRateKey`와 **같은 축**을 쓴다(§102② 통산 그룹과 동일) — 서식의 합산
 * 단위와 통산 단위가 같은 것이 아니라, 둘 다 「세율」을 축으로 삼기 때문이다.
 * 다른 축을 쓰면 표시와 계산이 어긋난다([[feedback_ui_engine_dual_truth_avoidance]]).
 */
export function rateGroupLabel(r: StockTransferResult): string {
  if (r.isExempt) return "비과세 (합산 제외)";
  // 매수 건이 단기·장기로 섞인 종목은 세율군이 하나가 아니다. 한 군만 남았으면(30%) 그 군으로 적는다
  if (mixedLongRateText(r) !== undefined) return `단기분 30% 그룹 · 장기분 ${longRateText(r)} 그룹`;
  if (isMixedRateHolding(r) && r.appliedRate === 0) return "단기·장기 혼합";
  if (isMixedRateHolding(r) && r.appliedRate === 0.3) return "30% 그룹 (비중소 대주주 1년 미만)";
  const key = resolveStockRateKey(
    r.taxCategory,
    // 중소기업 축은 결과에 남지 않는다 — 세율에서 역산한다(10%면 중소, 20%면 비중소).
    // 대주주 단일세율(연혁)이 1년 미만에 걸리는 것은 중소기업뿐이다(비중소 1년 미만은 30%).
    r.appliedRate === 0.1 || (!!r.majorFlatRate && r.isShortTermHolding),
    r.isShortTermHolding,
    r.majorFlatRate?.rate,
  );
  const LABEL: Record<string, string> = {
    "10": "10% 그룹",
    "20": "20% 그룹 (국내 비대주주·국외주식 공통)",
    "20_25": "20~25% 그룹 (대주주 누진)",
    "30": "30% 그룹 (비중소 대주주 1년 미만)",
    other_asset_progressive: "기타자산 누진 (③란 합산 제외)",
    other_asset_progressive_nbl: "기타자산 §104①9호 (③란 합산 제외)",
    exempt_or_out_of_scope: "비과세·범위 밖",
  };
  // 대주주 단일세율의 20%는 비대주주·국외주식과 «같은 세율»이라 한 묶음이다(영 §167의2①1호)
  if (r.majorFlatRate && key === "20") return "20% 그룹 (대주주 단일세율 포함)";
  if (r.majorFlatRate && key === "10") return "10% 그룹 (대주주 단일세율 포함)";
  return LABEL[key] ?? key;
}

export function acquisitionModeLabel(mode: StockTransferResult["acquisitionMode"]): string {
  const map: Record<string, string> = {
    actual: "실가",
    sale_case: "매매사례",
    appraisal: "감정가액",
    // 환산 산식의 근거 — 비상장·상장·취득 후 상장 공통(§165⑤는 취득 후 상장의 취득 당시 기준시가 산정 조문일 뿐이다)
    estimated: `환산취득가 (${STOCK.ENFORCEMENT_DECREE_176_2_2_1_CONVERSION})`,
    face_value: "액면가 (장부분실)",
  };
  return map[mode] ?? mode;
}

/**
 * ⚠️ **`Record<string, string>`이 아니라 union을 키로** 받는다 — 그래야 `taxCategory`가
 *    늘어날 때 컴파일러가 누락을 잡는다. 종전에는 `Record<string,string>` + `?? cat` 폴백이라
 *    `foreign_stock`·`exit_tax`가 빠져 있어도 tsc가 못 잡았고, 그 폴백이 그대로
 *    **내부 enum id를 신고서에 인쇄**했다 (memory `feedback_no_internal_id_in_result`).
 *    파일 아래 `sectionLabel`이 같은 이유로 이미 union 강제를 쓰고 있다.
 */
export function taxCategoryLabel(cat: StockTransferResult["taxCategory"]): string {
  const map: Record<StockTransferResult["taxCategory"], string> = {
    listed_major: "상장 대주주",
    listed_non_major_in_market: "상장 비대주주 (장내)",
    // legacy — 통합 이후 새로 만들지 않는다(저장된 이력 표시용)
    listed_otc_non_major: "상장 비대주주 (장외)",
    listed_off_market_non_major: "상장 비대주주 (장외)",
    unlisted_major: "비상장 대주주",
    unlisted_non_major: "비상장 소액",
    kotc_sme_mid_exempt: "K-OTC 중소·중견 (비과세)",
    kotc_venture_exempt: "K-OTC 벤처 (비과세)",
    other_asset_facility_right: "시설물이용권·회원권 (§94①4 나목)",
    other_asset_block_shareholder: "과점주주 (§94①4 다목)",
    other_asset_heavy_re: "부동산과다보유 (§94①4 라목)",
    // §104①9호 — 분류는 다목·라목 그대로이고 세율만 기본세율 + 10%p다.
    // ⚠️ 이 map은 `map[cat] ?? cat` 폴백이라 **누락돼도 tsc가 잡지 못한다** —
    //   빠뜨리면 내부 id가 화면에 그대로 노출된다(memory `feedback_no_internal_id_in_result`).
    other_asset_block_shareholder_nbl: "과점주주 (§94①4 다목) · §104①9호 비사업용토지 과다소유법인",
    other_asset_heavy_re_nbl: "부동산과다보유 (§94①4 라목) · §104①9호 비사업용토지 과다소유법인",
    out_of_scope_foreign: "해외주식 (별도 도메인)",
    foreign_stock: "국외주식 (§94①3 다목)",
    // `assertNoExitTaxItem`·Step4 분기로 이 표에 도달하지 못하지만 union이 요구한다.
    exit_tax: "국외전출세 (§118의9~§118의16)",
  };
  return map[cat] ?? cat;
}

/**
 * 국외주식(§94①3호**다목**)인가 — 세율 조문이 **11호가 아니라 12호**다.
 *
 * 🔑 세율 값만으로 조문을 붙이면 안 된다. 20%는 §104①11호나목2)(국내 비대주주)에도,
 *   §104①12호나목(국외 그 밖의 주식등)에도 있어 **같은 숫자가 서로 다른 호**다.
 *   종전에는 값만 보고 11호를 찍어 국외주식 신고서에 **틀린 근거 조문이 인쇄**됐다.
 */
export function isForeignStockCategory(result: StockTransferResult): boolean {
  return (
    result.taxCategory === "foreign_stock" ||
    result.taxCategory === "out_of_scope_foreign"
  );
}

/**
 * 국외전출세(§118의9 간주양도)인가 — 국내 「양도」 전용 근거가 통째로 빗나가는 축이다.
 *
 * 세율은 §118의11(§104①11가목2) **준용**), 기본공제는 §118의10④ **별도 그룹**,
 * 신고기한은 §118의15②다. §105①2호(예정신고)는 **존재하지 않는 기한**이다.
 */
export function isExitTaxCategory(result: StockTransferResult): boolean {
  return result.taxCategory === "exit_tax";
}

/**
 * 기타자산(§94①4호 나목 회원권 · 다목·라목 주식)인가 — §94② 우선으로 4호가 된 상장·비상장 주식 포함(엔진 `appliedSection94`).
 *
 * 예정신고 기한이 §105①**1호**(양도일이 속하는 **달**의 말일부터 2개월)이고, 세율은 §104①1호(§55①) 또는 9호다.
 * 반기 기준(§105①2호)은 §94①3호 가목·나목 주식에만 걸린다.
 */
export function isOtherAssetStock(result: StockTransferResult): boolean {
  return (
    result.appliedSection94 === "①4나" ||
    result.appliedSection94 === "①4다" ||
    result.appliedSection94 === "①4라"
  );
}

/** §104①9호(비사업용 토지 과다소유법인 주식) 분류인가 — 세율표가 §104①9호 표(16~55%)다. */
function isClause9Category(result: StockTransferResult): boolean {
  return (
    result.taxCategory === "other_asset_block_shareholder_nbl" ||
    result.taxCategory === "other_asset_heavy_re_nbl"
  );
}

/**
 * 누진세율 근거 라벨 — 세율 «숫자»가 아니라 **분류**로 고른다.
 * §104①9호 표에는 25% 구간이 있어 숫자만 보면 대주주 §104①11호 가목2)로 오인용된다.
 */
export function progressiveBasisLabel(result: StockTransferResult): string | undefined {
  if (isClause9Category(result)) return "§104①9호 세율표";
  if (isOtherAssetStock(result)) return "§104①1호 → §55① 기본세율";
  return undefined;
}

export function rateLabel(result: StockTransferResult): string {
  if (result.isExempt) return "비과세";
  // 과세표준이 0이면 적용한 세율이 없다
  if (result.taxBase <= 0 && result.appliedRate === 0) return "-";
  const longRate = mixedLongRateText(result);
  if (longRate !== undefined) {
    const longBasis = result.majorFlatRate ? `장기 ${result.majorFlatRate.basis}` : "가목2) 장기";
    return `단기 30% · 장기 ${longRate} (§104①11 가목1) 단기 · ${longBasis})`;
  }
  const pct = (result.appliedRate * 100).toFixed(1);
  // 국외전출세 §118의11 — §104①11가목2) 세율을 **준용**한다(3억 이하 20% / 초과 25%).
  // 세율 숫자는 같아도 근거 조문이 다르므로 값만 보고 §104①11을 직접 인용하면 틀리다.
  if (isExitTaxCategory(result)) {
    // 2019.1.1. 전 출국 — §118의11 2018 시행본 「100분의 20」 단일세율(엔진 echo).
    if (result.exitDetail?.flatRateBefore2019) return "20% (§118의11 단일세율 — 2019.1.1. 전 출국분)";
    // 2027.1.1. 이후 출국 국외주식등 — §118의11 2호(가목 중소기업 10% / 나목 그 밖 20%).
    const clause2 = exitClause2Bucket(result);
    if (clause2 === "clause2a") return "10% (§118의11 2호가목 — 중소기업의 주식등)";
    if (clause2 === "clause2b") return "20% (§118의11 2호나목 — 그 밖의 주식등)";
    if (result.appliedRate === 0.20) return "20% (§118의11 → §104①11 가목2) 준용)";
    if (result.appliedRate === 0.25) return "25% (§118의11 → §104①11 가목2) 준용)";
    return `${pct}% (§118의11)`;
  }
  // 국외주식 §104①12호 — 가목 중소기업 10% / 나목 그 밖 20%. 보유기간 구분·누진 없음.
  if (isForeignStockCategory(result)) {
    if (result.appliedRate === 0.20) return "20% (§104①12 나목)";
    if (result.appliedRate === 0.10) return "10% (§104①12 가목 중소)";
    return `${pct}% (§104①12)`;
  }
  const otherAssetBasis = progressiveBasisLabel(result);
  if (otherAssetBasis) return `${pct}% (${otherAssetBasis})`;
  // ST-10 — 2019.12.31. 이전 양도의 대주주 단일세율은 현행 가목 라벨과 근거가 다르다
  if (result.majorFlatRate && result.appliedRate === result.majorFlatRate.rate) {
    return `${result.majorFlatRate.rate * 100}% (${result.majorFlatRate.basis})`;
  }
  if (result.appliedRate === 0.30) return "30% (§104①11 가목1) 단기)";
  if (result.appliedRate === 0.20) return "20% (§104①11 가목2) / 나목2))";
  if (result.appliedRate === 0.10) return "10% (§104①11 나목1) 중소)";
  if (result.appliedRate === 0.25) return "25% (§104①11 가목2) 초과 구간)";
  return `${pct}% (§104①11)`;
}


/**
 * 32행 신고기한 — 라벨·값.
 *
 * 🔑 국외주식(§94①3호**다목**)에는 **예정신고 의무가 없다** — §105① 본문 괄호가
 *   「같은 항 제3호다목 … 은 제외한다」로 빼고, 2호도 「제3호**가목 및 나목**」만 든다.
 *   남는 것은 §110①의 확정신고뿐이다.
 * 🔑 국외전출세는 **§118의15②** — 「출국일이 속하는 달의 말일부터 3개월 이내(납세관리인을
 *   신고한 경우에는 §110①에 따른 확정신고 기간 내)」다.
 * 🔑 기타자산 주식(§94①4호 다목·라목)은 **§105①1호** — 양도일이 속하는 **달**의 말일부터 2개월.
 *   반기 말일 기준(§105①2호)은 §94①3호 가목·나목 주식뿐이다. 두 종류가 섞인 합산 신고는 종목별로 적는다.
 */
/**
 * 신고서 칸 값 — 「값 (… § …)」 꼴이면 첫 「 (」 앞만 칸에 두고, 원문 전체는 근거 주석으로(2026-12-18 · 신고서 양식은 항목명·금액만).
 * 「가목2)」처럼 여는 괄호 없는 조문 표기가 섞여 있어 괄호 짝을 세지 않는다. 「§」가 없으면 그대로 둔다.
 */
export function splitBasis(text: string): { value: string; basis?: string } {
  const i = text.indexOf(" (");
  if (i <= 0 || !text.slice(i).includes("§")) return { value: text };
  return { value: text.slice(0, i), basis: text };
}

/** 같은 행 값들의 근거 주석 — 근거가 붙은 원문만 중복 없이 「 · 」로 잇는다(없으면 undefined) */
export function basisNoteOf(texts: readonly string[]): string | undefined {
  const notes = [...new Set(texts.flatMap((t) => splitBasis(t).basis ?? []))];
  return notes.length > 0 ? notes.join(" · ") : undefined;
}

export function filingDeadlineRow(
  isExit: boolean,
  allForeign: boolean,
  items: StockTransferResult[],
): { label: string; basis: string; text: string } {
  // 항목명은 「32. 신고기한」만 — 근거 조문은 `basis`(신고서 항목 주석)로(2026-12-18 · 신고서 양식은 항목명·금액만)
  if (isExit) {
    return {
      label: "32. 신고기한",
      basis: "§118의15②",
      text: "출국일이 속하는 달의 말일 + 3개월 (납세관리인 신고 시 §110① 확정신고 기간 내)",
    };
  }
  if (allForeign) {
    return {
      label: "32. 신고기한",
      basis: "§110① (확정신고)",
      text: "확정신고: 다음연도 5월 31일 (§110①) — 예정신고 의무 없음 (§105① 본문 괄호)",
    };
  }
  const domestic = items.filter((i) => !isForeignStockCategory(i));
  // 2017.12.31. 이전 양도의 예정신고는 분기 말일 기준(echo가 없는 과거 저장 결과는 반기)
  const stocks = domestic.filter((i) => !isOtherAssetStock(i));
  const quarterCount = stocks.filter((i) => i.preliminaryBasis === "quarter").length;
  const periodEnd =
    quarterCount === 0
      ? "반기 말일 + 2개월"
      : quarterCount === stocks.length
        ? "분기 말일 + 2개월"
        : "2017.12.31. 이전 양도분은 분기 말일, 2018.1.1. 이후는 반기 말일 + 2개월";
  const periodBasisWord =
    quarterCount === 0 ? "반기" : quarterCount === stocks.length ? "분기" : "분기·반기";
  const otherCount = domestic.filter(isOtherAssetStock).length;
  if (otherCount > 0 && otherCount === domestic.length) {
    return {
      label: "32. 신고기한",
      basis: "§105①1호 (양도일이 속하는 달의 말일 + 2개월)",
      text: "예정신고: 양도일이 속하는 달의 말일 + 2개월 / 확정신고: 다음연도 5월 31일",
    };
  }
  if (otherCount > 0) {
    return {
      label: "32. 신고기한",
      basis: "§105①1호·2호 (종목별)",
      text:
        "예정신고: 기타자산 주식(§94①4호)은 양도일이 속하는 달의 말일 + 2개월(§105①1호), " +
        `그 밖의 주식은 ${periodEnd}(§105①2호) / 확정신고: 다음연도 5월 31일`,
    };
  }
  return {
    label: "32. 신고기한",
    basis: `§105①2호 (양도일 ${periodBasisWord} 말일 + 2개월)`,
    text: `예정신고: ${periodEnd} / 확정신고: 다음연도 5월 31일`,
  };
}

/**
 * 26행 「신고불성실 가산세」 주석의 꼬리 — 금액은 감면 후라, 기한 후 신고 감면(§48②)이 있으면 감면 전 금액을 함께 적는다.
 */
export function lateFilingNoteSuffix(echo: StockLateFilingEcho): string {
  const rate = echo.lateFilingReductionRate ?? 0;
  if (rate <= 0) return "";
  return ` · 기한 후 신고 감면 ${Math.round(rate * 100)}% 반영 (감면 전 ${(echo.grossFilingPenalty ?? 0).toLocaleString("ko-KR")})`;
}
