"use client";

/**
 * OtherUnlistedHoldingSection — 다른 비상장법인 주식 보유 평가 (상증령 §54③·평가준칙 §60②)
 *
 * - 10% 이하: 시가 우선 → 이동평균법 취득가액 (§54③)
 * - 10% 초과: Max(장부가액, 보충적평가가액). 상호출자 시 다원일차연립방정식 (준칙 §60②)
 *
 * 10% 초과 + 상호출자(상대 법인 정보 입력) 행만 평가액(Max(장부,보충적)) − 장부 차액이 ②평가차액에 자동 주입됨
 *   (C2 자산반영 — orchestrator · selectCrossHoldingInjectionTargets). 10% 초과 비상호출자는 직접 산정(amber 안내).
 * 10% 이하 행의 평가액(시가·이동평균법 취득가액)은 자동 반영하지 않는다(엔진은 참고용 메타만 — U-28 결정 (가)).
 *   행 아래 고지 + 엔진 evaluateOtherUnlistedHolding으로 계산한 행별 평가액을 보이고, 사용자가 5번 평가차액 표에
 *   이 주식과 연결한 자산 행으로 (평가액 − 장부가액)을 넣는다.
 *
 * Design: docs/02-design/features/inheritance-unlisted-stock-cross-holding.ui.design.md
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type {
  OtherUnlistedHolding,
  OtherUnlistedCounterparty,
} from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { isWithinTenPercentThreshold } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { isOverTenPercentHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { holdingShareCountConflict } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { evaluateOtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { VALUATION } from "@/lib/tax-engine/legal-codes";

const MAX_ROWS = 20;

function newRowId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `oh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeNewHolding(): OtherUnlistedHolding {
  return { rowId: newRowId(), issuerCorpName: "", holdingShares: 0, totalShares: 0 };
}

function makeNewCounterparty(): OtherUnlistedCounterparty {
  return {
    netAssetExStock: 0,
    totalLiabilities: 0,
    issuedShares: 0,
    netIncomePerShare: 0,
    isRealEstateHeavy: false,
    netAssetOnly: false,
    crossHeldOfTarget: 0,
  };
}

export interface OtherUnlistedHoldingSectionProps {
  holdings: OtherUnlistedHolding[] | undefined;
  onChange: (next: OtherUnlistedHolding[] | undefined) => void;
  sectionNum?: number;
}

export function OtherUnlistedHoldingSection({
  holdings,
  onChange,
  sectionNum,
}: OtherUnlistedHoldingSectionProps) {
  const rows = holdings ?? [];
  const enabled = rows.length > 0;

  const setRow = (idx: number, patch: Partial<OtherUnlistedHolding>) => {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };
  const setCounterparty = (idx: number, patch: Partial<OtherUnlistedCounterparty>) => {
    const cur = rows[idx].counterparty ?? makeNewCounterparty();
    setRow(idx, { counterparty: { ...cur, ...patch } });
  };
  const addRow = () => {
    if (rows.length >= MAX_ROWS) return;
    onChange([...rows, makeNewHolding()]);
  };
  const removeRow = (idx: number) => {
    const next = rows.filter((_, i) => i !== idx);
    onChange(next.length > 0 ? next : undefined);
  };

  // 비율·10% 초과 판정은 엔진 술어 그대로(분모 무효 = 비율 없음 · 초과 아님 — 주입 대상 술어와 같은 판정)
  const ratio = (h: OtherUnlistedHolding): number | null => {
    const t = isWithinTenPercentThreshold(h.holdingShares, h.totalShares, h.treasuryShares ?? 0);
    return t.effectiveDenominator > 0 ? t.ratio : null;
  };

  return (
    <ToneCard
      tone="emerald"
      sectionNum={sectionNum}
      title="다른 비상장법인 주식 보유 (§54③ · 상호출자 평가준칙 §60②)"
      titleExtra={
        enabled && (
          <button
            type="button"
            onClick={addRow}
            disabled={rows.length >= MAX_ROWS}
            className="ml-auto rounded-md bg-emerald-700 px-2 py-1 text-caption font-semibold text-white disabled:opacity-40"
          >
            + 보유 추가
          </button>
        )
      }
    >

      {!enabled && (
        <button
          type="button"
          onClick={addRow}
          className="w-full rounded-md border border-dashed border-emerald-300 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100/50 dark:text-emerald-300"
        >
          + 다른 비상장법인 주식 보유 추가
        </button>
      )}

      {rows.map((h, idx) => {
        const r = ratio(h);
        const over10 = isOverTenPercentHolding(h);
        // 주식수 모순(⑧·⑫가 막는 것과 같은 술어) — 상태 칸이 고칠 칸을 가리킨다
        const conflict = holdingShareCountConflict(h);
        const hasCounterparty = !!h.counterparty;
        // U-28 — 10% 이하 행 평가액: 엔진과 같은 함수(단일 소스) · 표시 파생
        const within = !over10 ? evaluateOtherUnlistedHolding(h) : null;
        return (
          <div
            key={h.rowId}
            className="rounded-md border border-emerald-200 bg-white/70 dark:bg-white/5 p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={h.issuerCorpName}
                onChange={(e) => setRow(idx, { issuerCorpName: e.target.value })}
                placeholder="발행법인명"
                className="flex-1 rounded border border-emerald-200 px-2 py-1 text-sm"
              />
              <button
                type="button"
                onClick={() => removeRow(idx)}
                className="rounded px-1.5 py-1 text-caption text-rose-700 hover:bg-rose-50 dark:text-rose-400"
              >
                삭제
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <LabeledNum label="보유 주식수" value={h.holdingShares} onChange={(v) => setRow(idx, { holdingShares: v })} />
              <LabeledNum label="발행주식총수" value={h.totalShares} onChange={(v) => setRow(idx, { totalShares: v })} />
              <LabeledNum label="자기주식 (분모제외)" value={h.treasuryShares ?? 0} onChange={(v) => setRow(idx, { treasuryShares: v })} />
              <div className="flex items-end pb-1 text-caption font-medium">
                {conflict === "treasury" ? (
                  <span className="text-rose-700 dark:text-rose-300">자기주식이 발행주식총수 이상</span>
                ) : conflict === "holding" ? (
                  <span className="text-rose-700 dark:text-rose-300">보유 주식수가 발행주식총수 − 자기주식보다 많음</span>
                ) : r === null ? (
                  <span className="text-muted-foreground">발행주식총수 입력 필요</span>
                ) : (
                  <span className={over10 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}>
                    보유비율 {(r * 100).toFixed(2)}% — {over10 ? "10% 초과" : "10% 이하"}
                  </span>
                )}
              </div>
            </div>

            {/* 10% 이하: 시가 / 이동평균법 취득가액 */}
            {!over10 && (
              <div className="grid grid-cols-2 gap-2 rounded bg-emerald-50/60 p-2 dark:bg-emerald-950/40">
                <LabeledNum label="시가 (있으면 우선)" value={h.marketValue ?? 0} onChange={(v) => setRow(idx, { marketValue: v || undefined })} />
                <LabeledNum label="이동평균법 취득가액" value={h.movingAverageAcquisitionValue ?? 0} onChange={(v) => setRow(idx, { movingAverageAcquisitionValue: v || undefined })} />
              </div>
            )}
            {within && (
              <ToneCard tone="sky" className="py-2">
                <div data-testid="other-holding-within10-notice" className="space-y-1 text-xs">
                  {within.appliedMethod !== "not_applicable" && (
                    <p data-testid="other-holding-within10-value" className="font-medium">
                      평가액 {within.valuatedAmount.toLocaleString("ko-KR")}원 (
                      {within.appliedMethod === "market_value" ? "시가 우선" : "이동평균법 취득가액"})
                    </p>
                  )}
                  <p>
                    이 평가액은 순자산에 자동 반영되지 않습니다 — (평가액 − 장부가액)을 5번 평가차액 표에 이 주식과 연결한 자산 행으로 넣으세요({VALUATION.UNLISTED_OTHER_HOLDING_10_OR_LESS_MANUAL_DELTA}).
                  </p>
                </div>
              </ToneCard>
            )}

            {/* 10% 초과: 장부가액 + Max(장부,보충적), 상호출자 토글 */}
            {over10 && (
              <div className="space-y-2 rounded bg-amber-50/50 p-2 dark:bg-amber-950/40">
                <LabeledNum label="장부가액" value={h.bookValue ?? 0} onChange={(v) => setRow(idx, { bookValue: v || undefined })} />
                <ToggleCard
                  tone="amber"
                  checked={hasCounterparty}
                  onCheckedChange={(c) =>
                    setRow(idx, { counterparty: c ? makeNewCounterparty() : undefined })
                  }
                  title="상호출자 (상대도 평가대상 주식 보유)"
                  description="ON 시 다원일차연립방정식. OFF는 단방향 보충적평가(장부가액과 보충적평가액 중 큰 금액)."
                >
                  {hasCounterparty && h.counterparty && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <LabeledNum label="상대 자산총액(주식제외) P" value={h.counterparty.netAssetExStock} onChange={(v) => setCounterparty(idx, { netAssetExStock: v })} />
                      <LabeledNum label="상대 부채총계 d" value={h.counterparty.totalLiabilities} onChange={(v) => setCounterparty(idx, { totalLiabilities: v })} />
                      <LabeledNum label="상대 발행주식총수 η" value={h.counterparty.issuedShares} onChange={(v) => setCounterparty(idx, { issuedShares: v })} />
                      <LabeledNum label="상대 1주당 순손익가치 ρ" value={h.counterparty.netIncomePerShare} onChange={(v) => setCounterparty(idx, { netIncomePerShare: v })} />
                      <LabeledNum label="상대가 보유한 평가대상 주식수 a" value={h.counterparty.crossHeldOfTarget} onChange={(v) => setCounterparty(idx, { crossHeldOfTarget: v })} />
                      <div className="col-span-2 flex flex-wrap gap-2 pt-1">
                        <ToggleCard
                          variant="chip"
                          tone="amber"
                          checked={h.counterparty.isRealEstateHeavy}
                          onCheckedChange={(c) => setCounterparty(idx, { isRealEstateHeavy: c })}
                          title="상대 부동산과다보유법인"
                        />
                        <ToggleCard
                          variant="chip"
                          tone="emerald"
                          checked={h.counterparty.netAssetOnly}
                          onCheckedChange={(c) => setCounterparty(idx, { netAssetOnly: c })}
                          title="상대 순자산단독평가(§54④)"
                        />
                      </div>
                    </div>
                  )}
                </ToggleCard>
                {!hasCounterparty && (
                  <p className="text-caption text-amber-700 dark:text-amber-300">
                    상호출자가 아니면 상대 보충적평가가액을 직접 산정해 시가/장부 중 큰 값으로 처리하세요.
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </ToneCard>
  );
}

function LabeledNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <CurrencyInput
      label={label}
      value={String(value || "")}
      onChange={(s) => onChange(parseAmount(s))}
      hideUnit
    />
  );
}
