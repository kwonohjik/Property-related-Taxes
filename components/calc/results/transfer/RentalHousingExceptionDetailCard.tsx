"use client";

/**
 * 장기임대주택 보유자 거주주택 비과세 특례 결과 상세 카드 (소령 §155⑳)
 *
 * ⑦ 결과 카드 산식 — 한국어 풀어쓰기, 변수 약어·floor()·"원" 끝 금지.
 *
 * 표기 원칙:
 * - 변수 약어 금지: r161_1 → "§161① 안분 비율"
 * - floor() 표기 금지 (묵시 처리)
 * - 숫자 끝 "원" 표기 금지
 * - 중간 산술 결과 미표시
 * - 각 숫자 옆 변수명 라벨 표시
 */

import type { RentalHousingExceptionResult } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import { formatHighValueThresholdLabel } from "@/lib/tax-engine/one-house/threshold";
import { RentalCancellationWindowNote } from "./RentalCancellationWindowNote";
import { RentalSuccessionEchoNote } from "./RentalSuccessionEchoNote";
import { rentalHousingBasisOf } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";
import { phrpIncomeClauseOf } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";
import { rentalArticleLabel } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/display-labels";

interface Props {
  detail: RentalHousingExceptionResult;
}

function formatN(n: number): string {
  return n.toLocaleString("ko-KR");
}

/**
 * 고가주택 기준 표시 — 엔진이 양도일로 정한 값(OH-13: 2021-12-07 이전 양도 9억). 그 echo가 없는 결과는
 * 이 필드가 생기기 전 이력이고, 그때 엔진은 12억 고정으로 계산했으므로 그 값을 그대로 보인다(계산과 표시 일치).
 */
function thresholdLabel(detail: RentalHousingExceptionResult): string {
  return formatHighValueThresholdLabel(detail.formulaTrace.highValueThreshold ?? 1_200_000_000);
}

function ScenarioBadge({ id, threshold }: { id: RentalHousingExceptionResult["scenarioId"]; threshold: string }) {
  const labels: Record<string, string> = {
    "RH-A1": `거주주택 양도 (${threshold} 이하)`,
    "RH-A2": `거주주택 양도 (고가주택 ${threshold} 초과)`,
    "RH-B1": `임대→거주 전환 주택 양도 (${threshold} 이하)`,
    "RH-B2": `임대→거주 전환 주택 양도 (고가주택 ${threshold} 초과)`,
  };
  return (
    <span className="text-xs rounded-full bg-violet-100 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300 px-2 py-0.5 font-medium">
      {labels[id] ?? id}
    </span>
  );
}

