"use client";

/**
 * useStandardPriceLookup — Vworld NED API 공시가격 자동 조회 공통 훅
 *
 * 사용 위치: 취득세·재산세·종부세·상속세·증여세 폼의 공시가격 필드
 * API: /api/address/standard-price?jibun=&propertyType=&year=&dong=&ho=
 */

import { useCallback, useRef, useState } from "react";
import { legacyLdCodeNmOf } from "@/lib/address/legacy-pnu-note";
import { legacyLookupNote } from "@/lib/address/legacy-pnu-note";

export interface LookupMsg {
  text: string;
  kind: "ok" | "err";
}

interface LookupOptions {
  /** 지번 주소 (필수 — 없으면 에러 메시지 반환) */
  jibun: string;
  /** "housing" | "land" | "land_farmland" — 주택·토지 구분 */
  propertyType: string;
  /** 조회 연도 — 미지정 시 훅 내부 year 상태 사용 */
  year?: string;
  /** 공동주택 동 이름 (선택) */
  dong?: string;
  /** 공동주택 호수 (선택) */
  ho?: string;
  /** 공동주택이 세대 하나로 정해지지 않으면 임의 세대 가격 대신 오류로 안내한다 */
  requireUnit?: boolean;
  /**
   * 기준일(YYYY-MM-DD) — 주면 요청 연도가 기준일 연도보다 앞일 때 당해분을 한 번 더 조회해,
   * 실제 공시일 ≤ 기준일로 확인되면 당해분으로 채운다(리뷰 G-1 (나) · 사용자 결정 2026-11-30 결정 2).
   * 호출부가 **자동 모드**일 때만 넘긴다(토지 결정 2 · 주택 결정 4) — 수동 모드는 고른 연도 그대로(경고만).
   */
  currentYearIfPublishedBy?: string;
}

/**
 * 날짜와 물건 유형으로 공시가격 기본 조회 연도 계산
 * dateStr 미지정 시 오늘 날짜 기준
 * 주택: 4.30 전이면 전년도 / 토지: 5.31 전이면 전년도 — 법정 공시기한 당일 = 당해분.
 * 경계는 `recommendHousingPriceYear`·`recommendLandPriceYear`(lib/utils/land-price-year.ts)와 같다 — 근거는 그쪽 주석.
 */
export function getDefaultPriceYear(dateStr: string, propertyType: string): string {
  const ref = dateStr && dateStr.length >= 10 ? dateStr : new Date().toISOString().slice(0, 10);
  const year = parseInt(ref.slice(0, 4));
  const mmdd = ref.slice(5, 7) + ref.slice(8, 10);
  const cutoff = propertyType === "land" || propertyType === "land_farmland" ? "0531" : "0430";
  return mmdd < cutoff ? String(year - 1) : String(year);
}

/**
 * 조회된 실제 공시일(noticeDate, YYYYMMDD)이 평가기준일(referenceDate, YYYY-MM-DD)보다
 * 늦은가 — true면 평가기준일 시점에 해당 공시가격이 아직 고시 전이었음을 뜻한다.
 * 실측 데이터 없이 한 번의 조회로 공시연도 과대선택을 정확히 검증한다.
 */
export function isNoticeAfterReference(noticeDate: string, referenceDate: string): boolean {
  const ref = (referenceDate ?? "").replace(/-/g, "");
  return ref.length === 8 && noticeDate.length === 8 && noticeDate > ref;
}

/**
 * 당해분 확인 조회 응답의 **실제** 공시일(YYYYMMDD) — 쓸 수 없는 응답이면 null(리뷰 G-1 (나)).
 * 응답 연도 = 요청한 당해 연도 · 가격 있음 · 공시일이 실제값(추정 아님)일 때만 돌려준다.
 * 기준일과의 비교(`isNoticeAfterReference`)는 호출부가 한다 — `LandPriceLookupField`·이 훅·`HousingStdPriceLookupField`·
 * `PointBlock`(3시점)이 같은 판정을 쓴다. 개별주택 추정 공시일(`announcedDateEstimated`)은 확인 불가라 null이다.
 * NED `pblntfDe`는 "YYYY-MM-DD"(2026-11-30 실호출) — 대시를 걷어 비교한다.
 */
