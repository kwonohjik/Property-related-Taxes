"use client";

/**
 * AddressSearch — Vworld API 기반 도로명/지번 주소 검색 컴포넌트
 *
 * - 입력 후 300ms debounce → /api/address/search 호출
 * - 드롭다운에서 선택 시 도로명·지번·건물명·좌표를 상위로 전달
 * - 선택된 주소는 하단 요약 박스로 표시
 * - 상세주소(동/호수)는 별도 input으로 입력
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useHangulTyping } from "@/hooks/use-hangul-typing";
import { UnitSelector } from "@/components/ui/address-search-units";
import { UseTypedAddressButton } from "@/components/ui/address-search-units";
import type { UnitItem } from "@/components/ui/address-search-units";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";

export interface AddressValue {
  road: string;
  jibun: string;
  building: string;
  detail: string;
  lng: string;
  lat: string;
  pnu?: string;
  /** 선택한 동(예: "201동") — 공동주택 공시가격 조회 시 세대 식별용 (미선택 시 undefined) */
  dong?: string;
  /** 선택한 호(예: "3204") — 공동주택 공시가격 조회 시 세대 식별용 (미선택 시 undefined) */
  ho?: string;
  /** 동/호 선택 시 해당 호의 전용면적(㎡) — 면적 자동채움용 (미선택 시 undefined) */
  exclusiveArea?: number;
  /** 동/호 선택 시 해당 호의 공시가격(원) — 공시가격 자동채움용 (미선택 시 undefined) */
  standardPrice?: number;
  /**
   * `unitPriceAsOf`를 준 호출부의 호 선택 발화에만 실린다 — `standardPrice`의 공시 연도.
   * `""`면 이 발화엔 공시가격이 없다(조회 중·기준일 없음·조회 실패) — 호출부는 직전 세대의 값을 지운다.
   */
  standardPriceYear?: string;
  /** `standardPriceYear`와 같이 실린다 — `standardPrice`의 실제 공시일(YYYYMMDD · 모르거나 추정이면 "") */
  standardPriceNotice?: string;
}

/** `unitPriceAsOf` — 호를 고를 때 채우는 공시가격의 기준(연도·기준일) */
export interface UnitPriceAsOf {
  /** 조회할 공시 연도(호출부가 기준일에서 정한다) */
  year: string;
  /** 기준일(YYYY-MM-DD) — 당해분이 이날 현재 이미 공시됐는지 확인하는 데 쓴다 */
  referenceDate: string;
}

/**
 * `unitPriceAsOf` 모드의 호 선택 공시가격 조회 상태(`onUnitPriceStatus`) — "pending"(조회 중) · "found"(채움) ·
 * "missing"(자료 없음·조회 실패 — 칸은 빈 채) · "no-ref"(기준일 없음 — 채우지 않음)
 */
export type UnitPriceStatus = "pending" | "found" | "missing" | "no-ref";

/**
 * 세대로 고를 수 있는 행이 있는가 — **동 또는 호가 있는 행**.
 *
 * 개별주택(단독주택) 공시가격은 동·호가 빈 행으로 온다(`route.ts` 개별주택 fallback).
 * 「세대 있음」 판정(`onUnitsResolved`)과 동·호 드롭다운 렌더가 **이 술어 하나**를 쓴다 —
 * 종전엔 판정은 행 수로, 드롭다운은 빈 호를 걸러 읽어 양도세 ⑧ 동·호 게이트가 켜진 채
 * 선택지가 0개였다(계획서 `transfer-address-unit-gate-detached-house.plan.md`).
 */
function hasSelectableUnits(units: UnitItem[]): boolean {
  return units.some((u) => u.dong !== "" || u.ho !== "");
}

/** 세대 조회 기본 파라미터 — jibun 기반 PNU 구성이 Vworld 검색 item.id보다 정확하다. 둘 다 없으면 null */
function unitsBaseParams(pnu: string, jibun: string): URLSearchParams | null {
  const base = new URLSearchParams({ propertyType: "housing" });
  if (jibun) base.set("jibun", jibun);
  else if (pnu && pnu.length === 19) base.set("pnu", pnu);
  else return null;
  return base;
}

interface AddressResult {
  pnu: string;
  title: string;
  road: string;
  jibun: string;
  building: string;
  zipcode: string;
  lng: string;
  lat: string;
}

