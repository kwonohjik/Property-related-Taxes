/**
 * 비상장주식 간편/정식 평가 모드 strip 헬퍼 (PR-3, single-source)
 *
 * 이 모듈이 모드 판정의 유일한 source.
 * 다른 곳에서 `unlistedStockValuationV2 ?` derive 재작성 금지.
 *
 * 적용 지점:
 *   (a) lib/calc/inheritance-api.ts — buildInput 의 estateItems 병합 map
 *   (b) lib/stores/inheritance-summary.ts — 합산 직전 map
 *
 * 계획서 §4 "핵심 충돌과 해소 — strip 단일 헬퍼" 참조.
 *
 * 동작:
 *   - category !== "unlisted_stock" → item 그대로 반환 (동일 참조)
 *   - mode "simple" (또는 fallback "simple") → unlistedStockValuationV2 키를 제거한 새 객체 반환
 *     (폼 state는 건드리지 않음 — 엔진 전달용 정제만). 직속 §22② 칸이 미입력이고 숨은 V2 §22② 체크가 켜져 있으면
 *     직속 칸에 true를 싣는다(Q-U24-1 b · resolveSection22MajorShareholder 단일 소스).
 *   - mode "formal" **명시** + V2 존재 → unlistedStockData(V1) 키를 제거한 새 객체 반환 (U-01)
 *     — 새 카드는 V1 기본값 {totalShares:0, ownedShares:0}을 갖고 정식평가 화면엔 그 칸이 없다.
 *       남겨 두면 ⑫ unlistedStockDataSchema(positive)가 계산 전체를 400으로 막는다.
 *   - 레거시 fallback "formal"(mode 미저장 + V2 단독) → item 그대로 반환 (동일 참조 — 지울 V1이 없다).
 *
 * 레거시 fallback (U-24 — 엔진 resolveUnlistedDisplayMode에 위임):
 *   unlistedValuationMode === undefined 일 때
 *   → unlistedStockData(V1) 존재 시 "simple"(V2가 남아 있어도 V1 우선), V2 단독이면 "formal", 둘 다 없으면 "simple"
 *   종전 클라이언트 식 `mode ?? (V2 ? "formal" : "simple")`은 V1·V2 공존 레거시에서 엔진(V1)과 반대로 판정했다.
 */

import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { resolveUnlistedDisplayMode } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { resolveSection22MajorShareholder } from "@/lib/tax-engine/inheritance-tax-financial-eligibility";
import { differenceInCalendarDays } from "@/lib/tax-engine/utc-date";
import { format } from "@/lib/tax-engine/utc-date";
import { VALUATION } from "@/lib/tax-engine/legal-codes";

/**
 * 비상장주식 EstateItem에서 비활성 모드의 데이터를 제거해 엔진에 전달할 정제된 객체를 반환.
 * 정식평가인데 자산명이 비었으면 법인명을 자산명으로 채운다.
 *
 * 폼 state는 변경하지 않음. 반환값은 엔진/사이드바 전달용.
 */
/**
 * 비상장주식 활성 모드 판정 (레거시 fallback 포함) — 엔진 `resolveUnlistedDisplayMode`(평가·사이드바·편집 화면)에 위임.
 * ④ strip·⑧·결과뷰·이력 조회가 엔진과 같은 모드를 쓴다(U-24).
 */
export function resolveUnlistedMode(item: EstateItem): "simple" | "formal" {
  return resolveUnlistedDisplayMode(item);
}

/**
 * 간편평가(보충적) 비상장주식 여부 — 평가조서(간편) 출력 대상.
 * category=unlisted_stock + 활성모드 simple + unlistedStockData(발행주식수 입력) 충족.
 */
export function isSimpleModeUnlisted(item: EstateItem): boolean {
  return (
    item.category === "unlisted_stock" &&
    resolveUnlistedMode(item) === "simple" &&
    (item.unlistedStockData?.totalShares ?? 0) > 0
  );
}

export function resolveActiveUnlistedValuation(item: EstateItem): EstateItem {
  const active = stripInactiveUnlistedValuation(item);
  // 정식평가 화면에는 자산명 칸이 없다 — 자산명이 비면 법인명을 자산명으로 싣는다(④·⑧·결과뷰·PDF 공용 · store에는 쓰지 않는다).
  //   간편평가 모드는 위에서 V2를 걷었으므로 숨은 법인명을 쓰지 않는다.
  const corpName = active.unlistedStockValuationV2?.corpName?.trim();
  return corpName && !active.name?.trim() ? { ...active, name: corpName } : active;
}

