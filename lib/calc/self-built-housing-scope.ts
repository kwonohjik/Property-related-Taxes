/**
 * 일체 주택 **본인 신축** × 「소득세법」 §114조의2 환산·감정가액 5% 가산세 — base 를 **건물분**으로 구하는 입력 축의 **적용 범위** 단일 소스.
 *
 * 계획서: docs/00-pm/self-built-housing-building-base-114-2.plan.md (§7.4 · §9 PR-2 · 사용자 확정 Q-3·Q-4·Q-5·Q-10~12)
 *
 * ⑤(카드 노출)·⑧(필수 검증)·④(전송)이 **같은 이 함수**를 읽는다 — 어느 한쪽만 다르면 «화면에 없는 칸을 요구»(dead-end)하거나
 * «화면에 없는 stale 값이 전송»된다(`donor-built-scope.ts`·`extension-appraisal-penalty.ts` 선례). 숨은 입력 = 미전송 = 미요구.
 *
 * 엔진 거울: `transfer-tax-self-built-housing-penalty.ts` 의 `unreachableReason`(정적 거부) + `selfBuiltHousingGateOpen`(5년·시행일) + `splitActive`(건물 파트가 이미 축).
 *   · 정적 거부 — 비주택·매매 외 취득·본인 신축 아님·겸용·증축·PHD  → 모두 null (부담부증여는 `bgSelfBuiltHousingScope` — V-7)
 *   · 게이트 — 신축일부터 5년 이내(당일 포함) ∧ 환산은 양도일 ≥ 2018-01-01, 감정은 ≥ 2020-01-01. 실지거래가·매매사례는 조문 대상이 아니다
 *   · 분리 — 토지·건물 취득일 분리·소유자 분리·배율 초과분 분리는 `isSplitPayloadActive` 가 참 → null (그 카드(S3-1·#17)가 같은 칸을 받는다 — `data-field` 중복 방지)
 *   · 영 §164⑨ 공익수용·공매 특례는 범위 밖이 아니다(Q-12 후속 PR-A) — 환산이면 H_T′(차감 후)를 같은 비례 규칙으로 나눠 건물분을 구하고, 감정은 양도 당시 기준시가를 쓰지 않아 무관하다. 새 입력 칸은 없다(보상액·보상기초·경락가는 ② 양도정보 입력) —
 *     카드는 `sec164_9` 로 안내 문단만 띄운다(`selfBuiltHousingSec164_9Kind`).
 *   · 방식 — ④가 싣는 방식과 같다. 환산·감정 플래그가 함께 켜진 잔재는 첫 자산=감정, 함께 양도 자산=환산(아래). 엄격화(PR-4)로 엔진이 입력 부재를 던지므로 이 집합이 엔진이 던지는 집합과 같아야 한다
 *
 * 증축은 Q-4 확정으로 제외한다(기준시가 비례 안분이면 수학적으로 같은 값 — 현행 증축부분 한정 base 유지).
 *
 * 「건물(토지 제외)」(계획서 docs/00-pm/donor-built-114-2-penalty-land-base.plan.md PR-1 · 사용자 결정 2026-12-24 Q-1 a·Q-3 a):
 *   양쪽 소유·같은 날 취득 건물은 기준시가 = 토지분 + 건물분(F-2 `buildingStdTwoPartsApplies`)이라 같은 축을 탄다. 그 술어를 import 하지 않고(순환 묶음 R-5)
 *   여기 있는 판정으로 같은 집합을 만든다 — 매매는 `selfBuiltActive`, 소유자 분리·토지 취득일 다름은 `isSplitPayloadActive`, 부담부증여는 아래 종류 조건.
 *   같은 집합인지는 parity anchor(`__tests__/calc/self-built-building-scope-parity.anchor.test.ts` · V-13)가 고정한다.
 *   환산이면 부분 칸(취득·양도 당시 토지 공시지가·건물 기준시가)을 ③(`CompanionAcqStdPriceSection` twoParts)이 이미 그리므로 `partsInAcqSection` 으로 ⑤가 다시 그리지 않는다.
 *   감정 + «구분 표시 없음»은 ③이 총액 한 칸뿐이라 ⑤가 (가) 칸을 그린다(DOM anchor `self-built-building-share-ui.anchor.test.tsx`).
 *   환산 × 영 §164⑨1호 공익수용 특례는 범위 밖(엔진 `unreachableReason`과 같은 조건 — 종전 base) — 대신 ⑤가 «토지분이 기준에 남는다 · 확인 필요» 고지를 띄운다
 *   ({@link selfBuiltBuildingExpropriationExcluded}). 2호 공매·경락은 범위 안이다(분모 = 기준시가 합계의 차감값 — 주택과 같은 비례 규칙 · 계획서 §14.7).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { calculateBuildingPenalty } from "@/lib/tax-engine/transfer-tax-building-penalty";
import { isAuctionEligibleAssetKind } from "@/lib/tax-engine/expropriation-scope";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { selfBuiltActive } from "./self-built-scope";
import { primaryAcquisitionModeFlags } from "./transfer-tax-api-primary-context";
import { isSplitPayloadActive } from "./transfer-tax-api-split";
import { usesPhdGate } from "./transfer-lump-sum-base-gate";
import { bgCollateralForcesStdAcq } from "./burdened-gift-collateral-win";
import { bgHouseSplitActive } from "./bg-house-split";

export interface SelfBuiltHousingScopeCtx {
  /** 양도일(YYYY-MM-DD) — 5년·시행일 게이트와 배율 초과분 분리 판정에 필요 */
  transferDate?: string;
  /** 함께 양도하는 두 번째 이후 자산 — PHD 는 첫 자산에만 닿는다 */
  isNonPrimary?: boolean;
}

