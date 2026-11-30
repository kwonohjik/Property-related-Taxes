"use client";

/**
 * CommercialStdPriceLookupModal의 표시·순수 헬퍼 — 800줄 정책으로 모달 본체에서 분리했다(동작 무변경, 리뷰 2026-11 G-12 (b)).
 * `StatusBox`(조회 상태 안내) · `areaSource`(면적 출처 시점) · `hasAreaValue` · `unitLabel` · `fcCode` · `handleListKeyDown`.
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type {
  CommercialStdPriceResponse,
  CommercialStdPriceUnitEntry,
} from "@/app/api/address/commercial-standard-price/route";

/** 조회 시점 1개 — 기준일과 확정 고시일자. */
export interface TimePoint {
  id: "firstOrAcq" | "transfer";
  label: string;
  refDate: string;
  noticeDate: string | null;
  /** 영 §164⑥ 「최초로 고시한」 시점 — 기준일 2005-01-01이 아니라 그 자산의 첫 고시일로 해석한다. */
  first?: boolean;
}

export function StatusBox({
  loading,
  error,
  res,
  points,
}: {
  loading: boolean;
  error: string | null;
  res: CommercialStdPriceResponse | null;
  points: TimePoint[];
}) {
  let message: string | null = null;
  let tone: "rose" | "amber" | "sky" = "sky";

  if (loading) message = "조회 중…";
  else if (error) {
    message = error;
    tone = "rose";
  } else if (res) {
    if (res.parcelReason === "unjoinable_parcel") {
      message = "이 지번은 고시 자료 형식상 자동조회할 수 없습니다 — 수기 입력하세요";
      tone = "amber";
    } else if (res.parcelReason === "invalid_pnu") {
      message = "소재지를 다시 선택해 주세요";
      tone = "rose";
    } else if (res.parcelReason === "data_unavailable") {
      message = res.error ?? "기준시가 데이터가 준비되지 않았습니다";
      tone = "amber";
    } else if (res.units.length === 0) {
      const statuses = points.map((p) => (p.noticeDate ? res.dateStatus[p.noticeDate] : "no_notice"));
      message = statuses.every((s) => s === "no_notice" || s === undefined)
        ? "미고시 물건입니다 — 수기 입력하세요"
        : statuses.some((s) => s === "partial_data")
          ? "해당 연도 자료가 아직 확보되지 않았습니다"
          : statuses.some((s) => s === "partition_missing")
            ? "해당 연도 자료가 준비되지 않았습니다"
            : "미고시 물건입니다 — 수기 입력하세요";
      tone = "amber";
    }
  }

  if (!message) return null;
  return (
    <ToneCard tone={tone}>
      <p className="text-xs" data-testid="cb-stdprice-status">
        {message}
      </p>
    </ToneCard>
  );
}

/** 면적 출처 — 양도시 고시분 우선(환산 분모가 양도시 호별총액이므로). 없으면 다른 시점. */
export function areaSource(
  u: CommercialStdPriceUnitEntry,
  points: readonly TimePoint[],
): { ea: number; sa: number } | null {
  const ordered = [...points].sort((a, b) => (a.id === "transfer" ? -1 : b.id === "transfer" ? 1 : 0));
  for (const p of ordered) {
    const price = p.noticeDate ? u.prices[p.noticeDate] : null;
    if (price) return { ea: price.ea, sa: price.sa };
  }
  return null;
}

export function hasAreaValue(asset: AssetForm): boolean {
  return !!(asset.cbExclusiveArea?.trim() || asset.cbSharedArea?.trim());
}

export function unitLabel(u: CommercialStdPriceUnitEntry): string {
  return `${u.buildingName || "건물명 없음"} ${u.dong || ""} ${u.floorClass} ${u.floor}층 ${u.ho}호`.replace(
    /\s+/g,
    " ",
  );
}

export function fcCode(label: "지하" | "지상" | "옥탑"): 1 | 4 | 5 {
  return label === "지하" ? 1 : label === "옥탑" ? 5 : 4;
}

/** 목록 키보드 이동 — ↑↓로 선택 이동(Enter/Space는 button 기본 동작이 처리). */
export function handleListKeyDown(
  e: React.KeyboardEvent,
  visible: readonly CommercialStdPriceUnitEntry[],
  selectedKey: string | null,
  setSelectedKey: (k: string) => void,
) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  if (visible.length === 0) return;
  const idx = visible.findIndex((u) => u.key === selectedKey);
  const next =
    e.key === "ArrowDown"
      ? Math.min(visible.length - 1, idx + 1)
      : Math.max(0, (idx === -1 ? 0 : idx) - 1);
  const target = visible[next];
  if (!target) return;
  setSelectedKey(target.key);
  const el = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
    `[data-testid="cb-stdprice-unit-${fcCode(target.floorClass)}__${target.floor}__${target.ho}"]`,
  );
  el?.focus();
}
