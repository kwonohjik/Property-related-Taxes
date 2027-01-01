"use client";

/**
 * AcquisitionActualSingleSection — Step2 「② 취득가액」 실가 · 비분할
 *
 * 분할취득 카드 → 「입력 방식」 → 단가·합계 칸 또는 일자별 다건. (`Step2.tsx`에서 옮겼다 — 800줄 정책)
 */

import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { AcquisitionLotsMatrix } from "@/components/calc/stock-transfer/AcquisitionLotsMatrix";
import { PreDeemedLotsClause1Card } from "@/components/calc/stock-transfer/PreDeemedLotsClause1Card";
import { SingleCauseUnusedInLotsNotice } from "@/components/calc/stock-transfer/CarryoverNotices";
import { ReversePerShareNote, reversePerShare } from "@/components/calc/stock-transfer/ReversePerShareNote";
import {
  MERGER_SPLIT_PER_SHARE_HINT,
  SplitAcquisitionCostCard,
} from "@/components/calc/stock-transfer/SplitAcquisitionCostCard";
import { seedAcquisitionLotFromSingle } from "@/lib/calc/stock-lot-seed-from-single";
import { isSplitAcqOn } from "@/lib/calc/stock-split-acquisition-form";
import { evaluateStockTaxedGiftForm } from "@/lib/calc/stock-taxed-gift-163-10-form";
import { effectiveSingleAcquisitionCause } from "@/lib/calc/stock-acquisition-cause";
import { effectiveTransferActualInputMode } from "@/lib/calc/stock-transfer-input-mode";
import { effectiveAcquisitionActualInputMode } from "@/lib/calc/stock-transfer-input-mode";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

