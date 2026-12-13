"use client";

/** 증여로 보는 경우 — §45의3 일감몰아주기. 주주·간접출자·매출처 3 roster 입력 폼. */

import { useMemo } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { DeemedFormState } from "./shared";
import {
  makeRcShareholderRow,
  makeRcSalesRow,
  type RcShareholderRow,
  type RcIntermediaryRow,
  type RcSalesRow,
  type RcExclusionTypeStr,
} from "./deemed-form-state";
import { resolveRcForeignTestBand } from "@/lib/tax-engine/gift-deemed/related-corp-era";
import { rcForeignTestBandText } from "@/lib/tax-engine/gift-deemed/related-corp-era";
import { RelatedCorpCorpNodes } from "./related-corp-corp-nodes";
import { RelatedCorpSec14Block } from "./related-corp-sec14-block";
import { RelatedCorpIdentityFields } from "./related-corp-identity-fields";
import { intermediaryLabel, isRcGraphVisible, isRcSec14Visible, onShareholdersChange } from "./related-corp-node-ops";
import { rcNewId as newId, rcSelectClass as selectClass, rcTextClass as textClass } from "./related-corp-form-styles";
import { GIFT_RULING } from "@/lib/tax-engine/legal-codes/inheritance-gift";

type SetFn = (patch: Partial<DeemedFormState>) => void;
type Props = { form: DeemedFormState; set: SetFn };

const RELATION_OPTIONS = [
  { value: "self", label: "본인 (지배주주 판정 대상)" },
  { value: "relative", label: "친족 (지배주주 친족)" },
  { value: "other", label: "기타" },
] as const;

const EXCLUSION_TYPE_OPTIONS: { value: RcExclusionTypeStr; label: string }[] = [
  { value: "", label: "없음 (과세대상)" },
  { value: "sec10_1", label: "⑩1호 — 중소기업 간 거래" },
  { value: "sec10_2", label: "⑩2호 — 50% 이상 출자 법인" },
  { value: "sec10_3", label: "⑩3호 — 50% 미만 출자 × 보유비율" },
  { value: "sec10_4", label: "⑩4호 — 지주회사-자회사·손자회사" },
  { value: "sec10_5", label: "⑩5호 — 수출목적 거래" },
  { value: "sec10_5_2", label: "⑩5의2호 — 국외용역" },
  { value: "sec10_5_3", label: "⑩5의3호 — 영세율용역" },
  { value: "sec10_6", label: "⑩6호 — 법정의무거래" },
  { value: "sec10_7", label: "⑩7호 — 프로스포츠 광고" },
  { value: "sec10_8", label: "⑩8호 — 공공기관" },
];

/**
 * 슬롯 n의 호를 바꾼다 — «없음»(`""`)은 그 슬롯을 비우는 것이므로 배열에서 빼고,
 * 앞 슬롯을 비우면 뒤 슬롯이 당겨온다(빈 구멍을 남기지 않는다).
 */
function setSlot(types: RcExclusionTypeStr[], n: number, v: RcExclusionTypeStr): RcExclusionTypeStr[] {
  const next = [...types];
  next[n] = v;
  return next.filter((t) => t !== "");
}

