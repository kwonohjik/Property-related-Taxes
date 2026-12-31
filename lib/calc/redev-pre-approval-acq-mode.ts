/**
 * 재개발·재건축(시행령 §166) 원조합원의 **인가전 분 종전 부동산 취득가액**을 어떻게 정하는가 — ⑤·⑧·④·PHD 트리거가 공유하는 단일 leaf.
 *
 * | 반환 | 언제 | 취득가액 |
 * |---|---|---|
 * | `"actual"` | 일반 양도 · 재개발 블록 ⑤ 라디오 = 실가 | `redevActualAcquisitionPrice` |
 * | `"estimated"` | 일반 양도 · ⑤ 라디오 = 환산 **또는** 이월과세(비부담부증여) · 이월과세 ② 「환산취득가 사용」 ON **또는** 부담부증여 × 완공 아파트(원조합원) × 시가 모드 × (환산(K-5) 또는 의제취득일 전 상속·증여 — ③ 후보) · 담보 승 아님 | §166③ 환산(평가액 × 취득일 기준시가 ÷ 인가일 기준시가) |
 * | `"burdened_gift"` | 그 밖의 부담부증여 | 부담부증여 블록이 정한다(§159① — 실지취득가액 K-4 · 기준시가 모드는 기준시가) |
 * | `"carryover_donor"` | 이월과세(비부담부증여) · 이월과세 ② 「환산취득가 사용」 OFF | 증여자 취득가액(이월과세 ② — ⑤ 실거래가 칸은 쓰지 않는다) |
 *
 * 이월과세(비부담부증여)도 ⑤ 라디오를 쓰지 않는다 — 이월과세 ② 「환산취득가 사용」이 정한다(ON = §166③ 환산 · `redev-carryover-acq-mode.ts`).
 * 부담부증여에서는 ⑤ 라디오를 쓰지 않는다 — 산정방식은 부담부증여 블록의 K-4/K-5가 정하고, 엔진은 §159 안분값으로 계산한다
 * (`transfer-tax-burdened-gift-step.ts`). 종전에는 부담부증여에서도 ⑤ 라디오와 그 칸이 떠서 ⑧이 엔진이 읽지 않는 값을 요구했고,
 * K-5는 §166③이 아니라 일반 환산식(§176의2②2호)으로 계산됐다(2026-10-16).
 * 조합원입주권은 부담부증여에서 K-4 전용이다(설계 `burdened-gift-redevelopment-assets.engine.design.md` D-2).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { bgCollateralForcesStdAcq } from "./burdened-gift-collateral-win";
import { isBgPreDeemedAsset } from "./bg-pre-deemed";
import { isRedevCarryoverDonorBasis } from "./redev-carryover-acq-mode";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-redevelopment";

export type RedevPreApprovalAcqMode = "actual" | "estimated" | "burdened_gift" | "carryover_donor";

/**
 * 저장된 입력(input_data — `Record<string, unknown>`)에도 쓰이도록 전부 선택형 `unknown`이다
 * (`redev-phd-trigger.ts`의 `RedevPhdSectionFields`와 같은 규약). 판정은 리터럴 비교만 한다.
 */
export interface RedevPreApprovalAcqModeFields {
  transferType?: unknown;
  assetKind?: unknown;
  useEstimatedAcquisition?: unknown;
  bgValuationMode?: unknown;
  bgAcquisitionMethod?: unknown;
  redevIsSuccessorMember?: unknown;
  redevSubject?: unknown;
  acquisitionCause?: unknown;
  /** 이월과세 ② 「환산취득가 사용」 — 이월과세(비부담부증여)면 ⑤ 라디오 대신 이것이 정한다. */
  carryover?: { useEstimatedAcquisition?: unknown } | null;
  /** 승계조합원 입주권 — §166 밖(`isRedevelopmentSec166Asset`). `redevPreApprovalExpensesUnused`만 읽는다. */
  isSuccessorRightToMoveIn?: unknown;
}

