"use client";

/**
 * OtherAssetBlock — §94①4 기타자산 판정 (Step 1)
 *
 * 다목: 과점주주 — 요건 **3종 AND**(법 §94①4 다목 · 영 §158①②)
 *   ① 자산총액 중 부동산등 50% 이상  ② 과점주주 소유비율(임계는 **양도일 종속**)
 *   ③ 소급 **3년** 내 과점주주 외의 자에게 누적 50% 이상 양도
 *   ⇒ 판정은 엔진 leaf `block-shareholder-gate.ts` **단일 소스**. 이 화면은 미리보기만 한다.
 * 라목: 부동산과다보유법인 (자산 80% 이상 + 골프장 등) — **양도비율 요건 없음**
 *
 * §94② 우선순위: §94①3 (상장·비상장) + §94①4 동시 충족 시 제4호(기타자산) 우선
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import {
  judgeBlockShareholderGate,
  isOwnershipThresholdExclusive,
  BLOCK_SHAREHOLDER_REQUIREMENT_LABEL,
} from "@/lib/tax-engine/stock-transfer/block-shareholder-gate";
import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { BlockShareholderPriorTransferModal } from "./BlockShareholderPriorTransferModal";
import { totalSaleShares } from "@/lib/calc/stock-prior-transfer-lookup";
import {
  computeCumulativeTransferRatioPercent,
  type BlockShareholderAggregation,
} from "@/lib/calc/stock-prior-transfer-lookup";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { STOCK_BLOCK_SHAREHOLDER } from "@/lib/tax-engine/legal-codes/stock-block-shareholder";
import { isRaMokNetAssetOnly } from "@/lib/tax-engine/stock-transfer/net-asset-only-basis";
import { usesUnlistedSupplementaryValuation } from "@/lib/tax-engine/stock-transfer/supplementary-valuation-market";
import { effectiveTransferDate, type EffectiveTransferDateFields } from "@/lib/calc/stock-effective-transfer-date";
import { asksBlockShareholderCrossingDate } from "@/lib/calc/stock-effective-transfer-date";
import { earliestSaleDate } from "@/lib/calc/stock-effective-transfer-date";
import { BLOCK_SHAREHOLDER_CROSSING_GATE_FAILED } from "@/lib/tax-engine/stock-transfer/block-shareholder-gate";
import { ownHalfSoldBeforeCrossing } from "@/lib/calc/stock-block-shareholder-dates";
import { blockShareholderDateConflict } from "@/lib/calc/stock-block-shareholder-dates";
import { isBlockShareholderInputShown } from "@/lib/calc/stock-other-asset-scope";
import { isNblRatioInputShown } from "@/lib/calc/stock-other-asset-scope";

interface OtherAssetBlockProps {
  form: Pick<
    StockTransferFormData,
    | "isQualifyingBlockShareholder"
    | "isHeavyRealEstateForRate"
    | "cumulativeTransferRatio"
    | "nblRatioOfCorpAssets"
    | "blockShareholderRealEstateRatio"
    | "blockShareholderOwnershipRatio"
    | "aggregationFirstTransferDate"
    | "transferDate"
    | "marketType"
    | "priorMajorShareholderTax"
    // ── Phase C — 기신고분 합산 «전용» 칸 (당회차 칸은 읽지도 쓰지도 않는다) ──
    | "blockShareholderSourceIds"
    | "securityName"
    | "securityCode"
    | "priorTransferPrice"
    | "priorAcquisitionPrice"
    | "priorExpenses"
    | "priorShareCount"
    // 누적 양도비율(요건③) 분자·분모 — 표시 계산 전용
    | "shareCount"
    | "totalIssuedShares"
  > &
    EffectiveTransferDateFields; // 분할 모드 양도일 = 가장 이른 매도 lot 일자 · 다목이면 50% 도달일
  /** 세무사 모드 의뢰인 격리 — 이력 후보 필터 축 */
  activeClientId?: string | null;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