interface AddressSearchProps {
  value: AddressValue;
  onChange: (v: AddressValue) => void;
  className?: string;
  disabled?: boolean;
  /**
   * true이면 공동주택 세대(동/호) 조회·상세주소 입력을 생략(경량 모드).
   * 시·군·구·좌표만 필요한 용도(예: NBL 재촌 거주지)에서 불필요한 공시가격 API 호출을 막는다.
   */
  disableUnits?: boolean;
  /**
   * 세대 목록 조회가 끝나면 **세대가 있었는지**를 알린다 (조회 시작 시 `undefined`는 보내지 않는다).
   *
   * 집합건물을 가르는 축이 따로 없어서 필요하다 — `assetKind`의 `"housing"`은 아파트와
   * 단독주택을 함께 담는다. 호출부가 이 값을 폼에 남겨야 ⑧이 「고를 수 있었는데 안 골랐는가」를
   * 판정할 수 있다 (계획서 §4-2).
   *
   * 「세대」는 동 또는 호가 있는 행이다(`hasSelectableUnits`) — 개별주택처럼 동·호가 빈 행뿐이면 `false`.
   *
   * ⚠️ **주소를 고를 때는 API 실패와 「세대 없음」을 구분하지 않는다** — 실패 시
   *    `false`가 간다. 안전측(동·호 미요구)이며 그것이 확정된 한계다(계획서 §8-2).
   *    `knownHasUnits`로 목록을 **다시 불러올 때**는 구분한다(아래).
   */
  onUnitsResolved?: (hasUnits: boolean) => void;
  /**
   * 이 주소는 「세대 있음」으로 이미 판정됐다(호출부가 저장한 `onUnitsResolved` 값).
   *
   * 세대 목록은 이 컴포넌트의 로컬 상태라 다시 마운트되면(새로고침·단계 이동) 사라진다. 그대로 두면
   * 판정은 「세대 있음」인데 고를 목록이 없어 동·호 게이트에 막혔다. `true`면 마운트 때 목록을 다시 불러온다.
   * - 같은 판정이면 `onUnitsResolved`를 부르지 않는다 — 같은 값 저장도 계산 결과를 지운다.
   * - 응답이 「세대 없음」으로 확정될 때만 `false`를 알린다. 조회 실패는 판정을 유지하고 안내를 띄운다
   *   (실패를 「없음」으로 읽으면 공동주택이 동·호 없이 통과한다).
   * 계획서 `docs/00-pm/transfer-address-units-remount.plan.md` (Q-1·Q-2·Q-3)
   */
  knownHasUnits?: boolean;
  /**
   * true이면 세대 목록이 없을 때의 상세주소 칸을 그리지 않는다(세대 드롭다운·조회 중 표시는 그대로).
   *
   * 상세주소를 저장할 필드가 없고 동·호는 쓰는 호출부용이다 — 동·호도 쓰지 않으면 `disableUnits`를 넘긴다.
   * - 종부세 주택 카드: 칸 값을 저장된 동·호로 합성해, 한 글자씩 치면 「동」·「호」 앞 숫자가 사라지고 동이 저장된 뒤엔
   *   칸이 「동」에서 멈췄다. 계획서 `docs/00-pm/comprehensive-property-card-detail-hide.plan.md` R1
   * - 취득·재산 1단계 · 임대주택 카드: 무엇을 쳐도 칸이 비워졌다. 계획서 `docs/00-pm/address-detail-dead-input.plan.md` R2
   */
  hideDetailInput?: boolean;
  /**
   * 호를 고를 때 채우는 공시가격의 기준 — **주지 않으면 종전 그대로**(세대 목록의 값 = 오늘 연도부터 거슬러 찾은 최신 연도).
   * - 객체: 그 호의 `year`분을 다시 조회해 채운다. `year`가 기준일 연도보다 앞이면 당해분을 한 번 더 조회해 **실제** 공시일 ≤
   *   기준일이 확인될 때만 당해분으로 채운다(`currentYearNoticeDate`·`isNoticeAfterReference` — `HousePriceYearLookup`과 같은 판정).
   *   추정 공시일이면 바꾸지 않는다.
   * - `null`: 기준일이 없다 — 공시가격을 채우지 않는다.
   * 호 선택 발화는 먼저 `standardPriceYear: ""`(가격 없음)로 나가고, 조회가 끝나면 가격·연도·공시일을 실어 한 번 더 나간다.
   * 그 사이 주소·동·호·기준을 바꾸면 늦은 응답은 버린다. 조회 상태는 `onUnitPriceStatus`로 알린다.
   * 다른 보유 주택 모달(§167의3①1호 「양도 당시」 기준시가 · 사용자 결정 2026-11-30 (나))이 양도일 기준으로 넘긴다.
   */
  unitPriceAsOf?: UnitPriceAsOf | null;
  /**
   * `unitPriceAsOf` 모드에서만 부른다 — 호 선택 직후 "pending"/"no-ref", 조회가 끝나면 "found"(가격 발화 뒤)/"missing".
   * 늦은 응답(순번이 바뀐 조회)은 알리지 않는다. 호출부는 이 값으로 칸이 빈 이유를 안내하고, 기다리는 사이 칸을 직접 고쳤으면
   * 뒤따르는 가격 발화를 받지 않는다(다른 보유 주택 모달).
   */
  onUnitPriceStatus?: (status: UnitPriceStatus) => void;
}

