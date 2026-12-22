/**
 * 계산결과 상세명세서 — **부담부증여 §159** 자산별 취득가액·필요경비 산식 빌더.
 *
 * `DetailedStatementGbFormulas.ts`(545줄)에서 분리했다. 그쪽의 부담부증여 분기는 종전에 **방식과 무관하게**
 * 「취득시 자산기준시가 × 채무액 / 증여재산 평가액(기준시가 모드 환산)」과 「안분 취득가액 × 율」을 적어서,
 * K-4(실지)·K-5(환산)·K-6(매매사례)·K-7(감정)에서 거짓 등식이 됐다 — 예: 환산 45,000,000 × 3% = 1,350,000이라고
 * 적었지만 실제 개산공제는 취득시 기준시가 × 채무비율 × 율 = 1,080,000(2026-10-14 계획서 Q-7).
 *
 * 원칙: **적힌 산식이 적힌 값을 만든다**(`feedback_aggregate_display_rederives_engine_value`).
 * 값은 전부 엔진 echo(`perAsset.*.{acquisitionMethod·presumedAcquisition·actualAcquisition·stdPriceAtAcquisition·
 * stdPriceAtTransfer·transferPrice·estimatedDeduction·estimatedDeductionRate}` · `giftValuation.max` · `assumedDebtAmount`)에서
 * 읽고 표시 층이 다시 계산하지 않는다. 중간 절사(floor)는 산식에 적지 않는다.
 *
 * 계획서: docs/00-pm/burdened-gift-appraisal-sales-case-acquisition.plan.md Q-7
 */

import type { TransferBurdenedGiftBreakdown } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { bgOwnedPartOfResult, bgOwnedPartPhrase, BG_PART_LABEL, type BgOwnedPart } from "@/lib/calc/bg-owner-split-result";

type BgAssetBreakdown = TransferBurdenedGiftBreakdown["perAsset"]["land"];

const fmt = (n: number): string => n.toLocaleString("ko-KR");

