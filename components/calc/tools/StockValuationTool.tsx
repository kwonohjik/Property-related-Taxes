"use client";

/**
 * StockValuationTool — 주식 평가 독립 도구 (/tools/stock-valuation).
 *
 * 세금 계산 없이 상장·비상장주식 가치 평가만 수행. 상속·증여 마법사의 StockValuationForm을
 * valuationOnly 모드로 재사용(협의분할·부담부채무·공통속성 숨김)하고, 평가조서(갑·을/부표3)와
 * 요약 카드를 출력. 평가 결과는 이력(tax_type=stock_valuation)에 자동 저장.
 *
 * 산식은 엔진 단일 진실(computeStockValuation / evaluateUnlistedStockV2) 재사용 — 재구현 0.
 * PDF/인쇄는 건물 기준시가 도구와 동일하게 window.print() — besshi 섹션의 print:block CSS 자동 펼침.
 *
 * Plan: docs/00-pm/stock-valuation-tool.plan.md
 */

import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { ListedStockBesshiResultSection } from "@/components/calc/results/ListedStockBesshiResultSection";
import { UnlistedStockBesshiResultSection } from "@/components/calc/results/UnlistedStockBesshiResultSection";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { useStockValuationStore } from "@/lib/stores/calc-stock-valuation-store";
import { useResetOnNewParam } from "@/lib/hooks/use-reset-on-new-param";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { applyToolValuationDate } from "@/lib/calc/stock-valuation-tool";
import {
  computeStockValuation,
  resolveUnlistedDisplayMode,
} from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { UnlistedPdfImportDialog } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfImportDialog";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const AMOUNT_CELL = "text-right font-mono tabular-nums whitespace-nowrap";

/**
 * @param pdfImportEnabled 「PDF로 비상장주식 추가」 — 로컬 개발 서버 + API 키 + opt-in일 때만(서버 페이지가 계산 · D-1·D-5)
 */
