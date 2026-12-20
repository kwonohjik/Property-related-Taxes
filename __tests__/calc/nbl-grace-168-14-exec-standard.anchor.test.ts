/**
 * 집행기준 104의3-168의14-3·-15 — 부득이한 사유 유예기간에서 엔진이 가산하지 않는 행.
 *
 *  · -3: 「토지를 취득한 후」 생긴 제한만 인정하는 호(영 §168의14①1·2호 · 칙 §83의5①1·2·7·12호)는 개시일이 취득일보다 앞서면
 *        해당하지 않는다. 엔진은 그 행을 빼고(`resolveGraceIntervals`), ⑧은 개시일 칸에서 막는다. 같은 날은 인정한다.
 *        ①3호(상속)·칙 3호(진입도로) 등 법문에 「취득한 후」가 없는 호는 대상이 아니다.
 *  · -15: 5호(건설 착공)는 착공일이 양도일보다 늦으면(착공 전 양도) 해당하지 않는다. ⑧·⑫ 모두 막는다.
 *
 * 수정 전 실측(probe): 2018-01-01 취득 · 2024-01-01 양도 · 사용제한 개시일 2015-01-01 → 사업용 비율 1(2,191일 전부)·세 기준 모두 충족.
 */
import { describe, it, expect } from "vitest";
import { resolveGraceIntervals } from "@/lib/tax-engine/non-business-land/grace-reason-period";
import { graceRowIssue } from "@/lib/tax-engine/non-business-land/grace-row-issue";
import { meetsPeriodCriteria } from "@/lib/tax-engine/non-business-land/period-criteria";
import { mapAssetToNblInput } from "@/lib/tax-engine/non-business-land/form-mapper";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { refineNonBusinessLandRaw } from "@/lib/api/transfer-tax-schema-nbl-refines";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { allIssues } from "./_helpers/redev-one-house-route";
import { CARRYOVER_BASE, landForm } from "./_helpers/nbl-judgment-menu";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const ctx = { acquisitionDate: d("2018-01-01"), transferDate: d("2024-01-01"), isRealEstateDealerMatter: false };

