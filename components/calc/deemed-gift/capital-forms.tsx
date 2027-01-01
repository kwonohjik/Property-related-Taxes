"use client";

/** 증여로 보는 경우 Phase 2 — 자본거래 입력 폼 (합병·증자·감자·현물출자·전환사채) + sub-case 토글. */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { type DeemedFormState, type CapTableRow, makeCapTableRow } from "./shared";
import { CapitalDecreaseShareholderTable } from "./CapitalDecreaseShareholderTable";
// §39의3 현물출자 폼은 contribution-form.tsx로 분리(800줄 정책). re-export로 import 경로 보존.
export { ContributionFields } from "./contribution-form";
// §39①3호 전환주식 폼도 분리(800줄 정책). re-export로 import 경로 보존.
export { ConvertibleStockFields } from "./convertible-stock-form";
// §38 합병 폼도 분리(800줄 정책 · 7-13). re-export로 import 경로 보존.
export { MergerFields } from "./merger-form";
import { CI_SHARES_LABEL, CI_POST_PRICE_HINT, ciSharesHint, ciIssuedSharesHint, ciRatioDenomHint, ListedAvgAutoFetch, ALLOCATION_METHOD_OPTIONS, allocationMethodHint } from "./capital-forms-shared";
import { CiGiftDateEraNotice } from "./capital-forms-shared";
import { TreasuryDisposalNotice } from "./capital-forms-shared";
import { TreasuryAcquisitionNotice } from "./capital-forms-shared";
import { ciRelatedPerDonorHint } from "./capital-forms-shared";
import { THIRD_PARTY_UNDERWRITER_NOTE } from "./capital-forms-shared";
import { CAPITAL_MARKETS_OFFERING_REFS } from "./capital-forms-shared";
import { FOR_PROFIT_CORP_DONEE_REFS } from "./capital-forms-shared";
// ⑤가 「주주 여부를 물어야 하는 목인지」를 따로 판단하면 엔진과 두 개의 진실이 생긴다.
// 판정표는 엔진 모듈 하나가 갖는다.
import { statuteFixesShareholderStatus } from "@/lib/tax-engine/gift-deemed/taxpayer-gate";
import { SameClausePriorTable } from "./SameClausePriorTable";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

