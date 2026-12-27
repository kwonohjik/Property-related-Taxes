/**
 * 영리법인 주주 명세(부표 5 ⑦~⑩) 입력 검사 — 상속세 1단계 진행과 최종 ⑧이 함께 쓴다.
 *
 * 조건은 ⑫ `heirSchema.shareholders`(lib/validators/property-valuation-input.ts)와 같다 — ⑫가 받는 입력은 막지 않는다:
 *   - 성명은 저장값 `name`이 빈 문자열일 때만(공백만 있는 이름은 ⑫가 받는다). 「입력된 상속인」을 고른 주주도 저장값을 본다.
 *   - 지분율 합은 1 + 1e-9 초과일 때만. 주주 0명은 통과.
 *   - ⑫는 카드의 영리 여부를 보지 않으므로 비영리로 바꾼 법인에 남은 주주도 본다(칸이 숨어 있어 따로 안내한다).
 */

import { SHAREHOLDER_RELATION_LABEL } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

/** ⑫ 지분율 합 refine과 같은 부동소수 허용 오차 */
const SHARE_RATIO_SUM_MAX = 1.0 + 1e-9;

export function corporateShareholderInputIssue(
  heirs: readonly Pick<Heir, "name" | "isForProfit" | "shareholders">[],
): string | null {
  for (const heir of heirs) {
    const shareholders = heir.shareholders ?? [];
    const corporateName = heir.name?.trim() || "영리법인";
    const blankIndex = shareholders.findIndex((s) => !s.name);
    const sumOver = shareholders.reduce((s, sh) => s + sh.shareRatio, 0) > SHARE_RATIO_SUM_MAX;
    if (blankIndex < 0 && !sumOver) continue;
    if (heir.isForProfit === false) {
      return `「${corporateName}」의 숨은 주주 명세에 성명 빈칸이나 100%를 넘는 지분율 합이 있습니다. 「영리법인 여부」를 켜서 주주 명세를 고치거나 지우세요.`;
    }
    if (blankIndex < 0) return `「${corporateName}」의 주주 지분율 합이 100%를 넘습니다. 주주 명세의 지분율을 고치세요.`;
    const blank = shareholders[blankIndex];
    const who = `「${corporateName}」의 ${blankIndex + 1}번째 주주(${SHAREHOLDER_RELATION_LABEL[blank.relation]})`;
    // 상속인을 고른 주주는 성명 칸이 읽기 전용이다
    return blank.heirRef
      ? `${who} 성명이 비어 있습니다. 이 주주를 삭제하고 다시 추가하세요.`
      : `${who} 성명을 입력하세요.`;
  }
  return null;
}
