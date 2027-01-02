/**
 * §104⑤ 합산 화면 — §103② 기본공제를 다시 배분한 결과.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { AllocationOutcome } from "@/lib/calc/cross-104-5-allocation";
import { BASIC_DEDUCTION_LIMIT } from "@/lib/calc/cross-104-5-history";
import { Row } from "./Row";

const won = (n: number) => n.toLocaleString("ko-KR");

export function AllocationResultCard({ allocation }: { allocation: AllocationOutcome }) {
  const used = allocation.outsideBasicDeduction.used;
  const spent = used >= BASIC_DEDUCTION_LIMIT;
  // 장기거주주택 초과분(§103① 단서)은 일반분을 다 써도 그 주택에서 따로 뺀다
  const hasLongResidence = (allocation.best.realEstate.longResidenceBasicDeduction ?? 0) > 0;
  return (
    <ToneCard tone="emerald" title="기본공제를 다시 배분했습니다">
      <p className="text-sm">
        {spent ? (
          <>
            두 계산 밖에서 일반 기본공제 연 {won(BASIC_DEDUCTION_LIMIT)}원을 이미 다 써{" "}
            <strong>어느 쪽에도 일반 기본공제를 더 빼지 않았습니다</strong>.
            {hasLongResidence && " 장기거주주택 초과분은 그 주택에서 따로 뺍니다."}
          </>
        ) : (
          <>
            기본공제 {won(BASIC_DEDUCTION_LIMIT - used)}원
            {used > 0 ? "(두 계산 밖에서 쓴 금액을 뺀 나머지)" : ""}을{" "}
            <strong>{allocation.best.side === "real_estate" ? "부동산" : "기타자산"} 쪽에 전액</strong> 적용한 경우의
            산출세액이 작아 그 결과를 아래에 표시합니다.
          </>
        )}
      </p>
      {/* 남은 공제가 없으면 두 안이 같아 비교표를 그리지 않는다 */}
      {allocation.candidates.length > 1 && !spent && (
        <dl className="rounded-lg bg-emerald-100/60 px-3 py-2 text-sm dark:bg-emerald-950/40">
          {allocation.candidates.map((c) => (
            <Row
              key={c.side}
              label={`${c.side === "real_estate" ? "부동산" : "기타자산"}에 전액`}
              value={won(c.cross.calculatedTax)}
              strong={c.side === allocation.best.side}
            />
          ))}
        </dl>
      )}
      {allocation.failures.length > 0 && (
        <p className="text-caption text-amber-700 dark:text-amber-400">
          {allocation.failures
            .map((f) => `${f.side === "real_estate" ? "부동산" : "기타자산"}에 전액 적용한 배분안은 계산하지 못했습니다 — ${f.reason}`)
            .join(" / ")}
        </p>
      )}
      <p className="text-caption text-muted-foreground">
        각 계산기에 저장된 값과 다를 수 있습니다 — 기본공제를 두 계산에 걸쳐 다시 배분했기 때문입니다.{" "}
        <strong>원래 이력은 그대로 두었습니다.</strong>
      </p>
    </ToneCard>
  );
}
