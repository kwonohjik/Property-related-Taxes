"use client";

/**
 * Pre1990LandGradeLookup — 「토지등급 조회」: VWorld 토지대장 등급 이력으로 §164④ 세 칸을 채운다.
 *
 * 계획서: docs/02-design/features/pre1990-land-grade-lookup.plan.md §5.3 (Q-1 덮어쓰기 · Q-2 공시가격 조회와 별도 · Q-3 이력 표 접힘)
 *
 * - 조회 기준일 = 부모 카드의 `gradeBaseDate || acquisitionDate`(게이트와 같은 날짜 — 계획서 §9).
 * - 세 칸 + 모드를 **한 번의 patch**로 넣는다. 못 고른 칸은 `""`로 비운다 — 「등급가액 직접 입력」 값이 남으면
 *   모드가 「등급번호」로 바뀌는 순간 등급번호로 다시 읽힌다(계획서 §10 UI·엔진 검토 F-2).
 * - 응답 전에 지번·취득일이 바뀌면 그 응답은 버린다. 채운 뒤 취득일이 바뀌면 다시 조회하라고 알린다.
 */

import { useEffect, useRef, useState } from "react";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import {
  FIRST_LAND_PRICE_DATE,
  NEW_GRADE_START_DATE,
  parcelChangesAfter,
  pickPre1990Grades,
  type LandGradeRecord,
  type ParcelChangeEvent,
  type PickFailReason,
  type PickedGrade,
} from "@/lib/address/pre1990-land-grade-pick";
import { LAND_GRADE_VALUES } from "@/lib/tax-engine/data/land-grade-values";
import { sec164AcqTimePointLabel } from "@/lib/calc/transfer-163-9-base-date";
import type { Pre1990FormSlice } from "./Pre1990LandValuationInput";

type GradeKey = "pre1990Grade_current" | "pre1990Grade_prev" | "pre1990Grade_atAcq";

interface Props {
  form: Pre1990FormSlice;
  onChange: (patch: Partial<Pre1990FormSlice>) => void;
  jibun?: string;
  acquisitionDate?: string;
}

const REASON_TEXT: Record<PickFailReason, string> = {
  no_record: "그 시점 이전 등급 이력이 없습니다 — 아래 「취득당시 토지등급이 없거나…」 안내대로 정해 입력하세요.",
  old_grade_only: "그 시점 등급이 1984.7.1. 전 구등급뿐입니다(등급표가 다름) — 아래 안내(집행기준 99-164-8)대로 환산해 입력하세요.",
  out_of_range: "등급이 1~365 범위 밖입니다 — 토지대장을 확인해 입력하세요.",
  conflicting_records: "같은 날짜에 등급이 둘 이상 있어 자동으로 고르지 않았습니다 — 토지대장 확인 후 입력하세요.",
};

interface Outcome {
  acqDate: string;
  history: LandGradeRecord[];
  otherKinds: string[];
  /** ③ 기준일 뒤 분할·합병 · `null` = 토지이동 이력 조회 실패 */
  parcelChanges: ParcelChangeEvent[] | null;
  acqBaseDate: string;
  rows: { key: GradeKey; label: string; pick: PickedGrade; before: string; after: string }[];
}

