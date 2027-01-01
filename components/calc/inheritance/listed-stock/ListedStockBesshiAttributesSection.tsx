"use client";

/**
 * ListedStockBesshiAttributesSection — 상장주식 갑지 신규 13필드 입력 폼.
 *
 * 3 collapsible 묶음 (활성 시 펼침):
 *   1. 평가대상 상장법인 (sky) — 법인명·대표자·소재지·주식종류·상장일자
 *   2. §63③ 최대주주 할증 (emerald) — isMaxShareholder·companySize·premiumExclusionReason
 *   3. §63②3호 미상장 신주 (violet) — 증자/합병 + 액면가·배당률·배당기산일
 *
 * Design UI: docs/02-design/features/listed-stock-besshi-form-replica.ui.design.md §1
 */

import React from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { DateInput } from "@/components/ui/date-input";
import type {
  EstateItem,
  ListedStockClass,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { StockMaxShareholderPremiumToggle } from "@/components/calc/inheritance/shared/StockMaxShareholderPremiumToggle";
import { ToneCard } from "@/components/calc/shared/ToneCard";

interface Props {
  item: EstateItem;
  onUpdate: (patch: Partial<EstateItem>) => void;
  /** 계산 세목 — §53⑧2호 transferType 초기값 seed */
  taxKind?: "inheritance" | "gift";
  /** 평가기준일(상속개시일·증여일, YYYY-MM-DD) — §63③ 최대주주 할증 연혁별 칸 노출 */
  valuationDate?: string;
}

const STOCK_CLASS_OPTIONS: Array<{
  value: ListedStockClass;
  label: string;
  description: string;
}> = [
  { value: "common", label: "보통주", description: "" },
  { value: "preferred", label: "우선주", description: "" },
];

const UNLISTED_SHARE_MODE_OPTIONS: Array<{
  value: "none" | "capital_increase" | "merger";
  label: string;
  description: string;
}> = [
  { value: "none", label: "해당없음", description: "일반 상장주식 평가" },
  {
    value: "capital_increase",
    label: "증자 신주(미상장)",
    description: "§63②3호 — 증자일자 입력",
  },
  {
    value: "merger",
    label: "합병 신주(미상장)",
    description: "§63②3호 — 합병일자 입력",
  },
];

function isoOrEmpty(v: Date | string | undefined): string {
  if (!v) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v;
}

export function ListedStockBesshiAttributesSection({ item, onUpdate, taxKind, valuationDate }: Props) {
  const set = (patch: Partial<EstateItem>) => onUpdate(patch);

  // 갑지 정보 — 어떤 필드라도 입력되면 ON 간주
  const hasCoverInfo = !!(
    item.companyName ||
    item.representative ||
    item.companyAddress ||
    item.listingDate ||
    item.stockClass
  );

  // §63②3호 모드 — H-2 데드락 수정 (feedback_store_default_vs_ui_display_fallback)
  // unlistedShareMode(명시 필드)를 단일 진실로 읽음.
  // undefined = 레거시 저장 케이스: 날짜 존재로 1회 유도(③ normalize 마이그레이션 호환).
  // 이후 동작은 명시 필드 기준 — 날짜 파생 금지.
  const unlistedMode: "none" | "capital_increase" | "merger" =
    item.unlistedShareMode !== undefined
      ? item.unlistedShareMode
      : item.capitalIncreaseDate
        ? "capital_increase"
        : item.mergerDate
          ? "merger"
          : "none";

  return (
    <div className="space-y-3">
      {/* 1. 평가대상 상장법인 */}
      <ToggleCard
        lawLinks="상증법"
        tone="sky"
        checked={hasCoverInfo}
        onCheckedChange={(v) => {
          if (!v) {
            set({
              companyName: undefined,
              representative: undefined,
              companyAddress: undefined,
              listingDate: undefined,
              stockClass: undefined,
            });
          } else if (!item.stockClass) {
            // 기본값 명시 — store/UI/API 3중 일치
            set({ stockClass: "common" });
          }
        }}
        title="평가조서 갑지 정보 입력"
        description="법인명·대표자·소재지·주식 종류·상장일자 — 갑지 ①②③⑤⑥"
      >
        <div className="space-y-3">
          <FieldCard label="① 법인명" hint="비우면 종목명이 평가조서에 적힙니다.">
            <input
              type="text"
              value={item.companyName ?? ""}
              onChange={(e) => set({ companyName: e.target.value || undefined })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </FieldCard>
          <FieldCard label="② 대표자">
            <input
              type="text"
              value={item.representative ?? ""}
              onChange={(e) => set({ representative: e.target.value || undefined })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </FieldCard>
          <FieldCard label="③ 법인 소재지">
            <input
              type="text"
              value={item.companyAddress ?? ""}
              onChange={(e) => set({ companyAddress: e.target.value || undefined })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </FieldCard>
          <FieldCard label="⑤ 주식 종류">
            <RadioCardGroup
              lawLinks="상증법"
              layout="inline"
              name={`stock-class-${item.id}`}
              value={item.stockClass ?? "common"}
              onChange={(v) => set({ stockClass: v as ListedStockClass })}
              options={STOCK_CLASS_OPTIONS}
              tone="sky"
            />
          </FieldCard>
          <FieldCard label="⑥ 상장일자">
            <DateInput
              value={isoOrEmpty(item.listingDate)}
              onChange={(v) => set({ listingDate: v || undefined })}
            />
          </FieldCard>
        </div>
      </ToggleCard>

      {/* 2. §63③ 최대주주 할증 — 비상장 간편평가와 같은 공용 컴포넌트 (U-26) */}
      <StockMaxShareholderPremiumToggle item={item} set={set} taxKind={taxKind} valuationDate={valuationDate} />

      {/* 3. §63②3호 미상장 신주 */}
      <FieldCard label="§63②3호 미상장 신주">
        <RadioCardGroup
          lawLinks="상증법"
          layout="inline"
          name={`unlisted-share-mode-${item.id}`}
          value={unlistedMode}
          onChange={(v) => {
            // H-2 수정: unlistedShareMode(명시 선택 상태)를 먼저 set — 데드락 원인 제거.
            // onChange 직후 렌더에서 unlistedShareMode를 읽어 패널을 유지함.
            if (v === "none") {
              set({
                unlistedShareMode: "none",
                isCapitalIncreaseUnlistedShare: undefined,
                capitalIncreaseDate: undefined,
                mergerDate: undefined,
                priorDividendRate: undefined,
                faceValuePerShare: undefined,
                dividendFiscalYearStartDate: undefined,
                dividendBaseDate: undefined,
              });
            } else if (v === "capital_increase") {
              set({
                unlistedShareMode: "capital_increase",
                isCapitalIncreaseUnlistedShare: true,
                mergerDate: undefined,
                // capitalIncreaseDate 는 사용자가 패널 DateInput에서 별도 입력
              });
            } else if (v === "merger") {
              set({
                unlistedShareMode: "merger",
                isCapitalIncreaseUnlistedShare: true,
                capitalIncreaseDate: undefined,
                // mergerDate 는 사용자가 패널 DateInput에서 별도 입력
              });
            }
          }}
          options={UNLISTED_SHARE_MODE_OPTIONS}
          tone="violet"
        />
      </FieldCard>

      {unlistedMode !== "none" && (
        <ToneCard tone="violet" bodyClassName="space-y-3">
          {unlistedMode === "capital_increase" && (
            <FieldCard label="⑦ 증자일자">
              <DateInput
                value={isoOrEmpty(item.capitalIncreaseDate)}
                onChange={(v) => set({ capitalIncreaseDate: v || undefined })}
              />
            </FieldCard>
          )}
          {unlistedMode === "merger" && (
            <FieldCard label="⑧ 합병일자">
              <DateInput
                value={isoOrEmpty(item.mergerDate)}
                onChange={(v) => set({ mergerDate: v || undefined })}
              />
            </FieldCard>
          )}
          <FieldCard label="1주당 액면가 (원)">
            <CurrencyInput
              label="1주당 액면가"
              hideLabel
              hideUnit
              value={item.faceValuePerShare?.toString() ?? ""}
              onChange={(v) => set({ faceValuePerShare: parseAmount(v) || undefined })}
            />
          </FieldCard>
          <FieldCard label="⑪ 직전기 배당률 (소수: 0.05 = 5%)">
            <DecimalInput
              value={item.priorDividendRate?.toString() ?? ""}
              // 🔴 IG-051: `parseDecimal("0")`은 0이고 0은 falsy라 `|| undefined`가 0을 삼킨다.
              // 그런데 ⑧validate는 §63②3호 분기에서 「직전기 배당률 입력 필요 (0 허용)」로
              // 차단한다 — 메시지가 명시적으로 허용한 값을 UI가 저장할 수 없어, 직전기
              // 무배당 법인의 미상장 신주 평가가 영구 차단됐다. 빈 문자열만 undefined로 보낸다.
              onChange={(v) =>
                set({ priorDividendRate: v.trim() === "" ? undefined : parseDecimal(v) })
              }
            />
          </FieldCard>
          <FieldCard
            label="신주발행일이 속하는 사업연도개시일"
            hint="신주발행일(주금납입일)이 속하는 법인의 사업연도 첫날 — 결산기가 12월 말이면 그 해 1월 1일. 배당차액 일수(시행규칙 §18②)를 여기서부터 센다. 배당기산일을 기존 주식과 같게 정했다면 쓰이지 않는다."
          >
            <DateInput
              value={isoOrEmpty(item.dividendFiscalYearStartDate)}
              onChange={(v) => set({ dividendFiscalYearStartDate: v || undefined })}
              data-testid="ls-capinc-fiscal-year-start"
            />
          </FieldCard>
          <FieldCard label="⑬ 배당기산일 (주금납입 다음날)">
            <DateInput
              value={isoOrEmpty(item.dividendBaseDate)}
              onChange={(v) => set({ dividendBaseDate: v || undefined })}
            />
          </FieldCard>
        </ToneCard>
      )}
    </div>
  );
}