export function RentalHousingExceptionDetailCard({ detail }: Props) {
  const { scenarioId, taxableGain, exemptGain, appliedTable, formulaTrace } = detail;
  const isScenarioB = scenarioId === "RH-B1" || scenarioId === "RH-B2";
  // 함께 양도 부수토지 카드가 짝 주택 판정을 따른 결과 — 토지 자체를 「직전거주주택보유주택」·「요건 충족」으로 적지 않는다(엔진 echo `followsHouseVerdict`).
  const followsHouse = detail.followsHouseVerdict === true;

  // ── 미적용 분기 (요건 미충족) ───────────────────────────────────
  if (!detail.applied) {
    const residenceFails = detail.eligibility.residenceFailReasons;
    const unitFails = detail.eligibility.failReasons;
    // 적용 전제(미등기 · 1세대 아님 · 세대 구성 초과) 미충족 — 호별·거주 요건 판정 전에 막힌 경로(`gate-unmet.ts`)
    const gateFails = detail.eligibility.gateFailReasons ?? [];
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:border-amber-700/50 dark:bg-amber-950/30 p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            장기임대주택 거주주택 비과세 특례 — 적용 불가
          </p>
          <span className="text-micro text-amber-800 dark:text-amber-400">
            {rentalHousingBasisOf(detail.eligibility.laws)}
          </span>
        </div>

        <div className="rounded border border-amber-200 bg-white/70 dark:border-amber-800/40 dark:bg-amber-950/40 p-2.5 space-y-1.5">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            미충족 사유
          </p>
          {gateFails.length > 0 && (
            <ul className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5 pl-4 list-disc" data-testid="rental-exception-gate-fail-reasons">
              {gateFails.map((r, i) => (
                <li key={`gate-${i}`}>{r}</li>
              ))}
            </ul>
          )}
          {residenceFails.length > 0 && (
            <ul className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5 pl-4 list-disc">
              {residenceFails.map((r, i) => (
                <li key={`res-${i}`}>{r}</li>
              ))}
            </ul>
          )}
          {unitFails.length > 0 && (
            <ul className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5 pl-4 list-disc">
              {unitFails.map((r, i) => (
                <li key={`unit-${i}`}>{r.message}</li>
              ))}
            </ul>
          )}
          {gateFails.length === 0 && residenceFails.length === 0 && unitFails.length === 0 && (
            <p className="text-xs text-amber-900 dark:text-amber-200">
              특례 적용 요건이 충족되지 않았습니다.
            </p>
          )}
          <RentalCancellationWindowNote window={detail.eligibility.cancellationWindow} />
          <RentalSuccessionEchoNote
            items={(detail.eligibility.perUnitVerdict ?? []).flatMap((v) => (v.succession ? [{ unitIndex: v.unitIndex, ...v.succession }] : []))}
          />
        </div>

        <p className="text-xs text-amber-800 dark:text-amber-300">
          {gateFails.length > 0
            ? "특례가 적용되지 않아 일반 양도소득세 산식으로 계산되었습니다. 위 전제가 충족되지 않으면 임대주택·거주기간 요건을 갖춰도 특례를 적용할 수 없습니다."
            : "특례가 적용되지 않아 일반 양도소득세 산식으로 계산되었습니다. 요건을 충족하려면 보유 상황 단계에서 거주주택의 거주기간(2년 이상)과 임대주택 정보를 정확히 입력해 주세요."}
        </p>
      </div>
    );
  }

  // ── 적용 분기 (기존 로직) ───────────────────────────────────────
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/50 dark:border-violet-800/40 dark:bg-violet-950/20 p-4 space-y-4">
      {/* 헤더 */}
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-sm font-semibold text-violet-900 dark:text-violet-200">
          {/* D-28 — B는 §154⑩ 기간분 한정(판정 결과 카드와 같은 술어) */}
          {followsHouse
            ? "직전거주주택보유주택의 부수토지 — 짝 주택과 같은 §161 안분"
            : isScenarioB ? "직전거주주택보유주택 — 기간분 비과세" : "장기임대주택 보유자 거주주택 비과세 특례"}
        </p>
        {!followsHouse && <ScenarioBadge id={scenarioId} threshold={thresholdLabel(detail)} />}
        <span className="text-micro text-muted-foreground">{rentalHousingBasisOf(detail.eligibility.laws)}</span>
      </div>

      {/* 요건 판정 */}
      <div className="rounded border border-violet-200 bg-violet-50/80 dark:border-violet-800/30 dark:bg-violet-950/30 p-2.5 space-y-1">
        <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">요건 판정</p>
        <div className="flex items-center gap-2">
          {followsHouse ? (
            <span className="text-xs font-medium text-muted-foreground" data-testid="rental-card-follows-house">
              짝 주택의 판정에 따름 — 이 토지는 함께 양도한 주택부수토지입니다
            </span>
          ) : (
            <span className={`text-xs font-medium ${detail.eligibility.passed ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
              {detail.eligibility.passed ? "✓ 요건 충족" : "✗ 요건 미충족"}
            </span>
          )}
        </div>
        {detail.eligibility.residenceFailReasons.length > 0 && (
          <ul className="text-xs text-muted-foreground space-y-0.5 pl-3 list-disc">
            {detail.eligibility.residenceFailReasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
        {detail.eligibility.failReasons.length > 0 && (
          <ul className="text-xs text-muted-foreground space-y-0.5 pl-3 list-disc">
            {detail.eligibility.failReasons.map((r, i) => (
              <li key={i}>{typeof r === "string" ? r : r.message}</li>
            ))}
          </ul>
        )}
        <RentalCancellationWindowNote window={detail.eligibility.cancellationWindow} />
      </div>

      {/* 임대주택 호별 판정기준 (도출 목·의무기간·기준시가 상한 — P5) */}
      {detail.eligibility.perUnitVerdict && detail.eligibility.perUnitVerdict.length > 0 && (
        <div className="rounded border border-violet-200 bg-white/60 dark:border-violet-800/30 dark:bg-white/5 p-2.5 space-y-1">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">임대주택 판정 기준</p>
          <ul className="text-xs text-muted-foreground space-y-0.5">
            {detail.eligibility.perUnitVerdict.map((v) => (
              <li key={v.unitIndex}>
                {v.unitIndex + 1}호: {rentalArticleLabel(v.derivedArticle)} · 의무임대기간 {v.requiredYears}년 · 기준시가 상한{" "}
                {(v.stdPriceCap / 100_000_000).toFixed(0)}억
                {v.effectiveRegDate ? ` · 등록기준일 ${v.effectiveRegDate}` : ""}
              </li>
            ))}
          </ul>
          {/* G-3·G-5 임대사업 승계 echo(Q-6) — 승계를 입력한 호만 */}
          <RentalSuccessionEchoNote
            items={detail.eligibility.perUnitVerdict.flatMap((v) => (v.succession ? [{ unitIndex: v.unitIndex, ...v.succession }] : []))}
          />
        </div>
      )}

      {/* B 시나리오 안분 산식 (소득세법 시행령 제161조 제1항) */}
      {isScenarioB && formulaTrace.ratio161_1 !== undefined && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
            과세 안분 비율 (소득세법 시행령 제161조 제1항)
          </p>
          <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs space-y-1.5">
            <p className="text-muted-foreground">
              안분 비율 ={" "}
              <Frac
                top="직전 거주주택 양도 당시 기준시가 − 취득 당시 기준시가"
                bottom="현 양도 당시 기준시가 − 취득 당시 기준시가"
              />
            </p>
            <p className="font-mono tabular-nums font-semibold text-violet-900 dark:text-violet-200">
              = {(formulaTrace.ratio161_1 * 100).toFixed(4)}%
            </p>
            {formulaTrace.numerator1Clamped && (
              <p className="text-caption text-amber-800 dark:text-amber-300" data-testid="rh-numerator1-clamped-note">
                분자(직전 거주주택 양도 당시 − 취득 당시 기준시가)가 음수라 0으로 봅니다 — 과세대상 양도소득금액이 없는 것으로 계산했습니다
                (사전-2021-법규재산-0585는 §161① 분자 음수에 대한 회신이며 §161②1호에는 유추 적용 — 확인 필요).
              </p>
            )}

            {/* 장기보유공제(일반표) 적용 후 양도소득금액 */}
            <div className="border-t border-violet-100 dark:border-violet-800/30 pt-1.5 mt-1.5">
              <p className="text-muted-foreground">
                장기보유특별공제(일반표) 적용 후 양도소득금액:
                {" "}<span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.gain95Table1)}</span>
              </p>
            </div>

            {/*
              과세대상 양도소득금액 산식 — **B1 전용**.

              🔴 B2(고가 PHRP)에서는 이 등식이 성립하지 않는다 (2026-09-07 UI 리뷰).
                 엔진(`prhp-allocation.ts`)은 B2에서도 `ratio161_1`을 항상 채우지만,
                 B2의 `taxableGain`은 **1호 + 2호**(`part1 + part2`)이고
                 `gain95Table1 × ratio161_1`은 **part1 하나뿐**이다. 그래서 이 블록은
                 좌변과 우변이 다른 등식을 인쇄했다 — 바로 아래 「§161② 1호 + 2호」 블록이
                 같은 숫자를 올바르게 도출하므로, 한 화면에서 같은 값에 **두 개의 서로 다른
                 산출근거**가 인쇄됐다.
            */}
            {scenarioId !== "RH-B2" && (
              <div className="border-t border-violet-100 dark:border-violet-800/30 pt-1.5 mt-1.5">
                <p className="text-muted-foreground">
                  과세대상 양도소득금액
                  {" "}= 장기보유공제 적용 후 양도소득금액{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.gain95Table1)}</span>
                  {" "}× 과세 안분 비율{" "}
                  <span className="font-mono tabular-nums text-foreground">{(formulaTrace.ratio161_1 * 100).toFixed(4)}%</span>
                </p>
                <p className="font-mono font-semibold text-violet-900 dark:text-violet-200 mt-0.5">
                  = {formatN(taxableGain)}
                </p>
              </div>
            )}
            {scenarioId === "RH-B2" && (
              <div className="border-t border-violet-100 dark:border-violet-800/30 pt-1.5 mt-1.5">
                <p className="text-caption text-muted-foreground leading-relaxed">
                  이 비율은 아래 §161② **1호**(직전 거주주택 양도일 이전 보유분) 산정에 쓰입니다 —
                  과세대상 양도소득금액은 1호와 2호의 합이므로 아래 블록을 보세요.
                </p>
              </div>
            )}

            {/* 상한 적용 (소득세법 시행령 제161조 제3항) */}
            {formulaTrace.capApplied && (
              <div className="rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 p-1.5 text-xs text-amber-800 dark:text-amber-300">
                상한 적용(시행령 제161조 제3항) — 과세대상 양도소득금액이 장기보유공제 적용 후 양도소득금액을 초과하여 그 금액으로 제한됨
              </div>
            )}
          </div>
        </div>
      )}

      {/* 고가주택 과세 비율 — 시나리오별 근거 분리 */}
      {(scenarioId === "RH-A2" || scenarioId === "RH-B2") &&
       formulaTrace.ratioHighValue !== undefined && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
            고가주택 과세 비율
            {/*
              🔴 **§159의4가 아니다** (2026-09-07 UI 리뷰). 그 조문은 **장기보유특별공제 표2
                 「대상」 판정** 조항이다(`transfer-tax-lthd.ts:266~267` — 「§159의4는 표2 대상을
                 「1주택(제155조 … 1세대 1주택으로 보는 주택 …)」으로 규정」).
                 이 산식(양도차익 × (양도가액 − 12억)/양도가액)의 근거는 저장소 정본 상수가
                 §160으로 못박고 있다(`legal-codes/transfer-house.ts:266~267`
                 `HIGH_PRICE_FORMULA: "소득세법 시행령 §160"` — §95③ 위임 산식).
            */}
            {scenarioId === "RH-A2" && (
              <span className="ml-1 text-micro text-muted-foreground font-normal">
                ({REDEVELOPMENT.HIGH_PRICE_FORMULA} — 1세대 1주택 고가주택 §95③ 위임 산식)
              </span>
            )}
            {scenarioId === "RH-B2" && (
              <span className="ml-1 text-micro text-muted-foreground font-normal">
                (소득세법 시행령 제161조 제2항 제2호 적용)
              </span>
            )}
          </p>
          <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs text-muted-foreground">
            <p>
              과세 비율 = <Frac top={`양도가액 − ${thresholdLabel(detail)}`} bottom="양도가액" />
              {" "}= <span className="font-mono tabular-nums text-foreground font-semibold">
                {(formulaTrace.ratioHighValue * 100).toFixed(4)}%
              </span>
            </p>
            {/* 배율 초과 부수토지가 함께 있으면 엔진이 재산세제과-915 회신 방식으로 과세 양도차익을 만든다 — echo를 그대로 읽는다(재계산 금지). */}
            {scenarioId === "RH-A2" && formulaTrace.highValueExcessRuling && (
              <div className="mt-2 space-y-0.5 border-t border-violet-100 pt-2 dark:border-violet-800/30" data-testid="rh-a2-excess-ruling">
                <p className="font-medium text-foreground">
                  배율 초과 부수토지가 있어 기획재정부 재산세제과-915(2011.10.27.) 회신 방식으로 과세 양도차익을 계산했습니다
                </p>
                <p>
                  기준면적 이내 토지분 = 전체 부수토지 양도차익{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.wholeLandGain)}</span>의 안분값{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.wholeLandProrated)}</span>
                  {" "}− 배율 초과분{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.excessGain)}</span>
                  {formulaTrace.highValueExcessRuling.wholeLandProrated - formulaTrace.highValueExcessRuling.excessGain < 0 ? " (음수여서 0)" : ""}
                  {" "}= <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.landTaxableGain)}</span>
                </p>
                <p>
                  건물분 안분값{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.buildingTaxableGain)}</span>
                  {" "}→ 과세 양도차익{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.highValueExcessRuling.taxableBeforeLthd)}</span>
                  에 표2 장기보유특별공제를 적용한 금액이 과세대상 양도소득금액입니다 (배율 초과분은 이 특례 밖 — 비사업용 토지로 별도 과세).
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 고가주택 임대→거주 전환 주택 양도 — 1호·2호 합산 산식 */}
      {scenarioId === "RH-B2" &&
       formulaTrace.ratio161_2_2 !== undefined &&
       formulaTrace.part1 !== undefined &&
       formulaTrace.part2 !== undefined && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
            과세대상 양도소득금액 산정
            <span className="ml-1 text-micro text-muted-foreground font-normal">
              (소득세법 시행령 제161조 제2항)
            </span>
          </p>
          <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs space-y-2">
            {/* 1호 — 직전 거주주택 양도일 이전 보유분 (일반표) */}
            <div className="space-y-1">
              <p className="text-muted-foreground font-medium">
                직전 거주주택 양도일 이전 보유분 (장기보유특별공제 일반표 적용)
              </p>
              {formulaTrace.numerator1Clamped ? (
                <p className="text-caption text-amber-800 dark:text-amber-300 pl-2">
                  분자(직전 거주주택 양도 당시 − 취득 당시 기준시가)가 음수 → 1호 0 (사전-2021-법규재산-0585 유추)
                </p>
              ) : (
                <p className="text-muted-foreground pl-2">
                  = 장기보유공제(일반표) 적용 후 양도소득금액{" "}
                  <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.gain95Table1)}</span>
                  {" "}× 안분 비율{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {((formulaTrace.ratio161_1 ?? 0) * 100).toFixed(4)}%
                  </span>
                </p>
              )}
              <p className="font-mono font-semibold text-violet-900 dark:text-violet-200 pl-2">
                = {formatN(formulaTrace.part1)} (1호 과세대상)
              </p>
            </div>

            {/* 2호 — 직전 거주주택 양도일 이후 보유분 (1세대1주택표 + 고가주택 비율) */}
            <div className="border-t border-violet-100 dark:border-violet-800/30 pt-2 space-y-1">
              <p className="text-muted-foreground font-medium">
                직전 거주주택 양도일 이후 보유분 (1세대1주택 장기보유특별공제표 + 고가주택 비율 적용)
              </p>
              <p className="text-muted-foreground pl-2">
                장기보유공제(1세대1주택표) 적용 후 양도소득금액{" "}
                <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.gain95Table2)}</span>
              </p>
              {formulaTrace.numerator2Clamped ? (
                <p className="text-caption text-amber-800 dark:text-amber-300 pl-2" data-testid="rh-numerator2-clamped-note">
                  분자(현 양도 당시 − 직전 거주주택 양도 당시 기준시가)가 음수 → 2호 0
                  (사전-2021-법규재산-0585 유추 — §161②2호를 직접 다룬 해석은 확인되지 않았습니다, 확인 필요)
                </p>
              ) : (
                <p className="text-muted-foreground pl-2">
                  × 이후 보유분 안분 비율{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {(formulaTrace.ratio161_2_2 * 100).toFixed(4)}%
                  </span>
                  {" "}× 고가주택 과세 비율{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {((formulaTrace.ratioHighValue ?? 0) * 100).toFixed(4)}%
                  </span>
                </p>
              )}
              <p className="font-mono font-semibold text-violet-900 dark:text-violet-200 pl-2">
                = {formatN(formulaTrace.part2)} (2호 과세대상)
              </p>
            </div>

            {/* 합산 */}
            <div className="border-t border-violet-100 dark:border-violet-800/30 pt-2">
              <p className="text-muted-foreground">
                과세대상 양도소득금액 = 1호{" "}
                <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.part1)}</span>
                {" "}+ 2호{" "}
                <span className="font-mono tabular-nums text-foreground">{formatN(formulaTrace.part2)}</span>
              </p>
              <p className="font-mono font-semibold text-violet-900 dark:text-violet-200 mt-0.5">
                = {formatN(taxableGain)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 적용 법령 조문 */}
      {detail.eligibility.laws.length > 0 && (
        <div className="text-micro text-muted-foreground border-t border-violet-100 dark:border-violet-800/30 pt-2">
          적용 법령: {detail.eligibility.laws.join(" · ")}
        </div>
      )}

      {/* 적용 장기보유특별공제 표 */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>적용 장기보유특별공제:</span>
        <span className="font-medium text-foreground">
          {appliedTable === "table-1" && "일반 장기보유특별공제표 (소득세법 제95조 제2항)"}
          {appliedTable === "table-2" && "1세대 1주택 장기보유특별공제표 (소득세법 제95조 제2항)"}
          {appliedTable === "mixed" && "일반표·1세대 1주택표 혼합 적용 (시행령 제161조 제4항)"}
        </span>
      </div>

      {/* 과세 / 비과세 양도소득금액 요약 — 양도소득금액(§95①) 단계에서 분리 */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded border border-rose-200 bg-rose-50/60 dark:border-rose-800/30 dark:bg-rose-950/20 p-2.5 text-center">
          <p className="text-micro text-rose-700 dark:text-rose-400 font-medium">과세대상 양도소득금액</p>
          <p className="text-sm font-mono font-semibold text-rose-900 dark:text-rose-200 mt-0.5">
            {formatN(taxableGain)}
          </p>
        </div>
        <div className="rounded border border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/30 dark:bg-emerald-950/20 p-2.5 text-center">
          <p className="text-micro text-emerald-700 dark:text-emerald-400 font-medium">{isScenarioB ? `비과세 양도소득금액 (시행령 ${phrpIncomeClauseOf(scenarioId)})` : "비과세 양도소득금액"}</p>
          <p className="text-sm font-mono font-semibold text-emerald-900 dark:text-emerald-200 mt-0.5">
            {formatN(exemptGain)}
          </p>
        </div>
      </div>
    </div>
  );
}
