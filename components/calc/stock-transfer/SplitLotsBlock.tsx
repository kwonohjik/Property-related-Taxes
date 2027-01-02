"use client";

/**
 * SplitLotsBlock — 분할 매수·분할 양도 입력 블록 (Plan v2.2 / UI design v1.2)
 *
 * Step 1 섹션 3에 노출. lotsMode === "split" 활성 시 표시.
 * 매수 lot 행렬 + 매도 lot 행렬 + 산정방법 RadioCardGroup(3종) + (specific) 매칭 행렬 + 합계 미리보기.
 *
 * 정책:
 *  - useEffect → store 미러링 금지 (onChange wrapper에서 cascade 직접 처리)
 *  - 자동 안분 fallback 금지 (lot 빈 행은 사용자 명시 입력 강제)
 *  - lot 삭제 시 specificMatchings cascade 자동 제거
 */

import { useMemo } from "react";
import { checkHeldSharesForm } from "@/lib/calc/stock-held-shares-check";
import { nanoid } from "nanoid";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { suggestPriorYearEndDateFromLots } from "@/lib/tax-engine/stock-transfer/major-shareholder-judgment-date";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createEmptyAcquisitionLot,
  type StockTransferFormData,
  type AcquisitionLotForm,
  type TransferLotForm,
  type SpecificMatchingForm,
} from "@/lib/stores/calc-wizard-stock-store";

