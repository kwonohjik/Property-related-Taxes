"use client";

/** 추정상속재산 편집 창 내용 — ① 재산별 명세 ② 합계 금액 칸(통장 불러오기 포함) ③ 계산 → 협의분할 */
import type { Heir, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  evaluatePresumedItem,
  hasPresumedAmount,
  needsVerifiedSplit,
  passbookEchoIssue,
  presumedItemIssue,
  presumedReasonLines,
} from "@/lib/tax-engine/presumed-inheritance";
import { CurrencyInput, parseAmount, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { HeirAllocationInput } from "../HeirAllocationInput";
import { PassbookFormula } from "../passbook/PassbookFormula";
import { PRESUMED_CATEGORY_META } from "./presumed-category-meta";
import { PresumedLenderSelect } from "./PresumedLenderSelect";
import { PresumedRowsSection } from "./PresumedRowsSection";
import { PresumedUseEditor } from "./PresumedUseEditor";
import { DateInput } from "@/components/ui/date-input";

export function PresumedItemEditor({
  item,
  deathDate,
  heirs,
  onUpdate,
  onOpenPassbook,
}: {
  item: PresumedInheritanceItem;
  deathDate?: string;
  heirs: Heir[];
  onUpdate: (patch: Partial<PresumedInheritanceItem>) => void;
  onOpenPassbook: () => void;
}) {
  const result = evaluatePresumedItem(item, deathDate);
  const passbookIssue = passbookEchoIssue(deathDate, [item]);
  const itemIssue = presumedItemIssue(item, deathDate);
  const hasAmount = hasPresumedAmount(result);
  const reasons = hasAmount && result.outcome !== "needs_split" ? presumedReasonLines(result) : [];
  const lumpTotal = item.amountWithin1Y + item.amountWithin2Y;
  const rowsTotal = result.amountWithin1Y + result.amountWithin2Y - lumpTotal;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{PRESUMED_CATEGORY_META[item.category].hint}</p>

      <PresumedRowsSection category={item.category} rows={item.rows ?? []} deathDate={deathDate} onChange={(rows) => onUpdate({ rows })} />

      <ToneCard tone="sky" sectionNum={2} title="합계 금액">
        <p className="text-xs text-muted-foreground">
          한 건씩 나누지 않고 기간별 합계만 넣을 때 씁니다. 위 명세와 함께 쓰면 두 금액을 더하므로 같은 금액을 두 곳에 넣지 마세요.
        </p>
        {item.category === "deposit" && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="modalLauncher" size="sm" disabled={!deathDate} onClick={onOpenPassbook} data-testid="passbook-open">
              통장 거래내역 불러오기
            </Button>
            <span className="text-xs text-muted-foreground">
              {deathDate ? "엑셀·CSV·PDF 거래내역으로 인출액을 계산합니다." : "상속개시일을 먼저 입력하세요."}
            </span>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-xs text-muted-foreground">1년 이내</label>
            <CurrencyInput
              label=""
              value={item.amountWithin1Y > 0 ? String(item.amountWithin1Y) : ""}
              onChange={(v) => onUpdate({ amountWithin1Y: parseAmount(v) })}
              placeholder="0"
              hideUnit
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">1년 초과~2년 이내</label>
            <CurrencyInput
              label=""
              value={item.amountWithin2Y > 0 ? String(item.amountWithin2Y) : ""}
              onChange={(v) => onUpdate({ amountWithin2Y: parseAmount(v) })}
              placeholder="0"
              hideUnit
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">사용처 확인 금액</label>
            <CurrencyInput
              label=""
              value={item.verifiedUseAmount > 0 ? String(item.verifiedUseAmount) : ""}
              onChange={(v) => onUpdate({ verifiedUseAmount: parseAmount(v) })}
              disabled={(item.lumpDetail?.uses?.length ?? 0) > 0}
              placeholder="0"
              hideUnit
            />
          </div>
        </div>

        {item.category === "financial_debt" && lumpTotal > 0 && (
          <div className="space-y-1">
            <div className="max-w-60">
              <PresumedLenderSelect
                value={item.lumpLender}
                label="합계 금액의 채권자 구분"
                onChange={(lumpLender) => onUpdate({ lumpLender })}
                testId="presumed-lump-lender"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              합계 금액에 두 종류의 채권자가 섞여 있으면 위 명세에 한 건씩 나누어 넣으세요.
            </p>
          </div>
        )}

        {(lumpTotal > 0 || (item.lumpDetail?.uses?.length ?? 0) > 0) && (
          <details className="rounded-md border border-border bg-background p-2" data-testid="presumed-lump-detail">
            <summary className="cursor-pointer text-xs font-medium">합계 금액의 사용처 소명 (부표 4(을) 기입)</summary>
            <div className="mt-2 space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs text-muted-foreground">
                  {item.category === "financial_debt" ? "채권자 성명(상호)" : "재산 소재지(계좌번호, 사업자번호 등)"}
                  <input
                    type="text"
                    value={item.lumpDetail?.name ?? ""}
                    onChange={(e) => onUpdate({ lumpDetail: { ...item.lumpDetail, name: e.target.value } })}
                    className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground"
                    data-testid="presumed-lump-name"
                  />
                </label>
                <div className="text-xs text-muted-foreground" data-testid="presumed-lump-date">
                  <span id="presumed-lump-date-label">{item.category === "financial_debt" ? "차입일" : "처분일(인출일)"}</span>
                  <DateInput
                    value={item.lumpDetail?.date ?? ""}
                    onChange={(date) => onUpdate({ lumpDetail: { ...item.lumpDetail, date } })}
                    aria-labelledby="presumed-lump-date-label"
                  />
                </div>
              </div>
              <PresumedUseEditor
                detail={item.lumpDetail ?? {}}
                verified={item.verifiedUseAmount}
                isDebt={item.category === "financial_debt"}
                testId="presumed-lump-uses"
                onChange={(p, v) =>
                  onUpdate({ lumpDetail: { ...item.lumpDetail, ...p }, ...(v === undefined ? {} : { verifiedUseAmount: v }) })
                }
              />
            </div>
          </details>
        )}

        {needsVerifiedSplit(item, deathDate) && (
          <ToneCard tone="amber">
            <CurrencyInput
              label="그중 1년 이내분의 사용처 확인 금액"
              value={item.verifiedUseAmountWithin1Y === undefined ? "" : String(item.verifiedUseAmountWithin1Y)}
              onChange={(v) => onUpdate({ verifiedUseAmountWithin1Y: v === "" ? undefined : parseAmount(v) })}
              required
              hideUnit
              hint="2년 이내 합계가 5억원에 못 미쳐 1년 이내 금액만 소명대상입니다. 그래서 1년 이내에 받은 돈의 사용처로 확인된 금액만 뺍니다. 없으면 0을 입력하세요."
              data-testid="presumed-verified-within-1y"
            />
          </ToneCard>
        )}

        {item.passbook && (
          <div className="rounded border border-border bg-background p-2">
            <PassbookFormula breakdown={item.passbook} />
            {passbookIssue && (
              <p role="alert" className="mt-1 text-xs text-rose-700 dark:text-rose-300" data-testid="passbook-issue">{passbookIssue}</p>
            )}
            <p className="mt-1 text-caption text-muted-foreground">
              위 금액에는 통장 인출액이 들어 있습니다. 유가증권 처분액이 따로 있으면 위 「유가증권 처분 명세」에 넣으세요. 거래내역 원본은 저장하지 않으므로 다시 계산하려면 파일을 다시 올려야 합니다.
            </p>
            <Button type="button" variant="outline" size="xs" className="mt-1" onClick={() => onUpdate({ passbook: undefined })} data-testid="passbook-clear">
              통장 산출 근거 지우고 금액만 쓰기
            </Button>
          </div>
        )}
      </ToneCard>

      {itemIssue && (
        <p role="alert" className="text-xs text-rose-700 dark:text-rose-300" data-testid="presumed-item-issue">{itemIssue}</p>
      )}

      {hasAmount && (
        <ToneCard tone="emerald" sectionNum={3} title="추정상속재산 계산">
          {(item.rows?.length ?? 0) > 0 && (
            <div className="space-y-0.5 text-xs" data-testid="presumed-period-totals">
              {lumpTotal > 0 && rowsTotal > 0 && (
                <p>합계 금액 칸 {formatKRW(lumpTotal)} + 명세 {formatKRW(rowsTotal)} = {formatKRW(lumpTotal + rowsTotal)}</p>
              )}
              <p>1년 이내 {formatKRW(result.amountWithin1Y)} · 1년 초과~2년 이내 {formatKRW(result.amountWithin2Y)}</p>
            </div>
          )}
          {result.thresholdTriggered && result.outcome !== "needs_split" && (
            <div className="text-xs px-2 py-1.5 rounded bg-white dark:bg-slate-900 border border-border space-y-0.5">
              <div>소명대상 {formatKRW(result.scrutinyAmount)} − 확인 {formatKRW(result.verifiedApplied)} = 미소명 {formatKRW(result.unverifiedAmount)}</div>
              {result.baseDeductionApplied ? (
                <div>− 기준차감 {formatKRW(result.baseDeduction)} (처분액의 20%와 2억원 중 작은 금액)</div>
              ) : (
                <div>
                  기준금액 {formatKRW(result.baseDeduction)} (처분액의 20%와 2억원 중 작은 금액) —{" "}
                  {result.unverifiedAmount < result.baseDeduction
                    ? "미소명이 기준금액에 못 미쳐 추정하지 않습니다"
                    : "2002.12.31. 이전 상속개시라 차감하지 않고 미소명 전액을 더합니다"}
                </div>
              )}
              <div className="font-semibold pt-0.5 border-t border-border">
                추정상속재산 가산 = {formatKRW(result.addedAmount)}
              </div>
            </div>
          )}
          {result.outcome === "needs_split" && <p className="text-xs">1년 이내분의 사용처 확인 금액을 입력하면 계산합니다.</p>}
          {reasons.length > 0 && (
            <div className="space-y-0.5 text-xs text-muted-foreground" data-testid="presumed-reasons">
              {reasons.map((t) => <p key={t}>{t}</p>)}
            </div>
          )}
        </ToneCard>
      )}

      {result.addedAmount > 0 && (
        <HeirAllocationInput
          allocations={item.heirAllocations}
          expectedTotal={result.addedAmount}
          heirs={heirs}
          heirsOnly
          onChange={(allocs) => onUpdate({ heirAllocations: allocs })}
        />
      )}
    </div>
  );
}