/** 개산공제율 표시 — 엔진 echo(§163⑥ 3/100 · 미등기 3/1000). */
const pct = (rate: number): string => `${(rate * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** 입력 매매사례가액·감정가액 라벨 + 근거 조문(법령명+조항호). */
const PRESUMED_TEXT = {
  salesCase: { label: "매매사례가액", basis: "소득세법 시행령 §176의2③1호" },
  appraisal: { label: "감정가액", basis: "소득세법 시행령 §176의2③2호" },
} as const;

/** 어느 파트인가 — 호출처가 `perAsset.land`/`building`을 그대로 넘기므로 객체 동일성으로 안다. */
const partOf = (bg: TransferBurdenedGiftBreakdown, a: BgAssetBreakdown): "land" | "building" | undefined =>
  a === bg.perAsset.land ? "land" : a === bg.perAsset.building ? "building" : undefined;

/**
 * 이 파트의 `stdPriceAtAcquisition`이 의제취득일(1985.1.1.) 기준시가인가 — 엔진 echo `preDeemed`(의제취득일 전 상속·증여).
 * 파트별(`three_way_parts`)이면 그 파트 echo가 있을 때만이다(의제취득일 전이 아닌 파트는 취득시 기준시가).
 */
function isPreDeemedPart(bg: TransferBurdenedGiftBreakdown, a: BgAssetBreakdown): boolean {
  const p = bg.preDeemed;
  if (!p) return false;
  if (p.basis !== "three_way_parts") return true;
  const k = partOf(bg, a);
  return k !== undefined && p.parts?.[k] !== undefined;
}

const acqStdName = (bg: TransferBurdenedGiftBreakdown, a: BgAssetBreakdown): string =>
  isPreDeemedPart(bg, a) ? "의제취득일(1985.1.1.) 기준시가" : "취득시 기준시가";

/** 의제취득일 전 상속·증여 ①②③ 후보 이름 — 결과 카드 `BgPreDeemedThreeWayRows`와 같은 이름. */
const PRE_DEEMED_NAME = {
  reported: "① 상증법 평가액(신고가액)",
  sec164: "② §164④~⑦ 취득당시 기준시가(의제취득일)",
  converted: "③ 환산취득가액",
} as const;

/**
 * 의제취득일(1985.1.1.) 전 상속·증여 × 시가 평가(엔진 echo `preDeemed.basis` = three_way·three_way_parts) — 취득가액 = ①②③ 중 큰 금액 × 채무액 / 증여가액.
 * 매매 K-4·K-5 산식(실지취득가액 · 자산별 양도가액 × 취득시 기준시가 / 양도시 기준시가)과 가액·근거·계산 순서가 다르다(엔진은 ③ 전체 환산 뒤 채무비율을 곱한다).
 * 해당하지 않으면 undefined.
 */
function preDeemedAcquisitionFormula(
  bg: TransferBurdenedGiftBreakdown,
  a: BgAssetBreakdown,
  acquisitionPrice: number,
): string | undefined {
  const p = bg.preDeemed;
  const k = partOf(bg, a);
  if (!p || p.basis === "deemed_std" || !k) return undefined;
  const e = p.basis === "three_way_parts" ? p.parts?.[k] : undefined;
  const selected = p.basis === "three_way_parts" ? e?.selected : p.selected;
  if (!selected) return undefined;
  // 이 파트의 ①②③ 채택 금액(채무비율 안분 전). 단일 자산 3자 max는 물건 전체 금액을 의제취득일 기준시가 비율로 토지·건물에 나눈다(엔진) —
  // ①② 채택이면 파트 몫이 `actualAcquisition`에 실리고, 한 파트뿐이면 전체 금액이 곧 그 파트 몫이다. 그 밖(두 파트 · ③)은 몫 금액 echo가 없어 문자로 적는다.
  const other = bg.perAsset[k === "land" ? "building" : "land"];
  const whole =
    e?.wholeAcquisition ??
    a.actualAcquisition ??
    (other.stdPriceAtAcquisition === 0 && other.acquisitionPrice === 0 ? p.wholeAcquisition : undefined);
  const name = p.basis === "three_way_parts" || whole === p.wholeAcquisition ? PRE_DEEMED_NAME[selected] : `${PRE_DEEMED_NAME[selected]} 중 이 파트 몫`;
  const basis = selected === "converted" ? "소득세법 시행령 §176조의2④ · §159①1호" : "소득세법 시행령 §163⑨ · §159①1호";
  const value = whole !== undefined ? fmt(whole) : `${fmt(p.wholeAcquisition ?? 0)} 중 이 파트 몫(의제취득일 기준시가 비율)`;
  return `취득가액 = ${name} × 채무액 / 증여재산 평가액 (①②③ 중 큰 금액 · ${basis})\n        = ${value} × ${fmt(bg.assumedDebtAmount)} / ${fmt(bg.giftValuation.max)}\n        = ${fmt(acquisitionPrice)}`;
}

/** 자산별 취득가액 산식 — 방식(`perAsset.*.acquisitionMethod`)별. */
export function buildBgAcquisitionFormula(
  bg: TransferBurdenedGiftBreakdown,
  a: BgAssetBreakdown,
  acquisitionPrice: number,
): string {
  const debt = fmt(bg.assumedDebtAmount);
  const giftMax = fmt(bg.giftValuation.max);
  const swapDirect = a.acquisitionMethod === "converted" && bg.necessaryExpenseSwap?.chosen === "direct";
  const preDeemed = swapDirect ? undefined : preDeemedAcquisitionFormula(bg, a, acquisitionPrice);
  if (preDeemed) return preDeemed;
  switch (a.acquisitionMethod) {
    case "actual":
      return `취득가액 = 실지취득가액 × 채무액 / 증여재산 평가액 (소득세법 §97①1호가목 · 시행령 §159①1호 본문)\n        = ${fmt(a.actualAcquisition ?? 0)} × ${debt} / ${giftMax}\n        = ${fmt(acquisitionPrice)}`;
    case "salesCase":
    case "appraisal": {
      const t = PRESUMED_TEXT[a.acquisitionMethod];
      return `취득가액 = ${t.label} × 채무액 / 증여재산 평가액 (소득세법 §97①1호나목 · ${t.basis})\n        = ${fmt(a.presumedAcquisition ?? 0)} × ${debt} / ${giftMax}\n        = ${fmt(acquisitionPrice)}`;
    }
    case "converted":
      // §97②2호 단서(실비 택일)가 발동하면 환산취득가액은 차감되지 않는다(취득가액 슬롯 0).
      if (bg.necessaryExpenseSwap?.chosen === "direct") {
        return `취득가액 = 0 (소득세법 §97②2호 단서 — 환산취득가액 대신 자본적지출·양도비를 필요경비로 정함)`;
      }
      return `취득가액 = 자산별 양도가액 × 취득시 기준시가 / 양도시 기준시가 (소득세법 시행령 §176의2②2호 — 환산취득가액)\n        = ${fmt(a.transferPrice)} × ${fmt(a.stdPriceAtAcquisition)} / ${fmt(a.stdPriceAtTransfer)}\n        = ${fmt(acquisitionPrice)}`;
    default:
      // standard_price(기준시가 모드 환산, 소득세법 시행령 §159①1호 괄호) · 방식 echo가 없는 옛 결과
      return `취득가액 = ${isPreDeemedPart(bg, a) ? "의제취득일(1985.1.1.) 자산기준시가" : "취득시 자산기준시가"} × 채무액 / 증여재산 평가액 (소득세법 시행령 §159①1호 괄호 — 기준시가 모드 환산)\n        = ${fmt(a.stdPriceAtAcquisition)} × ${debt} / ${giftMax}\n        = ${fmt(acquisitionPrice)}`;
  }
}

/**
 * 자산별 필요경비 산식 — 개산공제(base = 취득시 기준시가 × 채무비율) 또는 실비 안분.
 *
 * 파트 슬롯(`estimatedDeduction`)은 이월과세 증여세 상당액 산입분(`carryoverGiftTax.landApplied`·`buildingApplied`, 법 §97의2①3호)을 포함한다.
 * 산식은 그 산입분을 뗀 순액으로 적고, 뒤에 「+ 증여세 상당액 … = 슬롯」을 이어 적는다 — 적힌 산식이 적힌 값을 만든다
 * (계획서 `bg-gb-carryover-statement-expense-formula.plan.md` Q-1 a · Q-2 a). 산입분이 없으면 종전 문구 그대로다.
 */
export function buildBgExpenseFormula(
  bg: TransferBurdenedGiftBreakdown,
  a: BgAssetBreakdown,
): string {
  const cgt = bg.carryoverGiftTax;
  // 어느 파트인지는 객체 동일성으로 안다 — 호출처(`cardBg`가 고른 breakdown의 `perAsset.land`/`building`)가 그대로 넘긴다.
  const part = cgt ? (a === bg.perAsset.land ? cgt.landApplied ?? 0 : a === bg.perAsset.building ? cgt.buildingApplied ?? 0 : 0) : 0;
  if (part <= 0) return expenseFormulaOf(bg, a, a.estimatedDeduction, "");
  const addition = `\n        + 증여세 상당액 ${fmt(part)} — 이월과세 §97의2①3호·시행령 §163의2②\n        = ${fmt(a.estimatedDeduction)}`;
  return expenseFormulaOf(bg, a, a.estimatedDeduction - part, addition);
}

/** `amount`는 산식이 만드는 값(산입분을 뗀 순액), `addition`은 값 줄 바로 뒤에 붙는 산입 줄. */
function expenseFormulaOf(bg: TransferBurdenedGiftBreakdown, a: BgAssetBreakdown, amount: number, addition: string): string {
  /**
   * 율 echo가 없으면 **개산공제 경로가 아니다** — K-4(실지취득가)는 실비(자본적지출·양도비)를 채무비율로 안분한 값이
   * 이 슬롯에 들어간다(F-19). §97②2호 단서(swap)가 발동한 환산(K-5)도 같다 — 엔진이 율 echo를 남겨 두므로
   * 판정은 `necessaryExpenseSwap`으로 한다.
   */
  const swapDirect = a.acquisitionMethod === "converted" && bg.necessaryExpenseSwap?.chosen === "direct";
  if (a.estimatedDeductionRate === undefined || swapDirect) {
    const note = swapDirect
      ? "소득세법 §97②2호 단서 — 환산취득가액과 개산공제의 합계보다 실비가 커서 실비를 필요경비로 정했습니다."
      : isPreDeemedPart(bg, a)
      ? "①·② 채택 — 실지거래가액 의제(소득세법 시행령 §163⑨)라 §163⑥ 개산공제를 적용하지 않습니다."
      : "실지취득가액 경로라 §163⑥ 개산공제를 적용하지 않습니다.";
    return `필요경비 = 채무비율 안분 실비 (자본적지출·양도비)\n        = ${fmt(amount)}${addition}\n        ※ ${note}`;
  }
  const rate = pct(a.estimatedDeductionRate);
  // 기준시가 모드(K-1~K-3)는 취득가액이 곧 취득시 기준시가 × 채무비율이라 종전 표기를 유지한다.
  if (a.acquisitionMethod === undefined || a.acquisitionMethod === "standard_price") {
    return `필요경비 = 안분 취득가액 × ${rate} (개산공제, 소령 §163⑥)\n        = ${fmt(a.acquisitionPrice)} × ${a.estimatedDeductionRate}\n        = ${fmt(amount)}${addition}`;
  }
  // 환산·매매사례·감정 — 취득가액이 기준시가 기반이 아니므로 base를 따로 적는다(취득시 기준시가 × 채무비율).
  const presumedNote =
    a.acquisitionMethod === "salesCase" || a.acquisitionMethod === "appraisal"
      ? `\n        ※ ${PRESUMED_TEXT[a.acquisitionMethod].label} 경로 — 필요경비는 개산공제만 인정하며 자본적지출·양도비는 공제하지 않습니다 (소득세법 §97②2호).`
      : "";
  return `필요경비 = ${acqStdName(bg, a)} × 채무액 / 증여재산 평가액 × ${rate} (개산공제, 소령 §163⑥)\n        = ${fmt(a.stdPriceAtAcquisition)} × ${fmt(bg.assumedDebtAmount)} / ${fmt(bg.giftValuation.max)} × ${a.estimatedDeductionRate}\n        = ${fmt(amount)}${addition}${presumedNote}`;
}

// ── 단건(비집계) 결과 — 명세서·신고서 양식 공용 ─────────────────────────────────

/** 단건 부담부증여 표시값 — 엔진 슬롯(`perAsset.*`)의 합. 역산이 아니라 echo다. */
export interface BgSingleDisplay {
  breakdown: TransferBurdenedGiftBreakdown;
  /** 양도가액 = 자산별 양도가액 합 (= 인수 채무액). 폼 `contractTotalPrice`는 부담부증여에서 빈 칸이 정상이라 읽지 않는다. */
  transferPrice: number;
  /** 취득가액 슬롯 합 — §97②2호 단서(swap) 발동 시 0이다(`양도가액 − 취득가액 − 필요경비 = 양도차익` 항등식이 성립하는 값). */
  acquisition: number;
  /** 필요경비 슬롯 합 — 개산공제 또는 실비 안분. */
  expenses: number;
  parts: { label: string; a: BgAssetBreakdown }[];
  /** 토지·건물 소유자 분리 — 증여한 부분(엔진 `splitDetail.selfOwns`). 있으면 산식 머리에 「증여한 건물분」을 붙이고 parts는 그 파트 하나다. */
  ownerPart?: BgOwnedPart;
}

/**
 * 단건 부담부증여 결과의 표시값. 해당하지 않으면 undefined — 호출부는 종전 경로를 그대로 탄다.
 *
 * 제외(종전 경로 유지): 이월과세(`resolveBgCarryoverSingleDisplay`가 같은 슬롯을 읽는다) · 재개발 · 겸용 · 토지·건물 별개 취득. 이 조합들은 취득가액·필요경비가 §159 슬롯과 다른 축으로
 * 정해지므로 슬롯 합을 그대로 표시하면 항등식이 깨질 수 있다(재개발·겸용·별개 취득은 미검증 — 별건. 이월과세 단건은 계획서 `bg-single-carryover-statement-price-rows.plan.md` §1.1에서 항등식 성립을 확인했다). 집계(일반건물·다건)는 호출부가 aggregate로 이미 가른다.
 */
export function resolveBgSingleDisplay(result: TransferTaxResult): BgSingleDisplay | undefined {
  if (result.carryoverTaxationDetail) return undefined;
  return bgSingleDisplayOf(result);
}

/**
 * 이월과세 단건 부담부증여의 표시값 — 필요경비(계획서 `bg-single-carryover-statement-expense-label.plan.md`)와
 * 양도가액·취득가액(`bg-single-carryover-statement-price-rows.plan.md`) 줄 공용. 이월과세가 아닌 단건과 같은 슬롯 echo를 읽는다.
 * 채택 시나리오(A·B)의 `transferBurdenedGiftBreakdown`이 결과에 실려 있다. 7개 시료에서 양도 − 취득 − 경비 = 양도차익이 선다(계획서 §1.1).
 */
export function resolveBgCarryoverSingleDisplay(result: TransferTaxResult): BgSingleDisplay | undefined {
  if (!result.carryoverTaxationDetail) return undefined;
  return bgSingleDisplayOf(result);
}

/**
 * 소유자 분리 부담부증여 단건의 표시값 — 증여한 파트의 §159 슬롯 echo. 취득일 분리(`both`)·재개발·겸용·이월과세는 종전 경로다.
 * 비소유 파트 슬롯은 0이라 합계에 영향이 없고, 산식은 증여한 파트 하나만 적는다(`joinParts`가 「증여한 건물분」을 붙인다).
 * 신고서 양식 표는 분리 열(`splitDetail`)을 그대로 쓰므로 이 값을 읽지 않는다 — 상세 명세서만 읽는다.
 */
export function resolveBgOwnerSplitDisplay(result: TransferTaxResult): BgSingleDisplay | undefined {
  const ownerPart = bgOwnedPartOfResult(result);
  if (!ownerPart || result.carryoverTaxationDetail) return undefined;
  return bgSingleDisplayOf(result, ownerPart);
}

/**
 * 다건(연간 합산) 자산별 산식 — 같은 증여한 파트 슬롯 echo(`resolveBgOwnerSplitDisplay`와 같은 산식 빌더 · 같은 접두).
 * 자산별 취득가액·필요경비 줄이 `splitAcqFormulaText`의 「건물(환산취득가) … 파트별 산정」으로 떨어지면 §159 기준시가 안분이 환산취득가로 읽힌다.
 * 소유자 분리 부담부증여가 아니면(또는 재개발·이월과세) undefined — 호출부는 종전 경로를 탄다.
 */
export function bgOwnerSplitPerAssetFormulas(p: {
  transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown;
  splitDetail?: TransferTaxResult["splitDetail"];
  redevelopmentDetail?: unknown;
  carryoverTaxationDetail?: unknown;
}): { acquisition: string; expense: string } | undefined {
  const ownerPart = bgOwnedPartOfResult(p);
  const bg = p.transferBurdenedGiftBreakdown;
  if (!ownerPart || !bg || p.redevelopmentDetail || p.carryoverTaxationDetail) return undefined;
  const a = bg.perAsset[ownerPart];
  const phrase = bgOwnedPartPhrase(ownerPart);
  return { acquisition: `${phrase} ${buildBgAcquisitionFormula(bg, a, a.acquisitionPrice)}`, expense: `${phrase} ${buildBgExpenseFormula(bg, a)}` };
}

/**
 * 묶음·연간 합산의 주택·토지·건물 자산 행 산식 — 단건과 같은 §159 슬롯 산식. 일반건물 파트 카드는 호출부가 파트별 산식으로 먼저 그린다.
 * 종전에는 「자산별 양도비 합계」·「자산별 취득가액」으로 떨어져 개산공제가 양도비로 읽혔다(실측 2026-12-22 — 필요경비 3,000,000 = 100,000,000 × 3%).
 * 재개발·겸용 파트·별개 취득·이월과세는 자산 값이 §159 슬롯과 다른 축이라 종전 경로다. 슬롯 합이 행 값과 다르면 적힌 산식이 적힌 값을 만들지 못하므로 그리지 않는다.
 */
export function bgAssetRowFormulas(
  p: Pick<PerPropertyBreakdown, "acquisitionPrice" | "necessaryExpense" | "transferBurdenedGiftBreakdown" | "redevelopmentDetail" | "splitDetail" | "carryoverTaxationDetail" | "displayAcquisitionMode">,
  shared: TransferBurdenedGiftBreakdown | undefined,
): { acquisition: string; expense: string } | undefined {
  const bg = p.transferBurdenedGiftBreakdown ?? shared;
  if (!bg || p.redevelopmentDetail || p.splitDetail || p.carryoverTaxationDetail || p.displayAcquisitionMode) return undefined;
  const d = bgSingleDisplayOf({ transferBurdenedGiftBreakdown: bg });
  if (!d || d.acquisition !== p.acquisitionPrice || d.expenses !== p.necessaryExpense) return undefined;
  return { acquisition: buildBgSingleAcquisitionFormula(d), expense: buildBgSingleExpenseFormula(d) };
}

function bgSingleDisplayOf(
  result: Pick<TransferTaxResult, "transferBurdenedGiftBreakdown" | "redevelopmentDetail" | "mixedUseDetail" | "splitDetail">,
  ownerPart?: BgOwnedPart,
): BgSingleDisplay | undefined {
  const bg = result.transferBurdenedGiftBreakdown;
  if (!bg || result.redevelopmentDetail || result.mixedUseDetail || (result.splitDetail && !ownerPart)) {
    return undefined;
  }
  const all = [
    { label: "토지", a: bg.perAsset.land },
    { label: "건물", a: bg.perAsset.building },
  ];
  // 값이 있는 파트만 — 토지 자산은 건물 슬롯이, 주택·건물 자산은 토지 슬롯이 0이다. 소유자 분리는 증여한 파트 하나로 못 박는다(비소유 파트는 0이 계약이다).
  const parts = ownerPart
    ? all.filter(({ label }) => label === BG_PART_LABEL[ownerPart])
    : all.filter(({ a }) => a.sangjeungbeopValue > 0 || a.transferPrice > 0 || a.acquisitionPrice > 0 || a.estimatedDeduction > 0);
  const sum = (pick: (a: BgAssetBreakdown) => number) => all.reduce((n, { a }) => n + pick(a), 0);
  return {
    breakdown: bg,
    transferPrice: sum((a) => a.transferPrice),
    acquisition: sum((a) => a.acquisitionPrice),
    expenses: sum((a) => a.estimatedDeduction),
    parts,
    ...(ownerPart ? { ownerPart } : {}),
  };
}

/** 파트가 둘이면 「토지 」·「건물 」 접두를 붙여 이어 쓴다 — 한 파트면 접두 없이(자산 하나의 산식이다). 소유자 분리는 「증여한 건물분 」을 붙인다. */
function joinParts(d: BgSingleDisplay, build: (a: BgAssetBreakdown) => string): string {
  if (d.ownerPart) return d.parts.map(({ a }) => `${bgOwnedPartPhrase(d.ownerPart!)} ${build(a)}`).join("\n");
  return d.parts.length > 1
    ? d.parts.map(({ label, a }) => `${label} ${build(a)}`).join("\n")
    : d.parts.map(({ a }) => build(a)).join("\n");
}

/** 단건 취득가액 산식 — 자산별 산식(`buildBgAcquisitionFormula`)을 재사용한다(산식 단일 소스). */
export function buildBgSingleAcquisitionFormula(d: BgSingleDisplay): string {
  return joinParts(d, (a) => buildBgAcquisitionFormula(d.breakdown, a, a.acquisitionPrice));
}

/** 단건 필요경비 산식 — 자산별 산식(`buildBgExpenseFormula`)을 재사용한다. */
export function buildBgSingleExpenseFormula(d: BgSingleDisplay): string {
  return joinParts(d, (a) => buildBgExpenseFormula(d.breakdown, a));
}

/** §97②2호 단서(swap) 발동 시 취득가액 칸 고지 — 차감하지 않은 환산취득가액을 밝힌다. 미발동이면 undefined. */
export function bgSwapAcquisitionNote(d: BgSingleDisplay): string | undefined {
  if (d.breakdown.necessaryExpenseSwap?.chosen !== "direct") return undefined;
  const before = d.breakdown.convertedAcquisitionBeforeSwap;
  return `「소득세법」 §97②2호 단서 — 환산취득가액 ${fmt((before?.land ?? 0) + (before?.building ?? 0))}을 차감하지 않고 자본적지출·양도비를 필요경비로 적용`;
}