/** (8) 증자 §39 — 저가발행(①1호) / 고가발행(①2호) + 가/나/다/라목 */
export function CapitalIncreaseFields({ form, set }: Props) {
  const isHigh = form.ciDirection === "high";
  // 1-A — 고가는 **전 subType**이 비율 가중(가목 §29②3호 다목 포함), 저가는 나목만 §29②2호 다목
  const needsRatio = isHigh;
  const needsLowDanmok = !isHigh && form.ciSubType === "no_realloc";
  const sharesLabel = CI_SHARES_LABEL[form.ciDirection][form.ciSubType];
  return (
    <ToneCard tone="sky" bodyClassName="space-y-3">
      {/* #95 — 증여일(이익 계산 기준일) 규정은 시점마다 다르다. 아래 「권리락일」 안내는 현행 §29① 기준 */}
      <CiGiftDateEraNotice giftDate={form.giftDate} />
      <TreasuryDisposalNotice giftDate={form.giftDate} />
      <RadioCardGroup
        lawLinks="상증법"
        name="ci-direction"
        tone="sky"
        layout="inline"
        value={form.ciDirection}
        onChange={(v) => set({ ciDirection: v })}
        options={[
          { value: "low", label: "저가발행 (①1호)", testId: "ci-direction-low" },
          { value: "high", label: "고가발행 (①2호)", testId: "ci-direction-high" },
        ]}
      />
      <RadioCardGroup
        lawLinks="상증법"
        name="ci-subtype"
        tone="sky"
        value={form.ciSubType}
        onChange={(v) => set({ ciSubType: v })}
        options={[
          { value: "forfeited_realloc", label: "실권주 재배정 (가목)", testId: "ci-subtype-forfeited_realloc" },
          { value: "third_party", label: "제3자 직접배정 (다목)", description: THIRD_PARTY_UNDERWRITER_NOTE, testId: "ci-subtype-third_party" },
          { value: "excess", label: "초과배정 (라목)", testId: "ci-subtype-excess" },
          { value: "no_realloc", label: "실권주 미배정 (나목)", testId: "ci-subtype-no_realloc" },
        ]}
      />
      <CurrencyInput label="증자 전 1주당 평가가액" value={form.ciPrePrice} onChange={(v) => set({ ciPrePrice: v })} hint="「상증법」 §60·§63 평가액입니다. 최대주주등 주식이어도 **§63③ 최대주주 할증을 가산하지 않습니다** — 「상증령」 §53⑧3호가 「제29조에 따른 이익을 계산하는 경우」를 할증 대상에서 제외합니다" />
      <CurrencyInput hideUnit label="증자 전 발행주식총수" value={form.ciPreShares} onChange={(v) => set({ ciPreShares: v })} placeholder="증자 전 발행주식총수" />
      <CurrencyInput label="신주 1주당 인수가액" value={form.ciNewPrice} onChange={(v) => set({ ciNewPrice: v })} />
      {!isHigh && form.ciSubType === "third_party" && (
        <CurrencyInput
          label="인수인으로부터 취득한 1주당 가액"
          value={form.ciUnderwriterPrice}
          onChange={(v) => set({ ciUnderwriterPrice: v })}
          hint="인수인(또는 제3자에게 취득시킬 목적으로 신주를 취득한 자)을 거쳐 인수·취득했다면 그에게 지급한 1주당 가액입니다. 이익은 «증자 후 1주당 가액 − 이 가액»으로 계산하고, 증자 후 1주당 가액은 위 발행가로 계산합니다. 법인으로부터 직접 배정받았으면 비워 두세요"
        />
      )}
      <CurrencyInput hideUnit label="증자 주식수" value={form.ciIssuedShares} onChange={(v) => set({ ciIssuedShares: v })} placeholder="증자 주식수" hint={ciIssuedSharesHint(form.ciDirection)} />
      <CurrencyInput hideUnit label={sharesLabel} value={form.ciForfeitedShares} onChange={(v) => set({ ciForfeitedShares: v })} placeholder={sharesLabel} hint={ciSharesHint(form.ciDirection, form.ciSubType)} />
      <RadioCardGroup
        lawLinks="상증법"
        name="ci-allocation-method"
        tone="rose"
        value={form.ciAllocationMethod}
        onChange={(v) => set({ ciAllocationMethod: v })}
        options={ALLOCATION_METHOD_OPTIONS.map((o) => ({ ...o, testId: `ci-alloc-method-${o.value}` }))}
      />
      <p className="text-xs text-muted-foreground">{allocationMethodHint(form.ciAllocationMethod, { isListed: form.ciIsListed })}</p>
      {/* 「상증법」§2 9호·§4의2①·③ — 영리법인은 증여세 납세의무자 범위 자체에 없다 */}
      <ToggleCard
        lawRefs={FOR_PROFIT_CORP_DONEE_REFS}
        tone="violet"
        checked={form.ciDoneeIsForProfitCorp}
        onCheckedChange={(v) => set({ ciDoneeIsForProfitCorp: v })}
        title="수증자가 영리법인 (§2 9호·§4의2①·③)"
        description="영리법인은 증여세 납세의무자가 아닙니다. 이익 자체는 「법인세법 시행령」 §89⑥이 §39·§29②를 준용해 계산하는 익금으로 그대로 쓰이므로 산출근거는 그대로 표시됩니다."
        data-testid="ci-donee-corp"
      />
      {/* 「상증법」§4의2④ — 영리법인의 «수증이익»에 법인세가 부과되면 그 법인의 «주주등»에는
          증여세를 부과하지 아니한다. 위 §4의2①·③(수증자 자신이 영리법인)과 **수범자가 다르다**. */}
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.ciIssuerGainCorporateTaxed}
        onCheckedChange={(v) => set({ ciIssuerGainCorporateTaxed: v })}
        title="발행법인 수증이익에 법인세 부과 (§4의2④)"
        description="신주발행법인이 이 자본거래로 얻은 수증이익(채무면제익 등)에 법인세가 부과된 경우입니다(비과세·감면 포함). 그 법인의 주주등에게는 증여세를 부과하지 않습니다 — 국세청 과세기준자문 기준-2022-법무재산-0178."
        data-testid="ci-issuer-corp-taxed"
      >
        {statuteFixesShareholderStatus(form.ciDirection, form.ciSubType) === undefined ? (
          // 사안 의존 목(§39①1호 가·나목)에서만 묻는다 — 나머지 목은 조문이 확정하므로
          // 엔진이 이 값을 무시한다. 물으면 「입력했는데 반영이 안 된다」가 된다.
          <ToggleCard
            lawLinks="상증법"
            tone="violet"
            checked={form.ciDoneeIsShareholderOfIssuer}
            onCheckedChange={(v) => set({ ciDoneeIsShareholderOfIssuer: v })}
            title="이익을 얻은 자가 발행법인의 주주등"
            description="§4의2④는 「해당 법인의 주주등」에만 미칩니다. 이 목은 이익을 얻는 자가 주주인지 조문으로 정해지지 않아 사실관계로 판단합니다. 끄면 배제하지 않습니다(요건 미입증)."
            data-testid="ci-donee-shareholder"
          />
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="ci-shareholder-fixed-note">
            {statuteFixesShareholderStatus(form.ciDirection, form.ciSubType)
              ? "이 목은 이익을 얻는 자가 「해당 법인의 주주등」으로 조문상 확정되어 별도 입력이 필요 없습니다."
              : "이 목(§39①1호 다목)은 이익을 얻는 자가 「해당 법인의 주주등이 아닌 자」이므로 §4의2④ 배제가 적용되지 않습니다."}
          </p>
        )}
      </ToggleCard>
      <ToggleCard
        lawLinks="상증령"
        tone="emerald"
        checked={form.ciIsListed}
        onCheckedChange={(v) => set({ ciIsListed: v })}
        title="주권상장법인등 (증자 후 1주당 가액 단서 §29②1가·3나)"
        description={
          isHigh
            ? "고가: 종가평균과 산식 이론값 중 큰 금액"
            : "저가: 종가평균과 산식 이론값 중 작은 금액"
        }
      >
        <ListedAvgAutoFetch
          stockCode={form.ciStockCode}
          onStockCode={(v) => set({ ciStockCode: v })}
          valuationDate={form.giftDate}
          dateLabel="증여일 (상증령 §29① — 상장 주주배정은 권리락일)"
          onFill={(v) => set({ ciListedMarketAvg: v })}
          testId="ci-stock-code"
          eventDate={form.ciValuationEventDate}
          onEventDate={(v) => set({ ciValuationEventDate: v })}
        />
        <CurrencyInput
          label="증자 후 1주당 평가가액"
          value={form.ciListedMarketAvg}
          onChange={(v) => set({ ciListedMarketAvg: v })}
          placeholder="평가기준일 이후 2개월 종가평균 (원)"
          hint={CI_POST_PRICE_HINT}
        />
        <p className="text-xs text-muted-foreground">
          평가기준일은 상증령 §29① — 상장·코스닥 법인이 주주에게 배정하면 권리락일, 전환주식은 전환한 날,
          그 밖에는 주식대금 납입일입니다(2016.2.5. 전 증자는 위 시점 안내 참고). 종가평균은 상증법 §63①1가에 따르고,
          증자·합병 등으로 그 평균이 부적당하면 상증령 §52의2②로 기간을 줄입니다.
        </p>
      </ToggleCard>
      {needsRatio && (
        <>
          <CurrencyInput hideUnit label="특수관계인이 인수한 신주수" value={form.ciRelatedAcquiredShares} onChange={(v) => set({ ciRelatedAcquiredShares: v })} hint={ciRelatedPerDonorHint(form.ciDirection, form.ciSubType)} placeholder="특수관계인이 인수한 신주수" />
          <CurrencyInput hideUnit label="분모 신주수" value={form.ciRatioDenomShares} onChange={(v) => set({ ciRatioDenomShares: v })} hint={ciRatioDenomHint(form.ciSubType)} placeholder="분모 신주수" />
        </>
      )}
      {needsLowDanmok && (
        <>
          <CurrencyInput hideUnit label="균등증자 가정 증가주식수" value={form.ciEqualIssueShares} onChange={(v) => set({ ciEqualIssueShares: v })} hint="나목의 증자 후 1주당 가액은 «증자전 지분비율대로 균등하게 증자했다면 늘었을 주식수» 기준입니다 — 위 «증자 주식수»(실제 증가분)와 다릅니다" />
          <CurrencyInput hideUnit label="신주인수자의 특수관계인의 실권주수" value={form.ciRelatedAcquiredShares} onChange={(v) => set({ ciRelatedAcquiredShares: v })} hint={ciRelatedPerDonorHint("low", "no_realloc")} placeholder="특수관계인 실권주 주식수" />
          <CurrencyInput hideUnit label="증자 후 신주인수자 보유주식수" value={form.ciPostHeldShares} onChange={(v) => set({ ciPostHeldShares: v })} />
          <CurrencyInput hideUnit label="증자 후 발행주식총수" value={form.ciPostTotalShares} onChange={(v) => set({ ciPostTotalShares: v })} hint="실권주를 배정하지 않아 소멸한 분을 뺀 실제 증자 후 총수입니다" />
        </>
      )}
      {/* §43²·영 §32의4 4호 — 3억 금액기준이 있는 나목(저가·고가)에서만 받는다(④·⑧과 같은 술어 · #19) */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="ciPriorSameClauseRows"
        benefitHint={`같은 호(${isHigh ? "고가발행 §39①2호" : "저가발행 §39①1호"})의 이익 중 이번 증여자에게서 받은 것만 — 3억 금액기준 판정에만 합산하고 과세는 이번 증자분입니다. 이번 증자의 다른 증여자 몫은 넣지 마세요(증여자별로 따로 계산)`}
      />
      {!isHigh && (
        <ToggleCard
          lawLinks="상증법"
          tone="violet"
          checked={form.ciSmallImputation}
          onCheckedChange={(v) => set({ ciSmallImputation: v })}
          title="소액주주 1인 의제 (§39②)"
          description="이익을 증여한 소액주주(1%·액면3억 미만)가 2명 이상이면 1명으로 보고 계산 — 그 소액주주들 몫을 합쳐 한 건으로 입력하세요. 이 토글은 금액을 바꾸지 않고 1인 의제 사실만 표시합니다"
        />
      )}
    </ToneCard>
  );
}

