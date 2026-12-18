"use client";

/** 직접 작성 자료 입력란의 칸 — 글자 · 날짜 · 금액(인쇄 문자열 안내) · 있음/없음 · 행 상자. 계획 v3 §3.2 */
import type { ReactNode } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import type { Cell } from "@/lib/unlisted-stock-ai/manual-docs";

/** 칸 묶음 — testId는 「그 칸으로 이동」이 찾는 자리 */
export function Slot({ testId, children, className = "" }: { testId: string; children: ReactNode; className?: string }) {
  return <div data-testid={testId} className={className}>{children}</div>;
}

export function TextField({ label, value, onChange, testId, hint }: { label: string; value: string; onChange: (v: string) => void; testId: string; hint?: string }) {
  return (
    <Slot testId={testId}>
      <label className="block text-sm">
        {label}
        <input className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-sm" value={value} onChange={(e) => onChange(e.target.value)} data-testid={`${testId}-input`} />
      </label>
      {hint && <p className="mt-0.5 text-caption text-muted-foreground">{hint}</p>}
    </Slot>
  );
}

export function DateField({ label, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId: string }) {
  return (
    <Slot testId={testId}>
      <p className="text-sm">{label}</p>
      <DateInput value={value} onChange={onChange} data-testid={`${testId}-input`} />
    </Slot>
  );
}

/** 금액 칸 — 인쇄가 금액과 어긋나 비워 둔 칸은 인쇄 문자열을 보인다(계획 v3 §3.3 ②) */
export function AmountField({ label, cell, onChange, testId }: { label: string; cell: Cell; onChange: (c: Cell) => void; testId: string }) {
  return (
    <Slot testId={testId}>
      <CurrencyInput
        label={label}
        hideUnit
        value={cell.value === null ? "" : String(cell.value)}
        onChange={(v) => onChange({ ...cell, value: v.trim() === "" ? null : parseAmount(v) })}
        hint={cell.printed !== undefined ? `문서 인쇄 「${cell.printed}」 — 읽은 금액과 맞지 않아 비워 두었습니다. 원본을 보고 넣으세요` : undefined}
        data-testid={`${testId}-input`}
      />
    </Slot>
  );
}

export function HasField({ name, label, value, onChange, testId }: { name: string; label: string; value: boolean | null; onChange: (v: boolean) => void; testId: string }) {
  return (
    <Slot testId={testId} className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <RadioCardGroup
        name={name}
        layout="inline"
        value={value === null ? "" : value ? "yes" : "no"}
        onChange={(v) => onChange(v === "yes")}
        options={[
          { value: "yes", label: "있음", testId: `${testId}-yes` },
          { value: "no", label: "없음", testId: `${testId}-no` },
        ]}
      />
    </Slot>
  );
}

/** 행 하나 — 제목 + 삭제 */
export function RowBox({ title, testId, onRemove, children }: { title: string; testId: string; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-md border border-border p-2" data-testid={testId}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">{title}</p>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} data-testid={`${testId}-remove`}>
          삭제
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{children}</div>
    </div>
  );
}

export function AddRowButton({ label, onClick, testId }: { label: string; onClick: () => void; testId: string }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick} data-testid={testId}>
      + {label}
    </Button>
  );
}

/** 카드 머리 배지 — 올린 자료에서 채움 / 직접 넣으세요 */
export function SourceBadge({ source, testId, badgeClass }: { source?: { pages: number[] }; testId: string; badgeClass: string }) {
  return (
    <p className="text-caption" data-testid={testId}>
      <span className={`rounded px-1.5 py-0.5 text-micro ${badgeClass}`}>
        {source ? `올린 자료에서 채움${source.pages.length ? ` · ${source.pages.join("·")}쪽` : ""} — 고칠 수 있습니다` : "올리지 않음 — 직접 넣으세요"}
      </span>
    </p>
  );
}
