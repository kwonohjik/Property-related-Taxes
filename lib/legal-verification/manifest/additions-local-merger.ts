/**
 * 검증 매니페스트 추가분 — 법인 합병·분할에 따른 부동산 취득(지방세법 §11⑤ · 시행령 §18의4①2호).
 * KoreanLaw MCP 현행 본문 실독 2026-12-28. 키워드는 법문 verbatim.
 */
import type { VerificationRule } from "../verifier-types";

export const LOCAL_MERGER_ADDITIONS: VerificationRule[] = [
  {
    id: "LOCAL.MERGER_RATE_11_5",
    citation: "지방세법 §11",
    keywords: ["법인이 합병 또는 분할에 따라 부동산을 취득하는 경우에는 제1항제7호의 세율을 적용한다"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL.MERGER_TAX_BASE_18_4",
    citation: "지방세법 시행령 §18의4",
    keywords: ["법 제10조의5제3항제2호의 경우: 시가인정액", "시가인정액을 산정하기 어려운 경우 취득당시가액은 시가표준액으로 한다"],
    keywordMode: "ALL",
  },
];
