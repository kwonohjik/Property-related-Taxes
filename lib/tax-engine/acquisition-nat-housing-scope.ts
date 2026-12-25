/**
 * 농어촌특별세 「서민주택」 판정 — 부수토지 배율·다가구 가구당 면적·부분 과세
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §4·§5 · 결정 §15)
 *
 * 농어촌특별세법 §4 9호(감면분 비과세)·11호(6호분 비과세)의 「서민주택」은 시행령 §4⑤(2022.12.31. 이전 취득은 ④)가
 * 「국민주택 규모(다가구주택은 가구당 전용면적) 이하 주거용 건물과 이에 부수되는 토지로서 주택바닥면적 × 용도지역별 적용배율
 * 이내의 토지」로 정한다. 면적만 보던 종전 판정(`isNationalHousingScale`)에 유형·배율·가구 답을 얹어 scope를 정한다.
 *
 * - legacy: 유형 미전송 — 면적만 보는 종전 판정(직접 API 하위호환 · 고지)
 * - none  : 전부 과세(한도 초과 · 한도 이하 가구 없음)
 * - all   : 전부 서민주택(6호 비과세 · 감면분 비과세)
 * - partial: 일부만 서민주택 — 서민주택이 아닌 부분 과세표준(사용자 직접 입력)에만 과세. 엔진은 면적·가액으로 나누지 않는다(자동 안분 금지)
 *
 * 순수 함수 — 판정 술어는 ⑫ Zod superRefine·엔진 방어·UI ⑧⑤가 공유한다(single-source-engine-helper).
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { round2 } from "./area-utils";
import { resolveNationalHousingScaleArea } from "./acquisition-rural-vacant-reduction";
import { isFamilyBurdenedGiftWhole } from "./acquisition-burdened-family";
import { isFamilySaleSplit } from "./acquisition-family-sale";
import { burdenedGiftWholeSpecialRate } from "./acquisition-burdened-special-rate";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type { AcquisitionTaxInput, AcquisitionTaxResult } from "./types/acquisition.types";

export type NatHousingKind = NonNullable<AcquisitionTaxInput["natHousingKind"]>;
export type NatHousingScope =
  | { mode: "legacy" }
  | { mode: "none" }
  | { mode: "all" }
  | { mode: "partial"; nonScaleTaxBase: number; taxBase: number };

export const NAT_HOUSING_KINDS: readonly NatHousingKind[] = ["collective", "single_family", "multi_household"];
export function isNatHousingKind(v: unknown): v is NatHousingKind {
  return typeof v === "string" && (NAT_HOUSING_KINDS as readonly string[]).includes(v);
}

/** 국민주택 규모 한도 ㎡ — 85 · 수도권 외 도시지역이 아닌 읍·면 100 (숫자를 UI에 하드코딩하지 않는다) */
export function natHousingAreaLimit(isRuralRegion?: boolean): number {
  return isRuralRegion ? ACQUISITION_CONST.RURAL_RURAL_EXEMPT_AREA_SQM : ACQUISITION_CONST.RURAL_EXEMPT_AREA_SQM;
}

/** 간주취득 원인 — 1단계 면적 칸이 없고 서민주택 판정 대상이 아니다 */
function isDeemedCause(cause: string): boolean {
  return cause === "deemed_renovation" || cause === "deemed_land_category" || cause === "deemed_major_shareholder";
}

/**
 * 토지를 함께 취득하는 원인인가 — 원시취득(신축·증축·개축·매립)은 건물만 취득해 부수토지 배율을 묻지 않는다(과세표준은 건물분).
 * 간주취득은 판정 대상이 아니라 false.
 */
export function natHousingLandAcquired(cause: string): boolean {
  return !["new_construction", "extension", "reconstruction", "reclamation"].includes(cause) && !isDeemedCause(cause);
}

/** 서민주택 판정 카드가 보이는가 — 주택 ∧ 간주취득 아님 ∧ 면적 > 0 */
export function natHousingVisible(a: { propertyType: string; acquisitionCause: string; areaSqm?: number }): boolean {
  return a.propertyType === "housing" && !isDeemedCause(a.acquisitionCause) && a.areaSqm !== undefined && a.areaSqm > 0;
}