export function redevPreApprovalAcqMode(asset: RedevPreApprovalAcqModeFields, isFractionalSplit?: boolean): RedevPreApprovalAcqMode {
  if (asset.transferType === "burdened_gift") {
    // 승계조합원은 §166 밖이다(취득가액 = 승계 실지거래가액) — 엔진 `redevSec166Conversion`과 같은 배제.
    return asset.assetKind === "redevelopment_apt" &&
      asset.redevIsSuccessorMember !== "yes" &&
      // 양도 대상이 입주권으로 남은 stale 값이면 엔진 자산 종류가 `right_to_move_in`이 되어 §166③이 켜지지 않는다(④ `primaryEnginePropertyType`)
      asset.redevSubject !== "right" &&
      asset.bgValuationMode === "sangjeungbeop_market" &&
      // 의제취득일(1985.1.1.) 전 상속·증여 종전자산 · 시가 평가는 산정방식 없이 ①②③ 3자 max이고 ③이 §166③이다(PR-7b-4 · Q-24 · Q-8 a) —
      // §166③ 칸을 늘 보이고(⑤) 싣는다(④ `useEstimatedAcquisition` — 엔진이 그때만 §166③을 ③으로 쓴다).
      (asset.bgAcquisitionMethod === "converted" || isBgPreDeemedAsset(asset as AssetForm)) &&
      // 담보 승(상증법 §66)이면 엔진이 산정방식과 무관하게 취득시 기준시가로 강제한다(§159①1호 괄호) — §166③ 환산이 아니다(O-5).
      //   지분 자산은 축을 받아야 승자가 확정된다 — 축 없이 부르면 지분 담보 승을 «환산»으로 읽어 ⑤가 취득시 기준시가 칸 대신 §166③ 칸을 띄운다
      //   (계획서 `bg-redev-fractional-k5-full-open.plan.md` §1.2 · 호출처 축 분류 §2).
      !bgCollateralForcesStdAcq(asset as AssetForm, isFractionalSplit)
      ? "estimated"
      : "burdened_gift";
  }
  // 승계조합원 완공 APT는 실거래가 전용 — 남은 환산 플래그를 §166③ 환산으로 읽지 않는다(`isRedevSuccessorAptActualOnly`와 같은 조건 ·
  //   저장값(`unknown`)에도 쓰여 리터럴로 비교한다). 읽으면 ⑧이 원조합원용 §166③ 칸(D 등)을 요구했다.
  if (asset.assetKind === "redevelopment_apt" && asset.redevIsSuccessorMember === "yes") return "actual";
  // 이월과세 — 증여자 취득가액을 확인할 수 있는가는 이월과세 ②가 묻는다(⑤ 라디오의 남은 값은 읽지 않는다).
  if (isRedevCarryoverDonorBasis(asset)) return asset.carryover?.useEstimatedAcquisition === true ? "estimated" : "carryover_donor";
  return asset.useEstimatedAcquisition === true ? "estimated" : "actual";
}

/** §166③ 환산의 「소득세법」 §97②2호 단서 비교(엔진 echo) — 가목(환산취득가액 + 개산공제) · 나목(자본적지출·양도비 등). */
type RedevSec166Proviso = { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };

/** `provisoApplied`가 있으면 단서를 쓴 것이다 — 취득가액·개산공제는 0이고 필요경비가 `directSide`다(채무비율을 곱한 값 · 청산금분 안분 전). */
export interface RedevSec166Display {
  acquisition: number;
  lumpDeduction: number;
  lumpDeductionBase?: number;
  provisoApplied?: { estimatedSide: number; directSide: number };
}

/**
 * ⑦ 결과 화면 — 부담부증여 × 완공 아파트 × K-5에서 엔진이 §166③으로 계산한 값(채무비율 안분 후).
 * 있으면 부담부증여 명세 카드가 일반 환산(§176의2②2호) 행 대신 이 값을 보인다 — 명세의 일반 환산값은 계산에 쓰이지 않는다.
 */
