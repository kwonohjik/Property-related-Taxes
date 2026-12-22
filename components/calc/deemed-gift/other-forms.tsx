"use client";

/**
 * 증여로 보는 경우 Phase 3 — 기타이익·자본거래연계 입력 폼
 * (§41의2·§41의3·§41의5·§42·§42의2·§42의3).
 * §45의5 특정법인 폼은 800줄 정책으로 specific-corp-form.tsx로 분리 — 아래 re-export로 경로 보존.
 */

import { useMemo } from "react";
import { calcPerShareCorpGrowth } from "@/lib/tax-engine/gift-deemed/listing-gain";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ListingGainGuide } from "./ListingGainGuide";
import { ListingEligibilityFields } from "./ListingEligibilityFields";
import { MaxShareholderOver50Field } from "@/components/calc/inheritance/shared/MaxShareholderOver50Field";
import { listingGainOver50Needed } from "@/lib/calc/gift-deemed-listing-premium";
import { listingSettlementDateFromForm } from "./ListingEligibilityFields";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { excessDividendNeedsGiftContext } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { excessDividendUsesPriorGifts } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { resolveExcessDividendIncomeTaxMode } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { KiwoomValuationAutoFetchButton } from "@/components/calc/KiwoomValuationAutoFetchButton";
import { ExcessShareholderTable } from "./ExcessShareholderTable";
import { ExcessDividendPriorGiftRows } from "./ExcessDividendPriorGiftRows";
import { excessDividendPriorNeedsSurcharge } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { excessDividendR6InputDates } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { excessDividendPriorAscendant } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { excessDividendRoundMarriageBirthRequired } from "@/lib/calc/gift-deemed-excess-dividend-prior";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { DeemedFormState } from "./shared";
import { SameClausePriorTable } from "./SameClausePriorTable";
import { psuIsCollateral } from "@/lib/calc/gift-deemed-psu";
import { PSU_NOTICE_PERIOD } from "@/lib/calc/gift-deemed-psu";
import { PSU_NOTICE_SCOPE } from "@/lib/calc/gift-deemed-psu";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";

export { SpecificCorpFields } from "./specific-corp-form";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