export interface NatHousingQuestionFlags {
  visible: boolean;
  /** 판정 면적(round2) ≤ 한도 */
  withinLimit: boolean;
  /** 주택 유형 필수 — 보이고 면적 ≤ 한도(면적 > 한도이면 선택: 미선택 = 현행 전액 과세) */
  kindRequired: boolean;
  /** 부수토지 배율 이내/초과 질문 */
  landRatio: boolean;
  /** 다가구 + 면적(가장 큰 가구) > 한도 — 한도 이하 가구 있음/없음 질문 */
  withinUnits: boolean;
}

/**
 * 질문 노출 술어 단일 소스(계획서 §7.2) — UI ⑤⑧·④·⑫·엔진이 같은 값을 읽는다.
 * `areaSqm`은 `resolveNationalHousingScaleArea` 해석 면적(§16 증축 합산 반영 · R-5)을 넣는다.
 */
export function natHousingQuestionFlags(a: {
  propertyType: string;
  acquisitionCause: string;
  areaSqm?: number;
  isRuralRegion?: boolean;
  kind?: NatHousingKind | "" | string;
  /** 다가구 > 한도 질문의 답 — 미답이면 undefined */
  withinUnitsExist?: boolean;
}): NatHousingQuestionFlags {
  const visible = natHousingVisible(a);
  const withinLimit = visible && round2(a.areaSqm!) <= natHousingAreaLimit(a.isRuralRegion);
  const kindRequired = visible && withinLimit;
  const detached = a.kind === "single_family" || a.kind === "multi_household";
  const multi = a.kind === "multi_household";
  const withinUnits = visible && multi && !withinLimit;
  const landRatio =
    visible && detached && natHousingLandAcquired(a.acquisitionCause) && (withinLimit || (multi && a.withinUnitsExist === true));
  return { visible, withinLimit, kindRequired, landRatio, withinUnits };
}

/** 서민주택이 아닌 부분 과세표준 칸 노출 — partial 판정과 같다 */
export function natHousingNonScaleVisible(f: NatHousingQuestionFlags, a: { landOverRatio?: boolean; withinUnitsExist?: boolean }): boolean {
  return (f.landRatio && a.landOverRatio === true) || (f.withinUnits && a.withinUnitsExist === true);
}

type ScopeInput = Pick<
  AcquisitionTaxInput,
  | "propertyType" | "acquisitionCause" | "areaSqm" | "isRuralRegion" | "natHousingKind" | "natHousingLandOverRatio"
  | "natHousingWithinUnitsExist" | "natHousingNonScaleTaxBase" | "natHousingNonScaleOnerousTaxBase"
  | "isRuralHousingReduction" | "ruralHousingExistingArea" | "giftRelation" | "giftorRelation"
  | "giftDebtRepaymentProven" | "specialRateType"
> & Partial<Pick<
  AcquisitionTaxInput,
  | "acquiredBy" | "reportedPrice" | "marketValue" | "standardValue" | "standardPriceInput" | "saleSellerRelation" | "saleProvenPayment"
  | "installments" | "acquisitionOwnershipShare" | "balancePaymentDate" | "registrationDate"
>>;

/** 부담부증여를 유상분·무상분으로 나눠 계산하는가 — 배우자·직계존비속 간은 채무 상환능력을 증명하지 않으면 전부 증여로 본다(R-10) · 이혼 재산분할은 나누지 않는다 */
function isBurdenedSeparated(input: ScopeInput): boolean {
  // 배우자·직계존비속 매매(§7⑪)를 유상·증여로 나누는 경우도 두 부분이다
  if (input.acquisitionCause === "purchase") {
    return input.acquiredBy !== undefined && isFamilySaleSplit({ ...input, acquiredBy: input.acquiredBy, reportedPrice: input.reportedPrice ?? 0 });
  }
  return input.acquisitionCause === "burdened_gift" && !isFamilyBurdenedGiftWhole(input)
    && burdenedGiftWholeSpecialRate(input) === undefined;
}

type Classified = { kind: "legacy" | "none" | "all" | "partial"; flags: NatHousingQuestionFlags };

