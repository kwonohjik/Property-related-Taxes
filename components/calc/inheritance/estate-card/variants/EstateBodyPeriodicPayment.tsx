"use client";

/**
 * EstateBodyPeriodicPayment — 정기금을 받을 권리 본체 입력
 *
 * 상증법 §65①·상증령 §62.
 *   유기(finite)  = Σ 각연도 정기금/(1+이자율)ⁿ (1년분×20 한도)
 *   무기(perpetual) = 1년분 × 20
 *   종신(lifetime) = 기대여명 연수(2011.1.1. 전 상속·증여분은 75세까지)까지 현가합
 * 이자율·일시금 단서·종신 연수 시기 판정은 엔진(property-valuation-periodic) 단일 소스.
 * 잔존연수는 lib/calc가 periodicRemainingYears로 합성 주입(평가기준일~만기/기대여명).
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import type { AnnuityKindType } from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  PERIODIC_LIFE_EXPECTANCY_START,
  resolvePeriodicRate,
} from "@/lib/tax-engine/property-valuation-periodic";
import { SURRENDER_PROVISO_START } from "@/lib/tax-engine/valuation-annuity-core";
import { PERIODIC_RATE_UNVERIFIED_NOTICE } from "@/lib/tax-engine/property-valuation-periodic";
import { EstateBodySection } from "./EstateBodySection";
import { makePatcher } from "./EstateBodyHelpers";
import type { VariantBodyProps } from "./types";

const TEXT_INPUT_CLASS =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const KIND_OPTIONS: { value: AnnuityKindType; label: string; description: string }[] = [
  { value: "finite", label: "유기정기금", description: "잔존기간 현가합 (1년분×20 한도, §62 1호)" },
  { value: "perpetual", label: "무기정기금", description: "1년분 × 20 (§62 2호)" },
  { value: "lifetime", label: "종신정기금", description: "기대여명 연수 현가합 (§62 3호)" },
];

const FREQUENCY_OPTIONS = [
  { value: "annual", label: "연 단위 수령", description: "각 연도분을 1년차부터 현재가치로 할인" },
  { value: "monthly", label: "매월 수령", description: "첫 1년분은 단순 합계, 그 뒤는 기대여명 − 1년까지 할인 (재산세과-313)" },
];

export function EstateBodyPeriodicPayment({ item, onUpdate, valuationDate }: VariantBodyProps) {
  const set = makePatcher(item, onUpdate);
  const type = item.periodicAnnuityType ?? "finite";
  const rate = resolvePeriodicRate(valuationDate);
  const isPre2011 = !!valuationDate && valuationDate < PERIODIC_LIFE_EXPECTANCY_START;
  const surrenderInForce = !valuationDate || valuationDate >= SURRENDER_PROVISO_START;

  return (
    <div data-testid={`estate-body-variant-periodic_payment-${item.id}`} className="space-y-3">
      <EstateBodySection title="정기금받을권리 평가" subtitle="상증법 §65①·상증령 §62 — 정기금을 받을 권리">
        {/* 자산명 */}
        <FieldCard label="자산 명칭">
          <input
            type="text"
            value={item.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="선택 입력 (예: ○○연금 수급권)"
            className={TEXT_INPUT_CLASS}
          />
        </FieldCard>

        {/* ① 정기금 종류 */}
        <FieldCard label="정기금 종류">
          <RadioCardGroup
            name={`periodic-kind-${item.id}`}
            options={KIND_OPTIONS}
            value={type}
            // 연수 직접 입력 칸은 종신에만 있다 — 종류를 바꾸면 비워 숨은 값이 만기일 연수를 덮지 않게 한다
            onChange={(v) => set({ periodicAnnuityType: v as AnnuityKindType, periodicRemainingYearsOverride: undefined })}
            tone="emerald"
          />
        </FieldCard>
        <ToneCard tone="amber" title="최저 지급보증기간이 있는 종신연금" className="py-2">
          <p data-testid={`periodic-guarantee-notice-${item.id}`} className="text-xs">
            종신연금이라도 보증기간 동안은 수급자의 사망과 관계없이 지급이 보장되면 그 기간까지의 정기금은
            유기정기금으로 평가합니다(서면인터넷방문상담4팀-3280, 2006.9.26. · 조심2010서0219, 2010.11.12.). 이 경우 「유기정기금」을 고르고
            보증기간 만료일을 만기일로 입력하세요.
          </p>
        </ToneCard>

        {/* ② 1년분 정기금액 */}
        <FieldCard label="1년분 정기금액" unit="원" hint="연간 받을 정기금 합계">
          <CurrencyInput
            label="1년분 정기금액"
            value={item.periodicAnnualAmount != null ? String(item.periodicAnnualAmount) : ""}
            onChange={(v) => set({ periodicAnnualAmount: parseAmount(v) || undefined })}
            hideLabel
            hideUnit
            data-testid={`periodic-annual-${item.id}`}
          />
        </FieldCard>

        {/* ③ 기간 — 유기: 만기일 / 종신: 지급 주기·성별·나이·연수 직접 입력 / 무기: 없음 */}
        {type === "finite" && (
          <FieldCard label="정기금 만기일" hint="평가기준일~만기까지 잔존연수 산정">
            <div data-testid={`periodic-maturity-${item.id}`}>
              <DateInput
                value={typeof item.periodicMaturityDate === "string" ? item.periodicMaturityDate : ""}
                onChange={(v) => set({ periodicMaturityDate: v || undefined })}
              />
            </div>
          </FieldCard>
        )}
        {type === "lifetime" && (
          <>
            {/* 재산세과-313(2011.6.29.)은 기대여명 기준 해석 — 2011.1.1. 이후분에만 (엔진도 같은 기준) */}
            {!isPre2011 && (
              <FieldCard label="지급 주기">
                <RadioCardGroup
                  name={`periodic-frequency-${item.id}`}
                  options={FREQUENCY_OPTIONS}
                  value={item.periodicPaymentFrequency ?? "annual"}
                  onChange={(v) => set({ periodicPaymentFrequency: v as "annual" | "monthly" })}
                  tone="sky"
                />
              </FieldCard>
            )}
            <div className="grid grid-cols-2 gap-2">
              {!isPre2011 && (
                <FieldCard label="수급자 성별">
                  <RadioCardGroup
                    name={`periodic-gender-${item.id}`}
                    options={[{ value: "male", label: "남" }, { value: "female", label: "여" }]}
                    value={item.periodicBeneficiaryGender ?? ""}
                    onChange={(v) => set({ periodicBeneficiaryGender: v as "male" | "female" })}
                    tone="sky"
                    layout="inline"
                  />
                </FieldCard>
              )}
              <FieldCard
                label="수급자 나이"
                unit="세"
                hint={isPre2011 ? "2010.12.31. 이전 상속·증여분 — 75세까지의 기간으로 평가 (75세 이상이면 0원)" : undefined}
              >
                <div data-testid={`periodic-age-${item.id}`}>
                  <DecimalInput
                    value={item.periodicBeneficiaryAge != null ? String(item.periodicBeneficiaryAge) : ""}
                    onChange={(v) => set({ periodicBeneficiaryAge: parseDecimal(v) || undefined })}
                  />
                </div>
              </FieldCard>
            </div>
            <FieldCard
                label={isPre2011 ? "연수 직접 입력 (선택)" : "기대여명 연수 직접 입력 (선택)"}
                unit="년"
                hint={
                  isPre2011
                    ? "비워 두면 75세에서 수급자 나이를 뺀 연수를 씁니다."
                    : "비워 두면 통계청 2023년 생명표의 성별·연령별 기대여명(소수점 이하 버림)을 씁니다. 평가기준일에 적용되는 생명표의 연수가 다르면 그 연수를 입력하세요."
                }
              >
                <div data-testid={`periodic-years-override-${item.id}`}>
                  <DecimalInput
                    value={item.periodicRemainingYearsOverride != null ? String(item.periodicRemainingYearsOverride) : ""}
                    onChange={(v) => {
                      const n = parseDecimal(v);
                      set({ periodicRemainingYearsOverride: v.trim() === "" || Number.isNaN(n) ? undefined : n });
                    }}
                  />
                </div>
              </FieldCard>
          </>
        )}

        {/* ④ 해지·철회 일시금 — 2019.2.12. 이후 상속·증여분부터 */}
        {surrenderInForce ? (
          <FieldCard label="해지·철회·취소 일시금" unit="원" hint="평가기준일 현재 받을 수 있는 일시금 (평가액보다 크면 일시금 적용, §62 본문 단서)">
            <CurrencyInput
              label="해지 일시금"
              value={item.periodicSurrenderValue != null ? String(item.periodicSurrenderValue) : ""}
              onChange={(v) => set({ periodicSurrenderValue: parseAmount(v) || undefined })}
              hideLabel
              hideUnit
              data-testid={`periodic-surrender-${item.id}`}
            />
          </FieldCard>
        ) : (
          <p data-testid={`periodic-surrender-pre2019-${item.id}`} className="text-xs text-muted-foreground">
            해지·철회·취소 일시금과 비교하는 단서(§62 본문 단서)는 2019.2.12. 이후 상속·증여분부터 적용되어 이 평가에는 쓰지 않습니다.
          </p>
        )}

        <p data-testid={`periodic-rate-note-${item.id}`} className="text-xs text-sky-700 dark:text-sky-400">
          {rate
            ? `유기 = 현가합(1년분×20 한도) / 무기 = 1년분×20 / 종신 = ${isPre2011 ? "75세까지" : "기대여명"} 현가합 (이자율 연 ${rate.label}, 상증칙 §19의2)`
            : "2003.12.31. 이전 상속·증여분은 종전 §62로 평가하며 이 계산기는 지원하지 않습니다."}
        </p>
        {/* 6.5% — 고시 원문 미대조 안내(무기정기금은 이자율 미사용) */}
        {rate?.unverified && type !== "perpetual" && (
          <ToneCard tone="amber" title="이자율 근거 확인 필요" className="py-2">
            <p data-testid={`periodic-rate-unverified-${item.id}`} className="text-xs">
              {PERIODIC_RATE_UNVERIFIED_NOTICE}
            </p>
          </ToneCard>
        )}
      </EstateBodySection>
    </div>
  );
}
