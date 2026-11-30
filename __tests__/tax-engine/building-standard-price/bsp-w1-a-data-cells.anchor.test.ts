/**
 * 건물 기준시가 리뷰(2026-11-30) 묶음 A — 데이터표 셀 anchor (F-7·F-8·F-9·F-10·F-45)
 *
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md 「상세」 F-7·F-8·F-9·F-10·F-45.
 *
 * - F-7  2021 위치지수 #17(120만~160만원 미만) = 107
 *        「2021 건물기준시가 계산방법 해설서」 38쪽 위치지수표 #17=107 · 6쪽 「위치지수 조정 내용」(2020→2021)은 #25~30만 조정
 *        · 61쪽 계산사례 가(시멘트블록조) 위치지수 1.07 → 기준시가 17,670,000원.
 *        「2022 건물기준시가 계산방법 해설서」 「위치지수 조정 내용」 #17 2021년 107 → 2022년 108.
 * - F-8  2025 위치지수 #13(50만~65만원 미만) = 97
 *        「2025년 건물 기준시가 계산방법 해설」(국세청 2025.2. 발간, 고시 제2024-38호) 2쪽 「위치지수 조정 내용」
 *        #11 94→93 · #12 96→94 · #13 98→97, 32쪽 위치지수표 #13=97.
 *        「2026년 건물 기준시가 계산방법 해설」 「1. 2025.1.1. 시행」 절 92쪽 위치지수표 #13=97(교차 확인).
 * - F-9  2011 용도지수표 꼬리 — 국세청 고시 제2010-38호 6쪽: #43 분뇨 60 · #44 자동차 70 · #45 주차장 60
 *        · #46 동·식물관련시설 40 · IV #47 기계식주차.
 * - F-10 2003·2004 #28 = 「제1종 근린생활시설 - 일반목욕장(찜질방 포함)」 110, 면적 구간 없음
 *        (「2022 건물기준시가 계산방법 해설서」 2004 표 282쪽 · 2003 표 292쪽). 라벨만 정정 — 지수 불변.
 * - F-45 2006 #10 운수시설 · #11 일반상점 (「건물 기준시가 계산방법 해설(2006)」 8쪽 ·
 *        「2022 건물기준시가 계산방법 해설서」 2006 표 260쪽). 라벨만 맞바꿈 — 지수 불변.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import {
  resolveLocationIndex,
  resolveUsageIndex,
  resolveUsageLabel,
  listUsageOptions,
} from "@/lib/tax-engine/data/building-standard-price";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";

/** §164⑧ 제1산식(동일연도·취득전기) 입력 — 위치지수 축을 없애려고 취득·양도·전기 공시지가를 같게 둔다. */
function sec164_8Input(year: number, usageNo: number): BuildingStandardPriceInput {
  return {
    taxType: "transfer",
    floorArea: 100,
    builtYear: 2000,
    acquisitionYear: year,
    transferYear: year,
    holdingMonths: 6,
    adjustMonths: 12,
    acquisition: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    transfer: { structureKey: "rc", usageNo, landPricePerM2: 1_000_000 },
    prevLandPricePerM2: 1_000_000,
  };
}

/** 라벨 접두로 그 해 용도번호를 찾는다(번호가 바뀌어도 같은 용도를 고르는 화면 경로와 같다). */
function usageNoByLabel(year: number, prefix: string): number {
  const opt = listUsageOptions(year).find((o) => o.label.startsWith(prefix));
  if (!opt) throw new Error(`${year}년 용도표에 「${prefix}」 없음`);
  return opt.no;
}

describe("F-7 2021 위치지수 #17 = 107", () => {
  it("경계: 1,199,999 → 105 / 1,200,000·1,599,999 → 107 / 1,600,000 → 110", () => {
    expect(resolveLocationIndex(2021, 1_199_999)).toBe(105);
    expect(resolveLocationIndex(2021, 1_200_000)).toBe(107);
    expect(resolveLocationIndex(2021, 1_599_999)).toBe(107);
    expect(resolveLocationIndex(2021, 1_600_000)).toBe(110);
  });

  // 해설 사례는 양도(조정률 미적용) — 양도시점 2021 단일 산정으로 재현한다.
  it("2021 해설서 61쪽 계산사례 가(시멘트블록조·공장 #48·1,510,000원·1998 신축·95㎡) = 17,670,000원", () => {
    const r = calcBuildingStandardPrice({
      taxType: "transfer",
      floorArea: 95,
      builtYear: 1998,
      acquisitionYear: 2020,
      transferYear: 2021,
      acquisition: { structureKey: "cement_block", usageNo: 48, landPricePerM2: 1_510_000 },
      transfer: { structureKey: "cement_block", usageNo: 48, landPricePerM2: 1_510_000 },
    });
    expect(r.transfer?.locationIndex).toBe(107);
    expect(r.transfer?.pricePerM2).toBe(186_000);
    expect(r.transfer?.standardPrice).toBe(17_670_000);
  });
});

