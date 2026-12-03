/**
 * 검증 매니페스트 추가분 — 소득세법 §96③ · 시행령 §161의3 · 시행령 §163⑩ (특수관계인 등과의 고가양도·저가양수 가격 조정)
 *
 * 엔진 `related-party-price-adjustment.ts`와 상수 `RELATED_PARTY_PRICE.*`(`legal-codes/related-party-price.ts`)의 근거 조문이다.
 * 키워드는 모두 법제처 원문에서 verbatim으로 뽑았다(KoreanLaw MCP 실독 2026-12-01 —
 * 소득세법 시행 2026.1.1. 본문 MST 280405 · 소득세법 시행령 시행 2026.10.1. 본문 MST 290841).
 * 가운뎃점(ㆍ)이 든 문구(「상여ㆍ배당」·「증ㆍ감액」)는 표기 차이로 오판정할 수 있어 고르지 않았다.
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_RELATED_PRICE_ADDITIONS: VerificationRule[] = [
  {
    // §96③ 본문 · 1호(특수관계법인 → 시가) · 2호(특수관계법인 외의 자 → 증여재산가액 차감) · 가목(§35) · 나목(영 §161의3 위임)
    id: "TRANSFER.RELATED_PARTY_PRICE_96_3",
    citation: "소득세법 §96 ③",
    keywords: [
      "그 가액을 해당 자산의 양도 당시의 실지거래가액으로 본다",
      "같은 법 제52조에 따른 시가",
      "특수관계법인 외의 자에게 자산을 시가보다 높은 가격으로 양도한 경우로서",
      "그 양도가액에서 해당 목의 금액을 뺀 금액",
      "증여재산가액으로 하는 금액",
      "해당 거주자의 배당 등으로 처분된 금액으로서 대통령령으로 정하는 금액",
    ],
    keywordMode: "ALL",
  },
  {
    // 나목 위임 — 배당·기타소득 처분금액 (특수관계 없는 법인 양도의 처분 «있음» ⑧ 차단 안내·«모름» 확인 필요 고지의 근거 조문)
    id: "TRANSFER_DECREE.RELATED_PARTY_PRICE_161_3",
    citation: "소득세법 시행령 §161의3",
    keywords: [
      "법 제96조제3항제2호나목에서",
      "해당 거주자의 배당으로 처분된 금액",
      "해당 거주자의 기타소득으로 처분된 금액",
    ],
    keywordMode: "ALL",
  },
  {
    // 취득가액 가산 — 1호(상속·증여세 과세 시 증여재산가액 가감) · 2호(특수관계인 취득 시 소득처분 금액 가산)
    id: "TRANSFER_DECREE.RELATED_PARTY_PRICE_163_10",
    citation: "소득세법 시행령 §163 ⑩",
    keywords: [
      "상속세나 증여세를 과세받은 경우에는 해당 상속재산가액이나 증여재산가액",
      // 1호 괄호 — 상증법 §45의3~§45의5는 «증여의제이익»을 더한다(주식 양도세 `stock-deemed-profit-45-3.ts`의 근거)
      "증여세를 과세받은 경우에는 증여의제이익을 말한다",
      "취득가액에 더하거나 뺀다",
      "으로부터 취득한 경우로서 같은 법 제67조에 따라",
      "을 취득가액에 더한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 주식 가격 조정 v1 범위 — 상장주식 장내 거래는 §35 대상이 아니다(결과·⑫ 안내 문구의 근거)
    id: "INH_DECREE.RELATED_PARTY_PRICE_26_1_2",
    citation: "상증령 §26①2호",
    keywords: [
      "시간외시장에서 거래된 것은 제외한다",
      "다자간매매체결회사를 통해 거래된 것",
    ],
    keywordMode: "ALL",
  },
  {
    // 법인세법 §52②의 시가 — 양도측 특수관계법인(법 §96③1호) 시가 칸 안내(주권상장법인 주식 거래가격·거래소 최종시세가액)의 근거. KoreanLaw MST 290843 실독 2026-12-02
    id: "CORP_DECREE.RELATED_PARTY_PRICE_89_1",
    citation: "법인세법 시행령 §89 ①",
    keywords: [
      "특수관계인 외의 불특정다수인과 계속적으로 거래한 가격",
      "증권시장 외에서 거래하는 방법",
      "그 거래일의 직전 최종시세가액",
      "그 가액의 100분의 20을 가산한다",
    ],
    keywordMode: "ALL",
  },
];
