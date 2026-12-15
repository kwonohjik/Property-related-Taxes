/**
 * NBL 수입금액비율 «필지별 계산»(영 §168의11② 후단) — 계획서 §2 케이스 매트릭스를 **한 표**로 옮긴 것.
 * Pre-Do anchor · 엔진 anchor · ⑫ route 관통 · ⑧↔⑫ parity가 같은 표를 쓴다.
 *
 * 계획서(정본): docs/01-plan/features/nbl-revenue-per-parcel.plan.md §2 · §0(Q-A/Q-B)
 * 법문 오라클: 「…이 경우 당해 토지에서 발생한 수입금액을 토지의 필지별로 구분할 수 있는 경우에는 필지별로 수입금액비율을 계산한다.」
 * 결정(Q-A): 통과 필지 면적만 다목(수입금액비율) 사업용 → 면적 합 비율 → 미달 필지는 호별·나목과 `pickWiderExclusion`으로 넓은 쪽 합성.
 *
 * 공통: 기타토지(잡종지) 1,000㎡ · 일반주거 · 주차장운영업(기준 3%) · 토지가액 필지마다 1억 · 취득 2014-01-01 → 양도 2024-12-31(2024 = 윤년 366일 전부 영위 → 연환산 없음).
 */

/** 폼 필지 행(문자열) — 엔진 쪽 이름은 `RevenueParcelInput`. */
export interface ParcelRowSpec {
  id: string;
  /** ㎡ */
  area: number;
  /** 당해 수입금액 (원) */
  cur: number;
  /** 당해 토지가액 (원). 생략 = 1억 */
  curLv?: number;
  /** 직전 수입금액 (원). 생략 = 입력 없음 */
  prior?: number;
  /** 직전 토지가액 (원). 생략 = 직전 수입이 있으면 1억, 없으면 입력 없음 */
  priorLv?: number;
}

export const LV = 100_000_000;
export const LAND_AREA = 1000;

export interface ParcelCase {
  id: string;
  scenario: string;
  acq?: string;
  transfer?: string;
  /** 당해 사업개시일(자산 단위 공유). 비면 소유 시작부터 영위 */
  start?: string;
  rows: readonly ParcelRowSpec[];
  /** 필지별 pass 기대(행 순서) — 법문 손계산 */
  pass: readonly boolean[];
  /** 면적 합 비율 기대 — 비사업용 면적 / 전체. 전부 통과 = 0 · 전부 미달 = 1 */
  nonBusinessRatio: 0 | 0.4 | 0.3 | 1 | number;
  /** 현행(합산 1개) 엔진 결과 — Pre-Do 실측으로 채운다(방향만: true = 비사업용) */
  currentNonBusiness?: boolean;
}

export const PARCEL_CASES: readonly ParcelCase[] = [
  { id: "R3", scenario: "A 600㎡ 6,000,000(6%) 통과 / B 400㎡ 0 미달 — 합산 3.00%라 현행은 전량 사업용", rows: [{ id: "A", area: 600, cur: 6_000_000 }, { id: "B", area: 400, cur: 0 }], pass: [true, false], nonBusinessRatio: 0.4, currentNonBusiness: false },
  { id: "R4", scenario: "A 4,000,000(4%) 통과 / B 0 미달 — 합산 2.00%라 현행은 전량 비사업용", rows: [{ id: "A", area: 600, cur: 4_000_000 }, { id: "B", area: 400, cur: 0 }], pass: [true, false], nonBusinessRatio: 0.4, currentNonBusiness: true },
  { id: "R5", scenario: "A 3,000,000(3.00% 경계) 통과 / B 2,000,000(2%) 미달 — 합산 2.50%", rows: [{ id: "A", area: 600, cur: 3_000_000 }, { id: "B", area: 400, cur: 2_000_000 }], pass: [true, false], nonBusinessRatio: 0.4, currentNonBusiness: true },
  {
    id: "R8", scenario: "A 당해 2M·직전 4M(②=3.00%) 통과 / B 당해 1M·직전 1M(①②=1%) 미달 — 합산 ②=2.00%",
    rows: [{ id: "A", area: 600, cur: 2_000_000, prior: 4_000_000 }, { id: "B", area: 400, cur: 1_000_000, prior: 1_000_000 }], pass: [true, false], nonBusinessRatio: 0.4, currentNonBusiness: true,
  },
  {
    id: "R9p", scenario: "연환산 경계(영위 306일 공유): A 2,515,069 → 3,000,000 통과 / B 2,515,068 → 2,999,999 미달 — 계획서 R9′의 «필지별 취득일 다름»은 v1 범위 밖이라 공유 영위일수로 같은 경계를 만든다",
    acq: "2023-03-01", transfer: "2023-12-31", rows: [{ id: "A", area: 600, cur: 2_515_069 }, { id: "B", area: 400, cur: 2_515_068 }], pass: [true, false], nonBusinessRatio: 0.4, currentNonBusiness: false,
  },
  {
    id: "R13", scenario: "3필지: A 500㎡ 5,000,000(5%) 통과 / B 300㎡ 0 미달 / C 200㎡ 3,000,000(3%) 통과 — 합산 2.67%",
    rows: [{ id: "A", area: 500, cur: 5_000_000 }, { id: "B", area: 300, cur: 0 }, { id: "C", area: 200, cur: 3_000_000 }], pass: [true, false, true], nonBusinessRatio: 0.3, currentNonBusiness: true,
  },
  { id: "R6", scenario: "전부 통과(6%·4%) — 현행과 동일", rows: [{ id: "A", area: 600, cur: 6_000_000 }, { id: "B", area: 400, cur: 4_000_000 }], pass: [true, true], nonBusinessRatio: 0, currentNonBusiness: false },
  { id: "R7", scenario: "전부 미달(1%·2%) — 현행과 동일", rows: [{ id: "A", area: 600, cur: 1_000_000 }, { id: "B", area: 400, cur: 2_000_000 }], pass: [false, false], nonBusinessRatio: 1, currentNonBusiness: true },
];

