"use client";

/**
 * 다주택 중과 판정 결과 뷰 — 조립(계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.5 · P7).
 *
 * 순서: 고지 → 결론 → D1 표 → D1 양도 예정 주택 상세 → D3b 세율 영향 → D3a 비과세 요약 → D3d 계산기 넘기기.
 * 판정 범위 밖(2018.4.1. 전 등)이면 사유와 비과세 요약만 보인다. 조합원입주권 양도는 사유와 함께 보유 주택별 표(모두 간이 판정 · V-5)를 보인다.
 *
 * 🔑 이 뷰는 응답과 **입력 사실 몇 가지**(명부 순번·기준시가)만 받는다 — store를 읽지 않는다. 화면은 판정하지 않는다(T5).
 * 섹션 번호는 그려지는 것만 센다(1주택 결과뷰와 같은 규약 — 고정 번호는 「1 · 2 · 5」로 건너뛴다).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CtaButton } from "@/components/calc/shared/WizardNav";
import type {
  MultiHouseSurchargeJudgmentResponse,
  SurchargeJudgmentScopeReason,
} from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { HouseEntry, PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { SurchargeHouseTable } from "./surcharge/SurchargeHouseTable";
import { SurchargeSellingDetail } from "./surcharge/SurchargeSellingDetail";
import { SurchargeRateImpactCard } from "./surcharge/SurchargeRateImpactCard";
import { ExemptionSummaryCard } from "./surcharge/ExemptionSummaryCard";
import { CalculationWarningsCard } from "./shared/CalculationWarningsCard";
import { DisclaimerBanner, JUDGMENT_DISCLAIMER } from "@/components/calc/shared/DisclaimerBanner";
import { OneHouseContestedIssuesCard } from "./OneHouseContestedIssuesCard";
import { OneHousePendingCard, OneHouseUndeterminedCard, type PendingItem } from "./OneHouseJudgmentFollowUpCards";
import { JudgmentHandoffNotes } from "./JudgmentHandoffNotes";
import { JUDGMENT_HOUSING_SCOPE_HINT } from "@/lib/calc/judgment-scope-hints";
import { rowConclusionLabel } from "./surcharge/surcharge-labels";
import { surchargeCardTone } from "./surcharge/surcharge-labels";
import { OLD_CLAUSE_5_CARE_BENEFIT_NOTICE } from "@/lib/tax-engine/multi-house-surcharge-deemed-exclusion";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { NBL } from "@/lib/tax-engine/legal-codes/transfer-nbl";

const SCOPE_REASON_TEXT: Record<SurchargeJudgmentScopeReason, string> = {
  // SR1225-112 — 그 전 양도에도 구 §104④ 지정지역 가산이 있었다(2017.8.3.~2018.3.31.). 판정하지 않으므로 확인 필요로 남긴다.
  before_2018_04_01:
    "2018년 4월 1일 전 양도는 다주택 중과(소득세법 §104⑦) 시행 전이라 판정하지 않습니다. 2017년 8월 3일~2018년 3월 31일 양도는 구 소득세법 §104④ 지정지역 가산(1세대 3주택 이상 주택 등) 여부를 확인하세요(확인 필요).",
  rules_not_loaded: "주택 수 산정 규칙을 불러오지 못해 판정하지 않았습니다. 잠시 뒤 다시 판정해 주세요.",
  non_housing_sale: "양도 대상이 조합원입주권·분양권입니다 — 다주택 중과는 주택을 양도할 때 적용하므로 중과 대상이 아닙니다.",
  no_house_roster: "보유 주택 정보가 없어 판정하지 않았습니다.",
  // MHS2612-MS-01
  demolished_before_balance: `매매특약에 따라 잔금청산 전에 주택을 멸실했고 매매계약이 2022.12.20. 이후라, 잔금청산일 현재 나대지를 양도한 것으로 봅니다(기획재정부 재산세제과-1543) — 주택을 양도할 때 적용하는 다주택 중과(${MULTI_HOUSE.SURCHARGE_RATE})는 판정하지 않습니다. 토지로서 비사업용 토지(${NBL.MAIN})인지는 이 화면이 판정하지 않으니 확인이 필요합니다.`,
  usage_changed_before_balance: `매매특약에 따라 잔금청산 전에 주택을 주택 외 용도로 용도변경했고 매매계약이 2022.10.21. 이후라, 잔금청산일 현재 주택이 아닌 건물을 양도한 것으로 봅니다(기획재정부 재산세제과-1322) — 주택을 양도할 때 적용하는 다주택 중과(${MULTI_HOUSE.SURCHARGE_RATE})는 판정하지 않습니다.`,
};

const EXEMPT_OVERRIDES_SURCHARGE_LABEL = "비과세라 중과는 세액에 영향 없음";

type Props = {
  result: MultiHouseSurchargeJudgmentResponse;
  formHouses: readonly HouseEntry[];
  formRights: readonly PresaleRightEntry[];
  sellingStdPrice: string | undefined;
  /** 양도 조합원입주권의 종전 주택의 가격(입력값) — 입주권 양도 표의 양도 예정 입주권 행 ②에 보인다 */
  sellingRightValue?: string;
  /** D3d 「이 사실로 양도세 계산」 — 사실(폼)을 아는 것은 오케스트레이터다 */
  onCalculateTax?: () => void;
  /** D6 「이 주택을 양도 예정 주택으로 바꿔 판정」 */
  onSwapSelling?: (houseId: string) => void;
  /** MHS2612-MS-49 — 계산기로 넘긴 뒤 더 입력해야 하는 값(오케스트레이터가 폼에서 파생). 없으면 두 갈래 요약 */
  remainingInputs?: readonly string[];
};

