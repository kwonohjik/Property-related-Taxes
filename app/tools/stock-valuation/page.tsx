/**
 * 주식 평가 — 독립 도구 페이지.
 * 세금 계산 없이 상장·비상장주식 가치 평가만 수행(상속·증여 평가 입력용).
 * 상속세및증여세법 §63·시행령 §54 기준. 평가 결과는 계산 이력에 자동 저장.
 *
 * 서버 페이지 — 「PDF로 비상장주식 추가」는 로컬 개발 서버 + (API 키 또는 `UNLISTED_STOCK_AI_RUNNER=cli`) + opt-in(`UNLISTED_STOCK_AI_DEV=1`)일 때만 그린다(D-1·D-5).
 * 서버 경로(`/api/unlisted-stock-ai/extract`)도 같은 게이트로 다시 막는다.
 */
import { StockValuationTool } from "@/components/calc/tools/StockValuationTool";
import { isUnlistedStockAiEnabled } from "@/lib/unlisted-stock-ai/access-guard";

export const metadata = {
  title: "주식 평가",
  description: "상장주식(전후 2개월 종가평균)·비상장주식(보충적 평가)을 상속세및증여세법 §63·시행령 §54 기준으로 평가합니다.",
};

/** `?pdf=1`(홈 「주식 평가」 하위 메뉴) — PDF 추가 창을 연 채로 시작한다 */
export default async function StockValuationPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const pdfImportEnabled = isUnlistedStockAiEnabled();
  const openPdf = pdfImportEnabled && (await searchParams).pdf === "1";
  return <StockValuationTool pdfImportEnabled={pdfImportEnabled} openPdfImportOnLoad={openPdf} />;
}