export function redevSec166DisplayOf(result: {
  transferBurdenedGiftBreakdown?: { acquisitionMethodUsed: string };
  redevelopmentDetail?: {
    valuationMeta?: { method: string; lumpDeductionBase?: number };
    preApproval: { apportionedAcquisition: number };
    estimatedLumpDeduction?: number;
    conversionProvisoComparison?: RedevSec166Proviso;
    receiveOnlyProvisoComparison?: RedevSec166Proviso;
  };
}): RedevSec166Display | undefined {
  const d = result.redevelopmentDetail;
  if (result.transferBurdenedGiftBreakdown?.acquisitionMethodUsed !== "converted") return undefined;
  if (!d?.valuationMeta?.method.startsWith("estimated")) return undefined;
  const proviso = d.conversionProvisoComparison ?? d.receiveOnlyProvisoComparison;
  return {
    acquisition: d.preApproval.apportionedAcquisition,
    lumpDeduction: d.estimatedLumpDeduction ?? 0,
    // 개산공제 base echo(취득일 기준시가 × 채무비율 — 엔진이 실제로 쓴 값). 구 결과에는 없다.
    ...(d.valuationMeta.lumpDeductionBase !== undefined ? { lumpDeductionBase: d.valuationMeta.lumpDeductionBase } : {}),
    ...(proviso?.chosen === "direct" ? { provisoApplied: { estimatedSide: proviso.estimatedSide, directSide: proviso.directSide } } : {}),
  };
}

/**
 * ⑦ 「인가전 분 개산공제」 산식의 율 표기 (R-c03-06) — 율은 미등기 여부로 갈린다(3/100 · 미등기 3/1000, 「소득세법 시행령」 §163⑥).
 * 카드에는 그 플래그가 없어 엔진이 쓴 base와 공제액에서 **역산**한다(`RedevelopmentDetailCard`와 같은 규약).
 * 「3%」로 고정하면 미등기에서 적힌 산식이 적힌 금액을 만들지 못한다. base가 없으면(구 결과) 율 값을 적지 않는다.
 */
export function redevSec166LumpRateLabel(v: { lumpDeduction: number; lumpDeductionBase?: number } | undefined): string {
  if (!v?.lumpDeductionBase || !v.lumpDeduction) return "개산공제율";
  return `${Number(((v.lumpDeduction / v.lumpDeductionBase) * 100).toFixed(2))}%`;
}

/**
 * 원조합원 재개발 자산 — 인가 전 분 필요경비가 개산공제(「소득세법 시행령」 §163⑥)라 재개발 블록
 * 「인가전 분 필요경비」(실비) 칸이 계산에 쓰이지 않는가. ⑤ 칸 숨김·안내 · ④ 자본적지출 안내의 단일 게이트.
 *
 * 부담부증여 × 완공 아파트:
 * - 기준시가 모드: 취득가액이 취득시 기준시가 × 채무비율(§159①1호 괄호)이라 개산공제(엔진 `burdenedGiftStdLumpBase`).
 * - 시가 · 환산(K-5): §166③ 환산 + 개산공제 — 실비와 택일이라 개산공제가 고른다(`preApprovalNecessaryExpense`).
 * - 시가 · 실지(K-4) · 입주권(K-4 고정) · 승계조합원은 실비를 쓴다.
 * 일반 양도(완공 아파트 · 원조합원 입주권):
 * - ⑤ 라디오 = 환산: §166③ 환산 + 개산공제 — 같은 택일이라 실비가 쓰이지 않는다. 환산에 필요한 취득일 기준시가가 비면 ⑧이 막으므로
 *   (개산공제 0 → 실비로 넘어가는 상태가 계산까지 가지 않는다) 숨겨도 막다른 곳이 없다.
 * 계획서 `docs/00-pm/bg-redev-apt-pre-approval-lump-deduction.plan.md` · `burdened-gift-residuals-o3-o5-o8.plan.md` D3.
 */
export function redevPreApprovalExpensesUnused(asset: RedevPreApprovalAcqModeFields, isFractionalSplit?: boolean): boolean {
  if (asset.redevIsSuccessorMember === "yes" || asset.isSuccessorRightToMoveIn === true) return false;
  // 이월과세 ② 환산 ON — 실비를 쓰는지는 A·B 채택이 정한다(아래 술어). 칸을 숨기면 B에서 숨은 값이 공제되고 넣을 칸이 없다.
  if (redevPreApprovalExpensesScenarioDependent(asset, isFractionalSplit)) return false;
  if (asset.transferType !== "burdened_gift") {
    return (asset.assetKind === "redevelopment_apt" || asset.assetKind === "right_to_move_in") && redevPreApprovalAcqMode(asset, isFractionalSplit) === "estimated";
  }
  if (asset.assetKind !== "redevelopment_apt" || asset.redevSubject === "right") return false;
  // 의제취득일 전 상속·증여 · 시가 평가 3자 max — ①② 채택이면 실지(K-4)라 인가 전 실비를 쓴다(③ 채택이면 §166③ + 개산공제 · PR-7b-4).
  if (isBgPreDeemedAsset(asset as AssetForm) && redevPreApprovalAcqMode(asset, isFractionalSplit) === "estimated") return false;
  return (
    redevPreApprovalAcqMode(asset, isFractionalSplit) === "estimated" ||
    asset.bgValuationMode !== "sangjeungbeop_market" ||
    // 시가 모드 · 담보 승 — 취득가액이 기준시가로 강제되어 기준시가 모드와 같이 개산공제(엔진 `burdenedGiftStdLumpBase`)다(O-5).
    bgCollateralForcesStdAcq(asset as AssetForm, isFractionalSplit)
  );
}

