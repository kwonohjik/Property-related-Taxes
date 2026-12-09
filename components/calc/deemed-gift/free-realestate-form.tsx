"use client";

/** 증여로 보는 경우 §37 — 부동산 무상사용·담보 입력 폼 (단일/다기간 G2·G3 + 경정청구 G1). */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { resolveFreeLoanRate } from "@/lib/tax-engine/data/gift-deemed-rates";
import type { DeemedFormState } from "./shared";
import { SameClausePriorTable } from "./SameClausePriorTable";

type SetFn = (patch: Partial<DeemedFormState>) => void;

export function FreeRealEstateFields({ form, set }: { form: DeemedFormState; set: SetFn }) {
  const isFreeUse = form.freeSubType === "free_use";
  const multi = form.freePeriods !== undefined;
  const valueLabel = isFreeUse ? "부동산 가액" : "차입금";
  const periods = form.freePeriods ?? [];
  const updatePeriod = (i: number, patch: Partial<{ startDate: string; value: string; interest: string }>) =>
    set({ freePeriods: periods.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) });
  // §37② 적정 이자율 — 담보 이용 개시일(증여일) 기준 (엔진 `collateralRate`와 같은 표)
  const loanRate = form.giftDate ? resolveFreeLoanRate(form.giftDate) : undefined;
  const loanRateText = loanRate ? `${(loanRate.numer * 100) / loanRate.denom}%` : "개시일의 적정 이자율";
  return (
    <ToneCard tone="violet" bodyClassName="space-y-3">
      <RadioCardGroup
        lawLinks="상증법"
        name="free-subtype"
        tone="violet"
        layout="inline"
        value={form.freeSubType}
        onChange={(v) => set({ freeSubType: v })}
        options={[
          { value: "free_use", label: "무상 사용 (§37①)", testId: "free-subtype-free_use" },
          { value: "collateral", label: "무상 담보 (§37②)", testId: "free-subtype-collateral" },
        ]}
      />

      {/* §37① 괄호(「이하 이 조에서 같다」 — ②에도 미침) — 과세 제외 판정이라 가액 입력보다 먼저 */}
      <div data-testid="free-cohabit-toggle">
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.freeCohabit}
        onCheckedChange={(v) => set({ freeCohabit: v })}
        title="소유자와 함께 거주하는 주택 (딸린 토지 포함)"
        description={
          isFreeUse
            ? "켜면 과세하지 않습니다(§37① 괄호). 주택 일부에 점포 등이 있으면 주택 면적이 주택 외 면적보다 클 때만 전부를 주택으로 봅니다(상증령 §27⑦) — 그렇지 않으면 이 칸을 끄고 주택 외 부분의 가액만 입력하세요"
            : "켜면 과세하지 않습니다(§37① 괄호 — 「이하 이 조에서 같다」로 무상담보에도 적용)"
        }
      />
      </div>

      {/* 영 §27② — 여러 명이 함께 무상사용(2019.2.12. 이후 개시분). 부동산 가액에 이 사람 몫을 곱한다 */}
      {isFreeUse && (
        <div data-testid="free-joint-toggle">
          <ToggleCard
            lawLinks="상증법"
            tone="sky"
            checked={form.freeJointOn}
            onCheckedChange={(v) => set({ freeJointOn: v })}
            title="여러 명이 함께 사용 (상증령 §27②)"
            description="2019.2.12. 이후 개시분 — 이 사람 몫만큼만 부동산 가액에 반영합니다. 아래 부동산 가액은 부동산 전체 가액으로 입력하세요"
          >
            <div className="space-y-3">
              <RadioCardGroup
                name="free-joint-basis"
                tone="sky"
                layout="inline"
                value={form.freeJointBasis}
                onChange={(v) => set({ freeJointBasis: v })}
                options={[
                  { value: "area", label: "실제 사용면적이 분명함", testId: "free-joint-basis-area" },
                  { value: "equal", label: "사용면적이 분명하지 않음", testId: "free-joint-basis-equal" },
                ]}
              />
              {form.freeJointBasis === "area" ? (
                <>
                  <FieldCard label="이 사람의 사용면적" unit="㎡">
                    <DecimalInput value={form.freeJointOwnArea} onChange={(v) => set({ freeJointOwnArea: v })} data-testid="free-joint-own-area" />
                  </FieldCard>
                  <FieldCard label="부동산 전체 면적" unit="㎡">
                    <DecimalInput value={form.freeJointTotalArea} onChange={(v) => set({ freeJointTotalArea: v })} data-testid="free-joint-total-area" />
                  </FieldCard>
                </>
              ) : (
                <>
                  <FieldCard label="함께 쓰는 사람 수" unit="명" hint="각자 같은 면적을 쓴 것으로 봅니다">
                    <DecimalInput value={form.freeJointUserCount} onChange={(v) => set({ freeJointUserCount: v })} data-testid="free-joint-user-count" />
                  </FieldCard>
                  <FieldCard
                    label="이 사람 몫으로 보는 인원"
                    unit="명"
                    hint="소유자의 친족 등(상증령 §2의2①1호) 사용자가 2명 이상이면 그중 최근친(같으면 최연장자) 1명을 대표사용자로 보고 그 친족들 몫을 모두 그 사람에게 합칩니다(상증칙 §10①). 대표사용자가 아니면 1명"
                  >
                    <DecimalInput value={form.freeJointOwnCount} onChange={(v) => set({ freeJointOwnCount: v })} data-testid="free-joint-own-count" />
                  </FieldCard>
                </>
              )}
            </div>
          </ToggleCard>
        </div>
      )}

      {/* 다기간 토글 (3-state: undefined=단일 / [...]=다기간) — 시행령§27③(5년)·§27⑤(1년) 초과 */}
      <div data-testid="free-periods-toggle">
      <ToggleCard
        lawLinks="상증법"
        tone="amber"
        checked={multi}
        onCheckedChange={(v) => set({ freePeriods: v ? [{ startDate: "", value: "", interest: "" }] : undefined })}
        title={`다기간 입력 (${isFreeUse ? "5년" : "1년"} 초과)`}
        description="각 기간은 별개 증여 — 세액연결은 첫 기간(현재 증여)"
      >
        <div className="space-y-3">
          {periods.map((p, i) => (
            <div key={i} className="space-y-2 rounded-md border border-amber-200 bg-amber-50/60 p-2 dark:bg-amber-950/40" data-testid={`free-period-${i}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">기간 {i + 1}</span>
                {periods.length > 1 && (
                  <button type="button" className="text-xs text-rose-700 dark:text-rose-400" data-testid={`free-period-remove-${i}`} onClick={() => set({ freePeriods: periods.filter((_, idx) => idx !== i) })}>
                    삭제
                  </button>
                )}
              </div>
              <div className="space-y-1" data-testid={`free-period-date-wrap-${i}`}>
                <label className="block text-xs text-amber-700 dark:text-amber-300">개시일(증여일)</label>
                <DateInput value={p.startDate} onChange={(v) => updatePeriod(i, { startDate: v })} />
              </div>
              <CurrencyInput label={valueLabel} value={p.value} onChange={(v) => updatePeriod(i, { value: v })} placeholder={`${valueLabel} (원)`} />
              {!isFreeUse && <CurrencyInput label="실제 지급이자" value={p.interest} onChange={(v) => updatePeriod(i, { interest: v })} />}
            </div>
          ))}
          <button type="button" className="text-xs font-medium text-amber-700 dark:text-amber-300" data-testid="free-period-add" onClick={() => set({ freePeriods: [...periods, { startDate: "", value: "", interest: "" }] })}>
            + 기간 추가
          </button>
        </div>
      </ToggleCard>
      </div>

      {!multi &&
        (isFreeUse ? (
          <CurrencyInput label="부동산 가액" value={form.freePropertyValue} onChange={(v) => set({ freePropertyValue: v })} hint="5년 현가합이 1억 이상이면 과세 (연 2%·할인율 10%)" />
        ) : (
          <>
            <CurrencyInput label="차입금" value={form.freeLoanAmount} onChange={(v) => set({ freeLoanAmount: v })} hint={`차입이익(차입금×${loanRateText}−이자)이 1천만 이상이면 과세 — 적정 이자율은 담보 이용 개시일(증여일) 기준`} />
            <CurrencyInput label="실제 지급이자" value={form.freeInterest} onChange={(v) => set({ freeInterest: v })} />
          </>
        ))}

      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.freeRelated}
        onCheckedChange={(v) => set({ freeRelated: v })}
        title="특수관계인 간 거래"
        description="끄면 §37③ — 정당한 사유 없는 경우만 과세"
      />
      {!form.freeRelated && (
        <ToggleCard
          lawLinks="상증법"
          tone="amber"
          checked={form.freeJustifiable}
          onCheckedChange={(v) => set({ freeJustifiable: v })}
          title="거래관행상 정당한 사유 있음 (§37③)"
        />
      )}

      {/* §43²·영 §32의4 2호·2의2호 — 기준금액(1억·1천만원) 판정에만 합산. 다기간이면 첫 기간(당해 증여)만 */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="freePriorSameClauseRows"
        benefitHint={`같은 유형(${isFreeUse ? "부동산 무상사용 §37①" : "부동산 무상담보 §37②"})의 이익만 — ${isFreeUse ? "1억" : "1천만원"} 금액기준 판정에만 합산하고 과세는 이번 증여분입니다`}
      />

      {/* 경정청구(§79②1호·§81⑨) — 무상사용(분모 60월)·담보(분모 12월) 공통 */}
      <div data-testid="free-rect-toggle">
        <ToggleCard
          lawLinks="상증법"
          tone="emerald"
          checked={form.freeRectOn}
          onCheckedChange={(v) => set({ freeRectOn: v })}
          title="경정청구 계산 (소유자 사망·양도 등 중단)"
          description={`${isFreeUse ? "무상사용기간(5년)" : "담보이용기간(1년)"} 중 중단 시 잔여기간분 경정청구 (§79②1호)`}
        >
          <div className="space-y-2">
            <CurrencyInput label="증여세 산출세액" value={form.freeRectTax} onChange={(v) => set({ freeRectTax: v })} hint="세대생략 할증(§57) 포함" />
            <div className="space-y-1" data-testid="free-rect-giftdate-wrap">
              <label className="block text-xs text-emerald-700 dark:text-emerald-300">당초 증여일({isFreeUse ? "무상사용" : "담보이용"} 개시일)</label>
              <DateInput value={form.freeRectGiftDate} onChange={(v) => set({ freeRectGiftDate: v })} />
            </div>
            <div className="space-y-1" data-testid="free-rect-termdate-wrap">
              <label className="block text-xs text-emerald-700 dark:text-emerald-300">중단사유 발생일(소유자 사망·양도 등)</label>
              <DateInput value={form.freeRectTermDate} onChange={(v) => set({ freeRectTermDate: v })} />
            </div>
          </div>
        </ToggleCard>
      </div>
    </ToneCard>
  );
}