export function currentYearNoticeDate(
  ok: boolean,
  json: { error?: unknown; price?: number; pricePerSqm?: number; year?: unknown; announcedDate?: unknown; announcedDateEstimated?: boolean } | null | undefined,
  currentYear: string,
): string | null {
  if (!ok || !json || json.error || json.announcedDateEstimated) return null;
  if (!((json.price ?? json.pricePerSqm ?? 0) > 0) || String(json.year ?? "") !== currentYear) return null;
  const d = String(json.announcedDate ?? "").replace(/-/g, "");
  return /^\d{8}$/.test(d) ? d : null;
}

export function useStandardPriceLookup(defaultPropertyType = "housing") {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(() => getDefaultPriceYear("", defaultPropertyType));
  /**
   * 연도 목록 — 올해부터 1985년까지, 단 현재 연도 상태가 그보다 이르면 그 연도까지 넓힌다.
   * 기준일로 정한 연도(예: 1985-01-01 → 1984)가 목록에 없으면 `<select>`가 첫 항목(올해)을 보여 주면서 조회는 숨은 상태 연도로 나가
   * 화면과 조회 연도가 어긋났다(2026-12-22 실측). 계획서: docs/00-pm/std-price-year-pre1985.plan.md (Q-1 a)
   */
  const lowestYear = Math.min(1985, Number(year) || 1985);
  const yearOptions = Array.from({ length: currentYear - lowestYear + 1 }, (_, i) => String(currentYear - i));
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<LookupMsg | null>(null);
  const [announcedLabel, setAnnouncedLabel] = useState<string>("");
  /** 마지막 조회 결과의 실제 공시일자 (YYYYMMDD) — 평가기준일 경계 검증용 */
  const [noticeDate, setNoticeDate] = useState<string>("");
  /** 마지막 land 조회의 필지면적(㎡). await lookup() 직후 동기적으로 읽어 면적 자동 채움에 사용. */
  const lastAreaRef = useRef<number | null>(null);
  /** 마지막 조회로 채운 연도 — 당해분으로 바꿔 채웠으면 당해 연도. await lookup() 직후 동기적으로 읽는다. */
  const lastYearRef = useRef<string>("");
  /**
   * 조회 순번 — `lookup`이 시작할 때와 `invalidate()`가 불릴 때 올린다. await 뒤 순번이 바뀌었으면
   * 그 응답은 낡은 입력(바뀌기 전 기준일·연도)으로 받은 것이라 칸·연도·메시지에 반영하지 않는다
   * (늦게 온 응답이 새 기준일로 다시 정한 연도를 옛 기준일의 당해 연도로 덮지 않게).
   */
  const seqRef = useRef(0);
  /** 조회 입력(기준일·연도 기준)이 바뀌었을 때 호출부가 부른다 — 진행 중 조회의 응답을 버린다. */
  const invalidate = useCallback(() => {
    seqRef.current += 1;
  }, []);

  async function lookup(opts: LookupOptions): Promise<number | null> {
    if (!opts.jibun) {
      setMsg({ text: "먼저 소재지를 검색·선택하세요. (지번 주소 필요)", kind: "err" });
      return null;
    }

    const seq = ++seqRef.current;
    setLoading(true);
    setMsg(null);
    lastAreaRef.current = null;
    lastYearRef.current = "";

    try {
      const apiType = opts.propertyType === "land_farmland" ? "land" : opts.propertyType;
      const lookupYear = opts.year ?? year;
      const params = new URLSearchParams({
        jibun: opts.jibun,
        propertyType: apiType,
        year: lookupYear,
      });
      if (opts.dong) params.set("dong", opts.dong);
      if (opts.ho) params.set("ho", opts.ho);
      if (opts.requireUnit) params.set("requireUnit", "1");

      const res = await fetch(`/api/address/standard-price?${params}`);
      let data = await res.json();

      if (!res.ok) {
        setMsg({ text: data?.error?.message ?? "공시가격 조회 실패", kind: "err" });
        setAnnouncedLabel("");
        return null;
      }

      let filledYear = lookupYear;
      let upgraded = false;
      const ref = opts.currentYearIfPublishedBy ?? "";
      const refYear = /^\d{4}-\d{2}-\d{2}$/.test(ref) ? ref.slice(0, 4) : "";
      /**
       * 앞 연도 조회인데 당해분이 기준일 현재 이미 공시됐으면 당해분을 쓴다(리뷰 G-1 (나) — `LandPriceLookupField`와 같은 처리).
       * 고정 경계(토지 5/31·주택 4/30)는 법정기한일 뿐이라 실제 공시일이 빠른 해는 그 사이 기준일에 전년도가 추천된다.
       * 응답 공시일 ≤ 기준일로 **확인될 때만** 바꾼다 — 확인 실패·미확인이면 앞 연도 값을 그대로 쓴다.
       */
      if ((data.price ?? data.pricePerSqm ?? 0) > 0 && refYear && Number(lookupYear) < Number(refYear)) {
        try {
          params.set("year", refYear);
          const curRes = await fetch(`/api/address/standard-price?${params}`);
          const cur = await curRes.json();
          const d = currentYearNoticeDate(curRes.ok, cur, refYear);
          if (d && !isNoticeAfterReference(d, ref)) {
            data = cur;
            filledYear = refYear;
            upgraded = true;
          }
        } catch { /* 당해분 확인 실패 — 앞 연도 값을 그대로 쓴다 */ }
      }

      if (seq !== seqRef.current) {
        setAnnouncedLabel("");
        setMsg({ text: "조회하는 사이 기준일이 바뀌어 결과를 채우지 않았습니다 — 다시 조회하세요.", kind: "err" });
        return null;
      }

      const price = data.price ?? data.pricePerSqm ?? 0;
      if (price > 0) {
        // NED 공시일은 "YYYY-MM-DD" — 대시를 걷어야 실제 공시일로 읽힌다(종전엔 늘 아래 추정일로 떨어졌다).
        const announcedDate = String(data.announcedDate ?? "").replace(/-/g, "");
        // 공시일을 모르면 법정 공시기한(토지 5/31·주택 4/30)으로 추정 — `getDefaultPriceYear` 경계와 같다.
        const effectiveDate = announcedDate.length === 8
          ? announcedDate
          : data.priceType === "land_price" ? `${filledYear}0531` : `${filledYear}0430`;
        const typeName =
          data.priceType === "apart_housing_price" ? "공동주택" :
          data.priceType === "indvd_housing_price" ? "개별주택" :
          data.priceType === "land_price" ? "개별공시지가" : "공시가격";
        const d = effectiveDate;
        const pubDate = `${d.slice(0, 4)}.${parseInt(d.slice(4, 6), 10)}.${parseInt(d.slice(6, 8), 10)}.`;
        setAnnouncedLabel(`${typeName} 공시일 : ${pubDate}`);
        setNoticeDate(d.length === 8 ? d : "");
        lastAreaRef.current =
          typeof data.area === "number" && data.area > 0 ? data.area : null;
        lastYearRef.current = filledYear;
        if (upgraded) setYear(filledYear);
        const legacyName = legacyLdCodeNmOf(data);
        setMsg({
          text: `${data.message ?? "조회 성공"}: ${price.toLocaleString("ko-KR")}` +
            (upgraded ? " — 기준일 현재 당해분이 공시되어 있어 당해분을 채웠습니다." : "") +
            (legacyName ? ` — ${legacyLookupNote(legacyName)}` : ""),
          kind: "ok",
        });
        return price;
      }

      setAnnouncedLabel("");
      setMsg({ text: "가격 정보 없음 — 직접 입력해주세요.", kind: "err" });
      return null;
    } catch {
      setAnnouncedLabel("");
      setMsg({ text: "네트워크 오류 — 직접 입력해주세요.", kind: "err" });
      return null;
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setMsg(null);
    setAnnouncedLabel("");
    setNoticeDate("");
  }

  return { loading, msg, year, setYear, yearOptions, announcedLabel, noticeDate, lastAreaRef, lastYearRef, lookup, reset, invalidate };
}
