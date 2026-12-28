/**
 * 검증 매니페스트 추가분 — 상속세 **사후관리** (상증법 §18의2·영 §15)
 *
 * `additions-inheritance*.ts`가 800줄에 가까워 따로 둔다. 키워드는 법제처 본문 verbatim
 * (korean-law MST 276123 · 290845 실독 2026-12-28).
 */

import type { VerificationRule } from "../verifier-types";

export const INHERITANCE_POSTMGMT_ADDITIONS: VerificationRule[] = [
  // §18의2⑧2호 — 가업상속공제를 받은 후 상속인 조세포탈·회계부정 형 확정 추징
  {
    id: "INH.FAMILY_BUSINESS_FRAUD_RECAPTURE",
    citation: "상증법 §18의2⑧",
    keywords: [
      "가업의 경영과 관련하여 조세포탈 또는 회계부정 행위",
      "가업상속공제 금액을 상속개시 당시의 상속세 과세가액에 산입하여 상속세를 부과할 것",
    ],
    keywordMode: "ALL",
  },
  // §15⑲ 벌금형 요건 · ⑳ ⑧2호 이자상당액
  {
    id: "INH_DECREE.FAMILY_BUSINESS_FRAUD_POSTMGMT",
    citation: "상증령 §15",
    keywords: ["재무제표상 변경된 금액이 자산총액의 100분의 5 이상인 경우로 한정한다", "법 제18조의2제8항제2호 후단에서"],
    keywordMode: "ALL",
  },
];