interface SplitLotsBlockProps {
  /** 전체 폼 — 상속 lot의 §97의2④ 가업상속 칸이 시장·취득방식·매도일 맥락을 읽는다(분할 슬라이스만으로는 부족) */
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

// ACQ_CAUSE_LABEL·매수 lot 카드는 `AcquisitionLotCard`가 단일 소스다 (기존 import 경로 유지용 재export).
export { ACQ_CAUSE_LABEL } from "@/components/calc/stock-transfer/AcquisitionLotCard";
import { AcquisitionLotCard } from "@/components/calc/stock-transfer/AcquisitionLotCard";
import { isSplitAcqLotOn, splitAcqPerShareFromFields } from "@/lib/calc/stock-split-acquisition-form";

const COST_METHOD_HINT: Record<NonNullable<StockTransferFormData["costAllocationMethod"]>, string> = {
  specific: "매도 건 옆에서 어떤 매수 건에서 차감할지 명시 입력하세요 (납세자 입증 가능 시)",
  fifo: "매수 건이 매수일 오름차순으로 자동 정렬되어 매칭됩니다 (선입선출법)",
  moving_avg: "매도 시점까지의 취득분으로 평균단가를 다시 계산합니다 (이동평균법). 보유기간은 선입선출법 기준",
};

export function SplitLotsBlock({ form, onChange }: SplitLotsBlockProps) {
  // ── 합계 미리보기 ──
  const summary = useMemo(() => {
    const totalAcq = form.acquisitionLots.reduce((s, l) => s + parseDecimal(l.shareCount), 0);
    const totalTrn = form.transferLots.reduce((s, l) => s + parseDecimal(l.shareCount), 0);
    let weightedAvg: number | null = null;
    if (form.costAllocationMethod === "moving_avg" && totalAcq > 0) {
      // 분할 취득(영 §163①5호) lot의 단가는 폼 단가 칸이 아니라 입력 6필드 산출값이다 — 미리보기·⑧과 같은 술어
      const totalCost = form.acquisitionLots.reduce((s, l) => {
        const perShare = isSplitAcqLotOn(form, l) ? (splitAcqPerShareFromFields(l) ?? 0) : parseAmount(l.perShareAcquisitionPrice);
        return s + parseDecimal(l.shareCount) * perShare;
      }, 0);
      weightedAvg = Math.floor(totalCost / totalAcq);
    }
    // 자본조정이 있으면 증자분까지 파는 것이 정상 — ⑧과 같은 날짜별 보유 수량으로 본다(매수 합계·평균단가는 조정 전 값)
    const held = (form.capitalAdjustments || []).length > 0 ? checkHeldSharesForm(form) : undefined;
    return {
      totalAcq,
      totalTrn,
      remaining: totalAcq - totalTrn,
      excess: held ? held.shortfalls.length + held.overAllocations.length > 0 : totalTrn > totalAcq,
      capitalAdjusted: held !== undefined,
      weightedAvg: held ? null : weightedAvg,
    };
  }, [form]);

  // ── 매수 lot 추가/수정/삭제 ──
  const addAcquisitionLot = () => {
    onChange({ acquisitionLots: [...form.acquisitionLots, createEmptyAcquisitionLot()] });
  };
  const updateAcquisitionLot = (idx: number, patch: Partial<AcquisitionLotForm>) => {
    const next = form.acquisitionLots.map((l, i) => (i === idx ? { ...l, ...patch } : l));
    onChange({ acquisitionLots: next });
  };
  const deleteAcquisitionLot = (idx: number) => {
    const deletedLot = form.acquisitionLots[idx];
    const next = form.acquisitionLots.filter((_, i) => i !== idx);
    // cascade: specificMatchings에서 이 lot 참조 제거
    const cascadedMatchings = form.specificMatchings.filter(
      (m) => m.acquisitionLotId !== deletedLot.id,
    );
    const cascadeCount = form.specificMatchings.length - cascadedMatchings.length;
    onChange({
      acquisitionLots: next,
      specificMatchings: cascadedMatchings,
    });
    if (cascadeCount > 0) {
      console.info(`매수 lot 삭제로 매칭 ${cascadeCount}건 함께 제거됨`);
    }
  };

  // ── 매도 lot 추가/수정/삭제 ──
  const addTransferLot = () => {
    const newLot: TransferLotForm = {
      id: nanoid(),
      transferDate: "",
      shareCount: "",
      perShareTransferPrice: "",
    };
    onChange({ transferLots: [...form.transferLots, newLot] });
  };
  const updateTransferLot = (idx: number, patch: Partial<TransferLotForm>) => {
    // 양도일이 바뀌면 그 매도 건의 양도 당시 기준시가(① 환산 분모 — 양도일 이전 1개월 종가평균)는 무효다.
    // 폼 전역 양도일 변경 시 `transferDatePriceAvg1Month` 를 지우는 것과 같은 규약(Step1) — onChange patch 동승.
    const dateChanged = patch.transferDate !== undefined && patch.transferDate !== form.transferLots[idx]?.transferDate;
    const next = form.transferLots.map((l, i) =>
      i === idx ? { ...l, ...patch, ...(dateChanged ? { transferStdPricePerShare: "" } : {}) } : l,
    );
    // 대주주 판정 기준일 제안 — split 모드는 폼-전역 transferDate가 비고 lot별 양도일만 있다.
    // 미입력일 때만 제안하고 사용자 입력은 덮어쓰지 않는다(onChange patch 동승 — useEffect 미러링 금지).
    const suggested = form.priorYearEndDate ? "" : suggestPriorYearEndDateFromLots(next);
    onChange({
      transferLots: next,
      ...(suggested ? { priorYearEndDate: suggested } : {}),
    });
  };
  const deleteTransferLot = (idx: number) => {
    const deletedLot = form.transferLots[idx];
    const next = form.transferLots.filter((_, i) => i !== idx);
    const cascadedMatchings = form.specificMatchings.filter(
      (m) => m.transferLotId !== deletedLot.id,
    );
    onChange({
      transferLots: next,
      specificMatchings: cascadedMatchings,
    });
  };

  // ── specific 매칭 ──
  const addMatching = () => {
    const newM: SpecificMatchingForm = {
      transferLotId: form.transferLots[0]?.id ?? "",
      acquisitionLotId: form.acquisitionLots[0]?.id ?? "",
      shareCount: "",
    };
    onChange({ specificMatchings: [...form.specificMatchings, newM] });
  };
  const updateMatching = (idx: number, patch: Partial<SpecificMatchingForm>) => {
    const next = form.specificMatchings.map((m, i) => (i === idx ? { ...m, ...patch } : m));
    onChange({ specificMatchings: next });
  };
  const deleteMatching = (idx: number) => {
    onChange({ specificMatchings: form.specificMatchings.filter((_, i) => i !== idx) });
  };

  // 날짜를 함께 적는다 — 매도일 뒤에 산 매수 건은 배정할 수 없다(⑧)
  const lotLabel = (kind: "매도" | "매수", idx: number, date: string | undefined) =>
    idx < 0 ? "목록에 없음 — 다시 선택" : `${kind} #${idx + 1}${date ? ` · ${date}` : ""}`;
  const trnLotLabel = (id: string) => {
    const idx = form.transferLots.findIndex((l) => l.id === id);
    return lotLabel("매도", idx, form.transferLots[idx]?.transferDate);
  };
  const acqLotLabel = (id: string) => {
    const idx = form.acquisitionLots.findIndex((l) => l.id === id);
    return lotLabel("매수", idx, form.acquisitionLots[idx]?.acquisitionDate);
  };

  return (
    <div className="space-y-6">
      {/* ⓐ 매수 lot 행렬 */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-3 dark:bg-amber-950/40">
        <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-200">ⓐ 매수 건 (취득 정보)</h3>
        {form.acquisitionLots.length === 0 ? (
          <p className="text-xs text-amber-700 bg-amber-100/60 rounded p-3 dark:text-amber-300 dark:bg-amber-900/40">
            매수 행 추가부터 시작하세요. 동일 종목을 여러 차례 매수한 경우 건별로 입력하세요.
          </p>
        ) : (
          form.acquisitionLots.map((lot, idx) => (
            <AcquisitionLotCard
              key={lot.id}
              lot={lot}
              idx={idx}
              onUpdate={(patch) => updateAcquisitionLot(idx, patch)}
              onDelete={() => deleteAcquisitionLot(idx)}
              radioNamePrefix="lotDonorRelation"
              fbForm={form}
            />
          ))
        )}
        <Button type="button" variant="outline" size="sm" onClick={addAcquisitionLot}>
          + 매수 행 추가
        </Button>
      </div>

      {/* ⓑ 매도 lot 행렬 */}
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:bg-emerald-950/40">
        <h3 className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">ⓑ 매도 건 (양도 정보)</h3>
        {form.transferLots.length === 0 ? (
          <p className="text-xs text-emerald-700 bg-emerald-100/60 rounded p-3 dark:text-emerald-300 dark:bg-emerald-900/40">
            매도 행 추가부터 시작하세요. 분할 양도인 경우 건별로 입력하세요.
          </p>
        ) : (
          form.transferLots.map((lot, idx) => (
            <div key={lot.id} className="rounded border border-emerald-300 bg-white dark:bg-gray-900 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">매도 #{idx + 1}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteTransferLot(idx)}
                  className="text-red-700 hover:text-red-800 dark:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {/* 매수 건(`AcquisitionLotCard`)과 같은 2열 — 3열이면 FieldCard 라벨 칸 때문에 양도일 입력이 잘린다 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <FieldCard label="양도일">
                  <DateInput
                    value={lot.transferDate}
                    onChange={(v) => updateTransferLot(idx, { transferDate: v })}
                  />
                </FieldCard>
                <FieldCard label="주식수">
                  <DecimalInput
                    value={lot.shareCount}
                    onChange={(v) => updateTransferLot(idx, { shareCount: v })}
                    thousandSeparator
                  />
                </FieldCard>
                <CurrencyInput
                  label="1주당 단가"
                  hint="1주당 양도가액 (원)"
                  value={lot.perShareTransferPrice}
                  onChange={(v) => updateTransferLot(idx, { perShareTransferPrice: v })}
                />
              </div>
            </div>
          ))
        )}
        <Button type="button" variant="outline" size="sm" onClick={addTransferLot}>
          + 매도 행 추가
        </Button>
      </div>

      {/* ⓒ 합계 미리보기 */}
      <div className={`rounded-lg border p-3 text-sm ${summary.excess ? "border-red-300 bg-red-50/60 text-red-800 dark:text-red-200 dark:bg-red-950/40" : "border-sky-200 bg-sky-50/40 text-sky-900 dark:text-sky-200 dark:bg-sky-950/40"}`}>
        <p>
          총 매수 <strong>{summary.totalAcq.toLocaleString("ko-KR")}주</strong>
          {summary.capitalAdjusted && " (자본조정 반영 전)"} / 총 매도{" "}
          <strong>{summary.totalTrn.toLocaleString("ko-KR")}주</strong>
          {!summary.capitalAdjusted && (
            <>
              {" "}/ 잔량 <strong>{summary.remaining.toLocaleString("ko-KR")}주</strong>
            </>
          )}{" "}
          {!summary.excess
            ? "✓"
            : summary.capitalAdjusted
              ? "⚠️ 매도 > 그 시점 보유 수량 (자본조정 반영)"
              : "⚠️ 매도 > 매수 (FIFO 매칭 불가)"}
        </p>
        {summary.weightedAvg !== null && (
          <p className="text-xs mt-1 text-sky-700 dark:text-sky-300">
            참고용 평균단가: <strong>{summary.weightedAvg.toLocaleString("ko-KR")}</strong>{" "}
            — 실제 이동평균은 매도 순서·시점에 따라 달라질 수 있습니다 (정확한 값은 계산 결과 참조)
          </p>
        )}
      </div>

      {/* ⓓ 산정방법 */}
      <div className="space-y-2">
        <RadioCardGroup
          name="costAllocationMethod"
          value={form.costAllocationMethod}
          options={[
            { value: "specific", label: "개별법", description: "매도 건과 매수 건을 사용자가 명시 매칭" },
            { value: "fifo", label: "선입선출법", description: "먼저 매수한 건부터 양도 (자동 매칭)" },
            { value: "moving_avg", label: "이동평균법", description: "매도 시점까지 취득분으로 평균단가 재계산" },
          ]}
          layout="inline"
          tone="violet"
          onChange={(v) => onChange({ costAllocationMethod: v })}
        />
        <p className="text-xs text-violet-700 bg-violet-50/40 rounded p-2 dark:text-violet-300 dark:bg-violet-950/40">
          {COST_METHOD_HINT[form.costAllocationMethod]}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          ⓘ 산정방법은 납세자 입증책임 — 세법 명문 부재 (KoreanLaw 사전 검증 2026-05-18)
        </p>
      </div>

      {/* ⓔ specific 매칭 행렬 */}
      {form.costAllocationMethod === "specific" && (
        <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/40 p-4 space-y-3 dark:bg-fuchsia-950/40">
          <h3 className="text-sm font-semibold text-fuchsia-800 dark:text-fuchsia-200">ⓔ 개별법 매칭</h3>
          {form.specificMatchings.length === 0 ? (
            <p className="text-xs text-fuchsia-700 dark:text-fuchsia-300">매칭 추가부터 시작하세요.</p>
          ) : (
            form.specificMatchings.map((m, idx) => (
              <div key={idx} className="rounded border border-fuchsia-300 bg-white dark:bg-gray-900 p-2 grid grid-cols-1 md:grid-cols-2 gap-2 items-end">
                <FieldCard label="매도 건">
                  <Select
                    value={m.transferLotId}
                    onValueChange={(v) => v && updateMatching(idx, { transferLotId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue>{trnLotLabel(m.transferLotId)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {form.transferLots.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {trnLotLabel(t.id)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FieldCard>
                <FieldCard label="매수 건">
                  <Select
                    value={m.acquisitionLotId}
                    onValueChange={(v) => v && updateMatching(idx, { acquisitionLotId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue>{acqLotLabel(m.acquisitionLotId)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {form.acquisitionLots.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {acqLotLabel(a.id)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FieldCard>
                <FieldCard label="매칭 주식수" hint="그 매도 시점의 주식수(그때까지의 증자·감자 반영)">
                  <DecimalInput
                    value={m.shareCount}
                    onChange={(v) => updateMatching(idx, { shareCount: v })}
                    thousandSeparator
                  />
                </FieldCard>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteMatching(idx)}
                  className="justify-self-end text-red-700 dark:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addMatching}
            disabled={form.transferLots.length === 0 || form.acquisitionLots.length === 0}
          >
            + 매칭 추가
          </Button>
        </div>
      )}
    </div>
  );
}
