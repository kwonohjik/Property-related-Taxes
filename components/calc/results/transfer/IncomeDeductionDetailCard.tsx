"use client";

/**
 * 차감형 감면(§99 신축주택 · §98의8 준공후미분양 50%) — 결과 상세 카드 (P1, 2026-06-11)
 *
 * ⑦ 결과 카드 — 한국어 풀어쓰기·"원" 끝 미표기·내부 id 미노출.
 * 두 조문이 result 구조 동형(차감액·5년 분기·formulaSteps·농특세)이라 공용 카드 1개로 처리.
 * eligible: emerald + 산식 단계 + 농특세 + 중과 배제 각주. 불적용: rose + 사유 목록.
 */

import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { cn } from "@/lib/utils";
import { MULTI_HOUSE, TRANSFER } from "@/lib/tax-engine/legal-codes";
import { unsold982OutcomeLabel } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p4";
import { UNSOLD_98_FLAT_RATE_LABEL } from "@/lib/tax-engine/transfer-reductions/unsold-98-constants";
import { ReductionDetailWarnings } from "@/components/calc/results/transfer/ReductionDetailWarnings";
import type {
  New99Result,
  Unsold988Result,
  UnsoldHybridResult,
  Unsold986RentalPeriodEcho,
} from "@/lib/tax-engine/types/transfer.types";

/**
 * 산출세액 — 5년 내 세액감면 경로(§99의2 등 하이브리드)의 「산출세액 × 감면율 = 감면세액」 기준값.
 *
 * ⚠️ `result`에서 읽지 않고 **명시 prop**으로 받는다 — 일괄·다건에서는 자산별 값이 달라
 * 이름이 같으면 의미가 뭉개진다(§77 계열·§97 시리즈 카드와 동일 규약).
 */
interface CalculatedTaxProp {
  calculatedTax: number;
}

type Detail =
  | { kind: "new_99"; result: New99Result }
  | { kind: "unsold_98_8"; result: Unsold988Result }
  | { kind: "unsold_98_7"; result: UnsoldHybridResult }
  | { kind: "unsold_99_2"; result: UnsoldHybridResult }
  | { kind: "unsold_98_3"; result: UnsoldHybridResult }
  | { kind: "unsold_98_5"; result: UnsoldHybridResult }
  | { kind: "unsold_98_6"; result: UnsoldHybridResult }
  | { kind: "unsold_98_2"; result: UnsoldHybridResult }
  | { kind: "unsold_98_4"; result: UnsoldHybridResult }
  | { kind: "unsold_98"; result: UnsoldHybridResult };

type Props = Detail &
  CalculatedTaxProp & {
    /**
     * 함께 양도·다건 자산별 — 합산 엔진이 실제로 소득금액에서 뺀 금액(`PerPropertyBreakdown.incomeDeductionReducible`, NH-64).
     * 넘기면 차감액 줄을 이 값으로 찍고, 단건 농어촌특별세 줄 대신 합산 산정 안내를 둔다. 단건은 넘기지 않는다.
     */
    aggregateApplied?: number;
    /** STEP 0.45 중과 배제 근거(엔진 단계 `legalBasis`) — 단건 결과만 넘긴다(US-85). */
    surchargeExclusionBasis?: string;
    /** 차감형 농특세 근거(엔진 단계 `legalBasis` — 양도일별 시행령 §5①/§5②). 없으면 현행(§5②). */
    ruralSurtaxBasis?: string;
    /**
     * 함께 양도·다건(합산 재계산 경로) — 5년 이내 세액감면 모드의 감면세액은 합산 엔진이 합산 산출세액으로 다시 계산해 정한다(R-c07-02).
     * 자산별 단건 값으로 「산출세액 × 감면율 = 감면세액」·농어촌특별세를 찍으면 실제 적용액과 다르다 — 그 줄을 합산 안내로 바꾼다.
     * `aggregateApplied`는 소득금액차감(income_deduction) 경로만 고르므로 이 신호를 따로 받는다.
     */
    aggregatedContext?: boolean;
    /**
     * 조특법 §127⑦로 **배제된 세액감면 후보**인가(하이브리드 5년 이내 세액감면형만) — 진 후보의 detail은 감면세액 0으로 남아
     * 「산출세액 × 감면율 = 0」이 적용된 산식처럼 보였다(R-c08-07). 배제 사실은 `ReductionOverlapExclusionBanner`가 카드 위에 적는다.
     */
    excludedByOverlap?: boolean;
  };