export function RelatedCorpFields({ form, set }: Props) {
  // §⑮는 「지배주주등」 = 지배주주와 그 친족(개인)만 대상이다 — 법인주주는 제외한다.
  const individualShareholders = form.rcShareholders.filter((s) => !s.isCorporate);
  // §⑩1호의 수혜법인 측 요건. ⑧·⑫가 **같은 술어**를 쓴다(3중 패턴).
  const sec10_1Allowed = form.rcEnterpriseSize === "small";
  // 외국법인 «30% 소유» 판정의 간접 소유 포함 시점 안내 — 사업연도 종료일(공통 날짜)로 갈린다(엔진 헬퍼 그대로, 표시 전용)
  const foreignBandText = rcForeignTestBandText(resolveRcForeignTestBand(form.giftDate));

  const summary = useMemo(() => {
    const totalSales = parseAmount(form.rcTotalSalesStr);
    const salesSum = form.rcSalesPartners.reduce((s, r) => s + parseAmount(r.salesAmountStr), 0);
    const totalDirectPct = form.rcShareholders.reduce((s, r) => s + parseDecimal(r.directRatioPctStr), 0);
    return { totalSales, salesSum, totalDirectPct };
  }, [form.rcTotalSalesStr, form.rcSalesPartners, form.rcShareholders]);

  // ── roster mutate 헬퍼 ──
  /**
   * 주주 roster를 바꿀 때 «그 주주를 참조하던 간접출자법인 행»을 같은 patch에서 정리한다.
   *
   * 엔진 `computeIndirectRatio`는 `corpShareholderId`를 전혀 보지 않고 `owners × stakeInBeneficiary`만
   * 누적하므로, 법인주주를 개인으로 되돌리거나 삭제해도 «완성된» 행은 계속 간접보유비율에 더해졌다.
   * 섹션 3은 그때 언마운트되므로(`isRcGraphVisible` 게이트) 화면 어디에도 보이지 않는
   * 경로가 §45의3 이익을 계속 바꾼다.
   *
   * 아직 법인주주를 고르지 않은 행(`corpShareholderId === ""`)은 «사용자가 방금 추가한 빈 행»이므로
   * 남긴다. **상위 전용 행(`upperOnly`)은 주주 행이 없으므로 이 필터 대상이 아니다**(법인주주가 하나도 안 남으면 함께 비운다)
   * — 정리 규칙은 `related-corp-node-ops.ts` `onShareholdersChange`(행 + 참조를 한 patch로).
   */
  const setShareholders = (next: RcShareholderRow[]) => set(onShareholdersChange(form, next));
  const updShareholder = (idx: number, row: RcShareholderRow) =>
    setShareholders(form.rcShareholders.map((r, i) => (i === idx ? row : r)));
  const updIntermediary = (idx: number, row: RcIntermediaryRow) =>
    set({ rcIntermediaryCorps: form.rcIntermediaryCorps.map((r, i) => (i === idx ? row : r)) });
  const updSales = (idx: number, row: RcSalesRow) =>
    set({ rcSalesPartners: form.rcSalesPartners.map((r, i) => (i === idx ? row : r)) });

  return (
    <div className="space-y-3">
      {/* ── 섹션 1: 수혜법인 기본 정보 [sky] ── */}
      <ToneCard tone="sky" sectionNum={1} title="수혜법인 기본 정보">
        {/* 계산 순서상 가장 먼저 — «수혜법인에 해당하는가». 해당하지 않으면(외국법인·외국인투자기업) 아래 값은 쓰이지 않는다(검증은 유지). */}
        <ToggleCard
          tone="sky"
          title="외국법인 또는 외국인이 50% 이상 소유한 외국인투자기업"
          description="내국법인이 아니거나, 외국인이 의결권 있는 발행주식총수·출자총액의 100분의 50 이상을 소유한 외국인투자기업입니다 (상증령 §34의3①)"
          checked={form.rcBeneficiaryForeign === true}
          onCheckedChange={(v) => set({ rcBeneficiaryForeign: v })}
          data-testid="rc-foreign-excluded"
        >
          <p className="text-caption text-muted-foreground" data-testid="rc-foreign-on-note">
            선언하면 결과는 「수혜법인 제외」로 나오며 과세요건·증여의제이익은 계산하지 않습니다. 아래 입력은 종전대로 검증됩니다.
          </p>
        </ToggleCard>
        <CollapsibleHintCard tone="sky" summary="외국인 판정 — 거주자·내국법인 30% 규정">
          <p>
            외국인에는 외국법인이 포함되지만, 거주자 및 내국법인이 의결권 있는 발행주식총수 또는 출자총액의 100분의 30 이상을 소유(조세특례제한법
            시행령 §116의2⑫에 따라 계산한 간접 소유 포함)하는 외국법인은 외국인으로 보지 않습니다 ({GIFT.RELATED_CORP_SEC1}). 이 판정은 직접 하시고 결과만
            선택하세요.
          </p>
          {foreignBandText && (
            <p className="mt-1" data-testid="rc-foreign-band-note">
              {foreignBandText}
            </p>
          )}
        </CollapsibleHintCard>
        <RadioCardGroup
          name="rc-size"
          tone="sky"
          layout="inline"
          value={form.rcEnterpriseSize}
          onChange={(v) => set({ rcEnterpriseSize: v })}
          options={[
            { value: "small", label: "중소기업", testId: "rc-size-small" },
            { value: "medium", label: "중견기업", testId: "rc-size-medium" },
            { value: "large", label: "일반기업", testId: "rc-size-large" },
          ]}
        />
        <CollapsibleHintCard tone="sky" summary="중소·중견기업 판정 기준">
          <p>
            중소기업은 「조세특례제한법」 제6조제1항의 중소기업으로서, 중견기업은 같은 법 시행령 제9조제4항에 따른 기업으로서 각각 「독점규제 및 공정거래에
            관한 법률」 제31조의 공시대상기업집단에 소속되지 않는 기업만 해당합니다 ({GIFT.RELATED_CORP_SEC6}). 소속 기업은 일반기업을 선택하세요.
          </p>
        </CollapsibleHintCard>
        <CurrencyInput label="총 매출액" value={form.rcTotalSalesStr} onChange={(v) => set({ rcTotalSalesStr: v })} />
        <CurrencyInput
          label="세무조정 후 영업손익"
          allowNegative
          value={form.rcPreTaxAdjOperatingIncomeStr}
          onChange={(v) => set({ rcPreTaxAdjOperatingIncomeStr: v })}
          placeholder="영업손실 시 음수"
          hint="기업회계기준 영업손익에 세무조정사항을 반영한 금액 — 반영 항목은 아래 «세후영업이익 세무조정 항목» 참조"
        />
        <CurrencyInput label="각 사업연도 소득금액" value={form.rcTaxableIncomeStr} onChange={(v) => set({ rcTaxableIncomeStr: v })} />
        <CurrencyInput
          label="법인세 순세액"
          value={form.rcCorporateTaxNetStr}
          onChange={(v) => set({ rcCorporateTaxNetStr: v })}
          placeholder="산출세액 − 공제·감면액 (원)"
          hint="법인세법 §55 산출세액(§55의2 토지등 양도소득에 대한 법인세액은 제외)에서 법인세액의 공제·감면액을 뺀 세액 — 상증령 §34의3⑫2호 가목"
        />
        {/* 150자 이상 안내는 접힘 카드로 — `hint-length-policy.test.ts`. 접혀도 인쇄에는 남는다. */}
        <CollapsibleHintCard tone="sky" summary="세후영업이익 세무조정 항목">
          <p>
            영업손익은 기업회계기준(법인세법 §43)으로 계산한 매출액에서 매출원가와 판매비와 관리비를 뺀 금액입니다.
            여기에 법인세법 §23·§33·§34·§40·§41, 같은 법 시행령 §44의2·§74의 세무조정사항(감가상각비·퇴직급여충당금·
            퇴직보험료·대손충당금·손익의 귀속사업연도·자산의 취득가액·재고자산 평가손익)을 반영합니다
            (상증령 §34의3⑫1호 · 집행기준 45의3-34의3-6).
          </p>
        </CollapsibleHintCard>
        {/* 🔴 RC-P: §68① 단서 — 증여세 신고기한이 「수혜법인의 「법인세법」 제60조제1항에 따른
            과세표준의 신고기한이 속하는 달의 말일부터 3개월」이다. §45의3은 증여시기 자체가
            사업연도 종료일이라(§45의3③) 위 「증여일」이 곧 사업연도 종료일이고, 남는 축은
            §60① 괄호의 3개월/4개월 분기뿐이다. */}
        <ToggleCard
          tone="sky"
          title="성실신고확인서를 제출하는 법인"
          checked={form.corpHonestFilingConfirm}
          onCheckedChange={(v) => set({ corpHonestFilingConfirm: v })}
          description="법인세법 §60① 괄호 — 제출 법인은 법인세 신고기한이 3개월이 아니라 4개월입니다 (증여세 신고기한 §68① 단서가 여기서 파생됩니다)"
          data-testid="rc-honest-filing"
        />
      </ToneCard>

      {/* 집행기준 45의3-0-1·45의3-34의3-2 대조로 확인한, 이 화면이 판정하지 않는 규정 안내.
          입력 칸은 없다 — 사업부문별 계산(영 §34의3③④⑰)·교차거래(영 §34의3⑯)는 모델링하지 않는다. */}
      <ToneCard tone="amber" title="이 화면이 반영하지 않는 규정">
        <div className="space-y-1.5 text-xs text-amber-800 dark:text-amber-200" data-testid="rc-scope-notice">
          <p>
            <b>사업부문별 계산</b> — 사업부문별로 자산·부채·손익을 독립된 계정과목으로 구분하고 한국표준산업분류
            세세분류 이상으로 사업부문을 나눈 법인은 사업부문별로 특수관계법인거래비율·세후영업이익을 계산할 수
            있고, 일반기업의 1천억원 기준도 사업부문별 매출액 비율로 안분합니다(상증법 §45의3① 후단 · 상증령
            §34의3③④⑰). 이 화면은 수혜법인 <b>전체</b>로만 계산합니다.
          </p>
          <p>
            <b>공시대상기업집단 간 교차거래</b> — 증여의제를 회피할 목적 등으로 제3자를 통하거나 둘 이상의 거래를
            거쳐 발생한 매출액은 특수관계법인에 대한 매출액에 포함됩니다(상증법 §45의3①1호가목 괄호 · 상증령
            §34의3⑯). 이 화면은 거래 구조를 판정하지 않으므로, 해당하면 그 매출을 매출처에서
            <b> 특수관계법인</b>으로 직접 표시해야 합니다.
          </p>
        </div>
      </ToneCard>

      {/* ── 섹션 2: 주주현황 roster [emerald] ── */}
      <ToneCard
        tone="emerald"
        sectionNum={2}
        title="주주현황"
        titleExtra={
          <span
            className={`ml-auto text-xs font-mono ${Math.abs(summary.totalDirectPct - 100) > 0.01 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-300"}`}
            data-testid="rc-shareholder-sum"
          >
            지분합계 {summary.totalDirectPct.toFixed(2)}%
          </span>
        }
      >
        {form.rcShareholders.map((row, idx) => (
          <div key={row.id} data-testid={`rc-sh-row-${idx}`} className="space-y-2 rounded-md border border-emerald-200 bg-white dark:bg-gray-900 p-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">주주 {idx + 1}</span>
              <button
                type="button"
                onClick={() => setShareholders(form.rcShareholders.filter((_, i) => i !== idx))}
                className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                aria-label={`주주 ${idx + 1} 삭제`}
              >
                삭제
              </button>
            </div>
            <input
              type="text"
              className={textClass}
              placeholder="주주 이름"
              value={row.name}
              onChange={(e) => updShareholder(idx, { ...row, name: e.target.value })}
              aria-label={`주주 ${idx + 1} 이름`}
            />
            <FieldCard label="관계">
              <select
                className={selectClass}
                value={row.relation}
                onChange={(e) => updShareholder(idx, { ...row, relation: e.target.value })}
                aria-label={`주주 ${idx + 1} 관계`}
              >
                {RELATION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </FieldCard>
            <FieldCard
              label="직접지분"
              unit="%"
              hint="발행주식총수에서 자기주식·자기출자지분을 뺀 수로 보유 주식수를 나눈 비율입니다 (상증령 §34의3①1호) — 자기주식이 있으면 그만큼 커집니다"
            >
              <DecimalInput value={row.directRatioPctStr} onChange={(v) => updShareholder(idx, { ...row, directRatioPctStr: v })} placeholder="지분율" />
            </FieldCard>
            <FieldCard label="주주 유형">
              <select
                className={selectClass}
                value={row.isCorporate ? "corp" : "person"}
                onChange={(e) => updShareholder(idx, { ...row, isCorporate: e.target.value === "corp" })}
                aria-label={`주주 ${idx + 1} 유형`}
              >
                <option value="person">개인</option>
                <option value="corp">법인 (간접출자법인)</option>
              </select>
            </FieldCard>
          </div>
        ))}
        <button
          type="button"
          onClick={() => set({ rcShareholders: [...form.rcShareholders, makeRcShareholderRow(newId())] })}
          className="w-full rounded border border-dashed border-emerald-300 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100/50 dark:text-emerald-300"
          data-testid="rc-add-shareholder"
        >
          + 주주 추가
        </button>
      </ToneCard>

      {/* ── 섹션 3: 간접출자법인·상위 법인 노드 편집기 [amber] — 법인주주 있을 때만(`isRcGraphVisible`) ── */}
      <RelatedCorpCorpNodes form={form} set={set} sectionNum={3} />

      {/* ── 섹션 4: 매출처 roster [violet] ── */}
      <ToneCard
        tone="violet"
        sectionNum={4}
        title="매출처"
        titleExtra={
          <span
            className={`ml-auto text-xs font-mono ${summary.totalSales > 0 && summary.salesSum !== summary.totalSales ? "text-rose-700 dark:text-rose-400" : "text-violet-700 dark:text-violet-300"}`}
            data-testid="rc-sales-sum"
          >
            매출합계 {summary.salesSum.toLocaleString("ko-KR")}
          </span>
        }
      >
        {form.rcSalesPartners.map((row, idx) => (
          <div key={row.id} data-testid={`rc-sales-row-${idx}`} className="space-y-2 rounded-md border border-violet-200 bg-white dark:bg-gray-900 p-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">매출처 {idx + 1}</span>
              <button
                type="button"
                onClick={() => set({ rcSalesPartners: form.rcSalesPartners.filter((_, i) => i !== idx) })}
                className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                aria-label={`매출처 ${idx + 1} 삭제`}
              >
                삭제
              </button>
            </div>
            <input
              type="text"
              className={textClass}
              placeholder="매출처 이름"
              value={row.name}
              onChange={(e) => updSales(idx, { ...row, name: e.target.value })}
              aria-label={`매출처 ${idx + 1} 이름`}
            />
            <CurrencyInput label="매출액" value={row.salesAmountStr} onChange={(v) => updSales(idx, { ...row, salesAmountStr: v })} />
            <FieldCard
              label="특수관계 여부"
              hint={`사업연도 중에 특수관계가 성립했어도 종료일 현재 특수관계법인이면 사업연도 전체 매출액을 입력합니다 (${GIFT_RULING.RC_PARTIAL_YEAR})`}
            >
              <select
                className={selectClass}
                value={row.isRelated ? "y" : "n"}
                onChange={(e) =>
                  // 비특수관계로 되돌리면 하위 두 블록이 **언마운트**된다 — 그 값을 남기면
                  // 화면에 없는 값이 계산에 들어간다. 같은 patch에서 함께 정리한다.
                  updSales(
                    idx,
                    e.target.value === "y"
                      ? { ...row, isRelated: true }
                      : (() => {
                          // ⑭2호·4호(sec14n2/n4)도 같은 patch에서 키째 지운다 — ④는 «값이 없으면 키 없음»으로 읽는다.
                          const { sec14n2: _n2, sec14n4: _n4, ...rest } = row;
                          void _n2;
                          void _n4;
                          return {
                            ...rest,
                            isRelated: false,
                            exclusionTypes: [],
                            beneficiaryStakePctStr: "",
                            intermediaryCorpShareholderId: "",
                            rulingStakes: [],
                          };
                        })(),
                  )
                }
                aria-label={`매출처 ${idx + 1} 특수관계`}
              >
                <option value="n">비특수관계</option>
                <option value="y">특수관계법인</option>
              </select>
            </FieldCard>
            {row.isRelated && (
              <FieldCard
                label="과세제외유형"
                hint={
                  sec10_1Allowed
                    ? "§34의3⑩ 해당 시 선택 — 같은 거래가 두 호에 동시 해당하면 둘 다 고르세요 (더 큰 금액이 적용됩니다)"
                    : "§34의3⑩ 해당 시 선택 — ⑩1호는 수혜법인이 중소기업인 경우에만 고를 수 있습니다"
                }
              >
                <select
                  className={selectClass}
                  value={row.exclusionTypes[0] ?? ""}
                  onChange={(e) => updSales(idx, { ...row, exclusionTypes: setSlot(row.exclusionTypes, 0, e.target.value as RcExclusionTypeStr) })}
                  aria-label={`매출처 ${idx + 1} 과세제외유형`}
                >
                  {EXCLUSION_TYPE_OPTIONS.map((o) => (
                    // 🔴 RC-3-h: 상증령 §34의3⑩1호는 「**중소기업인 수혜법인이** 중소기업인
                    //    특수관계법인과 거래한 매출액」이라 수혜법인 측 요건이 명문이고, 그 값은
                    //    이미 §1에 `rcEnterpriseSize`로 들어와 있다. 종전에는 일반·중견기업이
                    //    골라도 ⑤·⑧·⑫·엔진 어디도 막지 않아 매출액이 전액 과세제외됐다
                    //    (실측: 일반기업 421,200,000원 → 0원).
                    //    ⚠️ 목록에서 **지우지 않고 비활성화**한다 — 기업규모를 나중에 바꾸면
                    //       stale 값이 남는데, 지워 버리면 select가 「없음」을 그리면서 상태는
                    //       sec10_1인 «화면과 상태의 불일치»가 된다. ⑧은 화면에 있는 값만
                    //       차단해야 하므로 보이게 두고 ⑧이 다시 고르라고 말한다.
                    <option key={o.value} value={o.value} disabled={o.value === "sec10_1" && !sec10_1Allowed}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldCard>
            )}
            {row.isRelated && (row.exclusionTypes.includes("sec10_2") || row.exclusionTypes.includes("sec10_3")) && (
              <p className="text-caption text-muted-foreground" data-testid={`rc-sec10-holding-note-${idx}`}>
                ⑩2호·3호의 «주식보유비율»은 직접보유비율과 간접보유비율의 합계입니다 ({GIFT_RULING.RC_HOLDING_RATIO})
              </p>
            )}
            {/* 🔴 RC-3-i: 영 §34의3⑩ 후단 「이 경우 다음 각 호에 동시에 해당하는 경우에는 더 큰
                금액으로 한다」 — 종전에는 호가 스칼라라 「동시 해당」을 표현할 입력 경로가 아예
                없었고, 엔진의 `Math.max`는 비교 대상이 영원히 하나였다(구별력 0).
                ⚠️ 슬롯을 **2개까지만** 연다. 10개 호 중 «비례»는 ⑩3호 하나뿐이고 나머지 9개는
                   전액이므로, 전액 호가 하나라도 걸리면 그 순간 max가 확정된다 — 세 번째 호를
                   더 받아도 금액이 달라질 수 없다. 엔진·⑫는 N개를 받으므로 모델이 좁아진 것은
                   아니고, 화면만 실익이 있는 데까지 연다. */}
            {row.isRelated && (row.exclusionTypes[0] ?? "") !== "" && (
              <FieldCard
                label="동시 해당하는 다른 호 (선택)"
                hint="상증령 §34의3⑩ 후단 — 같은 거래가 두 호에 동시 해당하면 «더 큰 금액»이 적용됩니다"
              >
                <select
                  className={selectClass}
                  value={row.exclusionTypes[1] ?? ""}
                  onChange={(e) => updSales(idx, { ...row, exclusionTypes: setSlot(row.exclusionTypes, 1, e.target.value as RcExclusionTypeStr) })}
                  aria-label={`매출처 ${idx + 1} 동시 해당 과세제외유형`}
                >
                  {EXCLUSION_TYPE_OPTIONS.filter((o) => o.value !== row.exclusionTypes[0]).map((o) => (
                    <option key={o.value} value={o.value} disabled={o.value === "sec10_1" && !sec10_1Allowed}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldCard>
            )}
            {row.isRelated && row.exclusionTypes.includes("sec10_3") && (
              <FieldCard
                label="수혜법인의 이 매출처 주식보유비율 (%)"
                hint={`수혜법인이 이 매출처를 직접 보유하는 비율과 간접 보유하는 비율의 합계 (${GIFT_RULING.RC_HOLDING_RATIO}) — 50% 이상이면 ⑩2호`}
              >
                <DecimalInput
                  value={row.beneficiaryStakePctStr}
                  onChange={(v) => updSales(idx, { ...row, beneficiaryStakePctStr: v })}
                  placeholder="수혜법인 보유비율"
                  data-testid={`rc-sales-benef-stake-${idx}`}
                />
              </FieldCard>
            )}
            {/* §⑭ 박스 — ④ 전송·⑧ 검증과 같은 술어(`isRcSec14Visible`)로 그린다 */}
            {isRcSec14Visible(row) && (
              <RelatedCorpSec14Block form={form} row={row} idx={idx} onChange={(r) => updSales(idx, r)} />
            )}
            {/* 전액 호(⑩3호 외)를 고르면 이 행 매출 전체가 빠지고 ⑭ 박스가 닫힌다 — 일부만 해당하면 행을 나눠야 나머지에 ⑭가 닿는다 */}
            {row.isRelated && !isRcSec14Visible(row) && (
              <p className="text-caption text-muted-foreground" data-testid={`rc-sec10-split-note-${idx}`}>
                이 매출처와의 매출 중 일부만 ⑩에 해당하면(수출 목적 거래분만 해당하는 경우 등) 해당분과 나머지를 매출처 행 두 개로 나눠
                입력하세요. 나머지 매출에는 ⑭를 적용할 수 있습니다 ({GIFT_RULING.RC_PARTIAL_SEC10})
              </p>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => set({ rcSalesPartners: [...form.rcSalesPartners, makeRcSalesRow(newId())] })}
          className="w-full rounded border border-dashed border-violet-300 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100/50 dark:text-violet-300"
          data-testid="rc-add-sales"
        >
          + 매출처 추가
        </button>
      </ToneCard>

      {/* ── 섹션 5: §⑮ 배당소득공제 (고급 토글, 기본 OFF) ──
          상증령 §34의3⑮는 「… 배당받은 소득이 있는 경우에는 … 해당 출자관계의 증여의제이익에서
          공제한다」는 **강행 규정**이다. 배당이 없는 통상 사안에서는 칸을 띄우지 않되,
          있는 사안에서 반영할 경로는 열어 둔다. */}
      <ToggleCard
        tone="sky"
        title="§34의3⑮ 배당소득 공제"
        description="직전 사업연도 신고기한 다음날 ~ 해당 사업연도 신고기한 중 수혜법인·간접출자법인으로부터 받은 배당이 있으면 켜세요"
        checked={form.rcShowDividendDeduction}
        onCheckedChange={(v) => set({ rcShowDividendDeduction: v })}
        data-testid="rc-dividend-toggle"
      >
        <div className="space-y-3">
          <CurrencyInput
            label="수혜법인의 배당가능이익 (사업연도 말일)"
            value={form.rcDistributableProfitStr}
            onChange={(v) => set({ rcDistributableProfitStr: v })}
            hint="§34의3⑮1호 계산식의 분모입니다 (법인세법 시행령 §86의3①의 배당가능이익)"
            data-testid="rc-distributable-profit"
          />

          <div>
            <p className="text-caption font-medium text-sky-700 dark:text-sky-300">
              ⑮1호 — 수혜법인으로부터 받은 배당소득 (주주별)
            </p>
            {individualShareholders.length === 0 ? (
              <p className="mt-1 text-caption text-muted-foreground">개인 주주를 먼저 입력하세요.</p>
            ) : (
              individualShareholders.map((sh, sIdx) => (
                <div key={sh.id} className="mt-1 flex items-center gap-2">
                  <span className="w-28 shrink-0 truncate text-xs text-muted-foreground">
                    {sh.name.trim() || "(이름 없음)"}
                  </span>
                  <div className="flex-1">
                    <CurrencyInput
                      hideLabel
                      label={`${sh.name.trim() || "주주"} 수혜법인 배당소득`}
                      value={sh.dividendFromBeneficiaryStr}
                      onChange={(v) =>
                        set({
                          rcShareholders: form.rcShareholders.map((r) =>
                            r.id === sh.id ? { ...r, dividendFromBeneficiaryStr: v } : r,
                          ),
                        })
                      }
                      data-testid={`rc-div-benef-${sIdx}`}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* ⑮2호는 «수증자가 직접 보유한 법인» 단위다 — 개인 보유자가 없는 노드(상위 법인만 보유)는 배당가능이익을 쓰지 않는다.
              원래 행 번호(idx)는 그대로 쓴다(testid·라벨 안정). 섹션 3과 같은 게이트(`isRcGraphVisible`). */}
          {isRcGraphVisible(form) && form.rcIntermediaryCorps.some((r) => r.owners.length > 0) && (
            <div>
              <p className="text-caption font-medium text-sky-700 dark:text-sky-300">
                ⑮2호 — 간접출자법인으로부터 받은 배당소득
              </p>
              <p className="text-caption text-muted-foreground">
                2호는 분모가 1호와 다릅니다 — 「간접출자법인 배당가능이익 + (수혜법인 배당가능이익 ×
                그 법인의 수혜법인 지분율)」에 소유주 지분율을 곱한 값입니다.
              </p>
              {form.rcIntermediaryCorps.map((row, idx) =>
                row.owners.length === 0 ? null : (
                <div key={row.id} className="mt-2 rounded border border-sky-200 p-2">
                  <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                    간접출자법인 {idx + 1} · {intermediaryLabel(row, form)}
                  </span>
                  <CurrencyInput
                    label="이 법인의 배당가능이익 (사업연도 말일)"
                    value={row.distributableProfitStr}
                    onChange={(v) => updIntermediary(idx, { ...row, distributableProfitStr: v })}
                    data-testid={`rc-corp-distributable-${idx}`}
                  />
                  {row.owners.map((owner, oIdx) => (
                    <div key={oIdx} className="mt-1 flex items-center gap-2">
                      <span className="w-28 shrink-0 truncate text-xs text-muted-foreground">
                        {form.rcShareholders.find((s) => s.id === owner.individualId)?.name.trim() ||
                          "(소유주 미선택)"}
                      </span>
                      <div className="flex-1">
                        <CurrencyInput
                          hideLabel
                          label={`간접출자법인 ${idx + 1} 소유주 ${oIdx + 1} 배당소득`}
                          value={owner.dividendIncomeStr}
                          onChange={(v) =>
                            updIntermediary(idx, {
                              ...row,
                              owners: row.owners.map((o, i) =>
                                i === oIdx ? { ...o, dividendIncomeStr: v } : o,
                              ),
                            })
                          }
                          data-testid={`rc-div-corp-${idx}-${oIdx}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                ),
              )}
            </div>
          )}
        </div>
      </ToggleCard>

      {/* ── 섹션 5: 별지 제10호의3서식 기재 사항(선택·표시 전용) — 계산에 쓰지 않는다. 맨 뒤 ── */}
      <RelatedCorpIdentityFields form={form} set={set} sectionNum={5} />
    </div>
  );
}
