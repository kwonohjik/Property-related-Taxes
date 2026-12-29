"use client";

/**
 * ④ 1세대1주택 비과세 **판정 결과** (P4-2b-2)
 *
 * UI 설계 §3.4. 계획서 G-3(조건부·기한) · Q-4(기한은 날짜로).
 *
 * ## 🔑 이 화면은 **세액을 말하지 않는다**
 *
 * 판정까지가 전부다. 산식·세율·공제는 계산기의 몫이고, 여기서 흉내 내면 두 화면이 다른 답을 낸다.
 *
 * ## 🔑 날짜를 **다시 계산하지 않는다**
 *
 * `pending[].deadline`은 **엔진이 낸 값**을 그대로 포맷만 해서 보여준다. UI가 역산하면
 * dual truth가 된다(`feedback_aggregate_display_rederives_engine_value`).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { JUDGMENT_HOUSING_SCOPE_HINT } from "@/lib/calc/judgment-scope-hints";
import { CtaButton } from "@/components/calc/shared/WizardNav";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { RentalCancellationWindowNote } from "@/components/calc/results/transfer/RentalCancellationWindowNote";
import { RentalSuccessionEchoNote } from "@/components/calc/results/transfer/RentalSuccessionEchoNote";
import { OneHouseRequirementReviewCard } from "@/components/calc/results/OneHouseRequirementReviewCard";
import { OneHouseContestedIssuesCard } from "@/components/calc/results/OneHouseContestedIssuesCard";
import { DisclaimerBanner, JUDGMENT_DISCLAIMER } from "@/components/calc/shared/DisclaimerBanner";
import { JudgmentHandoffNotes } from "./JudgmentHandoffNotes";
import { CalculationWarningsCard } from "@/components/calc/results/shared/CalculationWarningsCard";
import { OneHousePendingCard, OneHouseUndeterminedCard, type PendingItem } from "@/components/calc/results/OneHouseJudgmentFollowUpCards";
import type { OneHouseExemptionResponse } from "@/app/api/calc/one-house-exemption/route";
import { oneHouseVerdictOf } from "@/lib/calc/one-house-judgment-verdict";
import { resolveHighValueHouseThreshold } from "@/lib/tax-engine/one-house/threshold";
import { formatHighValueThresholdLabel } from "@/lib/tax-engine/one-house/threshold";
import { resolveOneRightHighValueThreshold } from "@/lib/tax-engine/data/one-right-high-value-era";
import { oneRightClauseNaYears } from "@/lib/tax-engine/data/one-right-requirement-era";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { RENTAL_155_22_EXCEPTIONS_LONG } from "@/lib/calc/rental-155-22-exceptions";
import { DEMOLISHED_BEFORE_BALANCE_UNMET_ID } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { USAGE_CHANGED_BEFORE_BALANCE_UNMET_ID } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { countExclusionHouseRef, type HouseRefRow } from "@/components/calc/results/transfer/count-exclusion-house-ref";


/**
 * 「보유 주택 N (취득일) — 」 — 명세 항목이 **어느 주택**인지(판정 메뉴 명부 행).
 *
 * 🔑 번호는 **화면 명부 순번**(`form.houses` idx+1)이다 — 폼 명부를 받으면 계산기 형제와 같은 leaf
 *    (`countExclusionHouseRef`)로 매긴다. 엔진의 `houseNo`는 양도일 당일·이후 행을 거른 **엔진 명부** 순번이라
 *    걸러진 행이 앞에 있으면 화면 No.와 어긋난다(D2 — 재검증 S03-8).
 * 폼이 없는 화면(이력 상세)은 엔진이 결과에 실은 값으로 후퇴한다(`buildOneHouseCountBreakdown`). 행을 모르면 비운다.
 */
function houseRef(
  x: { houseId?: string; houseNo?: number; houseAcquisitionDate?: string },
  houses: readonly HouseRefRow[] | undefined,
): string {
  const fromForm = countExclusionHouseRef(houses, x.houseId);
  if (fromForm) return `${fromForm} — `;
  if (!x.houseNo) return "";
  return `보유 주택 ${x.houseNo}${x.houseAcquisitionDate ? ` (${x.houseAcquisitionDate} 취득)` : ""} — `;
}

