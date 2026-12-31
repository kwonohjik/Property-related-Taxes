"use client";

/**
 * DeductionBreakdownSection — 상속공제 상세 내역 섹션
 * 원본 InheritanceTaxResultView.tsx:583~668 이관
 * 7개 DetailCard 조립 + §24 한도 통합
 */

import { inheritanceAssetNames } from "@/lib/calc/inheritance-result-warnings";
import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type {
  InheritanceTaxResult,
  EstateItem,
  DebtItem,
  CalculationStep,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { Row } from "./shared";
import { expandToggleClass, expandToggleLabel } from "../shared/ExpandToggleButton";
import { LumpSumDetailCard } from "./LumpSumDetailCard";
import { SpouseDeductionDetailCard } from "./SpouseDeductionDetailCard";
import { FinancialDeductionDetailCard } from "./FinancialDeductionDetailCard";
import { CohabitDeductionDetailCard } from "./CohabitDeductionDetailCard";
import { FamilyBusinessDetailCard } from "./FamilyBusinessDetailCard";
import { FarmingDeductionDetailCard } from "./FarmingDeductionDetailCard";
import { DeductionLimitDetailCard } from "./DeductionLimitDetailCard";
import { PersonalDeductionDetailCard } from "./PersonalDeductionDetailCard";
import { truncatesS20Fraction } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import { fetusPre2023Notice } from "@/lib/calc/inheritance-required-inputs";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  isSection22MajorShareholderExcluded,
} from "@/lib/calc/financial-deduction-resolver";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

interface Props {
  result: InheritanceTaxResult;
  estateItems?: EstateItem[];
  debtItems?: DebtItem[];
  /** 가업상속인명 resolve용 (feedback_no_internal_id_in_result) */
  heirs?: Heir[];
  /** 가업상속인 heirId — familyBusiness.heirId (resolvedRequirements 표시) */
  familyBusinessHeirId?: string;
  /** 상속개시일 — §20 인적공제 단가·상한연령 tier(2016-01-01 前/後) 라벨 파생 */
  deathDate?: string;
}

