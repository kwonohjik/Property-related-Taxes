/**
 * 영농·가업 사후관리 — 5년에서 뺄 기간 입력 (정당한 사유로 직접 종사하지 못한 기간).
 * 근거는 국세청 기본통칙이고 법률·시행령에는 없다 — 화면에 그대로 적는다.
 */
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { hasUncountedPeriod } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import { postMgmtPeriodEnd } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import type { PostMgmtExcludedPeriod } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";

/** 화면 상태 — `id`는 줄을 지워도 날짜 칸이 섞이지 않게 하는 key */
export type ExcludedPeriodRow = PostMgmtExcludedPeriod & { id: number };

/** 엔진 입력으로 — 줄이 없으면 undefined */
export const toExcludedPeriods = (rows: ExcludedPeriodRow[]): PostMgmtExcludedPeriod[] | undefined =>
  rows.length > 0 ? rows.map(({ from, to }) => ({ from, to })) : undefined;

export function ExcludedPeriodFields({
  business,
  reasonArticle,
  ruling,
  startDate,
  rows,
  onChange,
}: {
  business: "영농" | "가업";
  /** 정당한 사유를 정한 조문 (예: 상증령 §16⑥) */
  reasonArticle: string;
  /** 제외를 정한 통칙 */
  ruling: string;
  /** 상속개시일 — 만료일 표시용 */
  startDate: string;
  rows: ExcludedPeriodRow[];
  onChange: (next: ExcludedPeriodRow[]) => void;
}) {
  const period = postMgmtPeriodEnd(startDate, rows);
  const uncounted = hasUncountedPeriod(startDate, rows);
  // 하루짜리는 초일 불산입으로 0일 — 만료일 줄이 안 나오는 이유를 알린다
  const zeroDays = period.excludedDays === 0 && rows.some((r) => r.from.length === 10 && r.from === r.to && r.from <= period.end);
  const patch = (id: number, next: Partial<PostMgmtExcludedPeriod>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...next } : r)));

  return (
    <div className={rows.length > 0 ? "" : "print:hidden"} data-testid="excluded-period-fields">
      <ToneCard tone="sky" title="5년에서 뺄 기간 (선택)">
        <p className="text-xs">
          {reasonArticle}의 정당한 사유(병역·질병 등)로 직접 {business}에 종사하지 못한 기간이 있으면 넣습니다. {ruling}은 이
          기간을 5년 계산에서 뺍니다. 법률·시행령에는 이 규정이 없습니다(확인 필요). 날수는 첫날은 빼고 끝날은 넣어 셉니다(초일 불산입·말일 산입).
        </p>
        {rows.map((row, i) => (
          <div key={row.id} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] items-end gap-2">
            <div className="space-y-1" data-testid={`excluded-period-from-${i}`}>
              <p className="text-xs font-medium">시작일</p>
              <DateInput value={row.from} onChange={(from) => patch(row.id, { from })} />
            </div>
            <div className="space-y-1" data-testid={`excluded-period-to-${i}`}>
              <p className="text-xs font-medium">끝날</p>
              <DateInput value={row.to} onChange={(to) => patch(row.id, { to })} />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="print:hidden"
              onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            >
              삭제
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="print:hidden"
          onClick={() => onChange([...rows, { id: Math.max(0, ...rows.map((r) => r.id)) + 1, from: "", to: "" }])}
        >
          + 기간 추가
        </Button>
        {period.excludedDays > 0 && (
          <p className="text-xs font-semibold" data-testid="excluded-period-end">
            사후관리 만료일 {period.end} (5년 + 뺀 {period.excludedDays.toLocaleString("ko-KR")}일)
          </p>
        )}
        {zeroDays && (
          <p className="text-xs" data-testid="excluded-period-zero">
            시작일과 끝날이 같으면 뺄 날수가 0일입니다.
          </p>
        )}
        {uncounted && (
          <p className="text-xs" data-testid="excluded-period-uncounted">
            만료일({period.end}) 뒤에 시작한 기간은 사후관리가 끝난 뒤라 더하지 않았습니다.
          </p>
        )}
      </ToneCard>
    </div>
  );
}