type Props = {
  result: OneHouseExemptionResponse;
  /**
   * 「이 결과로 세액 계산」 (P5-a). 없으면 그 카드를 **렌더하지 않는다** — 이력 상세처럼
   * 마법사 폼이 살아 있지 않은 화면에서는 넘길 사실이 없다.
   *
   * 🔑 이 뷰는 `result`만 받는다 — 전달할 **사실**은 폼에 있고 그것을 아는 것은 오케스트레이터다.
   *    여기서 store를 직접 읽으면 판정 화면이 폼 store에 묶여 이력 상세에서 재사용할 수 없다.
   */
  onCalculateTax?: () => void;
  /**
   * 양도(예정)일 — 부분 비과세 배지의 고가주택 기준금액(6억·9억·12억)을 고르는 데만 쓴다(OH-54).
   * 기준금액은 엔진과 같은 단일 소스 `resolveHighValueHouseThreshold`로 구한다.
   */
  transferDate?: string;
  /**
   * 폼의 「보유 주택」 명부(판정 메뉴 ③) — 「보유 주택 N」을 **화면 명부 순번**으로 매기는 데만 쓴다.
   * 없으면(이력 상세) 엔진이 결과에 실은 순번으로 후퇴한다.
   */
  houses?: readonly HouseRefRow[];
  /** 계산기에서 더 넣어야 계산되는 값(`handoffRemainingInputs` — 오케스트레이터가 폼으로 구한다). 없으면 두 갈래 요약 문장. */
  remainingInputs?: readonly string[];
};