function stripInactiveUnlistedValuation(item: EstateItem): EstateItem {
  if (item.category !== "unlisted_stock") return item;

  // 모드 판정 (레거시 fallback 포함)
  const mode: "simple" | "formal" = resolveUnlistedMode(item);

  if (mode === "simple") {
    // V2 strip — 새 객체 반환 (폼 state 원본은 변경하지 않음)
    const { unlistedStockValuationV2: _omit, ...rest } = item;
    // Q-U24-1 (b): 직속 §22② 칸이 미입력이면 숨은 V2 체크를 이어받아 싣는다(상증법 §22② — 평가 방식과 무관한 보유자 사실)
    if (item.isSection22MajorShareholder === undefined && resolveSection22MajorShareholder(item)) {
      return { ...rest, isSection22MajorShareholder: true } as EstateItem;
    }
    return rest as EstateItem;
  }

  // formal 명시: V1 strip — 폼 state(간편 복귀용 V1)는 건드리지 않는다 (U-01)
  if (item.unlistedValuationMode === "formal" && item.unlistedStockValuationV2) {
    const { unlistedStockData: _omitV1, ...rest } = item;
    return rest as EstateItem;
  }

  // 레거시 fallback formal(mode 미저장 + V2 단독): 그대로 반환 (동일 참조)
  return item;
}

/**
 * U-06 — 정식평가(V2) 평가기준일 fallback 단일 소스: 입력값이 없으면 상속개시일·증여일.
 * 화면(UnlistedStockV2Card·CorporateInfoSection 표시)·⑧(validateUnlistedStockV2)·④(injectUnlistedV2EvaluationDate)가
 * 같은 함수를 쓴다. 문자열(이력 복원)·Date 모두 받는다.
 */
export function resolveUnlistedV2EvaluationDate(
  evaluationDate: unknown,
  fallbackISO?: string,
): Date | undefined {
  return toOptionalDate(evaluationDate) ?? toOptionalDate(fallbackISO);
}

/**
 * U-06 ④ — V2 평가기준일 칸을 비우면 화면은 상속개시일·증여일을 「자동 적용」으로 보여 주고 ⑧도 그 날로 비교한다.
 * ④도 같은 날을 실어야 ⑫(z.coerce.date() 필수)가 400을 내지 않는다(3중 패턴). 입력값이 있으면 그대로 둔다.
 * store에는 쓰지 않는다(엔진 전달용 사본).
 */
export function injectUnlistedV2EvaluationDate(item: EstateItem, fallbackISO?: string): EstateItem {
  const v2 = item.category === "unlisted_stock" ? item.unlistedStockValuationV2 : undefined;
  if (!v2 || toOptionalDate(v2.evaluationDate)) return item;
  const evaluationDate = resolveUnlistedV2EvaluationDate(undefined, fallbackISO);
  if (!evaluationDate) return item;
  return { ...item, unlistedStockValuationV2: { ...v2, evaluationDate } };
}

/**
 * U-25 — 정식평가(V2) 평가기준일 칸에 남은 날짜가 상속개시일·증여일과 다른지(상증법 §60① 평가기준일 = 상속개시일·증여일).
 * 칸이 비었거나(④·⑧이 fallback으로 채움) 기준일이 없으면 null. UTC 달력일로 비교한다.
 * 화면(CorporateInfoSection rose 안내)·⑧(validateUnlistedStockV2 ctx.requireEvaluationDateMatch)이 같은 술어를 쓴다.
 * 저장값은 고치지 않는다(read-side 판정만).
 */
export function unlistedV2EvaluationDateMismatch(
  evaluationDate: unknown,
  baseISO?: string,
): { entered: string; base: string } | null {
  const entered = toOptionalDate(evaluationDate);
  const base = toOptionalDate(baseISO);
  if (!entered || !base || differenceInCalendarDays(entered, base) === 0) return null;
  return { entered: format(entered, "yyyy-MM-dd"), base: format(base, "yyyy-MM-dd") };
}

/** U-25 — 평가기준일 불일치 안내 문구(화면·⑧ 공용). 고칠 칸 = 정식평가 1번 섹션 「평가대상 비상장법인」의 평가기준일. */
export function unlistedV2EvaluationDateMismatchMessage(m: { entered: string; base: string }): string {
  return `평가기준일(${m.entered})이 상속개시일·증여일(${m.base})과 다릅니다(${VALUATION.EVALUATION_DATE} — 평가기준일은 상속개시일 또는 증여일). 정식평가 1번 섹션 「평가대상 비상장법인」의 평가기준일 칸에서 고치세요.`;
}
