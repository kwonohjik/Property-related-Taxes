"use client";

/** §45의4③ 정산 입력 — 개시사업연도 값은 위 섹션을 그대로 쓰고, 그 다음 사업연도부터 정산사업연도까지 한 행씩 받는다.
 *  입력 순서 = 엔진 순서: 제공일(정산사업연도 판정) → 사업연도별 이익·법인세 상당액 → 배당 공제(영 ⑥) → §45의3 동시적용연도 큰 금액 → 당초 신고분 → 신고 기한. */

import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BO_SETTLEMENT_MAX_YEARS } from "@/lib/tax-engine/gift-deemed/business-opportunity-settlement";
import { makeBoSettleYearRow, type BoSettleYearRow } from "./deemed-form-phase3";
import { BoStatementFields } from "./business-opportunity-statement-fields";
import type { DeemedFormState } from "./shared";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn; firstSection: number };

export function BusinessOpportunitySettlementFields({ form, set, firstSection }: Props) {
  const isSales = form.boProfitMode === "sales_ratio";
  const rows = form.boSettleYears;
  const patchRow = (id: string, patch: Partial<BoSettleYearRow>) =>
    set({ boSettleYears: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  return (
    <>
      <ToneCard tone="sky" sectionNum={firstSection} title="정산사업연도 (법 §45의4③)" bodyClassName="space-y-3">
        <FieldCard
          label="사업기회제공일"
          hint="정산사업연도 = 이 날 이후 2년이 지난 날이 속하는 사업연도 — 제공일은 개시사업연도 안의 날이어야 합니다"
        >
          <DateInput value={form.boProvisionDate} onChange={(v) => set({ boProvisionDate: v })} data-testid="bo-provision-date" />
        </FieldCard>
        <p className="text-xs text-muted-foreground">
          개시사업연도(위 ③·⑤ 칸) 다음 사업연도부터 정산사업연도까지 한 사업연도씩 넣으세요. 이익 산정 방식은 개시사업연도와 같습니다.
        </p>
        {rows.map((r, i) => (
          <div key={r.id} className="space-y-3 rounded-lg border border-sky-200/70 dark:border-sky-800/60 p-3" data-testid={`bo-year-${i}`}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{i + 1}번째 사업연도</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => set({ boSettleYears: rows.filter((x) => x.id !== r.id) })}
                data-testid={`bo-year-${i}-remove`}
              >
                삭제
              </Button>
            </div>
            <FieldCard label="사업연도 종료일">
              <DateInput value={r.endDate} onChange={(v) => patchRow(r.id, { endDate: v })} data-testid={`bo-year-${i}-end`} />
            </FieldCard>
            <FieldCard label="사업연도 월 수" hint="1~12 — 앞 사업연도 다음 날부터 이어져야 합니다" unit="개월">
              <DecimalInput value={r.months} onChange={(v) => patchRow(r.id, { months: v })} data-testid={`bo-year-${i}-months`} />
            </FieldCard>
            {form.boProfitInputMode === "statement" ? (
              <BoStatementFields
                mode={form.boProfitMode}
                totalSales={r.totalSales}
                divisionSales={r.divisionSales}
                statement={r.statement}
                onSales={(p) => patchRow(r.id, p)}
                onStatement={(next) => patchRow(r.id, { statement: next })}
                testPrefix={`bo-year-${i}-st`}
              />
            ) : isSales ? (
              <>
                <CurrencyInput
                  label="세무조정 후 전체 영업이익"
                  value={r.totalOperatingProfit}
                  onChange={(v) => patchRow(r.id, { totalOperatingProfit: v })}
                  allowNegative
                  data-testid={`bo-year-${i}-total-op`}
                />
                <CurrencyInput label="전체 매출액" value={r.totalSales} onChange={(v) => patchRow(r.id, { totalSales: v })} data-testid={`bo-year-${i}-total-sales`} />
                <CurrencyInput
                  label="사업기회를 제공받은 부문의 매출액"
                  value={r.divisionSales}
                  onChange={(v) => patchRow(r.id, { divisionSales: v })}
                  data-testid={`bo-year-${i}-division-sales`}
                />
              </>
            ) : (
              <CurrencyInput
                label="세무조정 후 사업부문 영업이익"
                value={r.divisionProfit}
                onChange={(v) => patchRow(r.id, { divisionProfit: v })}
                allowNegative
                data-testid={`bo-year-${i}-division-profit`}
              />
            )}
            <CurrencyInput
              label="법인세 산출세액"
              value={r.corpTaxComputed}
              onChange={(v) => patchRow(r.id, { corpTaxComputed: v })}
              hint="법인세법 §55의2 토지등 양도소득에 대한 법인세액은 빼고 넣으세요"
              data-testid={`bo-year-${i}-corp-tax`}
            />
            <CurrencyInput label="법인세 공제·감면세액" value={r.corpTaxCredits} onChange={(v) => patchRow(r.id, { corpTaxCredits: v })} data-testid={`bo-year-${i}-corp-credits`} />
            <CurrencyInput
              label="각 사업연도의 소득금액"
              value={r.corpIncome}
              onChange={(v) => patchRow(r.id, { corpIncome: v })}
              allowNegative
              data-testid={`bo-year-${i}-corp-income`}
            />
            {form.boSettleShowDividend && (
              <CurrencyInput
                label="사업연도 말일 배당가능이익"
                value={r.distributableProfit}
                onChange={(v) => patchRow(r.id, { distributableProfit: v })}
                hint="법인세법 시행령 §86의2① — 영 §34의4⑥ 분모(사업연도별 합계)"
                data-testid={`bo-year-${i}-distributable`}
              />
            )}
          </div>
        ))}
        {rows.length < BO_SETTLEMENT_MAX_YEARS && (
          <Button type="button" variant="outline" size="sm" onClick={() => set({ boSettleYears: [...rows, makeBoSettleYearRow()] })} data-testid="bo-year-add">
            사업연도 추가
          </Button>
        )}
      </ToneCard>

      <ToneCard tone="emerald" sectionNum={firstSection + 1} title="배당소득 공제 (영 §34의4⑥)" bodyClassName="space-y-3">
        <ToggleCard
          tone="emerald"
          checked={form.boSettleShowDividend}
          onCheckedChange={(v) => set({ boSettleShowDividend: v })}
          title="수혜법인으로부터 받은 배당소득이 있음"
          description="개시사업연도 말일부터 정산 신고기한까지 받은 배당 합계 — 배당소득에 「정산증여의제이익을 (사업연도별 배당가능이익 합계 × 주식보유비율)로 나눈 비율」을 곱한 금액을 공제 — 비율이 1 이상이면 1로 보아 배당소득 전액(국세청 신고안내 사례)"
          data-testid="bo-settle-dividend-toggle"
        >
          <div className="space-y-3">
            <CurrencyInput
              label="수증자가 받은 배당소득 합계"
              value={form.boSettleDividendIncome}
              onChange={(v) => set({ boSettleDividendIncome: v })}
              data-testid="bo-settle-dividend-income"
            />
            <CurrencyInput
              label="개시사업연도 말일 배당가능이익"
              value={form.boDistributableProfit}
              onChange={(v) => set({ boDistributableProfit: v })}
              hint="법인세법 시행령 §86의2① — 다음 사업연도부터는 각 행에 넣습니다"
              data-testid="bo-settle-distributable-initial"
            />
          </div>
        </ToggleCard>
      </ToneCard>

      <ToneCard tone="violet" sectionNum={firstSection + 2} title="§45의3 동시적용연도 (기획재정부 재산세제과-882)" bodyClassName="space-y-3">
        <ToggleCard
          tone="violet"
          checked={form.boSettleShow453}
          onCheckedChange={(v) => set({ boSettleShow453: v })}
          title="개시사업연도~정산사업연도 중 §45의3(일감몰아주기) 과세요건도 충족하는 사업연도가 있음"
          description="정산은 위 계산식 금액과 그 사업연도의 §45의3 이익 중 큰 금액에 대한 증여세액으로 차액을 계산합니다"
          data-testid="bo-settle-453-toggle"
        >
          <CurrencyInput
            label="동시적용연도 §45의3 증여의제이익 합계"
            value={form.boSettle453Profit}
            onChange={(v) => set({ boSettle453Profit: v })}
            hint="사업기회로부터 발생한 매출분에 한정해 계산한 §45의3 이익 — 동시적용연도가 둘 이상이면 합계"
            data-testid="bo-settle-453-profit"
          />
        </ToggleCard>
      </ToneCard>

      <ToneCard tone="amber" sectionNum={firstSection + 3} title="당초 신고분 · 정산 신고 (법 §45의4③⑤)" bodyClassName="space-y-3">
        <CurrencyInput
          label="당초 증여의제이익"
          value={form.boInitialDeemedValue}
          onChange={(v) => set({ boInitialDeemedValue: v })}
          hint="법 §45의4①로 신고한 금액 — 정산증여의제이익이 이보다 적을 때만 환급합니다 (법 ③ 단서)"
          data-testid="bo-initial-value"
        />
        <CurrencyInput
          label="당초 납부한 증여세액"
          value={form.boInitialTaxPaid}
          onChange={(v) => set({ boInitialTaxPaid: v })}
          hint={
            form.boSettleShow453
              ? "법 §45의4②에 따라 납부한 세액 + 동시적용연도에 §43으로 §45의3을 적용해 낸 증여세액 — 없으면 0"
              : "법 §45의4②에 따라 납부한 세액 — 없으면 0"
          }
          data-testid="bo-initial-tax-paid"
        />
        <ToggleCard
          tone="emerald"
          checked={form.boSettleFiledOnTime}
          onCheckedChange={(v) => set({ boSettleFiledOnTime: v })}
          title="정산 신고기한 안에 신고"
          description="정산사업연도 법인세 신고기한이 속하는 달의 말일부터 3개월 (법 §45의4⑤) — 기한 안 신고 시 신고세액공제 (상증법 §69②)"
          data-testid="bo-settle-on-time"
        />
      </ToneCard>
    </>
  );
}