export function Pre1990LandGradeLookup({ form, onChange, jibun, acquisitionDate }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const reqId = useRef(0);
  // 응답 도착 시점의 지번·취득일 — 요청 때와 다르면 그 응답은 버린다(store에 쓰지 않는 ref).
  const latestKey = useRef("");
  useEffect(() => {
    latestKey.current = `${jibun ?? ""}|${acquisitionDate ?? ""}`;
  }, [jibun, acquisitionDate]);

  const acq = acquisitionDate ?? "";
  const disabled = loading || !jibun || !acq || acq >= FIRST_LAND_PRICE_DATE;
  const acqLabel = `${sec164AcqTimePointLabel(acquisitionDate, "취득시")} 유효 등급`;

  async function handleLookup() {
    if (disabled || !jibun) return;
    const myId = ++reqId.current;
    const myKey = `${jibun}|${acq}`;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/address/land-grade?${new URLSearchParams({ jibun })}`);
      const data = await res.json().catch(() => ({}));
      if (myId !== reqId.current) return;
      if (latestKey.current !== myKey) {
        setError("조회 중 소재지나 취득일이 바뀌어 결과를 버렸습니다 — 다시 조회하세요.");
        return;
      }
      if (!res.ok) {
        setOutcome(null);
        setError(`${data?.error?.message ?? "토지등급 조회에 실패했습니다."} — 직접 입력하세요.`);
        return;
      }
      const history: LandGradeRecord[] = data.history ?? [];
      const pick = pickPre1990Grades(history, acq);
      const plan: { key: GradeKey; label: string; pick: PickedGrade }[] = [
        { key: "pre1990Grade_current", label: "1990.8.30. 현재 등급", pick: pick.current },
        { key: "pre1990Grade_prev", label: "1990.8.30. 직전 등급", pick: pick.prev },
        { key: "pre1990Grade_atAcq", label: acqLabel, pick: pick.atAcq },
      ];
      const rows = plan.map((p) => ({
        ...p,
        before: form[p.key] ?? "",
        after: p.pick.ok ? String(p.pick.grade) : "",
      }));
      onChange({
        pre1990GradeMode: "number",
        pre1990Grade_current: rows[0].after,
        pre1990Grade_prev: rows[1].after,
        pre1990Grade_atAcq: rows[2].after,
      });
      const parcelChanges: ParcelChangeEvent[] | null = Array.isArray(data.parcelChanges) ? parcelChangesAfter(data.parcelChanges, pick.acqBaseDate) : null;
      setOutcome({ acqDate: acq, history: pick.history, otherKinds: data.otherKinds ?? [], parcelChanges, acqBaseDate: pick.acqBaseDate, rows });
    } catch {
      if (myId === reqId.current) setError("네트워크 오류 — 직접 입력하세요.");
    } finally {
      if (myId === reqId.current) setLoading(false);
    }
  }

  const usedBy = new Map<string, string[]>();
  for (const r of outcome?.rows ?? []) {
    if (!r.pick.ok) continue;
    const k = `${r.pick.from.changeDate}|${r.pick.from.grade}`;
    usedBy.set(k, [...(usedBy.get(k) ?? []), r.key === "pre1990Grade_current" ? "현재" : r.key === "pre1990Grade_prev" ? "직전" : "취득시"]);
  }

  return (
    <div className="space-y-1.5" data-testid="pre1990-grade-lookup">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleLookup}
          disabled={disabled}
          className="shrink-0 px-3 py-2 rounded-md text-sm border border-border bg-background hover:bg-muted disabled:opacity-50 transition-colors"
        >
          {loading ? "조회 중…" : "토지등급 조회"}
        </button>
        <span className="text-caption text-muted-foreground">토지대장 등급 이력(VWorld)으로 아래 세 칸을 채웁니다.</span>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      {outcome && outcome.acqDate !== acq && (
        <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="pre1990-grade-lookup-stale">
          ⚠ 조회한 뒤 취득일이 바뀌었습니다 — 「토지등급 조회」를 다시 누르세요.
        </p>
      )}

      {outcome && (
        <div className="space-y-1">
          <ul className="space-y-0.5 text-xs">
            {outcome.rows.map((r) => (
              <li key={r.key} className={r.pick.ok ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}>
                {r.label}:{" "}
                {r.pick.ok ? `${r.pick.grade}등급 (${r.pick.from.changeDate} 변동분)` : `비움 — ${REASON_TEXT[r.pick.reason]}`}
                {r.before && r.before !== r.after && ` · 이전 값 ${r.before} → ${r.after || "빈칸"}`}
              </li>
            ))}
          </ul>
          {outcome.otherKinds.length > 0 && (
            <p className="text-caption text-muted-foreground">
              ※ 「토지등급」 외 구분({outcome.otherKinds.join(", ")})도 있었지만 쓰지 않았습니다 — 토지의 과세시가표준액은
              토지등급가격으로 정했습니다.
            </p>
          )}
          {outcome.parcelChanges === null ? (
            <p className="text-caption text-muted-foreground" data-testid="pre1990-grade-parcel-unknown">
              ※ 토지이동 이력을 조회하지 못해 분할·합병 여부를 확인하지 못했습니다. 취득 뒤 합병·분할된 필지면 이 이력이 취득 당시
              필지의 것이 아닐 수 있습니다 — 합병된 필지는 남은 필지의 이력만 나오고, 분할로 생긴 필지는 분할 전 이력이 빠집니다.
              취득 당시 지번(말소된 지번 포함)의 토지대장 등본과 대조하세요.
            </p>
          ) : outcome.parcelChanges.length > 0 ? (
            <div className="text-xs text-amber-700 dark:text-amber-400 space-y-0.5" data-testid="pre1990-grade-parcel-changed">
              <p>⚠ {outcome.acqBaseDate} 뒤에 이 필지가 분할·합병되어 위 등급이 취득 당시 필지의 것이 아닐 수 있습니다:</p>
              <ul className="list-disc pl-5">
                {outcome.parcelChanges.map((e) => (
                  <li key={`${e.date}|${e.reason}`}>
                    {e.date} 「{e.reason}」 —{" "}
                    {e.kind === "split_from"
                      ? "분할로 생긴 필지라 분할 전 등급 이력이 없습니다. 분할 전 필지(모번지)의 토지대장 등급을 확인하세요."
                      : "합병된 다른 필지의 등급 이력은 나오지 않습니다. 취득한 땅이 합병된 필지였다면 그 필지(말소된 지번)의 토지대장 등급을 확인하세요."}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-caption text-muted-foreground" data-testid="pre1990-grade-parcel-same">
              ※ 토지이동 이력(VWorld)상 {outcome.acqBaseDate} 뒤 이 필지가 분할로 생기거나 다른 필지와 합병된 적이 없어, 위 등급
              이력은 그때부터 같은 필지의 것입니다(일부를 떼어 낸 분할은 남은 필지의 등급 이력이 이어집니다).
            </p>
          )}
          <CollapsibleHintCard tone="slate" summary={`토지대장 등급 이력 ${outcome.history.length}건 (VWorld)`}>
            <table className="w-full text-xs" data-testid="pre1990-grade-history">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="text-left font-medium">변동일</th>
                  <th className="text-right font-medium">등급</th>
                  <th className="text-right font-medium">등급가액</th>
                  <th className="text-left font-medium pl-3">쓰임</th>
                </tr>
              </thead>
              <tbody>
                {outcome.history.map((h) => {
                  const old = h.changeDate < NEW_GRADE_START_DATE;
                  const value = old ? undefined : LAND_GRADE_VALUES[h.grade];
                  const used = usedBy.get(`${h.changeDate}|${h.grade}`);
                  return (
                    <tr key={`${h.changeDate}|${h.grade}`} className={used ? "font-semibold" : undefined}>
                      <td>{h.changeDate}</td>
                      <td className="text-right font-mono tabular-nums">{h.grade}{old && " (구등급)"}</td>
                      <td className="text-right font-mono tabular-nums">{value !== undefined ? value.toLocaleString("ko-KR") : "—"}</td>
                      <td className="pl-3">{used?.join("·") ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CollapsibleHintCard>
        </div>
      )}
    </div>
  );
}
