"use client";

/**
 * 주택 공시가격(공동·개별주택가격) 기준연도 선택 + Vworld 조회 위젯 (다른 보유 주택 편집).
 *
 * 소재지 주소(addressPnu)가 있으면 연도 드롭다운에서 기준연도를 골라 해당 연도 공시가격을
 * 재조회한다. `/api/address/standard-price?propertyType=housing&pnu=&year=&dong=&ho=`.
 * 조회 성공 시 officialPrice·officialPriceYear·(빈 값이면 exclusiveArea) 자동 채움 + 배지.
 * 주소 미선택 시 직접 입력(조회 버튼 비활성).
 *
 * 자동 모드(연도를 고르지 않음 · 저장된 officialPriceYear 없음)에서 앞 연도를 조회했으면 당해분을 한 번 더 조회해,
 * **실제** 공시일 ≤ 양도일로 확인될 때만 당해분으로 채운다(사용자 결정 2026-11-30 — 결정 4 주택 위젯
 * `HousingStdPriceLookupField`와 같은 판정 `currentYearNoticeDate`). 추정 공시일이면 바꾸지 않는다.
 * 연도를 직접 고르거나 저장된 officialPriceYear가 있으면(옛 이력 포함) 수동 — 고른 연도 그대로 조회한다.
 * 채운 값이 양도일 현재 공시되지 않았으면 경고만 한다(값은 그대로 · 형제 `HousingStdPriceLookupField` noticeAfterReference).
 *
 * 같은 모달의 소재지 AddressSearch 호 선택도 `house.officialPrice`를 채운다 — 이 위젯과 같은 연도 규칙(`unitPriceAsOf` =
 * `resolveLookupYear(양도일)` + 당해분 실제 공시일 확인)으로 채우고 `officialPriceYear`를 남긴다. 그 값은 `addressFill`로 받아
 * 자동 모드처럼 연도 칸·경고를 맞춘다(사용자 결정 2026-11-30 (나)).
 */

import { useState } from "react";
import { useRef } from "react";
import { useEffect } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { recommendHousingPriceYear } from "@/lib/utils/land-price-year";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";

// 주택 공시가격 공시 개시(공동주택가격 2006~) 이후 연도. new Date는 클라이언트 컴포넌트라 허용.
const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR - 2005 }, (_, i) => CURRENT_YEAR - i);
/** YYYYMMDD → 「2021.4.29.」(`HousingStdPriceLookupField`와 같은 표기) */
const dotDate = (d: string) =>
  d.length === 8 ? `${d.slice(0, 4)}.${parseInt(d.slice(4, 6), 10)}.${parseInt(d.slice(6, 8), 10)}.` : "";

/**
 * 조회 기준연도 기본값 — **양도일 현재 공시된 주택가격의 연도**(`recommendHousingPriceYear` · 4/30 당일 = 당해).
 *
 * 🔴 종전에는 `CURRENT_YEAR`(오늘 연도)였다(R13). 여기서 채운 `house.officialPrice`는
 *    `transfer-tax-api-houses.ts`를 거쳐 §167의3①1호 다주택 **주택 수 산정의 기준시가**가
 *    되는데, 그 판정 시점은 **양도 당시**다. 과거 연도 양도를 계산하면 조용히 현재
 *    연도 공시가격이 실렸다.
 * 🔴 R13은 양도일 **달력 연도**를 골랐다 — 1/1~4/29 양도에서 양도일에 아직 공시되지 않은 당해분이 기본이었다.
 *    소득세법 시행령 §164③ 「새로운 기준시가가 고시되기 전에 취득 또는 양도하는 경우에는 직전의 기준시가에 의한다」
 *    (사용자 결정 2026-11-30 · 경계는 결정 3 — 주택가격 공시일 당일 = 당해분).
 * 2006-01-01~04-29 양도(직전 2005년분)는 선택지 하한 2006으로 올린다 — 종전(R13)과 같다.
 * 양도일이 비었거나 2006년 전·미래면 오늘 연도로 떨어진다.
 */
export function resolveLookupYear(transferDate: string | undefined): string {
  const td = transferDate ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(td)) return String(CURRENT_YEAR);
  const y = recommendHousingPriceYear(td);
  if (!isFinite(y) || Number(td.slice(0, 4)) < 2006 || y > CURRENT_YEAR) return String(CURRENT_YEAR);
  return String(Math.max(y, 2006));
}

/** 소재지 주소 검색(호 선택)이 이번 모달에서 채운 공시가격 — 칸 값·연도가 그대로일 때만 쓴다 */
export interface AddressPriceFill {
  year: string;
  price: string;
  /** 실제 공시일(YYYYMMDD · 모르거나 추정이면 "") */
  notice: string;
  /** 채울 때의 양도일 — 바뀌면 연도 칸은 새 양도일 기본으로 돌아간다(`upgraded`와 같은 처리) */
  transferDate: string;
}