export function DeductionBreakdownSection({ result, estateItems, debtItems, heirs, familyBusinessHeirId, deathDate }: Props) {
  const articles = inheritanceDeductionArticles(deathDate);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const dd = result.deductionDetail;

  // §22② 최대주주 제외 자산 존재 여부
  const hasSection22Excluded = (estateItems ?? []).some(isSection22MajorShareholderExcluded);

  // 비거주자 — 엔진은 §18 기초공제 외 거주자 전용 공제를 0으로 만들지만 detail은 계산값 그대로 echo한다.
  //   detail을 그리면 「인적공제 0」 아래 공제된 것 같은 산식이 나온다 (RO2612 view-inheritance-14).
  const isNonResident = result.decedentType === "non_resident";

  // 2023.1.1. 전 상속의 태아 공제는 확인 필요 — 일괄공제를 고른 때도 보이게 접힘 영역 밖에 둔다
  const fetusNotice =
    !isNonResident && dd.personalDeductionDetail?.minorPerHeir.some((r) => r.isFetus)
      ? fetusPre2023Notice(deathDate)
      : null;

  // 2016년 상속의 연수 끝수 버림도 확인 필요 — 버림 때문에 일괄공제가 선택될 수 있어 접힘 영역 밖에 둔다
  const s20FractionNotice =
    !isNonResident &&
    truncatesS20Fraction(deathDate) &&
    ((dd.personalDeductionDetail?.minorPerHeir.length ?? 0) > 0 ||
      (dd.personalDeductionDetail?.disabledPerHeir.length ?? 0) > 0);

  // 가업·영농·동거주택 detail은 입력이 없어도 엔진이 늘 채운다 — 입력·미적용 사유가 있을 때만 카드를 그린다
  //   (RO2612 view-inheritance-13). 가업: legacy 0원 경로만 breakdown이 비어 있다 / 영농: evaluated /
  //   동거주택: 주택가액 또는 미적용 사유(isExcluded — IG-076 경로 유지).
  const showFamilyBusiness =
    dd.familyBusinessDeduction > 0 ||
    (!isNonResident && (dd.familyBusinessDetail?.breakdown?.length ?? 0) > 0);
  const showFarming =
    dd.farmingDeduction > 0 ||
    (!isNonResident &&
      (dd.farmingDetail?.evaluated === true ||
        (dd.farmingDetail?.appliedAssetValue ?? 0) > 0 ||
        // 영농으로 분류했는데 전부 빠진 경우에도 0원 행을 보인다 (사유는 「주의 사항」)
        (estateItems ?? []).some((i) => i.farmingCategory !== undefined)));
  // 비거주자 — 가업·영농 입력이 있는데 카드가 빠지는 이유 (상증법 §18의2①·§18의3① 「거주자의 사망으로」).
  //   2023.1.1. 전 시행본은 두 공제가 §18② 1·2호에 함께 있었다(법률 제19195호로 분리 — 2001·2014·2022 시행본 대조).
  const nonResidentBizFarmExcluded =
    isNonResident &&
    ((dd.familyBusinessDetail?.breakdown?.length ?? 0) > 0 ||
      dd.farmingDetail?.evaluated === true ||
      (dd.farmingDetail?.appliedAssetValue ?? 0) > 0);
  const showCohabit =
    dd.cohabitationDeduction > 0 ||
    (!isNonResident &&
      (dd.cohabitDeductionDetail?.isExcluded === true ||
        (dd.cohabitDeductionDetail?.housingValue ?? 0) > 0));

  return (
    <div
      className="border rounded-xl overflow-hidden"
      data-testid="deduction-breakdown-section"
    >
      {/* 헤더 토글 */}
      <button
        type="button"
        onClick={() => setShowBreakdown((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-sm font-medium"
        data-testid="deduction-breakdown-toggle"
      >
        <span>상속공제 상세 내역</span>
        <span className={expandToggleClass("slate")}>{expandToggleLabel(showBreakdown)}</span>
      </button>

      {/* 인쇄 시 자동 펼침 (print-only-css-toggle) — 언마운트하면 인쇄물에서 통째로 빠진다. (IG-148) */}
      <div className={showBreakdown ? "" : "hidden print:block"}>
        {/*
          🔑 `[&>*:nth-last-child(2):has(+.hidden)]:border-b-0` — 접힘 상태의 **마지막 1px 선**을 지운다.

          카드는 「헤더 + 상세」 두 형제를 낸다. 상세를 언마운트하지 않고 CSS 로 접게 바꾸면서
          (`PrintExpandable`) 접혔을 때도 상세 div 가 DOM 에 남는다 ⇒ **마지막 헤더가 더 이상
          `:last-child`가 아니게 된다.** Tailwind v4 의 `divide-y`는
          `:where(.divide-y > :not(:last-child))` 라 `display:none` 을 건너뛰지 않으므로,
          그 헤더가 없던 border-bottom 을 얻어 박스 자체 테두리 바로 위에 **겹선**이 생긴다.

          ⇒ 「마지막 바로 앞 자식인데 뒤따르는 형제가 숨겨져 있을 때」만 지운다. 펼치면
            뒤 형제에 `.hidden` 이 없어 규칙이 안 걸리고 선이 그대로 남는다(헤더↔상세 구분선).
        */}
        <div className="divide-y divide-border text-xs [&>*:nth-last-child(2):has(+.hidden)]:border-b-0">
          {/* ① 일괄공제 또는 기초+인적 */}
          {dd.chosenMethod === "lump_sum" ? (
            <>
              {dd.lumpSumForcedByUnfiled && (
                <Row label="ⓘ 무신고 — 일괄공제 5억 고정 (§21① 단서)" value="5억 한정" />
              )}
              {dd.lumpSumComparisonDetail?.forcedByPre2020LateFiling && (
                <Row label="ⓘ 2020.1.1. 전 기한후신고 — 일괄공제 5억 고정 (§21① 단서)" value="5억 한정" />
              )}
              <LumpSumDetailCard
                detail={dd.lumpSumComparisonDetail}
                triggerLabel="일괄공제 (§21)"
                triggerValue={formatKRW(dd.lumpSumDeduction)}
              />
            </>
          ) : (
            <>
              {dd.lumpSumExcludedBySpouseSoleHeir && (
                <Row label="ⓘ 배우자 단독상속 — 일괄공제 배제 (§21②)" value="기초+인적만" />
              )}
              <LumpSumDetailCard
                detail={dd.lumpSumComparisonDetail}
                triggerLabel="기초공제 (§18)"
                triggerValue={formatKRW(dd.basicDeduction)}
              />
              {isNonResident && (
                <Row label="ⓘ 비거주자 — 인적공제 등 거주자 전용 공제 배제 (§18 기초공제만)" value="적용 안 함" />
              )}
              <PersonalDeductionDetailCard
                detail={isNonResident ? undefined : dd.personalDeductionDetail}
                deathDate={deathDate}
                triggerLabel="인적공제 합계 (§20)"
                triggerValue={formatKRW(dd.personalDeductionTotal)}
              />
            </>
          )}

          {/* ③ 배우자공제 — 일괄/항목별 선택과 무관하게 항상 별도 가산 (§19) */}
          {dd.spouseDeduction > 0 && (
            <SpouseDeductionDetailCard
              detail={dd.spouseDeductionDetail}
              triggerLabel="배우자 공제 (§19)"
              triggerValue={formatKRW(dd.spouseDeduction)}
            />
          )}

          {/* ② 가업상속공제 */}
          {showFamilyBusiness && (
            <FamilyBusinessDetailCard
              detail={dd.familyBusinessDetail}
              triggerLabel={`가업상속 공제 (${shortArticle(articles.familyBusiness)})`}
              triggerValue={formatKRW(dd.familyBusinessDeduction)}
              heirs={heirs}
              heirId={familyBusinessHeirId}
              deathDate={deathDate}
            />
          )}

          {nonResidentBizFarmExcluded && (
            <Row
              label={`ⓘ 비거주자 — ${
                `가업상속공제(${shortArticle(articles.familyDefinition)})·영농상속공제(${shortArticle(articles.farmingAmount)})`
              }는 거주자의 사망으로 개시된 상속에만 적용`}
              value="적용 안 함"
            />
          )}

          {/* 영농상속공제 */}
          {showFarming && (
            <FarmingDeductionDetailCard
              detail={dd.farmingDetail}
              triggerLabel={`영농상속 공제 (${shortArticle(articles.farming)})`}
              triggerValue={formatKRW(dd.farmingDeduction)}
              deathDate={deathDate}
            />
          )}

          {/* ④ 금융재산공제 */}
          {!isNonResident && (dd.financialDeduction > 0 || hasSection22Excluded) && (
            <FinancialDeductionDetailCard
              detail={dd.financialDeductionDetail}
              triggerLabel="금융재산 공제 (§22)"
              triggerValue={formatKRW(dd.financialDeduction)}
              estateItems={estateItems}
              debtItems={debtItems}
              deathDate={deathDate}
            />
          )}

          {/* 재해손실공제 §23 (상속세 — §54 §24 3호 분자 보정과 별개) */}
          {dd.casualtyLossDeduction > 0 && (
            <div data-testid="casualty-loss-deduction-row">
              <Row
                label="재해손실공제 (§23)"
                value={formatKRW(dd.casualtyLossDeduction)}
              />
              {dd.casualtyLossDeductionDetail && (
                <>
                  <Row
                    sub
                    label="재해손실재산가액"
                    value={formatKRW(dd.casualtyLossDeductionDetail.lossValue)}
                  />
                  <Row
                    sub
                    deduction
                    label="− 보전가능금액 (보험금·구상권)"
                    value={`− ${formatKRW(dd.casualtyLossDeductionDetail.compensatedValue)}`}
                  />
                  <p className="px-4 pb-2 pl-8 text-caption text-muted-foreground" data-testid="casualty-loss-assets">
                    손실된 재산:{" "}
                    {dd.casualtyLossDeductionDetail.items
                      .map((i) => inheritanceAssetNames(estateItems ?? []).get(i.estateItemId) ?? "재산")
                      .join(", ")}
                  </p>
                </>
              )}
            </div>
          )}

          {/* ⑤ 동거주택공제 — 공제액이 0이어도 «미적용 사유»가 있으면 카드를 그린다 (IG-076).
              엔진은 §23의2 미적용(1+1 입주권·분양권·동거 10년 미충족) 시 공제를 0으로 만들면서
              동시에 `cohabitDeductionDetail.isExcluded=true`를 채운다. 종전 게이트(>0)는 그 순간
              카드를 언마운트해, 카드가 가진 미적용 배지·상세표가 «어떤 입력으로도» 나올 수 없었다. */}
          {showCohabit && (
            <CohabitDeductionDetailCard
              detail={dd.cohabitDeductionDetail}
              triggerLabel="동거주택 공제 (§23의2)"
              triggerValue={formatKRW(dd.cohabitationDeduction)}
            />
          )}

          {/* 공제 합계 */}
          <Row label="공제 합계" value={formatKRW(result.totalDeduction)} highlight />

          {/* ⑥ §24 종합한도 detail (deductionLimitDetail 있을 때만) */}
          {dd.deductionLimitDetail && (
            <DeductionLimitDetailCard
              detail={dd.deductionLimitDetail}
              rawTotalDeduction={dd.rawTotalDeduction}
              deathDate={deathDate}
            />
          )}
        </div>
      </div>

      {fetusNotice && (
        <div className="px-4 py-2" data-testid="result-fetus-pre2023-notice">
          <ToneCard tone="amber">
            <p className="text-xs">{fetusNotice}</p>
          </ToneCard>
        </div>
      )}

      {s20FractionNotice && (
        <div className="px-4 py-2" data-testid="result-s20-fraction-2016-notice">
          <ToneCard tone="amber">
            <p className="text-xs">
              2016년 상속의 연수 끝수는 법문(괄호)에 따라 버렸습니다. 국세청 회신(서면-2016-상속증여-3828)은 1년으로
              올려 답해 확인 필요
            </p>
          </ToneCard>
        </div>
      )}

      {/* §24 종합한도 발동 시 안내 (detail 없는 legacy 케이스 — breakdown 파싱) */}
      {!dd.deductionLimitDetail && (
        <LegacyDeductionLimitNotice breakdown={dd.breakdown} />
      )}
    </div>
  );
}

// ============================================================
// Legacy 종합한도 안내 (deductionLimitDetail 없는 케이스)
// breakdown 파싱 — 기존 DeductionLimitNoticeCard 동일 로직
// ============================================================

function LegacyDeductionLimitNotice({ breakdown }: { breakdown: CalculationStep[] }) {
  const limitLine = breakdown.find((s) => s.label?.includes("한도 초과"));
  if (!limitLine) return null;

  const ceilingLine = breakdown.find((s) => s.label?.includes("§24 종합한도"));
  const rawTotalLine = breakdown.find((s) => s.label === "공제 소계");

  const ceiling = ceilingLine?.amount ?? limitLine.amount;
  const rawTotal = rawTotalLine?.amount ?? limitLine.amount;
  const cappedAmount = limitLine.amount;
  const excludedAmount = Math.max(0, rawTotal - cappedAmount);

  return (
    <div
      data-testid="deduction-limit-notice"
      className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800 p-3 space-y-1.5 print:bg-amber-50 print:border-amber-300"
    >
      <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
        ⓘ §24 종합한도 적용 — 공제 한도 초과
      </p>
      <ul className="text-caption text-amber-700 dark:text-amber-300 space-y-0.5 list-disc list-inside">
        <li>공제 신청 합계: <span className="font-medium">{formatKRW(rawTotal)}</span></li>
        <li>§24 한도(과세가액 − 사전증여 등): <span className="font-medium">{formatKRW(ceiling)}</span></li>
        <li>한도 적용 공제: <span className="font-medium">{formatKRW(cappedAmount)}</span></li>
        <li>미적용 차감: <span className="font-medium">{formatKRW(excludedAmount)}</span></li>
      </ul>
      <p className="text-micro text-amber-700 dark:text-amber-400 leading-relaxed">
        상속세및증여세법 §24 — 상속공제 총액은 상속세 과세가액에서 선순위인 상속인이 아닌 자에게 유증 등을 한
        재산, 상속 포기로 다음 순위 상속인이 받은 재산, 과세가액에 가산한 증여재산(증여재산공제·재해손실공제를 뺀
        가액 · 과세가액 5억원 초과 시)의 가액을 뺀 금액을 한도로 합니다.
      </p>
    </div>
  );
}
