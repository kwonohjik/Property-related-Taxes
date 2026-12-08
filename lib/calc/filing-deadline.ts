/**
 * 양도소득세 신고·납부기한 계산 헬퍼
 *
 * 소득세법 §105 (양도소득과세표준 예정신고):
 *   - §105①1호: 주택·토지·건물·분양권·입주권의 양도소득은
 *     양도일이 속하는 달의 말일부터 2개월 이내 신고·납부.
 *   - §105①3호: 부담부증여의 채무액에 해당하는 부분으로서 양도로 보는 경우는
 *     양도일이 속하는 달의 말일부터 3개월.
 *
 * 예) 양도일 2025-01-10 → 신고기한 2025-03-31 (부담부증여는 2025-04-30)
 *     양도일 2025-12-20 → 신고기한 2026-02-28 (부담부증여는 2026-03-31)
 */

import { nationalTaxDeadlineEnd } from "@/lib/tax-engine/civil-period";
import { localTaxDeadlineEnd } from "@/lib/tax-engine/civil-period";
import { LOCAL_PENALTY } from "@/lib/tax-engine/legal-codes/common";
import { parseISO } from "@/lib/tax-engine/utc-date";

/**
 * 전 자산이 부담부증여 양도인지 — §105①3호 3개월 기한 적용 판정.
 * 일반 양도와 혼합된 일괄양도는 일반분 기한(2개월)이 더 이르므로 false (2개월 기준 유지).
 */
export function isAllBurdenedGift(
  assets: ReadonlyArray<{ transferType?: string }> | undefined,
): boolean {
  return !!assets && assets.length > 0 && assets.every((a) => a.transferType === "burdened_gift");
}

/**
 * 신고기한(=납부기한) 계산.
 * @param transferDate "YYYY-MM-DD" 형식
 * @param isBurdenedGift 부담부증여 양도 — §105①3호 3개월 (기본 2개월)
 * @returns "YYYY-MM-DD" 형식의 신고기한, 입력이 비어있거나 잘못되면 ""
 */
