"use client";

/**
 * 금융재산 — 종류 선택(예금·적금 / 집합투자증권) + 집합투자증권 평가 입력 (상증령 §58③).
 *
 * 평가액 = 기준가격 × 보유 좌수 ÷ 기준가격 단위(1좌·1,000좌), 원 미만 버림.
 * 기준가격에서 원천징수세액 상당액을 빼지 않으므로 예금 §63④ 정밀평가 칸을 보여 주지 않는다.
 * 미리보기는 엔진 헬퍼(computeCollectiveInvestmentValue) 직접 호출 — 표시 전용(store 미러링 아님).
 */

import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { computeCollectiveInvestmentValue } from "@/lib/tax-engine/property-valuation-fund";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type {
  FinancialKind,
  FundPriceBasis,
} from "@/lib/tax-engine/types/inheritance-gift-fund.types";
import { depositClause } from "@/lib/tax-engine/inheritance-gift-2028";
import { EstateBodySection } from "./EstateBodySection";
import { makePatcher } from "./EstateBodyHelpers";
import type { VariantBodyProps } from "./types";

type Patch = (patch: Partial<EstateItem>) => void;

const TEXT_INPUT_CLASS =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const kindOptions = (clause: string) => [
  { value: "deposit" as const, label: "예금·적금 등", description: `상증법 ${clause} — 잔액 또는 원금 + 미수이자 − 원천징수세액` },
  { value: "collective_investment" as const, label: "집합투자증권 (펀드·ETF 등)", description: "상증령 §58③ — 기준가격 × 보유 좌수" },
];

const PRICE_BASIS_OPTIONS = [
  { value: "base_price" as const, label: "평가기준일 현재 기준가격", description: "거래소 기준가격 또는 집합투자업자·투자회사가 산정·공고한 기준가격" },
  { value: "redemption_price" as const, label: "평가기준일 현재 환매가격", description: "평가기준일 현재 기준가격이 없는 경우" },
  { value: "prior_base_price" as const, label: "평가기준일 전 가장 가까운 날의 기준가격", description: "평가기준일 현재 기준가격이 없는 경우" },
];

const PRICE_UNIT_OPTIONS = [
  { value: "1" as const, label: "1좌(1주)당" },
  { value: "1000" as const, label: "1,000좌당" },
];

/** 금융재산 종류 선택 — 예금 카드와 집합투자증권 카드 양쪽 상단에 같은 칸으로 둔다 */
export function FinancialKindField({ item, set, valuationDate }: { item: EstateItem; set: Patch; valuationDate?: string }) {
  return (
    <FieldCard
      label="금융재산 종류"
      hint="펀드 수익증권·뮤추얼펀드·ETF는 집합투자증권 — 기준가격에서 원천징수세액을 빼지 않습니다"
    >
      <RadioCardGroup
        name={`financial-kind-${item.id}`}
        options={kindOptions(depositClause(valuationDate))}
        value={item.financialKind ?? "deposit"}
        onChange={(v: FinancialKind) => set({ financialKind: v })}
        tone="emerald"
        data-testid={`financial-kind-${item.id}`}
      />
    </FieldCard>
  );
}

export function EstateBodyFinancialFund({ item, onUpdate, valuationDate }: VariantBodyProps) {
  const set = makePatcher(item, onUpdate);
  const per = item.fundPriceUnitShares;
  const value = computeCollectiveInvestmentValue(item);

  return (
    <div data-testid={`estate-body-variant-financial-${item.id}`} className="space-y-3">
      <EstateBodySection title="집합투자증권 평가" subtitle="상증령 §58③ — 기준가격 × 보유 좌수">
        <FieldCard label="자산 명칭">
          <input
            type="text"
            value={item.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="선택 입력 (펀드·ETF 이름)"
            className={TEXT_INPUT_CLASS}
          />
        </FieldCard>

        <FinancialKindField item={item} set={set} valuationDate={valuationDate} />

        <FieldCard label="평가에 쓴 가격" hint="평가기준일 현재 기준가격이 없을 때만 환매가격이나 직전 기준가격을 씁니다">
          <RadioCardGroup
            name={`fund-price-basis-${item.id}`}
            options={PRICE_BASIS_OPTIONS}
            value={item.fundPriceBasis ?? "base_price"}
            onChange={(v: FundPriceBasis) => set({ fundPriceBasis: v })}
            tone="sky"
            data-testid={`fund-price-basis-${item.id}`}
          />
        </FieldCard>

        <FieldCard label="기준가격" unit="원" hint="외화로 표시된 가격은 평가기준일 기준환율로 원화 환산한 금액">
          <DecimalInput
            value={item.fundBasePrice != null ? String(item.fundBasePrice) : ""}
            onChange={(v) => set({ fundBasePrice: parseDecimal(v) || undefined })}
            thousandSeparator
            data-testid={`fund-base-price-${item.id}`}
          />
        </FieldCard>

        <FieldCard label="기준가격 단위" hint="국내 펀드 기준가격은 보통 1,000좌당, ETF·투자회사 주식은 1주당 가격입니다">
          <RadioCardGroup
            name={`fund-price-unit-${item.id}`}
            options={PRICE_UNIT_OPTIONS}
            value={per === 1 ? "1" : per === 1000 ? "1000" : ""}
            onChange={(v) => set({ fundPriceUnitShares: v === "1" ? 1 : 1000 })}
            tone="sky"
            layout="inline"
            data-testid={`fund-price-unit-${item.id}`}
          />
        </FieldCard>

        <FieldCard label="보유 좌수(주수)" unit="좌">
          <DecimalInput
            value={item.fundUnits != null ? String(item.fundUnits) : ""}
            onChange={(v) => set({ fundUnits: parseDecimal(v) || undefined })}
            thousandSeparator
            data-testid={`fund-units-${item.id}`}
          />
        </FieldCard>

        <ToneCard tone="emerald">
          <p className="text-xs text-emerald-800 dark:text-emerald-200" data-testid={`fund-value-preview-${item.id}`}>
            평가액 = 기준가격 × 보유 좌수{per === 1000 ? "를 1,000으로 나눈 값" : ""} ={" "}
            <span className="font-mono tabular-nums font-semibold">
              {value > 0 ? `${value.toLocaleString("ko-KR")}원` : "기준가격·단위·좌수를 입력하세요"}
            </span>
          </p>
          <p className="text-caption text-muted-foreground">
            상장 ETF(해외 상장 포함)도 이 방법으로 평가합니다. §22 금융재산공제 대상입니다.
          </p>
          <p className="text-caption text-muted-foreground" data-testid={`fund-closed-end-notice-${item.id}`}>
            환매금지형 투자회사(폐쇄형 뮤추얼펀드)가 발행해 거래소에 상장된 주식은 기준가격이 아니라 상증법
            §63①1호가목에 따라 평가기준일 이전·이후 각 2개월간 최종시세가액의 평균액으로 평가합니다(재산세과-68,
            2009.1.8.) — 상장주식으로 입력하세요.
          </p>
        </ToneCard>
      </EstateBodySection>
    </div>
  );
}