const TITLES: Record<Detail["kind"], string> = {
  new_99: "§99 — 신축주택 양도소득세 감면",
  unsold_98_8: "§98의8 — 준공후미분양주택 50% 공제",
  unsold_98_7: "§98의7 — 미분양주택 과세특례 (9억 이하)",
  unsold_99_2: "§99의2 — 신축주택등 과세특례 (신축·미분양·1세대1주택)",
  unsold_98_3: "§98의3 — 미분양주택 과세특례 (서울 밖, 100%·과밀 60%)",
  unsold_98_5: "§98의5 — 수도권 밖 미분양 과세특례 (인하율별 60/80/100%)",
  unsold_98_6: "§98의6 — 준공후미분양주택 과세특례 (50%)",
  unsold_98_2: "§98의2 — 지방 미분양주택 과세특례 (장특 표2·기본세율)",
  unsold_98_4: "§98의4 — 비거주자 주택취득 과세특례 (10%)",
  unsold_98: `§98 — 미분양 국민주택 과세특례 (세율 ${UNSOLD_98_FLAT_RATE_LABEL})`,
};

const HYBRID_KINDS: ReadonlyArray<string> = [
  "unsold_98_7", "unsold_99_2", "unsold_98_3", "unsold_98_5", "unsold_98_6",
  "unsold_98_2", "unsold_98_4", "unsold_98",
];

/**
 * 농어촌특별세 비과세 **사유**는 조문마다 다르다 (결과탭 코드리뷰 #032).
 *
 * 종전에는 `ruralSurtaxExempt` 플래그 하나만 보고 전부 「농어촌특별세법 시행령 §4⑦1호」라고
 * 적었다. 그런데 그 호의 열거(실측)는 「… 제95조의2, **제98조의3, 제98조의5**, 제99조의9 …」라
 * **제98조·제98조의2가 없다**. 엔진은 사유를 나눠 주석에 적고 있었다 —
 * `unsold-98-3.ts:228`·`unsold-98-5.ts:173` 「농특세령 §4⑦1호」 / `p4.ts:121`·`p5.ts:169` 「감면세액 부재」.
 *
 * - §98의3·§98의5 → 그 호에 **열거**돼 비과세
 * - §98의2 → 효과가 「장특 표2 + 기본세율」 특칙이라 **감면세액 자체가 없다** ⇒ §5①1호 과세표준 0
 * - §98 → 「세율 20% 단일」은 농어촌특별세법 §2①이 정의한 「감면」(1호 세액감면 등 / 2호 열거된
 *   특례세율)에 **해당하지 않는다** ⇒ 과세표준이 성립하지 않는다
 */
const RURAL_EXEMPT_NOTE: Partial<Record<Detail["kind"], string>> = {
  unsold_98_3: "농어촌특별세 비과세 (농어촌특별세법 시행령 §4⑦1호 열거)",
  unsold_98_5: "농어촌특별세 비과세 (농어촌특별세법 시행령 §4⑦1호 열거)",
  unsold_98_2:
    "감면세액이 없어 농어촌특별세 과세표준이 발생하지 않습니다 (농어촌특별세법 §5①1호)",
  unsold_98:
    "양도소득세 세율 특례라 농어촌특별세법 §2①의 「감면」에 해당하지 않아 과세표준(§5①1호 감면세액)이 발생하지 않습니다",
  // 나머지 유형(§99·§98의8·§98의7·§99의2·§98의6·§98의4)은 농어촌특별세법 §4·같은 법 시행령 §4의 비과세 열거에
  // 없다(2026-11-05 현행 본문 실측) — `ruralSurtaxExempt`가 false라 이 블록이 렌더되지 않으므로 값을 두지 않는다.
  // 종전에는 「농어촌특별세 비과세」를 채워 두어 법령과 반대인 문구가 남아 있었다(NH-79).
};

