"use client";

/** 증여로 보는 경우 — (8-3) 전환주식 §39①3호 입력 폼. capital-forms.tsx에서 분리(800줄 정책). */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import type { DeemedFormState } from "./shared";
import { CI_SHARES_LABEL, ciSharesHint, ListedAvgAutoFetch, ALLOCATION_METHOD_OPTIONS, allocationMethodHint, type Props, type SetFn } from "./capital-forms-shared";
import { FOR_PROFIT_CORP_DONEE_REFS } from "./capital-forms-shared";
import { THIRD_PARTY_UNDERWRITER_NOTE } from "./capital-forms-shared";
import { ciRelatedPerDonorHint } from "./capital-forms-shared";
import { statuteFixesShareholderStatus } from "@/lib/tax-engine/gift-deemed/taxpayer-gate";
import { capitalBranchNeedsRelatedParty } from "@/lib/tax-engine/gift-deemed/capital-helpers";

const CS_SECTION_TONE = {
  sky: { box: "border-sky-200 bg-sky-50/40 dark:bg-sky-950/40", badge: "bg-sky-200 text-sky-800", title: "text-sky-700 dark:text-sky-300" },
  amber: { box: "border-amber-200 bg-amber-50/40 dark:bg-amber-950/40", badge: "bg-amber-200 text-amber-800", title: "text-amber-700 dark:text-amber-300" },
} as const;

type CsKeys = {
  prePrice: keyof DeemedFormState;
  preShares: keyof DeemedFormState;
  newPrice: keyof DeemedFormState;
  issuedShares: keyof DeemedFormState;
  forfeitedShares: keyof DeemedFormState;
  relatedAcquired: keyof DeemedFormState;
  ratioDenom: keyof DeemedFormState;
  equalIssue: keyof DeemedFormState;
  postHeld: keyof DeemedFormState;
  postTotal: keyof DeemedFormState;
  isListed: keyof DeemedFormState;
  listedMarketAvg: keyof DeemedFormState;
  valuationEventDate: keyof DeemedFormState;
  allocationMethod: keyof DeemedFormState;
  hasRelated: keyof DeemedFormState;
};

