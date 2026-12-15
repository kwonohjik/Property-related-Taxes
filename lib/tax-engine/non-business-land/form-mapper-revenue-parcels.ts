/**
 * ⑭ 수입금액비율 «필지별 계산»(영 §168의11② 후단) 입력 매핑 — 와이어(전부 문자열) → 엔진 `RevenueParcelInput[]`. `form-mapper-helpers.ts`(비대) 밖의 leaf라 helpers를 import하지 않는다.
 *
 * `nblRevenuePerParcel`이 참이고 행이 **2건 이상**일 때만 만든다 — 그 밖에는 `undefined`(= 키 없음 — 현행과 바이트 동일). 필지 1건은 «합산 1개»와 같아 모드가 비활성이다.
 * 빈칸·형식 오류는 ⑧·⑫가 먼저 막으므로(면적·당해 수입금액·토지가액) 여기서는 변환만 한다. 읽을 수 없는 값이 `0`으로 도달하면 엔진이 그 필지를 미달로 보거나(수입) 면적 합 검사로 던진다(면적) — 차단된 입력이 도달한 경우의 방어다.
 */
import type { RevenueParcelInput } from "./revenue-test.types";

type ParseNumber = (s: string) => number | undefined;
type RawRow = { id?: unknown; landArea?: unknown; currentRevenue?: unknown; currentLandValue?: unknown; priorRevenue?: unknown; priorLandValue?: unknown };

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function buildRevenueParcels(a: Record<string, unknown>, parseNumber: ParseNumber): RevenueParcelInput[] | undefined {
  if (a.nblRevenuePerParcel !== true || !Array.isArray(a.nblRevenueParcels) || a.nblRevenueParcels.length < 2) return undefined;
  return (a.nblRevenueParcels as RawRow[]).map((r) => {
    const priorRevenue = parseNumber(str(r.priorRevenue));
    const priorLandValue = parseNumber(str(r.priorLandValue));
    return {
      id: str(r.id),
      landArea: parseNumber(str(r.landArea)) ?? 0,
      currentRevenue: parseNumber(str(r.currentRevenue)) ?? 0,
      currentLandValue: parseNumber(str(r.currentLandValue)) ?? 0,
      ...(priorRevenue !== undefined ? { priorRevenue } : {}),
      ...(priorLandValue !== undefined ? { priorLandValue } : {}),
    };
  });
}
