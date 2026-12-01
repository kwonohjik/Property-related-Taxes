/**
 * 건물 기준시가 리뷰 2026-11 F-19 — 연도 변경 시 용도번호를 이름으로 따라가는 leaf 의 격자 불변식.
 * 화면 경로(폼 렌더→계산)는 __tests__/components/bsp-usage-year-carry.anchor.test.tsx.
 */
import { describe, it, expect } from "vitest";
import {
  carryUsageNo,
  carryUsagesOnYearChange,
  mergeUsageNotices,
  usageCarryNotice,
  usageIndexYearOf,
  visibleUsageNotices,
} from "@/lib/calc/building-std-usage-year-carry";
import { emptyCompositePart } from "@/lib/calc/building-std-price-form";
import {
  findUsageNoByLabel,
  listUsageOptions,
  resolveUsageIndex,
  resolveUsageLabel,
} from "@/lib/tax-engine/data/building-standard-price";

const YEARS = Array.from({ length: 26 }, (_, i) => 2001 + i);

describe("carryUsageNo — 연도쌍 × 번호 전수 격자", () => {
  it("이동은 항상 같은 이름 · 유지는 같은 이름이거나(같은 번호·같은 지수) · 해제는 동명도 지수 동일 같은 번호도 없다", () => {
    let moved = 0;
    let keptByNotation = 0;
    let cleared = 0;
    for (const a of YEARS) {
      for (const b of YEARS) {
        for (const o of listUsageOptions(a)) {
          const c = carryUsageNo(a, b, String(o.no));
          if (c.kind === "moved") {
            moved++;
            expect(resolveUsageLabel(b, Number(c.usageNo))).toBe(o.label);
            expect(c.usageNo).not.toBe(String(o.no));
            expect(findUsageNoByLabel(b, o.label)).toBe(Number(c.usageNo));
          } else if (c.kind === "kept") {
            expect(c.usageNo).toBe(String(o.no));
            if (resolveUsageLabel(b, o.no) !== o.label) {
              keptByNotation++;
              // 이름이 다른데 유지하는 경우는 동명이 없고 지수가 같을 때뿐 — 금액이 변하지 않는다
              expect(findUsageNoByLabel(b, o.label)).toBeUndefined();
              expect(resolveUsageIndex(b, o.no)).toBe(o.index);
            }
          } else if (c.kind === "cleared") {
            cleared++;
            expect(c.usageNo).toBe("");
            expect(findUsageNoByLabel(b, o.label)).toBeUndefined();
            expect(resolveUsageIndex(b, o.no) === o.index && resolveUsageLabel(b, o.no) !== undefined).toBe(false);
          } else {
            // reset = 새 연도에 그 번호/표가 없는 종전 가드와 같은 경우 — 격자(두 연도 모두 표 있음)에서는 해제로 간다
            throw new Error(`unexpected reset ${a}->${b} #${o.no}`);
          }
        }
      }
    }
    // 격자가 비어 있지 않다(전수 실측 2026-12-01: 이동 9,730 · 표기 유지 · 해제 13,650)
    expect(moved).toBeGreaterThan(9000);
    expect(keptByNotation).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(13000);
  });

  it("같은 연도로의 변경은 항상 유지", () => {
    for (const y of YEARS) for (const o of listUsageOptions(y)) expect(carryUsageNo(y, y, String(o.no))).toEqual({ usageNo: String(o.no), kind: "kept" });
  });
});

describe("carryUsageNo — 개별 사례", () => {
  it("2017 #29 오피스텔(140) → 2018 #28(140) — 지수 동일 이동은 안내 없음", () => {
    const c = carryUsageNo(2017, 2018, "29");
    expect(c).toMatchObject({ kind: "moved", usageNo: "28", fromIndex: 140, toIndex: 140 });
    expect(usageCarryNotice("건물 용도", 2017, 2018, c)).toBeUndefined();
  });

  it("2013 #31 → 2014 #34 — 지수가 달라지는 이동은 안내", () => {
    const c = carryUsageNo(2013, 2014, "31");
    expect(c).toMatchObject({ kind: "moved", usageNo: "34", fromIndex: 90, toIndex: 100 });
    expect(usageCarryNotice("건물 용도", 2013, 2014, c)).toContain("#31");
  });

  it("2013 #3 → 2014: 같은 이름 없음 · 같은 번호 지수 다름 → 해제 + 안내", () => {
    const c = carryUsageNo(2013, 2014, "3");
    expect(c.kind).toBe("cleared");
    expect(usageCarryNotice("건물 용도", 2013, 2014, c)).toContain("선택을 해제했습니다");
  });

  it("2009 #6 「여관」 → 2010 「여관(모텔 포함)」 — 표기만 바뀐 같은 번호(지수 110 동일)는 유지·안내 없음", () => {
    const c = carryUsageNo(2009, 2010, "6");
    expect(c).toEqual({ usageNo: "6", kind: "kept" });
  });

  it("빈 값·새 연도 미확정·표 없음", () => {
    expect(carryUsageNo(2017, 2018, "")).toEqual({ usageNo: "", kind: "kept" });
    expect(carryUsageNo(2017, undefined, "29")).toEqual({ usageNo: "", kind: "reset" });
    expect(carryUsageNo(2017, 1999, "29")).toEqual({ usageNo: "", kind: "reset" });
  });

  it("이전 연도 미확정이면 종전처럼 번호 존재만 본다", () => {
    expect(carryUsageNo(undefined, 2018, "29")).toEqual({ usageNo: "29", kind: "kept" });
    expect(carryUsageNo(undefined, 2018, "99")).toEqual({ usageNo: "", kind: "reset" });
  });
});