interface Props {
  house: HouseEntry;
  /** 양도일 (YYYY-MM-DD) — 조회 기준연도 기본값 산정용 */
  transferDate?: string;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /** 소재지 호 선택이 채운 값 — 그 값이 칸에 그대로면 자동 모드로 보고 연도 칸·경고를 그 연도·공시일로 맞춘다 */
  addressFill?: AddressPriceFill | null;
}

export function HousePriceYearLookup({ house, transferDate, onUpdate, addressFill }: Props) {
  /** 소재지 호 선택이 채운 값이 칸에 그대로인가 */
  const fromAddress =
    addressFill && addressFill.year === house.officialPriceYear && addressFill.price === house.officialPrice ? addressFill : null;
  /**
   * 직접 고른 연도 — 비면 자동(양도일 기준). 저장된 officialPriceYear(옛 이력 포함)는 수동으로 본다.
   * 소재지 호 선택이 채운 값은 양도일 기준으로 고른 것이라 자동이다(호출부가 채울 때마다 이 위젯을 새로 그린다).
   */
  const [manualYear, setManualYear] = useState(fromAddress ? "" : house.officialPriceYear || "");
  /** 자동 모드에서 당해분으로 다시 조회해 채운 기록 — 같은 양도일·칸 값 그대로일 때만 연도 칸에 그 연도를 보인다 */
  const [upgraded, setUpgraded] = useState<{ year: string; transferDate: string; price: string } | null>(null);
  /** 마지막으로 채운 응답의 실제 공시일(YYYYMMDD · 추정이면 "") — 칸 값·연도가 그대로일 때만 경고 판정에 쓴다 */
  const [filledNotice, setFilledNotice] = useState<{ year: string; price: string; notice: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoYear = resolveLookupYear(transferDate);
  const year = manualYear || autoYear;
  const shownYear =
    !manualYear && upgraded && upgraded.transferDate === (transferDate ?? "") && upgraded.price === house.officialPrice
      ? upgraded.year
      : !manualYear && fromAddress && fromAddress.transferDate === (transferDate ?? "")
        ? fromAddress.year
        : year;
  /**
   * 채운 값이 양도일 현재 공시되지 않았는가 — 경고만(값은 그대로). 이번에 조회한 값이면 실제 공시일로,
   * 실제 공시일을 모르면(저장된 옛 이력·추정 공시일) 연도만 비교한다(양도일 현재 기본 연도보다 뒤 = 확인 필요).
   */
  const td0 = transferDate ?? "";
  const filledInfo =
    filledNotice && filledNotice.year === house.officialPriceYear && filledNotice.price === house.officialPrice
      ? filledNotice
      : fromAddress;
  const noticeAfterTransfer =
    !!house.addressLookupFilled && !!house.officialPrice && !!house.officialPriceYear && /^\d{4}-\d{2}-\d{2}$/.test(td0)
      ? filledInfo?.notice
        ? isNoticeAfterReference(filledInfo.notice, td0) ? "actual" : null
        : Number(house.officialPriceYear) > Number(autoYear) ? "year" : null
      : null;
  /**
   * SR1225-50 — 채운 연도가 양도일 기준 연도보다 앞선다(양도일을 뒤로 옮긴 경우 등). 경고만 — 값을 바꾸거나 다시 조회하지 않는다.
   * 기준 연도가 공시 개시(2006) 전 양도의 대체값(오늘 연도)이면 비교하지 않는다.
   */
  const yearBeforeTransfer =
    !noticeAfterTransfer &&
    !!house.addressLookupFilled && !!house.officialPrice && !!house.officialPriceYear &&
    /^\d{4}-\d{2}-\d{2}$/.test(td0) && Number(td0.slice(0, 4)) >= 2006 &&
    Number(house.officialPriceYear) < Number(autoYear);
  const canLookup = !!house.addressPnu && !loading;
  /**
   * 조회 순번 — 조회를 시작할 때와 양도일이 바뀔 때 올린다. await 뒤 순번이 바뀌었으면 옛 양도일로 받은 응답이라
   * 채우지 않는다(`HousingStdPriceLookupField` seqRef와 같은 처리). store가 아니라 ref만 올린다.
   */
  const seqRef = useRef(0);
  useEffect(() => {
    seqRef.current += 1;
  }, [transferDate]);

  async function fetchHousingPrice(lookupYear: string) {
    const params = new URLSearchParams({
      pnu: house.addressPnu ?? "",
      propertyType: "housing",
      year: lookupYear,
    });
    if (house.addressDong) params.set("dong", house.addressDong);
    if (house.addressHo) params.set("ho", house.addressHo);
    const res = await fetch(`/api/address/standard-price?${params}`);
    return { res, json: await res.json() };
  }

  async function handleLookup() {
    if (!house.addressPnu) return;
    const seq = ++seqRef.current;
    const td = transferDate ?? "";
    setLoading(true);
    setError(null);
    try {
      const { res, json: first } = await fetchHousingPrice(year);
      if (!res.ok || first.error) {
        setError(first.error?.message ?? "조회 실패");
        return;
      }
      if (first.price && first.price > 0) {
        let json = first;
        let filledYear = year;
        /**
         * 자동 모드 · 앞 연도 조회인데 당해분이 양도일 현재 이미 공시됐으면 당해분을 쓴다(결정 4와 같은 판정).
         * 고정 경계(4/30)는 법정기한일 뿐이라 실제 공시일이 이른 해는 그 사이 양도일에 전년도가 기본이다.
         * 추정 공시일은 확인 불가라 바꾸지 않는다(`currentYearNoticeDate` null).
         */
        const refYear = /^\d{4}-\d{2}-\d{2}$/.test(td) ? td.slice(0, 4) : "";
        if (!manualYear && refYear && Number(year) < Number(refYear)) {
          try {
            const cur = await fetchHousingPrice(refYear);
            const d = currentYearNoticeDate(cur.res.ok, cur.json, refYear);
            if (d && !isNoticeAfterReference(d, td)) {
              json = cur.json;
              filledYear = refYear;
            }
          } catch { /* 당해분 확인 실패 — 앞 연도 값을 그대로 쓴다 */ }
        }
        if (seq !== seqRef.current) {
          setError("조회하는 사이 양도일이 바뀌어 결과를 채우지 않았습니다 — 다시 조회하세요.");
          return;
        }
        const patch: Partial<HouseEntry> = {
          officialPrice: String(json.price),
          officialPriceYear: filledYear,
          addressLookupFilled: true,
        };
        if (typeof json.exclusiveArea === "number" && json.exclusiveArea > 0 && !house.exclusiveArea) {
          patch.exclusiveArea = String(json.exclusiveArea);
        }
        onUpdate(patch);
        const notice = json.announcedDateEstimated ? "" : String(json.announcedDate ?? "").replace(/-/g, "");
        setFilledNotice({ year: filledYear, price: patch.officialPrice!, notice: /^\d{8}$/.test(notice) ? notice : "" });
        setUpgraded(filledYear !== year ? { year: filledYear, transferDate: td, price: patch.officialPrice! } : null);
      } else {
        setError("해당 연도 공시가격 없음");
      }
    } catch {
      setError("네트워크 오류");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-1 sm:col-span-3">
      <div className="flex items-center gap-2">
        <label className="text-caption text-muted-foreground font-medium">공시가격</label>
        {/* 칸이 비면 달지 않는다 — 주소 경로가 가격을 비워도 면적을 채운 플래그(addressLookupFilled)는 남는다 */}
        {house.addressLookupFilled && !!house.officialPrice && (
          <span className="text-micro rounded-full bg-green-100 px-1.5 py-0.5 text-green-800 dark:bg-green-900/40 dark:text-green-300">
            조회값{house.officialPriceYear ? ` ${house.officialPriceYear}년` : ""}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Select value={shownYear} onValueChange={(v) => v && setManualYear(v === autoYear ? "" : v)}>
          <SelectTrigger className="h-9 w-24 shrink-0">
            <span>{shownYear}년</span>
          </SelectTrigger>
          <SelectContent>
            {YEAR_OPTIONS.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}년
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button
          type="button"
          onClick={handleLookup}
          disabled={!canLookup}
          className="h-9 shrink-0 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted/60 disabled:opacity-40 transition-colors"
        >
          {loading ? "조회 중…" : "조회"}
        </button>
        <div className="min-w-0 flex-1">
          <CurrencyInput
            label="공시가격"
            hideLabel
            value={house.officialPrice}
            onChange={(v) => onUpdate({ officialPrice: v, addressLookupFilled: false })}
          />
        </div>
      </div>
      {error && <p className="text-micro text-destructive">{error}</p>}
      {noticeAfterTransfer && (
        <p className="text-micro text-amber-700 dark:text-amber-300" data-testid="house-price-notice-after-transfer">
          {noticeAfterTransfer === "actual"
            ? `공시일(${dotDate(filledInfo!.notice)})이 양도일(${dotDate(td0.replace(/-/g, ""))})보다 늦습니다 — 양도일 현재 공시되지 않은 공시가격입니다.`
            : `${house.officialPriceYear}년분은 양도일 현재 공시되지 않았을 수 있는 연도의 공시가격입니다 — 확인 필요(다시 조회하면 실제 공시일로 확인합니다).`}
        </p>
      )}
      {yearBeforeTransfer && (
        <p className="text-micro text-amber-700 dark:text-amber-300" data-testid="house-price-year-before-transfer">
          {`${house.officialPriceYear}년 공시가격입니다 — 양도일 기준 연도(${autoYear}년)보다 앞섭니다. 양도 당시 기준시가가 맞는지 확인 필요.`}
        </p>
      )}
      <p className="text-micro text-muted-foreground">
        {house.addressPnu
          ? "공동·개별주택가격 (원) — 연도 선택 후 조회"
          : "공동·개별주택가격 (원) — 소재지 주소 선택 시 연도별 조회"}
      </p>
    </div>
  );
}
