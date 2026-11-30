"use client";

/**
 * CommercialStdPriceLookupModal — 상가·오피스텔 호별 기준시가 자동조회 런처 + 모달.
 *
 * PNU로 국세청 고시분에서 해당 필지의 호 목록을 받아 사용자가 호를 고르면
 * ㎡당 고시가·전용면적·공유면적을 **단일 배치 onChange**로 폼에 채운다.
 *
 * 배치 A(환산, `variant="estimated"`)  : 양도시 + (취득시 | 최초고시 2005) 2시점
 * 배치 B(상속 §164⑥, `variant="inheritance"`): 최초고시 2005-01-01 1시점
 *   ⚠️ 배치 B에는 `cbUnitPriceAtTransfer` 입력이 렌더되지 않으므로 채우지 않는다.
 *
 * 정책:
 *  - 시점별 독립 처리 — `prices[date] === null`이면 그 필드를 채우지 않는다(0 적용 금지).
 *  - 인접 호·유사 면적 자동 대체 금지(`feedback_no_silent_apportion_fallback`).
 *  - `useEffect → store` 미러링 금지 — "적용" 클릭 시에만 onChange.
 *  - 다중키는 **patch 하나로** 전달(`feedback_multikey_patch_stale_spread_overwrite`).
 *
 * UI 설계: docs/02-design/features/commercial-officetel-standard-price-lookup.ui.design.md
 */

import { useCallback, useMemo, useRef, useState } from "react";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { Button } from "@/components/ui/button";
import { HometaxStdPriceLink } from "@/components/calc/shared/HometaxStdPriceLink";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";
import { guessNoticeDate, pickFirstDisclosureNotice, pickNoticeDate } from "@/lib/stdprice/pick-notice-date";
import { findUnitFirstNotice, type UnitFirstNotice } from "@/lib/stdprice/find-unit-first-notice";
import { resolveCbEra } from "@/lib/calc/commercial-cb-era";
import { useCommercialStdPriceSnapshotStore } from "@/lib/stores/commercial-stdprice-snapshot-store";
import type {
  CommercialStdPriceResponse,
  CommercialStdPriceUnitEntry,
} from "@/app/api/address/commercial-standard-price/route";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  variant: "estimated" | "inheritance";
  /**
   * 축 B 둘째 이후 지분 카드 — 면적 · 양도시 고시가는 물건 단위라 자산 1 값을 쓴다(`commercial-share-object-fields.ts`).
   * 이 카드에서는 이 지분 취득 쪽 시점(취득시 · 최초고시)만 조회 · 적용한다 — 양도시 · 면적을 이 카드에 쓰면 계산에 쓰이지 않는 값이 남는다.
   */
  shareCard?: boolean;
}

/** 조회 시점 1개 — 기준일과 확정 고시일자. */
interface TimePoint {
  id: "firstOrAcq" | "transfer";
  label: string;
  refDate: string;
  noticeDate: string | null;
  /** 영 §164⑥ 「최초로 고시한」 시점 — 기준일 2005-01-01이 아니라 그 자산의 첫 고시일로 해석한다. */
  first?: boolean;
}

/** 국세청 호별 기준시가 최초 고시일 — 이 날 고시분이 있는 시군구만 최초고시가 이날이다. */
const FIRST_NOTICE_BASE = "2005-01-01";

/** 최초고시 시점 라벨 — 2005-01-01이 아니면 실제 고시일을 보인다(지방은 2023-01-01부터 고시). */
function firstPointLabel(noticeDate: string | null): string {
  if (noticeDate === null) return "최초고시";
  return noticeDate === FIRST_NOTICE_BASE ? "최초고시(2005)" : `최초고시(${noticeDate})`;
}

const RENDER_LIMIT = 200;
const SEARCH_THRESHOLD = 200;


