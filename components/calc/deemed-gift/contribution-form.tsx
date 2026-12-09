"use client";

/** 증여로 보는 경우 — (10) 현물출자 §39의3 당사자 명부(roster) 입력 폼. capital-forms.tsx에서 분리(800줄 정책). */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { KiwoomValuationAutoFetchButton } from "@/components/calc/KiwoomValuationAutoFetchButton";
import type { DeemedFormState } from "./shared";
import { SameClausePriorTable } from "./SameClausePriorTable";
import { ValuationEventDateField } from "./capital-forms-shared";
import { valuationWindowOverride } from "./capital-forms-shared";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

type ConPartyItem = NonNullable<DeemedFormState["conParties"]>[number];
type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

/**
 * 현물출자 전·후 1주당 평가액의 기간 — 상증법 집행기준 39의3-29의3-3 (2) 표.
 * 상장 「후」는 납입일 이후 2개월이다. 자동조회는 기본이 전후 2개월이라, 사유발생일 칸에 납입일을 넣어야
 * 「상증령」§52의2②1호대로 다음날부터 2개월로 줄어든다(`resolveOverridePeriod` — 기준일 당일 사유=이전 사유).
 */
export const CON_PRE_PRICE_HINT =
  "주권상장법인은 현물출자 전 2개월이 되는 날부터 현물출자일 전일까지 2개월간 종가평균, 비상장법인은 시가 또는 보충적 평가액 (상증법 집행기준 39의3-29의3-3)";
export const CON_POST_PRICE_HINT =
  "현물출자 이후 2개월간 종가평균 (상증법 집행기준 39의3-29의3-3) — 자동조회 때는 위 사유발생일 칸에 현물출자 납입일을 넣으면 그 다음날부터 2개월로 조회합니다.";