/** 전환주식 한 시점(전환/발행)의 §29②1~5 산식 입력 구간 */
function CsNumericSection({
  form,
  set,
  ph,
  tone,
  num,
  title,
  keys,
  newPriceLabel,
  sharesLabel,
  needsRatio,
  needsLowDanmok,
  stockCode,
  onStockCode,
  valuationDate,
  dateLabel,
  stockCodeTestId,
  onValuationDate,
  underwriterPriceKey,
}: {
  form: DeemedFormState;
  set: SetFn;
  ph: string;
  tone: keyof typeof CS_SECTION_TONE;
  num: number;
  title: string;
  keys: CsKeys;
  newPriceLabel: string;
  sharesLabel: string;
  needsRatio: boolean;
  needsLowDanmok: boolean;
  stockCode: string;
  onStockCode: (v: string) => void;
  valuationDate: string;
  dateLabel: string;
  stockCodeTestId: string;
  onValuationDate?: (v: string) => void;
  /** 「상증령」§29④ 인수인 매입가 칸 — 발행 시점 · 저가 다목일 때만 넘긴다 */
  underwriterPriceKey?: keyof DeemedFormState;
}) {
  const t = CS_SECTION_TONE[tone];
  const legId = keys.hasRelated === "csIssueHasRelated" ? "issue" : "conv";
  const v = (k: keyof DeemedFormState) => String(form[k]);
  const on = (k: keyof DeemedFormState) => (val: string) => set({ [k]: val } as Partial<DeemedFormState>);
  return (
    <div className={`space-y-2 rounded-lg border ${t.box} p-3`}>
      <div className="flex items-center gap-2">
        <span className={`flex h-5 w-5 items-center justify-center rounded-full ${t.badge} text-micro font-bold select-none`}>{num}</span>
        <p className={`text-xs font-semibold ${t.title}`}>{title}</p>
      </div>
      {/* 발행일은 상장 여부와 무관하게 받는다 — 종가평균 기준일이기 전에 §39①3호 **적용 요건**이다
          (「상증법」 법률 제14388호 부칙 §5②). 종전에는 상장 토글 안에만 있어 비상장이면 입력 경로가 없었다. */}
      {onValuationDate && (
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">전환주식 발행일</label>
          <DateInput value={valuationDate} onChange={onValuationDate} data-testid="cs-issuance-date" />
          <p className="mt-1 text-xs text-muted-foreground">
            2017.1.1. 전에 발행한 전환주식은 전환이 그 뒤여도 §39①3호를 적용하지 않습니다(법률 제14388호 부칙 §5②).
          </p>
        </div>
      )}
      <CurrencyInput label="증자 전 1주당 평가가액" value={v(keys.prePrice)} onChange={on(keys.prePrice)} placeholder={`${ph} 증자 전 1주당 평가가액 (원)`} hint="「상증법」 §60·§63 평가액입니다. 최대주주등 주식이어도 **§63③ 최대주주 할증을 가산하지 않습니다** — 「상증령」 §53⑧3호가 「제29조에 따른 이익을 계산하는 경우」를 할증 대상에서 제외합니다" />
      <CurrencyInput hideUnit label="증자 전 발행주식총수" value={v(keys.preShares)} onChange={on(keys.preShares)} placeholder={`${ph} 증자 전 발행주식총수`} />
      <CurrencyInput label={newPriceLabel} value={v(keys.newPrice)} onChange={on(keys.newPrice)} placeholder={`${ph} ${newPriceLabel} (원)`} />
      {underwriterPriceKey && (
        <CurrencyInput
          label="인수인으로부터 취득한 1주당 가액"
          value={v(underwriterPriceKey)}
          onChange={on(underwriterPriceKey)}
          placeholder={`${ph} 인수인으로부터 취득한 1주당 가액 (원)`}
          hint="인수인(또는 제3자에게 취득시킬 목적으로 취득한 자)을 거쳐 전환주식을 인수·취득했다면 그에게 지급한 1주당 가액입니다. 발행 시점 이익은 «증자 후 1주당 가액(발행가 기준) − 이 가액»입니다. 직접 배정받았으면 비워 두세요"
        />
      )}
      <CurrencyInput hideUnit label="증자 주식수" value={v(keys.issuedShares)} onChange={on(keys.issuedShares)} placeholder={`${ph} 증자 주식수`} />
      <CurrencyInput hideUnit label={sharesLabel} value={v(keys.forfeitedShares)} onChange={on(keys.forfeitedShares)} placeholder={`${ph} ${sharesLabel}`} hint={ciSharesHint(form.csDirection, form.csSubType)} />
      {/* 발행 뒤 양수인이 전환한 경우(사용자 결정 2026-12-04) — 명문·해석례 없음(KoreanLaw MCP 조회).
          근거는 조심 2023서10122가 인용한 기재부 2017 개정안 설명: 저가 = (전환 당시 교부받은 주식 평가가액 −
          당초 증자 시 주식 평가가액) × 교부받은 주식수. 고가 산식은 실권주주 쪽 수량이라 이 안내를 붙이지 않는다. */}
      {legId === "issue" && form.csDirection === "low" && (
        <ToneCard tone="amber">
          <p className="text-xs" data-testid="cs-issue-transferee-qty-note">
            발행 뒤 전환주식을 넘겨받아 전환했다면(발행 당시 배정받은 주식이 없다면) 이 칸에도 전환해 교부받은 주식수를 넣으세요. 발행 시점 이익을 같은 주식수로 계산해야 전환 시점 이익에서 같은 주식분을 뺍니다. 명문 규정·해석례는 없고 기재부 2017년 개정안 설명(교부받은 주식수 기준)에 따른 것이라 확인이 필요합니다.
          </p>
        </ToneCard>
      )}
      <RadioCardGroup
        lawLinks="상증법"
        name={`cs-alloc-method-${ph}`}
        tone="rose"
        value={form[keys.allocationMethod] as DeemedFormState["ciAllocationMethod"]}
        onChange={(val) => set({ [keys.allocationMethod]: val } as Partial<DeemedFormState>)}
        options={ALLOCATION_METHOD_OPTIONS.map((o) => ({ ...o, testId: `cs-alloc-method-${ph}-${o.value}` }))}
      />
      <p className="text-xs text-muted-foreground">
        {allocationMethodHint(form[keys.allocationMethod] as DeemedFormState["ciAllocationMethod"], {
          isListed: form[keys.isListed] === true,
          leg: keys.allocationMethod === "csIssueAllocationMethod" ? "issuance" : "conversion",
        })}
      </p>
      <ToggleCard
        lawLinks="상증령"
        tone="emerald"
        checked={form[keys.isListed] === true}
        onCheckedChange={(val) => set({ [keys.isListed]: val } as Partial<DeemedFormState>)}
        title={`${ph} 시점 주권상장법인등 (§29②1가·3나 단서)`}
        description="§29②6이 §29②1~5를 상속하므로 시점별로 각각 판정합니다"
      >
        <ListedAvgAutoFetch
          stockCode={stockCode}
          onStockCode={onStockCode}
          valuationDate={valuationDate}
          dateLabel={dateLabel}
          onFill={(val) => on(keys.listedMarketAvg)(val)}
          testId={stockCodeTestId}
          eventDate={v(keys.valuationEventDate)}
          onEventDate={on(keys.valuationEventDate)}
        />
        <CurrencyInput
          label="증자 후 1주당 평가가액"
          value={v(keys.listedMarketAvg)}
          onChange={on(keys.listedMarketAvg)}
          placeholder={`${ph} 시점 전후 각 2개월 종가평균 (원)`}
        />
      </ToggleCard>
      {/* 시점별 특수관계(사용자 결정 2026-12-03) — 특수관계 인자가 있는 갈래에서만 토글을 둔다.
          끄면 이 시점의 특수관계 전용 칸을 숨기고(값은 지우지 않는다) 엔진이 이 시점 이익을 0으로 본다. */}
      {(needsRatio || needsLowDanmok) && (
        <ToggleCard
          lawLinks="상증법"
          tone="violet"
          checked={form[keys.hasRelated] !== false}
          onCheckedChange={(val) => set({ [keys.hasRelated]: val } as Partial<DeemedFormState>)}
          title={`${ph} 시점에 특수관계 있음`}
          description={`이 시점의 사실로 판정합니다(상증령 §29②6호 가목·나목은 시점마다 제1호~제5호를 적용). 끄면 ${ph} 시점의 특수관계 의존 이익을 0으로 계산하고 아래 칸을 받지 않습니다.`}
          data-testid={`cs-${legId}-has-related`}
        >
      {needsRatio && (
        <>
          <CurrencyInput hideUnit label="특수관계인이 인수한 신주수" value={v(keys.relatedAcquired)} onChange={on(keys.relatedAcquired)} hint={ciRelatedPerDonorHint(form.csDirection, form.csSubType)} placeholder={`${ph} 특수관계인이 인수한 신주수`} />
          <CurrencyInput hideUnit label="분모 신주수" value={v(keys.ratioDenom)} onChange={on(keys.ratioDenom)} placeholder={`${ph} 분모 신주수`} />
        </>
      )}
      {needsLowDanmok && (
        <>
          <CurrencyInput hideUnit label="균등증자 가정 증가주식수" value={v(keys.equalIssue)} onChange={on(keys.equalIssue)} hint="나목의 증자 후 1주당 가액은 «균등하게 증자했다면 늘었을 주식수» 기준입니다" />
          <CurrencyInput hideUnit label="신주인수자의 특수관계인의 실권주수" value={v(keys.relatedAcquired)} onChange={on(keys.relatedAcquired)} hint={ciRelatedPerDonorHint("low", "no_realloc")} placeholder={`${ph} 특수관계인 실권주 주식수`} />
          <CurrencyInput hideUnit label="증자 후 신주인수자 보유주식수" value={v(keys.postHeld)} onChange={on(keys.postHeld)} placeholder={`${ph} 증자 후 보유주식수`} />
          <CurrencyInput hideUnit label="증자 후 발행주식총수" value={v(keys.postTotal)} onChange={on(keys.postTotal)} placeholder={`${ph} 증자 후 발행주식총수`} />
        </>
      )}
        </ToggleCard>
      )}
      {legId === "issue" && (needsRatio || needsLowDanmok) && form[keys.hasRelated] === false && (
        <ToneCard tone="amber">
          <p className="text-xs" data-testid="cs-issue-no-related-warning">
            발행 시점을 특수관계 없음으로 두면 차감할 이익이 0이 되어 전환 시점 이익이 그대로 증여재산가액이 됩니다.
          </p>
        </ToneCard>
      )}
    </div>
  );
}

