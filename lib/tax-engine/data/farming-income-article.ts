/**
 * 영농 「직접 종사 부정」 소득 기준의 조문 — 상속개시일 당시 상증령 §16. 화면·엔진 사유·결과 고지가 함께 쓴다.
 *
 *   ~2016.2.4.           §16⑥ 단서 (3,700만원)
 *   2016.2.5.~2026.2.26. §16④ 단서 (3,700만원)
 *   2026.2.27.~          §16⑭1호(3,700만원) · 2호(총수입금액 기준, 신설)
 *
 * KoreanLaw 시행본 실독(2026-12-28): 시행 2015.6.4.·2016.2.5.·2025.10.1.·2026.10.1.
 */

/** §16⑭2호(총수입금액 기준) 적용 시작일 — 상속개시일을 모르면 현행으로 본다 */
export const hasFarmingGrossReceiptTest = (deathDate?: string): boolean => !deathDate || deathDate >= "2026-02-27";

export interface FarmingIncomeArticle {
  /** 3,700만원 기준이 있던 항 */
  paragraph: "⑥" | "④" | "⑭";
  /** 3,700만원 기준의 인용 표기 */
  label: string;
  /** 현행 조문인가 — 조문 팝업은 현행 본문만 열므로 과거분에는 이 항의 배지를 달지 않는다 */
  isCurrent: boolean;
}

export function farmingIncomeArticle(deathDate?: string): FarmingIncomeArticle {
  if (hasFarmingGrossReceiptTest(deathDate)) return { paragraph: "⑭", label: "§16⑭1호", isCurrent: true };
  const paragraph = deathDate! < "2016-02-05" ? "⑥" : "④";
  return { paragraph, label: `구 §16${paragraph} 단서`, isCurrent: false };
}
