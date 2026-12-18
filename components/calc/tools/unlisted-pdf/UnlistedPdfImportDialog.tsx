"use client";

/**
 * PDF로 비상장주식 추가 — 업로드(+ 문서에 없는 사실 D-19) → 분석 진행 → 검토·질문(D-18) → 새 종목. 설계 §4.
 * 개발 서버 전용(D-1) — 도구가 `pdfImportEnabled`일 때만 그리고, 여는 카드는 「추가할 주식 종류 선택」에 있다.
 * 평가기준일은 묻지 않는다 — 도구 첫 화면의 평가기준일을 쓴다(사용자 요청 2026-12-18: 같은 날을 두 번 받지 않는다).
 * 분석 중 닫기는 확인 후 중단 · 화면이 사라지면 중단(언마운트). 부분 결과로 종목을 만들지 않는다.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { checkPdfFiles, makeUnlistedStockItem, requestUnlistedAiExtract } from "@/lib/calc/unlisted-stock-ai-client";
import { emptyBasicsDraft, resolveBasics, type BasicsDraft } from "@/lib/calc/unlisted-stock-ai-basics";
import { initialProgress, reduceProgress, type ProgressState } from "@/lib/calc/unlisted-stock-ai-progress";
import { buildFragment } from "@/lib/unlisted-stock-ai/build-fragment";
import { mapFiscalYears } from "@/lib/unlisted-stock-ai/map-fiscal-years";
import { mapNetAsset } from "@/lib/unlisted-stock-ai/map-net-asset";
import { missingDocuments } from "@/lib/unlisted-stock-ai/classify";
import { applyManualDocs, draftFromBundle, manualDocsIssues, shiftRowAnswers, type ManualDocsDraft } from "@/lib/unlisted-stock-ai/manual-docs";
import type { UnlistedAiExtractResult } from "@/lib/unlisted-stock-ai/route-contract";
import type { UnlistedAiAnswer, UnlistedAiAnswers, UnlistedAiBasics } from "@/lib/unlisted-stock-ai/answers";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { UnlistedPdfUploadStep } from "./UnlistedPdfUploadStep";
import { UnlistedPdfProgressStep } from "./UnlistedPdfProgressStep";
import { UnlistedPdfReviewSummary } from "./UnlistedPdfReviewSummary";
import { UnlistedPdfQuestionTable } from "./UnlistedPdfQuestionTable";
import { UnlistedPdfAddReason } from "./UnlistedPdfQuestionTable";
import { UnlistedPdfCorpInfoPanel } from "./UnlistedPdfCorpInfoPanel";
import { UnlistedPdfDeltaPanel } from "./UnlistedPdfDeltaPanel";

type Step = "upload" | "progress" | "review";

export function UnlistedPdfImportDialog({
  valuationDate,
  onAdd,
  open,
  onOpenChange: setOpen,
}: {
  /** 도구 첫 화면의 평가기준일 — 분석·질문·평가에 쓴다 */
  valuationDate: string;
  onAdd: (item: EstateItem) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [confirmClose, setConfirmClose] = useState(false);
  const [step, setStep] = useState<Step>("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [draft, setDraft] = useState<BasicsDraft>(() => emptyBasicsDraft());
  const [progress, setProgress] = useState<ProgressState>(initialProgress);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<UnlistedAiExtractResult | null>(null);
  const [basics, setBasics] = useState<UnlistedAiBasics | null>(null);
  const [answers, setAnswers] = useState<UnlistedAiAnswers>({});
  /** 회사 기본정보·평가차이 자료 입력란(계획 v3 §3) — 분석이 끝날 때 올린 자료로 채운다 */
  const [manual, setManual] = useState<ManualDocsDraft | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const resolved = resolveBasics({ ...draft, evaluationDate: valuationDate });
  const canStart = files.length > 0 && resolved.basics !== null;

  const applied = useMemo(() => (result && manual ? applyManualDocs(result, manual) : null), [result, manual]);
  const fragment = useMemo(
    () => (result && applied && basics ? buildFragment({ bundle: applied.bundle, findings: applied.findings, blockers: result.blockers, basics, answers }) : null),
    [result, applied, basics, answers],
  );
  const inputIssues = useMemo(() => (manual ? manualDocsIssues(manual) : []), [manual]);
  const missing = useMemo(() => (result && basics ? missingDocuments(result.bundle, basics.evaluationDate) : []), [result, basics]);
  const ctx = useMemo(() => {
    if (!applied || !basics) return { years: [], realEstate: [] };
    const na = mapNetAsset(applied.bundle);
    return {
      years: mapFiscalYears(applied.bundle, basics.evaluationDate).years.flatMap((y) => (y ? [y.fiscalYearEnd] : [])),
      realEstate: na.deltaRows.filter((r) => r.rowId.startsWith("re-")).map((r) => ({ rowId: r.rowId, label: r.accountName })),
    };
  }, [applied, basics]);
  const canAdd = !!fragment?.input && inputIssues.length === 0;

  const reset = () => {
    setStep("upload");
    setProgress(initialProgress());
    setResult(null);
    setAnswers({});
    setManual(null);
    setFailure(null);
  };

  const start = async () => {
    if (!resolved.basics) return;
    const c = new AbortController();
    controller.current = c;
    setBasics(resolved.basics);
    setFailure(null);
    setProgress(initialProgress());
    setStep("progress");
    const out = await requestUnlistedAiExtract(files, c.signal, (e) => setProgress((s) => reduceProgress(s, e)));
    if (controller.current !== c) return;
    controller.current = null;
    if (!out.ok) {
      setFailure(out.message);
      setStep("upload");
      return;
    }
    // 회사 기본정보·평가차이 자료는 입력란이 받는다 — 올린 자료가 있으면 채워 두고 사용자가 고친다(계획 v3 §3)
    setManual(draftFromBundle(out.data.bundle));
    setAnswers({});
    setResult(out.data);
    setStep("review");
  };

  const requestClose = (next: boolean) => {
    if (next) return setOpen(true);
    if (step === "progress" || step === "review") return setConfirmClose(true);
    setOpen(false);
  };
  const closeAndDiscard = () => {
    controller.current?.abort();
    controller.current = null;
    reset();
    setConfirmClose(false);
    setOpen(false);
  };
  const add = () => {
    if (!fragment?.input || !basics || !canAdd) return;
    onAdd(makeUnlistedStockItem(fragment.input));
    reset();
    setFiles([]);
    setOpen(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="unlisted-pdf-import-dialog">
          <DialogHeader>
            <DialogTitle>신고서·재무제표 PDF로 비상장주식 추가</DialogTitle>
            <DialogDescription>
              올린 PDF 내용이 분석을 위해 외부 AI 서비스(Anthropic)로 전송됩니다. AI는 문서의 숫자·사실만 읽고, 세무 판단은 질문으로 묻습니다.
            </DialogDescription>
          </DialogHeader>

          {failure && (
            <div role="alert" data-testid="unlisted-pdf-failure">
              <ToneCard tone="rose">
                <p className="text-sm">{failure}</p>
              </ToneCard>
            </div>
          )}
          {step === "upload" && (
            <UnlistedPdfUploadStep
              files={files}
              fileErrors={fileErrors}
              onAddFiles={async (incoming) => {
                const r = await checkPdfFiles(files, incoming);
                setFiles(r.accepted);
                setFileErrors(r.errors);
              }}
              onRemoveFile={(i) => setFiles(files.filter((_, j) => j !== i))}
              draft={draft}
              onDraftChange={setDraft}
              valuationDate={valuationDate}
            />
          )}
          {step === "progress" && <UnlistedPdfProgressStep progress={progress} />}
          {step === "review" && result && fragment && manual && (
            <div className="space-y-4">
              {fragment.blockers.length === 0 && (
                <div className="space-y-3" data-testid="unlisted-pdf-manual-docs">
                  <UnlistedPdfCorpInfoPanel corp={manual.corp} onChange={(corp) => setManual({ ...manual, corp })} />
                  <UnlistedPdfDeltaPanel
                    delta={manual.delta}
                    onChange={(delta) => setManual({ ...manual, delta })}
                    onRemoveRow={(delta, prefix, i) => {
                      setManual({ ...manual, delta });
                      setAnswers((s) => shiftRowAnswers(s, prefix, i));
                    }}
                  />
                </div>
              )}
              <UnlistedPdfReviewSummary result={result} missing={missing} blockers={fragment.blockers} notices={[...result.notices, ...fragment.notices]} />
              {fragment.blockers.length === 0 && (
                <UnlistedPdfQuestionTable questions={fragment.questions} autoDecisions={fragment.autoDecisions} unanswered={fragment.unanswered} answers={answers}
                  onAnswer={(id: string, a: UnlistedAiAnswer) => setAnswers((s) => ({ ...s, [id]: a }))} ctx={ctx} />
              )}
            </div>
          )}

          <DialogFooter className="items-center gap-2">
            {step === "upload" && resolved.issues.length > 0 && files.length > 0 && (
              <p className="mr-auto text-caption text-muted-foreground" data-testid="unlisted-pdf-basics-issues">{resolved.issues[0]}</p>
            )}
            {step === "upload" && (
              <Button type="button" disabled={!canStart} onClick={start} data-testid="unlisted-pdf-start">
                분석 시작
              </Button>
            )}
            {step === "progress" && (
              <Button type="button" variant="outline" onClick={() => setConfirmClose(true)} data-testid="unlisted-pdf-abort">
                분석 중단
              </Button>
            )}
            {step === "review" && (
              <>
                {fragment && !canAdd && <UnlistedPdfAddReason questions={fragment.questions} unanswered={fragment.unanswered} blockers={fragment.blockers} inputIssues={inputIssues} />}
                <Button type="button" variant="outline" onClick={reset} data-testid="unlisted-pdf-back">
                  파일 단계로
                </Button>
                <Button type="button" disabled={!canAdd} onClick={add} data-testid="unlisted-pdf-add">
                  이 내용으로 비상장주식 추가
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={step === "progress" ? "분석을 중단하고 닫을까요?" : "분석 결과를 버리고 닫을까요?"}
        description="고른 파일은 남고, 분석 결과와 답은 버립니다."
        confirmLabel="버리고 닫기"
        destructive
        onConfirm={closeAndDiscard}
      />
    </>
  );
}
