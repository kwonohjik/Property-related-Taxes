/**
 * 이월과세 × **증여자가 신축·증축한 건물**(소득세법 §114조의2) 입력 축의 **적용 범위** 단일 소스.
 *
 * 계획서: docs/00-pm/carryover-donor-built-114-2.plan.md (PR-2)
 *
 * ⑤(토글 노출)·⑧(필수 검증)·④(전송)이 **같은 술어**를 쓴다 — 어느 한쪽만 다르면 «화면에 없는 칸을 요구»(dead-end)하거나
 * «화면에 없는 stale 값이 전송»된다(`self-built-scope.ts` 선례). 이 술어는 엔진이 거부하는 조합(`assertDonorBuiltInput`)과 ⑫
 * (`refineDonorBuiltOuter`)의 거부 조합을 **UI에서 미리 비노출**로 만든 것이다:
 *   · 환산 OFF(실가 승계)·개별주택가격 미공시·공동주택 최초고시 전 환산(phd/apd) · 일반 기준시가 환산(`general`)만 허용
 *   · 주택·건물만 — 토지·상가·일반건물·분양권·입주권·재개발은 제외 / 겸용주택 제외
 *   · 「건물(토지 제외)」 신축은 일체 주택과 같은 건물분 입력을 받는다(`donorBuiltBuildingBase` — 계획서 donor-built-114-2-penalty-land-base PR-2)
 *   · 부담부증여 · 토지·건물 분리 계산(분리 취득·소유자 분리·파트 이월과세·배율 초과분 분리) 제외
 */
import { isSplitPayloadActive } from "./transfer-tax-api-split";
import { partCarryover } from "./transfer-land-part-cause";
import { parseAmount } from "./number-parse";
import { exprCompensationSendGates } from "./transfer-tax-validate-expropriation";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export interface DonorBuiltScopeCtx {
  /** 양도일(YYYY-MM-DD) — 배율 초과분 분리 판정에 필요 */
  transferDate?: string;
  /** 함께 양도하는 두 번째 이후 자산 */
  isNonPrimary?: boolean;
}

/** 이 자산에서 «증여자 신축·증축» 질문을 묻는가 — ⑤ 노출 · ⑧ 요구 · ④ 전송이 이 하나를 읽는다. */
export function donorBuiltApplicable(asset: AssetForm | undefined, ctx: DonorBuiltScopeCtx = {}): boolean {
  const c = asset?.carryover;
  if (!asset || !c || asset.acquisitionCause !== "carryover_gift") return false;
  if (c.useEstimatedAcquisition !== true || c.estimationMode !== "general") return false;
  if (asset.assetKind !== "housing" && asset.assetKind !== "building") return false;
  if (asset.assetKind === "housing" && asset.isMixedUseHouse === true) return false;
  if (asset.transferType === "burdened_gift") return false;
  const part = partCarryover(asset, { isNonPrimary: ctx.isNonPrimary });
  if (part.land || part.building) return false;
  return !isSplitPayloadActive(asset, false, { transferDate: ctx.transferDate, isNonPrimary: ctx.isNonPrimary });
}

/** 토글이 켜져 **계산에 실리는가** = 적용 범위 안 + 토글 ON. stale(범위 밖에서 켜 둔 값)은 false. */
export function donorBuiltActive(asset: AssetForm | undefined, ctx: DonorBuiltScopeCtx = {}): boolean {
  return donorBuiltApplicable(asset, ctx) && asset?.carryover?.donorBuilt === true;
}

/**
 * 건물분 안분 입력(증여자 취득 당시 토지·건물 구분 + 양도 당시 토지·건물 기준시가)이 필요한가 — ⑤ 노출 · ⑧ 요구 · ④ 전송이 이 하나를 읽는다.
 * 일체 주택(토지+건물 결합 공시), 또는 「건물(토지 제외)」 신축({@link donorBuiltBuildingBase} = `"split"`).
 */