describe("-3 엔진 — 취득 전 개시일 행은 가산하지 않는다", () => {
  it.each(["use_prohibited", "protected_zone", "building_permit_restricted", "construction_start_restricted", "ownership_litigation", "other_justifiable"] as const)(
    "%s — 개시일이 취득일 하루 전이면 빈 배열 · 취득일 당일이면 그대로",
    (code) => {
      expect(resolveGraceIntervals(code, d("2017-12-31"), d("2023-12-31"), undefined, ctx)).toEqual([]);
      expect(resolveGraceIntervals(code, d("2018-01-01"), d("2023-12-31"), undefined, ctx)).toEqual([{ start: d("2018-01-01"), end: d("2024-01-01") }]); // 종료일 당일까지
    },
  );
  // ①3호(inherited_restricted)는 피상속인 취득일 기준 — `nbl-grace-168-14-3-inherited.anchor.test.ts`
  it.each(["access_road", "public_open_space"] as const)("%s — 법문에 「취득한 후」가 없어 취득 전 개시일도 그대로", (code) => {
    expect(resolveGraceIntervals(code, d("2017-12-31"), d("2023-12-31"), undefined, ctx)).toEqual([{ start: d("2017-12-31"), end: d("2024-01-01") }]);
  });

  it("수정 전 probe 시료 — 개시일 2015-01-01 행이 빠져 비사업용(유예 없음과 같다)", () => {
    const grace = resolveGraceIntervals("use_prohibited", d("2015-01-01"), d("2024-01-01"), undefined, ctx).map((iv) => ({ reasonCode: "use_prohibited" as const, startDate: iv.start, endDate: iv.end }));
    const r = meetsPeriodCriteria([], ctx.acquisitionDate, ctx.transferDate, "other_land", undefined, grace);
    expect(r.meets).toBe(false);
    expect(r.gracePeriodDays).toBe(0);
  });

  it("form-mapper도 같은 행을 뺀다 · 이월과세는 증여자 취득일이 기준(그 뒤 개시일은 남는다)", () => {
    const parse = (s: string) => toOptionalDate(s);
    const map = (asset: Record<string, unknown>, acq: string) =>
      mapAssetToNblInput(asset, { acquisitionDate: d(acq), transferDate: d("2024-01-01"), parseDate: parse, parseNumber: (s) => (s === "" ? undefined : Number(s)) });
    const base = { nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential", acquisitionArea: "100" };
    const row = { reasonCode: "use_prohibited", anchorDate: "2015-01-01", endDate: "2023-12-31", description: "" };
    expect(map({ ...base, nblGracePeriods: [row] }, "2018-01-01")?.gracePeriods).toEqual([]);
    expect(map({ ...base, nblGracePeriods: [row] }, "2012-01-01")?.gracePeriods).toHaveLength(1);
  });
});

describe("-15 엔진 — 착공 전 양도면 5호 전체(취득일+2년 포함)를 가산하지 않는다", () => {
  it("착공일이 양도일 다음 날이면 빈 배열 · 양도일 당일이면 두 구간", () => {
    expect(resolveGraceIntervals("construction_in_progress", undefined, undefined, d("2024-01-02"), ctx)).toEqual([]);
    expect(resolveGraceIntervals("construction_in_progress", undefined, undefined, d("2024-01-01"), ctx)).toHaveLength(2);
  });
});

describe("graceRowIssue — ⑧ 공용 문구", () => {
  const row = { reasonCode: "use_prohibited", anchorDate: "2017-12-31", endDate: "2023-12-31" };
  it("취득 전 개시일 → 개시일 칸 · 집행기준 -3·-4 안내", () => {
    const r = graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", transferDate: "2024-01-01" });
    expect(r?.part).toBe("anchorDate");
    expect(r?.message).toContain("개시일(2017-12-31)이 토지 취득일(2018-01-01)보다 빠릅니다");
    expect(r?.message).toContain("104의3-168의14-3");
    expect(r?.message).toContain("104의3-168의14-4");
    expect(r?.message).not.toContain("영 §168의14①3호");
  });
  it("상속 토지의 ①1호 → ①3호 선택 안내를 덧붙인다 · 칙 1호에는 붙이지 않는다", () => {
    expect(graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", inherited: true })?.message).toContain("「사용제한 토지의 상속 (영 §168의14①3호)」을 선택하세요");
    expect(graceRowIssue({ ...row, reasonCode: "building_permit_restricted" }, 0, { acquisitionDate: "2018-01-01", inherited: true })?.message).not.toContain("①3호");
  });
  it("취득일 당일 개시 · 맥락 없음 · ①3호는 통과", () => {
    expect(graceRowIssue({ ...row, anchorDate: "2018-01-01" }, 0, { acquisitionDate: "2018-01-01" })).toBeNull();
    expect(graceRowIssue(row, 0)).toBeNull();
    expect(graceRowIssue({ ...row, reasonCode: "inherited_restricted" }, 0, { acquisitionDate: "2018-01-01" })).toBeNull();
  });
  it("5호 착공일이 양도일보다 늦으면 착공일 칸 · 같은 날은 통과", () => {
    const r = graceRowIssue({ reasonCode: "construction_in_progress", secondaryDate: "2024-01-02" }, 0, { transferDate: "2024-01-01" });
    expect(r?.part).toBe("secondaryDate");
    expect(r?.message).toContain("착공하기 전에 양도한 토지는 5호에 해당하지 않습니다(집행기준 104의3-168의14-15)");
    expect(graceRowIssue({ reasonCode: "construction_in_progress", secondaryDate: "2024-01-01" }, 0, { transferDate: "2024-01-01" })).toBeNull();
  });
});

describe("⑧ 계산기 — 토지 취득일(2021-01-01) 기준", () => {
  const fields = (over: Partial<AssetForm>, form = {}) => allIssues(landForm(over, form)).map((i) => i.field);
  const g = (anchorDate: string) => ({ nblGracePeriods: [{ reasonCode: "use_prohibited", anchorDate, endDate: "2024-01-01", description: "" }] }) as Partial<AssetForm>;
  it("개시일 2020-12-31 → nblGracePeriods.0.anchorDate · 2021-01-01은 통과", () => {
    expect(fields(g("2020-12-31"))).toContain("nblGracePeriods.0.anchorDate");
    expect(fields(g("2021-01-01"))).not.toContain("nblGracePeriods.0.anchorDate");
  });
  it("이월과세는 증여자 취득일(2012-01-01)이 기준 — 수증일 전이라도 증여자 취득 뒤 개시는 통과", () => {
    expect(fields({ ...CARRYOVER_BASE, ...g("2015-01-01") }, { transferDate: "2023-12-01" })).not.toContain("nblGracePeriods.0.anchorDate");
    expect(fields({ ...CARRYOVER_BASE, ...g("2011-12-31") }, { transferDate: "2023-12-01" })).toContain("nblGracePeriods.0.anchorDate");
  });
  it("5호 착공일 2024-06-02(양도일 2024-06-01 다음 날) → nblGracePeriods.0.secondaryDate", () => {
    const over = { nblGracePeriods: [{ reasonCode: "construction_in_progress", anchorDate: "", endDate: "", secondaryDate: "2024-06-02", description: "" }] } as Partial<AssetForm>;
    expect(fields(over)).toContain("nblGracePeriods.0.secondaryDate");
  });
});

describe("⑫ — 취득 전 개시일은 막지 않는다(축 B 지분은 고칠 칸이 없다 — 엔진이 뺀다) · 착공 전 양도는 막는다", () => {
  const issues = (raw: Record<string, unknown>) => {
    const out: string[] = [];
    refineNonBusinessLandRaw(
      { nblUseDetailedJudgment: true, nblLandType: "other_land", acquisitionDate: "2021-01-01", transferDate: "2024-06-01", ...raw } as never,
      { addIssue: (i: { path?: (string | number)[] }) => out.push((i.path ?? []).join(".")) } as never,
    );
    return out;
  };
  it("취득 전 개시일 → ⑫ 이슈 없음", () => {
    expect(issues({ nblGracePeriods: [{ reasonCode: "use_prohibited", anchorDate: "2015-01-01", endDate: "2023-12-31" }] }).filter((p) => p.startsWith("nblGracePeriods"))).toEqual([]);
  });
  it("착공일 > 양도일 → nblGracePeriods.0.secondaryDate", () => {
    expect(issues({ nblGracePeriods: [{ reasonCode: "construction_in_progress", secondaryDate: "2024-06-02" }] })).toContain("nblGracePeriods.0.secondaryDate");
  });
});