/**
 * 다주택 중과 배제 근거 **호**도 조문마다 다르다 (결과탭 코드리뷰 #033).
 *
 * 실측 소득세법 시행령 §167의3①:
 * - **3호**: 「조특법 제97조ㆍ제97조의2 및 **제98조**에 따라 양도소득세가 감면되는 임대주택으로서
 *   **5년 이상 임대한 국민주택**」 ← §98은 여기다. 추가 요건이 붙는다.
 * - **5호**: 「제77조, **제98조의2**, 제98조의3, 제98조의5부터 제98조의8까지, 제99조, 제99조의2
 *   및 제99조의3」 ← §98은 **없다**.
 * `unsold-hybrid-p5.ts` 헤더가 이미 「중과 배제 근거 = 소령 §167의3①**3호** … 5호 아님」이라고
 * 적어 뒀다 — 엔진은 알고 있었고 카드만 5호로 찍었다.
 *
 * §98의4(비거주자 10%)는 5호에 열거되지 않아 중과가 **정상 적용**된다.
 */
/**
 * 세대 구성별 근거(US-85) — 배제 단계(STEP 0.45)가 정한 조문을 `surchargeExclusionBasis`로 받아 그대로 적는다.
 * 받지 못하면(합산·겸용 경로 등) 세대 구성을 모르므로 정의 조항만 적고 세대 구성별 준용 조항을 안내한다.
 */
function surchargeBasisText(kind: Detail["kind"], basis: string | undefined): string {
  if (basis) return basis;
  const def = kind === "unsold_98" ? MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS : MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS;
  return `${def} — 세대 구성에 따라 같은 시행령 §167의10①2호(2주택)·§167의11①2호(주택·권리 각 1)·§167의4③2호(합 3 이상)가 준용`;
}
function surchargeNote(kind: Detail["kind"], basis: string | undefined): string {
  const b = surchargeBasisText(kind, basis);
  if (kind === "unsold_98") return ` · 5년 이상 임대한 국민주택이면 다주택 중과세율이 적용되지 않습니다 (${b})`;
  if (kind === "unsold_98_4") return " · 다주택 중과 배제 대상이 아닙니다 (소득세법 시행령 §167의3①5호 비열거)";
  return ` · 본 감면 주택 양도 시 다주택 중과세율은 적용되지 않습니다 (${b})`;
}

/** §98의6 2호·§98의8 — 엔진이 센 인정 임대기간(echo 표시 전용) */
function Unsold986RentalPeriodLine({ echo, testId = "unsold986-rental-period" }: { echo?: Unsold986RentalPeriodEcho; testId?: string }) {
  if (!echo) return null;
  return (
    <p className="text-caption text-foreground" data-testid={testId}>
      임대기간 {echo.rentalMonths}개월(기산일 {echo.basisDate}
      {echo.vacancyMonths > 0 ? `, 공실 ${echo.vacancyMonths}개월 제외` : ""}
      {echo.inheritedMonths > 0 ? `, 피상속인 ${echo.inheritedMonths}개월 합산` : ""})
    </p>
  );
}

