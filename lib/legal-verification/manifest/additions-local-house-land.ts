/**
 * 검증 매니페스트 추가분 — 주택의 부속토지만 취득(지방세법 §11④).
 * KoreanLaw MCP 현행 본문 실독 2026-12-28. 키워드는 법문 verbatim.
 */
import type { VerificationRule } from "../verifier-types";

export const LOCAL_HOUSE_LAND_ADDITIONS: VerificationRule[] = [
  {
    id: "LOCAL.HOUSE_LAND_BUILDING_OWNER_11_4",
    citation: "지방세법 §11",
    keywords: ["주택을 신축 또는 증축한 이후 해당 주거용 건축물의 소유자(배우자 및 직계존비속을 포함한다)가 해당 주택의 부속토지를 취득하는 경우에는 제1항제8호를 적용하지 아니한다"],
    keywordMode: "ALL",
  },
];
