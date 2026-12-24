/**
 * 검증 매니페스트 추가분 — 회원권(시설물이용권 · 소득세법 §94①4호 나목)
 *
 * 상수 `STOCK_FACILITY_RIGHT.*`(`legal-codes/stock-facility-right.ts`)의 근거 조문이다.
 * 키워드는 모두 법제처 원문에서 verbatim으로 뽑았다(KoreanLaw MCP 실독 2026-12-24).
 * 가운뎃점(ㆍ)이 든 문구와 산식 상자 안의 문구는 표기 차이로 오판정할 수 있어 고르지 않았다.
 */
import type { VerificationRule } from "../verifier-types";

export const TRANSFER_FACILITY_RIGHT_ADDITIONS: VerificationRule[] = [
  {
    id: "TRANSFER.FACILITY_RIGHT_94_1_4_NA",
    citation: "소득세법 §94 ①",
    keywords: [
      "단체의 구성원이 된 자에게 부여되는 시설물 이용권",
      "법인의 주식등을 소유하는 것만으로 시설물을 배타적으로 이용하거나",
      "시설물 이용권을 부여받게 되는 경우 그 주식등을 포함한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.FACILITY_RIGHT_165_8_3",
    citation: "소득세법 시행령 §165 ⑧",
    keywords: [
      "시설물이용권(주식등은 제외한다)",
      "에 따라 고시한 시가표준액",
      "당시의 시가표준액을 확인할 수 없는 경우에는",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.FACILITY_RIGHT_163_2_1",
    citation: "소득세법 시행령 §163의2 ①",
    keywords: ["제94조제1항제2호가목 및 같은 항 제4호나목의 자산을 말한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.FACILITY_RIGHT_163_2_2",
    citation: "소득세법 시행령 §163의2 ②",
    keywords: [
      "증여세 과세가액에서 차지하는 비율을 곱하여 계산한 금액으로 한다",
      "공제한 잔액을 한도로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_RULE.FACILITY_RIGHT_81_3",
    citation: "소득세법 시행규칙 §81 ③",
    keywords: [
      "취득 당시의 기준시가를 정할 수 없는 경우에 취득 당시의 기준시가로 하는 가액",
      "한국은행이 조사한 매월의 생산자물가지수를 말한다",
    ],
    keywordMode: "ALL",
  },
];