/** (8-3) 전환주식 §39①3호 — 전환 시점 − 발행 시점 이익 (시행령 §29②6) */
export function ConvertibleStockFields({ form, set }: Props) {
  const isHigh = form.csDirection === "high";
  const needsRatio = isHigh; // 1-A — 고가 전 subType(가목 §29②3호 다목 포함)
  const needsLowDanmok = !isHigh && form.csSubType === "no_realloc"; // §29②2호 다목
  // 시점별 특수관계 토글이 듣는 갈래 — 엔진과 같은 술어(needsRatio || needsLowDanmok와 같은 값)
  const relationApplies = capitalBranchNeedsRelatedParty(form.csDirection, form.csSubType);
  const sharesLabel = CI_SHARES_LABEL[form.csDirection][form.csSubType];
  return (
    <ToneCard tone="rose" bodyClassName="space-y-3">
      <RadioCardGroup
        lawLinks="상증법"
        name="cs-direction"
        tone="rose"
        layout="inline"
        value={form.csDirection}
        onChange={(v) => set({ csDirection: v })}
        options={[
          { value: "low", label: "저가발행 (3호 가목)", testId: "cs-direction-low" },
          { value: "high", label: "고가발행 (3호 나목)", testId: "cs-direction-high" },
        ]}
      />
      <RadioCardGroup
        lawLinks="상증법"
        name="cs-subtype"
        tone="rose"
        value={form.csSubType}
        onChange={(v) => set({ csSubType: v })}
        options={[
          { value: "forfeited_realloc", label: "실권주 재배정 (가목)", testId: "cs-subtype-forfeited_realloc" },
          { value: "third_party", label: "제3자 직접배정 (다목)", description: THIRD_PARTY_UNDERWRITER_NOTE, testId: "cs-subtype-third_party" },
          { value: "excess", label: "초과배정 (라목)", testId: "cs-subtype-excess" },
          { value: "no_realloc", label: "실권주 미배정 (나목)", testId: "cs-subtype-no_realloc" },
        ]}
      />
      <p className="text-xs text-muted-foreground">증여이익 = 전환 시점 이익 − 발행 시점 이익 (음수면 0)</p>
      {!relationApplies && (
        <p className="text-xs text-muted-foreground" data-testid="cs-relation-na-note">
          이 목은 특수관계 요건이 없어 시점별 특수관계 판정이 없습니다(「상증령」§29②1호).
        </p>
      )}
      <CsNumericSection
        form={form}
        set={set}
        ph="전환"
        tone="sky"
        num={1}
        title="전환 시점 (교부받은 주식 기준)"
        newPriceLabel="1주당 전환가액등"
        sharesLabel={sharesLabel}
        needsRatio={needsRatio}
        needsLowDanmok={needsLowDanmok}
        stockCode={form.csStockCode}
        onStockCode={(val) => set({ csStockCode: val })}
        valuationDate={form.giftDate}
        dateLabel="증여일 = 전환한 날 (상증령 §29①2호)"
        stockCodeTestId="cs-stock-code"
        keys={{
          prePrice: "csConvPrePrice",
          preShares: "csConvPreShares",
          newPrice: "csConvNewPrice",
          issuedShares: "csConvIssuedShares",
          forfeitedShares: "csConvForfeitedShares",
          relatedAcquired: "csConvRelatedAcquiredShares",
          ratioDenom: "csConvRatioDenomShares",
          equalIssue: "csConvEqualIssueShares",
          postHeld: "csConvPostHeldShares",
          postTotal: "csConvPostTotalShares",
          isListed: "csConvIsListed",
          listedMarketAvg: "csConvListedMarketAvg",
          valuationEventDate: "csConvValuationEventDate",
          allocationMethod: "csConvAllocationMethod",
          hasRelated: "csConvHasRelated",
        }}
      />
      <CsNumericSection
        form={form}
        set={set}
        ph="발행"
        tone="amber"
        num={2}
        title="발행 시점 (전환주식 발행 당시)"
        newPriceLabel="신주 1주당 인수가액"
        sharesLabel={sharesLabel}
        needsRatio={needsRatio}
        needsLowDanmok={needsLowDanmok}
        stockCode={form.csStockCode}
        onStockCode={(val) => set({ csStockCode: val })}
        valuationDate={form.csIssuanceDate}
        dateLabel="전환주식 발행 당시 (상증령 §29②6나 — 증여일과 다르다)"
        stockCodeTestId="cs-issue-stock-code"
        onValuationDate={(val) => set({ csIssuanceDate: val })}
        underwriterPriceKey={!isHigh && form.csSubType === "third_party" ? "csIssueUnderwriterPrice" : undefined}
        keys={{
          prePrice: "csIssuePrePrice",
          preShares: "csIssuePreShares",
          newPrice: "csIssueNewPrice",
          issuedShares: "csIssueIssuedShares",
          forfeitedShares: "csIssueForfeitedShares",
          relatedAcquired: "csIssueRelatedAcquiredShares",
          ratioDenom: "csIssueRatioDenomShares",
          equalIssue: "csIssueEqualIssueShares",
          postHeld: "csIssuePostHeldShares",
          postTotal: "csIssuePostTotalShares",
          isListed: "csIssueIsListed",
          listedMarketAvg: "csIssueListedMarketAvg",
          valuationEventDate: "csIssueValuationEventDate",
          allocationMethod: "csIssueAllocationMethod",
          hasRelated: "csIssueHasRelated",
        }}
      />
      {/*
        「상증법」§2 9호·§4의2①·③ — 수증자가 **영리법인**이면 증여세 납세의무자 범위에 없다.
        ④(`gift-deemed-api.ts`의 `side()`)는 이 값을 진작 싣고 있었으나 **이 화면에 입력 경로가
        없었다** — 자본증자 화면에서 켠 값이 유형 전환 시 따라오는 형태로만 도달했다
        (`set({ type: v })`가 머지다). 7-5에서 §4의2④가 같은 형태로 측정됐고(M6),
        그때는 형제 축이라 기록만 했다.

        ⚠️ 이익 자체를 0으로 만들지 않는다 — 그 금액은 「법인세법 시행령」§89⑥이 §39·§29②를
           준용해 계산하는 익금이다. 두 leg의 산출근거는 보존되고 과세분만 0이 된다.
      */}
      <ToggleCard
        lawRefs={FOR_PROFIT_CORP_DONEE_REFS}
        tone="violet"
        checked={form.ciDoneeIsForProfitCorp}
        onCheckedChange={(v) => set({ ciDoneeIsForProfitCorp: v })}
        title="수증자가 영리법인 (§2 9호·§4의2①·③)"
        description="이익을 얻은 자가 영리법인이면 증여세 납세의무자가 아닙니다. 산출근거는 그대로 남고 과세분만 0이 됩니다 — 그 금액은 「법인세법 시행령」 제89조제6항이 「상증법」§39·「상증령」§29②를 준용해 계산하는 익금으로 쓰입니다."
        data-testid="cs-donee-for-profit-corp"
      />

      {/*
        「상증법」§4의2④ — 발행법인 수증이익에 법인세가 부과되면 그 법인의 «주주등»에는
        증여세를 부과하지 않는다. ④(`gift-deemed-api.ts`의 `side()`)는 이 값을 이미 싣고
        있었으나 **이 화면에 입력 경로가 없어** 7-5 뮤테이션에서 배선이 통째로 살아남았다
        (M6 SURVIVED — 「트리거만 열고 입력 경로가 없으면 no-op」).

        ⚠️ 목 판정은 `cs*`로 한다 — `side()`가 `direction: form.csDirection`·
        `subType: form.csSubType`를 넘기므로 엔진이 보는 목과 같아야 한다.
        값 자체는 시점이 아니라 **건 단위 축**이라 `ci*` 공용 키를 쓴다(`side()` 주석과 동일).

        📌 형제 축 §4의2①·③(`ciDoneeIsForProfitCorp`)도 이 화면엔 없다. 그쪽은 7-4 이전부터
        비어 있던 자리라 여기서 건드리지 않는다 — 기록만 한다.
      */}
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.ciIssuerGainCorporateTaxed}
        onCheckedChange={(v) => set({ ciIssuerGainCorporateTaxed: v })}
        title="발행법인 수증이익에 법인세 부과 (§4의2④)"
        description="전환주식을 발행한 법인이 이 자본거래로 얻은 수증이익에 법인세가 부과된 경우입니다. 그 법인의 주주등에게는 증여세를 부과하지 않습니다. 게이트는 전환 시점(가목)에서 한 번만 판정합니다 — 차감항(발행 시점)에서 발동하면 기준선이 사라져 결과가 부풀기 때문입니다."
        data-testid="cs-issuer-corp-taxed"
      >
        {statuteFixesShareholderStatus(form.csDirection, form.csSubType) === undefined ? (
          <ToggleCard
            lawLinks="상증법"
            tone="violet"
            checked={form.ciDoneeIsShareholderOfIssuer}
            onCheckedChange={(v) => set({ ciDoneeIsShareholderOfIssuer: v })}
            title="이익을 얻은 자가 발행법인의 주주등"
            description="§4의2④는 「해당 법인의 주주등」에만 미칩니다. 이 목은 조문으로 정해지지 않아 사실관계로 판단합니다. 끄면 배제하지 않습니다(요건 미입증)."
            data-testid="cs-donee-shareholder"
          />
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="cs-shareholder-fixed-note">
            {statuteFixesShareholderStatus(form.csDirection, form.csSubType)
              ? "이 목은 이익을 얻는 자가 「해당 법인의 주주등」으로 조문상 확정되어 별도 입력이 필요 없습니다."
              : "이 목은 이익을 얻는 자가 「해당 법인의 주주등이 아닌 자」이므로 §4의2④ 배제가 적용되지 않습니다."}
          </p>
        )}
      </ToggleCard>
    </ToneCard>
  );
}