/** §41의2 초과배당 */
export function ExcessDividendFields({ form, set }: Props) {
  const incomeTaxMode = resolveExcessDividendIncomeTaxMode(form.giftDate, form.edIncomeTaxMode);
  // 개정 전 배당은 율표뿐 — 선택지를 보이지 않는다
  const edTableOnly = resolveExcessDividendIncomeTaxMode(form.giftDate, "exempt") === "undetermined";
  const edRelatedRows = (form.edShareholders ?? []).filter((r) => r.role === "related_party");
  const edDate = toOptionalDate(form.giftDate);
  const edContextRequired =
    !!edDate && excessDividendNeedsGiftContext(edDate, form.edShareholders ?? [], form.edTargetDoneeId);
  const edUsesPriorGifts =
    !!edDate && excessDividendUsesPriorGifts(edDate, form.edShareholders ?? [], form.edTargetDoneeId, form.edSettlementMode);

  return (
    <div className="space-y-3">
      {/* ── 섹션 1: 주주 입력 (배당지급일=증여일은 상단 공통 증여일 사용 — §41의2①) ── */}
      <ToneCard tone="sky" sectionNum="1" title="주주별 배당 내역 — 비례배당·초과배당금액 자동산정 (시행령 §31의2②)">
        <ExcessShareholderTable
          rows={form.edShareholders}
          onChange={(rows) => set({ edShareholders: rows })}
        />
        {/* 초과배당은 특수관계인 **1인 단위**다(법 §41의2① 「본인이」 · 별지 제10호의5서식 수증자 1명).
            아래 소득세·정산·증여자 관계는 그 1명의 값이라 계산 대상을 고른다. 비례배당은 미리 계산하지
            않으므로(§0.5) 특수관계인 행 전부를 나열한다 — 초과수령이 없는 사람을 고르면 「초과배당 없음」. */}
        {edRelatedRows.length > 1 && (
          <div className="mt-3 space-y-1">
            <label className="text-xs font-semibold text-sky-800 dark:text-sky-200" htmlFor="ed-target-donee">
              계산 대상 수증자 (소득세·정산·증여자 관계 입력은 이 수증자의 값)
            </label>
            <select
              id="ed-target-donee"
              value={form.edTargetDoneeId}
              onChange={(e) => set({ edTargetDoneeId: e.target.value })}
              data-testid="ed-target-donee"
              className="w-full rounded-md border border-sky-200 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm"
            >
              <option value="">자동 — 영리법인이 아닌 첫 수증자</option>
              {edRelatedRows.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {r.name.trim() || `특수관계인 ${i + 1}`}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              특수관계인은 각자 따로 신고합니다. 다른 수증자는 선택을 바꿔 다시 계산하세요.
            </p>
          </div>
        )}
      </ToneCard>

      {/* ── 섹션 3: 소득세 상당액 모드 ── */}
      <ToneCard tone="amber" sectionNum="2" title="소득세 상당액 확정 여부 — 시행규칙 §10의3">
        {edTableOnly ? (
          <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="ed-legacy-mode-notice">
            2020.12.31. 이전 배당의 소득세 상당액은 시행규칙 §10의3의 율표로 산정합니다. 실제 납부한 소득세(분리과세·
            종합과세·비과세)를 대신 반영하지 않습니다 (부산고등법원 2024누20536).
          </p>
        ) : (
          <RadioCardGroup
            name="ed-income-tax-mode"
            tone="amber"
            value={incomeTaxMode ?? "undetermined"}
            onChange={(v) =>
              set({
                edIncomeTaxMode: v as DeemedFormState["edIncomeTaxMode"],
              })
            }
            options={[
              {
                value: "undetermined",
                label: "미확정 — 율표 자동 (시행규칙 §10의3①)",
                description: "증여일 연도 율표에 따라 소득세 상당액을 자동 산정합니다",
                testId: "ed-mode-undetermined",
              },
              {
                value: "exempt",
                label: "비과세 — 소득세 0원 (규칙 §10의3②1호)",
                description: "해당 배당이 소득세 비과세에 해당하는 경우",
                testId: "ed-mode-exempt",
              },
              {
                value: "separate",
                label: "분리과세 확정 — 실제 세액 입력 (규칙 §10의3②2호)",
                description: "분리과세로 납부한 실제 소득세액을 직접 입력합니다",
                testId: "ed-mode-separate",
              },
              {
                value: "comprehensive",
                label: "종합과세 확정 — ⓐ−ⓑ와 14% 상당액 중 큰 금액 (규칙 §10의3②3호)",
                description: "종합소득과세표준을 입력하면 둘 중 큰 금액으로 자동 계산합니다",
                testId: "ed-mode-comprehensive",
              },
            ]}
          />
        )}

        {/* 분리과세 세액 직접입력 */}
        {incomeTaxMode === "separate" && (
          <div className="pt-1">
            <CurrencyInput
              label="분리과세 소득세액"
              value={form.edSeparateTaxAmount}
              onChange={(v) => set({ edSeparateTaxAmount: v })}
              hint="분리과세 적용 소득세납부세액 (시행규칙 §10의3②2호)"
            />
          </div>
        )}

        {/* 종합과세 과세표준 입력 */}
        {incomeTaxMode === "comprehensive" && (
          <div className="pt-1 space-y-2">
            <CurrencyInput
              label="수증자 종합소득과세표준 ⓐ"
              value={form.edComprehensiveTaxBase}
              onChange={(v) => set({ edComprehensiveTaxBase: v })}
              hint="ⓐ기준 — 초과배당금액 포함 종합소득과세표준 (시행규칙 §10의3②3호)"
            />
            <CurrencyInput
              label="종합소득과세표준 ⓑ (초과배당 제외, 선택)"
              value={form.edComprehensiveTaxBaseExcluding}
              onChange={(v) => set({ edComprehensiveTaxBaseExcluding: v })}
              hint="미입력 시 ⓐ − 초과배당금액으로 자동 추정합니다"
            />
            <FieldCard
              label="소득 귀속연도 (선택)"
              hint="미입력 시 증여일(배당지급일) 연도를 소득 귀속연도로 적용합니다"
            >
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={form.edIncomeTaxYear}
                onChange={(e) => set({ edIncomeTaxYear: e.target.value.replace(/\D/g, "") })}
                placeholder="연도 4자리 (미입력 시 증여일 연도)"
                className="h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </FieldCard>
            <p className="text-xs text-muted-foreground">
              (ⓐ과세표준 세율 적용액 − ⓑ차감액 세율 적용액)과 (초과배당금액 × 14%) 중 큰 금액 — 계산 후 결과에
              표시됩니다.
            </p>
          </div>
        )}
      </ToneCard>

      {/* ── 섹션 4: 증여세 계산 맥락 (giftTaxContext) — 정산·구법 결과 표시용 ── */}
      <ToneCard
        tone="violet"
        sectionNum="3"
        title={
          edContextRequired
            ? "증여자와의 관계 (필수 — 2020.12.31. 이전 배당은 과세 여부 판정에 필요)"
            : "증여자와의 관계 (선택 — 입력 시 정산·구법 세액 추가 표시)"
        }
      >
        <RadioCardGroup
          name="ed-donor-relationship"
          tone="violet"
          value={form.edDonorRelationship ?? ""}
          onChange={(v) =>
            set({
              edDonorRelationship: v
                ? (v as DeemedFormState["edDonorRelationship"])
                : undefined,
            })
          }
          options={[
            {
              value: "spouse",
              label: "배우자",
              description: "증여재산공제 6억원",
              testId: "ed-rel-spouse",
            },
            {
              value: "lineal_ascendant_adult",
              label: "직계존비속 (성년)",
              description: "증여재산공제 5천만원",
              testId: "ed-rel-lineal-adult",
            },
            {
              value: "lineal_ascendant_minor",
              label: "직계존비속 (미성년)",
              description: "증여재산공제 2천만원",
              testId: "ed-rel-lineal-minor",
            },
            {
              value: "lineal_descendant",
              label: "직계비속 (성년)",
              description: "증여재산공제 5천만원",
              testId: "ed-rel-lineal-desc",
            },
            {
              value: "other_relative",
              label: "기타친족",
              description: "증여재산공제 1천만원",
              testId: "ed-rel-other",
            },
          ]}
        />

        {form.edDonorRelationship && (
          <div className="space-y-2 pt-1">
            <CurrencyInput
              label="10년 내 기적용 공제 누계 (선택)"
              value={form.edPriorDeductionApplied}
              onChange={(v) => set({ edPriorDeductionApplied: v })}
              hint={
                edUsesPriorGifts
                  ? "아래에서 합산되지 않는 증여(입력하지 않은 증여·합계 1천만원 미만 사전증여)에서 이미 적용된 공제 합계액"
                  : "과거 10년 내 동일인으로부터 받은 증여에서 이미 적용된 공제 합계액"
              }
            />
            <ToggleCard
              tone="rose"
              checked={form.edIsGenerationSkip}
              onCheckedChange={(v) => set({ edIsGenerationSkip: v, edIsMinorGenerationSkip: v ? form.edIsMinorGenerationSkip : false })}
              title="세대생략 할증 (§27)"
              description="수증자가 증여자의 자녀를 건너뛴 직계비속인 경우 30% 할증"
              data-testid="ed-generation-skip-toggle"
            />
            {form.edIsGenerationSkip && (
              <ToggleCard
                tone="rose"
                checked={form.edIsMinorGenerationSkip}
                onCheckedChange={(v) => set({ edIsMinorGenerationSkip: v })}
                title="미성년 세대생략 할증 (§57①)"
                description="수증자가 미성년자이고 20억 초과인 경우 40% 할증 적용"
                data-testid="ed-minor-generation-skip-toggle"
              />
            )}
          </div>
        )}
      </ToneCard>

      {/* ── 섹션 5: 정산 (§41의2②③) — 2021.1.1 이후 배당 전용 ── */}
      {/* §0.5 환류: isDiligentFiler 엔진 미사용. isWithinFilingDeadline은 신고세액공제에 사용 */}
      <ToggleCard
        tone="emerald"
        checked={form.edSettlementMode}
        onCheckedChange={(v) => set({ edSettlementMode: v })}
        title="정산 입력 (§41의2②③)"
        description="실제 소득세 납부 후 당초·정산 증여세 차액을 계산합니다 (2021.1.1 이후 배당)"
        data-testid="ed-settlement-toggle"
      >
        <div className="space-y-3 pt-1">
          <CurrencyInput
            label="실제 소득세납부세액 (§31의2④)"
            value={form.edActualIncomeTax}
            onChange={(v) => set({ edActualIncomeTax: v })}
            hint="납부세액 0원인 경우도 0 입력 (시행규칙 §10의3② 확정소득세)"
          />
          <ToggleCard
            tone="emerald"
            checked={form.edIsWithinFilingDeadline}
            onCheckedChange={(v) => set({ edIsWithinFilingDeadline: v })}
            title="기한 내 신고 예정 (신고세액공제 3%)"
            description="법정 신고기한 내 신고 시 산출세액의 3%가 공제됩니다 (§69)"
            data-testid="ed-within-filing-deadline-toggle"
          />
          <p className="text-xs text-muted-foreground">
            정산 결과(당초·정산 증여세 차액·추납/환급)는 계산 후 결과 화면에 표시됩니다.
          </p>
        </div>
      </ToggleCard>

      {form.edDonorRelationship && edUsesPriorGifts && (
        <ExcessDividendPriorGiftRows
          rows={form.edPriorGifts ?? []}
          onChange={(rows) => set({ edPriorGifts: rows })}
          needsSurcharge={excessDividendPriorNeedsSurcharge(form)}
          dividendDate={form.giftDate}
          r6Dates={excessDividendR6InputDates(form)}
          ascendant={excessDividendPriorAscendant(form)}
          marriageBirthRequired={(row) => excessDividendRoundMarriageBirthRequired(form, row)}
        />
      )}
    </div>
  );
}

/** §41의3 상장이익 / §41의5 합병상장이익 */
export function ListingGainFields({ form, set }: Props) {
  // 령§31의3⑤ 자동계산 echo — (순손익 합계 ÷ 분모월수) × 곱수월수 (1월미만=1월)
  const autoCorpGrowth = useMemo(
    () =>
      calcPerShareCorpGrowth({
        totalNetIncomePerShare: parseAmount(form.lgTotalNetIncome),
        monthsBusinessStartToListingPrevDay: parseAmount(form.lgMonthsBusinessStart),
        monthsAcqToSettlement: parseAmount(form.lgMonthsAcqToSettlement),
      }),
    [form.lgTotalNetIncome, form.lgMonthsBusinessStart, form.lgMonthsAcqToSettlement],
  );
  // 정산기준일 — 엔진 `deriveSettlementDate`와 같은 함수(D-4). 키움 조회 기준일·곱수 월수 힌트에 쓴다
  const settlementDate = useMemo(() => listingSettlementDateFromForm(form), [form]);

  return (
    <ToneCard tone="emerald" bodyClassName="space-y-3">
      <RadioCardGroup
        name="lg-event"
        tone="emerald"
        layout="inline"
        value={form.lgEventType}
        onChange={(v) => set({ lgEventType: v })}
        options={[
          { value: "listing", label: "상장 (§41의3)", testId: "lg-event-listing" },
          { value: "merger", label: "합병상장 (§41의5)", testId: "lg-event-merger" },
        ]}
      />
      <ListingEligibilityFields form={form} set={set} />
      {/* §63①1 정산기준일 평가가액 키움 자동조회 (선택) — onFill로 lgSettlementPrice 자동채움, 미설정 시 수동 입력 */}
      <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2 dark:bg-emerald-950/40">
        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">§63①1 정산기준일 평가가액 자동조회 (키움, 선택)</p>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={form.lgStockCode}
          onChange={(e) => set({ lgStockCode: e.target.value })}
          placeholder="6자리 숫자"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          data-testid="lg-stock-code"
        />
        <p className="text-xs text-muted-foreground">
          조회 기준일 = 위 요건 판정의 정산기준일{settlementDate ? ` (${settlementDate})` : " — 날짜를 모두 입력하면 조회할 수 있습니다"}
        </p>
        <KiwoomValuationAutoFetchButton
          variant="card"
          stockCode={form.lgStockCode}
          valuationDate={settlementDate ?? ""}
          onFill={(patch) => set({ lgSettlementPrice: String(patch.listedStockAvgPrice) })}
        />
      </div>
      <CurrencyInput label="정산기준일 1주당 평가가액" value={form.lgSettlementPrice} onChange={(v) => set({ lgSettlementPrice: v })} hint={form.lgEventType === "merger" ? "합병등기일 +3개월 (§63 평가)" : "상장일 +3개월 (§63 평가)"} />
      {/* §63③ 최대주주 할증 (정산기준일 평가가액에 정산기준일별 가산율 적용) */}
      <ToggleCard
        tone="amber"
        checked={form.lgMajorShareholder}
        onCheckedChange={(v) =>
          set({
            lgMajorShareholder: v,
            lgSurchargeExempt: v ? form.lgSurchargeExempt : false,
            ...(v ? {} : { lgSurchargeExemptKind: "" as const }),
            ...(v ? {} : { lgMajorShareholderOver50: "" as const }),
          })
        }
        title="최대주주 등 — 정산기준일 평가가액 할증 (§63③)"
        description="최대주주·특수관계인 주식은 §63 평가가액에 정산기준일별 가산율을 가산 (100분의 20 · 정산기준일 2019.12.31. 이전 50% 초과 100분의 30)"
        data-testid="lg-major-shareholder-toggle"
      />
      {form.lgMajorShareholder && (
        <ToggleCard
          tone="amber"
          checked={form.lgSurchargeExempt}
          onCheckedChange={(v) => set({ lgSurchargeExempt: v, ...(v ? {} : { lgSurchargeExemptKind: "" as const }) })}
          title="중소·중견기업 또는 3년연속 결손법인 — 할증 배제 (§63③ 단서)"
          description="해당 시 최대주주여도 할증 미적용 — 중소기업·3년연속 결손법인은 정산기준일과 관계없이, 중견기업은 정산기준일 2023.1.1. 이후만 배제"
          data-testid="lg-surcharge-exempt-toggle"
        >
          <RadioCardGroup
            name="lg-surcharge-exempt-kind"
            tone="amber"
            value={form.lgSurchargeExemptKind}
            onChange={(v) => set({ lgSurchargeExemptKind: v as DeemedFormState["lgSurchargeExemptKind"] })}
            options={[
              {
                value: "sme_or_loss",
                label: "중소기업 또는 3년연속 결손법인",
                description: "정산기준일과 관계없이 할증하지 않습니다",
                testId: "lg-surcharge-exempt-kind-sme-or-loss",
              },
              {
                value: "mid_sized",
                label: "중견기업",
                description: "정산기준일 2023.1.1. 이후만 할증하지 않습니다 — 그 전은 일반기업과 같이 가산",
                testId: "lg-surcharge-exempt-kind-mid-sized",
              },
            ]}
          />
        </ToggleCard>
      )}
      {listingGainOver50Needed(form) && (
        <MaxShareholderOver50Field
          value={form.lgMajorShareholderOver50 === "" ? undefined : form.lgMajorShareholderOver50 === "over"}
          onChange={(v) => set({ lgMajorShareholderOver50: v ? "over" : "within" })}
          name="lg-major-shareholder-over50"
          tone="amber"
          field="lgMajorShareholderOver50"
        />
      )}
      <CurrencyInput label="1주당 증여세 과세가액(취득가액)" value={form.lgAcqValue} onChange={(v) => set({ lgAcqValue: v })} placeholder="1주당 과세가액(취득가액) (원)" hint="필수 — 해당 금액이 0원이면 0 입력 · 저가로 취득해 취득 때 증여세가 과세됐으면 그 증여재산가액을 더한 금액(집행기준 41의3-31의3-5 — 확인 필요)" />

      {/* 1주당 기업가치 실질증가이익 — 직접입력 / 월수 산식 자동계산 (령§31의3⑤) */}
      <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 dark:bg-emerald-950/40">
        <RadioCardGroup
          name="lg-corp-growth-mode"
          tone="emerald"
          layout="inline"
          value={form.lgCorpGrowthMode}
          onChange={(v) => set({ lgCorpGrowthMode: v })}
          options={[
            { value: "direct", label: "1주당 기업가치 직접 입력", testId: "lg-corp-growth-mode-direct" },
            { value: "auto", label: "월수 산식 자동계산", testId: "lg-corp-growth-mode-auto" },
          ]}
        />
        {form.lgCorpGrowthMode === "direct" ? (
          <CurrencyInput label="1주당 기업가치 실질증가이익" allowNegative value={form.lgCorpGrowth} onChange={(v) => set({ lgCorpGrowth: v })} hint={`시행령 §31의3⑤ (기업가치 감소 시 음수 입력) · 결손금 등으로 1주당 순손익액으로 계산하는 것이 불합리하면 1주당 순자산가액의 증가분으로 계산할 수 있음(${GIFT.LISTING_GAIN_CORP_GROWTH_NET_ASSET})`} />
        ) : (
          <>
            <CurrencyInput label="사업연도별 1주당 순손익액 합계" allowNegative value={form.lgTotalNetIncome} onChange={(v) => set({ lgTotalNetIncome: v })} hint={`증여·취득일 속한 사업연도개시일~상장전일 합계 (령§31의3⑤1, 결손 시 음수) · 상장일이 속한 사업연도분을 산정하기 어려우면 직전 사업연도 1주당 순손익액을 그 사업연도 월수로 나눈 금액에 상장일이 속한 사업연도 개시일부터 상장일 전일까지 월수를 곱한 금액으로 할 수 있음(${GIFT.LISTING_GAIN_LISTING_YEAR_NET_INCOME}) · 결손금 등으로 불합리하면 「1주당 기업가치 직접 입력」에 1주당 순자산가액 증가분 입력(${GIFT.LISTING_GAIN_CORP_GROWTH_NET_ASSET})`} />
            <CurrencyInput hideUnit label="사업연도개시일~상장전일 월수" value={form.lgMonthsBusinessStart} onChange={(v) => set({ lgMonthsBusinessStart: v })} hint="분모 월수 (1월미만은 1월)" placeholder="월수" />
            <CurrencyInput hideUnit label="증여·취득일~정산기준일 월수" value={form.lgMonthsAcqToSettlement} onChange={(v) => set({ lgMonthsAcqToSettlement: v })} hint={`곱수 월수 (령§31의3⑤2, 1월미만은 1월)${form.giftDate && settlementDate ? ` — 증여·취득일 ${form.giftDate}부터 정산기준일 ${settlementDate}까지` : ""}`} placeholder="월수" />
            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-200" data-testid="lg-corp-growth-echo">
              → 1주당 기업가치 실질증가이익 {autoCorpGrowth.toLocaleString("ko-KR")}
            </p>
          </>
        )}
      </div>

      <CurrencyInput hideUnit label="증여·유상취득 주식수" value={form.lgShares} onChange={(v) => set({ lgShares: v })} placeholder="증여·유상취득 주식수" />

      {/* 환급세액 추정용(선택) — 정산기준일 가액이 당초 과세가액보다 낮아 환급 판정일 때만 쓴다 */}
      <CurrencyInput label="당초 납부한 증여세액 (선택)" value={form.lgOriginalGiftTax} onChange={(v) => set({ lgOriginalGiftTax: v })} hint="평가손실 환급(정산기준일 가액 < 당초 과세가액)일 때만 사용 — 입력하면 환급세액을 추정해 보여줌" />

      {/* 무상주 환산 안내 (령§31의3⑦ → 칙§17의3⑤) — 환산은 §56 평가의 발행주식총수 조정이라 1주당 입력값에 반영 */}
      <div
        className="rounded-lg border border-amber-200 bg-amber-50/40 p-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200 dark:bg-amber-950/40"
        data-testid="lg-bonus-share-notice"
      >
        ※ 증여·취득일부터 상장 전일까지 <b>무상주(증자)</b>를 발행한 경우, 환산주식수 기준으로 1주당 평가가액·순손익액을 산정해 입력하세요 (령§31의3⑦ → 칙§17의3⑤).
        <br />
        환산주식수 = 과거 사업연도말 주식수 ×{" "}
        <Frac top="증자 직전 주식수 + 증자 주식수" bottom="증자 직전 주식수" />
      </div>

      {/* §41의3·§41의5 적용 요건·특례 정보성 안내 — 문구는 ListingGainGuide(법 본문·집행기준 원문 기준) */}
      <ListingGainGuide eventType={form.lgEventType} />
    </ToneCard>
  );
}

/** §42 재산사용·용역제공 */
export function PropertyServiceUseFields({ form, set }: Props) {
  const isFree = form.psuSubType === "free_use";
  const isCollateral = psuIsCollateral(form);
  return (
    <ToneCard tone="violet" bodyClassName="space-y-3">
      <div className="space-y-1 text-xs text-muted-foreground" data-testid="psu-notice">
        <p data-testid="psu-notice-scope">{PSU_NOTICE_SCOPE}</p>
        <p data-testid="psu-notice-period">{PSU_NOTICE_PERIOD}</p>
      </div>
      <RadioCardGroup
        name="psu-subtype"
        tone="violet"
        value={form.psuSubType}
        onChange={(v) => set({ psuSubType: v })}
        options={[
          { value: "free_use", label: "무상 사용·용역제공받음 (§42①1호)", testId: "psu-subtype-free_use" },
          { value: "low_price", label: "저가 사용·용역제공받음 (§42①1·3호)", testId: "psu-subtype-low_price" },
          { value: "high_price", label: "고가 사용하게함·용역제공 (§42①2·4호)", testId: "psu-subtype-high_price" },
        ]}
      />
      {isFree && (
        <RadioCardGroup
          name="psu-free-kind"
          tone="violet"
          value={isCollateral ? "collateral" : "market"}
          onChange={(v) => set({ psuFreeKind: v })}
          options={[
            { value: "market", label: "그 외 — 지급하여야 할 시가 상당액 (영 §32①1호 나목)", testId: "psu-free-kind-market" },
            { value: "collateral", label: "타인의 재산을 무상으로 담보로 제공하고 금전 등을 차입 (영 §32①1호 가목)", testId: "psu-free-kind-collateral" },
          ]}
        />
      )}
      {isCollateral ? (
        <>
          <CurrencyInput label="차입금" value={form.psuLoanAmount} onChange={(v) => set({ psuLoanAmount: v })} hint="적정 이자율은 위 «증여일»(=차입일) 기준으로 자동 적용 — 2016.3.21.~ 연 4.6%, 2016.2.5.~2016.3.20. 연 8.5%. 기준금액 1천만원 이상이면 과세" placeholder="차입금 (원)" />
          <CurrencyInput label="실제 지급하였거나 지급할 이자" value={form.psuActualInterest} onChange={(v) => set({ psuActualInterest: v })} hint="없으면 0을 입력하세요" placeholder="이자 (원)" />
        </>
      ) : (
        <CurrencyInput label={isFree ? "재산사용·용역 시가 상당액" : "시가"} value={form.psuMarketValue} onChange={(v) => set({ psuMarketValue: v })} hint={isFree ? "기준금액 1천만원 이상이면 과세" : "기준금액 시가의 30% 이상이면 과세"} placeholder={isFree ? "시가 상당액 (원)" : "시가 (원)"} />
      )}
      {!isFree && (
        <CurrencyInput label="대가" value={form.psuConsideration} onChange={(v) => set({ psuConsideration: v })} />
      )}
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.psuRelated}
        onCheckedChange={(v) => set({ psuRelated: v })}
        title="특수관계인 간 거래"
        description="끄면 §42③ — 정당한 사유 없는 경우만 과세"
      />
      {!form.psuRelated && (
        <ToggleCard
          lawLinks="상증법"
          tone="amber"
          checked={form.psuJustifiable}
          onCheckedChange={(v) => set({ psuJustifiable: v })}
          title="거래관행상 정당한 사유 있음 (§42③)"
        />
      )}
      {/* §43²·영 §32의4 10호 — 금액기준(1천만원)이 있는 무상에서만. 법 §42① 같은 호에는 무상·저가가 함께 있다 */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="psuPriorSameClauseRows"
        benefitHint="같은 호(재산 사용이면 §42①1호, 용역이면 3호 — 무상·저가 모두)의 이익만 — 1천만원 금액기준 판정에만 합산하고 과세는 이번 이익입니다"
      />
    </ToneCard>
  );
}

/** §42의2 법인 조직변경 */
export function OrgChangeFields({ form, set }: Props) {
  const isShare = form.ocSubType === "share_change";
  return (
    <ToneCard tone="amber" bodyClassName="space-y-3">
      <RadioCardGroup
        name="oc-subtype"
        tone="amber"
        layout="inline"
        value={form.ocSubType}
        onChange={(v) => set({ ocSubType: v })}
        options={[
          { value: "share_change", label: "소유지분 변동", testId: "oc-subtype-share_change" },
          { value: "value_change", label: "평가액 변동", testId: "oc-subtype-value_change" },
        ]}
      />
      {isShare ? (
        <>
          <CurrencyInput hideUnit label="변동 전 지분" value={form.ocPreShares} onChange={(v) => set({ ocPreShares: v })} placeholder="주식수" />
          <CurrencyInput hideUnit label="변동 후 지분" value={form.ocPostShares} onChange={(v) => set({ ocPostShares: v })} placeholder="주식수" />
          <CurrencyInput label="변동 후 1주당 가액" value={form.ocPostPerShare} onChange={(v) => set({ ocPostPerShare: v })} />
        </>
      ) : (
        <>
          <CurrencyInput label="변동 전 가액" value={form.ocPreValue} onChange={(v) => set({ ocPreValue: v })} />
          <CurrencyInput label="변동 후 가액" value={form.ocPostValue} onChange={(v) => set({ ocPostValue: v })} />
        </>
      )}
      <CurrencyInput label="변동 전 해당 재산가액 (기준금액 산정)" value={form.ocBaseValue} onChange={(v) => set({ ocBaseValue: v })} hint="기준금액 = (변동 전 재산가액 × 30%)와 3억원 중 작은 금액" placeholder="변동 전 재산가액 (원)" />
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        checked={form.ocRelated}
        onCheckedChange={(v) => set({ ocRelated: v })}
        title="특수관계인 간 거래"
        description="끄면 §42의2② — 정당한 사유 없는 경우만 과세"
      />
      {!form.ocRelated && (
        <ToggleCard
          lawLinks="상증법"
          tone="amber"
          checked={form.ocJustifiable}
          onCheckedChange={(v) => set({ ocJustifiable: v })}
          title="거래관행상 정당한 사유 있음 (§42의2②)"
        />
      )}
    </ToneCard>
  );
}

/** §42의3 재산취득 후 가치증가 — 계산사례 프리셋 (국세청 2004 개정세법 해설 pp.197~200) */
const VI_PRESETS: { label: string; testId: string; v: Partial<DeemedFormState> }[] = [
  { label: "①형질변경", testId: "deemed-vi-preset-1", v: { viCurrentValue: "2000000000", viAcqCost: "100000000", viNormalIncrease: "10000000", viContribution: "20000000", viAcqCause: "gift", viReason: "form_change" } },
  { label: "②공유물분할", testId: "deemed-vi-preset-2", v: { viCurrentValue: "7500000000", viAcqCost: "5000000000", viNormalIncrease: "0", viContribution: "0", viAcqCause: "", viReason: "partition" } },
  { label: "③비상장주식 상장", testId: "deemed-vi-preset-3", v: { viCurrentValue: "10000000000", viAcqCost: "1000000000", viNormalIncrease: "0", viContribution: "0", viAcqCause: "borrowed_funds", viReason: "similar" } },
  { label: "④사업 인허가", testId: "deemed-vi-preset-4", v: { viCurrentValue: "5000000000", viAcqCost: "100000000", viNormalIncrease: "50000000", viContribution: "50000000", viAcqCause: "borrowed_funds", viReason: "license" } },
];

/** §42의3 재산취득 후 가치증가 */
export function ValueIncreaseFields({ form, set }: Props) {
  return (
    <ToneCard tone="rose" bodyClassName="space-y-3">
      {/* 계산사례 프리셋 */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">계산사례:</span>
        {VI_PRESETS.map((p) => (
          <button
            key={p.testId}
            type="button"
            data-testid={p.testId}
            onClick={() => set(p.v)}
            className="rounded-md border border-rose-300 bg-white/70 dark:bg-white/5 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:text-rose-300"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* ① 취득사유 (§42의3①1·2·3호) */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">취득사유 (§42의3①)</p>
        <RadioCardGroup
          name="deemed-vi-cause"
          tone="amber"
          layout="stack"
          value={form.viAcqCause}
          onChange={(v) => set({ viAcqCause: v })}
          options={[
            { value: "gift", label: "특수관계인으로부터 증여 (①1호)" },
            { value: "inside_info", label: "내부정보 제공받아 유상취득 (①2호)" },
            { value: "borrowed_funds", label: "차입·담보차입 자금으로 취득 (①3호)" },
            { value: "non_related", label: "특수관계인이 아닌 자로부터 취득 (③)" },
          ]}
        />
        <p className="text-xs text-muted-foreground" data-testid="deemed-vi-self-means-hint">
          직업·연령·소득·재산상태로 보아 자력으로 해당 행위를 할 수 없다고 인정되는 자가 받은 이익만 과세됩니다 (§42의3①).
        </p>
      </div>

      {/* ② 재산가치증가사유 (시행령 §32의3①) */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">재산가치증가사유 (시행령 §32의3①)</p>
        <RadioCardGroup
          name="deemed-vi-reason"
          tone="amber"
          layout="stack"
          value={form.viReason}
          onChange={(v) => set({ viReason: v })}
          options={[
            { value: "form_change", label: "개발사업·형질변경·공유물분할·인가허가 (①1호)" },
            { value: "kotc_registration", label: "한국금융투자협회 등록 K-OTC (①2호)" },
            { value: "konex_listing", label: "코넥스시장 상장 (①3호)" },
            { value: "similar", label: "그 밖의 유사 사유 (①4호)" },
          ]}
        />
        {form.viReason === "similar" && (
          <p className="rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-300" data-testid="deemed-vi-exchange-hint">
            ⚠ 유가증권·코스닥시장 상장 이익은 §42의3에서 제외되어 §41의3 상장이익으로 과세됩니다.
          </p>
        )}
      </div>

      {/* ③ 금액 */}
      <CurrencyInput label="사유발생일 현재 재산가액" value={form.viCurrentValue} onChange={(v) => set({ viCurrentValue: v })} />
      <CurrencyInput label="취득가액" value={form.viAcqCost} onChange={(v) => set({ viAcqCost: v })} hint="증여받은 재산은 증여세 과세가액" />
      <CurrencyInput label="통상적인 가치상승분" value={form.viNormalIncrease} onChange={(v) => set({ viNormalIncrease: v })} />
      <CurrencyInput label="가치상승기여분" value={form.viContribution} onChange={(v) => set({ viContribution: v })} hint="자본적지출액 등" />

      {/* ④ 기간 (5년 요건 echo) */}
      <FieldCard label="취득일" hint="취득일부터 5년이 지나 사유가 발생하면 과세 제외 (거짓·부정한 방법 제외)">
        <div data-testid="deemed-vi-acq-date">
          <DateInput value={form.viAcqDate} onChange={(v) => set({ viAcqDate: v })} />
        </div>
      </FieldCard>
      <FieldCard label="사유발생일" hint="사유 발생 전에 양도했으면 양도일 (§42의3②) · 2016.1.1. 전이면 계산하지 않습니다 (구 §42④)">
        <div data-testid="deemed-vi-event-date">
          <DateInput value={form.viEventDate} onChange={(v) => set({ viEventDate: v })} />
        </div>
      </FieldCard>

      {/* ⑤ §42의3③ — 기간 제한·특수관계 요건을 푼다 */}
      <ToggleCard
        tone="rose"
        checked={form.viFraud}
        onCheckedChange={(v) => set({ viFraud: v })}
        title="거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정됨 (§42의3③)"
        description="5년 기간 제한이 없고, 특수관계인이 아닌 자로부터 취득한 경우에도 과세됩니다"
        data-testid="deemed-vi-fraud-toggle"
      />
    </ToneCard>
  );
}
