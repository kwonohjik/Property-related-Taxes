/**
 * 2027 귀속부터의 기본공제·납세의무 기준 표시 — 엔진 echo(housingDeduction2027·alternativeHousingOutcomes)만 읽는다.
 */
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { DEDUCTION_2027 } from "@/lib/tax-engine/comprehensive-basic-deduction";
import type {
  AlternativeHousingOutcome,
  ComprehensiveTaxResult,
  HousingDeduction2027Detail,
} from "@/lib/tax-engine/types/comprehensive.types";

/** 비율로 계산한 기본공제인가 — 산식을 보일지 정한다 */
export function hasDeductionRatio(d: HousingDeduction2027Detail | undefined): d is HousingDeduction2027Detail {
  return d?.kind === "general" && !!d.totalHouseValue;
}

/** 기본공제 산식 (hasDeductionRatio일 때만 부른다) */
export function DeductionRatio({ detail: d }: { detail: HousingDeduction2027Detail }) {
  const C = DEDUCTION_2027;
  return (
    <>
      {formatKRW(C.GENERAL_BASE)} + {formatKRW(C.GENERAL_RESIDENCE_PART)} ×{" "}
      <Frac
        top={`거주주택 ${formatKRW(d.residenceHouseValue ?? 0)}`}
        bottom={`합계 ${formatKRW(d.totalHouseValue ?? 0)}`}
      />
    </>
  );
}

/** 기본공제 라벨에 붙일 거주 구분 (법인·2026 이전은 빈 문자열) */
export function residenceLabel(d: HousingDeduction2027Detail | undefined): string {
  if (!d || d.kind === "corporate") return "";
  if (d.kind === "general") return d.isResident ? "거주주택 비율" : "거주주택 없음";
  return d.isResident ? "거주" : "비거주";
}

/** 납세의무가 없는 이유 — 기준 이하와 기본공제 이하를 가른다 */
export function notSubjectReason(result: ComprehensiveTaxResult): string {
  const d = result.housingDeduction2027;
  return d && d.threshold !== null && !d.exceedsThreshold
    ? `공시가격 합산액 ${formatKRW(d.thresholdValue)}이 납세의무 기준 ${formatKRW(d.threshold)} 이하 — 종합부동산세 납세의무 없음`
    : "기본공제 이하 — 종합부동산세 납세의무 없음";
}

const OUTCOME_LABEL: Record<AlternativeHousingOutcome["id"], string> = {
  excluded_houses_not_counted: "납세의무 기준 9억원·14억원을 따질 때 합산배제 주택을 빼는 것으로 정해지면",
  deemed_one_house_threshold: "일시적 2주택·상속·지방 저가주택, 2026년까지 취득한 인구감소지역 주택 특례에도 납세의무 기준 14억원이 적용되면",
  unavoidable_as_resident: "부득이한 사유가 인정되어 거주로 보면",
};

export function AlternativeOutcomes({ outcomes }: { outcomes?: AlternativeHousingOutcome[] }) {
  if (!outcomes?.length) return null;
  return (
    <div
      className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1 dark:bg-amber-950/40 dark:text-amber-200"
      data-testid="alternative-housing-outcomes"
    >
      <p className="font-semibold">시행령·해석에 따라 달라지는 주택분 세액 (농어촌특별세 포함) — 확인 필요</p>
      {outcomes.map((o) => (
        <p key={o.id}>
          {OUTCOME_LABEL[o.id]}: <span className="font-semibold">{formatKRW(o.totalHousingTax)}</span>
        </p>
      ))}
    </div>
  );
}
