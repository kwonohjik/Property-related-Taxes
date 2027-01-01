/**
 * 검증 매니페스트 추가분 — 상증법 2027.1.1. 시행분 중 계산에 반영하지 않고 고지만 하는 조문
 * (법률 제22150호, MST 292827 본문 2027-01-01 시행본 실독). 계산방법은 대통령령에 위임돼 있다.
 */
import type { VerificationRule } from "../verifier-types";

export const INHERITANCE_CAPITAL_2027_ADDITIONS: VerificationRule[] = [
  {
    id: "GIFT.TREASURY_SHARE_DISPOSAL",
    citation: "상증법 §39③",
    keywords: ["법인이 보유하는 자기주식 또는 자기출자지분", "보유한 자기주식등을 처분함으로써"],
    keywordMode: "ALL",
  },
  {
    id: "GIFT.TREASURY_SHARE_ACQUISITION",
    citation: "상증법 §39의2②",
    keywords: ["법인이 자기주식등을 취득하는 경우에 관하여는 제1항을 준용한다", "대금지급일"],
    keywordMode: "ALL",
  },
  {
    id: "INH.LISTING_APPLICATION_OVERSEAS",
    citation: "상증법 §63②4호",
    keywords: ["해외에 있는 시장 중 대통령령으로 정하는 시장에서 주식등을 거래하기 위하여"],
    keywordMode: "ALL",
  },
];
