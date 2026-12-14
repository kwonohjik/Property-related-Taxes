/**
 * 상속세 사전증여 행 과세표준 > 증여재산가액 차단 — ⑧·⑫ 단일 술어·문구 (RO2612 별건 3 사용자 결정 3-2, 2026-12-10)
 *
 * 상증법 §28② 한도 분자·§19① 배우자공제 E항·§24 3호·상증령 §3①1호 배부는 행 giftTaxBase를 「가산한 증여재산의 과세표준」
 * (그 회차분)으로 읽는다. 서면인터넷방문상담4팀-916(2004.6.22.) — 「…증여재산공제가 적용된 경우에는 가산한 증여재산에서 그
 * 증여재산공제액을 차감한 금액에 의하고, 증여재산공제가 적용되지 아니한 경우에는 가산한 증여재산의 가액에 의하는 것」 — 이라
 * 그 회차분은 증여재산가액을 넘을 수 없다. 넘으면 앞 회차를 합산한 신고서 과세표준(⑤)이 들어온 것이다(수정 전 이력 불러오기·
 * 2회차 이상 신고서 ⑤ 직접 입력). 조용히 계산하지 않고 막는다(엔진 불변).
 *
 * 범위(사용자 결정 3-2): 영리법인 행(§3의2② — 이력 asCorporate 경로가 합산 ⑤를 넣는다, 별건)은 뺀다.
 * 조특법 특례 행도 막는다(2026-12-14 사용자 결정 — 결정 3-2의 「특례 공제로 도출」 전제가 직접 입력 모드와 어긋남): 상속 모드
 * 「과세표준 직접 입력」(GiftTaxBaseModeBlock)은 특례 행에도 열려 있고, 특례 행 그 회차 과세표준은 가액 − 특례 공제
 * (조특법 §30의5①·§30의6①)라 가액을 넘을 수 없다. 넘는 값이 그대로 가면 상속인별 과세표준 상당액·결정세액이 음수가 된다
 * (실측: 창업자금 12억·과세표준 20억 → 다른 상속인 결정세액 −103,895,522).
 * 둘 중 하나라도 숫자가 아니면 판정하지 않는다(빈 과세표준은 자동 도출 — 다른 검사가 본다).
 * 놓치는 경우: 앞 회차 과세표준이 그 회차 공제 이하라 합산 ⑤가 가액을 넘지 않는 행 — 확인 필요.
 *
 * ⑧은 「사전증여 N: 」 접두를 붙이고 ⑫는 같은 문자열을 이슈 message로 쓴다(`prior-gift-date-rule.ts`와 같은 형식).
 */
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type TaxBaseRow = Pick<PriorGift, "beneficiaryType" | "giftTaxBase" | "giftAmount">;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 행 하나 — 영리법인 행은 null */
export function inheritancePriorGiftTaxBaseIssue(g: TaxBaseRow): string | null {
  if (g.beneficiaryType === "corporate") return null;
  if (typeof g.giftTaxBase !== "number" || typeof g.giftAmount !== "number") return null;
  if (g.giftTaxBase <= g.giftAmount) return null;
  return (
    `과세표준(${won(g.giftTaxBase)})이 증여재산가액(${won(g.giftAmount)})보다 큽니다 — 앞 회차를 합산한 과세표준이면 ` +
    "그 회차분을 입력하거나(과세표준 입력 방식 「직접 입력」에서 수정) 이력에서 다시 불러오세요."
  );
}

/** ⑧ 목록 판정 — 첫 문제 행을 「사전증여 N: …」로 */
export function inheritancePriorGiftsTaxBaseError(rows: ReadonlyArray<TaxBaseRow> | undefined): string | null {
  for (const [i, g] of (rows ?? []).entries()) {
    const m = inheritancePriorGiftTaxBaseIssue(g);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}
