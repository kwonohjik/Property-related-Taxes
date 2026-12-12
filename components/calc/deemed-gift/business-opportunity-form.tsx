"use client";

/** 증여로 보는 경우 — §45의4 특수관계법인으로부터 제공받은 사업기회. 당초(법 ①·영 ⑤)·정산(법 ③·영 ⑥) 입력 폼.
 *  입력 순서 = 엔진 계산 순서: 신고 구분 → 요건 → 수혜법인 이익(영 ③) → 주식보유비율 → 법인세 상당액(영 ④) → 월 수 → 배당 공제(영 ⑤)
 *  → (정산) 정산사업연도·사업연도별 값 → 배당 공제(영 ⑥) → 당초 신고분.
 *  증여시기(개시사업연도 종료일)는 모달 공통 날짜 칸이다(`DeemedDetailModal`). */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BusinessOpportunitySettlementFields } from "./business-opportunity-settlement-form";
import { BoStatementFields } from "./business-opportunity-statement-fields";
import type { DeemedFormState } from "./shared";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

export function BusinessOpportunityFields({ form, set }: Props) {
  const isSales = form.boProfitMode === "sales_ratio";
  const settle = form.boCalcMode === "settlement";
  return (
    <div className="space-y-3">
      <ToneCard tone="violet" sectionNum={1} title="신고 구분">
        <RadioCardGroup
          name="bo-calc-mode"
          tone="violet"
          value={form.boCalcMode}
          onChange={(v) => set({ boCalcMode: v as DeemedFormState["boCalcMode"] })}
          options={[
            { value: "initial", label: "당초 신고", description: "개시사업연도 이익으로 계산한 증여의제이익 (법 §45의4①②)", testId: "bo-calc-initial" },
            {
              value: "settlement",
              label: "정산 신고",
              description: "개시사업연도부터 정산사업연도까지 실제 이익으로 다시 계산해 당초 납부세액과의 차액(추가 납부·환급)을 구함 (법 §45의4③⑤)",
              testId: "bo-calc-settlement",
            },
          ]}
        />
      </ToneCard>

      <ToneCard tone="rose" sectionNum={2} title="과세요건 (법 §45의4① · 영 §34의4)" bodyClassName="space-y-2">
        <ToggleCard
          tone="rose"
          checked={form.boProviderRelated}
          onCheckedChange={(v) => set({ boProviderRelated: v })}
          title="사업기회를 제공한 법인이 지배주주와 특수관계에 있는 법인"
          description="지배주주와 상증령 §2의2①3호~8호의 관계에 있는 법인 (영 §34의4①) — 끄면 과세 제외"
          data-testid="bo-provider-related"
        />
        <ToggleCard
          tone="rose"
          checked={form.boProvisionMethodMet}
          onCheckedChange={(v) => set({ boProvisionMethodMet: v })}
          title="임대차·입점·대리점·프랜차이즈계약 등 약정으로 제공받음"
          description="제공법인이 직접 수행하거나 다른 사업자가 수행하던 사업기회를 명칭에 관계없는 약정으로 제공받은 경우 (영 §34의4② · 상증칙 §10의9①) — 끄면 과세 제외"
          data-testid="bo-provision-method"
        />
        <ToggleCard
          tone="amber"
          checked={form.boProviderIsSme}
          onCheckedChange={(v) => set({ boProviderIsSme: v })}
          title="제공법인이 중소기업"
          description="조특법 §6① 각 호 외의 부분에 따른 중소기업 — 켜면 과세 제외 (영 §34의4⑦)"
          data-testid="bo-provider-sme"
        />
        <ToggleCard
          tone="amber"
          checked={form.boProviderOwnedByBeneficiary50}
          onCheckedChange={(v) => set({ boProviderOwnedByBeneficiary50: v })}
          title="수혜법인이 제공법인 주식을 50% 이상 보유"
          description="수혜법인의 주식보유비율이 100분의 50 이상인 법인 — 켜면 과세 제외 (영 §34의4⑧)"
          data-testid="bo-provider-owned50"
        />
      </ToneCard>

      <ToneCard tone="sky" sectionNum={3} title="수혜법인의 이익 (영 §34의4③)" bodyClassName="space-y-3">
        <FieldCard label="이익 산정 방식">
          <RadioCardGroup
            name="bo-profit-mode"
            tone="sky"
            value={form.boProfitMode}
            onChange={(v) => set({ boProfitMode: v as DeemedFormState["boProfitMode"] })}
            options={[
              { value: "division", label: "사업부문 영업이익", description: "부문별로 회계를 구분해 영업이익을 계산할 수 있는 경우 (영 §34의4③ 본문)", testId: "bo-mode-division" },
              { value: "sales_ratio", label: "매출액 비율 안분", description: "부문 영업이익을 계산할 수 없는 경우 — 전체 영업이익에 「부문 매출액을 전체 매출액으로 나눈 비율」을 곱한 금액 (상증칙 §10의9②)", testId: "bo-mode-sales" },
            ]}
          />
        </FieldCard>
        <FieldCard label="이익 입력 방법" hint="손익 명세로 넣으면 신고서 부표4(부문별 영업이익 명세서)와 부표3 세무조정 칸까지 채웁니다 — 정산 사업연도 행도 같은 방법">
          <RadioCardGroup
            name="bo-profit-input"
            tone="sky"
            value={form.boProfitInputMode}
            onChange={(v) => set({ boProfitInputMode: v as DeemedFormState["boProfitInputMode"] })}
            options={[
              { value: "direct", label: "세무조정 후 이익 직접 입력", testId: "bo-input-direct" },
              { value: "statement", label: "손익 명세로 계산", description: "매출액 − 매출원가 − 판매비와 관리비 ± 세무조정", testId: "bo-input-statement" },
            ]}
          />
        </FieldCard>
        {form.boProfitInputMode === "statement" ? (
          <BoStatementFields
            mode={form.boProfitMode}
            totalSales={form.boTotalSales}
            divisionSales={form.boDivisionSales}
            statement={form.boStatement}
            onSales={(p) => set({ ...(p.totalSales !== undefined && { boTotalSales: p.totalSales }), ...(p.divisionSales !== undefined && { boDivisionSales: p.divisionSales }) })}
            onStatement={(next) => set({ boStatement: next })}
            testPrefix="bo-st"
          />
        ) : isSales ? (
          <>
            <CurrencyInput
              label="세무조정 후 전체 영업이익"
              value={form.boTotalOperatingProfit}
              onChange={(v) => set({ boTotalOperatingProfit: v })}
              allowNegative
              hint="매출액 − 매출원가 − 판매비와 관리비에 법인세법 §23·§33·§34·§40·§41, 같은 법 시행령 §44의2·§74 세무조정을 반영한 금액"
              data-testid="bo-total-operating-profit"
            />
            <CurrencyInput label="전체 매출액" value={form.boTotalSales} onChange={(v) => set({ boTotalSales: v })} data-testid="bo-total-sales" />
            <CurrencyInput
              label="사업기회를 제공받은 부문의 매출액"
              value={form.boDivisionSales}
              onChange={(v) => set({ boDivisionSales: v })}
              data-testid="bo-division-sales"
            />
          </>
        ) : (
          <CurrencyInput
            label="세무조정 후 사업부문 영업이익"
            value={form.boDivisionProfit}
            onChange={(v) => set({ boDivisionProfit: v })}
            allowNegative
            hint="사업기회를 제공받은 부문의 매출액 − 매출원가 − 판매비와 관리비에 법인세법 §23·§33·§34·§40·§41, 같은 법 시행령 §44의2·§74 세무조정을 반영한 금액"
            data-testid="bo-division-profit"
          />
        )}
      </ToneCard>

      <ToneCard tone="violet" sectionNum={4} title="주식보유비율 (개시사업연도 종료일 기준 — 법 §45의4④)" bodyClassName="space-y-3">
        <FieldCard label="지배주주등 합계 주식보유비율 (직접+간접)" hint="지배주주와 그 친족 전원의 합계 — 30% 이상이어야 수혜법인입니다" unit="%">
          <DecimalInput value={form.boGroupRatioPct} onChange={(v) => set({ boGroupRatioPct: v })} data-testid="bo-group-ratio" />
        </FieldCard>
        <FieldCard label="수증자의 주식보유비율 (직접+간접)" hint="증여세를 계산할 지배주주등 1인의 비율 — 신고서는 수증자별로 작성합니다" unit="%">
          <DecimalInput value={form.boDoneeRatioPct} onChange={(v) => set({ boDoneeRatioPct: v })} data-testid="bo-donee-ratio" />
        </FieldCard>
        <FieldCard
          label="그중 간접보유비율 (선택)"
          hint="수혜법인에 출자한 법인을 거쳐 가진 비율(별지 제10호의4서식 부표1 ㉑·부표2) — 신고서 ⑳·㉒를 직접·간접 두 행으로 나눠 적을 때만 씁니다. 세액 계산은 위 합계 비율로 합니다. 비워 두면 합계 한 칸으로 적습니다"
          unit="%"
        >
          <DecimalInput value={form.boDoneeIndirectRatioPct} onChange={(v) => set({ boDoneeIndirectRatioPct: v })} data-testid="bo-donee-indirect-ratio" />
        </FieldCard>
      </ToneCard>

      <ToneCard tone="amber" sectionNum={5} title="법인세 납부세액 중 상당액 (영 §34의4④)" bodyClassName="space-y-3">
        <CurrencyInput
          label="법인세 산출세액"
          value={form.boCorpTaxComputed}
          onChange={(v) => set({ boCorpTaxComputed: v })}
          hint="법인세법 §55 산출세액 — §55의2 토지등 양도소득에 대한 법인세액은 빼고 넣으세요"
          data-testid="bo-corp-tax-computed"
        />
        <CurrencyInput label="법인세 공제·감면세액" value={form.boCorpTaxCredits} onChange={(v) => set({ boCorpTaxCredits: v })} data-testid="bo-corp-tax-credits" />
        <CurrencyInput
          label="각 사업연도의 소득금액"
          value={form.boCorpIncome}
          onChange={(v) => set({ boCorpIncome: v })}
          allowNegative
          hint="법인세법 §14 — 수혜법인 이익이 이 금액에서 차지하는 비율(1 한도)만큼 법인세를 뺍니다"
          data-testid="bo-corp-income"
        />
      </ToneCard>

      <ToneCard tone="emerald" sectionNum={6} title={settle ? "개시사업연도 월 수" : "개시사업연도 월 수 · 배당소득 공제"} bodyClassName="space-y-3">
        <FieldCard label="개시사업연도의 월 수" hint="법 §45의4① — 지분 상당 이익에서 법인세 상당액을 뺀 금액을 이 월 수로 나누고 12를 곱합니다 (1~12)" unit="개월">
          <DecimalInput value={form.boFiscalYearMonths} onChange={(v) => set({ boFiscalYearMonths: v })} data-testid="bo-fiscal-months" />
        </FieldCard>
        {/* 법 §45의4② 증여세 신고기한 = 개시사업연도 법인세 신고기한이 속하는 달의 말일부터 3개월 — §45의3과 같은 파생.
            정산 신고기한(법 ⑤)도 같은 토글로 정산사업연도 법인세 신고기한을 파생한다 */}
        <ToggleCard
          tone="sky"
          title="성실신고확인서를 제출하는 법인"
          checked={form.corpHonestFilingConfirm}
          onCheckedChange={(v) => set({ corpHonestFilingConfirm: v })}
          description="법인세법 §60① 괄호 — 제출 법인은 법인세 신고기한이 4개월입니다 (증여세 신고기한 법 §45의4②⑤가 여기서 파생됩니다)"
          data-testid="bo-honest-filing"
        />
        {!settle && (
          <ToggleCard
            tone="emerald"
            checked={form.boShowDividend}
            onCheckedChange={(v) => set({ boShowDividend: v })}
            title="수혜법인으로부터 받은 배당소득이 있음"
            description="사업연도 말일부터 증여세 신고기한까지 받은 배당 — 배당소득에 「증여의제이익을 (배당가능이익 × 주식보유비율)로 나눈 비율」을 곱한 금액을 공제 (영 §34의4⑤) — 비율이 1 이상이면 1로 보아 배당소득 전액(국세청 신고안내 사례)"
            data-testid="bo-dividend-toggle"
          >
            <div className="space-y-3">
              <CurrencyInput label="수증자가 받은 배당소득" value={form.boDividendIncome} onChange={(v) => set({ boDividendIncome: v })} data-testid="bo-dividend-income" />
              <CurrencyInput
                label="수혜법인의 사업연도 말일 배당가능이익"
                value={form.boDistributableProfit}
                onChange={(v) => set({ boDistributableProfit: v })}
                hint="법인세법 시행령 §86의2①에 따라 계산한 금액"
                data-testid="bo-distributable-profit"
              />
            </div>
          </ToggleCard>
        )}
      </ToneCard>

      {settle ? (
        <BusinessOpportunitySettlementFields form={form} set={set} firstSection={7} />
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="bo-settlement-notice">
          정산사업연도(사업기회제공일 이후 2년이 지난 날이 속하는 사업연도)까지의 실제 이익으로 하는 정산(법 §45의4③·영 §34의4⑥)은 위 「정산 신고」를 고르면 계산합니다.
        </p>
      )}
    </div>
  );
}