export function getFilingDeadline(transferDate: string, isBurdenedGift = false): string {
  if (!transferDate) return "";
  const parts = transferDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return "";
  const [y, m] = parts;
  const monthsAfter = isBurdenedGift ? 3 : 2;
  // new Date(y, m + N, 0) → "(m+N-1+1)월의 말일" (JS month는 0-indexed; day=0이면 전월의 마지막날)
  // 양도월(1-indexed m)의 말일 + N개월 = 양도월+N의 말일
  const deadline = new Date(Date.UTC(y, m + monthsAfter, 0));
  const yy = deadline.getUTCFullYear();
  const mm = String(deadline.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(deadline.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * 신고일이 신고기한을 지났는지 판단.
 * 신고일이 비어있으면 false.
 *
 * 기한이 토·일·공휴일·근로자의 날이면 그 다음날까지가 기한이다(국세기본법 §5①) — 역상 기한
 * (`getFilingDeadline`, 화면·엔진 입력)이 아니라 연장된 기한과 비교한다. 엔진의 감면·납부지연 계산도
 * 같은 `nationalTaxDeadlineEnd`로 연장한다.
 */
export function isFilingOverdue(
  transferDate: string,
  filingDate: string,
  isBurdenedGift = false,
): boolean {
  if (!transferDate || !filingDate) return false;
  const deadline = getFilingDeadline(transferDate, isBurdenedGift);
  if (!deadline) return false;
  return filingDate > extendedFilingDeadline(deadline);
}

/** 역상 신고기한(YYYY-MM-DD) → 국세기본법 §5① 토·일·공휴일 연장 후 기한. 기한 초과 판정은 이 값과 비교한다. */
export function extendedFilingDeadline(deadline: string): string {
  return nationalTaxDeadlineEnd(parseISO(deadline)).end.toISOString().slice(0, 10);
}

/**
 * 지방세 신고기한(YYYY-MM-DD) → 지방세기본법 §24① 연장 후 기한(토요일·공휴일·근로자의 날이면 다음 날).
 * 국세 §5①과 달리 근로자의 날도 건너뛴다(리뷰 A-3, 2026-12-08).
 */
export function extendedLocalFilingDeadline(deadline: string): string {
  return localTaxDeadlineEnd(parseISO(deadline)).end.toISOString().slice(0, 10);
}

/** 지방세 신고기한 표시 — 연장되면 원 기한과 근거를 함께 적는다(국세 `displayDueDate`의 지방세판) */
export function displayLocalDueDate(iso: string): string {
  const ext = extendedLocalFilingDeadline(iso);
  return ext === iso ? iso : `${ext} (${iso}이 토요일·공휴일·근로자의 날이라 다음 날, ${LOCAL_PENALTY.DEADLINE_SPECIAL})`;
}

/** derivePenaltyFields가 읽는 현재 가산세 상태 (cross-field 파생용) */
export interface PenaltyDerivationState {
  enablePenalty: boolean;
  filingType: "none" | "under" | "excess_refund" | "correct";
  penaltyReason: "normal" | "fraudulent" | "offshore_fraud";
  paymentDeadline: string;
  actualPaymentDate: string;
}

/** derivePenaltyFields가 반환하는 가산세 패치 (변경 없으면 빈 객체) */
export type PenaltyPatch = Partial<PenaltyDerivationState>;

/**
 * 양도일·신고일로부터 가산세 필드를 파생한다 (cross-field 동기화).
 *
 * memory `feedback_useeffect_store_mirror_forbidden` — useEffect→store 미러링 대신
 * onChange 핸들러(라이브 편집)·마이그레이션(로드 시점)에서 직접 호출하는 순수 함수.
 *
 * - 신고기한 초과 + 가산세 OFF: 무신고(filingType="none") + 지연납부 자동 ON
 *   (paymentDeadline=신고기한, actualPaymentDate=신고일)
 * - 신고기한 초과 + 이미 ON: 사용자가 Step6에서 수동 선택한 신고유형(과소·초과환급 등)은
 *   보존하고 paymentDeadline·actualPaymentDate만 새 날짜로 갱신
 * - 기한 이내 또는 양도일·신고일 미입력: 가산세 자동 OFF (penaltyReason도 normal로 리셋 —
 *   stale 부정행위 사유가 재-ON 시 잔류하는 것 방지)
 * - 이미 동일 상태면 빈 패치 반환 (불필요한 store 갱신 방지)
 */
export function derivePenaltyFields(
  transferDate: string,
  filingDate: string,
  current: PenaltyDerivationState,
  isBurdenedGift = false,
): PenaltyPatch {
  const offPatch: PenaltyPatch = {
    enablePenalty: false,
    filingType: "correct",
    penaltyReason: "normal",
    paymentDeadline: "",
    actualPaymentDate: "",
  };
  const needsOff = current.enablePenalty || current.penaltyReason !== "normal";

  if (!transferDate || !filingDate) {
    return needsOff ? offPatch : {};
  }

  if (isFilingOverdue(transferDate, filingDate, isBurdenedGift)) {
    const deadline = getFilingDeadline(transferDate, isBurdenedGift);
    if (!current.enablePenalty) {
      // OFF → ON 자동 전이: 무신고 기본값으로 초기화
      return {
        enablePenalty: true,
        filingType: "none",
        penaltyReason: current.penaltyReason || "normal",
        paymentDeadline: deadline,
        actualPaymentDate: filingDate,
      };
    }
    // 이미 ON: 수동 선택(filingType·penaltyReason) 보존, 날짜 파생값만 동기화
    if (
      current.paymentDeadline !== deadline ||
      current.actualPaymentDate !== filingDate
    ) {
      return { paymentDeadline: deadline, actualPaymentDate: filingDate };
    }
    return {};
  }

  return needsOff ? offPatch : {};
}

/** `penaltyPatchOnFormChange`가 읽는 폼 — 현재 가산세 상태 + 기한을 정하는 입력 */
export interface PenaltyFormView extends PenaltyDerivationState {
  transferDate: string;
  filingDate: string;
  assets?: ReadonlyArray<{ transferType?: string }>;
}

/**
 * 폼 입력 변경 시 가산세 패치 — 날짜·기한 입력이 **실제로 바뀔 때만** 움직인다.
 *
 * 🔴 파생을 모든 자산 입력에 걸면 상세주소만 고쳐도 사용자가 켠 가산세가 꺼지고 끈 가산세가 켜진다(계획서
 *    `penalty-history-restore.plan.md` V-3 — 494,300·39,600 과소). 기한 내 신고여도 과소신고가산세(「국세기본법」 §47의3①)와
 *    납부지연가산세(§47의4①1호)가 생기므로 「기한 내 = OFF」는 자동 켜기의 해제로만 맞다.
 *
 * - 기한 경과 여부가 뒤집힘 → `derivePenaltyFields`대로 켜고 끈다.
 * - 그대로 + 기한 후 + ON → 납부기한·납부일을 맞춘다.
 * - 그 외 → ON·OFF를 두고, 옛 값을 그대로 들고 있는 납부기한·납부일만 따라간다(사용자가 넣은 값은 두고).
 */
export function penaltyPatchOnFormChange(
  prev: PenaltyFormView,
  patch: Partial<Pick<PenaltyFormView, "transferDate" | "filingDate" | "assets">>,
): PenaltyPatch {
  const transferDate = patch.transferDate ?? prev.transferDate;
  const filingDate = patch.filingDate ?? prev.filingDate;
  const wasBurdened = isAllBurdenedGift(prev.assets);
  const isBurdened = isAllBurdenedGift(patch.assets ?? prev.assets);
  if (
    transferDate === prev.transferDate &&
    filingDate === prev.filingDate &&
    isBurdened === wasBurdened
  ) {
    return {};
  }

  const wasOverdue = isFilingOverdue(prev.transferDate, prev.filingDate, wasBurdened);
  const isOverdue = isFilingOverdue(transferDate, filingDate, isBurdened);
  if (wasOverdue !== isOverdue || (isOverdue && prev.enablePenalty)) {
    return derivePenaltyFields(transferDate, filingDate, prev, isBurdened);
  }

  const out: PenaltyPatch = {};
  const deadline = getFilingDeadline(transferDate, isBurdened);
  if (deadline && prev.paymentDeadline === getFilingDeadline(prev.transferDate, wasBurdened) && prev.paymentDeadline !== deadline) {
    out.paymentDeadline = deadline;
  }
  if (isOverdue && prev.actualPaymentDate === prev.filingDate && prev.actualPaymentDate !== filingDate) {
    out.actualPaymentDate = filingDate;
  }
  return out;
}

/**
 * 기한 경과 안내의 뒷부분 — 가산세 상태대로. 수정신고는 일반 가산세 블록을 보내지 않으므로 경과 사실만 알린다.
 */
export function filingOverdueNote(form: { enablePenalty?: boolean; amendmentMode?: boolean }): string {
  if (form.amendmentMode) return "";
  return form.enablePenalty ? "가산세 자동 적용" : "가산세 계산이 꺼져 있어 세액에 포함되지 않습니다";
}