export function donorBuiltNeedsHousingSplit(asset: AssetForm | undefined, ctx: DonorBuiltScopeCtx = {}): boolean {
  return asset?.assetKind === "housing" || donorBuiltBuildingBase(asset, ctx) === "split";
}

/**
 * 「건물(토지 제외)」 증여자 신축의 가산세 기준 경로 (계획서 docs/00-pm/donor-built-114-2-penalty-land-base.plan.md PR-2 · Q-1 a · Q-4 a).
 * 「건물(토지 제외)」는 §99①1호 나목의 공시 범위일 뿐 토지가 없다는 뜻이 아니다 — 기준시가 = 토지분 + 건물분(F-2)이라 건물분만 가산세 기준이다.
 *   · `"split"` — 신축 · 부담부증여 아님 · 영 §164⑨1호가 엔진에 닿지 않음: 일체 주택과 같은 건물분 입력을 받는다
 *   · `"expropriation_excluded"` — 영 §164⑨1호 공익수용이 **실제로 엔진에 닿는** 자산: 그 특례의 양도 당시 기준시가가 ㎡당 단가라 토지분·건물분으로
 *     나누는 규칙을 확인하지 않았다 — 종전 기준(자산 전체)으로 두고 ⑤가 고지만 띄운다(본인 신축 PR-1 §14.7과 같은 제외).
 *     «닿는다» = ④가 보상액을 싣는다(`exprCompensationSendGates().perSqm` — ⑤ 수용 블록의 보상 칸 · ⑧ 필수 요구와 같은 술어). 이월과세는 환산 표시가
 *     `carryover.useEstimatedAcquisition`에 있어 자산 수준 환산 플래그가 꺼진 화면 경로에서는 보상 칸이 없고 1호가 발동하지 않는다 → `"split"`
 *     (리뷰 반영 계획서 §15.7). 엔진 `assertDonorBuiltInput`은 같은 사실(1호 분모 발동)로 `housing`을 거부한다.
 *   · undefined — 건물이 아니거나 증축(증축 부분 기준 · Q-6 a)·구분 미선택(⑧의 «구분 선택» 요구가 먼저)·부담부증여(별도 블록)
 * 함께 양도·소유자 분리·토지 취득일 다름·파트 이월과세는 호출처가 먼저 {@link donorBuiltApplicable}로 거른다(순환 묶음 R-5 — madge 수는 §15.7).
 */
export function donorBuiltBuildingBase(asset: AssetForm | undefined, ctx: DonorBuiltScopeCtx = {}): "split" | "expropriation_excluded" | undefined {
  if (asset?.assetKind !== "building" || asset.transferType === "burdened_gift") return undefined;
  if (asset.carryover?.donorBuiltType !== "new") return undefined;
  return exprCompensationSendGates(asset, ctx.transferDate, ctx.isNonPrimary).perSqm ? "expropriation_excluded" : "split";
}

/**
 * 「건물(토지 제외)」 증여자 신축의 양도 당시 토지분·건물분 칸을 ③ 증여자 신축 카드(나)가 그리는가 — 판매 블록(`BuildingSaleStdParts`)은 같은 칸을
 * 다시 그리지 않고 읽기 전용 합계만 둔다(같은 `data-field` 이중 렌더 방지 · Q-3 a와 같은 규칙).
 */
export function donorBuiltBuildingTransferPartsInSection(asset: AssetForm | undefined, ctx: DonorBuiltScopeCtx = {}): boolean {
  return donorBuiltActive(asset, ctx) && donorBuiltBuildingBase(asset, ctx) === "split";
}

/** 증여자 취득 당시 토지 기준시가 L = ㎡당 개별공시지가 × 면적 입력이 모두 양수인가 — 표시 보조 */
export function donorBuiltLandInputsFilled(c: NonNullable<AssetForm["carryover"]>): boolean {
  return parseAmount(c.donorBuiltLandPricePerSqm) > 0 && parseFloat(c.donorBuiltLandArea) > 0;
}