/** (8b) 증자 §39 cap-table — 다수증자·다증여자 (주주 다중행 + 손해비례 배분 + 검증내역) */
export function CapitalIncreaseAllocationFields({ form, set }: Props) {
  const rows = form.ciAllocRows;
  const updateRow = (id: string, patch: Partial<CapTableRow>) =>
    set({ ciAllocRows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addRow = () => {
    const max = rows.reduce((m, r) => {
      const n = parseInt(r.id.replace(/\D/g, ""), 10);
      return Number.isFinite(n) && n > m ? n : m;
    }, 0);
    set({ ciAllocRows: [...rows, makeCapTableRow(`sh-${max + 1}`)] });
  };
  const removeRow = (id: string) =>
    set({
      ciAllocRows: rows
        .filter((r) => r.id !== id)
        // 지운 주주를 증여자로 한 선행 이익도 함께 지운다 — 다음에 추가한 행이 같은 id를 받아 그 값을 물려받지 않게
        .map((r) => {
          const { [id]: _removed, ...prior } = r.priorSameClauseGainByDonor ?? {};
          return { ...r, relatedTo: r.relatedTo.filter((rid) => rid !== id), priorSameClauseGainByDonor: prior };
        }),
    });
  // 특수관계는 대칭이다(「상증법」§2제10호 후단) — 어느 행에 저장됐든 두 행 모두 켜진 것으로 보이고,
  //   끌 때는 **두 행의 기록을 한 번의 set으로** 함께 지운다(엔진도 양쪽을 읽는다 — #44·#53).
  const isRelatedPair = (a: CapTableRow, b: CapTableRow) => a.relatedTo.includes(b.id) || b.relatedTo.includes(a.id);
  const toggleRelated = (row: CapTableRow, other: CapTableRow) =>
    set({
      ciAllocRows: isRelatedPair(row, other)
        ? rows.map((x) =>
            x.id === row.id
              ? { ...x, relatedTo: x.relatedTo.filter((id) => id !== other.id) }
              : x.id === other.id
                ? { ...x, relatedTo: x.relatedTo.filter((id) => id !== row.id) }
                : x,
          )
        : rows.map((x) => (x.id === row.id ? { ...x, relatedTo: [...x.relatedTo, other.id] } : x)),
    });

  return (
    <div className="space-y-3">
      {/* #95 — 단건과 같은 §39 증자다. 이 날짜로 엔진이 §29③ 시기 게이트·적용 법령 기준일을 판정한다 */}
      <CiGiftDateEraNotice giftDate={form.giftDate} />
      <TreasuryDisposalNotice giftDate={form.giftDate} />
      <ToneCard tone="sky" sectionNum={1} title="증자 개요" bodyClassName="space-y-2">
        <RadioCardGroup
          lawLinks="상증법"
          name="ci-alloc-direction"
          tone="sky"
          layout="inline"
          value={form.ciAllocDirection}
          onChange={(v) => set({ ciAllocDirection: v })}
          options={[
            { value: "low", label: "저가발행 (①1호)", testId: "ci-alloc-direction-low" },
            { value: "high", label: "고가발행 (①2호)", testId: "ci-alloc-direction-high" },
          ]}
        />
        <CurrencyInput label="증자 전 1주당 평가가액" value={form.ciAllocPrePrice} onChange={(v) => set({ ciAllocPrePrice: v })} hint="「상증법」 §60·§63 평가액입니다. 최대주주등 주식이어도 **§63③ 최대주주 할증을 가산하지 않습니다** — 「상증령」 §53⑧3호가 「제29조에 따른 이익을 계산하는 경우」를 할증 대상에서 제외합니다" />
        <CurrencyInput label="신주 1주당 인수가액" value={form.ciAllocNewPrice} onChange={(v) => set({ ciAllocNewPrice: v })} />
      </ToneCard>

      {/*
        「상증법」§4의2④ — 발행법인 수증이익에 법인세가 부과되면 「해당 법인의 **주주등**」에는
        증여세를 부과하지 않는다. 행별 §4의2①·③(영리법인 **수증자**)과 **수범자가 다르다**.

        🔑 주주 여부는 **행별 토글을 두지 않는다** — 명부의 「증자 전 보유」가 그 사실이다.
           단건 모드가 목(目) 표로 판정하는 것은 명부가 없어서이고, 여기서 토글을 만들면
           「증자 전 보유 0」인 행에 「주주다」라고 답하는 모순을 막을 수 없다.
      */}
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.ciAllocIssuerGainCorporateTaxed}
        onCheckedChange={(v) => set({ ciAllocIssuerGainCorporateTaxed: v })}
        title="발행법인 수증이익에 법인세 부과 (§4의2④)"
        description="신주발행법인이 이 자본거래로 얻은 수증이익에 법인세가 부과된 경우입니다(비과세·감면 포함). 그 법인의 주주등에게는 증여세를 부과하지 않습니다 — 「증자 전 보유」가 있는 행만 배제되고, 0인 행(제3자 직접배정 = 「주주등이 아닌 자」)은 그대로 과세됩니다."
        data-testid="ci-alloc-issuer-corp-taxed"
      />

      {/*
        주권상장법인 단서 미반영 안내 (안 C) — 계획서
        docs/00-pm/capital-increase-captable-listed-proviso.plan.md v1.2 §6 · v1.7 §13.
        차단(validate)하지 않고 **안내에 그친다**: 비상장 다주주 사용을 막아서도 안 된다.

        ⚠️ v1.7(안 D1): 아래 토글은 **공모 배정 제외(§39① 괄호 「주권상장법인이」)의 AND 조건**에만
           쓰인다. 평가 산식 단서(§29②1가·3나)는 **여전히 미반영**이다 — 두 축을 혼동하지 말 것.
           종전 주석의 「상장 여부를 입력받지 않으므로」는 이 토글 도입으로 더 이상 사실이 아니다.
      */}
      <ToneCard tone="amber" title="주권상장법인이라면 이 모드를 쓰지 마세요">
        <p className="text-xs text-amber-800 dark:text-amber-200">
          주권상장법인등은 「상증령」 §29②1가·3나 단서에 따라 <b>증자 후 1주당 평가가액</b>이 산식값이 아닌
          <b> 종가평균</b>(권리락일 이후 2개월)으로 바뀔 수 있습니다.
        </p>
        <p className="text-xs text-amber-800 dark:text-amber-200">
          <b>다주주 모드는 이 단서를 반영하지 않습니다.</b> 지분 증감 방식이라 외생 시장가를
          넣으면 &ldquo;증여자 손해 합계 = 수증자 이익 합계&rdquo; 항등식이 깨지기 때문입니다. 상장법인은
          <b> 「증자 §39」 단일 모드</b>에서 <b>주권상장법인등</b> 토글을 켜고 계산하세요.
        </p>
        <p className="text-caption text-amber-700 dark:text-amber-300">
          비상장법인이면 이 안내는 해당하지 않습니다.
        </p>
        <ToggleCard
          tone="amber"
          checked={form.ciAllocIsListed}
          onCheckedChange={(v) => set({ ciAllocIsListed: v })}
          title="주권상장법인 (공모 배정 제외 판정용)"
          description="공모 배정을 §39① 적용 제외로 처리할지만 가릅니다. 위 평가가액 단서(§29②1가·3나)는 이 항목을 켜도 반영되지 않습니다."
        />
      </ToneCard>

      <ToneCard
        tone="emerald"
        sectionNum={2}
        title="주주 목록 (증자 전 보유·배정·인수)"
        bodyClassName="space-y-2"
        titleExtra={
          <button type="button" onClick={addRow} data-testid="ci-alloc-add-row" className="ml-auto rounded-md border border-emerald-300 bg-white/70 dark:bg-white/5 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100/60 dark:text-emerald-200">
            + 주주 추가
          </button>
        }
      >
        {rows.map((r, idx) => (
          <div key={r.id} className="space-y-2 rounded-md border border-emerald-100 bg-white/60 dark:bg-white/5 p-2.5" data-testid={`ci-alloc-row-${idx}`}>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={r.name}
                onChange={(e) => updateRow(r.id, { name: e.target.value })}
                placeholder="주주 이름"
                data-testid={`ci-alloc-name-${idx}`}
                className="flex-1 rounded-md border border-emerald-200 bg-white dark:bg-gray-900 px-2 py-1 text-sm"
              />
              {rows.length > 2 && (
                <button type="button" onClick={() => removeRow(r.id)} data-testid={`ci-alloc-remove-${idx}`} className="shrink-0 rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-400">
                  삭제
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <CurrencyInput hideUnit label="증자 전 보유" value={r.preShares} onChange={(v) => updateRow(r.id, { preShares: v })} placeholder="증자 전 보유 주식수" />
              <CurrencyInput hideUnit label="당초 배정" value={r.entitledShares} onChange={(v) => updateRow(r.id, { entitledShares: v })} placeholder="균등 배정 신주수" />
              <CurrencyInput hideUnit label="실제 인수" value={r.subscribedShares} onChange={(v) => updateRow(r.id, { subscribedShares: v })} placeholder="실제 인수 신주수" />
              <CurrencyInput hideUnit label="재배정·제3자·초과" value={r.reallocatedShares} onChange={(v) => updateRow(r.id, { reallocatedShares: v })} placeholder="재배정/제3자/초과 신주수" />
            </div>
            {/* 「상증령」§29⑤ 소액주주 = 발행주식총수등의 100분의 1 **미만** AND 주식등 액면가액
                합계액 3억원 **미만**. 지분율은 위 「증자 전 보유」로 구해지지만 액면 요건은 이 입력이
                없으면 판정할 수 없다. 저가(§39①1호)에서만 §39② 1인 의제가 걸리므로 그때만 받는다. */}
            {form.ciAllocDirection === "low" && (
              <CurrencyInput
                label="주식등 액면가액 합계 (§29⑤ 소액주주 판정 · 선택)"
                value={r.faceValueSum ?? ""}
                onChange={(v) => updateRow(r.id, { faceValueSum: v })}
                data-testid={`ci-alloc-face-${idx}`}
                hint="미입력이면 소액주주로 보지 않아 §39② 1인 의제를 적용하지 않습니다"
              />
            )}
            {/* §43²·영 §32의4 4호 — 행에는 날짜 표를 두지 않고 윈도 안 합계를 받는다(#19).
                3억은 증여자·수증자 쌍별 판정이라(사용자 결정 2026-12-03) 특수관계 주주마다 따로 받는다.
                관계가 없는 주주 몫은 나목 과세 대상이 아니므로 칸을 두지 않는다. */}
            {rows
              .filter((o) => o.id !== r.id && isRelatedPair(r, o))
              .map((o) => (
                <CurrencyInput
                  key={o.id}
                  label={`${o.name.trim() || "(이름 없음)"}에게서 1년 이내 같은 호 증자로 얻은 이익 (§43② · 선택)`}
                  value={r.priorSameClauseGainByDonor?.[o.id] ?? ""}
                  onChange={(v) => updateRow(r.id, { priorSameClauseGainByDonor: { ...r.priorSameClauseGainByDonor, [o.id]: v } })}
                  data-testid={`ci-alloc-prior-${idx}-${o.id}`}
                  hint="이 주주가 수증자로서 증여일 전 1년 이내 같은 호(저가·고가) 증자로 이 주주에게서 얻은 이익 — 실권처리(나목) 3억 금액기준을 이 증여자 몫과 합쳐 판정할 때만 더하고, 과세는 이번 이익입니다"
                />
              ))}
            {(r.priorSameClauseGain ?? "").trim() !== "" && (
              <ToneCard tone="amber">
                <CurrencyInput
                  label="종전 칸 — 1년 이내 같은 호 증자로 얻은 이익 합계"
                  value={r.priorSameClauseGain ?? ""}
                  onChange={(v) => updateRow(r.id, { priorSameClauseGain: v })}
                  data-testid={`ci-alloc-prior-${idx}`}
                  hint="3억 금액기준을 증여자·수증자별로 판정하게 되어 이 합계는 쓰지 않습니다. 위 특수관계 주주별 칸에 나눠 넣고 이 칸을 비우세요"
                />
              </ToneCard>
            )}
            <div className="space-y-1">
              <p className="text-caption text-emerald-700 dark:text-emerald-300">배정 방법 (§39① 공모 모집 제외)</p>
              <select
                value={r.allocationMethod}
                onChange={(e) => updateRow(r.id, { allocationMethod: e.target.value as CapTableRow["allocationMethod"] })}
                aria-label={`${r.name.trim() || `주주 ${idx + 1}`} 배정 방법`}
                data-testid={`ci-alloc-method-row-${idx}`}
                className="w-full rounded border border-gray-200 bg-white dark:bg-gray-900 px-2 py-1 text-sm"
              >
                {ALLOCATION_METHOD_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            {/* 「상증법」§2 9호·§4의2①·③ — 영리법인 주주는 증여세 납세의무자가 아니다.
                이익·검증내역(zero-sum)은 보존하고 그 행의 과세분만 0이 된다. */}
            <ToggleCard
              variant="chip"
              tone="violet"
              checked={r.isCorporate === true}
              onCheckedChange={(v) => updateRow(r.id, { isCorporate: v })}
              title="영리법인 주주 (§4의2①·③ — 증여세 납세의무자 아님)"
              data-testid={`ci-alloc-corp-${idx}`}
            />
            <div className="space-y-1">
              <p className="text-caption text-emerald-700 dark:text-emerald-300">특수관계인</p>
              <div className="flex flex-wrap gap-1.5" data-testid={`ci-alloc-related-${idx}`}>
                {rows.filter((o) => o.id !== r.id).map((o) => {
                  const on = isRelatedPair(r, o);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleRelated(r, o)}
                      data-testid={`ci-alloc-related-${idx}-${o.id}`}
                      className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-violet-400 bg-violet-100 text-violet-800" : "border-gray-200 bg-white text-gray-600"}`}
                    >
                      {o.name.trim() || "(이름 없음)"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
        <p className="text-caption text-muted-foreground">증자 후 1주당 평가가액·증여재산가액은 입력값으로 자동 계산(자동 안분 없음). 특수관계인 없는 자에게 귀속된 이익은 과세 제외.</p>
        <p className="text-caption text-muted-foreground">특수관계는 한쪽 주주에만 표시해도 두 주주 모두 서로의 특수관계인으로 봅니다(상증법 §2제10호 후단).</p>
        <p className="text-caption text-muted-foreground">
          실권처리(나목) 금액기준(3억원 — 2004.1.1. 전 증여는 1억원)은 증여자·수증자별로 판정합니다.
          {form.ciAllocDirection === "low" && " 소액주주 증여자 2명 이상(액면 입력 시)은 1명으로 봅니다(상증법 §39② — 저가 발행만)."}
        </p>
      </ToneCard>
    </div>
  );
}

/** (9) 감자 §39의2 — 단일(저가/고가 단건) / 다주주(불균등 N:N 안분) */
export function CapitalDecreaseFields({ form, set }: Props) {
  const isHigh = form.cdCaseType === "high";
  const isMulti = form.cdMode === "multi";
  return (
    <ToneCard tone="amber" bodyClassName="space-y-3">
      <TreasuryAcquisitionNotice giftDate={form.giftDate} />
      <RadioCardGroup
        lawLinks="상증법"
        name="cd-mode"
        tone="amber"
        layout="inline"
        value={form.cdMode}
        onChange={(v) => set({ cdMode: v })}
        options={[
          { value: "single", label: "단일 (저가/고가 단건)", testId: "cd-mode-single" },
          { value: "multi", label: "다주주 (N:N 안분)", testId: "cd-mode-multi" },
        ]}
      />
      {isMulti ? (
        <>
          <CurrencyInput label="감자주식 1주당 평가액" value={form.cdSharePrice} onChange={(v) => set({ cdSharePrice: v })} placeholder="할증 미적용(§53⑧3호)·§60 평가액" />
          <CurrencyInput label="액면가액" value={form.cdFaceValue} onChange={(v) => set({ cdFaceValue: v })} placeholder="고가게이트 §29의2①2호 + 대주주 액면 3억 §28②" />
          <CurrencyInput hideUnit label="감자 전 발행주식총수" value={form.cdPreTotalShares} onChange={(v) => set({ cdPreTotalShares: v })} placeholder="감자 전 발행주식총수" />
          <CapitalDecreaseShareholderTable shareholders={form.cdShareholders} onChange={(rows) => set({ cdShareholders: rows })} />
        </>
      ) : (
        <>
          <RadioCardGroup
            lawLinks="상증법"
            name="cd-case"
            tone="amber"
            layout="inline"
            value={form.cdCaseType}
            onChange={(v) => set({ cdCaseType: v })}
            options={[
              { value: "low", label: "저가 소각 (①1호)", testId: "cd-case-low" },
              { value: "high", label: "고가 소각 (①2호)", testId: "cd-case-high" },
            ]}
          />
          <CurrencyInput label="감자주식 1주당 평가액" value={form.cdSharePrice} onChange={(v) => set({ cdSharePrice: v })} />
          <CurrencyInput label="소각 시 지급한 1주당 금액" value={form.cdRedemptionPrice} onChange={(v) => set({ cdRedemptionPrice: v })} placeholder="소각 지급 1주당 금액 (원)" />
          {isHigh ? (
            <>
              <CurrencyInput label="액면가액" value={form.cdFaceValue} onChange={(v) => set({ cdFaceValue: v })} placeholder="고가게이트 §29의2①2호 (평가액 < 액면가 한정)" />
              <CurrencyInput label="1주당 취득가액 (의제배당 차감 · 선택)" value={form.cdAcquisitionPrice} onChange={(v) => set({ cdAcquisitionPrice: v })} data-testid="cd-acquisition-price" hint="해당 주주가 그 주식을 취득하기 위하여 사용한 1주당 금액(소득세법 §17②1호)입니다. 소각 대가가 이를 넘는 몫은 의제배당으로 소득세가 과세되어 증여재산가액에서 뺍니다(상증법 §4의2③). 비워 두면 빼지 않습니다." />
              <CurrencyInput hideUnit label="해당 주주등 감자 주식수" value={form.cdOwnRedeemedShares} onChange={(v) => set({ cdOwnRedeemedShares: v })} placeholder="해당 주주등 감자 주식수" />
            </>
          ) : (
            <>
              <CurrencyInput hideUnit label="총감자 주식수" value={form.cdTotalShares} onChange={(v) => set({ cdTotalShares: v })} placeholder="총감자 주식수" />
              <FieldCard label="대주주등 감자후 지분비율" hint="감자 후 대주주등의 지분율" unit="%">
                <DecimalInput value={form.cdMajorRatioPct} onChange={(v) => set({ cdMajorRatioPct: v })} />
              </FieldCard>
              <CurrencyInput hideUnit label="대주주등 특수관계인 감자 주식수" value={form.cdRelatedShares} onChange={(v) => set({ cdRelatedShares: v })} placeholder="대주주등 특수관계인 감자 주식수" />
            </>
          )}
          {/* §43²·영 §32의4 5호 — 같은 호(저가/고가) 선행 감자. 멀티는 주주 행 칸 */}
          <SameClausePriorTable
            form={form}
            set={set}
            rowsKey="cdPriorSameClauseRows"
            benefitHint={`같은 호(${isHigh ? "고가소각 §39의2①2호" : "저가소각 §39의2①1호"})의 이익만 — 3억 금액기준 판정에만 합산하고 과세는 이번 감자분입니다`}
          />
        </>
      )}
    </ToneCard>
  );
}

/** §40①1호·2호 각 목 — 「상증령」§30①이 각 목을 한 산식으로 묶으므로 **세액은 같다**(공모 제외 대상만 가른다) */
const CB_CLAUSE_OPTIONS = [
  { value: "from_related", label: "가목 — 특수관계인으로부터 취득", testId: "cb-clause-from_related" },
  { value: "major_excess", label: "나목 — 최대주주등 주주의 균등초과 인수등", testId: "cb-clause-major_excess" },
  { value: "major_related_nonshareholder", label: "다목 — 최대주주의 특수관계인(주주 제외)", testId: "cb-clause-major_related_nonshareholder" },
] as const;

/** 전환사채등의 **발행** 방법 — §39의 「배정」과 다른 개념이라 라벨·옵션을 별도로 둔다 */
const CB_ISSUANCE_OPTIONS = [
  { value: "normal", label: "일반 발행", testId: "cb-issuance-normal" },
  { value: "public_offering", label: "공모 발행 (§9⑦ 모집방법)", lawRefs: CAPITAL_MARKETS_OFFERING_REFS, testId: "cb-issuance-public_offering" },
  { value: "deemed_public_offering", label: "간주모집 (자시령 §11③)", testId: "cb-issuance-deemed_public_offering" },
] as const;

function cbIssuanceHint(v: DeemedFormState["cbIssuanceMethod"], isListed: boolean): string {
  if (v === "public_offering")
    return isListed
      ? "주권상장법인이 50인 이상에게 청약을 권유하는 모집방법으로 전환사채등을 발행한 경우 — 「상증법」 §40①이 적용되지 않아 증여재산가액이 0이 됩니다."
      : "제외는 「주권상장법인으로서」 발행한 경우에만 적용됩니다. 위 주권상장법인 항목이 꺼져 있어 제외되지 않고 과세됩니다.";
  if (v === "deemed_public_offering")
    return "청약권유 인원이 50인 미만이지만 전매기준에 해당해 모집으로 의제된 경우 — 「상증령」 §30④로 위 제외가 취소되어 일반 발행과 같이 과세됩니다.";
  return "공모 발행 제외는 나·다목에만 적용됩니다(「전환사채등을 발행한 법인」이 등장하는 목).";
}

/** (11) 전환사채등 §40 — 인수취득(①1호)·주식전환(①2호 가나다/라)·양도(①3호) */
export function ConvertibleBondFields({ form, set }: Props) {
  const ct = form.cbCaseType;
  const isConversion = ct === "conversion" || ct === "conversion_reverse";
  // 목 선택은 1호·2호 가·나·다에만 의미가 있다 — 라목은 별도 caseType, 3호(양도)는 목이 없다
  const hasClause = ct === "acquisition" || ct === "conversion";
  const isIssuerClause = form.cbClause === "major_excess" || form.cbClause === "major_related_nonshareholder";
  return (
    <ToneCard tone="rose" bodyClassName="space-y-3">
      <RadioCardGroup
        lawLinks="상증법"
        name="cb-case"
        tone="rose"
        value={form.cbCaseType}
        onChange={(v) => set({ cbCaseType: v })}
        options={[
          { value: "acquisition", label: "인수·취득 (①1호)", testId: "cb-case-acquisition" },
          { value: "conversion", label: "주식전환 가·나·다목 (①2호)", testId: "cb-case-conversion" },
          { value: "conversion_reverse", label: "주식전환 라목 (①2호)", testId: "cb-case-conversion_reverse" },
          { value: "transfer", label: "양도 (①3호)", testId: "cb-case-transfer" },
        ]}
      />
      {hasClause && (
        <>
          <RadioCardGroup
            lawLinks="상증법"
            name="cb-clause"
            tone="violet"
            value={form.cbClause}
            onChange={(v) => set({ cbClause: v })}
            options={[...CB_CLAUSE_OPTIONS]}
          />
          <ToneCard tone="violet" title="목 선택은 증여재산가액을 바꾸지 않습니다">
            <p className="text-xs text-violet-800 dark:text-violet-200">
              「상증령」 §30①이 각 목을 <b>한 산식</b>으로 규정합니다. 목이 가르는 것은{" "}
              <b>공모 발행 제외 대상인지</b>(나·다목만)입니다.
              {isIssuerClause && (
                <>
                  {" "}
                  여기서 <b>최대주주</b>는 최대주주등 중 보유주식이 가장 많은 1인입니다(「상증령」 §30③).
                </>
              )}
            </p>
          </ToneCard>
          {ct === "acquisition" && (
            <ToggleCard
              tone="emerald"
              checked={form.cbIsListed}
              onCheckedChange={(v) => set({ cbIsListed: v })}
              title="주권상장법인"
              description="공모 발행 제외(§40①1호나목 괄호)의 전제 요건"
            />
          )}
          {isIssuerClause && (
            <>
              <RadioCardGroup
                lawLinks="상증법"
                name="cb-issuance"
                tone="sky"
                value={form.cbIssuanceMethod}
                onChange={(v) => set({ cbIssuanceMethod: v })}
                options={[...CB_ISSUANCE_OPTIONS]}
              />
              <ToneCard tone="sky">
                <p className="text-xs text-sky-800 dark:text-sky-200">{cbIssuanceHint(form.cbIssuanceMethod, form.cbIsListed)}</p>
              </ToneCard>
            </>
          )}
        </>
      )}
      {(ct === "acquisition" || ct === "transfer") && (
        <CurrencyInput label="전환사채등 시가" value={form.cbMarketValue} onChange={(v) => set({ cbMarketValue: v })} />
      )}
      {ct === "acquisition" && (
        <CurrencyInput label="인수·취득가액" value={form.cbAcquisitionPrice} onChange={(v) => set({ cbAcquisitionPrice: v })} />
      )}
      {ct === "transfer" && (
        <CurrencyInput label="양도가액" value={form.cbTransferPrice} onChange={(v) => set({ cbTransferPrice: v })} />
      )}
      {isConversion && (
        <>
          <CurrencyInput label="전환등 전 1주당 평가가액" value={form.cbPreConvPrice} onChange={(v) => set({ cbPreConvPrice: v })} />
          <CurrencyInput hideUnit label="전환등 전 발행주식총수" value={form.cbPreConvShares} onChange={(v) => set({ cbPreConvShares: v })} placeholder="전환등 전 발행주식총수" />
          <CurrencyInput label="1주당 전환가액등" value={form.cbConversionPrice} onChange={(v) => set({ cbConversionPrice: v })} />
          <CurrencyInput hideUnit label="전환등 증가주식수 (㉡ 가중평균 분모)" value={form.cbIncreasedShares} onChange={(v) => set({ cbIncreasedShares: v })} placeholder="전환등 증가주식수" />
          <ToggleCard
            tone="emerald"
            checked={form.cbIsListed}
            onCheckedChange={(v) => set({ cbIsListed: v })}
            title="주권상장법인 (교부주식가액 상·하한 §30⑤1)"
            description={
              ct === "conversion_reverse"
                ? "라목: 종가평균과 이론주가 중 큰 금액"
                : "가·나·다목: 종가평균과 이론주가 중 작은 금액"
            }
          >
            <CurrencyInput label="전환일 이후 2개월 종가평균" value={form.cbListedMarketAvg} onChange={(v) => set({ cbListedMarketAvg: v })} />
          </ToggleCard>
        </>
      )}
      {ct === "conversion" && (
        <>
          <ToggleCard
            tone="sky"
            checked={form.cbAutoExcess}
            onCheckedChange={(v) => set({ cbAutoExcess: v })}
            title="균등지분 초과분 자동산정 (⑤ §40①2호나)"
            description="ON: 인수·총인수가능·본인지분율로 초과분 자동. OFF: 교부받은 주식수 직접입력"
          >
            <CurrencyInput hideUnit label="인수(전환) 주식수" value={form.cbSubscribedShares} onChange={(v) => set({ cbSubscribedShares: v })} placeholder="인수(전환) 주식수" />
            <CurrencyInput hideUnit label="총인수가능 주식수" value={form.cbTotalSubscribable} onChange={(v) => set({ cbTotalSubscribable: v })} placeholder="총인수가능 주식수" />
            <FieldCard label="본인 전환전 지분율" hint="균등배정 산정" unit="%">
              <DecimalInput value={form.cbOwnPreRatioPct} onChange={(v) => set({ cbOwnPreRatioPct: v })} />
            </FieldCard>
          </ToggleCard>
          {!form.cbAutoExcess && (
            <CurrencyInput hideUnit label="교부받은 주식수 (초과분; 미입력 시 증가주식수)" value={form.cbCreditedShares} onChange={(v) => set({ cbCreditedShares: v })} placeholder="교부받은 주식수" />
          )}
          <ToggleCard
            tone="amber"
            checked={form.cbAutoInterestLoss}
            onCheckedChange={(v) => set({ cbAutoInterestLoss: v })}
            title="이자손실분 자동계산 (PV §10의2)"
            description="ON: 만기상환금액·발행이율·적정할인율 현가계수로 산출. OFF: 이자손실분 직접입력"
          >
            <CurrencyInput label="만기상환금액 (원금)" value={form.cbBondMaturity} onChange={(v) => set({ cbBondMaturity: v })} />
            <FieldCard label="사채발행이율" hint="표면이율" unit="%">
              <DecimalInput value={form.cbCouponRatePct} onChange={(v) => set({ cbCouponRatePct: v })} />
            </FieldCard>
            <FieldCard label="적정할인율 현가계수" hint="공시 현가계수표 값">
              <DecimalInput value={form.cbPvFactorAppr} onChange={(v) => set({ cbPvFactorAppr: v })} />
            </FieldCard>
            <FieldCard label="적정할인율 연금현가계수" hint="공시 연금현가계수표 값">
              <DecimalInput value={form.cbAnnuityFactorAppr} onChange={(v) => set({ cbAnnuityFactorAppr: v })} />
            </FieldCard>
          </ToggleCard>
          {!form.cbAutoInterestLoss && (
            <CurrencyInput label="이자손실분" value={form.cbInterestLoss} onChange={(v) => set({ cbInterestLoss: v })} />
          )}
          <FieldCard
            label="인수 시 기과세 이익 (§30①1)"
            hint="인수·취득 단계(§40①1호)가 공모 발행으로 적용 제외되어 0이었다면 여기도 0을 입력하세요. 제외된 이익을 다시 차감하면 과세가 과소해집니다."
          >
            <CurrencyInput hideLabel label="인수 시 기과세 이익 (§30①1)" value={form.cbAcqGainPrior} onChange={(v) => set({ cbAcqGainPrior: v })} />
          </FieldCard>
          <FieldCard
            label="전환가능기간 전환사채 양도차익 (선택 — 양도 cap §30①2 단서)"
            hint="전환사채등을 전환가능기간에 양도한 경우에만 입력하세요(양도가액 − 취득가액). 이 경우 위 평가가액·종가평균·주식수는 양도일 기준(교부받을 주식가액 §30⑤2호)으로 입력합니다 — 양도 전 2개월 평균, 양도일 이후 2개월 종가평균."
          >
            <CurrencyInput hideLabel label="전환가능기간 전환사채 양도차익 (선택 — 양도 cap §30①2 단서)" value={form.cbTransferGainForCap} onChange={(v) => set({ cbTransferGainForCap: v })} />
          </FieldCard>
        </>
      )}
      {ct === "conversion_reverse" && (
        <FieldCard label="특수관계인 전환 전 보유 지분비율" hint="라목 비율 가중" unit="%">
          <DecimalInput value={form.cbRelatedPreRatioPct} onChange={(v) => set({ cbRelatedPreRatioPct: v })} />
        </FieldCard>
      )}
      {/* §43²·영 §32의4 7호 — 같은 호 선행 거래. 2호 라목은 기준 0원이라 표가 없다 */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="cbPriorSameClauseRows"
        benefitHint={`같은 호(${ct === "acquisition" ? "①1호 인수·취득" : ct === "transfer" ? "①3호 양도" : "①2호 주식전환"})의 이익만 — 1억 금액기준 판정에만 합산하고 과세는 이번 거래분입니다`}
      />
    </ToneCard>
  );
}