/** "12.5" → 0.125. 빈 문자열·NaN 은 undefined(=미입력) — 게이트가 «미달»로 본다. */
function pctToRatio(v: string): number | undefined {
  const n = Number.parseFloat((v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n * 0.01 : undefined;
}

export function OtherAssetBlock({ form, onChange, activeClientId }: OtherAssetBlockProps) {
  const [lookupOpen, setLookupOpen] = useState(false);
  // 분할 모드는 가장 이른 매도 lot 일자(다목이면 50% 도달일) — ④가 엔진에 싣는 양도일과 같은 leaf
  const effTransferDate = effectiveTransferDate(form);
  const asksCrossingDate = asksBlockShareholderCrossingDate(form);
  const dateConflict = blockShareholderDateConflict(form); // ⑧과 같은 판정
  /** 50% 도달 뒤에 처음 팔았는가 — 그 양도시기는 조문이 정하지 않는다 */
  const soldOnlyAfterCrossing =
    !dateConflict &&
    asksCrossingDate &&
    !!form.blockShareholderCrossingDate &&
    form.blockShareholderCrossingDate < effTransferDate;
  const ownHalfSoldDate = ownHalfSoldBeforeCrossing(form);

  /**
   * 자동 채움 이후 **사용자가 값을 고치면 출처 배지를 지운다**(`history-lookup-modal` 규약).
   *
   * 배지를 남겨 두면 「이력에서 온 값」이라 믿게 되는데 실제로는 손으로 바꾼 값이다 —
   * 다음에 이력을 다시 불러올 때 무엇이 반영됐는지 판단할 근거가 사라진다.
   *
   * 🔑 **합산이 채운 칸만** 대상이다. 그 밖의 토글(라목·§104①9호)은 출처와 무관하다.
   *
   * 🔴 **일곱 칸 전부 들어 있어야 한다.** 종전에는 아래 3칸만 있었는데, 합산은 금액 4칸도
   *    채우고 있었다 — 그 칸을 고쳐도 배지가 남아 화면이 「기신고 N건 반영됨」이라고
   *    **거짓 보증**했다(실측). 지금은 금액 4칸이 `prior*` 전용 칸이라 **전부 이 블록 안**에
   *    있고, 그래서 배지 리셋 경로가 성립한다(종전에는 Step2·Step3 라 경로 자체가 없었다).
   */
  const AGGREGATION_FILLED_KEYS = useMemo(
    () =>
      new Set<keyof StockTransferFormData>([
        "cumulativeTransferRatio",
        "aggregationFirstTransferDate",
        "priorMajorShareholderTax",
        "priorTransferPrice",
        "priorAcquisitionPrice",
        "priorExpenses",
        "priorShareCount",
      ]),
    [],
  );
  const onChangeResettingBadge = useCallback(
    (patch: Partial<StockTransferFormData>) => {
      const touchesFilled = Object.keys(patch).some((k) =>
        AGGREGATION_FILLED_KEYS.has(k as keyof StockTransferFormData),
      );
      onChange(
        touchesFilled && form.blockShareholderSourceIds.length > 0
          ? { ...patch, blockShareholderSourceIds: [] }
          : patch,
      );
    },
    [onChange, AGGREGATION_FILLED_KEYS, form.blockShareholderSourceIds.length],
  );
  const isBothActive = form.isQualifyingBlockShareholder && form.isHeavyRealEstateForRate;
  /**
   * 영 §165⑧1호 후단 적용 여부 — 엔진 leaf 단일 소스.
   * 후단은 «법 §99①4의 주식등»(비상장 보충평가)에만 걸린다 ⇒ 비상장·기타자산 시장에서만 안내·토글 숨김.
   * 상장 시장(코스피·코스닥·코넥스)은 이 블록이 떠도 종전대로 토글을 둔다 — 상장 후 환산(§165⑤) 엔진이
   * 그 값을 계속 읽으므로 숨기면 켜 둔 값이 보이지 않은 채 남는다(상장 기타자산은 범위 밖 S-1d).
   */
  const raMokNetAssetOnly =
    usesUnlistedSupplementaryValuation(form.marketType) &&
    isRaMokNetAssetOnly({
      isHeavyRealEstateForRate: form.isHeavyRealEstateForRate,
      transferDate: effTransferDate ? new Date(effTransferDate) : undefined,
    });

  /**
   * 요건② 임계 문구 — **엔진 leaf 가 고른다**. 손으로 적으면 시행일(2020-02-11) 경계에서
   * 화면과 판정이 어긋난다([[feedback_shared_predicate_argument_parity]]).
   */
  const ownershipHint = useMemo(() => {
    const d = effTransferDate ? new Date(effTransferDate) : undefined;
    const exclusive = d && !Number.isNaN(d.getTime()) ? isOwnershipThresholdExclusive(d) : true;
    return exclusive
      ? "영 §158① — 본인과 기타주주의 소유주식 합계가 법인 주식등 합계액의 50%를 «초과»해야 한다. 기타주주 범위는 대주주 판정(§157)과 같은 주주 집합이나 기준일이 다르다(대주주=직전 사업연도 종료일 / 여기=합산기간 최초 양도일). 판정은 각 주주별로 한다."
      : "영 §158①(2020-02-11 시행 전 양도분 — 대통령령 제30395호 부칙 §41) — 본인과 기타주주의 소유주식 합계가 법인 주식등 합계액의 50% «이상»이면 과점주주다.";
  }, [effTransferDate]);

  /**
   * 기신고 합산 적용 — 다섯 값이 **한 소스에서 파생**된다(영 §158② · §168②).
   *
   * 🔑 이것은 `useEffect → store` 미러링이 **아니다** — 사용자의 명시적 액션(모달 확인)에
   *    한 번 반응해 `onChange` 를 부르고 끝난다([[feedback_mirror_pattern]]).
   *
   * 🔴 **당회차 칸을 건드리지 않는다**(2026-09-14 전환). 종전에는 기신고분 + 당회차분을
   *    더해 `transferTotalPrice`·`perShareAcquisitionPrice`·`actualExpenses`·`shareCount`
   *    **당회차 칸에 되썼다**. 두 값이 한 칸을 공유하니
   *    ⓐ 모달은 Step1 인데 금액칸은 Step2·Step3 라 **이후 입력이 합산분을 덮어썼고**
   *       (제보 — 총 납부세액 70,009,500 과소)
   *    ⓑ 모달을 다시 확인하면 **이중합산**됐으며(2,100,000,000 → 2,700,000,000 실측)
   *    ⓒ 결과가 총액으로 이력에 저장돼 **다음 회차가 또 더했고**
   *    ⓓ 로트·환산 모드에서는 엔진이 `perShareAcquisitionPrice` 를 읽지 않아
   *       **취득가액 합산이 통째로 무시**됐다(실측 PA-0).
   *
   * ⇒ 기신고분은 `prior*` **전용 칸**에 담고 합산은 **엔진이** 한다(STEP 4.5).
   *    전부 **치환**이므로 몇 번을 눌러도 값이 같다 — 멱등이다.
   *    계획서 `docs/00-pm/stock-prior-aggregation-overwrite.plan.md`.
   */
  const applyAggregation = useCallback(
    (agg: BlockShareholderAggregation) => {
      const cur = (v: string) => {
        const n = Number.parseInt((v ?? "").replace(/,/g, ""), 10);
        return Number.isFinite(n) ? n : 0;
      };

      const ratioPct = computeCumulativeTransferRatioPercent(
        agg.priorShareCount,
        // 분할 모드에는 폼 전체의 주식수 칸이 없다
        form.lotsMode === "split" ? totalSaleShares(form.transferLots) : cur(form.shareCount),
        cur(form.totalIssuedShares),
      );

      onChange({
        // ── 기신고분 «전용» 칸 — 전부 치환이다(누적 아님) ──
        priorTransferPrice: String(agg.priorTransferPrice),
        priorAcquisitionPrice: String(agg.priorAcquisitionPrice),
        priorExpenses: String(agg.priorExpenses),
        priorShareCount: String(agg.priorShareCount),
        // 분할이면 이번 매도 건이 앞 회차보다 이를 수 있다
        aggregationFirstTransferDate:
          form.lotsMode === "split"
            ? ([agg.aggregationFirstTransferDate, earliestSaleDate(form.transferLots)].filter(Boolean).sort()[0] ?? "")
            : agg.aggregationFirstTransferDate,
        priorMajorShareholderTax: String(agg.priorMajorShareholderTax),
        blockShareholderSourceIds: agg.sourceIds,
        ...(ratioPct !== undefined
          ? { cumulativeTransferRatio: String(Math.round(ratioPct * 100) / 100) }
          : {}),
      });
    },
    [form.lotsMode, form.transferLots, form.shareCount, form.totalIssuedShares, onChange],
  );

  /** 게이트 미리보기 — 4칸이 다 차야 의미가 있다. 한쪽만으로 추정하지 않는다. */
  const gate = useMemo(() => {
    if (!form.isQualifyingBlockShareholder) return null;
    const d = effTransferDate ? new Date(effTransferDate) : undefined;
    const first = form.aggregationFirstTransferDate
      ? new Date(form.aggregationFirstTransferDate)
      : undefined;
    if (!d || Number.isNaN(d.getTime()) || !first || Number.isNaN(first.getTime())) return null;
    if (
      !form.blockShareholderRealEstateRatio ||
      !form.blockShareholderOwnershipRatio ||
      !form.cumulativeTransferRatio
    ) {
      return null;
    }
    return judgeBlockShareholderGate({
      realEstateRatio: pctToRatio(form.blockShareholderRealEstateRatio),
      ownershipRatio: pctToRatio(form.blockShareholderOwnershipRatio),
      cumulativeTransferRatio: pctToRatio(form.cumulativeTransferRatio),
      firstTransferDate: first,
      transferDate: d,
    });
  }, [
    form.isQualifyingBlockShareholder,
    effTransferDate,
    form.aggregationFirstTransferDate,
    form.blockShareholderRealEstateRatio,
    form.blockShareholderOwnershipRatio,
    form.cumulativeTransferRatio,
  ]);

  return (
    <FieldCard
      label="기타자산 해당 여부 (§94①4)"
      hint="과점주주 또는 부동산과다보유법인 주식 — 기타자산으로 분류 시 §55 누진세율 적용"
      trailing={
        <div className="flex flex-wrap gap-1">
          <LawArticleModal legalBasis="소득세법 §94 ① 4호" label="§94①4" />
          <LawArticleModal legalBasis="소득세법 §94 ②" label="§94②" />
        </div>
      }
    >
      {/* §94② 우선순위 안내 */}
      {isBothActive && (
        <div className="mb-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          <p className="font-medium">§94② 우선순위 적용</p>
          <p className="text-xs mt-1">
            <LawArticleModal legalBasis="소득세법 §94 ① 3호" label="§94①3" />(상장·비상장)과{" "}
            <LawArticleModal legalBasis="소득세법 §94 ① 4호" label="§94①4" />(기타자산)를 동시에 충족하면 제4호(기타자산)가 우선 적용됩니다.
            기본공제도 부동산 그룹(<LawArticleModal legalBasis="소득세법 §103 ①" label="§103①1호" />)에 합산됩니다.
          </p>
        </div>
      )}

      {/* 다목: 과점주주 */}
      <ToggleCard
        checked={isBlockShareholderInputShown(form)}
        onCheckedChange={(v) => onChange({ isQualifyingBlockShareholder: v })}
        title="§94①4 다목 — 과점주주"
        description="세 요건 모두 충족해야 한다 — ① 자산총액 중 부동산등 50% 이상 ② 과점주주 소유비율(영 §158①) ③ 소급 3년 내 과점주주 외의 자에게 누적 50% 이상 양도"
        tone="rose"
      >
        <div className="mt-3 space-y-3">
          {/* 요건① — 부동산등 비율 (법 §94①4 다목 1)2) · 영 §158④) */}
          <FieldCard
            label="법인 자산총액 중 부동산등 비율"
            required
            hint="영 §158④ — 장부가액 기준(§94①1호 자산은 기준시가가 크면 기준시가). 양도일 소급 1년 내 차입·증자로 늘어난 현금·대여금·금융재산은 자산총액에서 제외한다. 아래 «합산기간 최초 양도일» 현재 값을 넣는다."
            unit="%"
            trailing={
              <LawArticleModal legalBasis="소득세법 시행령 §158 ④" label="영§158④" />
            }
          >
            <DecimalInput
              value={form.blockShareholderRealEstateRatio}
              onChange={(v) => onChange({ blockShareholderRealEstateRatio: v })}
            />
          </FieldCard>

          {/* 요건② — 과점주주 소유비율 (영 §158① · 임계 양도일 종속) */}
          <FieldCard
            label="과점주주 소유비율 (본인 + 기타주주)"
            required
            hint={ownershipHint}
            unit="%"
            trailing={
              <LawArticleModal legalBasis="소득세법 시행령 §158 ①" label="영§158①" />
            }
          >
            <DecimalInput
              value={form.blockShareholderOwnershipRatio}
              onChange={(v) => onChange({ blockShareholderOwnershipRatio: v })}
            />
          </FieldCard>

          {/* 요건③ — 누적 양도비율 (영 §158②) */}
          <FieldCard
            label="소급 3년 누적 양도비율"
            required
            hint="과점주주 «전원»이 «과점주주 외의 자»에게 양도한 주식을 합산한다. 분모는 해당 법인의 주식등 합계액이다. 양도인이 실질적으로 지배하는 법인에 양도한 분은 「과점주주 외의 자」에 해당하지 않아 분자에서 빠진다(국세청 서면-2024-자본거래-2702)."
            unit="%"
            trailing={
              <LawArticleModal legalBasis="소득세법 시행령 §158 ②" label="영§158②" />
            }
          >
            <DecimalInput
              value={form.cumulativeTransferRatio}
              onChange={(v) => onChangeResettingBadge({ cumulativeTransferRatio: v })}
            />
          </FieldCard>

          {/* 합산창 — 최초 양도일 (영 §158② 후단) */}
          <FieldCard
            label="합산기간 최초 양도일"
            required
            field="aggregationFirstTransferDate"
            hint="영 §158② — 양도일부터 소급 3년 내에 과점주주가 양도한 주식을 합산한다. 이 날짜가 3년을 넘으면 누적비율이 50% 이상이어도 다목은 성립하지 않는다. 위 부동산등 비율·소유비율도 이 날 현재 값이다."
          >
            <DateInput
              value={form.aggregationFirstTransferDate}
              onChange={(v) => onChangeResettingBadge({ aggregationFirstTransferDate: v })}
            />
          </FieldCard>

          {/* 양도시기 — 누적 양도가 50% 이상이 된 날 (영 §162①10호) */}
          {asksCrossingDate ? (
            <FieldCard
              label="누적 양도가 50% 이상이 된 날"
              required
              field="blockShareholderCrossingDate"
              hint="과점주주 전원이 판 주식을 더해 50% 이상이 된 날입니다. 그 전에 판 주식도 이 날 양도한 것으로 보고, 양도가액은 실제로 판 날의 가액으로 합니다."
              trailing={
                <LawArticleModal legalBasis={STOCK_BLOCK_SHAREHOLDER.TRANSFER_TIMING_162_1_10} label="영§162①10호" />
              }
              warning={
                soldOnlyAfterCrossing
                  ? "50%를 넘긴 뒤 판 주식의 양도시기는 확인 필요입니다. 본인의 첫 매도일을 양도시기로 봅니다."
                  : ownHalfSoldDate
                    ? `본인이 판 주식만으로 ${ownHalfSoldDate}에 50% 이상입니다. 과점주주에게 판 주식이 없다면 이 날짜를 확인하세요.`
                    : undefined
              }
            >
              <DateInput
                value={form.blockShareholderCrossingDate ?? ""}
                onChange={(v) => onChange({ blockShareholderCrossingDate: v })}
                data-testid="block-shareholder-crossing-date"
              />
            </FieldCard>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400" data-testid="block-shareholder-crossing-note">
              주식을 여러 번 나누어 판 과점주주라면 양도일에는 누적 양도가 50% 이상이 된 날을 적습니다. 양도가액은 회차마다
              실제로 판 날의 가액으로 합니다.{" "}
              <LawArticleModal legalBasis={STOCK_BLOCK_SHAREHOLDER.TRANSFER_TIMING_162_1_10} label="영§162①10호" />
            </p>
          )}

          {/* Phase C — 기신고 이력에서 합산 (영 §158②) */}
          <ToneCard tone="sky" title="기신고분 합산 (영 §158②)">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              같은 법인 주식을 여러 번에 걸쳐 양도했다면, 소급 3년 내 기신고분을 아래 칸에
              넣습니다. <strong>당회차 양도가액·취득가액·필요경비는 다음 단계에서 평소대로</strong>{" "}
              입력하세요 — 여기에 더해 넣지 않습니다. 합계는 계산할 때 자동으로 더해집니다.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="modalLauncher"
                onClick={() => setLookupOpen(true)}
                disabled={!effTransferDate || !form.securityName}
                title={
                  !effTransferDate || !form.securityName
                    ? "종목명과 양도일을 먼저 입력하세요"
                    : undefined
                }
                data-testid="block-shareholder-prior-lookup"
              >
                기신고 불러오기
              </Button>
              {form.blockShareholderSourceIds.length > 0 && (
                <span className="text-caption text-emerald-700 dark:text-emerald-300">
                  기신고 {form.blockShareholderSourceIds.length}건 반영됨 — 아래 값을 직접 고치면 이
                  표시가 사라집니다
                </span>
              )}
            </div>

            {/*
              🔑 **직접 입력 경로를 반드시 남긴다** — 1차 신고를 다른 프로그램으로 했거나
                 이 기기에 이력이 없으면 모달이 후보를 내지 못한다. 모달만 두면
                 그 사용자에게는 입력 경로가 사라진다([[feedback_ui_gate_removes_sole_input_path]]).
            */}
            <div className="mt-3 space-y-3">
              <FieldCard
                label="기신고분 양도가액 합계"
                hint="소급 3년 내 이미 신고한 회차의 양도가액 합계. 당회차분은 넣지 않는다."
              >
                <CurrencyInput
                  label="기신고분 양도가액 합계"
                  hideLabel
                  hideUnit
                  value={form.priorTransferPrice}
                  onChange={(v) => onChangeResettingBadge({ priorTransferPrice: v })}
                />
              </FieldCard>
              <FieldCard
                label="기신고분 취득가액 합계"
                hint="그 회차들의 취득가액 합계. 각 회차에서 확정된 금액을 그대로 더한다."
              >
                <CurrencyInput
                  label="기신고분 취득가액 합계"
                  hideLabel
                  hideUnit
                  value={form.priorAcquisitionPrice}
                  onChange={(v) => onChangeResettingBadge({ priorAcquisitionPrice: v })}
                />
              </FieldCard>
              <FieldCard
                label="기신고분 필요경비 합계"
                hint="그 회차들의 필요경비 합계(증권거래세·매매수수료 등)."
              >
                <CurrencyInput
                  label="기신고분 필요경비 합계"
                  hideLabel
                  hideUnit
                  value={form.priorExpenses}
                  onChange={(v) => onChangeResettingBadge({ priorExpenses: v })}
                />
              </FieldCard>
              <FieldCard
                label="기신고분 주식수 합계"
                unit="주"
                hint="요건③ 누적 양도비율의 분자에 쓰인다. 과세표준 산식에는 쓰이지 않는다 — 금액은 위 세 칸이 정본이다."
              >
                <DecimalInput
                  value={form.priorShareCount}
                  onChange={(v) => onChangeResettingBadge({ priorShareCount: v })}
                />
              </FieldCard>
            </div>
          </ToneCard>

          <BlockShareholderPriorTransferModal
            open={lookupOpen}
            onOpenChange={setLookupOpen}
            transferDate={effTransferDate}
            securityName={form.securityName}
            securityCode={form.securityCode || undefined}
            activeClientId={activeClientId ?? null}
            selectedIds={form.blockShareholderSourceIds}
            onConfirm={applyAggregation}
          />

          {/* 영 §168② — 대주주로서 납부하였거나 납부할 세액 */}
          <ToneCard tone="emerald" title="이미 「대주주 주식」으로 신고·납부한 세액 (영 §168②)">
            <FieldCard
              label="대주주로서 납부하였거나 납부할 세액"
              hint="합산기간 중 앞선 회차를 §94①3호(상장·비상장 주식)로 이미 신고했다면 그 «산출세액»을 넣는다. 재계산 산출세액에 그 부분이 포함돼 있어 빼지 않으면 두 번 과세된다. 가산세·전자신고세액공제는 산출세액이 아니므로 포함하지 않는다."
              trailing={
                <LawArticleModal legalBasis="소득세법 시행령 §168 ②" label="영§168②" />
              }
            >
              <CurrencyInput
                label="대주주로서 납부하였거나 납부할 세액"
                hideLabel
                hideUnit
                value={form.priorMajorShareholderTax}
                onChange={(v) => onChangeResettingBadge({ priorMajorShareholderTax: v })}
              />
            </FieldCard>
          </ToneCard>

          {dateConflict && (
            <ToneCard tone="amber" title="입력한 날짜를 확인하세요">
              <p className="text-xs" data-testid="block-shareholder-date-conflict">{dateConflict.message}</p>
            </ToneCard>
          )}

          {/* 게이트 판정 미리보기 — 엔진 leaf 단일 소스 */}
          {gate && !dateConflict && (
            <ToneCard
              tone={gate.passed ? "emerald" : "amber"}
              title={
                gate.passed
                  ? "§94①4 다목 요건 충족 — 기타자산(§55① 누진)으로 계산됩니다"
                  : "§94①4 다목 요건 미충족"
              }
            >
              {gate.passed ? (
                <p className="text-xs">
                  세 요건(부동산등 비율·과점주주 소유비율·소급 3년 누적 양도비율)을 모두 충족합니다.
                </p>
              ) : (
                <div className="text-xs space-y-1">
                  <p>미달 항목:</p>
                  <ul className="list-disc pl-4">
                    {gate.failed.map((r) => (
                      <li key={r}>{BLOCK_SHAREHOLDER_REQUIREMENT_LABEL[r]}</li>
                    ))}
                  </ul>
                  <p className="mt-1">
                    {form.marketType === "other_asset" && !form.isHeavyRealEstateForRate
                      ? "시장 유형에서 상장·비상장을 선택해 §94①3호(주식) 세율로 계산하세요."
                      : asksCrossingDate && effTransferDate > earliestSaleDate(form.transferLots)
                      ? `${BLOCK_SHAREHOLDER_CROSSING_GATE_FAILED}.`
                      : "기타자산이 아니라 §94①3호(주식) 세율로 계산됩니다."}
                  </p>
                </div>
              )}
            </ToneCard>
          )}
        </div>
      </ToggleCard>

      {/* 라목: 부동산과다보유법인 */}
      <div className="mt-3">
        <ToggleCard
          checked={form.isHeavyRealEstateForRate}
          onCheckedChange={(v) => onChange({ isHeavyRealEstateForRate: v })}
          title="§94①4 라목 — 부동산과다보유법인"
          description="자산총액 80% 이상 부동산 + 골프장·스키장·휴양콘도 등 (시행령 §158⑧)"
          tone="rose"
        >
          {/*
            영 §165⑧1호 후단 — 라목 주식등은 2023.2.28. 이후 양도분부터 순자산가치 단독이라 «반전»이 설 자리가 없다.
            엔진도 이 경우 반전 토글을 읽지 않는다(`resolveNetAssetOnlyBasis`).
          */}
          {raMokNetAssetOnly && (
            <p data-testid="ra-mok-net-asset-only-notice" className="mt-3 text-xs text-rose-800 dark:text-rose-200">
              양도일이 2023.2.28. 이후라 라목 주식등은 순자산가치 단독으로 평가합니다 — 가중평균·80% 하한·가중치
              반전은 적용되지 않습니다.{" "}
              <LawArticleModal legalBasis="소득세법 시행령 §165 ⑧ 1호" label="영§165⑧1" />
            </p>
          )}
          {/*
            «보충적 평가 가중치 반전»(영 §165④1호 괄호) 토글은 평가 입력 영역(`ReversalCorpToggle`)으로 옮겼다 —
            라목 카드 안에서는 다목·일반 비상장이 켤 수 없었다(S-1c-2). 그 전 양도분 라목은 80% ⊃ 50%라 거기서 자동으로 켜진다.
          */}
        </ToggleCard>
      </div>

      {/*
        §104①9호 — 비사업용 토지 과다소유법인 주식 (세율만 기본세율 + 10%p, 2028.1.1. 이후 양도는 + 20%p)
        시행령 §167의7이 「§94①4호 **다목 또는 라목**」을 대상으로 하므로 두 토글 **바깥**에 둔다.
        분류(다목/라목)와 독립된 축이라 amber로 구분한다.
      */}
      {isNblRatioInputShown(form) && (
        <div className="mt-3">
          <ToneCard tone="amber" title="§104①9호 — 비사업용 토지 과다소유법인 여부">
            <FieldCard
              label="자산총액 중 비사업용토지 가액 비율"
              hint="법인 재무제표 기준. 비사업용토지는 「법인세법」 §55조의2②에 따른다(소득세법 §104의3이 아님). 50% 이상이면 세율이 기본세율 + 10%p(2028.1.1. 이후 양도는 + 20%p)로 적용된다. 모르면 비워두세요 — 미해당으로 계산된다."
              unit="%"
              trailing={
                <div className="flex flex-wrap gap-1">
                  <LawArticleModal legalBasis="소득세법 §104 ① 9호" label="§104①9" />
                  <LawArticleModal legalBasis="소득세법 시행령 §167조의7" label="영§167의7" />
                </div>
              }
            >
              <DecimalInput
                value={form.nblRatioOfCorpAssets}
                onChange={(v) => onChange({ nblRatioOfCorpAssets: v })}
              />
            </FieldCard>
          </ToneCard>
        </div>
      )}
    </FieldCard>
  );
}