export function StockValuationTool({ pdfImportEnabled = false, openPdfImportOnLoad = false }: { pdfImportEnabled?: boolean; openPdfImportOnLoad?: boolean } = {}) {
  const { formData, setFormData, reset } = useStockValuationStore();
  // 편집 Dialog 대상 — PDF로 추가한 종목을 바로 연다(UI ephemeral — store 금지)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  // PDF 추가 창 — 홈 하위 메뉴(`?pdf=1`)로 들어오면 열린 채로 시작
  const [pdfOpen, setPdfOpen] = useState(openPdfImportOnLoad);
  const addFromPdf = (item: EstateItem) => {
    setFormData({ stockItems: [...formData.stockItems, item] });
    // 업로드 Dialog가 닫힌 다음 틱에 편집 Dialog를 연다(두 Dialog 중첩 방지 — 설계 §4.8)
    setTimeout(() => setEditingItemId(item.id), 0);
  };
  // 홈 카드(?new=1) 진입 = 새 계산 → 빈 폼으로 초기화 (작업 중 새로고침은 보존)
  useResetOnNewParam(reset);
  const { valuationDate } = formData;
  // 평가기준일은 첫 화면 한 칸뿐 — 정식평가 종목도 그 날로 평가한다(편집 창에는 평가기준일 칸이 없다)
  const stockItems = useMemo(
    () => applyToolValuationDate(formData.stockItems, valuationDate),
    [formData.stockItems, valuationDate],
  );
  const activeClientId = useProfessionalStore((s) => s.activeClientId);

  const result = useMemo(
    () => buildStockValuationResult(stockItems, valuationDate),
    [stockItems, valuationDate],
  );

  // 비상장 간편평가(V1) 종목 — 별지 부표3 평가조서가 생성되지 않음(V2 정식평가만 대상)
  const hasUnlistedSimple = useMemo(
    () =>
      stockItems.some(
        (it) =>
          it.category === "unlisted_stock" &&
          resolveUnlistedDisplayMode(it) === "simple" &&
          computeStockValuation(it, valuationDate || undefined) > 0,
      ),
    [stockItems, valuationDate],
  );

  // 자동 저장 — 평가액 산출 종목이 1개 이상일 때만(resultData 비공백 → skip 회피)
  const resultData =
    result.items.length > 0 ? (result as unknown as Record<string, unknown>) : null;
  useAutoSaveCalculation({
    taxType: "stock_valuation",
    inputData: formData as unknown as Record<string, unknown>,
    resultData,
    taxLawVersion: valuationDate || new Date().toISOString().split("T")[0],
    clientId: activeClientId,
  });

  return (
    <main className="mx-auto max-w-[63rem] px-4 py-6">
      <div className="mb-3 flex justify-end print:hidden">
        <HomeButton confirmMessage="홈으로 이동하면 현재 입력 중인 값이 사라집니다.&#10;계속하시겠습니까?" />
      </div>

      <header className="mb-5 print:hidden">
        <h1 className="text-xl font-bold">주식 평가</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          상장주식(전후 2개월 종가평균)·비상장주식(보충적 평가)을 상속세및증여세법 §63·시행령
          §54 기준으로 평가합니다. 세액은 계산하지 않습니다.
        </p>
      </header>

      <div className="print:hidden space-y-6">
        {pdfImportEnabled && (
          <UnlistedPdfImportDialog valuationDate={valuationDate} onAdd={addFromPdf} open={pdfOpen} onOpenChange={setPdfOpen} />
        )}
        {/* 평가기준일 */}
        <FieldCard
          label="평가기준일"
          htmlFor="stock-valuation-date"
          hint="상속개시일·증여일 등 평가 기준이 되는 날짜. 상장주식 종가평균 조회에 사용됩니다."
        >
          <DateInput
            value={valuationDate}
            onChange={(v) => setFormData({ valuationDate: v })}
          />
        </FieldCard>

        {/* 주식 목록 입력 (평가 전용 — 협의분할·부담부채무 숨김) */}
        <StockValuationForm
          items={stockItems}
          onChange={(items) => setFormData({ stockItems: items })}
          mode="gift"
          valuationDate={valuationDate}
          valuationOnly
          selectedItemId={editingItemId}
          onSelectedItemIdChange={setEditingItemId}
          // 첫 화면 = 주식 종류 선택(클릭 한 번 줄임) · PDF 창으로 바로 들어오면 닫아 둔다
          defaultAddPanelOpen={!openPdfImportOnLoad}
          addPanelExtra={
            pdfImportEnabled
              ? (closePanel) => (
                  <button
                    type="button"
                    data-testid="unlisted-pdf-import-open"
                    title="신고서·재무제표 PDF를 올려 비상장주식 평가 입력을 채웁니다(개발 서버 전용)"
                    onClick={() => {
                      closePanel();
                      setPdfOpen(true);
                    }}
                    className="flex flex-col items-center gap-1 px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
                  >
                    <span className="text-2xl">📄</span>
                    <span className="text-xs font-medium text-gray-700 dark:text-gray-200">PDF로 비상장주식 추가</span>
                    <span className="text-xs text-gray-600 dark:text-gray-400 text-center">신고서·재무제표 PDF로 자동 입력</span>
                  </button>
                )
              : undefined
          }
        />
      </div>

      {/* 계산 전에 막은 종목 — 상속·증여 ⑧·⑫와 같은 술어 (U-04) */}
      {result.errors.length > 0 && (
        <div className="mt-6 print:hidden" data-testid="stock-valuation-errors">
          <ToneCard tone="rose" title="평가하지 않은 종목이 있습니다">
            {result.errors.map((e) => (
              <p key={e.id} className="text-sm">
                {e.message}
              </p>
            ))}
          </ToneCard>
        </div>
      )}

      {/* 요약 + 평가조서 */}
      {result.items.length > 0 && (
        <section className="mt-8" data-testid="stock-valuation-result">
          <div className="mb-3 flex items-center justify-between print:hidden">
            <h2 className="text-base font-semibold">평가 결과</h2>
            <button
              type="button"
              onClick={() => window.print()}
              data-testid="stock-valuation-print"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Printer className="h-3.5 w-3.5" />
              인쇄 / PDF 저장
            </button>
          </div>

          {/* 요약 카드 — 평가대상회사·평가기준일·주식수·평가액 */}
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">평가대상회사</th>
                  <th className="px-3 py-2 text-right font-medium">주식수</th>
                  <th className="px-3 py-2 text-right font-medium">평가액</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((it) => (
                  <tr key={it.id} className="border-t border-border">
                    <td className="px-3 py-2">{it.companyName}</td>
                    <td className={`px-3 py-2 ${AMOUNT_CELL}`}>
                      {it.shares.toLocaleString("ko-KR")}
                    </td>
                    <td className={`px-3 py-2 ${AMOUNT_CELL}`}>{formatKRW(it.valuationAmount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                  <td className="px-3 py-2">합계</td>
                  <td className="px-3 py-2" />
                  <td className={`px-3 py-2 ${AMOUNT_CELL}`} data-testid="stock-valuation-total">
                    {formatKRW(result.totalValuationAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {valuationDate && (
            <p className="mt-2 text-xs text-muted-foreground">
              평가기준일: {valuationDate.replace(/-/g, ".")}
            </p>
          )}

          {/* 엔진 고지 — 평가액 숫자만 받으면 사라지던 「확인 필요」 등 (엔진 warnings 그대로) */}
          {result.notices.length > 0 && (
            <div className="mt-4" data-testid="stock-valuation-notices">
              <ToneCard tone="amber" title="평가 고지">
                {result.notices.map((n) => (
                  <div key={n.id} className="space-y-1">
                    {result.notices.length > 1 && <p className="text-xs font-semibold">{n.companyName}</p>}
                    <ul className="list-disc space-y-1 pl-4 text-sm">
                      {n.messages.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </ToneCard>
            </div>
          )}

          {/* 평가조서 — 화면 접힘 / 인쇄 자동 펼침 (전체 PDF) */}
          <div className="mt-6 space-y-4">
            <ListedStockBesshiResultSection
              estateItems={stockItems}
              valuationDate={valuationDate}
            />
            {/* 간편평가로 돌아간 종목에 남은 V2는 별지에 싣지 않는다 — 평가액은 V1 (U-05) */}
            <UnlistedStockBesshiResultSection estateItems={stockItems.map(resolveActiveUnlistedValuation)} valuationDate={valuationDate} />
            {hasUnlistedSimple && (
              <p
                data-testid="stock-valuation-v1-notice"
                className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-700 print:hidden dark:text-amber-300 dark:bg-amber-950/40"
              >
                비상장 간편평가 종목은 별지 부표3 평가조서가 생성되지 않습니다. 평가조서가 필요하면
                종목 편집에서 「정식평가」로 전환하세요.
              </p>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
