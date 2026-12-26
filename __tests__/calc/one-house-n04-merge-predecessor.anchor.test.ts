/**
 * anchor — 1세대1주택 3차 리뷰 N-04: §155④⑤ 합가 선후는 「기존주택의 연장」이면 헐기 전 취득일로 가린다.
 * 양도 주택 쪽 = 서면-2017-법령해석재산-647(법령해석과-1128) 사실관계. 상대 쪽은 정면 해석 없음 → 성립 + 확인 필요(결정 2026-12-26).
 */
import { describe, it, expect } from "vitest";
import { observeCase } from "./one-house-rulings/harness";
import type { RulingCase } from "./one-house-rulings/harness";

const observe = (form: RulingCase["form"], today: string) =>
  observeCase({ id: "n04", docNo: "-", docDate: "-", basis: "era", today, summary: "-", bucket: "match", form });

const counterpart = (origin: Record<string, unknown>) =>
  observe(
    {
      isOneHousehold: true,
      isFirstTransferredInMerge: true,
      transferDate: "2026-06-15",
      contractTotalPrice: "800000000",
      marriageDate: "2020-05-01",
      asset: { assetKind: "housing", acquisitionDate: "2015-03-01" },
      houses: [{ id: "b", region: "capital", mergeOrigin: "counterpart_side", ...origin }],
    } as RulingCase["form"],
    "2026-06-15",
  );

const selling = (rebuild: Record<string, unknown>) =>
  observe(
    {
      isOneHousehold: true,
      isFirstTransferredInMerge: true,
      transferDate: "2017-02-20",
      contractTotalPrice: "300000000",
      marriageDate: "2014-10-04",
      asset: { assetKind: "housing", ...rebuild },
      houses: [{ id: "b", region: "capital", acquisitionDate: "2010-01-01", mergeOrigin: "counterpart_side", acquisitionOrigin: "general" }],
    } as RulingCase["form"],
    "2017-02-20",
  );

describe("N-04 합가 선후 — 상대 쪽 재건축 행", () => {
  it.each(["self_rebuild", "original_member_house"])("%s: 혼인 전 보유 → 혼인합가 비과세 + 확인 필요", async (kind) => {
    const o = await counterpart({ acquisitionDate: "2022-01-10", acquisitionOrigin: kind, rightAcquisitionDate: "2016-01-01" });
    expect(o.isExempt, JSON.stringify(o)).toBe(true);
    expect(o.appliedExceptions).toContain("155-5-marriage-merge");
    expect(JSON.stringify(o)).toContain("merge-predecessor");
  });
  it("일반 취득 2022 → 종전대로 혼인 후 취득(과세)", async () => {
    const o = await counterpart({ acquisitionDate: "2022-01-10", acquisitionOrigin: "general" });
    expect(o.isExempt).toBe(false);
  });
});

describe("N-04 합가 선후 — 양도 주택(법령해석과-1128)", () => {
  it("헐기 전 2014-06-16 · 혼인 2014-10-04 · 완공 2015-01-22 → 비과세", async () => {
    const o = await selling({ acquisitionDate: "2015-01-22", sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2014-06-16" });
    expect(o.isExempt, JSON.stringify(o)).toBe(true);
    expect(o.appliedExceptions).toContain("155-5-marriage-merge");
  });
  it("재건축 선언 없이 2015-01-22 취득 → 과세", async () => {
    const o = await selling({ acquisitionDate: "2015-01-22" });
    expect(o.isExempt).toBe(false);
  });
});