/** 세대 목록 조회 결과 — 「없음」은 응답으로 확정된 경우뿐이다. */
type UnitsOutcome = "found" | "none" | "failed";

export function AddressSearch({ value, onChange, className, disabled, disableUnits, onUnitsResolved, knownHasUnits, hideDetailInput, unitPriceAsOf, onUnitPriceStatus }: AddressSearchProps) {
  const [query, setQuery] = useState(value.road || value.jibun || "");
  const [results, setResults] = useState<AddressResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  // 세대가 있는 주소가 다시 마운트되면 목록을 다시 불러온다(아래 effect) — 첫 렌더부터 조회 중으로 둬 안내가 깜빡이지 않게 한다.
  // 「세대가 있다」의 근거는 둘이다: 호출부가 저장한 판정(`knownHasUnits`) 또는 이미 고른 동·호(`value.dong`·`value.ho`).
  // 후자는 판정을 저장하지 않는 다른 계산기용이다 — 목록이 없으면 고른 세대가 보이지 않고, 바꾸려면 주소를 다시 검색해야 했다
  // (계획서 address-dongho-other-calcs-and-multi-gate.plan.md R2)
  const restoreUnitsOnMount =
    !disableUnits && Boolean(value.jibun) && (knownHasUnits === true || Boolean(value.dong || value.ho));
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(restoreUnitsOnMount);
  const [selectedDong, setSelectedDong] = useState<string>(value.dong ?? "");
  const [selectedHo, setSelectedHo] = useState<string>(value.ho ?? "");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  /**
   * 호 공시가격 조회 순번(`unitPriceAsOf`) — 호·동·주소를 바꾸거나 기준이 바뀌면 올린다. await 뒤 순번이 바뀌었으면
   * 옛 선택·옛 기준으로 받은 응답이라 채우지 않는다(`HousePriceYearLookup` seqRef와 같은 처리 · store가 아니라 ref만 올린다).
   */
  const priceSeqRef = useRef(0);
  /**
   * 세대 목록을 불러온 pnu·jibun(`loadUnits` 인자) — 호 공시가격 조회도 이 출처를 쓴다. `value`에는 pnu를 넘기지 않는 호출부가
   * 있어(다른 보유 주택 모달) 지번이 빈 검색 결과면 목록은 PNU로 나오는데 가격 조회는 파라미터를 못 만들었다.
   */
  const unitsSourceRef = useRef({ pnu: "", jibun: "" });
  const asOfKey = unitPriceAsOf ? `${unitPriceAsOf.year}|${unitPriceAsOf.referenceDate}` : String(unitPriceAsOf);
  useEffect(() => {
    priceSeqRef.current += 1;
  }, [asOfKey]);

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // 외부 value 변경 시 검색어 동기화 (리셋 등)
  useEffect(() => {
    const external = value.road || value.jibun;
    if (!external && query) setQuery("");
    // 외부 value가 바뀔 때만 — query를 넣으면 주소가 비어 있는 동안 입력할 때마다 검색어가 지워진다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.road, value.jibun]);

  const search = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setResults([]);
      setIsOpen(false);
      setSearched(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    setSearched(false);
    try {
      const res = await fetch(`/api/address/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "주소 검색 중 오류가 발생했습니다.");
        setResults([]);
      } else {
        setResults(data.results ?? []);
      }
      setIsOpen(true);
      setSearched(true);
    } catch {
      setError("네트워크 오류로 검색에 실패했습니다.");
      setResults([]);
      setIsOpen(true);
      setSearched(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const applyQuery = useCallback(
    (q: string) => {
      setQuery(q);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => search(q), 300);
    },
    [search],
  );

  // IME가 영문 상태여도 한글로 입력되게 한다 (브라우저는 IME 언어를 강제할 수 없음)
  const hangul = useHangulTyping({ value: query, onChange: applyQuery, enabled: !disabled });

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    applyQuery(e.target.value);
  }

  async function loadUnits(pnu: string, jibun: string): Promise<UnitsOutcome> {
    unitsSourceRef.current = { pnu, jibun };
    setUnitsLoading(true);
    setUnits([]);
    try {
      const base = unitsBaseParams(pnu, jibun);
      if (!base) return "failed";

      // 현재 연도부터 최대 3년 전까지 순차 시도 (NED 데이터 공표 시차 대응)
      // 「없음」 확정은 모든 연도가 PRICE_NOT_FOUND일 때뿐이다 — 그 밖의 4xx·5xx는 조회 실패다(route.ts `nedFetchFailed` 502 등)
      let allNotFound = true;
      const currentYear = new Date().getFullYear();
      for (let y = currentYear; y >= currentYear - 3; y--) {
        const params = new URLSearchParams(base);
        params.set("year", String(y));
        const res = await fetch(`/api/address/standard-price?${params.toString()}`);
        if (!res.ok) {
          const code = await res.json().then((d) => d?.error?.code, () => undefined);
          if (code !== "PRICE_NOT_FOUND") allNotFound = false;
          continue;
        }
        const data = await res.json();
        if ((data.units ?? []).length > 0) {
          setUnits(data.units);
          return hasSelectableUnits(data.units) ? "found" : "none";
        }
      }
      return allNotFound ? "none" : "failed";
    } catch {
      // API 실패 시 텍스트 input fallback (units 빈 배열 유지)
      return "failed";
    } finally {
      setUnitsLoading(false);
    }
  }

  /**
   * 고른 호의 `asOf.year`분 공시가격 — 앞 연도면 당해분이 기준일 현재 실제로 공시됐는지 확인해 당해분으로 바꾼다
   * (`HousePriceYearLookup` 자동 모드 조회와 같은 처리). 값이 없거나 조회에 실패하면 null.
   */
  async function fetchUnitPriceAsOf(
    dong: string,
    ho: string,
    asOf: UnitPriceAsOf,
  ): Promise<{ price: number; year: string; notice: string } | null> {
    const base = unitsBaseParams(unitsSourceRef.current.pnu, unitsSourceRef.current.jibun);
    if (!base) return null;
    if (dong) base.set("dong", dong);
    base.set("ho", ho);
    const get = async (y: string) => {
      const params = new URLSearchParams(base);
      params.set("year", y);
      const res = await fetch(`/api/address/standard-price?${params.toString()}`);
      return { ok: res.ok, json: await res.json() };
    };
    try {
      const first = await get(asOf.year);
      if (!first.ok || first.json?.error || !(first.json?.price > 0)) return null;
      let json = first.json;
      let year = asOf.year;
      const refYear = /^\d{4}-\d{2}-\d{2}$/.test(asOf.referenceDate) ? asOf.referenceDate.slice(0, 4) : "";
      if (refYear && Number(year) < Number(refYear)) {
        try {
          const cur = await get(refYear);
          const d = currentYearNoticeDate(cur.ok, cur.json, refYear);
          if (d && !isNoticeAfterReference(d, asOf.referenceDate)) {
            json = cur.json;
            year = refYear;
          }
        } catch { /* 당해분 확인 실패 — 앞 연도 값을 그대로 쓴다 */ }
      }
      const notice = json.announcedDateEstimated ? "" : String(json.announcedDate ?? "").replace(/-/g, "");
      return { price: json.price, year, notice: /^\d{8}$/.test(notice) ? notice : "" };
    } catch {
      return null;
    }
  }

  async function fetchUnits(pnu: string, jibun: string) {
    const outcome = await loadUnits(pnu, jibun);
    onUnitsResolved?.(outcome === "found");
  }

  // 세대가 있는 주소가 다시 마운트됐다 — 목록만 되살린다(knownHasUnits 주석)
  useEffect(() => {
    if (!restoreUnitsOnMount) return;
    void loadUnits(value.pnu ?? "", value.jibun).then((outcome) => {
      // 판정을 「없음」으로 바꾸는 것은 저장된 판정이 「있음」일 때뿐이다 — 같은 값 저장도 계산 결과를 지운다
      if (outcome === "none" && knownHasUnits === true) onUnitsResolved?.(false);
    });
    // 마운트 때 1회 — 이후 주소를 바꾸면 handleSelect가 새로 조회한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelect(r: AddressResult) {
    priceSeqRef.current += 1;
    setQuery(r.road || r.jibun);
    setIsOpen(false);
    setSelectedDong("");
    setSelectedHo("");
    setUnits([]);
    // 새 주소를 고른 순간 직전 판정은 무효다. 조회 실패로 fetchUnits가 안 돌 수도 있으므로
    // 여기서 먼저 false로 내리고, 세대를 찾으면 finally가 true로 덮는다.
    onUnitsResolved?.(false);
    onChange({
      road: r.road,
      jibun: r.jibun,
      building: r.building,
      detail: "",
      lng: r.lng,
      lat: r.lat,
      pnu: r.pnu,
    });
    if (!disableUnits && (r.pnu || r.jibun)) void fetchUnits(r.pnu, r.jibun);
  }

  /**
   * 🔑 **입력한 주소를 그대로 채택한다 — 검색이 유일한 입력 경로여서는 안 된다.**
   *
   * 소재지는 2026-09-16부터 ⑧ 필수다(물건 식별자 — 계산 이력 dedup 키). 그런데 폼에 값을
   * 넣는 경로가 **검색 결과 선택뿐**이라, 검색이 안 되면(Vworld 장애 · 신규 분양 · 미등기 토지)
   * **계산 자체가 막힌다.** 필수로 만든 이상 대체 경로를 함께 연다.
   *
   * ⚠️ pnu가 없으므로 `regionCode` 자동 파생(조정대상지역 정밀 판정)은 되지 않는다 —
   *    호출부가 수동 선택으로 폴백한다(주소에 pnu가 없던 종전 경로와 동일).
   */
  function handleUseTypedAddress() {
    const typed = query.trim();
    if (!typed) return;
    handleSelect({ pnu: "", title: typed, road: "", jibun: typed, building: "", zipcode: "", lng: "", lat: "" });
  }

  function handleDetailChange(e: React.ChangeEvent<HTMLInputElement>) {
    onChange({ ...value, detail: e.target.value });
  }

  function handleClear() {
    priceSeqRef.current += 1;
    setQuery("");
    setResults([]);
    setIsOpen(false);
    setSearched(false);
    setUnits([]);
    setSelectedDong("");
    setSelectedHo("");
    onChange({ road: "", jibun: "", building: "", detail: "", lng: "", lat: "", pnu: "" });
  }

  const hasSelected = Boolean(value.road || value.jibun);

  return (
    <div ref={containerRef} className={cn("space-y-2", className)}>
      {/* 검색 입력 */}
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={(e) => {
            e.target.select();
            if (results.length > 0) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            hangul.onKeyDown(e);
            if (e.key === "Enter") {
              e.preventDefault();
              if (debounceRef.current) clearTimeout(debounceRef.current);
              void search(query);
            }
          }}
          placeholder="도로명 또는 지번 주소 입력"
          disabled={disabled}
          className="w-full rounded-md border border-input bg-background px-3 py-2 pr-24 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        />
        {/* 검색 버튼 (돋보기) — 클릭 시 현재 입력어로 즉시 검색 (debounce 우회) */}
        <button
          type="button"
          onClick={() => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
            void search(query);
          }}
          disabled={disabled || isLoading}
          aria-label="주소 검색"
          className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? "검색중..." : "🔍"}
        </button>
      </div>

      {error && (
        <div className="space-y-1">
          <p className="text-xs text-destructive">{error}</p>
          {query.trim() && <UseTypedAddressButton onClick={handleUseTypedAddress} text={query.trim()} />}
        </div>
      )}

      {/* 검색 결과 드롭다운 */}
      {isOpen && (
        <div className="relative">
          <div className="absolute left-0 right-0 top-0 z-50 max-h-72 overflow-auto rounded-md border border-border bg-background shadow-lg">
            {results.length > 0 ? (
              <ul className="divide-y divide-border">
                {results.map((r, idx) => (
                  <li key={`${r.pnu}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => handleSelect(r)}
                      className="flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left text-sm hover:bg-muted"
                    >
                      <span className="font-medium">{r.road || r.jibun}</span>
                      {r.road && r.jibun && (
                        <span className="text-xs text-muted-foreground">
                          <span className="inline-block rounded bg-muted px-1.5 py-0.5 mr-1 text-micro font-medium">
                            지번
                          </span>
                          {r.jibun}
                        </span>
                      )}
                      {r.building && (
                        <span className="text-xs text-muted-foreground">🏢 {r.building}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              searched &&
              !isLoading && (
                <div className="space-y-2 px-3 py-3">
                  <p className="text-sm text-muted-foreground">
                    검색 결과가 없습니다. 도로명 또는 지번 주소를 정확히 입력해 주세요.
                  </p>
                  {query.trim() && <UseTypedAddressButton onClick={handleUseTypedAddress} text={query.trim()} />}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* 선택된 주소 요약 */}
      {hasSelected && (
        <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              {value.road && (
                <p>
                  <span className="inline-block rounded bg-primary/10 px-1.5 py-0.5 mr-1 text-micro font-semibold text-primary">
                    도로명
                  </span>
                  <span className="font-medium">{value.road}</span>
                </p>
              )}
              {value.jibun && (
                <p className="text-xs text-muted-foreground">
                  <span className="inline-block rounded bg-muted px-1.5 py-0.5 mr-1 text-micro font-medium">
                    지번
                  </span>
                  {value.jibun}
                </p>
              )}
              {value.building && (
                <p className="text-xs text-muted-foreground">🏢 {value.building}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClear}
              disabled={disabled}
              className="shrink-0 text-xs text-muted-foreground hover:text-destructive disabled:opacity-50"
            >
              지우기
            </button>
          </div>
        </div>
      )}

      {/* 상세주소 (경량 모드에서는 동/호·상세 입력 생략) */}
      {!disableUnits && hasSelected && (
        <div className="space-y-2">
          {unitsLoading ? (
            <div className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-muted-foreground">
              동/호수 조회 중...
            </div>
          ) : hasSelectableUnits(units) ? (
            <UnitSelector
              units={units}
              selectedDong={selectedDong}
              selectedHo={selectedHo}
              disabled={disabled}
              onDongChange={(dong) => {
                priceSeqRef.current += 1;
                setSelectedDong(dong);
                setSelectedHo("");
                onChange({ ...value, detail: dong, dong, ho: undefined });
              }}
              onHoChange={(ho) => {
                setSelectedHo(ho);
                // 선택한 호의 동·호·전용면적·공시가격을 함께 전달 → 상위에서 세대 식별·면적·공시가격 자동채움
                const unit = units.find(
                  (u) => u.ho === ho && (!u.dong || u.dong === selectedDong),
                );
                const picked: AddressValue = {
                  ...value,
                  detail: [selectedDong, ho].filter(Boolean).join(" "),
                  dong: selectedDong || undefined,
                  ho,
                  exclusiveArea: unit?.exclusiveArea,
                  standardPrice:
                    unit && unit.price > 0 ? unit.price : undefined,
                };
                if (unitPriceAsOf === undefined) {
                  onChange(picked);
                  return;
                }
                // 기준일 모드 — 목록의 값(최신 연도)은 쓰지 않는다. 먼저 가격 없이 알리고(직전 세대 값을 지운다), 조회가 끝나면 채운다.
                const seq = ++priceSeqRef.current;
                const pending: AddressValue = { ...picked, standardPrice: undefined, standardPriceYear: "", standardPriceNotice: "" };
                onChange(pending);
                onUnitPriceStatus?.(unitPriceAsOf ? "pending" : "no-ref");
                if (!unitPriceAsOf) return;
                const dong = selectedDong;
                void fetchUnitPriceAsOf(dong, ho, unitPriceAsOf).then((hit) => {
                  if (seq !== priceSeqRef.current) return;
                  if (!hit) {
                    onUnitPriceStatus?.("missing");
                    return;
                  }
                  // 면적은 위에서 이미 알렸다 — 그 사이 직접 고친 면적을 덮지 않게 싣지 않는다
                  onChange({
                    ...pending,
                    exclusiveArea: undefined,
                    standardPrice: hit.price,
                    standardPriceYear: hit.year,
                    standardPriceNotice: hit.notice,
                  });
                  onUnitPriceStatus?.("found");
                });
              }}
            />
          ) : hideDetailInput ? null : (
            <input
              type="text"
              value={value.detail}
              onChange={handleDetailChange}
              onFocus={(e) => e.target.select()}
              placeholder="상세주소 (동/호수/층 등 — 선택)"
              disabled={disabled}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
          )}
          {/* 「세대 있음」 판정인데 목록을 다시 불러오지 못했다 — 동·호 게이트의 유일한 탈출 경로를 알린다(Q-3) */}
          {knownHasUnits && !unitsLoading && !hasSelectableUnits(units) && (
            <p className="text-caption text-amber-700 dark:text-amber-300">
              동·호 목록을 불러오지 못했습니다 — 주소를 다시 선택하면 목록이 나옵니다.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
