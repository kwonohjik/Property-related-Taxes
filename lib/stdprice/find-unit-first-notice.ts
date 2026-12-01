/**
 * 선택한 호가 처음 고시된 고시일자 찾기 — 영 §164⑥ 「해당 자산에 대하여 … 최초로 고시한 기준시가」.
 *
 * 시군구가 2005년부터 고시됐어도 이 호(신축 오피스텔 등)는 그 뒤에야 처음 나올 수 있다. 라우트는 한 번에 고시일자
 * 3개까지만 받으므로(`MAX_DATES`) 기준 고시일 이후 고시분을 3개씩 오름차순으로 끊어 조회한다 — 처음 나온 고시분에서 멈춘다.
 *
 * 같은 호 판정은 건물명·동·층구분·층·호 **다섯 개가 모두 같을 때만**이다(`key`는 요청한 고시일 조합에 따라 형식이 달라진다).
 * 건물명 표기가 바뀐 호는 못 찾고 null이다 — 인접 호·유사 호로 대신하지 않는다(strict-match-or-null).
 */
import type {
  CommercialStdPriceResponse,
  CommercialStdPriceUnitEntry,
} from "@/app/api/address/commercial-standard-price/route";

/** 라우트가 한 번에 받는 고시일자 수(`route.ts` MAX_DATES와 같다). */
export const COMMERCIAL_STDPRICE_MAX_DATES = 3;

export interface UnitFirstNotice {
  date: string;
  price: { price: number; ea: number; sa: number };
}

function sameUnit(a: CommercialStdPriceUnitEntry, b: CommercialStdPriceUnitEntry): boolean {
  return (
    a.buildingName === b.buildingName &&
    a.dong === b.dong &&
    a.floorClass === b.floorClass &&
    a.floor === b.floor &&
    a.ho === b.ho
  );
}

export async function findUnitFirstNotice(args: {
  unit: CommercialStdPriceUnitEntry;
  /** 이 날짜 **이후** 고시분만 본다(그 고시분까지는 이미 조회해 이 호가 없음을 안다). */
  afterDate: string;
  availableDates: readonly string[];
  fetchDates: (dates: string[]) => Promise<CommercialStdPriceResponse>;
}): Promise<UnitFirstNotice | null> {
  const candidates = args.availableDates.filter((d) => d > args.afterDate).sort();
  for (let i = 0; i < candidates.length; i += COMMERCIAL_STDPRICE_MAX_DATES) {
    const chunk = candidates.slice(i, i + COMMERCIAL_STDPRICE_MAX_DATES);
    const body = await args.fetchDates(chunk);
    // 오류 본문(success:false · units 없음)을 「이 호 없음」으로 읽지 않는다 — 못 찾음과 조회 실패는 다르다.
    if (!body || body.success !== true || !Array.isArray(body.units)) throw new Error("조회에 실패했습니다.");
    const match = body.units.find((u) => !u.ambiguous && sameUnit(u, args.unit));
    if (!match) continue;
    for (const d of chunk) {
      const price = match.prices[d];
      if (price) return { date: d, price };
    }
  }
  return null;
}
