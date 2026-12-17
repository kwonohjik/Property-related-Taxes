/** 비상장주식 PDF 자동 입력 — 화면 이름표(문서 종류). 공용 순수 상수 */
import type { UnlistedAiDocKind } from "@/lib/unlisted-stock-ai/route-contract";

export const UNLISTED_AI_DOC_LABELS: Record<UnlistedAiDocKind, string> = {
  form3: "법인세 과세표준 및 세액조정계산서",
  form15: "소득금액조정합계표",
  form50eul: "자본금과 적립금조정명세서(을)",
  bs_fiscal: "재무상태표(사업연도말)",
  bs_valuation: "재무상태표(평가기준일)",
  income_stmt: "손익계산서",
  corp_info: "회사 기본정보",
  delta_data: "평가차이 자료",
  misc_notes: "기타 평가 참고 사항",
  other: "사용하지 않는 쪽",
};