export interface SelfBuiltHousingScope {
  method: "estimated" | "appraisal";
  /** (가) 취득 당시 토지 ㎡당 공시지가·건물 기준시가 — 환산, 또는 감정 + 「구분 표시 없음」 */
  acq: boolean;
  /** (나) 양도 당시 토지·건물 기준시가 + 양도가액 구분 — 환산만 */
  sale: boolean;
  /** 건물 감정가액 직접 입력 — 감정 + 감정서에 건물 가액이 구분 표시됨 */
  directAppraisal: boolean;
  /** 환산 ∧ 영 §164⑨ 공익수용(1호)·공매·경락(2호) — 카드 안내 문단 판정. 엔진이 분모를 H_T′ 로 쓰는 셀과 같은 원 플래그(1호 우선) */
  sec164_9?: "expropriation" | "auction";
  /**
   * 부담부증여(§159) — 양도가액이 채무 안분분이라 계약서 양도가액 구분(`sale` 하위)이 없고, 양도 당시 토지·건물 기준시가만 받는다.
   * 감정가액 총액은 ⑤ 부담부증여 블록의 감정가액(`bgPresumedAcquisitionTotal`)이다(V-7 · `bg-housing-114-2-building-base.plan.md`).
   */
  burdenedGift?: true;
  /** 「건물(토지 제외)」 × 환산 — 부분 칸을 ③ 취득 정보가 이미 그린다(⑤는 양도가액 구분만 — Q-3 a). 감정은 ③에 부분 칸이 없어 ⑤가 (가)를 그린다 */
  partsInAcqSection?: true;
}

/** 환산 ∧ 영 §164⑨ 특례 원 플래그 — 1호(수용)가 2호(공매·경락)보다 우선한다(`resolveConversionDenominatorAtTransfer` 의 N3 배타와 같은 순서). 감정이면 없음. */
function selfBuiltHousingSec164_9Kind(asset: AssetForm, method: "estimated" | "appraisal"): "expropriation" | "auction" | undefined {
  if (method !== "estimated") return undefined;
  if (asset.transferCause === "public_expropriation") return "expropriation";
  if (asset.isAuctionTransfer === true && isAuctionEligibleAssetKind(asset.assetKind)) return "auction";
  return undefined;
}

/** 감정평가서에 건물 가액이 구분 표시되어 있지 않다(= 취득 당시 기준시가 비율로 나눈다) — ⑤·⑧·④가 같은 기본값(false = 직접 입력)을 읽는다. */
export function selfBuiltAppraisalNoSplit(asset: Pick<AssetForm, "selfBuiltAppraisalNoSplit"> | undefined): boolean {
  return asset?.selfBuiltAppraisalNoSplit === true;
}

/** 가산세 창(5년·시행일)이 열렸는가 — 엔진과 같은 단일 소스 `calculateBuildingPenalty`. 완공일·양도일이 비면 거짓. */
function gateOpen(asset: AssetForm, transferDate: string | undefined, method: "estimated" | "appraisal"): boolean {
  const date = toOptionalDate(transferDate);
  const constructionDate = toOptionalDate(asset.constructionDate);
  if (!date || !constructionDate) return false;
  const input = { isSelfBuilt: true, acquisitionMethod: method, transferDate: date, constructionDate, buildingType: "new" } as unknown as TransferTaxInput;
  return calculateBuildingPenalty(input, 1) !== null;
}

/**
 * 이 자산에서 «건물분 가산세 base» 입력을 받는가 — 받으면 어느 칸을 받는지. 범위 밖이면 null(칸 없음 · 요구 없음 · 미전송).
 * 본인 신축 토글이 켜져 있어야 의미가 있으므로 `selfBuiltActive` 를 먼저 본다.
 */
export function selfBuiltHousingScope(asset: AssetForm | undefined, ctx: SelfBuiltHousingScopeCtx = {}): SelfBuiltHousingScope | null {
  const r = resolveScope(asset, ctx);
  return r === BUILDING_EXPROPRIATION_EXCLUDED ? null : r;
}

/**
 * 「건물(토지 제외)」 × 환산 × 영 §164⑨1호 공익수용 — 이 축이 닿지 않아 가산세 기준에 토지분이 남는 자산인가(⑤ 고지 전용 · ④⑧은 범위 밖 그대로).
 * 다른 조건(본인 신축·매매·신축·5년 창·분리 아님·PHD 아님)은 {@link selfBuiltHousingScope} 와 같다.
 */
