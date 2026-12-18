"use client";

/**
 * PDF 자동 입력 첫 화면 — PDF 선택 + 문서에 없는 법인·주주 사실(D-19). 설계 §4.3.
 * 서식별 슬롯은 없다(분류는 서버가 한다). 선검사는 `checkPdfFiles`(서버가 다시 한다).
 */
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { StockMaxShareholderPremiumToggle } from "@/components/calc/inheritance/shared/StockMaxShareholderPremiumToggle";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BasicsDraft } from "@/lib/calc/unlisted-stock-ai-basics";
import { UNLISTED_AI_LIMITS } from "@/lib/unlisted-stock-ai/limits";

const MB = 1024 * 1024;

/** 업로드 화면 안내(계획 v3 §2.2 ⑤) — 분류 전이라 체크 표시는 하지 않는다 */
const REQUIRED_FORMS = [
  "재무상태표(평가기준일 현재 · 가결산)",
  "법인세 과세표준 및 세액조정계산서 — 직전 3개 사업연도",
  "소득금액조정합계표 — 직전 3개 사업연도",
  "자본금과 적립금조정명세서(을)",
  "기타 평가 참고 사항(퇴직급여추계액·법인세 등)",
];
const SELF_MADE_FORMS = ["회사 기본정보(발행주식·액면가·자본금 변동)", "평가차이 자료(토지·건물 기준시가 · 보유 주식)"];

export function UnlistedPdfUploadStep({
  files,
  fileErrors,
  onAddFiles,
  onRemoveFile,
  draft,
  onDraftChange,
  valuationDate,
}: {
  files: File[];
  fileErrors: string[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  draft: BasicsDraft;
  onDraftChange: (d: BasicsDraft) => void;
  /** 도구 첫 화면의 평가기준일 — 여기서는 다시 묻지 않는다 */
  valuationDate: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const total = files.reduce((n, f) => n + f.size, 0);
  const premiumItem = draft.premium as EstateItem;
  return (
    <div className="space-y-4">
      <section className="space-y-2" data-testid="unlisted-pdf-files">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} data-testid="unlisted-pdf-pick">
            PDF 선택(여러 개)
          </Button>
          <span className="text-caption text-muted-foreground">스캔 PDF도 읽습니다(느릴 수 있음)</span>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            data-testid="unlisted-pdf-file-input"
            onChange={(e) => {
              onAddFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
        <div className="grid gap-2 text-caption sm:grid-cols-2" data-testid="unlisted-pdf-required-forms">
          <div>
            <p className="font-semibold">올릴 서식</p>
            <ul className="list-disc pl-4 text-muted-foreground">
              {REQUIRED_FORMS.map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
          <div>
            <p className="font-semibold">직접 작성 자료 — 없으면 분석 뒤 맨 위 입력란에 넣습니다</p>
            <ul className="list-disc pl-4 text-muted-foreground">
              {SELF_MADE_FORMS.map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
        </div>
        {files.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            {files.map((f, i) => (
              <li key={`${f.name}-${f.size}`} className="flex items-center justify-between px-3 py-1.5" data-testid={`unlisted-pdf-file-${i}`}>
                <span className="truncate">{f.name}</span>
                <span className="flex items-center gap-3">
                  <span className="text-right font-mono tabular-nums whitespace-nowrap text-caption text-muted-foreground">{(f.size / MB).toFixed(1)}MB</span>
                  <button type="button" aria-label={`${f.name} 빼기`} className="text-muted-foreground hover:text-foreground" onClick={() => onRemoveFile(i)}>
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-caption text-muted-foreground">
          {files.length}개 · {(total / MB).toFixed(1)}MB / 상한 {UNLISTED_AI_LIMITS.maxFiles}개 · {UNLISTED_AI_LIMITS.maxTotalBytes / MB}MB
        </p>
        {fileErrors.length > 0 && (
          <div role="alert" data-testid="unlisted-pdf-file-errors">
            <ToneCard tone="rose">
              {fileErrors.map((m) => (
                <p key={m} className="text-sm">{m}</p>
              ))}
            </ToneCard>
          </div>
        )}
      </section>

      <section className="space-y-3" data-testid="unlisted-pdf-basics">
        <h3 className="text-sm font-semibold">문서에 없는 사실</h3>
        {valuationDate ? (
          <p className="text-caption text-muted-foreground" data-testid="unlisted-pdf-evaluation-date">
            평가기준일 {valuationDate.replace(/-/g, ".")} — 주식 평가 첫 화면의 날짜로 분석합니다. 문서의 평가기준일과 다르면 분석 결과에서 알려 드립니다.
          </p>
        ) : (
          <div role="alert" data-testid="unlisted-pdf-evaluation-date-missing">
            <ToneCard tone="amber">
              <p className="text-sm">주식 평가 첫 화면에서 평가기준일을 먼저 입력하세요 — 분석·평가에 그 날을 씁니다.</p>
            </ToneCard>
          </div>
        )}
        <FieldCard label="평가 목적" required>
          <RadioCardGroup
            name="unlisted-pdf-purpose"
            layout="inline"
            value={draft.purpose}
            onChange={(v) => onDraftChange({ ...draft, purpose: v })}
            options={[
              { value: "inheritance", label: "상속", testId: "unlisted-pdf-purpose-inheritance" },
              { value: "gift", label: "증여", testId: "unlisted-pdf-purpose-gift" },
            ]}
          />
        </FieldCard>
        <FieldCard label="보유주식수" required unit="주" hint="피상속인·수증인이 가진 평가 대상 법인 주식수">
          <CurrencyInput
            label="보유주식수"
            hideLabel
            hideUnit
            value={draft.ownedShares}
            onChange={(v) => onDraftChange({ ...draft, ownedShares: v })}
            data-testid="unlisted-pdf-owned-shares"
          />
        </FieldCard>
        <StockMaxShareholderPremiumToggle
          item={premiumItem}
          set={(patch) => onDraftChange({ ...draft, premium: { ...draft.premium, ...patch } as BasicsDraft["premium"] })}
          taxKind={draft.purpose || undefined}
          valuationDate={valuationDate}
        />
      </section>
    </div>
  );
}
