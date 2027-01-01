"use client";

/**
 * TradingVenueBlock — 거래 구분(장내/장외) · 증권거래세 (Step 1 별도 섹션)
 *
 * 2026-09-08 분리 (docs/00-pm/stock-major-shareholder-ui-restructure.plan.md C-9):
 *   종전에는 「대주주 판정」 섹션 안에 있었다. 그런데 이 토글은 **판정 입력이 아니다** —
 *   판정 **결과를 쓰는** 쪽이고, 축도 다르다:
 *
 *     ① 소득세법 §94①3 가목 2) 반대해석 — 상장 **비대주주**의 장내 양도는 과세대상 밖.
 *     ② 증권거래세법 §8②·시행령 §5 — 탄력세율은 「**증권시장에서 거래되는 주권에 한정**」.
 *        농특세도 「**증권시장에서 거래된** 증권의 양도가액」이 과세표준이다(농특세법 §5①5호).
 *
 *   ⇒ 별도 섹션으로 빼되 **대주주 판정 바로 뒤**에 둔다. 설명문이 대주주 여부로 4갈래
 *     갈리므로 판정보다 앞에 두면 문맥이 무너진다.
 *
 * 🔑 판정을 **재구성하지 않는다**. 화면이 술어를 다시 쓰면 같은 값을 두 곳에서 계산하게 되어
 *    갈린다([[feedback_ui_engine_dual_truth_avoidance]]) — `computeAutoIsMajor`를 그대로 부른다.
 *
 * 🔑 게이트가 `!isMajor`가 아니다. 종전에 그렇게 걸었더니 **대주주의 상장 장외 양도**(가장
 *    흔한 장외 케이스)에 입력 경로가 없어 값이 default `true`로 고정됐다. ①은 대주주에게
 *    의미가 없지만 ②는 대주주에게도 그대로 걸린다 — 그래서 상장 3종 + 非K-OTC면 대주주
 *    여부와 무관하게 연다.
 */

import { useMemo } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { computeAutoIsMajor } from "@/components/calc/stock-transfer/major-sync";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { isSection94_4Form, type Section94_4FormFields } from "@/lib/calc/stock-transfer-section94-4-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

type TradingVenueFormSlice = Parameters<typeof computeAutoIsMajor>[0] &
  Section94_4FormFields &
  Pick<StockTransferFormData, "isOnMarketTransaction" | "isKOTCTrading" | "isComprehensiveShareExchange">;

/** ST-05 — 포괄적 교환·이전 과세 제외(§94①3 가목 2) 단서)는 2018.1.1. 이후 양도분부터 */
const SHARE_EXCHANGE_FROM = "2018-01-01";

/** 2027.1.1.부터 매수청구권 행사는 이 단서에 들지 않는다 */
function shareExchangeCopy(transferDate: string): { title: string; description: string } {
  return transferDate >= "2027-01-01"
    ? {
        title: "주식의 포괄적 교환·이전으로 양도",
        description:
          "2027.1.1. 이후 양도는 매수청구권 행사가 이 단서에 들지 않습니다. 회사가 자기주식으로 취득하는 거래는 결과의 2027 개정 안내를 확인하세요.",
      }
    : {
        title: "주식의 포괄적 교환·이전 또는 그 매수청구권 행사로 양도",
        description:
          "상법 §360의2·§360의15 교환·이전, §360의5·§360의22 매수청구권. 비대주주의 장외 양도에서만 과세 제외(§94①3 가목 2) 단서).",
      };
}

interface TradingVenueBlockProps {
  form: TradingVenueFormSlice;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

/** 이 섹션을 화면에 띄울지 — 상장 3시장이고 K-OTC 거래가 아닐 때만 의미가 있다. */
export function isTradingVenueApplicable(
  form: Pick<StockTransferFormData, "marketType" | "isKOTCTrading">,
): boolean {
  return (
    (form.marketType === "kospi" ||
      form.marketType === "kosdaq" ||
      form.marketType === "konex") &&
    !form.isKOTCTrading
  );
}

export function TradingVenueBlock({ form, onChange }: TradingVenueBlockProps) {
  // 판정 기준일·양도일이 없으면 `undefined` — 대주주 판정 섹션의 미리보기와 같은 조건에서
  // 같은 값으로 떨어진다(그쪽 useMemo도 threshold null이면 isMajor:false).
  const isMajor = useMemo(() => computeAutoIsMajor(form, {}) ?? false, [form]);

  const transferDate = effectiveTransferDate(form);
  const exchangeRelevant =
    !form.isOnMarketTransaction && transferDate >= SHARE_EXCHANGE_FROM && !isSection94_4Form(form);
  const exchange = shareExchangeCopy(transferDate);

  return (
    <div className="space-y-3">
    <ToggleCard
      checked={form.isOnMarketTransaction}
      onCheckedChange={(v) => onChange({ isOnMarketTransaction: v })}
      title="거래소 장내 거래 (§94①3 가목 2) · 증권거래세법 §8②)"
      description={
        form.isOnMarketTransaction
          ? isMajor
            ? "✓ 장내 거래 — 증권거래세 탄력세율(시행령 §5) + 농어촌특별세 적용. 대주주는 장내여도 양도소득세 과세대상입니다."
            : "✓ 장내 거래 — 비대주주 비과세 적용. 산출세액까지 정보용으로 표시되며 최종 납부세액은 0."
          : isMajor
            ? "증권시장 밖 양도(블록딜·개인 간 양도 등) — 증권거래세는 법 §8① 본칙 1만분의 35, 농어촌특별세 없음."
            : "증권시장 밖 양도(블록딜·개인 간 양도 등) — 비대주주여도 양도소득세 과세(§104①11 가목 일반세율)이고, 증권거래세도 법 §8① 본칙입니다."
      }
      tone="emerald"
    />
      {exchangeRelevant && !isMajor && (
        <ToggleCard
          checked={form.isComprehensiveShareExchange}
          onCheckedChange={(v) => onChange({ isComprehensiveShareExchange: v })}
          title={exchange.title}
          description={exchange.description}
          tone="emerald"
        />
      )}
      {exchangeRelevant && isMajor && (
        <p data-testid="share-exchange-major-note" className="text-xs text-emerald-800 dark:text-emerald-200">
          대주주는 포괄적 교환·이전에도 과세 제외가 없습니다(§94①3 가목 2) 단서는 비대주주에 대한 것).
        </p>
      )}
    </div>
  );
}