// R10(A 간주임대료 31,000,000 → 필지별 통과 / B 0): v1은 필지별 모드에서 간주임대료·공통수입(③1·2호)을 지원하지 않는다(사용자 결정 Q-B) — 표에 넣지 않는다.

const cell = (n: number | undefined): string => (n === undefined ? "" : String(n));

export function parcelFormRows(rows: readonly ParcelRowSpec[]): Array<Record<string, string>> {
  return rows.map((r) => ({
    id: r.id,
    landArea: String(r.area),
    currentRevenue: String(r.cur),
    currentLandValue: String(r.curLv ?? LV),
    priorRevenue: cell(r.prior),
    priorLandValue: cell(r.priorLv ?? (r.prior !== undefined ? LV : undefined)),
  }));
}

/** 같은 입력의 «합산 1개»(현행 · 필지별 OFF) — 당해·직전 금액을 필지에서 더한다. */
export function summedAssetCells(rows: readonly ParcelRowSpec[]): Record<string, string> {
  const sum = (f: (r: ParcelRowSpec) => number | undefined): number | undefined => {
    const v = rows.map(f).filter((x): x is number => x !== undefined);
    return v.length === 0 ? undefined : v.reduce((a, b) => a + b, 0);
  };
  return {
    nblRevenueCurrentRevenue: cell(sum((r) => r.cur)),
    nblRevenueCurrentLandValue: cell(sum((r) => r.curLv ?? LV)),
    nblRevenuePriorRevenue: cell(sum((r) => r.prior)),
    nblRevenuePriorLandValue: cell(sum((r) => r.priorLv ?? (r.prior !== undefined ? LV : undefined))),
  };
}

/** 공통 raw — 필지별 키는 넣지 않는다(= 현행 OFF). */
export function baseRaw(c: Pick<ParcelCase, "acq" | "transfer" | "start">): Record<string, unknown> {
  return {
    nblUseDetailedJudgment: true,
    nblLandType: "other_land",
    nblZoneType: "general_residential",
    acquisitionArea: String(LAND_AREA),
    acquisitionDate: c.acq ?? "2014-01-01",
    transferDate: c.transfer ?? "2024-12-31",
    nblOtherPropertyTaxType: "comprehensive",
    nblOtherHasBuilding: false,
    nblOtherBuildingFloorArea: "",
    nblRevenueBusinessType: "parking_operation",
    nblRevenueCurrentBusinessStartDate: c.start ?? "",
    nblRevenuePriorBusinessDays: "",
    nblGracePeriods: [],
  };
}

/** 현행(합산 1개 — 필지별 키 없음). */
export function offRaw(c: ParcelCase): Record<string, unknown> {
  return { ...baseRaw(c), ...summedAssetCells(c.rows) };
}

/**
 * 필지별 ON — 자산 단위 단일 칸(당해·직전 4칸)은 «화면에서 숨은 stale 값»으로 합산을 그대로 둔다(엔진은 필지별 모드에서 이 칸을 읽지 않는다 — 읽으면 R3이 통과로 뒤집힌다).
 */
export function parcelRaw(c: ParcelCase, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...offRaw(c), nblRevenuePerParcel: true, nblRevenueParcels: parcelFormRows(c.rows), ...extra };
}