export function selfBuiltBuildingExpropriationExcluded(asset: AssetForm | undefined, ctx: SelfBuiltHousingScopeCtx = {}): boolean {
  return resolveScope(asset, ctx) === BUILDING_EXPROPRIATION_EXCLUDED;
}

const BUILDING_EXPROPRIATION_EXCLUDED = "building_expropriation_excluded" as const;

function resolveScope(asset: AssetForm | undefined, ctx: SelfBuiltHousingScopeCtx): SelfBuiltHousingScope | typeof BUILDING_EXPROPRIATION_EXCLUDED | null {
  if (!asset || !selfBuiltActive(asset)) return null;
  const building = asset.assetKind === "building";
  // 건물은 부담부증여를 받지 않는다(§10 범위 밖 · 부담부증여 블록이 총액을 건물 자리에 싣는다)
  if (!(asset.assetKind === "housing" || (building && asset.transferType !== "burdened_gift"))) return null;
  if (asset.isMixedUseHouse === true) return null;
  if (asset.transferType === "burdened_gift") return bgSelfBuiltHousingScope(asset, ctx);
  // 증축 제외(Q-4) · 구분 미선택은 ⑧의 «구분 선택» 요구가 먼저다
  if (asset.buildingType !== "new") return null;
  const flags = primaryAcquisitionModeFlags(asset);
  // 환산·감정 플래그가 함께 켜진 잔재(구 세션 등)는 ④가 실제로 싣는 방식을 그대로 따른다 — 엔진이 그 방식으로 §114조의2 게이트를 판정하므로
  // 범위 밖(null)으로 두면 화면에 칸이 없는데 엔진은 입력 부재로 던진다(PR-4 dead-end). 첫 자산은 감정 우선(`primaryAcquisitionModeFlags`),
  // 함께 양도 자산 ④는 환산 플래그가 켜져 있으면 감정 표시를 싣지 않고 환산으로 싣는다(`transfer-tax-api-companion-payload.ts` `isAppraisalCompanion` · `bundled-split-helpers.ts` `acquisitionMethod`).
  const companionEstimatedWins = ctx.isNonPrimary === true && flags.isAppraisal && asset.useEstimatedAcquisition === true;
  const method = flags.isAppraisal ? (companionEstimatedWins ? "estimated" : "appraisal") : flags.isEstimated ? "estimated" : null;
  if (!method) return null;
  if (!gateOpen(asset, ctx.transferDate, method)) return null;
  const isNonPrimary = ctx.isNonPrimary === true;
  if (isSplitPayloadActive(asset, false, { transferDate: ctx.transferDate, isNonPrimary })) return null;
  if (usesPhdGate(asset, isNonPrimary)) return null;

  const noSplit = selfBuiltAppraisalNoSplit(asset);
  const sec164_9 = selfBuiltHousingSec164_9Kind(asset, method);
  if (building && sec164_9 === "expropriation") return BUILDING_EXPROPRIATION_EXCLUDED;
  // 부분 칸이 ③에 있는 것은 환산뿐이다 — 감정의 ③은 취득시 기준시가 총액 한 칸(개산공제 기준)이라 «구분 표시 없음»의 (가) 칸은 이 카드가 그린다
  const sec = { ...(sec164_9 ? { sec164_9 } : {}), ...(building && method === "estimated" ? { partsInAcqSection: true as const } : {}) };
  return method === "estimated"
    ? { method, acq: true, sale: true, directAppraisal: false, ...sec }
    : { method, acq: noSplit, sale: false, directAppraisal: !noSplit, ...sec };
}

/**
 * 부담부증여(§159) × 일체 주택 × 본인 신축 — §159 스텝이 건물 자리(주택 전체)의 환산·감정가액을 건물분으로 나누는 입력(엔진 `bgHousingBuildingPenaltyBase` ·
 * `assertBgSelfBuiltHousingInput` · ⑫ `selfBuiltHousingShape`와 같은 집합 · V-7). 시가 평가의 환산(K-5)·감정(K-7)만, 신축만, 담보 승(취득가액이 기준시가로 강제)·
 * 토지·건물 취득일 분리(건물 파트가 이미 건물분)는 범위 밖이다.
 */
function bgSelfBuiltHousingScope(asset: AssetForm, ctx: SelfBuiltHousingScopeCtx): SelfBuiltHousingScope | null {
  if (asset.buildingType !== "new" || asset.bgValuationMode !== "sangjeungbeop_market") return null;
  const method = asset.bgAcquisitionMethod === "converted" ? "estimated" : asset.bgAcquisitionMethod === "appraisal" ? "appraisal" : null;
  if (!method) return null;
  if (bgCollateralForcesStdAcq(asset) || bgHouseSplitActive(asset, { isNonPrimary: ctx.isNonPrimary })) return null;
  if (!gateOpen(asset, ctx.transferDate, method)) return null;
  const noSplit = selfBuiltAppraisalNoSplit(asset);
  return method === "estimated"
    ? { method, acq: true, sale: true, directAppraisal: false, burdenedGift: true }
    : { method, acq: noSplit, sale: false, directAppraisal: !noSplit, burdenedGift: true };
}