/**
 * 원조합원 재개발 × 이월과세(비부담부증여) × ② 「환산취득가 사용」 ON — 「인가전 분 필요경비」(실비)가 쓰이는지는 엔진의 A·B 채택이 정한다.
 * A(증여자 기준)는 §166③ 환산 + 개산공제라 실비가 쓰이지 않고, B(이월과세 미적용 · 증여 당시 평가액)는 실가라 실비를 공제한다.
 * 채택은 두 시나리오 세액을 비교한 뒤에야 정해지므로(「소득세법」 §97의2②3호) 칸을 보이고 두 경우를 안내한다(③ 칸 · ④ 보라 안내 · 사이드바 계산 전 「계산 후 표시」).
 * 계획서 `docs/02-design/features/redev-carryover-est-pre-approval-expense.plan.md` Q-1 a · Q-2 a.
 */
export function redevPreApprovalExpensesScenarioDependent(asset: RedevPreApprovalAcqModeFields, isFractionalSplit?: boolean): boolean {
  // 부담부증여 × 원조합원 완공 아파트 × 시가 평가 환산(K-5) — B는 양도인 증여일 평가액(영 §163⑨)이라 실비를 공제한다. 담보 승이면 기준시가로 강제되어 개산공제뿐이다.
  //   계획서 `docs/00-pm/bg-redev-statement-label.plan.md` §5.1 (Q-1 a).
  if (asset.transferType === "burdened_gift")
    return (
      asset.acquisitionCause === "carryover_gift" &&
      asset.assetKind === "redevelopment_apt" &&
      asset.redevSubject !== "right" &&
      asset.redevIsSuccessorMember !== "yes" &&
      asset.bgValuationMode === "sangjeungbeop_market" &&
      asset.bgAcquisitionMethod === "converted" &&
      !bgCollateralForcesStdAcq(asset as AssetForm, isFractionalSplit)
    );
  return isRedevCarryoverDonorBasis(asset as AssetForm) && asset.carryover?.useEstimatedAcquisition === true;
}

/** ③ 「인가전 분 필요경비」 칸 안내 · ④ 보라 안내가 함께 쓰는 문장(`redevPreApprovalExpensesScenarioDependent`일 때). */
export const REDEV_PRE_APPROVAL_SCENARIO_DEPENDENT_NOTE =
  "「인가전 분 필요경비」는 이월과세를 적용하지 않는 계산(수증자 기준 — 증여 당시 평가액)이 채택될 때만 공제되고, " +
  `증여자 기준 환산이 채택되면 개산공제(${TRANSFER.CARRYOVER_ESTIMATED_LUMP_DED})를 적용해 쓰이지 않습니다(${TRANSFER.CARRYOVER_COMPARISON} · ${REDEVELOPMENT.GAIN_BASE}).`;

/** 부담부증여는 B의 취득가액이 「증여일 평가액 × 채무비율」이고 실비도 채무비율만큼 공제한다. */
export function redevPreApprovalScenarioNote(asset: RedevPreApprovalAcqModeFields): string {
  if (asset.transferType !== "burdened_gift") return REDEV_PRE_APPROVAL_SCENARIO_DEPENDENT_NOTE;
  return REDEV_PRE_APPROVAL_SCENARIO_DEPENDENT_NOTE.replace("증여 당시 평가액)이 채택될 때만 공제되고", "증여 당시 평가액 × 채무비율)이 채택될 때만 채무비율만큼 공제되고");
}