export function CommercialStdPriceLookupModal({ asset, onChange, transferDate, variant, shareCard = false }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<CommercialStdPriceResponse | null>(null);
  const [points, setPoints] = useState<TimePoint[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [areaOverride, setAreaOverride] = useState(false);
  // 호별 첫 고시분(G-12) — 호 키 → 찾은 결과 · 못 찾음(null). 새 조회마다 비운다.
  const [firstByUnit, setFirstByUnit] = useState<Record<string, UnitFirstNotice | null>>({});
  const [findingFirst, setFindingFirst] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // 조회 세대 — 새 조회가 시작되면 올라간다. 늦게 도착한 이전 조회의 「첫 고시분 찾기」 결과를 버리는 데 쓴다.
  const lookupSeq = useRef(0);

  const snapshotKey = `cbsp-${asset.assetId}-${variant === "inheritance" ? "cbinh" : "cb"}`;
  const saveSelection = useCommercialStdPriceSnapshotStore((s) => s.saveSelection);
  const savedSelection = useCommercialStdPriceSnapshotStore((s) => s.selections[snapshotKey]);

  // 적용 cbEra — 명시 선택이 없으면 취득일에서 파생(CommercialBuildingBlock 표시와 동일).
  // 필드 2개만 넘긴다 — `asset` 전체를 참조하면 useMemo deps가 자산 전체로 넓어진다.
  const era = resolveCbEra({
    cbEra: asset.cbEra,
    acquisitionDate: asset.acquisitionDate,
  });

  /** 조회할 기준일 — 배치·`cbEra`에 따라 다르다(UI 설계 §1·§5). */
  const refPoints = useMemo<Omit<TimePoint, "noticeDate">[]>(() => {
    if (variant === "inheritance") {
      return [{ id: "firstOrAcq", label: "최초고시(2005)", refDate: FIRST_NOTICE_BASE, first: true }];
    }
    const out: Omit<TimePoint, "noticeDate">[] = [];
    if (era === "pre_disclosure") {
      out.push({ id: "firstOrAcq", label: "최초고시(2005)", refDate: FIRST_NOTICE_BASE, first: true });
    } else if (asset.acquisitionDate) {
      out.push({ id: "firstOrAcq", label: "취득시", refDate: asset.acquisitionDate });
    }
    if (transferDate && !shareCard) out.push({ id: "transfer", label: "양도시", refDate: transferDate });
    return out;
  }, [variant, era, asset.acquisitionDate, transferDate, shareCard]);

  const runLookup = useCallback(async () => {
    if (!asset.addressPnu || refPoints.length === 0) return;
    setLoading(true);
    setError(null);
    // 새 조회는 새 호 목록이다 — 옛 검색어를 들고 가면 결과가 이유 없이 비어 보인다.
    setSearch("");
    // 이전 조회의 목록·시점·선택을 응답 전에 비운다(리뷰 2026-11 G-16) — 남겨 두면 다시 연 직후
    // 「적용」이 활성이라, 시점이 바뀐 경우(예: 취득일 정정으로 취득시 → 최초고시) 옛 시점의
    // 단가가 새 칸에 들어간다. 복원은 응답 뒤 아래 `restored`가 한다.
    setRes(null);
    setPoints([]);
    setSelectedKey(null);
    setFirstByUnit({});
    setFindingFirst(false);
    lookupSeq.current += 1;
    try {
      const call = async (dates: string[]) => {
        const q = new URLSearchParams({ pnu: asset.addressPnu!, dates: dates.join(",") });
        const r = await fetch(`/api/address/commercial-standard-price?${q}`);
        return (await r.json()) as CommercialStdPriceResponse;
      };

      // 1차: 기준일 연도의 1/1(전 고시가 1/1 시행). 그 해 고시분이 없으면 응답의
      // availableDates로 직전 고시분을 다시 계산해 1회만 재조회한다(§164③).
      const guessed = refPoints.map((p) => guessNoticeDate(p.refDate)).filter((d): d is string => !!d);
      let body = await call([...new Set(guessed)]);

      // 최초고시 시점은 2005-01-01 고정이 아니라 그 시군구의 첫 고시일이다(영 §164⑥ · G-12).
      // 첫 고시일이 양도일보다 늦으면 양도 이후 고시가를 최초고시로 채우지 않는다(null).
      const resolved = refPoints.map((p) =>
        p.first
          ? pickFirstDisclosureNotice(body.availableDates, transferDate || undefined)
          : pickNoticeDate(body.availableDates, p.refDate),
      );
      const wanted = [...new Set(resolved.filter((d): d is string => !!d))];
      if (wanted.length > 0 && wanted.join(",") !== [...new Set(guessed)].join(",")) {
        body = await call(wanted);
      }

      setRes(body);
      setPoints(
        refPoints.map((p, i) => ({
          ...p,
          noticeDate: resolved[i],
          label: p.first ? firstPointLabel(resolved[i]) : p.label,
        })),
      );
      setShowAll(false);
      setAreaOverride(false);
      // 이전 선택 복원 — 같은 소재지(PNU)이고 목록에 그대로 있을 때만(임의 대체 금지).
      // 호 키는 위치가 유일하면 건물명이 빠진 `동|층구분|층|호`라 필지를 바꾸면 다른 건물의
      // 같은 층·호와 겹친다 — PNU를 함께 본다(리뷰 2026-11 G-17).
      const restored =
        savedSelection &&
        savedSelection.pnu === asset.addressPnu &&
        body.units.some((u) => u.key === savedSelection.unitKey)
          ? savedSelection.unitKey
          : null;
      setSelectedKey(restored);
    } catch (e) {
      setError(e instanceof Error ? e.message : "조회에 실패했습니다.");
      setRes(null);
    } finally {
      setLoading(false);
    }
  }, [asset.addressPnu, refPoints, savedSelection, transferDate]);

  const openModal = () => {
    setOpen(true);
    void runLookup();
  };

  const selectedRaw = res?.units.find((u) => u.key === selectedKey) ?? null;
  /** 이 호의 첫 고시분을 찾았으면 그 시점·가격을 최초고시로 쓴다(호마다 다르다 — 목록 전체 시점은 그대로). */
  const foundFirst = selectedRaw ? firstByUnit[selectedRaw.key] : undefined;
  const selected = useMemo(
    () => (selectedRaw && foundFirst ? { ...selectedRaw, prices: { ...selectedRaw.prices, [foundFirst.date]: foundFirst.price } } : selectedRaw),
    [selectedRaw, foundFirst],
  );
  /** 선택한 호 기준 시점 — 호의 첫 고시분을 찾았으면 최초고시 시점만 그 고시일로 바꾼다. */
  const viewPoints = useMemo(
    () =>
      foundFirst
        ? points.map((p) => (p.first ? { ...p, noticeDate: foundFirst.date, label: firstPointLabel(foundFirst.date) } : p))
        : points,
    [points, foundFirst],
  );
  const firstPoint = viewPoints.find((p) => p.first);
  const firstPriceMissing = !!selected && !!firstPoint?.noticeDate && !selected.prices[firstPoint.noticeDate];
  /** 이 호의 첫 고시분을 더 늦은 고시분에서 찾을 수 있는가 — 아직 안 찾았고(null=찾았으나 없음 포함), 중복 키가 아닌 호. */
  const canFindFirst =
    firstPriceMissing &&
    !!selected &&
    !selected.ambiguous &&
    !!firstPoint?.noticeDate &&
    selectedRaw !== null &&
    !(selectedRaw.key in firstByUnit) &&
    (res?.availableDates ?? []).some((d) => d > firstPoint.noticeDate!);

  const findFirst = async () => {
    if (!selectedRaw || !res || !firstPoint?.noticeDate || !asset.addressPnu) return;
    const pnu = asset.addressPnu;
    const key = selectedRaw.key;
    const seq = lookupSeq.current;
    setFindingFirst(true);
    try {
      const found = await findUnitFirstNotice({
        unit: selectedRaw,
        afterDate: firstPoint.noticeDate,
        availableDates: res.availableDates,
        fetchDates: async (dates) => {
          const q = new URLSearchParams({ pnu, dates: dates.join(",") });
          const r = await fetch(`/api/address/commercial-standard-price?${q}`);
          return (await r.json().catch(() => null)) as CommercialStdPriceResponse;
        },
      });
      if (seq === lookupSeq.current) setFirstByUnit((m) => ({ ...m, [key]: found }));
    } catch (e) {
      if (seq === lookupSeq.current) setError(e instanceof Error ? e.message : "조회에 실패했습니다.");
    } finally {
      if (seq === lookupSeq.current) setFindingFirst(false);
    }
  };

  const filtered = useMemo(() => {
    if (!res) return [];
    const q = search.trim();
    if (!q) return res.units;
    return res.units.filter(
      (u) =>
        u.buildingName.includes(q) ||
        u.ho.includes(q) ||
        u.floor.includes(q) ||
        u.dong.includes(q),
    );
  }, [res, search]);

  const visible = showAll ? filtered : filtered.slice(0, RENDER_LIMIT);

  /** 적용 — 시점별로 값이 있는 필드만, patch 하나로. */
  const apply = () => {
    if (!selected) return;
    const patch: Partial<AssetForm> = {};

    for (const p of viewPoints) {
      const price = p.noticeDate ? selected.prices[p.noticeDate] : null;
      if (!price) continue;
      if (p.id === "transfer") {
        // 배치 B에는 양도시 입력이 렌더되지 않는다 — 화면에 없는 필드를 채우지 않는다
        if (variant === "estimated") patch.cbUnitPriceAtTransfer = String(price.price);
      } else {
        patch.cbUnitPriceAtFirstOrAcq = String(price.price);
      }
    }

    const area = areaSource(selected, viewPoints);
    if (area && !shareCard && (!hasAreaValue(asset) || areaOverride)) {
      patch.cbExclusiveArea = String(area.ea);
      patch.cbSharedArea = String(area.sa);
    }

    if (Object.keys(patch).length > 0) onChange(patch);
    saveSelection(snapshotKey, { unitKey: selected.key, label: unitLabel(selected), pnu: asset.addressPnu });
    setOpen(false);
  };

  const disabledReasonText = !asset.addressPnu
    ? "소재지를 다시 선택하면 조회할 수 있습니다"
    : refPoints.length === 0
      ? "취득일·양도일을 입력하면 조회할 수 있습니다"
      : undefined;

  const area = selected ? areaSource(selected, viewPoints) : null;
  const areaConflict =
    !shareCard && !!area && hasAreaValue(asset) && (asset.cbExclusiveArea !== String(area.ea) || asset.cbSharedArea !== String(area.sa));
  const filledCount = viewPoints.filter(
    (p) => p.noticeDate && selected?.prices[p.noticeDate],
  ).length;
  /**
   * G-13 — 시점별 고시 면적. 엔진은 면적 하나를 모든 시점 호별총액에 쓰므로, 시점마다 다르면
   * 설계(C-12 · ui §7)대로 경고만 한다 — 자동 보정 금지(어느 쪽이 맞는지는 물건 변동 여부에 달렸다).
   */
  const areasByPoint = selected
    ? viewPoints.flatMap((p) => {
        const price = p.noticeDate ? selected.prices[p.noticeDate] : null;
        return price ? [{ label: p.label, ea: price.ea, sa: price.sa }] : [];
      })
    : [];
  const areaMismatch = areasByPoint.some(
    (a) => a.ea !== areasByPoint[0].ea || a.sa !== areasByPoint[0].sa,
  );
  /**
   * G-14 — 기준일 연도의 고시분이 자료에 없어 직전 고시분을 고른 시점. 전 고시가 1/1 시행이라
   * 그해 고시가 났다면 자료가 아직 갱신되지 않은 것이다(직전 고시분 적용은 새 고시 전에만 맞다).
   */
  const noticeGaps = viewPoints.filter(
    (p) => p.noticeDate !== null && p.noticeDate.slice(0, 4) < p.refDate.slice(0, 4),
  );

  /**
   * G-12 — 취득시(`post_disclosure`) 고시분에 이 호가 없거나 취득시 고시분 자체가 없을 때, §164⑥(최초고시 시점 환산) 대상일 수 있다는 안내.
   * 이 모달이 `cbEra`를 바꾸지는 않는다 — 대상 여부는 사용자가 확인해 라디오로 고른다(commercial-cb-era.ts).
   */
  const resFirstNotice = res ? pickFirstDisclosureNotice(res.availableDates) : null;
  /** 첫 고시일이 양도일보다 늦어 최초고시 시점을 못 잡은 경우 — 양도 이후 고시가는 채우지 않는다. */
  const firstAfterTransfer =
    !!res && !!transferDate && !!resFirstNotice && resFirstNotice > transferDate && points.some((p) => p.first && p.noticeDate === null);
  const acqHintPoint = variant === "estimated" && era === "post_disclosure" ? viewPoints.find((p) => p.id === "firstOrAcq" && !p.first) : undefined;
  const acqHintReason = !acqHintPoint
    ? null
    : acqHintPoint.noticeDate === null
      ? `취득일(${acqHintPoint.refDate}) 이전에 이 시군구에서 고시된 기준시가가 없습니다${resFirstNotice ? `(첫 고시 ${resFirstNotice})` : ""}.`
      : selected && !selected.ambiguous && !selected.prices[acqHintPoint.noticeDate]
        ? `취득시 고시분(${acqHintPoint.noticeDate})에 이 호가 없습니다.`
        : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <HometaxStdPriceLink />
        <Button
          type="button"
          variant="modalLauncher"
          size="xs"
          disabled={!!disabledReasonText}
          title={disabledReasonText}
          data-testid="cb-stdprice-lookup-open"
          onClick={openModal}
        >
          호별 고시가 조회
        </Button>
      </div>
      {disabledReasonText && (
        <p className="text-caption text-muted-foreground">{disabledReasonText}</p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[88vh] overflow-y-auto sm:max-w-[min(50.4rem,calc(100%-2rem))] w-full shadow-2xl"
          overlayClassName="bg-black/60"
          forceOverlay
        >
          <DialogHeader>
            <DialogTitle>호별 고시가 조회</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <ToneCard tone="sky" title="조회 대상">
              <p className="text-xs text-sky-800 dark:text-sky-200">
                {asset.addressJibun || asset.addressRoad || "소재지 미상"}
              </p>
              <p className="text-caption text-sky-700 dark:text-sky-300">
                {points.length > 0
                  ? points
                      .map((p) => `${p.label} ${p.noticeDate ?? "고시분 없음"}`)
                      .join(" · ")
                  : "조회 시점을 계산하는 중…"}
              </p>
            </ToneCard>

            <StatusBox loading={loading} error={error} res={res} points={points} />

            {res && acqHintPoint && acqHintReason && (
              <ToneCard tone="amber">
                <p data-testid="cb-stdprice-164-6-hint" className="text-caption text-amber-900 dark:text-amber-200">
                  {acqHintReason} 취득 당시 이 자산의 기준시가가 아직 고시되기 전이면 영 §164⑥(해당 자산에 대하여 최초로 고시한
                  기준시가 시점 환산) 대상일 수 있습니다. 그 경우 「호별고시 취득 시점 구분」에서 「호별 고시 전 취득」을 직접 선택하면
                  이 조회가 이 자산의 최초 고시분을 찾습니다. 대상 여부는 확인이 필요합니다. 다만 계산 엔진의 §164⑧ 준용 보유월수
                  (취득일부터 최초고시일까지)는 2005.1.1. 기준으로 계산되므로, 최초고시일이 2005년보다 늦은 자산은 취득시·최초고시시
                  기준시가 합계가 같은 경우 환산취득가가 실제와 다를 수 있습니다.
                </p>
              </ToneCard>
            )}

            {res && firstAfterTransfer && (
              <ToneCard tone="amber">
                <p data-testid="cb-stdprice-first-after-transfer" className="text-caption text-amber-900 dark:text-amber-200">
                  양도일({transferDate}) 이전에 이 시군구에서 고시된 기준시가가 없습니다(첫 고시 {resFirstNotice}). 양도일 이후에 고시된
                  값은 최초고시시 ㎡당 호별고시가 칸에 채우지 않습니다 — 해당 자산의 기준시가 고시 여부는 홈택스에서 확인해 직접 입력하세요.
                </p>
              </ToneCard>
            )}

            {res && noticeGaps.length > 0 && (
              <ToneCard tone="amber">
                <div data-testid="cb-stdprice-notice-gap" className="space-y-1 text-caption text-amber-900 dark:text-amber-200">
                  {noticeGaps.map((p) => (
                    <p key={p.id}>
                      {p.label}({p.refDate}): {p.refDate.slice(0, 4)}년 고시분이 조회 자료에 없어 직전 고시분({p.noticeDate})으로
                      채웁니다. {p.refDate.slice(0, 4)}년 고시가 이미 났다면 자료에 아직 반영되지 않은 것이니 홈택스에서
                      그해 고시가를 확인하세요.
                    </p>
                  ))}
                </div>
              </ToneCard>
            )}

            {res && res.units.length > 0 && (
              <ToneCard tone="emerald" sectionNum="1" title="호 목록">
                {/*
                  🔴 **노출 조건은 원본 호 수(`res.units`)다** (2026-09-07 UI 리뷰).
                  종전에는 **검색 결과 수**(`filtered`)를 봐서, 한 글자만 입력해 결과가 임계 이하로
                  줄면 그 즉시 입력 요소가 **언마운트**됐다 — 포커스가 날아가고 `search` 상태는
                  그대로 남아 목록은 계속 필터된 채였다. 오타 한 글자를 지울 수도, 고칠 수도 없고
                  (`runLookup`도 `setSearch("")`를 하지 않고 다이얼로그를 닫아도 언마운트되지 않아)
                  모달을 다시 열어도 옛 검색어가 유지된 채 검색창은 여전히 보이지 않았다.
                */}
                {res.units.length > SEARCH_THRESHOLD && (
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="건물명·동·층·호로 좁히기"
                    className="w-full rounded border border-emerald-200 px-2 py-1 text-xs"
                  />
                )}
                <HorizontalScrollContainer hint="← → 좌우 스크롤">
                  <div
                    ref={listRef}
                    role="radiogroup"
                    aria-label="호 목록"
                    className="min-w-[36rem]"
                    onKeyDown={(e) => handleListKeyDown(e, visible, selectedKey, setSelectedKey)}
                  >
                    <div className="grid grid-cols-[1fr_5rem_5rem_4rem_5rem_5rem_4rem] gap-x-2 border-b border-emerald-200 pb-1 text-caption font-medium text-emerald-700 dark:text-emerald-300">
                      <span>건물명</span>
                      <span>동</span>
                      <span>층</span>
                      <span>호</span>
                      <span className="text-right">전용㎡</span>
                      <span className="text-right">공유㎡</span>
                      <span>구분</span>
                    </div>
                    {visible.map((u) => {
                      // 적용될 면적과 같은 시점(양도시 우선)의 값을 보인다 — 첫 고시분을 보이면
                      // 시점마다 면적이 다른 호에서 목록과 적용값이 어긋난다(리뷰 2026-11 G-13).
                      const first = areaSource(u, points);
                      const isSel = u.key === selectedKey;
                      return (
                        <button
                          key={u.key}
                          type="button"
                          role="radio"
                          aria-checked={isSel}
                          data-testid={`cb-stdprice-unit-${fcCode(u.floorClass)}__${u.floor}__${u.ho}`}
                          onClick={() => setSelectedKey(u.key)}
                          className={`grid w-full grid-cols-[1fr_5rem_5rem_4rem_5rem_5rem_4rem] gap-x-2 rounded px-1 py-1 text-left text-xs ${
                            isSel ? "bg-emerald-100 ring-1 ring-emerald-300 dark:bg-emerald-900/40" : "hover:bg-emerald-50"
                          }`}
                        >
                          <span className="truncate">
                            {u.buildingName || "—"}
                            {u.linkedBy === "position" && (
                              <span className="ml-1 rounded bg-amber-100 px-1 text-micro text-amber-800">
                                표기 상이
                              </span>
                            )}
                            {u.ambiguous && (
                              <span className="ml-1 rounded bg-rose-100 px-1 text-micro text-rose-800">
                                중복
                              </span>
                            )}
                          </span>
                          <span className="truncate">{u.dong || "—"}</span>
                          <span>
                            {u.floorClass} {u.floor}층
                          </span>
                          <span>{u.ho}</span>
                          <span className="text-right font-mono tabular-nums whitespace-nowrap">
                            {first ? first.ea.toLocaleString() : "—"}
                          </span>
                          <span className="text-right font-mono tabular-nums whitespace-nowrap">
                            {first ? first.sa.toLocaleString() : "—"}
                          </span>
                          <span>{u.kind}</span>
                        </button>
                      );
                    })}
                  </div>
                </HorizontalScrollContainer>
                {!showAll && filtered.length > RENDER_LIMIT && (
                  <Button type="button" variant="modalLauncher" size="xs" onClick={() => setShowAll(true)}>
                    나머지 {(filtered.length - RENDER_LIMIT).toLocaleString()}건 더 보기
                  </Button>
                )}
              </ToneCard>
            )}

            {selected && (
              <ToneCard tone="amber" sectionNum="2" title="선택한 호 — 시점별 고시가">
                <p className="text-caption text-amber-700 dark:text-amber-300">{unitLabel(selected)}</p>
                {selected.linkedBy === "position" && selected.buildingNameByDate && (
                  <p className="text-caption text-amber-800 dark:text-amber-200">
                    건물명 표기가 시점마다 다릅니다 —{" "}
                    {Object.entries(selected.buildingNameByDate)
                      .map(([d, n]) => `${d.slice(0, 4)}년 "${n}"`)
                      .join(" · ")}
                    . 동·층·호가 일치해 같은 물건으로 연결했습니다. 확인해 주세요.
                  </p>
                )}
                {firstPoint?.noticeDate && firstPoint.noticeDate !== FIRST_NOTICE_BASE && (
                  <p data-testid="cb-stdprice-first-date-notice" className="text-caption text-amber-800 dark:text-amber-200">
                    이 자산의 최초고시 시점은 2005.1.1.이 아니라 <b>{firstPoint.noticeDate}</b>입니다(영 §164⑥ 「해당 자산에 대하여
                    … 최초로 고시한」). 최초고시시 개별공시지가·건물 기준시가 칸과 일괄 계산기는 2005 기준으로 고정돼 있어
                    자동으로 따라오지 않습니다 — 그 칸들은 {firstPoint.noticeDate} 기준 값을 직접 입력하세요. 계산 엔진의 §164⑧ 준용
                    보유월수(취득일~최초고시일)도 2005.1.1. 기준이라, 취득시·최초고시시 기준시가 합계가 같으면 환산취득가가 실제와 다를 수 있습니다.
                  </p>
                )}
                {firstPriceMissing && firstPoint?.noticeDate && (
                  <div data-testid="cb-stdprice-first-missing" className="space-y-1 text-caption text-amber-800 dark:text-amber-200">
                    {selected.ambiguous ? (
                      <p>
                        이 호는 같은 고시분에 같은 건물명·동·층·호가 둘 이상(「중복」)이라 시점 간 연결을 하지 않습니다 — {firstPoint.noticeDate}
                        최초고시 칸은 채우지 않으니 홈택스에서 확인해 직접 입력하세요.
                      </p>
                    ) : (
                      <p>
                        {firstPoint.noticeDate} 고시분에 이 호가 없어 최초고시 칸은 채우지 않습니다. 영 §164⑥의 최초고시는 이
                        호(자산)가 처음 고시된 때이므로 더 늦은 고시분일 수 있습니다.
                      </p>
                    )}
                    {canFindFirst && (
                      <Button
                        type="button"
                        variant="modalLauncher"
                        size="xs"
                        disabled={findingFirst}
                        data-testid="cb-stdprice-find-first"
                        onClick={() => void findFirst()}
                      >
                        {findingFirst ? "찾는 중…" : "이 호의 첫 고시분 찾기"}
                      </Button>
                    )}
                    {selectedRaw && selectedRaw.key in firstByUnit && !foundFirst && (
                      <p data-testid="cb-stdprice-first-not-found">
                        이후 고시분에서도 같은 건물명·동·층·호의 이 호를 찾지 못했습니다(건물명 표기가 바뀐 경우 포함) — 홈택스에서 확인해 직접 입력하세요.
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  {viewPoints.map((p) => {
                    const price = p.noticeDate ? selected.prices[p.noticeDate] : null;
                    return (
                      <div key={p.id} className="grid grid-cols-[6rem_7rem_1fr_6rem] gap-2 text-xs">
                        <span className="text-amber-700 dark:text-amber-300">{p.label}</span>
                        <span className="text-muted-foreground">{p.noticeDate ?? "—"}</span>
                        <span className="text-right font-mono tabular-nums whitespace-nowrap">
                          {price ? `${price.price.toLocaleString()} 원/㎡` : "해당 고시분에 이 호가 없습니다"}
                        </span>
                        <span className="text-right font-mono tabular-nums whitespace-nowrap">
                          {price ? `${price.ea.toLocaleString()} ㎡` : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {areaMismatch && area && (
                  <ToneCard tone="amber">
                    <p data-testid="cb-stdprice-area-mismatch" className="text-caption text-amber-900 dark:text-amber-200">
                      시점마다 고시 면적이 다릅니다 —{" "}
                      {areasByPoint
                        .map((a) => `${a.label} 전용 ${a.ea.toLocaleString()}㎡ · 공유 ${a.sa.toLocaleString()}㎡`)
                        .join(" / ")}
                      . 환산은 면적 하나로 모든 시점을 계산합니다 — 자동으로 채우는 면적은 양도시 고시분 우선으로 전용{" "}
                      {area.ea.toLocaleString()}㎡ · 공유 {area.sa.toLocaleString()}㎡입니다. 증축·분할 등 물건 변동이 있었는지 확인하세요.
                    </p>
                  </ToneCard>
                )}
                {areaConflict && (
                  <div className="space-y-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2 text-caption text-amber-900 dark:text-amber-200">
                    이미 입력된 면적(전용 {asset.cbExclusiveArea} · 공유 {asset.cbSharedArea})이 조회값과
                    다릅니다. 기본적으로 덮어쓰지 않습니다.
                    <div>
                      <Button
                        type="button"
                        variant="modalLauncher"
                        size="xs"
                        onClick={() => setAreaOverride(true)}
                        disabled={areaOverride}
                      >
                        {areaOverride ? "조회값으로 덮어씁니다" : "조회값으로 덮어쓰기"}
                      </Button>
                    </div>
                  </div>
                )}
                {shareCard ? (
                  <p data-testid="cb-stdprice-share-note" className="text-caption text-muted-foreground">
                    면적 · 양도시 고시가는 같은 물건이라 자산 1 값을 씁니다 — 이 지분 카드에는 이 지분 취득 쪽 ㎡당 고시가만 채웁니다.
                  </p>
                ) : (
                  <p className="text-caption text-muted-foreground">
                    대지면적은 고시 자료에 없습니다 — 등기부에서 직접 입력하세요.
                  </p>
                )}
                {variant === "inheritance" && (
                  <p className="text-caption text-amber-800 dark:text-amber-200">
                    §164⑥ 적용에는 <b>대지면적 · 취득시·최초고시 개별공시지가 · 취득시·최초고시 건물
                    기준시가</b>를 추가로 입력해야 합니다. 일부만 입력하면 계산이 차단됩니다.
                  </p>
                )}
              </ToneCard>
            )}
          </div>

          <DialogFooter>
            {selected && filledCount < viewPoints.length && (
              <p className="text-caption text-amber-700 dark:text-amber-300">
                {viewPoints.length}개 시점 중 {filledCount}개만 채워집니다
              </p>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selected || filledCount === 0}
              data-testid="cb-stdprice-apply"
              onClick={apply}
            >
              적용
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatusBox({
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
function areaSource(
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

function hasAreaValue(asset: AssetForm): boolean {
  return !!(asset.cbExclusiveArea?.trim() || asset.cbSharedArea?.trim());
}

function unitLabel(u: CommercialStdPriceUnitEntry): string {
  return `${u.buildingName || "건물명 없음"} ${u.dong || ""} ${u.floorClass} ${u.floor}층 ${u.ho}호`.replace(
    /\s+/g,
    " ",
  );
}

function fcCode(label: "지하" | "지상" | "옥탑"): 1 | 4 | 5 {
  return label === "지하" ? 1 : label === "옥탑" ? 5 : 4;
}

/** 목록 키보드 이동 — ↑↓로 선택 이동(Enter/Space는 button 기본 동작이 처리). */
function handleListKeyDown(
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