function ConPartyRow({
  idx,
  party,
  isHigh,
  onChange,
  onRemove,
}: {
  idx: number;
  party: ConPartyItem;
  isHigh: boolean;
  onChange: (p: ConPartyItem) => void;
  onRemove: () => void;
}) {
  const RELATION_OPTIONS = [
    { value: "father", label: "부 (父)" },
    { value: "mother", label: "모 (母)" },
    { value: "grandparent", label: "조부모" },
    { value: "spouse", label: "배우자" },
    { value: "lineal_descendant", label: "직계비속" },
    { value: "sibling", label: "형제자매" },
    { value: "other_relative", label: "기타친족" },
    { value: "other", label: "기타" },
  ];
  const relLabel = RELATION_OPTIONS.find((o) => o.value === party.relation)?.label ?? "관계 선택";
  return (
    <div className="rounded-md border border-violet-200 bg-white dark:bg-gray-900 p-2 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          {isHigh ? `수증자 ${idx + 1}` : `증여자 ${idx + 1}`}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
          aria-label={`${idx + 1}번 행 삭제`}
        >
          삭제
        </button>
      </div>
      <input
        type="text"
        className="w-full rounded border border-gray-200 px-2 py-1 text-sm"
        placeholder={isHigh ? "수증자 성명 (선택)" : "증여자 성명 (선택)"}
        value={party.name}
        onChange={(e) => onChange({ ...party, name: e.target.value })}
        onFocus={(e) => e.target.select()}
        aria-label={isHigh ? `수증자 ${idx + 1} 성명` : `증여자 ${idx + 1} 성명`}
      />
      {/*
        저가·고가 모두 **현물출자 전 보유주식수**다 — 이 값은 `ContributionParty.preShares`로 들어가
        `base × preShares / preContribShares` 지분비율의 **분자**가 된다(검증도 Σ ≤ 현물출자 전 발행주식총수).
        고가에서 신주를 인수하는 쪽은 현물출자자(폼-전역 "인수 신주수")이지 수증자가 아니다.
      */}
      <CurrencyInput hideUnit
        label="현물출자 전 보유주식수"
        value={party.shares}
        onChange={(v) => onChange({ ...party, shares: v })}
        placeholder="주식수 입력"
      />
      {/* 관계 — RadioCardGroup 은 세로 레이아웃 디폴트로 지면 과다 → 드롭다운 대용 select */}
      <FieldCard label={isHigh ? "수증자와 현물출자자의 관계" : "증여자 관계"}>
        <select
          className="w-full rounded border border-gray-200 px-2 py-1 text-sm bg-white dark:bg-gray-900"
          value={party.relation}
          onChange={(e) => onChange({ ...party, relation: e.target.value as GiftDonorRelation | "" })}
          aria-label={`${idx + 1}번 관계`}
        >
          <option value="">-- 관계 선택 --</option>
          {RELATION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {party.relation && (
          <p className="mt-1 text-xs text-muted-foreground">{relLabel}</p>
        )}
      </FieldCard>
      {/* 「상증법」§2 9호·§4의2①·③ — 고가 명부만 수증자 명부다. 저가 명부(증여자)에는 두지 않는다
          (④가 같은 술어 isHigh로 거른다 — 저가로 바꿔도 남는 stale 값) */}
      {isHigh && (
        <ToggleCard
          variant="chip"
          tone="violet"
          checked={party.isForProfitCorp === true}
          onCheckedChange={(v) => onChange({ ...party, isForProfitCorp: v })}
          title="영리법인 수증자 (§4의2①·③ — 증여세 납세의무자 아님)"
          data-testid={`con-party-corp-${idx}`}
        />
      )}
      {/* §43²·영 §32의4 6호 — 금액기준(3억)은 고가(2호)에만 있다(영 §29의3②). ④도 isHigh로 거른다 */}
      {isHigh && (
        <CurrencyInput
          label="1년 이내 고가 현물출자로 얻은 이익 합계 (§43² · 선택)"
          value={party.priorSameClauseGain ?? ""}
          onChange={(v) => onChange({ ...party, priorSameClauseGain: v })}
          data-testid={`con-party-prior-${idx}`}
          hint="이 수증자가 증여일 전 1년 이내 고가 현물출자(①2호)로 얻은 이익 — 3억 금액기준 판정에만 더하고, 과세는 이번 이익입니다"
        />
      )}
    </div>
  );
}

/** (10) 현물출자 §39의3 — 저가인수(①1호) / 고가인수(①2호) */
export function ContributionFields({ form, set }: Props) {
  const isHigh = form.conCaseType === "high";
  const hasRoster = form.conParties !== undefined;
  const parties = form.conParties ?? [];

  // 총 당사자 주식수 합계 (로스터 ON일 때 참고용 표시)
  const sumShares = parties.reduce((acc, p) => {
    const n = parseInt(p.shares.replace(/,/g, ""), 10);
    return acc + (isNaN(n) ? 0 : n);
  }, 0);
  const preShares = parseInt(form.conPreShares.replace(/,/g, ""), 10);
  const sumExceedsBase = !isNaN(preShares) && preShares > 0 && sumShares > preShares;

  function addParty() {
    const emptyParty = { name: "", shares: "", relation: "" } as NonNullable<DeemedFormState["conParties"]>[number];
    set({ conParties: [...parties, emptyParty] });
  }
  function updateParty(idx: number, p: ConPartyItem) {
    const next = parties.map((row, i) => (i === idx ? p : row));
    set({ conParties: next });
  }
  function removeParty(idx: number) {
    const next = parties.filter((_, i) => i !== idx);
    set({ conParties: next });
  }

  return (
    <ToneCard tone="violet" bodyClassName="space-y-3">
      <RadioCardGroup
        lawLinks="상증법"
        name="con-case"
        tone="violet"
        layout="inline"
        value={form.conCaseType}
        onChange={(v) => set({ conCaseType: v })}
        options={[
          { value: "low", label: "저가 인수 (①1호)", testId: "con-case-low" },
          { value: "high", label: "고가 인수 (①2호)", testId: "con-case-high" },
        ]}
      />
      <CurrencyInput
        label="현물출자 전 1주당 평가가액"
        value={form.conPrePrice}
        onChange={(v) => set({ conPrePrice: v })}
        hint={CON_PRE_PRICE_HINT}
      />
      <CurrencyInput hideUnit label="현물출자 전 발행주식총수" value={form.conPreShares} onChange={(v) => set({ conPreShares: v })} placeholder="현물출자 전 발행주식총수" />
      <CurrencyInput label="신주 1주당 인수가액" value={form.conNewPrice} onChange={(v) => set({ conNewPrice: v })} />
      <CurrencyInput hideUnit label="현물출자 주식수" value={form.conContributedShares} onChange={(v) => set({ conContributedShares: v })} placeholder="현물출자 주식수" />
      <CurrencyInput hideUnit label={isHigh ? "인수 신주수" : "배정받은 신주수"} value={form.conAllocatedShares} onChange={(v) => set({ conAllocatedShares: v })} placeholder={isHigh ? "인수 신주수" : "배정받은 신주수"} />

      {/* 상장 단서 — 신주수 직후(공모 제외가 그 신주수에 걸린다). UI 순서 = 로직 순서 */}
      <ToggleCard
        lawLinks="상증법"
        tone="emerald"
        checked={form.conIsListed}
        onCheckedChange={(v) => set({ conIsListed: v })}
        title="주권상장법인등 (§29②1가·3나 단서 준용)"
        description={
          isHigh
            ? "고가: 종가평균과 산식 이론값 중 큰 금액 — 평가액이 산식값보다 크면 평가액"
            : "저가: 종가평균과 산식 이론값 중 작은 금액 — 평가액이 산식값보다 적으면 평가액"
        }
      >
        {/* §63①1가 종가평균 키움 자동조회 (선택) — 평가기준일 = 증여일 = 현물출자 납입일(법 §39의3① 본문) */}
        <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2 dark:bg-emerald-950/40">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            §63①1가 종가평균 자동조회 (키움, 선택)
          </p>
          <input
            type="text"
            inputMode="text"
            maxLength={6}
            value={form.conStockCode}
            onChange={(e) => set({ conStockCode: e.target.value.toUpperCase() })}
            placeholder="종목코드 6자리"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            aria-label="현물출자 법인 종목코드"
            data-testid="con-stock-code"
          />
          <p className="text-xs text-muted-foreground">
            평가기준일은 상단에 입력한 <b>증여일(현물출자 납입일)</b>
            {form.giftDate ? ` — ${form.giftDate}` : " — 미입력"} 을 사용합니다.
          </p>
          <ValuationEventDateField
            value={form.conValuationEventDate}
            onChange={(v) => set({ conValuationEventDate: v })}
            testId="con-stock-code-event-date"
          />
          <KiwoomValuationAutoFetchButton
            variant="card"
            stockCode={form.conStockCode}
            valuationDate={form.giftDate}
            {...valuationWindowOverride(form.giftDate, form.conValuationEventDate)}
            onFill={(patch) => set({ conListedMarketAvg: String(patch.listedStockAvgPrice) })}
          />
        </div>
        <CurrencyInput
          label="현물출자 후 1주당 평가가액"
          value={form.conListedMarketAvg}
          onChange={(v) => set({ conListedMarketAvg: v })}
          placeholder="현물출자 이후 2개월 종가평균 (원)"
          hint={CON_POST_PRICE_HINT}
        />
        <CurrencyInput hideUnit
          label="일반공모 배정 신주수"
          value={form.conPublicOfferingShares}
          onChange={(v) => set({ conPublicOfferingShares: v })}
          placeholder="자본시장법 §165의6①3 방식 배정분 — 없으면 비워두세요"
        />
        <p className="text-xs text-muted-foreground">
          종가평균은 상증법 §63①1가에 따라 산정합니다. 증자·합병 등으로 그 평균이 부적당하면 위 사유발생일을
          넣어 상증령 §52의2②로 조회 기간을 줄이세요(비우면 전후 2개월 전체).
          일반공모 배정분은 이익 계산의 신주수에서 제외됩니다.
        </p>
      </ToggleCard>

      {/* 고가: 비율 단일 경로(roster 無) 또는 roster 경로 */}
      {isHigh && !hasRoster && (
        <FieldCard label="현물출자자 특수관계인 주주등 지분비율" hint="고가인수 시 비율 가중 — 당사자를 직접 명시하려면 아래 명부 토글을 활성화" unit="%">
          <DecimalInput value={form.conRelatedRatioPct} onChange={(v) => set({ conRelatedRatioPct: v })} />
        </FieldCard>
      )}

      {/* §43²·영 §32의4 6호 — 고가 + 명부 없음. 저가(1호)는 금액기준이 없어 표가 없다 */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="conPriorSameClauseRows"
        benefitHint="같은 호(고가인수 §39의3①2호)의 이익만 — 3억 금액기준 판정에만 합산하고 과세는 이번 현물출자분입니다"
      />

      {/* 저가: 소액주주 의제 토글 (roster 無 시) */}
      {!isHigh && !hasRoster && (
        <ToggleCard
          lawLinks="상증법"
          tone="violet"
          checked={form.conSmallImputation}
          onCheckedChange={(v) => set({ conSmallImputation: v })}
          title="소액주주 1인 의제 (§39의3②)"
          description="이익을 증여한 소액주주(1%·액면3억 미만)가 2명 이상이면 1명으로 보고 계산"
        />
      )}

      {/* 당사자 명부 토글 — 3-state: undefined=OFF / []=ON빈 / [{...}]=데이터 */}
      <ToggleCard
        tone="violet"
        checked={hasRoster}
        onCheckedChange={(on) =>
          set({ conParties: on ? [] : undefined })
        }
        title={isHigh ? "수증자 명부 직접 입력 (선택)" : "증여자 명부 직접 입력 (선택)"}
        description={
          isHigh
            ? "이익을 받은 기존 주주(수증자)를 명시하면 1인별 이익·관계별 세액 자동 계산"
            : "현물출자자 外 이익을 증여한 기존 주주를 명시하면 인별 증여이익·증여세 자동 연동"
        }
      />

      {hasRoster && (
        <div className="space-y-2 mt-1">
          {parties.length === 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded px-2 py-1">
              {isHigh ? "수증자" : "증여자"}를 1명 이상 추가하세요.
            </p>
          )}
          {parties.map((p, i) => (
            <ConPartyRow
              key={i}
              idx={i}
              party={p}
              isHigh={isHigh}
              onChange={(next) => updateParty(i, next)}
              onRemove={() => removeParty(i)}
            />
          ))}
          <button
            type="button"
            onClick={addParty}
            className="w-full rounded-md border border-dashed border-violet-300 px-3 py-1.5 text-xs text-violet-700 hover:bg-violet-50 dark:text-violet-400"
          >
            + {isHigh ? "수증자" : "증여자"} 추가
          </button>
          {parties.length > 0 && (
            <p className="text-xs text-muted-foreground text-right">
              합계 주식수: {sumShares.toLocaleString("ko-KR")}주
              {sumExceedsBase && (
                <span className="ml-1 text-rose-700 dark:text-rose-400">(기준 주식수 초과)</span>
              )}
            </p>
          )}
        </div>
      )}
    </ToneCard>
  );
}