export function OneHouseJudgmentResultView({ result, onCalculateTax, transferDate, houses, remainingInputs }: Props) {
  const {
    judgment,
    houseCount,
    rentalHousingException: rental,
    oneRightExemption: oneRight,
    inheritedPeriodConsolidation: inherited,
    contestedIssues,
  } = result;
  /**
   * 🔑 배지 술어는 **이력 카드와 공유**한다(P4-2b-3). 여기서만 따지면 결과 화면은 「조건부」인데
   *    이력 목록은 「과세」인 상태가 조용히 생긴다.
   */
  const transferAt = toOptionalDate(transferDate);
  /**
   * 입주권 양도면 §89①4호의 기준금액이다(E-3) — 주택 축(`resolveHighValueHouseThreshold`)과 연혁 경계가
   * 다르다. 엔진이 실어 준 값을 우선하고, 그 필드가 없는 옛 이력이면 같은 leaf로 다시 구한다.
   */
  const oneRightThreshold = oneRight
    ? (oneRight.highValueThreshold ?? (transferAt ? resolveOneRightHighValueThreshold(transferAt) : undefined))
    : undefined;
  /** 나목 기한(년) — 양도일 연혁 1·2·3년(E-3 후속). 양도일을 모르면 현행 3년 문구. */
  const oneRightNaYears =
    oneRight?.naYears ?? (transferAt ? oneRightClauseNaYears(transferAt) : null) ?? 3;
  const verdict = oneHouseVerdictOf(
    judgment,
    oneRight ? oneRightThreshold : transferAt ? resolveHighValueHouseThreshold(transferAt) : undefined,
    contestedIssues,
    rental,
  );
  const pending = judgment.pending as unknown as PendingItem[];

  /**
   * 🔑 섹션 번호는 **렌더되는 것만 세어** 순번을 매긴다.
   *    고정 번호를 박으면 조건부·판정보류가 없는 흔한 경우에 화면이 「1 · 2 · 5」로 건너뛴다
   *    (브라우저 확인에서 실제로 그렇게 보였다).
   */
  let sectionNo = 0;
  const nextNo = () => String(++sectionNo);

  return (
    <div className="space-y-6" data-testid="one-house-judgment-result">
      {/* ── 판정 배지 ── */}
      <ToneCard tone={verdict.tone} title="판정 결과">
        <p className="text-2xl font-bold" data-testid="one-house-verdict">
          {verdict.label}
        </p>
        <p className="text-sm leading-relaxed">{verdict.detail}</p>
        {judgment.exemptReason && (
          <p className="text-sm text-muted-foreground">{judgment.exemptReason}</p>
        )}
        {/* 판정 기준일 — 지난 기한을 안내하지 않는 기준. 이력 상세는 저장 당시 판정이라 이 날짜가 필요하다. 구 이력엔 없다. */}
        {result.judgmentBaseDate && (
          <p className="text-caption text-muted-foreground" data-testid="one-house-judgment-base-date">
            판정 기준일 <span className="font-mono tabular-nums">{result.judgmentBaseDate}</span>
          </p>
        )}
      </ToneCard>

      {/* ── 해석이 갈리는 쟁점 (P4) — 배지가 「해석이 갈림」이면 이 카드를 가리키므로 바로 아래에 둔다 ── */}
      {contestedIssues && contestedIssues.length > 0 && (
        <OneHouseContestedIssuesCard issues={contestedIssues} sectionNum={nextNo()} />
      )}

      {/* ── 주택 수 산정 ── */}
      <ToneCard tone="sky" sectionNum={nextNo()} title="주택 수 산정">
        <p className="text-sm">
          세대 보유 주택 <b>{houseCount.total}채</b> 중 비과세 판정에 세는 주택은{" "}
          <b data-testid="one-house-counted">{houseCount.countedForExemption}채</b>입니다.
        </p>
        {houseCount.excluded.length > 0 && (
          <ul className="ml-4 list-disc space-y-1 text-sm">
            {houseCount.excluded.map((e, i) => (
              <li key={i}>
                <span data-testid="one-house-count-excluded">
                  {houseRef(e, houses)}
                  {e.label}
                </span>
                <span className="ml-2">
                  <LawArticleModal legalBasis={e.legalBasis} />
                </span>
                {/* §99의4 적용 한도 echo·「확인 필요」(엔진 문장 그대로) */}
                {e.notes && e.notes.length > 0 && (
                  <ul className="ml-4 list-[circle] space-y-0.5 text-caption text-muted-foreground" data-testid="one-house-count-excluded-notes">
                    {e.notes.map((n, j) => (
                      <li key={j}>{n}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        {/*
          선언했으나 요건 미달로 빼지 않은 조특법 §99의4·§98의9 (OH-28)·보유 감면주택 — 성공 목록만 보여 주면
          「왜 주택 수가 그대로인가」가 사라진다. 사유는 엔진 평가기의 문장 그대로다.
        */}
        {houseCount.notApplied?.map((n, i) => (
          <div key={`na-${i}`} className="space-y-1" data-testid="one-house-count-not-applied">
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
              {houseRef(n, houses)}
              {n.label}
              <span className="ml-2">
                <LawArticleModal legalBasis={n.legalBasis} />
              </span>
            </p>
            <ul className="ml-4 list-disc space-y-1 text-sm">
              {n.reasons.map((r, j) => (
                <li key={j}>{r}</li>
              ))}
            </ul>
          </div>
        ))}
      </ToneCard>

      {/*
        ── 비과세 요건 순차 검토 (2026-09-29) ──
        🔑 주택 수 산정 다음 — 로직 순서 = 표시 순서. 엔진이 §155① 일시적 2주택·1주택 단독 판정에만 싣는다.
      */}
      {judgment.requirementReview && (
        <OneHouseRequirementReviewCard review={judgment.requirementReview} sectionNum={nextNo()} />
      )}

      {/*
        ── §154⑧3호 동일세대 상속 통산 (OH-18) ──
        🔑 선언한 경우에만 렌더한다. 날짜·개월은 route가 엔진 정본으로 낸 값이다(역산 금지).
      */}
      {inherited && (
        <ToneCard tone="violet" sectionNum={nextNo()} title="상속주택 보유·거주기간 통산">
          <p className="text-sm" data-testid="one-house-inherited-consolidation">
            상속개시 당시 피상속인과 동일세대였으므로 보유기간은 <b>{inherited.holdingStartDate}</b>부터
            세고, 거주기간은 상속개시 전 동일세대 거주분을 더해 <b>{inherited.residenceMonths}개월</b>로
            봅니다.
            <span className="ml-2">
              <LawArticleModal legalBasis="소득세법 시행령 §154⑧" label="영 §154⑧3호" />
            </span>
          </p>
        </ToneCard>
      )}

      {/*
        ── §154⑤ 단서 최종 1주택 재기산 (OH-22) ──
        🔑 처분 이력을 입력한 경우에만 엔진이 싣는다(미답은 판정 보류 칸). 문장은 엔진 leaf 그대로(역산 금지).
      */}
      {judgment.finalOneHouseRestart && (
        <ToneCard
          tone={judgment.finalOneHouseRestart.applied ? "rose" : "sky"}
          sectionNum={nextNo()}
          title="최종 1주택 보유기간 재기산"
        >
          <p className="text-sm" data-testid="one-house-final-house-restart">
            {judgment.finalOneHouseRestart.description}
            {/*
              근거 조문은 링크 없이 적는다(X2-7) — 재기산 단서는 2022.5.31.에 삭제돼 현행 §154⑤를 열면 무관한 용도변경 단서
              (2024.2.29. 개정)가 강조된다. 삭제 사실은 엔진 leaf(`legalBasis`)가 이미 말하므로 그대로 읽는다.
            */}
            <span className="ml-2 text-micro text-muted-foreground" data-testid="one-house-final-house-restart-basis">
              {judgment.finalOneHouseRestart.legalBasis}
            </span>
          </p>
        </ToneCard>
      )}

      {/*
        ── §156의2⑬ · §156의3⑩ 사후관리(추징) (G5-7) ──
        🔑 ④·§156의3③ 자기선언(특히 완성 전 양도)과 ⑤ 대체주택으로 받은 비과세는 장래 요건이 걸린 조건부다. 문장은 계산기 경고와
           같은 엔진 leaf(`article89Clause2PostManagementNotice`)가 만든 것을 그대로 읽는다(역산·복제 금지). 구 응답엔 필드가 없다.
      */}
      {(judgment.postManagementNotices ?? []).length > 0 && (
        <ToneCard tone="rose" sectionNum={nextNo()} title="사후관리(추징) 안내">
          {(judgment.postManagementNotices ?? []).map((n, i) => (
            <p key={`post-management-${i}`} className="text-sm" data-testid="one-house-post-management-notice">
              {n}
            </p>
          ))}
        </ToneCard>
      )}

      {/*
        ── §155⑳ 장기임대주택 특례 (P4-3a) ──
        🔑 **선언한 경우에만** 렌더한다. 선언하지 않은 특례를 「해당 없음」으로 나열하면
           화면이 안 쓰는 조문으로 길어지고, 읽는 사람은 그것이 판정에 영향을 줬다고 읽는다.
      */}
      {rental && (
        <ToneCard
          // 2026-11 리뷰 D-28 — B(직전거주주택보유주택 · 소령 §154⑩)는 혜택이 아니라 「기간분에 대해서만」 비과세를 적용하는 제한이다.
          //   배지(`oneHouseVerdictOf` — B + 비과세면 amber 「기간분 비과세」)와 같은 술어로 제목·톤·문구를 맞춘다.
          tone={rental.passed ? (rental.notAppliedReason || rental.scenario === "B" ? "amber" : "emerald") : "rose"}
          sectionNum={nextNo()}
          title={rental.scenario === "B" ? "직전거주주택보유주택 — 기간분 비과세" : "장기임대주택 보유자 거주주택 특례"}
        >
          <p className="text-sm font-semibold" data-testid="one-house-rental-verdict">
            {rental.passed
              ? rental.notAppliedReason
                ? "요건은 충족했으나 적용하지 않습니다"
                : rental.scenario === "B"
                  ? "직전거주주택 양도일 후의 기간분에 대해서만 1세대1주택 비과세를 적용합니다"
                  : "요건 충족"
              : rental.scenario === "B"
                ? "요건 미충족 — 기간분 한정(소령 §154⑩)을 적용하지 않습니다"
                : "요건 미충족 — 특례가 적용되지 않습니다"}
          </p>
          {/* D-60 — 최종 판정이 과세(비거주자·잔금 전 멸실 등)라 ⑳을 적용받지 않은 경우 */}
          {rental.notAppliedReason && (
            <p className="text-sm" data-testid="one-house-rental-not-applied">
              {rental.notAppliedReason}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {rental.scenario === "A"
              ? "거주주택을 양도하고 임대주택은 계속 보유하는 경우입니다."
              : "임대주택을 거주주택으로 전환한 뒤 양도하는 경우입니다."}
          </p>
          {!rental.passed && (
            <ul className="ml-4 list-disc space-y-1 text-sm">
              {rental.residenceFailReasons.map((r, i) => (
                <li key={`res-${i}`}>{r}</li>
              ))}
              {/* D12 — 세대 구성 불성립(3중첩 등). 구 응답엔 필드가 없다. */}
              {rental.compositionFailReason && (
                <li data-testid="one-house-rental-composition">{rental.compositionFailReason}</li>
              )}
              {rental.unitFailReasons.map((u, i) => (
                <li key={`unit-${i}`}>
                  임대주택 {u.unitIndex + 1}호 — {u.message}
                </li>
              ))}
            </ul>
          )}
          {/* F-1 Q-3 — 불성립이어도 명부의 임대주택을 센 판정이 다른 특례(일시적 2주택 등)로 비과세를 냈다(엔진이 거두지 않은 경우만). */}
          {!rental.passed && (judgment.isExempt || judgment.isPartialExempt) && (
            <p className="text-sm" data-testid="one-house-rental-other-exemption">
              임대주택을 세대 주택 수에 넣어 판정했고, 적용한 비과세는 <b>「{judgment.exemptReason ?? "1세대1주택 비과세"}」</b>입니다.
            </p>
          )}
          {/* §155㉑로 통과한 호 — ㉒ 사후 추징 대상임을 반드시 알린다(충족이라고 끝이 아니다). */}
          {rental.periodPendingUnitIndexes.length > 0 && (
            <p className="text-sm" data-testid="one-house-rental-period-pending">
              임대주택{" "}
              <b>
                {rental.periodPendingUnitIndexes.map((i) => `${i + 1}호`).join("·")}
              </b>
              는 의무임대기간을 채우기 전이라 <b>소득세법 시행령 §155㉑</b>로 통과했습니다. 이후
              요건을 충족하지 못하면 <b>§155㉒</b>에 따라 차액을 신고·납부해야 합니다.{" "}
              <span data-testid="one-house-rental-155-22-exceptions">{RENTAL_155_22_EXCEPTIONS_LONG}</span>
            </p>
          )}
          {/* I-4 — §155㉓ 최초 말소일부터 5년 기한(엔진 echo). 구 응답엔 필드가 없다. */}
          <RentalCancellationWindowNote window={rental.cancellationWindow} />
          {/* G-3·G-5 임대사업 승계 echo(Q-6) — 승계를 입력한 호만. 구 응답엔 필드가 없다. */}
          <RentalSuccessionEchoNote items={rental.unitSuccessions} />
          {/* OH-40·§7-5 — 판정 보류·확인 필요 고지(결론은 그대로). 구 응답엔 필드가 없을 수 있다. */}
          {(rental.notices ?? []).map((n, i) => (
            <p key={`notice-${i}`} className="text-sm" data-testid="one-house-rental-notice">
              {n}
            </p>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            <LawArticleModal legalBasis={rental.legalBasis} />
          </div>
          {rental.scenario === "B" && (
            <p className="text-xs text-muted-foreground">
              과세되는 범위(소령 §161① 안분)는 <b>세액 계산</b>에서 다룹니다.
            </p>
          )}
        </ToneCard>
      )}

      {/*
        ── §89①4호 1세대1입주권 (P4-3b) ──
        🔑 **입주권을 양도할 때만** 렌더한다. 주택 양도에는 물을 일이 아닌 조문이다.
      */}
      {oneRight && (
        <ToneCard
          tone={oneRight.clause ? "emerald" : "rose"}
          sectionNum={nextNo()}
          title="1세대1입주권 비과세 (§89①4호)"
        >
          <p className="text-sm font-semibold" data-testid="one-house-one-right-verdict">
            {oneRight.clause === "ga"
              ? "가목 성립 — 다른 주택·분양권을 보유하지 않습니다"
              : oneRight.clause === "na"
                ? `나목 성립 — 1주택 취득일부터 ${oneRightNaYears}년 이내 양도입니다`
                : "요건 미충족 — 비과세가 적용되지 않습니다"}
          </p>
          {oneRight.marriageMergeNotice && (
            <p className="text-sm" data-testid="one-house-one-right-marriage-merge">
              {oneRight.marriageMergeNotice}
            </p>
          )}
          {oneRight.isPartialExempt && (
            <p className="text-sm">
              양도가액이 {oneRightThreshold !== undefined ? `${formatHighValueThresholdLabel(oneRightThreshold)}원` : "고가 기준금액"}을
              초과하므로 <b>초과분만 과세</b>됩니다 (각 목 외의 부분 단서 · §95③).
            </p>
          )}
          {oneRight.thresholdNotice && (
            <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="one-house-one-right-threshold-notice">
              {oneRight.thresholdNotice}
            </p>
          )}
          {oneRight.requirementNotices?.map((n, i) => (
            <p key={i} className="text-xs text-amber-800 dark:text-amber-200" data-testid="one-house-one-right-requirement-notice">
              {n}
            </p>
          ))}
          {oneRight.reasons.length > 0 && (
            <ul className="ml-4 list-disc space-y-1 text-sm">
              {oneRight.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <LawArticleModal legalBasis={oneRight.legalBasis} />
          </div>
        </ToneCard>
      )}

      {/* ── 적용된 특례 ── */}
      {(judgment.appliedExceptions.length > 0 || judgment.article89ExceptionApplied) && (
        <ToneCard tone="emerald" sectionNum={nextNo()} title="적용된 특례">
          <ul className="ml-4 list-disc space-y-1 text-sm">
            {judgment.appliedExceptions.map((e) => (
              <li key={e.id}>
                {e.label}
                <span className="ml-2">
                  <LawArticleModal legalBasis={e.legalBasis} />
                </span>
              </li>
            ))}
            {/* §89② 예외(§156의2·§156의3)로 받은 비과세 — 본체 특례만 보이면 권리가 있는 세대가 기댄 조문이 사라진다. 엔진 echo를 그대로 읽는다. */}
            {judgment.article89ExceptionApplied && (
              <li data-testid="one-house-applied-89-2-exception">
                {judgment.article89ExceptionApplied.label}
                {judgment.article89ExceptionApplied.legalBasis.map((b) => (
                  <span key={b} className="ml-2">
                    <LawArticleModal legalBasis={b} />
                  </span>
                ))}
              </li>
            )}
          </ul>
        </ToneCard>
      )}

      {/*
        ── 양도일 조정 안내 (G-3) ──
        🔑 배지가 아니다(Q-1=B, 2026-09-29) — 입력한 양도(예정)일로는 과세이고, 이 카드는 「날짜를 바꾸면」의
           안내다. 판정 기준일 전에 지난 「이 날까지 양도」 기한은 엔진이 이미 뺐다(이룰 수 없는 조건).
      */}
      {pending.length > 0 && <OneHousePendingCard pending={pending} sectionNum={nextNo()} />}

      {/*
        ── 적용되지 않은 특례 ──
        🔑 「선언했으나」라고 쓰지 않는다 — 일시적 2주택은 사용자가 선언하지 않고 명부에서 도출된다.
        🔑 「양도일 조정 안내」(amber)와 **다른 것**이다. 저쪽은 「이 날까지 하면 비과세」이고 여기는
           「이 입력으로는 적용되지 않았다」다. 이룰 수 있는 기한은 `pending`이 날짜와 함께 안내하므로
           엔진이 여기에 담지 않는다 — 두 카드가 같은 사실을 말하지 않는다. 판정 기준일 전에 기한이 이미 지난
           조건만 「기한 경과」 사유로 여기 실린다(S07-3).
        🔑 §155⑳ 임대주택 미충족 카드와 **같은 톤(rose)·같은 모양**을 쓴다.
      */}
      {judgment.unmetExceptions.length > 0 && (
        <ToneCard
          tone="rose"
          sectionNum={nextNo()}
          title="적용되지 않은 특례"
        >
          <p className="text-sm text-muted-foreground">
            입력한 특례와 보유 주택 목록에서 찾은 특례가 아래 사유로 요건을 충족하지 않아 판정에 반영되지 않았습니다.
          </p>
          <ul className="space-y-3">
            {judgment.unmetExceptions.map((u) => (
              <li key={u.id} className="text-sm" data-testid={`one-house-unmet-${u.id}`}>
                <p className="font-semibold">{u.label} — 요건 미충족</p>
                <ul className="ml-4 list-disc space-y-1">
                  {u.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <span className="mt-1 inline-block">
                  <LawArticleModal legalBasis={u.legalBasis} />
                </span>
              </li>
            ))}
          </ul>
        </ToneCard>
      )}

      {/*
        ── 판정 보류 · 확인 필요 ──
        🔑 이 채널에는 두 종류가 실린다 — 자료가 없어 판정하지 않은 항목과, 「모름」 원칙으로 결론을 낸 뒤 확인을 요구하는
           항목(「…로 판정했습니다(확인 필요)」). 머리 문구가 앞 종류만 말하면 뒤 종류와 모순된다(S13-13). 제목은 e2e가 잡는
           이름이라 그대로 두고 머리 문구만 두 종류를 포괄한다.
      */}
      {judgment.undetermined.length > 0 && <OneHouseUndeterminedCard undetermined={judgment.undetermined} sectionNum={nextNo()} />}

      {/* 개정 미반영 고지 — 전액 비과세가 아닐 때만 서버가 싣는다 */}
      <CalculationWarningsCard lawChangeNotices={result.lawChangeNotices} />

      {/* ── 근거 조문 ── */}
      {judgment.legalBasis.length > 0 && (
        <ToneCard tone="slate" sectionNum={nextNo()} title="근거 조문">
          <div className="flex flex-wrap gap-2">
            {judgment.legalBasis.map((b) => (
              <LawArticleModal key={b} legalBasis={b} />
            ))}
          </div>
        </ToneCard>
      )}

      {/* ── 세액 계산으로 넘기기 (P5-a) ── */}
      {onCalculateTax && (
        <ToneCard tone="emerald" sectionNum={nextNo()} title="이 결과로 세액 계산">
          <p className="text-sm leading-relaxed">
            여기서 입력한 <b>판정 사실</b>을 양도소득세 계산기로 그대로 넘깁니다. 계산기는 판정
            결과를 복사하지 않고 <b>같은 계산 방식으로 다시 판정</b>하므로, 계산기에서 양도일·양도가액을
            바꾸면 판정도 그에 맞게 바뀝니다.
          </p>
          <JudgmentHandoffNotes testIdPrefix="one-house-to-calculator" remainingInputs={remainingInputs} />
          {/* D-56 — 판정 메뉴가 다루지 않는 물건(겸용 · 배율 초과 부수토지)은 계산기에서 그 사실을 넣어야 한다. 범위는 넓히지 않는다. */}
          <p className="text-sm text-muted-foreground" data-testid="one-house-to-calculator-scope-note">
            {JUDGMENT_HOUSING_SCOPE_HINT}
          </p>
          {judgment.unmetExceptions.some((u) => u.id === DEMOLISHED_BEFORE_BALANCE_UNMET_ID) && (
            <p className="text-sm text-muted-foreground" data-testid="one-house-to-calculator-demolished-note">
              잔금청산 전 멸실 특약은 이 판정에만 반영됩니다. 계산기에서는 양도 대상이 <b>주택으로 다시 판정</b>되니,
              잔금청산일 현재 나대지로 양도하는 것으로 계산하려면 계산기에서 양도 대상을 <b>단순토지</b>로 입력하세요.
            </p>
          )}
          {judgment.unmetExceptions.some((u) => u.id === USAGE_CHANGED_BEFORE_BALANCE_UNMET_ID) && (
            <p className="text-sm text-muted-foreground" data-testid="one-house-to-calculator-usage-changed-note">
              잔금청산 전 용도변경 특약은 이 판정에만 반영됩니다. 계산기에서는 양도 대상이 <b>주택으로 다시 판정</b>되니,
              잔금청산일 현재 주택이 아닌 건물로 양도하는 것으로 계산하려면 계산기에서 양도 대상을 <b>상업용건물·오피스텔</b>로 입력하세요.
            </p>
          )}
          <CtaButton data-testid="one-house-to-calculator" onClick={onCalculateTax}>
            이 결과로 세액 계산
          </CtaButton>
        </ToneCard>
      )}

      <p className="text-xs text-muted-foreground">
        이 화면은 비과세 <b>판정</b>까지만 다룹니다. 세액은 양도소득세 계산기에서 계산하세요.
      </p>

      {/* 2026-11 리뷰 I-13 — 판정 결과에도 면책 고지(계산 결과뷰와 같은 배너 · 판정 문구) */}
      <DisclaimerBanner body={JUDGMENT_DISCLAIMER} />
    </div>
  );
}