export function IncomeDeductionDetailCard({ kind, result, calculatedTax, aggregateApplied, surchargeExclusionBasis, ruralSurtaxBasis, aggregatedContext = false, excludedByOverlap = false }: Props) {
  const title = TITLES[kind];
  // P2·P3 하이브리드 — 5년 내 양도 = 세액감면 경로 (소득금액 차감 아님)
  const isHybrid = HYBRID_KINDS.includes(kind);
  const isTaxAmountMode = isHybrid && (result as UnsoldHybridResult).effectCategory === "tax_amount";
  /** 합산 경로의 세액감면 — 이 카드의 감면세액·농특세는 자산 단독 값이라 실제 적용액이 아니다(R-c07-02). */
  const aggregatedTaxAmount = aggregatedContext && isTaxAmountMode;
  /** §127⑦로 진 세액감면 후보 — 감면세액 줄·산출근거를 배제 문구로 바꾼다(§77 계열 카드와 같은 규약). */
  const excludedTaxAmount = excludedByOverlap && isTaxAmountMode;
  // §98의2 특칙 전용 (감면세액 없음) / §98의4 중과 배제 비대상 (소령 §167의3①5호 비열거)
  const hybridEffect = isHybrid ? (result as UnsoldHybridResult).effectCategory : undefined;
  const isSpecialOnly = hybridEffect === "lthd_rate_special" || hybridEffect === "flat_rate_20";
  /** §99의2 감면대상기존주택 — 배율 초과 토지를 뺀 §90① 산식 */
  const reductionFormula = isHybrid ? (result as UnsoldHybridResult).reductionFormula : undefined;
  const isRuralExempt = isHybrid && (result as UnsoldHybridResult).ruralSurtaxExempt;
  const hybridRatePct = isHybrid
    ? Math.round((result as UnsoldHybridResult).taxReductionRate * 100)
    : 100;
  if (!result.isEligible) {
    return (
      <ToneCard tone="rose" className="p-4" bodyClassName="space-y-3">
        <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">{title} — 적용 불가</p>
        {result.ineligibleReasons.length > 0 && (
          <div className="rounded border border-rose-200 bg-white/70 dark:border-rose-800/40 dark:bg-rose-950/40 p-2.5 space-y-1">
            <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">적용 불가 사유</p>
            <ul className="text-xs text-rose-900 dark:text-rose-200 space-y-0.5 pl-4 list-disc">
              {result.ineligibleReasons.map((r, i) => (
                <li key={i}>{r.message}</li>
              ))}
            </ul>
          </div>
        )}
        {kind === "unsold_98_6" && <Unsold986RentalPeriodLine echo={(result as UnsoldHybridResult).rentalPeriodEcho} />}
        {kind === "unsold_98_8" && <Unsold986RentalPeriodLine testId="unsold988-rental-period" echo={(result as Unsold988Result).rentalPeriodEcho} />}
        {/* §99 확인 필요 고지 — 「모름」으로 고급주택 처리(NH-02) */}
        {kind === "new_99" && <ReductionDetailWarnings detail={result as New99Result} />}
        <p className="text-caption text-rose-700 dark:text-rose-400">근거 조문: {result.legalBasis}</p>
      </ToneCard>
    );
  }

  return (
    <ToneCard tone="emerald" className="p-4" bodyClassName="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">{title}</p>
        <span className={cn("text-xs rounded-full px-2 py-0.5 font-medium", TONE.emerald.chip)}>
          {isSpecialOnly
            ? hybridEffect === "flat_rate_20"
              ? `세율 ${UNSOLD_98_FLAT_RATE_LABEL} 특례 적용`
              : (result as UnsoldHybridResult).lthd982Echo
                ? unsold982OutcomeLabel((result as UnsoldHybridResult).lthd982Echo!.outcome)
                : "특칙 적용 — 장특 표2·기본세율"
            : kind === "unsold_98_4"
              ? "10% 세액감면 (5년 구분 없음)"
              : result.isWithin5Years
                ? isTaxAmountMode
                  ? `취득 후 5년 이내 — ${hybridRatePct}% 세액감면`
                  : "취득 후 5년 이내 양도"
                : "취득 후 5년 경과 양도"}
        </span>
        {kind === "new_99" && (result as New99Result).redevelopedVariantApplied && (
          <span className={cn("text-xs rounded-full px-2 py-0.5 font-medium", TONE.violet.chip)}>
            재개발·재건축 신축주택 안분
          </span>
        )}
      </div>

      <div className="rounded border border-emerald-200 bg-white/70 dark:border-emerald-800/40 dark:bg-emerald-950/40 p-2.5 space-y-1.5">
        {result.formulaSteps.map((s, i) => (
          <div key={i} className="text-xs">
            <span className="font-medium text-emerald-900 dark:text-emerald-200">{s.label}</span>
            {s.formula && (
              <p className="text-caption text-emerald-800 dark:text-emerald-300/80 mt-0.5">{<FormulaText value={s.formula} />}</p>
            )}
          </div>
        ))}
        {!isSpecialOnly && !aggregatedTaxAmount && !excludedTaxAmount && (
          <div className="border-t border-emerald-200 dark:border-emerald-800/40 pt-1.5 flex items-baseline justify-between">
            <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {isTaxAmountMode ? (reductionFormula ? "감면세액 (배율 초과 토지 제외)" : `감면세액 (산출세액의 ${hybridRatePct}%)`) : "과세대상소득금액에서 차감한 양도소득금액"}
            </span>
            <span className="text-sm font-bold text-emerald-900 dark:text-emerald-100 font-mono tabular-nums">
              {isTaxAmountMode
                ? (result as UnsoldHybridResult).reductionAmount.toLocaleString("ko-KR")
                : (aggregateApplied ?? result.reducibleTransferIncome).toLocaleString("ko-KR")}
            </span>
          </div>
        )}
        {!isSpecialOnly && !isTaxAmountMode && (
          <AggregateAppliedNote single={result.reducibleTransferIncome} applied={aggregateApplied} />
        )}
      </div>

      {/* 5년 내 세액감면 경로 — 산출근거 (D-5). 소득금액차감 경로는 위 formulaSteps가 담당한다. */}
      {isTaxAmountMode && (
        <div className="rounded border border-emerald-200 bg-white/70 dark:border-emerald-800/40 dark:bg-emerald-950/40 p-2.5 space-y-1.5">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">감면세액 산출근거</p>
          {excludedTaxAmount ? (
            <p data-testid="hybrid-overlap-excluded" className="text-caption text-muted-foreground">
              감면세액 — 조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
            </p>
          ) : aggregatedTaxAmount ? (
            <p data-testid="hybrid-aggregate-reduction" className="text-caption text-muted-foreground">
              감면세액은 여러 건을 합산한 산출세액으로 다시 계산해 확정합니다 — 합산 결과의 감면세액 참조
            </p>
          ) : reductionFormula ? (
            <>
              <p className="text-caption text-muted-foreground">산출세액에 감면소득이 과세표준에서 차지하는 비율을 곱한 금액입니다 (소득세법 §90①)</p>
              <p data-testid="hybrid-excluded-land-formula" className="text-xs font-mono tabular-nums font-semibold text-emerald-900 dark:text-emerald-200"><FormulaText value={reductionFormula} /></p>
            </>
          ) : (
            <>
              <p className="text-caption text-muted-foreground">감면세액 = 산출세액 × 감면율</p>
              <p className="text-xs font-mono tabular-nums font-semibold text-emerald-900 dark:text-emerald-200">
                {calculatedTax.toLocaleString("ko-KR")} × {hybridRatePct}% ={" "}
                {(result as UnsoldHybridResult).reductionAmount.toLocaleString("ko-KR")}
              </p>
            </>
          )}
        </div>
      )}

      {aggregatedTaxAmount && result.ruralSurtax > 0 && (
        <div data-testid="hybrid-aggregate-rural" className={cn("rounded-md border px-3 py-2", TONE.sky.card)}>
          <p className="text-caption text-sky-900 dark:text-sky-300">
            농어촌특별세는 합산 결과에서 확정한 감면세액 × 20%로 산정합니다({TRANSFER.RURAL_SURTAX_REDUCTION}).
          </p>
        </div>
      )}
      {!aggregatedTaxAmount && aggregateApplied !== undefined && result.ruralSurtax > 0 && <AggregateRuralSurtaxNote basis={ruralSurtaxBasis} />}
      {!aggregatedTaxAmount && aggregateApplied === undefined && result.ruralSurtax > 0 && (
        <div className={cn("rounded-md border px-3 py-2", TONE.sky.card)}>
          <p className="text-caption text-sky-900 dark:text-sky-300">
            농어촌특별세: 감면세액 {result.taxReductionForRuralSurtax.toLocaleString("ko-KR")} × 20% ={" "}
            {result.ruralSurtax.toLocaleString("ko-KR")} ({isTaxAmountMode ? TRANSFER.RURAL_SURTAX_REDUCTION : (ruralSurtaxBasis ?? TRANSFER.RURAL_SURTAX_DEDUCTION)} — 총 납부세액에 합산)
          </p>
        </div>
      )}
      {isRuralExempt && RURAL_EXEMPT_NOTE[kind] && (
        <div className={cn("rounded-md border px-3 py-2", TONE.sky.card)}>
          <p className="text-caption text-sky-900 dark:text-sky-300">{RURAL_EXEMPT_NOTE[kind]}</p>
        </div>
      )}

      {kind === "unsold_98_6" && <Unsold986RentalPeriodLine echo={(result as UnsoldHybridResult).rentalPeriodEcho} />}
        {kind === "unsold_98_8" && <Unsold986RentalPeriodLine testId="unsold988-rental-period" echo={(result as Unsold988Result).rentalPeriodEcho} />}
      {/* 「확인 필요」 고지 — §99는 2015.12.31. 이전 양도 종전 규정(NH-49) 등, 하이브리드·§98의8은 기준시가 안분 분모 ≤ 0·§98의3 과밀 독법.
          결과 타입 모두 `warnings?: string[]`이라 한 렌더러가 읽는다. 고지가 없으면 아무것도 그리지 않는다. */}
      <ReductionDetailWarnings detail={result} />

      <p className="text-caption text-emerald-700 dark:text-emerald-400">
        근거 조문: {result.legalBasis}
        {surchargeNote(kind, surchargeExclusionBasis)}
      </p>
    </ToneCard>
  );
}