function classify(input: ScopeInput, areaSqm: number | undefined): Classified | { issue: { path: string; message: string } } {
  const flags = natHousingQuestionFlags({
    propertyType: input.propertyType, acquisitionCause: input.acquisitionCause, areaSqm, isRuralRegion: input.isRuralRegion,
    kind: input.natHousingKind, withinUnitsExist: input.natHousingWithinUnitsExist,
  });
  const kind = input.natHousingKind;
  if (kind === undefined || !flags.visible) return { kind: "legacy", flags };
  if (kind === "collective") return { kind: flags.withinLimit ? "all" : "none", flags };
  // 단독·다가구
  if (flags.withinUnits) {
    if (input.natHousingWithinUnitsExist === undefined) {
      return { issue: { path: "natHousingWithinUnitsExist", message: "다가구주택이고 면적(가장 큰 가구)이 국민주택 규모를 넘으면 국민주택 규모 이하 가구가 있는지 입력해야 합니다 — 농어촌특별세법 시행령 §4⑤" } };
    }
    // S11 배율 답(landRatio 질문)은 판정에 쓰지 않는다 — 배율 초과 토지분을 금액에 합산하라는 안내·사유 echo용(계획서 §4.1 · 엔진은 두 몫을 구분하지 않는다)
    return { kind: input.natHousingWithinUnitsExist ? "partial" : "none", flags };
  }
  if (!flags.withinLimit) return { kind: "none", flags };
  if (!flags.landRatio) return { kind: "all", flags }; // 원시취득 등 토지를 취득하지 않는다
  if (input.natHousingLandOverRatio === undefined) {
    return { issue: { path: "natHousingLandOverRatio", message: "부수토지가 주택바닥면적 × 용도지역별 적용배율 이내인지 입력해야 합니다 — 농어촌특별세법 시행령 §4⑤" } };
  }
  return { kind: input.natHousingLandOverRatio ? "partial" : "all", flags };
}

/**
 * 입력 모순·누락 — Zod superRefine(⑫)과 엔진 방어가 같이 쓰는 단일 술어(⑧ UI도 같은 질문 술어를 읽는다).
 * 유형 미전송이면 검사하지 않는다(legacy). 유형을 보냈는데 필수 하위 답이 없거나 모순이면 첫 문제를 돌려준다.
 */
export function natHousingInputIssue(input: ScopeInput): { path: string; message: string } | null {
  if (input.natHousingKind === undefined) return null;
  const area = resolveNationalHousingScaleArea(input).areaSqm;
  const c = classify(input, area);
  if ("issue" in c) return c.issue;
  const nonScale = input.natHousingNonScaleTaxBase;
  if (input.natHousingKind === "collective") {
    for (const [path, v] of [
      ["natHousingLandOverRatio", input.natHousingLandOverRatio],
      ["natHousingWithinUnitsExist", input.natHousingWithinUnitsExist],
      ["natHousingNonScaleTaxBase", nonScale],
      ["natHousingNonScaleOnerousTaxBase", input.natHousingNonScaleOnerousTaxBase],
    ] as const) {
      if (v !== undefined && c.flags.visible) return { path, message: "공동주택은 대지권이라 부수토지 배율·한도 이하 가구·서민주택이 아닌 부분 과세표준을 입력하지 않습니다" };
    }
    return null;
  }
  if (c.kind !== "partial") {
    if (c.flags.visible && nonScale !== undefined) {
      return { path: "natHousingNonScaleTaxBase", message: "서민주택이 아닌 부분 과세표준은 일부만 서민주택일 때(부수토지 배율 초과 · 한도 이하 가구 있음)만 입력합니다" };
    }
    return null;
  }
  if (!(nonScale !== undefined && nonScale > 0)) {
    return { path: "natHousingNonScaleTaxBase", message: "일부만 서민주택이면 서민주택이 아닌 부분의 과세표준(원, 0 초과)을 직접 입력해야 합니다 — 계산기는 면적·가액으로 나누지 않습니다" };
  }
  if (isBurdenedSeparated(input)) {
    const on = input.natHousingNonScaleOnerousTaxBase;
    if (on === undefined) {
      return { path: "natHousingNonScaleOnerousTaxBase", message: "유상분과 무상분을 나누는 취득(부담부증여·배우자·직계존비속 매매)은 서민주택이 아닌 부분 중 유상분 몫(0 가능)을 직접 입력해야 합니다" };
    }
    if (on < 0 || on > nonScale) {
      return { path: "natHousingNonScaleOnerousTaxBase", message: "유상분 몫은 0 이상이고 서민주택이 아닌 부분 과세표준 이하여야 합니다" };
    }
  }
  return null;
}