export function MultiHouseSurchargeResultView({
  result,
  formHouses,
  formRights,
  sellingStdPrice,
  sellingRightValue,
  onCalculateTax,
  onSwapSelling,
  remainingInputs,
}: Props) {
  let n = 0;
  const next = () => String(++n);
  const { headline, rows, rateImpact } = result;
  // P-04-V4 (나) — 전액 비과세면 중과는 세액에 영향이 없다. 중과가 있는 결론이면 표지를 바꾸고 MS-10 설명을 숨긴다(응답·엔진 결론은 그대로 — 표시만).
  const fullyExempt = result.exemption.judgment.isExempt === true && result.exemption.judgment.isPartialExempt !== true;
  const exemptOverridesSurcharge = fullyExempt && headline !== undefined && headline.result.surchargeType !== "none";

  return (
    <div className="space-y-6" data-testid="surcharge-result">
      {result.notices.map((text) => (
        <ToneCard key={text} tone="sky">
          <p className="text-sm leading-relaxed">{text}</p>
        </ToneCard>
      ))}

      {!result.scope.supported && (
        <div data-testid="surcharge-scope-unsupported">
          <ToneCard tone="amber" sectionNum={next()} title="판정 범위 밖">
            <p className="text-sm leading-relaxed">{SCOPE_REASON_TEXT[result.scope.reason]}</p>
          </ToneCard>
        </div>
      )}

      {headline && (
        <div data-testid="surcharge-conclusion">
          <ToneCard tone={exemptOverridesSurcharge ? "emerald" : surchargeCardTone(headline.result)} sectionNum={next()} title="양도 예정 주택 결론">
            <p className="text-2xl font-bold" data-testid="surcharge-conclusion-label">
              {exemptOverridesSurcharge ? EXEMPT_OVERRIDES_SURCHARGE_LABEL : rowConclusionLabel(headline.result)}
            </p>
            {exemptOverridesSurcharge && (
              <p className="text-sm text-muted-foreground" data-testid="surcharge-conclusion-exempt-note">
                1세대1주택 비과세로 양도소득세가 없어 중과 판정은 세액에 영향이 없습니다. 아래 표·판정 순서·세율 영향은 비과세가 아닐 때의 결론입니다.
              </p>
            )}
            <p className="text-sm text-muted-foreground">양도일 {result.transferDate} 기준 판정입니다.</p>
          </ToneCard>
        </div>
      )}

      {rows && (
        <ToneCard tone="slate" sectionNum={next()} title="보유 주택별 판정">
          <SurchargeHouseTable
            houses={rows.houses}
            rights={rows.rights}
            formHouses={formHouses}
            formRights={formRights}
            sellingStdPrice={sellingStdPrice}
            sellingRightValue={sellingRightValue}
            effectiveHouseCount={headline?.result.effectiveHouseCount ?? result.rightSaleHouseCount}
            cardRentalCount={headline?.result.cardRentalHouseIds?.length}
            // 입주권 양도에는 맞바꿀 양도 예정 「주택」이 없다 — 전환(P9)은 주택 양도에서만
            onSwapSelling={headline ? onSwapSelling : undefined}
          />
        </ToneCard>
      )}

      {headline && (
        <ToneCard tone="violet" sectionNum={next()} title="양도 예정 주택 — 판정 순서">
          <SurchargeSellingDetail
            narrative={
              exemptOverridesSurcharge
                ? { ...headline.narrative, checks: headline.narrative.checks.filter((c) => !c.includes(OLD_CLAUSE_5_CARE_BENEFIT_NOTICE)) }
                : headline.narrative
            }
            formHouses={formHouses}
            cardRentalHouseIds={headline.result.cardRentalHouseIds}
          />
        </ToneCard>
      )}

      {rateImpact && (
        <ToneCard tone="amber" sectionNum={next()} title="세율 영향">
          <SurchargeRateImpactCard
            rateImpact={rateImpact}
            transferDate={result.transferDate}
            incentiveHouseDeclared={
              headline?.result.exclusionReasons.some((r) => r.type === "tax_special_exemption" || r.type === "tax_incentive_rental") ?? false
            }
          />
        </ToneCard>
      )}
      <CalculationWarningsCard lawChangeNotices={result.lawChangeNotices} />

      <ExemptionSummaryCard exemption={result.exemption} transferDate={result.transferDate} sectionNum={next()} />
      {/*
        2026-11 리뷰 D-55·D-90 — 요약 배지가 가리키는 「아래 …」를 이 화면에도 그린다(1주택 결과뷰와 같은 조건·같은 카드).
        쟁점 카드의 엔진 입장 표시는 이 화면에 판정 내역이 없으므로 계산기만 가리킨다.
      */}
      {(result.exemption.contestedIssues?.length ?? 0) > 0 && (
        <OneHouseContestedIssuesCard
          issues={result.exemption.contestedIssues!}
          sectionNum={next()}
          engineRef={{
            marker: "(양도소득세 계산기)",
            note: (pos) => `「이 사실로 양도세 계산」으로 넘긴 양도소득세 계산기는 입장 ${pos}에 따릅니다.`,
          }}
        />
      )}
      {result.exemption.judgment.pending.length > 0 && (
        <OneHousePendingCard pending={result.exemption.judgment.pending as unknown as PendingItem[]} sectionNum={next()} />
      )}
      {result.exemption.judgment.undetermined.length > 0 && (
        <OneHouseUndeterminedCard undetermined={result.exemption.judgment.undetermined} sectionNum={next()} />
      )}

      {/* MHS2612-MS-49 — 1주택 결과뷰와 같은 넘기기 안내(남은 입력·지분) + 시뮬레이션 비전달 */}
      {onCalculateTax && (
        <div className="space-y-2 print:hidden" data-testid="surcharge-to-calculator-notes">
          <JudgmentHandoffNotes testIdPrefix="surcharge-to-calculator" remainingInputs={remainingInputs} />
          <p className="text-sm text-muted-foreground" data-testid="surcharge-to-calculator-simulation-note">
            ⑤ 세부담 시뮬레이션에 넣은 취득가액·필요경비는 계산기로 넘어가지 않습니다 — 계산기에서 다시 입력하세요.
          </p>
          {/* D-56 — 1주택 결과뷰와 같은 범위 안내 */}
          <p className="text-sm text-muted-foreground" data-testid="surcharge-to-calculator-scope-note">
            {JUDGMENT_HOUSING_SCOPE_HINT}
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <button
          type="button"
          data-testid="surcharge-print"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => window.print()}
        >
          인쇄
        </button>
        {onCalculateTax && (
          <CtaButton data-testid="surcharge-calculate-tax" onClick={onCalculateTax}>
            이 사실로 양도세 계산
          </CtaButton>
        )}
      </div>
      {/* 2026-11 리뷰 I-13 — 판정 결과 면책 고지(1주택 판정 결과와 같은 문구) */}
      <DisclaimerBanner body={JUDGMENT_DISCLAIMER} />
    </div>
  );
}
