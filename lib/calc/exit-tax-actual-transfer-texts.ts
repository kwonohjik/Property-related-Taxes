import { STOCK_EXIT_TAX_2027 as X } from "@/lib/tax-engine/legal-codes/stock-exit-tax-2027";

/**
 * 국외전출세 경정청구 기한 안내 — 3단계 실제 양도 입력(종목 공통·종목별)과 결과 카드가 함께 쓴다(ST-73).
 * 기한 날짜는 계산하지 않는다 — 분할 양도는 종목마다 양도일이 다르다.
 */
export const EXIT_TAX_CORRECTION_CLAIM_TEXT = `이 공제는 실제 양도한 날부터 2년 이내에 경정을 청구해야 받을 수 있습니다(${X.CORRECTION_CLAIM_118_15_5}). 경정청구서에 세액공제신청서를 붙입니다(${X.CORRECTION_CLAIM_ATTACH_178_11_4}).`;
