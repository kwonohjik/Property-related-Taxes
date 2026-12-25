/**
 * 공동명의 1주택의 두 방식 비교 표시 (종합부동산세법 §10의2②, 2027 귀속부터) — 엔진 echo(jointComparison)만 읽는다.
 */
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { JointOwnershipComparison } from "@/lib/tax-engine/types/comprehensive.types";

const percent = (r: number) => `${(r * 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%`;

export function jointComparisonBasis(c: JointOwnershipComparison): string {
  return c.applied === "separate" ? "부부 각각 계산한 합계" : "특례 세액";
}

export function JointComparisonRows({ comparison: c }: { comparison: JointOwnershipComparison }) {
  return (
    <div className="pl-4 py-2 text-sm text-muted-foreground space-y-0.5" data-testid="joint-ownership-comparison">
      <p className="font-medium text-foreground">공동명의 1주택 — 두 방식 비교 (§10의2②, 농어촌특별세 제외)</p>
      <div className="flex justify-between">
        <span>특례: 신청인 한 사람이 낼 때</span>
        <span>{formatKRW(c.specialTax)}</span>
      </div>
      <div className="flex justify-between">
        <span>
          부부가 각각 낼 때 — 신청인 {percent(c.applicantRatio)} {formatKRW(c.applicantTax)} + 배우자{" "}
          {percent(1 - c.applicantRatio)} {formatKRW(c.spouseTax)}
        </span>
        <span>{formatKRW(c.separateTax)}</span>
      </div>
      <p>결정세액: 둘 중 적은 금액 — {jointComparisonBasis(c)}</p>
    </div>
  );
}
