/**
 * 영 §168의14①3호(사용제한 토지의 상속) — 「제1호 및 제2호에 해당되는 토지로서 상속받은 토지: 상속개시일부터 …계산한 기간」.
 *
 *  · 상속인이 상속받은 토지만 해당한다(수유자 제외 — 상속 특례와 같은 선, `docs/00-pm/nbl-bequest-non-heir.plan.md` §1-4).
 *  · 피상속인이 취득한 뒤에 생긴 제한만 인정한다(집행기준 104의3-168의14-1·-3 — 상속받은 토지는 피상속인 취득일 기준). 같은 날은 인정.
 *  · 「상속개시일부터」는 엔진 소유기간 절단이 이미 처리한다(실측: 개시일 2015 · 상속개시 2018 → 유예 일수 2,343일 = 소유기간 전부, 개시일 2018과 같다).
 *  · ⑫는 이 행을 검사하지 않는다 — 축 B 둘째 이후 지분은 첫 카드 유예 행을 자기 취득원인으로 싣고 고칠 칸이 없다(엔진이 그 지분에서 뺀다).
 *
 * 수정 전: ①3호 행은 아무 검사 없이 가산됐다 — 매매 토지에서 ①3호를 고르면 -3(취득 전 제한) 차단을 우회했다.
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
import { landForm } from "./_helpers/nbl-judgment-menu";
import { nblHeirDecedentAcquisitionDateOf } from "@/lib/calc/nbl-unconditional-exemption-status";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const ctx = { acquisitionDate: d("2018-01-01"), transferDate: d("2024-01-01"), isRealEstateDealerMatter: false };

describe("엔진 — ①3호 행", () => {
  it("피상속인 취득일(2010-01-01) 하루 전 개시 → 빈 배열 · 당일 개시 → 그대로(상속개시일 전이어도)", () => {
    const heir = { ...ctx, heirDecedentAcquisitionDate: d("2010-01-01") };
    expect(resolveGraceIntervals("inherited_restricted", d("2009-12-31"), d("2023-12-31"), undefined, heir)).toEqual([]);
    expect(resolveGraceIntervals("inherited_restricted", d("2010-01-01"), d("2023-12-31"), undefined, heir)).toEqual([{ start: d("2010-01-01"), end: d("2024-01-01") }]); // 종료일 당일까지
  });
  it("상속받은 토지가 아니면(피상속인 취득일 없음) 빈 배열", () => {
    expect(resolveGraceIntervals("inherited_restricted", d("2019-01-01"), d("2023-12-31"), undefined, ctx)).toEqual([]);
  });
  it("①1호는 피상속인 취득일과 무관 — 종전대로 토지 취득일 기준", () => {
    const heir = { ...ctx, heirDecedentAcquisitionDate: d("2010-01-01") };
    expect(resolveGraceIntervals("use_prohibited", d("2015-01-01"), d("2023-12-31"), undefined, heir)).toEqual([]);
  });
  it("매매 토지 · 취득 전 제한(2015) · ①3호 선택 — 수정 전엔 사업용(비율 1), 지금은 유예 0일·비사업용", () => {
    const grace = resolveGraceIntervals("inherited_restricted", d("2015-01-01"), d("2024-01-01"), undefined, ctx).map((iv) => ({ reasonCode: "inherited_restricted" as const, startDate: iv.start, endDate: iv.end }));
    const r = meetsPeriodCriteria([], ctx.acquisitionDate, ctx.transferDate, "other_land", undefined, grace);
    expect(r.gracePeriodDays).toBe(0);
    expect(r.meets).toBe(false);
  });
});

describe("form-mapper — 취득원인·피상속인 취득일·수유자", () => {
  const parse = (s: string) => toOptionalDate(s);
  const map = (asset: Record<string, unknown>) =>
    mapAssetToNblInput(asset, { acquisitionDate: d("2018-01-01"), transferDate: d("2024-01-01"), parseDate: parse, parseNumber: (s) => (s === "" ? undefined : Number(s)) })?.gracePeriods;
  const base = {
    nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential", acquisitionArea: "100",
    nblGracePeriods: [{ reasonCode: "inherited_restricted", anchorDate: "2015-01-01", endDate: "2023-12-31", description: "" }],
  };
  it("상속 · 피상속인 2010 취득 → 2015 개시 행 유지", () => {
    expect(map({ ...base, acquisitionCause: "inheritance", decedentAcquisitionDate: "2010-01-01" })).toHaveLength(1);
  });
  it("상속 · 피상속인 2016 취득(개시일 뒤) → 행 제외", () => {
    expect(map({ ...base, acquisitionCause: "inheritance", decedentAcquisitionDate: "2016-01-01" })).toEqual([]);
  });
  it("수유자(상속인 아님) · 매매 → 행 제외", () => {
    expect(map({ ...base, acquisitionCause: "inheritance", decedentAcquisitionDate: "2010-01-01", nonHeirBequest: true })).toEqual([]);
    expect(map({ ...base, acquisitionCause: "purchase" })).toEqual([]);
  });
});

describe("graceRowIssue — ①3호 문구(⑧ 맥락에서만)", () => {
  const row = { reasonCode: "inherited_restricted", anchorDate: "2015-01-01", endDate: "2023-12-31" };
  it("상속 아님 → 개시일 칸 · ①1호·①2호 선택 안내", () => {
    const r = graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", inherited: false });
    expect(r?.part).toBe("anchorDate");
    expect(r?.message).toContain("상속인이 상속받은 토지에만 적용됩니다");
    expect(r?.message).toContain("「법령상 사용 금지·제한 (영 §168의14①1호)」");
  });
  it("피상속인 취득 전 개시 → 개시일 칸 · 집행기준 -1·-3·-4", () => {
    const r = graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", inherited: true, decedentAcquisitionDate: "2015-01-02" });
    expect(r?.part).toBe("anchorDate");
    expect(r?.message).toContain("개시일(2015-01-01)이 피상속인 취득일(2015-01-02)보다 빠릅니다");
    expect(r?.message).toContain("104의3-168의14-1·-3");
    expect(r?.message).toContain("104의3-168의14-4");
  });
  it("통과 — 피상속인 취득일 당일 개시 · 피상속인 취득일 빈 칸(그 칸 검증이 먼저 막는다) · 맥락 없음(⑫)", () => {
    expect(graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", inherited: true, decedentAcquisitionDate: "2015-01-01" })).toBeNull();
    expect(graceRowIssue(row, 0, { acquisitionDate: "2018-01-01", inherited: true, decedentAcquisitionDate: "" })).toBeNull();
    expect(graceRowIssue(row, 0, { transferDate: "2024-01-01" })).toBeNull();
  });
});

describe("⑧ 계산기 — 상속개시 2021-01-01", () => {
  const fields = (over: Partial<AssetForm>) => allIssues(landForm(over)).map((i) => i.field);
  const g = (anchorDate: string) => ({ nblGracePeriods: [{ reasonCode: "inherited_restricted", anchorDate, endDate: "2024-01-01", description: "" }] }) as Partial<AssetForm>;
  const inherited = { acquisitionCause: "inheritance", decedentAcquisitionDate: "2010-01-01", publishedValueAtInheritance: "100000000" } as Partial<AssetForm>;
  it("피상속인 2010-01-01 취득 · 개시 2009-12-31 → 막음 · 2010-01-01(상속개시 전) → 통과", () => {
    expect(fields({ ...inherited, ...g("2009-12-31") })).toContain("nblGracePeriods.0.anchorDate");
    expect(fields({ ...inherited, ...g("2010-01-01") })).not.toContain("nblGracePeriods.0.anchorDate");
  });
  it("매매 · 수유자 → 막음", () => {
    expect(fields(g("2022-01-01"))).toContain("nblGracePeriods.0.anchorDate");
    expect(fields({ ...inherited, nonHeirBequest: true, ...g("2022-01-01") })).toContain("nblGracePeriods.0.anchorDate");
  });
});

describe("⑫ — ①3호 행은 검사하지 않는다(축 B 지분)", () => {
  it("매매 토지의 ①3호 행 → ⑫ 이슈 없음", () => {
    const out: string[] = [];
    refineNonBusinessLandRaw(
      {
        nblUseDetailedJudgment: true, nblLandType: "other_land", acquisitionDate: "2021-01-01", transferDate: "2024-06-01", acquisitionCause: "purchase",
        nblGracePeriods: [{ reasonCode: "inherited_restricted", anchorDate: "2015-01-01", endDate: "2023-12-31" }],
      } as never,
      { addIssue: (i: { path?: (string | number)[] }) => out.push((i.path ?? []).join(".")) } as never,
    );
    expect(out.filter((p) => p.startsWith("nblGracePeriods"))).toEqual([]);
  });
});

describe("nblHeirDecedentAcquisitionDateOf — 배율 초과분 구간·화면 미리보기가 같은 값을 본다", () => {
  const a = (over: Partial<AssetForm>) => ({ acquisitionCause: "inheritance", decedentAcquisitionDate: "2010-01-01", ...over }) as AssetForm;
  it("상속인 → 피상속인 취득일 · 수유자·매매 → 빈 값", () => {
    expect(nblHeirDecedentAcquisitionDateOf(a({}))).toBe("2010-01-01");
    expect(nblHeirDecedentAcquisitionDateOf(a({ nonHeirBequest: true }))).toBe("");
    expect(nblHeirDecedentAcquisitionDateOf(a({ acquisitionCause: "purchase" }))).toBe("");
  });
});