/** 엔진 입력 검증 실패 — Route가 422로 바꾼다 */
function invalid(message: string): never {
  throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, message);
}

const PARTIAL_NOTICE =
  "농어촌특별세 서민주택 판정 — 서민주택이 아닌 부분(배율을 넘는 부수토지분·국민주택 규모를 넘는 가구분)의 과세표준에만 농어촌특별세(§5①6호)를 매겼습니다. " +
  "「그 부분만 과세」는 농어촌특별세법 시행령 §4⑤ 문언과 조세심판원 2008지0037·2013지0928 유추이며 정면 해석례를 찾지 못했습니다(확인 필요).";
const LEGACY_NOTICE =
  "주택 유형(공동주택·단독주택·다가구주택)이 입력되지 않아 면적만으로 농어촌특별세 서민주택(시행령 §4⑤)을 판정했습니다 — 부수토지 배율·다가구 가구당 면적은 판정하지 않았습니다(확인 필요).";

export interface NatHousingResolution {
  scope: NatHousingScope;
  notices: string[];
  /** 결과 echo(감면 비율 적용 여부는 호출부가 채운다) */
  echo?: AcquisitionTaxResult["natHousingScope"];
}

/**
 * 서민주택 scope를 한 번만 정한다(`acquisition-tax.ts`) — 결과를 본세 경로·감면 선택에 전달만 한다.
 * @param scaleAreaSqm `resolveNationalHousingScaleArea` 해석 면적(§16 증축 합산 반영)
 */
export function resolveNatHousingScope(
  input: ScopeInput,
  taxBase: number,
  scaleAreaSqm: number | undefined,
  acquisitionDate: string | Date,
): NatHousingResolution {
  // 엔진 직접 호출은 취득일이 Date로 올 수 있다(API 경로는 문자열)
  const acquisitionIso = typeof acquisitionDate === "string" ? acquisitionDate.slice(0, 10) : acquisitionDate.toISOString().slice(0, 10);
  const legalBasis = acquisitionIso < "2023-01-01" ? ACQUISITION.RURAL_SEOMIN_DEF_4_4 : ACQUISITION.RURAL_RURAL_REGION_EXEMPT;
  const c = classify(input, scaleAreaSqm);
  if ("issue" in c) return invalid(c.issue.message);
  const issue = natHousingInputIssue({ ...input, areaSqm: input.areaSqm });
  if (issue) return invalid(issue.message);

  if (c.kind === "legacy") {
    const notices = natHousingVisible({ propertyType: input.propertyType, acquisitionCause: input.acquisitionCause, areaSqm: scaleAreaSqm })
      && input.natHousingKind === undefined && c.flags.withinLimit
      ? [LEGACY_NOTICE] : [];
    return { scope: { mode: "legacy" }, notices, echo: notices.length > 0 ? { mode: "legacy", legalBasis } : undefined };
  }
  if (c.kind !== "partial") {
    return { scope: { mode: c.kind }, notices: [], echo: { mode: c.kind, housingKind: input.natHousingKind, legalBasis } };
  }
  const nonScale = input.natHousingNonScaleTaxBase!;
  if (nonScale > taxBase) invalid(`서민주택이 아닌 부분 과세표준(${nonScale.toLocaleString("ko-KR")}원)이 전체 과세표준(${taxBase.toLocaleString("ko-KR")}원)보다 큽니다.`);
  return {
    scope: { mode: "partial", nonScaleTaxBase: nonScale, taxBase },
    notices: [PARTIAL_NOTICE],
    echo: {
      mode: "partial", housingKind: input.natHousingKind, taxBase, nonScaleTaxBase: nonScale,
      ...(isBurdenedSeparated(input) ? { onerousNonScaleTaxBase: input.natHousingNonScaleOnerousTaxBase } : {}),
      // 다가구 한도 초과(S11)에서 배율 답은 판정에 쓰지 않고 금액에 배율 초과 토지분을 합산했는지 보이는 데만 쓴다(계획서 §4.1 — 엔진은 두 몫을 구분하지 않는다)
      partialReasons: [
        ...(c.flags.landRatio && input.natHousingLandOverRatio === true ? (["land_over_ratio"] as const) : []),
        ...(c.flags.withinUnits ? (["over_limit_units"] as const) : []),
      ],
      legalBasis,
    },
  };
}

