/**
 * 양도세 ⑫ — 재개발·재건축 원조합원의 날짜 순서 (주 자산 · 함께 양도 컴패니언 공용).
 *
 * 종전 부동산(주택·토지만 출자 모두)의 취득일이 관리처분계획 인가일보다 늦은데 승계조합원 모드를 끈 입력은 모순이다 —
 * 인가일 뒤 취득은 «그 조합원으로부터 취득한 것»(승계조합원)이다. ⑧ `validateRedevelopmentAsset`과 같은 술어
 * (`redevOriginalMemberAcquiredAfterApproval`)를 건다. 주 자산 전용이던 블록(L19 #2987)을 옮겨 컴패니언도 부른다 — 컴패니언은
 * ⑧만 막고 ⑫ 거울이 없어 API 직접 호출이 원조합원 산식으로 200이었다.
 *
 * 승계 입주권(`isSuccessorRightToMoveIn`)은 ⑧도 별도 검증(`validateSuccessorRightAsset`)이라 제외한다.
 * 취득일은 ④가 싣는 자산 취득일이라 ⑧이 읽는 `primaryAcquisitionDateOf`와 같은 값이다 — 이월과세는 와이어 `acquisitionDate`가 아니라 증여 등기접수일(`acquisitionDateOf`).
 */
import { z } from "zod";
import { redevOriginalMemberAcquiredAfterApproval } from "@/lib/calc/redev-original-member-order";
import { redevApprovalAfterTransfer } from "@/lib/calc/redev-original-member-order";
import { REDEV_APPROVAL_AFTER_TRANSFER_MESSAGE } from "@/lib/calc/redev-original-member-order";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import { redevCompletionDateRequiredForHolding } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { redevCompletionRequiredMessage } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { redevCompletionAfterTransfer } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";

/**
 * 이월과세 자산의 취득일은 증여 등기접수일이다 — ⑧(`primaryAcquisitionDateOf`)·④(`carryoverAcquisitionDateFallback`)와 같은 값.
 * API 직접 호출이 와이어 `acquisitionDate`를 다르게 보내도 순서 판정은 등기접수일로 한다(엔진 세액도 등기접수일을 읽는다 — L21 실측).
 * 증여 정보(`carryoverTaxation`)가 없으면 비교하지 않는다 — 그 누락은 `refineCarryoverTaxation`이 막는다.
 */
function acquisitionDateOf(d: { acquisitionDate?: string; acquisitionCause?: string; carryoverTaxation?: { giftRegistryDate?: string } | null }): string | undefined {
  return d.acquisitionCause === "carryover_gift" ? d.carryoverTaxation?.giftRegistryDate : d.acquisitionDate;
}

export function refineRedevOriginalMemberOrder(
  d: {
    redevelopment?: { isSuccessorMember?: boolean; approvalDate?: string } | null;
    isSuccessorRightToMoveIn?: boolean;
    acquisitionDate?: string;
    acquisitionCause?: string;
    carryoverTaxation?: { giftRegistryDate?: string } | null;
  },
  ctx: z.RefinementCtx,
  /** 자산 객체의 경로 — 주 자산 `[]` · 컴패니언 `["companionAssets", i]` */
  basePath: (string | number)[],
): void {
  if (
    !d.redevelopment ||
    d.isSuccessorRightToMoveIn === true ||
    !redevOriginalMemberAcquiredAfterApproval({
      isSuccessorMember: d.redevelopment.isSuccessorMember,
      acquisitionDate: acquisitionDateOf(d),
      approvalDate: d.redevelopment.approvalDate,
    })
  )
    return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: [...basePath, "redevelopment", "approvalDate"],
    message: `관리처분계획 인가일은 종전 부동산 취득일 이후일 수 없습니다 — 인가 뒤에 취득했으면 승계조합원(redevelopment.isSuccessorMember)으로 보내세요 (${REDEVELOPMENT.RIGHT_DEFINITION} · 사전-2019-법령해석재산-0649)`,
  });
}

/**
 * 인가일 > 양도일 (주 자산 · 컴패니언 공용) — ⑧ `validateAssetAcquisition`·판정 메뉴 ⑧과 같은 술어·같은 문구.
 * 판정 메뉴 상자(`oneRightExemptionFacts`)는 요건 선언이 켜졌을 때만 본다 — 선언을 끄면 인가일 칸이 화면에서 사라져 남은 값을 고칠 수 없다.
 */
export function refineRedevApprovalBeforeTransfer(
  d: {
    redevelopment?: { approvalDate?: string } | null;
    oneRightExemptionFacts?: { eligibleAtApproval?: boolean; approvalDate?: string } | null;
  },
  ctx: z.RefinementCtx,
  basePath: (string | number)[],
  transferDate: string | undefined,
): void {
  const add = (box: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...basePath, box, "approvalDate"], message: REDEV_APPROVAL_AFTER_TRANSFER_MESSAGE });
  if (redevApprovalAfterTransfer(d.redevelopment?.approvalDate, transferDate)) add("redevelopment");
  const facts = d.oneRightExemptionFacts;
  if (facts?.eligibleAtApproval === true && redevApprovalAfterTransfer(facts.approvalDate, transferDate)) add("oneRightExemptionFacts");
}

/**
 * MHS2612-MS-20 (검토 반영 O3X-S06) — 함께 양도 컴패니언 ⑫ 준공일 필수. 주 자산 refine(`refinePrimaryAcquisitionInputs`)은 컴패니언에 닿지 않아
 * 직접 API로 보낸 준공일 없는 토지 출자·승계 컴패니언이 통과하고 엔진은 토지 취득일·승계일로 세는 침묵 fallback을 했다(⑧은 자산마다 돈다).
 * 술어는 주 자산과 같은 `redevCompletionDateRequiredForHolding`(토지 출자)·승계 조합원 분기다. 1세대는 최상위 값을 받는다.
 */
export function refineCompanionRedevCompletion(
  c: {
    redevelopment?: { subject?: string; isSuccessorMember?: boolean; originalAssetType?: string; receiveOnlyMode?: boolean; completionDate?: string } | null;
  },
  ctx: z.RefinementCtx,
  basePath: (string | number)[],
  isOneHousehold: boolean,
  transferDate: string,
): void {
  const rd = c.redevelopment;
  // MHS2612-MS-20 (P-03-h) — 준공일 > 양도일(주 자산 refine과 같은 술어·같은 문구 · 단독신고 제외)
  if (rd?.subject === "apt" && rd.receiveOnlyMode !== true && redevCompletionAfterTransfer(rd.completionDate, transferDate)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...basePath, "redevelopment", "completionDate"], message: REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE });
    return;
  }
  if (!rd || rd.completionDate) return;
  const landNeeds = redevCompletionDateRequiredForHolding({
    subject: rd.subject,
    isSuccessorMember: rd.isSuccessorMember,
    originalAssetType: rd.originalAssetType,
    receiveOnlyMode: rd.receiveOnlyMode,
  });
  if (!landNeeds && rd.isSuccessorMember !== true) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: [...basePath, "redevelopment", "completionDate"],
    message: landNeeds ? redevCompletionRequiredMessage(isOneHousehold) : "승계조합원은 준공일(사용검사필증 교부일)이 필요합니다 (소득세법 시행령 §162①4호)",
  });
}