/**
 * 함께 양도·다건 — 합산 엔진 적용액이 단건 산식 값과 다르면 그 이유를 한 줄로 적는다(NH-64).
 * 받은 양도차손 중 감면소득 몫은 감면소득금액에서 뺀다(소득세법 시행령 §167의2②). 같으면 아무것도 그리지 않는다.
 */
export function AggregateAppliedNote({ single, applied }: { single: number; applied: number | undefined }) {
  if (applied === undefined || applied === single) return null;
  return (
    <p data-testid="income-deduction-aggregate-applied" className="text-caption text-muted-foreground">
      위 산식 값 {single.toLocaleString("ko-KR")}에서 함께 양도한 다른 자산의 양도차손 중 감면소득 몫을 뺀 금액입니다({TRANSFER.LOSS_OFFSET}).
    </p>
  );
}

/** 함께 양도·다건 — 농어촌특별세는 자산별 단건 값이 아니라 합산 과세 내역에서 감면 전·후 산출세액 차이로 정한다(NH-64). */
export function AggregateRuralSurtaxNote({ basis }: { basis?: string } = {}) {
  return (
    <div data-testid="income-deduction-aggregate-rural" className={cn("rounded-md border px-3 py-2", TONE.sky.card)}>
      <p className="text-caption text-sky-900 dark:text-sky-300">
        농어촌특별세는 합산 과세 내역에서 함께 양도 전체의 감면 전·후 산출세액 차이로 산정합니다({basis ?? TRANSFER.RURAL_SURTAX_DEDUCTION}).
      </p>
    </div>
  );
}
