"use client";

/** 합계 입력의 1주당 역산 미리보기 — `Step2`(양도가액)와 `AcquisitionActualSingleSection`(취득가액)이 함께 쓴다 */

import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

/**
 * 합계 ÷ 주식수 **역산 미리보기** (표시 전용 — store 미러링 금지).
 *
 * 양도가액·취득가액 두 축이 **같은 산식**을 쓴다. 복제하면 한쪽만 고쳐져 조용히 어긋난다.
 * `isExact`는 잔돈이 0일 때만 참이고, 떨어지지 않아도 **총액이 정본**이라 계산에는 영향이 없다.
 */
export function reversePerShare(
  totalStr: string,
  countStr: string,
): { perShare: number; isExact: boolean; total: number; count: number } | null {
  const total = parseAmount(totalStr);
  const count = parseInt(countStr || "0", 10);
  if (total <= 0 || count <= 0) return null;
  return { perShare: total / count, isExact: total % count === 0, total, count };
}

export function ReversePerShareNote({
  info,
  tone,
}: {
  info: NonNullable<ReturnType<typeof reversePerShare>>;
  tone: "emerald" | "amber";
}) {
  const ok =
    tone === "emerald"
      ? "border-emerald-200 bg-emerald-50/60 text-emerald-700 dark:text-emerald-300 dark:bg-emerald-950/40"
      : "border-amber-200 bg-amber-50/60 text-amber-700 dark:text-amber-300 dark:bg-amber-950/40";
  return info.isExact ? (
    <div className={`rounded border px-3 py-2 text-sm ${ok}`}>
      참고: 1주당 단가 = <strong>{info.perShare.toLocaleString("ko-KR")}</strong>{" "}
      (<Frac top={info.total.toLocaleString("ko-KR")} bottom={`${info.count.toLocaleString("ko-KR")}주`} />)
    </div>
  ) : (
    <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/20 px-3 py-2 text-sm text-slate-600 dark:text-slate-400">
      참고: 1주당 단가 = <strong>{info.perShare.toFixed(4)}</strong>{" "}
      (<Frac top={info.total.toLocaleString("ko-KR")} bottom={`${info.count.toLocaleString("ko-KR")}주`} />) — 정확히
      떨어지지 않음.
      총액 그대로 사용합니다.
    </div>
  );
}