export function AcquisitionActualSingleSection({ form, onChange }: Props) {
  // 3중 패턴 default — `Step2`와 같은 leaf
  const transferActualInputMode = effectiveTransferActualInputMode(form);
  const acquisitionActualInputMode = effectiveAcquisitionActualInputMode(form);
  // 분할 취득(영 §163①5호) 계산이 켜졌는가 — ④·⑧·카드가 같은 술어(`isSplitAcqOn`)를 쓴다. 켜지면 단가·합계 칸은 쓰이지 않는다
  const splitAcqOn = isSplitAcqOn(form);
  // 단건 취득원인 — 분할·일자별 다건은 「매매」로 파생(④·⑧과 같은 leaf)
  const singleCause = effectiveSingleAcquisitionCause(form);
  const bonusTaxed = singleCause === "bonus_taxed";
  // 증여 취득 + 가산·차감 카드가 보일 때만 — 과세받은 증여재산가액을 평가액 칸에 합쳐 넣지 않게(이월과세에는 붙이지 않는다)
  const taxedGiftHint =
    singleCause === "gift" && evaluateStockTaxedGiftForm(form).visible
      ? " · 과세받은 증여재산가액은 이 칸에 더하지 말고 아래 칸에 입력하세요"
      : "";
  // 단건 「1주당 취득가액」 안내 — 분할 lot 카드(`AcquisitionLotCard.tsx`)와 같은 원인별 문구
  const perShareAcqHint =
    singleCause === "inheritance"
      ? "상속개시일 「상속세 및 증여세법」 §60~66 평가가액 (원) — 소득세법 시행령 §163⑨"
      : singleCause === "gift" || singleCause === "carryover_gift"
        ? `증여일 「상속세 및 증여세법」 §60~66 평가가액 (원) — 소득세법 시행령 §163⑨${taxedGiftHint}`
        : singleCause === "rights_issue"
          ? "1주당 신주 발행가액 — 납입한 인수가액 (원)"
          : singleCause === "bonus_taxed"
            ? "1주당 액면가액 — 의제배당으로 과세된 금액 (원) · 소득세법 시행령 §27①1호 가목"
            : singleCause === "merger_split"
              ? MERGER_SPLIT_PER_SHARE_HINT
              : "실제 취득가액 (원)";
  const totalAcqHint =
    singleCause === "inheritance"
      ? "상속개시일 「상속세 및 증여세법」 §60~66 평가가액 합계 (원) — 소득세법 시행령 §163⑨"
      : singleCause === "gift" || singleCause === "carryover_gift"
        ? `증여일 「상속세 및 증여세법」 §60~66 평가가액 합계 (원) — 소득세법 시행령 §163⑨${taxedGiftHint}`
        : singleCause === "rights_issue"
          ? "납입한 신주 인수대금 합계 (원)"
          : singleCause === "bonus_taxed"
            ? "무상주 액면가액 합계 — 의제배당으로 과세된 금액 (원) · 소득세법 시행령 §27①1호 가목"
            : "계약서·거래내역 등에 기재된 총 취득대금 (원)";

  // 취득가액 total 모드의 같은 미리보기 — **같은 헬퍼**를 쓴다(산식 복제 금지)
  const reversedAcqPerShare = useMemo(
    () => reversePerShare(form.acquisitionTotalPrice, form.shareCount),
    [form.acquisitionTotalPrice, form.shareCount],
  );

  return (
    <div className="space-y-3">
      {/* 분할로 취득한 주식(영 §163①5호) — 토글은 영향받는 입력 방식·단가 칸 직전. 켜지면 아래 입력 방식·단가·합계 칸은 숨긴다(엔진이 입력 6필드에서 산출) */}
      <SplitAcquisitionCostCard form={form} onChange={onChange} />
      {/* 서브 입력 방식 (per_share / lots) */}
      {!splitAcqOn && (
        <FieldCard label="입력 방식">
          <RadioCardGroup
            name="acquisitionActualInputMode"
            value={acquisitionActualInputMode}
            onChange={(v) => {
              const mode = v as "per_share" | "lots" | "total";
              if (mode === "lots" && form.acquisitionLots.length === 0) {
                // 첫 매수 행에 1단계 값을 옮긴다 — useEffect 미러링 금지, onChange 내 cross-field
                onChange({
                  acquisitionActualInputMode: mode,
                  acquisitionLots: [seedAcquisitionLotFromSingle(form)],
                });
              } else {
                onChange({ acquisitionActualInputMode: mode });
              }
            }}
            tone="amber"
            layout="inline"
            options={[
              {
                value: "total",
                label: "합계 직접 입력",
                description: "취득가액 총액을 원 단위로 직접 입력 (§97① 실지거래가액)",
              },
              {
                value: "per_share",
                label: "1주당 단가",
                description: "1주당 취득가액 × 양도 주식수",
              },
              {
                value: "lots",
                label: "일자별 다건",
                description: "여러 시점 분할 매수 건별 입력 (§97① 실지거래가액)",
              },
            ]}
          />
        </FieldCard>
      )}

      {!splitAcqOn && acquisitionActualInputMode === "per_share" && (
        <CurrencyInput
          label={bonusTaxed ? "1주당 액면가액" : "1주당 취득가액"}
          required
          hint={perShareAcqHint}
          value={form.perShareAcquisitionPrice}
          onChange={(v) => onChange({ perShareAcquisitionPrice: v })}
        />
      )}

      {!splitAcqOn && acquisitionActualInputMode === "total" && (
        <>
          <CurrencyInput
            label={bonusTaxed ? "액면가액 합계" : "취득가액 합계"}
            required
            hint={totalAcqHint}
            value={form.acquisitionTotalPrice}
            onChange={(v) => onChange({ acquisitionTotalPrice: v })}
          />
          {reversedAcqPerShare && (
            <ReversePerShareNote info={reversedAcqPerShare} tone="amber" />
          )}
        </>
      )}

      {acquisitionActualInputMode === "lots" && (
        <>
          {transferActualInputMode === "total" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs text-amber-700 dark:text-amber-300 dark:bg-amber-950/40">
              <p className="font-medium mb-1">⚠️ 양도가액 합계 + 취득 다건 조합 안내</p>
              <p>
                양도가액을 합계로 입력하고 취득가액을 다건으로 입력하면 양도 1주당 단가를{" "}
                <strong>합계를 양도 주식수로 나눈 값(원 단위 반올림)</strong>으로 역산합니다.
                합계가 양도 주식수로 정확히 나누어 떨어지지 않으면 결과 양도가액에 ±(양도주식수−1)원 잔돈 오차가 발생할 수 있습니다.
              </p>
            </div>
          )}
          <SingleCauseUnusedInLotsNotice form={form} onChange={onChange} />
          <AcquisitionLotsMatrix
            lots={form.acquisitionLots}
            onChange={(lots) => onChange({ acquisitionLots: lots })}
            costAllocationMethod={form.costAllocationMethod}
            onCostMethodChange={(method) =>
              onChange({ costAllocationMethod: method })
            }
            specificMatchings={form.specificMatchings}
            onMatchingsChange={(matchings) =>
              onChange({ specificMatchings: matchings })
            }
            transferShareCount={parseInt(form.shareCount || "0", 10)}
            form={form}
          />
          {/* lots-only — 매트릭스 아래: 취득일을 입력하는 동안 카드가 위에 생겨 입력 위치가 밀리지 않게 한다 */}
          <PreDeemedLotsClause1Card form={form} onChange={onChange} />
        </>
      )}
    </div>
  );
}
