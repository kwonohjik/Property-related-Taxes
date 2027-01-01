"use client";

/**
 * CombinedShareInputs — 합산 지분율·합산 시가총액 입력
 *
 * 한 화면에 **한 곳만** 그린다(`MajorShareholderBlock`):
 *   · 「최대주주그룹」 토글 ON — 토글 안 (세율 판정 + K-OTC 판정)
 *   · 토글 OFF + K-OTC 중소·중견 — 토글 밖 카드 (K-OTC 판정만. 세율 판정은 합산을 세지 않는다)
 *
 * K-OTC 과세 제외(§94①3 나목 단서)는 같은 법 시행령 §157③ — 최대주주가 아니어도 합산한다(ST-01).
 * 세 폼 필드(`combinedShareRatio`·`combinedOwnedShares`·`combinedMarketCap`)는 두 자리가 같다.
 */

import { useMemo } from "react";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { judgeKotcExclusionMajor } from "@/lib/tax-engine/stock-transfer/stock-classification";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { IssuedSharesReadout } from "./IssuedSharesReadout";
import { kotcExclusionLine } from "./kotc-exclusion-line";

interface CombinedShareInputsProps {
  form: Pick<
    StockTransferFormData,
    | "selfShareRatio"
    | "selfMarketCap"
    | "combinedShareRatio"
    | "combinedShareRatioMode"
    | "combinedOwnedShares"
    | "combinedMarketCap"
    | "totalIssuedShares"
    | "lentSharesCount"
    | "pefIndirectSharesCount"
  >;
  /** K-OTC 과세 제외 판정이 필요한 폼인가(`isKotcExclusionForm`) */
  kotc: boolean;
  /** 분할 모드까지 반영한 양도일 — ④가 엔진에 싣는 값과 같다 */
  transferDate: string;
  /** 주식수 모드 산출 비율(%) — null이면 아직 산출 불가 */
  ratioFromShares: string | null;
  /** 합산 지분율 칸의 라벨·설명 — 합산 범위가 최대주주 여부에 따라 다르다 */
  ratioLabel: string;
  sharesLabel: string;
  capLabel: string;
  onModeChange: (mode: "direct" | "shares") => void;
  onRatioChange: (v: string) => void;
  onSharesChange: (v: string) => void;
  onCapChange: (v: string) => void;
}

export function CombinedShareInputs({
  form,
  kotc,
  transferDate,
  ratioFromShares,
  ratioLabel,
  sharesLabel,
  capLabel,
  onModeChange,
  onRatioChange,
  onSharesChange,
  onCapChange,
}: CombinedShareInputsProps) {
  // 두 값이 모두 입력된 때만 미리보기 — 빈칸을 0으로 보고 「대주주 아님」을 만들지 않는다
  const preview = useMemo(() => {
    const ratioEntered =
      form.combinedShareRatioMode === "shares" ? ratioFromShares !== null : form.combinedShareRatio.trim() !== "";
    if (!kotc || !transferDate || !ratioEntered || form.combinedMarketCap.trim() === "") return null;
    return judgeKotcExclusionMajor({
      transferDate: new Date(transferDate),
      selfShareRatio: parseDecimal(form.selfShareRatio) * 0.01,
      selfMarketCap: parseAmount(form.selfMarketCap),
      combinedShareRatio: parseDecimal(form.combinedShareRatio) * 0.01,
      combinedMarketCap: parseAmount(form.combinedMarketCap),
      lentSharesCount: parseDecimal(form.lentSharesCount),
      pefIndirectSharesCount: parseDecimal(form.pefIndirectSharesCount),
      totalIssuedShares: parseDecimal(form.totalIssuedShares),
    });
  }, [
    kotc,
    transferDate,
    ratioFromShares,
    form.combinedShareRatioMode,
    form.selfShareRatio,
    form.selfMarketCap,
    form.combinedShareRatio,
    form.combinedMarketCap,
    form.lentSharesCount,
    form.pefIndirectSharesCount,
    form.totalIssuedShares,
  ]);

  const ratioHint = kotc
    ? "직전 사업연도 종료일 현재. 사업연도 중 취득으로 기준에 이르렀다면 취득일 이후 양도분은 취득 후 비율을 입력합니다 (영 §157⑨)"
    : "특수관계인 합산 (% 단위, 예: 3 = 3%)";
  const capHint = kotc
    ? "직전 사업연도 종료일 현재 §165④ 평가액 × 보유주식 수 (영 §157④2호)"
    : "본인+특수관계인 합산";

  return (
    <>
      <RadioCardGroup
        name="combinedShareRatioMode"
        value={form.combinedShareRatioMode}
        options={[
          { value: "direct", label: "지분율 직접 입력 (%)" },
          { value: "shares", label: "주식수로 계산 (합산보유를 총발행으로 나눔)" },
        ]}
        layout="inline"
        tone="violet"
        onChange={onModeChange}
      />
      {form.combinedShareRatioMode === "direct" ? (
        <FieldCard label={ratioLabel} hint={ratioHint} unit="%" required={kotc} field="combinedShareRatio">
          <DecimalInput value={form.combinedShareRatio} onChange={onRatioChange} />
        </FieldCard>
      ) : (
        <ToneCard tone="violet" bodyClassName="space-y-3">
          {/* C-7 — 본인 단독과 동일. 입력 지점은 §「양도·취득 일자 및 주식수」 한 곳이다. */}
          <IssuedSharesReadout total={form.totalIssuedShares} />
          <FieldCard
            label={sharesLabel}
            hint={kotc ? ratioHint : "본인+특수관계인 — 최대주주그룹 합산 보유 주식수 (주)"}
            required={kotc}
            field="combinedOwnedShares"
          >
            <DecimalInput value={form.combinedOwnedShares} onChange={onSharesChange} thousandSeparator />
          </FieldCard>
          {ratioFromShares !== null ? (
            <div className="rounded-md bg-violet-100/60 px-3 py-2 text-sm text-violet-900 dark:text-violet-200 dark:bg-violet-900/40">
              산출 합산 지분율: <strong>{ratioFromShares}%</strong>
              <span className="ml-1 text-xs text-violet-700 dark:text-violet-300">
                (<Frac top={form.combinedOwnedShares} bottom={form.totalIssuedShares} /> × 100)
              </span>
            </div>
          ) : (
            <p className="text-xs text-violet-700 dark:text-violet-400">
              발행주식 총수와 합산 보유 주식수가 모두 입력되면 지분율이 자동 산출됩니다.
            </p>
          )}
        </ToneCard>
      )}
      <FieldCard label={capLabel} hint={capHint} unit="원" required={kotc} field="combinedMarketCap">
        <CurrencyInput label="" hideUnit value={form.combinedMarketCap} onChange={onCapChange} />
      </FieldCard>
      {preview && (
        <p
          data-testid="kotc-exclusion-preview"
          className="rounded-md bg-violet-100/60 px-3 py-2 text-xs text-violet-900 dark:text-violet-200 dark:bg-violet-900/40"
        >
          K-OTC 과세 제외 판정 (영 §157③): {kotcExclusionLine(preview)}
        </p>
      )}
    </>
  );
}
