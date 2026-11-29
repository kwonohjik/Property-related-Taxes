"use client";

/**
 * ForeignStockExpenseBlock — 해외주식 **3단계**: 필요경비(§118의4) · 외국납부세액(§118의6)
 *
 * 계획서: `docs/00-pm/foreign-stock-wizard-step-realign.plan.md` §3 · Q-2
 * 검증 짝: `validateStep3Foreign`(외국납부세액 · 통화 · 납세일 기준환율)
 *
 * 🔑 **외국납부세액은 필요경비 바로 뒤**다(Q-2) — 「세액공제 ↔ 필요경비 산입」 택일이
 *   필요경비와 직결되고, 엔진도 STEP 5 에서 필요경비 산입을 먼저 처리한다(`foreign-stock.ts`).
 *
 * ⛔ 종전 블록의 「섹션 7: 신고일」은 **가져오지 않는다** — 3단계 신고 유형 섹션이 같은
 *   `form.filingDate` 를 이미 렌더한다(`Step3.tsx:447`). 옮기면 한 화면에 같은 칸이 두 번 뜬다.
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CURRENCY_OPTIONS } from "./currency-options";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { isForeignCarryoverForm } from "@/lib/calc/stock-foreign-carryover";
import { ForeignCarryoverExpenseSection } from "./ForeignCarryoverBlocks";
import { FOREIGN_TAX_METHOD_OPTIONS } from "@/components/calc/foreign/foreign-options";
import { SectionBox, type ForeignStockSectionProps } from "./foreign-stock-shared";
import { FOREIGN_TAX_FX_DATE_TEXT } from "@/lib/calc/transfer-foreign-messages";

export function ForeignStockExpenseBlock({ form, onChange }: ForeignStockSectionProps) {
  const foreignTaxMethod = form.foreignTaxMethod;                // factory: "credit"

  /**
   * 지출일 기준환율 칸은 **금액을 넣었을 때만** 보인다 — 0원 항목의 환율은 물어볼 이유가 없다.
   * 금액을 지우면 칸도 사라지지만 **값은 남는다**(store 는 건드리지 않는다) — 다시 넣으면
   * 그대로 복원된다. `useEffect → store` 미러링으로 지우면 무한 루프 위험이 있다
   * ([[feedback_useeffect_store_mirror_forbidden]]).
   */
  const hasAmount = (v: string) => (parseFloat(v) || 0) > 0;
  /**
   * 지출일 환율은 금액 > 0이면 **필수**다 — 양도일 환율로 대신하지 않는다(사용자 결정 Q-2, 2026-11-28 · 영 §178의5①
   * «지출한 날»). ⑧ 3단계·⑫가 같은 조건(`foreignStockExpenseRateIssues`: 금액 > 0 · 환율 없음)으로 막는다.
   * 지출일이 양도일과 같다면 «양도일 환율과 같음» 버튼으로 **한 번 기록**한다(onClick — effect 미러링·자동 대체 아님).
   */
  // ⚠️ FieldCard 의 hint 는 `<p>{hint}</p>` 평문 렌더다 — 마크다운이 그대로 보인다.
  const rateHint = (label: string) => `${label}을 지출한 날의 기준환율 (원/외화) — 영 §178의5①.`;
  const sameAsTransferRate = (value: string, apply: () => void) =>
    hasAmount(form.transferExchangeRate) && value !== form.transferExchangeRate ? (
      <button
        type="button"
        onClick={apply}
        className="mt-1 text-micro text-sky-700 hover:text-sky-800 underline dark:text-sky-300"
      >
        양도일 환율과 같음 ({form.transferExchangeRate})
      </button>
    ) : null;

  return (
    <div className="space-y-5">
      {/* ── 섹션 5: 필요경비 (§118의4) ── */}
      <SectionBox label="필요경비 (§118의4)" tone="sky">
        <FieldCard
          label="자본적지출액 (외화)"
          hint="주식 가치를 높이기 위한 자본적 지출 (외화). 없으면 비워두세요."
          unit={form.transferCurrencyCode || "USD"}
        >
          <DecimalInput
            value={form.capitalExpenditureForeign}
            onChange={(v) => onChange({ capitalExpenditureForeign: v })}
            placeholder="없으면 비워두세요"
          />
        </FieldCard>

        {hasAmount(form.capitalExpenditureForeign) && (
          <FieldCard
            label="자본적지출 지출일 기준환율"
            required
            hint={rateHint("자본적지출액")}
            // ⚠️ `unit` 은 주지 않는다 — FieldCard 는 `trailing ? trailing : unit` 이라
            //   조문 배지가 있으면 단위가 렌더되지 않는다. 단위는 hint 가 말한다.
            trailing={
              <span className="text-xs text-sky-700 font-medium bg-sky-50 px-2 py-0.5 rounded">
                §178의5①
              </span>
            }
          >
            <DecimalInput
              value={form.capitalExpenditureExchangeRate}
              onChange={(v) => onChange({ capitalExpenditureExchangeRate: v })}
              placeholder="지출일 기준환율"
            />
            {sameAsTransferRate(form.capitalExpenditureExchangeRate, () =>
              onChange({ capitalExpenditureExchangeRate: form.transferExchangeRate }),
            )}
          </FieldCard>
        )}

        <FieldCard
          label="양도비 (외화)"
          hint="거래 수수료·세금·기타 양도 비용 (외화). 없으면 비워두세요."
          unit={form.transferCurrencyCode || "USD"}
        >
          <DecimalInput
            value={form.transferCostForeign}
            onChange={(v) => onChange({ transferCostForeign: v })}
            placeholder="없으면 비워두세요"
          />
        </FieldCard>

        {hasAmount(form.transferCostForeign) && (
          <FieldCard
            label="양도비 지출일 기준환율"
            required
            hint={rateHint("양도비")}
            trailing={
              <span className="text-xs text-sky-700 font-medium bg-sky-50 px-2 py-0.5 rounded">
                §178의5①
              </span>
            }
          >
            <DecimalInput
              value={form.transferCostExchangeRate}
              onChange={(v) => onChange({ transferCostExchangeRate: v })}
              placeholder="지출일 기준환율"
            />
            {sameAsTransferRate(form.transferCostExchangeRate, () =>
              onChange({ transferCostExchangeRate: form.transferExchangeRate }),
            )}
          </FieldCard>
        )}
      </SectionBox>

      {/* §97의2① 이월과세 — 증여자 자본적지출·증여세 (1단계 게이트 토글이 ON일 때만) */}
      {isForeignCarryoverForm(form) && <ForeignCarryoverExpenseSection form={form} onChange={onChange} />}

      {/* ── 섹션 6: 외국납부세액 (§118의6) ── */}
      <ToggleCard
        title="외국납부세액 있음 (§118의6)"
        description="해외에서 자본이득세 등을 납부한 경우 세액공제 또는 필요경비 산입을 선택할 수 있습니다."
        checked={form.hasForeignTax}
        onCheckedChange={(v) => onChange({ hasForeignTax: v })}
        tone="violet"
        trailing={
          <span className="text-xs text-violet-700 font-medium bg-violet-50 px-2 py-0.5 rounded">
            §118의6
          </span>
        }
      >
        <div className="space-y-3 mt-3">
          <FieldCard label="납부세액 통화" required>
            <select
              value={form.foreignTaxCurrencyCode}
              onChange={(e) => onChange({ foreignTaxCurrencyCode: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </FieldCard>

          <FieldCard
            label="외국납부세액 (외화)"
            hint="실제 해외에서 납부한 세액 (외화 금액)"
            required
            unit={form.foreignTaxCurrencyCode || "USD"}
          >
            <DecimalInput
              value={form.foreignTaxPaidForeign}
              onChange={(v) => onChange({ foreignTaxPaidForeign: v })}
              placeholder="납부한 세액 (외화)"
            />
          </FieldCard>

          <FieldCard
            label="납세일 기준환율"
            // 환산일 근거는 소칙 §60② «외국세액을 납부한 때» — 영 §178의5①은 양도가액·필요경비만 정한다(UQ-5 · 국외 부동산과 같은 문구)
            hint={FOREIGN_TAX_FX_DATE_TEXT}
            required
            unit={`KRW/${form.foreignTaxCurrencyCode || "USD"}`}
          >
            <DecimalInput
              value={form.foreignTaxExchangeRate}
              onChange={(v) => onChange({ foreignTaxExchangeRate: v })}
              placeholder="납부일 기준환율"
            />
          </FieldCard>

          <FieldCard
            label="처리 방법 선택"
            hint="이 신고 전체에 적용됩니다 — §118의6①은 과세기간 단위 택일이라 종목마다 다르게 고를 수 없습니다."
            required
          >
            <RadioCardGroup
              name="foreignTaxMethod"
              value={foreignTaxMethod}
              onChange={(v) => onChange({ foreignTaxMethod: v as "credit" | "expense" })}
              tone="violet"
              layout="stack"
              options={FOREIGN_TAX_METHOD_OPTIONS}
            />
          </FieldCard>
        </div>
      </ToggleCard>
    </div>
  );
}
