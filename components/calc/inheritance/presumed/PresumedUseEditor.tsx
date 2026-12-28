"use client";

/**
 * 사용처 소명 입력 — 별지 제9호서식 부표 4(을) ⑤~⑨(채무는 ⑰~㉑). 명세 1행(또는 합계 칸)에 사용처 여러 건.
 * 금액을 바꾸면 합계를 그 줄의 「사용처 확인 금액」에 함께 쓴다 — 확인 금액은 세액에 반영된다.
 */
import { useId } from "react";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { presumedUsesTotal } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedFilingDetail, PresumedUse } from "@/lib/tax-engine/types/inheritance-gift.types";

let nextUseId = 0;
const INPUT = "w-full rounded-md border border-input bg-background px-2 py-2 text-sm";

const TEXT_FIELDS = [
  ["purpose", "사용용도"],
  ["evidence", "소명증빙"],
  ["payeeName", "거래상대방 성명(상호)"],
  ["payeeId", "거래상대방 주민등록번호(사업자번호)"],
  ["payeeRelation", "피상속인과의 관계"],
] as const;

const DEBT_FIELDS = [
  ["creditorId", "채권자 주민등록번호(사업자번호)"],
  ["interestRate", "약정 이자율"],
] as const;

function TextInput({ label, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId: string }) {
  return (
    <label className="block text-xs text-muted-foreground">
      {label}
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} text-foreground`} data-testid={testId} />
    </label>
  );
}

export function PresumedUseEditor({
  detail,
  verified,
  isDebt,
  testId,
  onChange,
}: {
  detail: PresumedFilingDetail;
  /** 지금의 사용처 확인 금액 — 첫 사용처의 금액으로 옮긴다 */
  verified: number;
  isDebt: boolean;
  testId: string;
  /** verified는 사용처 금액이 바뀐 때만 넘긴다 */
  onChange: (patch: PresumedFilingDetail, verified?: number) => void;
}) {
  const uid = useId();
  const uses = detail.uses ?? [];
  const setUses = (next: PresumedUse[]) => onChange({ uses: next.length > 0 ? next : undefined }, presumedUsesTotal(next));
  const patch = (id: string, p: Partial<PresumedUse>) => setUses(uses.map((u) => (u.id === id ? { ...u, ...p } : u)));
  const add = () =>
    setUses([
      ...uses,
      {
        id: `use_${Date.now()}_${++nextUseId}`,
        purpose: "",
        date: "",
        amount: uses.length === 0 ? verified : 0,
        evidence: "",
        payeeName: "",
        payeeRelation: "",
      },
    ]);

  return (
    <div className="space-y-2" data-testid={testId}>
      {isDebt && (
        <div className="grid gap-2 sm:grid-cols-3">
          {DEBT_FIELDS.map(([key, label]) => (
            <TextInput key={key} label={label} value={detail[key] ?? ""} onChange={(v) => onChange({ [key]: v })} testId={`${testId}-${key}`} />
          ))}
          <div className="text-xs text-muted-foreground">
            <span id={`${uid}-repay`}>상환(예정)일</span>
            <DateInput value={detail.repayDate ?? ""} onChange={(v) => onChange({ repayDate: v })} aria-labelledby={`${uid}-repay`} />
          </div>
        </div>
      )}
      {uses.map((u, i) => (
        <div key={u.id} className="rounded-md border border-border bg-background p-2" data-testid={`${testId}-use-${i}`}>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="text-xs text-muted-foreground">
              <span id={`${uid}-${u.id}-date`}>사용일자</span>
              <DateInput
                value={u.date}
                onChange={(date) => patch(u.id, { date })}
                aria-labelledby={`${uid}-${u.id}-date`}
                data-testid={`${testId}-use-${i}-date`}
              />
            </div>
            <div className="text-xs text-muted-foreground">
              사용처 소명금액
              <CurrencyInput
                label={`${i + 1}번째 사용처 소명금액`}
                hideLabel
                hideUnit
                value={u.amount > 0 ? String(u.amount) : ""}
                onChange={(v) => patch(u.id, { amount: parseAmount(v) })}
                data-testid={`${testId}-use-${i}-amount`}
              />
            </div>
            {TEXT_FIELDS.map(([key, label]) => (
              <TextInput key={key} label={label} value={u[key] ?? ""} onChange={(v) => patch(u.id, { [key]: v })} testId={`${testId}-use-${i}-${key}`} />
            ))}
          </div>
          <Button type="button" variant="outline" size="xs" className="mt-2" onClick={() => setUses(uses.filter((x) => x.id !== u.id))}>
            {i + 1}번째 사용처 지우기
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={add} data-testid={`${testId}-add`}>
        + 사용처 추가
      </Button>
    </div>
  );
}
