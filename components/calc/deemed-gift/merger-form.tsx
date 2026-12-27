"use client";

/** 증여로 보는 경우 — 합병 §38 입력 폼. capital-forms.tsx에서 분리(800줄 정책 · 7-13). */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { DeemedFormState } from "./shared";
import { SameClausePriorTable } from "./SameClausePriorTable";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { isMergerMatrixMode } from "@/lib/calc/gift-deemed-api";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

/** 합병 주주 구성 행 편집 (과대평가·과소평가 법인 공용). id=name 매칭. */
type ShRow = { name: string; shares: string; isForProfitCorp?: boolean; priorSameClauseGain?: string; relatedShares?: string; newCompanyRelatedShares?: string; deemedDividend?: string };
function ShareholderRows({
  label,
  hint,
  tone,
  rows,
  onChange,
  testIdPrefix,
  forProfitToggle = false,
  newCompanyRelated = false,
}: {
  label: string;
  hint: string;
  tone: "emerald" | "rose";
  rows: ShRow[];
  onChange: (rows: ShRow[]) => void;
  testIdPrefix: string;
  /** 수증자(과대평가) 행에만 — 증여자 행에 두면 켜도 엔진이 읽지 않는 거짓 입력 경로가 된다 */
  forProfitToggle?: boolean;
  /** 신설합병 수증자 행에만 — 신설법인 합병 후 특수관계인 주식수(§28② 신설법인 판정) */
  newCompanyRelated?: boolean;
}) {
  const border = tone === "emerald" ? "border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/40" : "border-rose-200 bg-rose-50/40 dark:bg-rose-950/40";
  const text = tone === "emerald" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300";
  const update = (i: number, patch: Partial<ShRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className={`space-y-2 rounded-lg border ${border} p-2`}>
      <p className={`text-xs font-semibold ${text}`}>{label}</p>
      <p className="text-caption text-muted-foreground">{hint}</p>
      {rows.map((r, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-center gap-2">
            <input
              className="h-9 w-24 rounded-md border border-input bg-background px-2 text-sm"
              placeholder="주주명"
              value={r.name}
              onChange={(e) => update(i, { name: e.target.value })}
              data-testid={`${testIdPrefix}-name-${i}`}
            />
            <div className="flex-1">
              <CurrencyInput label="주식수" hideLabel value={r.shares} onChange={(v) => update(i, { shares: v })} hideUnit placeholder="합병 전 주식수" data-testid={`${testIdPrefix}-shares-${i}`} />
            </div>
            <button
              type="button"
              className="text-xs text-rose-700 hover:underline dark:text-rose-400"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              삭제
            </button>
          </div>
          {/* 「상증령」§28② — 대주주등은 본인과 특수관계인의 지분을 합해 1% 이상 또는 액면가액 3억원 이상 */}
          <CurrencyInput
            label="같은 법인 특수관계인 보유 주식수 (§28② · 선택)"
            value={r.relatedShares ?? ""}
            onChange={(v) => update(i, { relatedShares: v })}
            hideUnit
            placeholder="특수관계인 주식수"
            data-testid={`${testIdPrefix}-related-${i}`}
            hint="대주주등 판정(지분 1%·액면가액 3억원)에만 본인 주식수에 더합니다 — 특수관계인이 위 목록에 있어도 그 주식수를 여기 적습니다"
          />
          {newCompanyRelated && (
            <CurrencyInput
              label="신설법인 특수관계인 보유 주식수 (합병 후 · §28② · 선택)"
              value={r.newCompanyRelatedShares ?? ""}
              onChange={(v) => update(i, { newCompanyRelatedShares: v })}
              hideUnit
              placeholder="특수관계인 주식수"
              data-testid={`${testIdPrefix}-newco-related-${i}`}
              hint="신설법인 대주주등 판정에만 이 주주의 합병 후 주식수(교부 환산)에 더합니다"
            />
          )}
          {/* 「상증법」§2 9호·§4의2①·③ — 영리법인 수증자는 납세의무자가 아니다. 이 행의 과세분만 빠진다 */}
          {/* §43²·영 §32의4 3호 — 수증자별 3억 판정이라 행마다 1년 이내 합병 이익 합계를 받는다 */}
          {forProfitToggle && (
            <CurrencyInput
              label="1년 이내 합병으로 얻은 이익 합계 (§43² · 선택)"
              value={r.priorSameClauseGain ?? ""}
              onChange={(v) => update(i, { priorSameClauseGain: v })}
              data-testid={`${testIdPrefix}-prior-${i}`}
              hint="이 주주가 수증자로서 증여일 전 1년 이내 합병으로 얻은 이익 — 3억 금액기준 판정에만 더하고, 과세는 이번 이익입니다"
            />
          )}
          {forProfitToggle && (
            <CurrencyInput
              label="합병 의제배당 과세금액 (§4의2③ 차감 · 선택)"
              value={r.deemedDividend ?? ""}
              onChange={(v) => update(i, { deemedDividend: v })}
              data-testid={`${testIdPrefix}-dividend-${i}`}
              hint="이 주주에게 합병 의제배당(소득세법 §17②4호)으로 소득세가 과세되는 금액 — 증여이익에서 뺍니다"
            />
          )}
          {forProfitToggle && (
            <ToggleCard
              variant="chip"
              tone="violet"
              checked={r.isForProfitCorp === true}
              onCheckedChange={(v) => update(i, { isForProfitCorp: v })}
              title="영리법인 수증자 (§4의2①·③ — 증여세 납세의무자 아님)"
              data-testid={`${testIdPrefix}-corp-${i}`}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className={`text-xs font-medium ${text} hover:underline`}
        onClick={() => onChange([...rows, { name: "", shares: "" }])}
        data-testid={`${testIdPrefix}-add`}
      >
        + 주주 추가
      </button>
    </div>
  );
}

/** (7) 합병 §38 — 주식교부(§28③1) / 주식 외 재산교부(§28③2) */
export function MergerFields({ form, set }: Props) {
  const isStock = form.mrgCaseType !== "non_stock";
  const useSh = form.mrgUseShareholders;
  const isAuto = useSh || form.mrgMergedPriceMode === "auto";
  const splitNet = form.mrgIsSplitMerger && form.mrgSplitMode === "net_asset_ratio"; // 과대평가 1주평가 안분 대체
  return (
    <ToneCard tone="emerald" bodyClassName="space-y-3">
      <RadioCardGroup
        lawLinks="상증령"
        name="mrg-case"
        tone="emerald"
        layout="inline"
        value={form.mrgCaseType}
        onChange={(v) => set({ mrgCaseType: v })}
        options={[
          { value: "stock", label: "주식 교부 (§28③1)", testId: "mrg-case-stock" },
          { value: "non_stock", label: "주식 외 재산 교부 (§28③2)", testId: "mrg-case-non_stock" },
        ]}
      />
      {/* G0 과세요건 전제 (§28① — 차단 아님, 안내) */}
      <ToggleCard
        lawRefs={[{ label: "§28①", legalBasis: "상속세및증여세법 시행령 §28①" }, { label: "§38", legalBasis: "상속세및증여세법 §38" }, { label: "§165의4", legalBasis: "자본시장법 §165의4" }]}
        tone="rose"
        checked={form.mrgIsRelatedCompany}
        onCheckedChange={(v) => set({ mrgIsRelatedCompany: v })}
        title="특수관계 법인 간 합병 (§28①)"
        description="특수관계 법인 간 합병만 §38 과세대상 — 끄면 과세대상이 아닌 것으로 계산합니다. 자본시장법 §165의4에 따른 주권상장법인 합병은 특수관계 법인 간 합병으로 보지 않으므로 끕니다."
      />
      {isStock ? (
        <>
          {/* Phase B 주주 매트릭스 모드 토글 */}
          <ToggleCard
            tone="sky"
            checked={useSh}
            onCheckedChange={(v) => set({ mrgUseShareholders: v })}
            title="다수 대주주·동일인 자기증여 입력 (주주 매트릭스)"
            description={`OFF: 단일 대주주 / ON: 양 법인 주주 구성 입력 → 수증자별·증여자별 안분, 동일인 자기증여 차감(${GIFT.MERGER_SELF_GIFT})`}
          />
          {/* Phase C 분할합병 §28⑦ — 과대평가 1주평가 산정 직전 */}
          <ToggleCard
            lawLinks="상증령"
            tone="amber"
            checked={form.mrgIsSplitMerger}
            onCheckedChange={(v) => set({ mrgIsSplitMerger: v })}
            title="분할합병 (§28⑦)"
            description="분할사업부문이 과대평가(이익측) 법인인 경우 — 분할사업부문 합병직전 주식가액 산정"
          >
            <RadioCardGroup
              lawLinks="상증법"
              name="mrg-split-mode"
              tone="amber"
              layout="inline"
              value={form.mrgSplitMode}
              onChange={(v) => set({ mrgSplitMode: v })}
              options={[
                { value: "supplementary", label: "보충평가 (2016.2.5~)", testId: "mrg-split-supp" },
                { value: "net_asset_ratio", label: "순자산비율 안분 (2016.2.4 이전)", testId: "mrg-split-ratio" },
              ]}
            />
            {splitNet && (
              <>
                <CurrencyInput label="분할법인 분할직전 1주당 평가가액" value={form.mrgSplitPrePrice} onChange={(v) => set({ mrgSplitPrePrice: v })} placeholder="1주당 평가가액 (원)" data-testid="mrg-split-pre" />
                <CurrencyInput label="분할사업부문 순자산가액" value={form.mrgSplitBusinessNetAsset} onChange={(v) => set({ mrgSplitBusinessNetAsset: v })} data-testid="mrg-split-bna" />
                <CurrencyInput label="분할법인 순자산가액" value={form.mrgSplitCompanyNetAsset} onChange={(v) => set({ mrgSplitCompanyNetAsset: v })} data-testid="mrg-split-cna" />
              </>
            )}
          </ToggleCard>
          {/* 공통: 과대평가(이익측)법인 1주평가 — 분할합병 순자산비율이면 안분 계산으로 대체(숨김) */}
          {!splitNet && (
            <>
              <CurrencyInput label={form.mrgIsSplitMerger ? "과대평가(이익측)법인 1주당 평가가액 (보충평가액)" : "과대평가(이익측)법인 1주당 평가가액"} value={form.mrgOvervaluedPrice} onChange={(v) => set({ mrgOvervaluedPrice: v })} placeholder="1주당 평가가액 (원)" data-testid="mrg-over-price" />
              <p className="text-caption text-emerald-700 dark:text-emerald-300">합병비율 산정상 상대적으로 과대평가된(이익을 얻는) 측 법인. 1주 평가액 크기와 무관.</p>
            </>
          )}
          {!useSh && (
            <>
              <CurrencyInput label="과대평가법인 합병 전 주식수" value={form.mrgPreShares} onChange={(v) => set({ mrgPreShares: v })} hideUnit placeholder="합병 전 주식수" />
              <CurrencyInput hideUnit label="과대평가법인 주주 전체가 교부받은 주식수" value={form.mrgExchangedShares} onChange={(v) => set({ mrgExchangedShares: v })} placeholder="주주 전체 교부 주식수" />
            </>
          )}
          {/* 합병 후 1주평가 §28⑤ */}
          {useSh ? (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 dark:bg-emerald-950/40">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">합병 후 1주당 평가가액 — 단순평균액 (§28⑤)</p>
              <CurrencyInput label="과소평가(반대)법인 1주당 평가가액" value={form.mrgUnderSharePrice} onChange={(v) => set({ mrgUnderSharePrice: v })} placeholder="1주당 평가가액 (원)" data-testid="mrg-under-price" />
              <CurrencyInput label="합병 후 존속법인 주식수 (합병비율 반영)" value={form.mrgPostMergerTotalShares} onChange={(v) => set({ mrgPostMergerTotalShares: v })} hideUnit placeholder="합병 후 주식수" data-testid="mrg-post-total" />
              <ToggleCard tone="emerald" checked={form.mrgIsListed} onCheckedChange={(v) => set({ mrgIsListed: v })} title="상장법인" description="합병등기일 후 2개월 종가평균과 단순평균액 중 작은 금액 적용">
                <CurrencyInput label="합병등기일 후 2개월 종가평균" value={form.mrgListedPostAvgPrice} onChange={(v) => set({ mrgListedPostAvgPrice: v })} placeholder="종가평균 (원)" />
              </ToggleCard>
            </div>
          ) : (
            <>
              <ToggleCard
                lawLinks="상증령"
                tone="emerald"
                checked={isAuto}
                onCheckedChange={(v) => set({ mrgMergedPriceMode: v ? "auto" : "direct" })}
                title="합병 후 1주당 평가가액 — 단순평균액 자동계산 (§28⑤)"
                description={
                  <>
                    OFF: 직접입력 / ON:{" "}
                    <Frac
                      top="과대평가 1주평가×주식수 + 과소평가 1주평가×주식수"
                      bottom="합병 후 주식수"
                    />
                  </>
                }
              >
                <CurrencyInput label="과소평가(반대)법인 1주당 평가가액" value={form.mrgUnderSharePrice} onChange={(v) => set({ mrgUnderSharePrice: v })} placeholder="1주당 평가가액 (원)" />
                <CurrencyInput label="과소평가법인 합병 전 주식수" value={form.mrgUnderPreShares} onChange={(v) => set({ mrgUnderPreShares: v })} hideUnit placeholder="합병 전 주식수" />
                <CurrencyInput label="합병 후 존속법인 주식수 (합병비율 반영)" value={form.mrgPostMergerTotalShares} onChange={(v) => set({ mrgPostMergerTotalShares: v })} hideUnit placeholder="합병 후 주식수" />
                <ToggleCard tone="emerald" checked={form.mrgIsListed} onCheckedChange={(v) => set({ mrgIsListed: v })} title="상장법인" description="합병등기일 후 2개월 종가평균과 단순평균액 중 작은 금액 적용">
                  <CurrencyInput label="합병등기일 후 2개월 종가평균" value={form.mrgListedPostAvgPrice} onChange={(v) => set({ mrgListedPostAvgPrice: v })} placeholder="종가평균 (원)" />
                </ToggleCard>
              </ToggleCard>
              {!isAuto && (
                <CurrencyInput label="합병 후 1주당 평가가액" value={form.mrgMergedPrice} onChange={(v) => set({ mrgMergedPrice: v })} />
              )}
            </>
          )}
          {useSh ? (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">교부 환산비 (과대평가법인 합병전→합병후)</span>
                <div className="w-16"><CurrencyInput label="분자" hideLabel hideUnit value={form.mrgExchangeNumer} onChange={(v) => set({ mrgExchangeNumer: v })} data-testid="mrg-ex-numer" /></div>
                <span className="text-xs">주당</span>
                <div className="w-16"><CurrencyInput label="분모" hideLabel hideUnit value={form.mrgExchangeDenom} onChange={(v) => set({ mrgExchangeDenom: v })} data-testid="mrg-ex-denom" /></div>
                <span className="text-xs">주</span>
              </div>
              <CurrencyInput
                label="과대평가법인 1주당 액면가액 (§28② 대주주등 판정)"
                value={form.mrgOverFaceValuePerShare}
                onChange={(v) => set({ mrgOverFaceValuePerShare: v })}
                data-testid="mrg-over-face"
                hint="특수관계인 포함 지분 1% 미만인 수증자가 있으면 필요 — (본인+특수관계인 주식수) × 액면가액이 3억원 이상이면 대주주등"
              />
              {/* 「상증법」§38① 「신설되거나 존속하는 법인의 대주주등」 — 신설법인은 합병 후 보유로만 판정한다(주주 행 칸 직전) */}
              <ToggleCard
                lawRefs={[{ label: "§38①", legalBasis: "상속세및증여세법 §38①" }, { label: "§28②", legalBasis: "상속세및증여세법 시행령 §28②" }]}
                tone="sky"
                checked={form.mrgIsNewCompanyMerger}
                onCheckedChange={(v) => set({ mrgIsNewCompanyMerger: v })}
                title="신설합병 — 신설법인 대주주등도 판정 (§38① · §28②)"
                description="합병 전 두 법인에서 대주주등이 아니어도, 신설법인의 합병 후 주식(교부 환산)으로 1% 이상 또는 액면가액 3억원 이상이면 대주주등"
                data-testid="mrg-newco-toggle"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-sky-700 dark:text-sky-300">과소평가법인 교부 환산비 (합병전→신설법인)</span>
                  <div className="w-16"><CurrencyInput label="과소평가법인 환산비 분자" hideLabel hideUnit value={form.mrgUnderExchangeNumer} onChange={(v) => set({ mrgUnderExchangeNumer: v })} placeholder="" data-testid="mrg-under-ex-numer" /></div>
                  <span className="text-xs">주당</span>
                  <div className="w-16"><CurrencyInput label="과소평가법인 환산비 분모" hideLabel hideUnit value={form.mrgUnderExchangeDenom} onChange={(v) => set({ mrgUnderExchangeDenom: v })} placeholder="" data-testid="mrg-under-ex-denom" /></div>
                  <span className="text-xs">주</span>
                </div>
                <CurrencyInput
                  label="신설법인 1주당 액면가액 (§28② 대주주등 판정)"
                  value={form.mrgNewCompanyFaceValuePerShare}
                  onChange={(v) => set({ mrgNewCompanyFaceValuePerShare: v })}
                  data-testid="mrg-newco-face"
                  hint="합병 후 특수관계인 포함 지분이 1% 미만인 수증자가 있으면 필요합니다. 합병 후 존속법인 주식수 칸에는 신설법인 주식수를 적습니다"
                />
              </ToggleCard>
              <ShareholderRows label="과대평가(이익측)법인 주주" hint="이익을 얻는 측 — 수증자. 양 법인에 같은 주주명이면 동일인(자기증여 차감)." tone="emerald" rows={form.mrgOverShareholders} onChange={(rows) => set({ mrgOverShareholders: rows })} testIdPrefix="mrg-over" forProfitToggle newCompanyRelated={form.mrgIsNewCompanyMerger} />
              <CurrencyInput
                label="과소평가법인 1주당 액면가액 (§28② 대주주등 판정)"
                value={form.mrgUnderFaceValuePerShare}
                onChange={(v) => set({ mrgUnderFaceValuePerShare: v })}
                data-testid="mrg-under-face"
                hint="수증자가 이 법인 주주이기도 하고(같은 주주명) 양쪽 모두 특수관계인 포함 지분 1% 미만일 때만 필요합니다"
              />
              <ShareholderRows label="과소평가(증여자측)법인 주주" hint="손해를 보는 측 — 증여자. 안분의 증여자 풀. 특수관계인 주식수는 같은 주주명의 수증자 대주주등 판정에만 씁니다." tone="rose" rows={form.mrgUnderShareholders} onChange={(rows) => set({ mrgUnderShareholders: rows })} testIdPrefix="mrg-under" />
            </>
          ) : (
            <CurrencyInput hideUnit label="대주주등이 합병으로 교부받은 주식수" value={form.mrgMajorShares} onChange={(v) => set({ mrgMajorShares: v })} placeholder="대주주등 교부 주식수" />
          )}
        </>
      ) : (
        <>
          <CurrencyInput label="액면가액" value={form.mrgFaceValue} onChange={(v) => set({ mrgFaceValue: v })} />
          <CurrencyInput label="합병대가 (액면 미달 시 적용)" value={form.mrgConsideration} onChange={(v) => set({ mrgConsideration: v })} />
          <CurrencyInput label="합병당사법인 1주당 평가가액" value={form.mrgOvervaluedPrice} onChange={(v) => set({ mrgOvervaluedPrice: v })} placeholder="1주당 평가가액 (원)" />
          <CurrencyInput hideUnit label="대주주등 주식수" value={form.mrgMajorShares} onChange={(v) => set({ mrgMajorShares: v })} placeholder="대주주등 주식수" />
        </>
      )}
      {/* §43²·영 §32의4 3호 — 「합병에 따른 이익」 전체가 한 단위(호 구분 없음). 매트릭스는 수증자 행 칸 */}
      <SameClausePriorTable
        form={form}
        set={set}
        rowsKey="mrgPriorSameClauseRows"
        benefitHint="1년 이내 합병으로 얻은 이익(주식교부·주식 외 재산 교부 모두) — 3억 금액기준 판정에만 합산하고 과세는 이번 합병분입니다"
      />
      {/* §4의2③ — 기준금액을 판정한 뒤 뺀다(계산 순서대로 맨 아래). 매트릭스는 수증자 행 칸 */}
      {!isMergerMatrixMode(form) && (
        <CurrencyInput
          label="합병 의제배당 과세금액 (§4의2③ 차감 · 선택)"
          value={form.mrgDeemedDividend}
          onChange={(v) => set({ mrgDeemedDividend: v })}
          data-testid="mrg-dividend"
          hint="대주주등에게 합병 의제배당(소득세법 §17②4호)으로 소득세가 과세되는 금액 — 증여이익에서 뺍니다. 아래 「소득세·법인세 부과」 토글은 이익 전체를 제외하므로 의제배당은 이 칸에 적습니다"
        />
      )}
    </ToneCard>
  );
}