/** partial 비율 적용 — 감면액·세액 × (서민주택 아닌 부분 ÷ 전체 과세표준). 그 밖의 scope는 그대로 */
export function natHousingShare(amount: number, scope: NatHousingScope | undefined): number {
  return scope?.mode === "partial" ? safeMultiplyThenDivide(amount, scope.nonScaleTaxBase, scope.taxBase) : amount;
}

/**
 * 6호 감면(R 재감면) — 현행 산식(「감면 전 6호 − 2% 치환 세액에 감면을 다시 적용한 6호」)은 전부 과세 기준이다.
 * partial이면 전부 과세 기준 감면액을 먼저 구한 뒤 같은 과세표준 비율을 곱한다(직접 적용은 한도형 감면에서 감면이 부푼다 — 계획서 §5.5 · 반증 R-6).
 * 감면 전 6호(`ruralBefore`)를 넘지 않는다.
 */
export function natRuralReduction(a: { ruralBefore: number; baseR: number; ruralAfter: number; scope?: NatHousingScope }): number {
  if (a.scope?.mode !== "partial") return Math.max(0, a.ruralBefore - a.ruralAfter);
  const full = Math.max(0, applyRate(a.baseR, ACQUISITION_CONST.RURAL_SURCHARGE_RATE) - a.ruralAfter);
  return Math.min(a.ruralBefore, natHousingShare(full, a.scope));
}

/** 초과액·0원 재계산(§73·§29①·§92·§80 — Q4 (가)) — 서민주택이 아닌 부분을 초과액 몫으로 같은 비율로 나눈다. partial이 아니면 그대로 */
export function natHousingScopeForExcess(scope: NatHousingScope | undefined, excess: number): NatHousingScope | undefined {
  if (scope?.mode !== "partial") return scope;
  return { mode: "partial", nonScaleTaxBase: natHousingShare(excess, scope), taxBase: excess };
}

/**
 * 부담부증여 부분별 scope — 유상분·무상분에 사용자가 입력한 몫을 그대로 건다(비율 안분 아님 · Q3).
 * 한쪽 몫이 0이면 그 부분은 서민주택이 아닌 부분이 0원인 partial이다(6호 0). `all`로 넘기면 6호가 면적 판정(`isNationalHousingScale`)으로
 * 떨어져 다가구 한도 초과(S11)에서 그 부분 과세표준 전체에 6호가 붙는다.
 */
export function natHousingScopeForBurdened(
  scope: NatHousingScope | undefined,
  input: Pick<AcquisitionTaxInput, "natHousingNonScaleOnerousTaxBase">,
  onerousTaxBase: number,
  gratuitousTaxBase: number,
): { onerous: NatHousingScope | undefined; gratuitous: NatHousingScope | undefined } {
  if (scope?.mode !== "partial") return { onerous: scope, gratuitous: scope };
  const on = input.natHousingNonScaleOnerousTaxBase;
  if (on === undefined) return invalid("유상분과 무상분을 나누는 취득은 서민주택이 아닌 부분 중 유상분 몫을 입력해야 합니다.");
  const gr = scope.nonScaleTaxBase - on;
  if (on < 0 || gr < 0) invalid("유상분 몫은 0 이상이고 서민주택이 아닌 부분 과세표준 이하여야 합니다.");
  if (on > onerousTaxBase) invalid(`유상분 몫(${on.toLocaleString("ko-KR")}원)이 유상분 과세표준(${onerousTaxBase.toLocaleString("ko-KR")}원)보다 큽니다.`);
  if (gr > gratuitousTaxBase) invalid(`무상분 몫(${gr.toLocaleString("ko-KR")}원)이 무상분 과세표준(${gratuitousTaxBase.toLocaleString("ko-KR")}원)보다 큽니다.`);
  const part = (nonScale: number, base: number): NatHousingScope => ({ mode: "partial", nonScaleTaxBase: nonScale, taxBase: base });
  return { onerous: part(on, onerousTaxBase), gratuitous: part(gr, gratuitousTaxBase) };
}