describe("carryUsagesOnYearChange — 축별 필드", () => {
  const part = { ...emptyCompositePart(), usageNo: "29", acqUsageNo: "29" };
  const f = { acqUsageNo: "29", transUsageNo: "29", valUsageNo: "29", compositeParts: [part] };

  it("취득 축은 acqUsageNo 와 부분의 취득시 용도만", () => {
    const r = carryUsagesOnYearChange(f, "acquisition", 2017, 2018, "취득당시 용도");
    expect(r.singleKey).toBe("acqUsageNo");
    expect(r.singleUsageNo).toBe("28");
    expect(r.compositeParts[0]).toMatchObject({ usageNo: "29", acqUsageNo: "28" });
  });

  it("양도 축은 transUsageNo 와 부분의 양도시 용도만", () => {
    const r = carryUsagesOnYearChange(f, "transfer", 2017, 2018, "양도당시 용도");
    expect(r.singleKey).toBe("transUsageNo");
    expect(r.singleUsageNo).toBe("28");
    expect(r.compositeParts[0]).toMatchObject({ usageNo: "28", acqUsageNo: "29" });
  });

  it("평가 축은 valUsageNo 와 부분의 usageNo", () => {
    const r = carryUsagesOnYearChange(f, "valuation", 2017, 2018, "건물 용도");
    expect(r.singleKey).toBe("valUsageNo");
    expect(r.compositeParts[0].usageNo).toBe("28");
  });

  it("바뀐 부분이 없으면 부분 배열 참조를 그대로 돌려준다", () => {
    const r = carryUsagesOnYearChange(f, "valuation", 2023, 2024, "건물 용도");
    expect(r.compositeParts).toBe(f.compositeParts);
    expect(r.notices).toEqual([]);
  });

  it("부분 해제 안내에는 부분 번호가 붙는다", () => {
    const g = { ...f, compositeParts: [{ ...part, usageNo: "3" }] };
    const r = carryUsagesOnYearChange(g, "valuation", 2013, 2014, "건물 용도");
    expect(r.compositeParts[0].usageNo).toBe("");
    expect(r.notices.some((n) => n.text.startsWith("복합 부분 1 건물 용도"))).toBe(true);
  });
});

describe("usageIndexYearOf", () => {
  it("취득 축만 ≤2000 을 2001 로 접는다", () => {
    expect(usageIndexYearOf("acquisition", "1995")).toBe(2001);
    expect(usageIndexYearOf("transfer", "1995")).toBe(1995);
    expect(usageIndexYearOf("valuation", "")).toBeUndefined();
  });
});

describe("안내 보관 — 축별 갱신 · 값이 바뀌면 사라짐 (리뷰 보정)", () => {
  const part = { ...emptyCompositePart(), structureKey: "rc", floorArea: "100" };
  const base = { acqUsageNo: "", transUsageNo: "", valUsageNo: "", compositeParts: [part] };

  it("취득 축 안내는 양도 축 갱신으로 지워지지 않는다", () => {
    // 2013 #3 → 2014: 같은 이름 없음 → 해제 안내
    const acq = carryUsagesOnYearChange({ ...base, acqUsageNo: "3" }, "acquisition", 2013, 2014, "취득당시 용도");
    expect(acq.notices).toHaveLength(1);
    let entries = mergeUsageNotices([], "acquisition", acq.notices);
    const trans = carryUsagesOnYearChange({ ...base, transUsageNo: "" }, "transfer", 2013, 2014, "양도당시 용도");
    entries = mergeUsageNotices(entries, "transfer", trans.notices);
    expect(visibleUsageNotices(entries, base)).toHaveLength(1);
  });

  it("같은 축을 다시 바꾸면 그 축의 안내만 새 것으로 바뀐다", () => {
    const acq = carryUsagesOnYearChange({ ...base, acqUsageNo: "3" }, "acquisition", 2013, 2014, "취득당시 용도");
    const first = mergeUsageNotices([], "acquisition", acq.notices);
    expect(mergeUsageNotices(first, "acquisition", [])).toEqual([]);
  });

  it("사용자가 용도를 다시 고르면(값 변경) 안내가 사라진다", () => {
    const acq = carryUsagesOnYearChange({ ...base, acqUsageNo: "3" }, "acquisition", 2013, 2014, "취득당시 용도");
    const entries = mergeUsageNotices([], "acquisition", acq.notices);
    expect(visibleUsageNotices(entries, base)).toHaveLength(1);
    expect(visibleUsageNotices(entries, { ...base, acqUsageNo: "5" })).toEqual([]);
  });

  it("복합 부분 안내는 부분을 추가·삭제하거나 그 칸을 고르면 사라진다", () => {
    const g = { ...base, compositeParts: [{ ...part, usageNo: "3" }] };
    const r = carryUsagesOnYearChange(g, "valuation", 2013, 2014, "건물 용도");
    const entries = mergeUsageNotices([], "valuation", r.notices);
    const after = { ...base, compositeParts: r.compositeParts };
    expect(visibleUsageNotices(entries, after)).toHaveLength(1);
    expect(visibleUsageNotices(entries, { ...after, compositeParts: [...r.compositeParts, part] })).toEqual([]);
    expect(visibleUsageNotices(entries, { ...after, compositeParts: [{ ...r.compositeParts[0], usageNo: "5" }] })).toEqual([]);
  });
});