describe("F-8 2025 위치지수 #13 = 97", () => {
  it("경계: 499,999 → 94 / 500,000·649,999 → 97 / 650,000 → 100", () => {
    expect(resolveLocationIndex(2025, 499_999)).toBe(94);
    expect(resolveLocationIndex(2025, 500_000)).toBe(97);
    expect(resolveLocationIndex(2025, 649_999)).toBe(97);
    expect(resolveLocationIndex(2025, 650_000)).toBe(100);
  });

  it("2024 #13 = 98 은 그대로(2024→2025 조정으로 내려간 구간)", () => {
    expect(resolveLocationIndex(2024, 500_000)).toBe(98);
  });

  // 양도시점 2025 단일 산정(조정률 미적용): 신축가격기준액 × 구조 × 용도 × 위치 0.97 × 잔가율 → 1,000원 미만 절사.
  it("양도 2025·rc·용도 #1·600,000원·2025 신축·100㎡ — 위치지수 97 반영", () => {
    const r = calcBuildingStandardPrice({
      taxType: "transfer",
      floorArea: 100,
      builtYear: 2025,
      acquisitionYear: 2024,
      transferYear: 2025,
      acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 600_000 },
      transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 600_000 },
    });
    const t = r.transfer!;
    expect(t.locationIndex).toBe(97);
    const raw = (t.basePrice * t.structureIndex! * t.usageIndex! * 97 * t.residualRate) / 1_000_000;
    expect(t.pricePerM2).toBe(Math.floor(raw / 1_000) * 1_000);
    expect(t.standardPrice).toBe(t.pricePerM2! * 100);
  });
});

describe("F-9 2011 용도지수표 꼬리 = 고시 제2010-38호 6쪽", () => {
  it("#43 분뇨 60 · #44 자동차 70 · #45 주차장 60 · #46 동·식물관련시설 40", () => {
    expect(resolveUsageLabel(2011, 43)).toMatch(/^분뇨처리시설/);
    expect(resolveUsageIndex(2011, 43)).toBe(60);
    expect(resolveUsageLabel(2011, 44)).toMatch(/^자동차매매장/);
    expect(resolveUsageIndex(2011, 44)).toBe(70);
    expect(resolveUsageLabel(2011, 45)).toMatch(/^주차장/);
    expect(resolveUsageIndex(2011, 45)).toBe(60);
    expect(resolveUsageLabel(2011, 46)).toMatch(/^동·식물관련시설/);
    expect(resolveUsageIndex(2011, 46)).toBe(40);
    expect(resolveUsageIndex(2011, 47)).toBeUndefined(); // #47 기계식주차(D9)
  });

  it("2011 선택 목록 = 46항목(#1~46 연번)", () => {
    const opts = listUsageOptions(2011);
    expect(opts.map((o) => o.no)).toEqual(Array.from({ length: 46 }, (_, i) => i + 1));
    expect(opts.some((o) => o.index === 40)).toBe(true);
  });

  /** 지수가 맞던 세 용도는 번호만 바뀐다 — 2012→2011 동명 매칭과 2011 단독 금액 불변(수정 전 실측값). */
  it.each([
    [2012, "분뇨", 32_400_000, 35_050_000],
    [2012, "자동차", 32_400_000, 32_800_000],
    [2012, "주차장", 27_800_000, 28_150_000],
    [2011, "분뇨", 27_100_000, 27_700_000],
    [2011, "자동차", 31_600_000, 32_300_000],
    [2011, "주차장", 27_100_000, 27_700_000],
  ])("%i 「%s」 §164⑧: 취득 %i · 양도 %i 불변", (year, prefix, acq, tr) => {
    const r = calcBuildingStandardPrice(sec164_8Input(year, usageNoByLabel(year, prefix)));
    expect(r.acquisition?.standardPrice).toBe(acq);
    expect(r.transfer?.standardPrice).toBe(tr);
  });
});

describe("F-10 2003·2004 #28 = 일반목욕장(면적 구간 없음) — 라벨만, 지수 불변", () => {
  it("라벨에 면적 구간이 없고 지수는 110 / #29 근생 90 / #30 화장시설 90", () => {
    for (const y of [2003, 2004]) {
      expect(resolveUsageLabel(y, 28)).toMatch(/일반목욕장/);
      expect(resolveUsageLabel(y, 28)).not.toMatch(/㎡/);
      expect(resolveUsageIndex(y, 28)).toBe(110);
      expect(resolveUsageIndex(y, 29)).toBe(90);
      expect(resolveUsageIndex(y, 30)).toBe(90);
    }
  });

  it("§164⑧ 금액 불변: 2004 #28(취득전기 2003 #28) · 2005 #28(취득전기 2004 #28 — 같은 번호 110)", () => {
    const r04 = calcBuildingStandardPrice(sec164_8Input(2004, 28));
    expect(r04.acquisition?.standardPrice).toBe(46_500_000);
    expect(r04.transfer?.standardPrice).toBe(46_500_000);
    const r05 = calcBuildingStandardPrice(sec164_8Input(2005, 28));
    expect(r05.acquisition?.standardPrice).toBe(53_800_000);
    expect(r05.transfer?.standardPrice).toBe(57_450_000);
  });
});

describe("F-45 2006 #10 운수시설 · #11 일반상점 — 라벨만, 지수 불변", () => {
  it("#10 운수시설 100 · #11 일반상점 100", () => {
    expect(resolveUsageLabel(2006, 10)).toMatch(/^운수시설/);
    expect(resolveUsageLabel(2006, 11)).toMatch(/^일반상점/);
    expect(resolveUsageIndex(2006, 10)).toBe(100);
    expect(resolveUsageIndex(2006, 11)).toBe(100);
  });

  /** 같은 용도(라벨)를 고르면 번호가 바뀌어도 금액은 그대로다(수정 전 실측값). */
  it.each([
    [2007, "일반상점", 42_100_000, 42_500_000],
    [2007, "운수시설", 42_100_000, 42_500_000],
    [2006, "일반상점", 41_300_000, 43_350_000],
    [2006, "운수시설", 41_300_000, 41_300_000],
  ])("%i 「%s」 §164⑧: 취득 %i · 양도 %i 불변", (year, prefix, acq, tr) => {
    const r = calcBuildingStandardPrice(sec164_8Input(year, usageNoByLabel(year, prefix)));
    expect(r.acquisition?.standardPrice).toBe(acq);
    expect(r.transfer?.standardPrice).toBe(tr);
  });
});
