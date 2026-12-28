/**
 * N-02 anchor (2026-12-22 1주택 판정기 리뷰) — 「소득세법 시행령」 §156의2⑤ 대체주택 특례는 「국내에 1주택을 소유한 1세대가
 * **그 주택에 대한** 재개발사업 … 시행기간 동안 거주하기 위하여 다른 주택(대체주택)을 취득한 경우」다.
 * 대체주택 취득 전에 보유한 조합원입주권을 **승계취득**한 세대는 이 모양이 아니다 —
 * 사전-2023-법규재산-0102(법규과-1195, 2023.5.9.): 승계취득 후 다른 주택을 취득하면 「대체주택 특례를 적용받을 수 없는 것」.
 *
 * 종전에는 술어(`meetsReplacementHouse`)가 입주권 종류·취득일만 봐서 승계취득 세대도 선언 토글 하나로 비과세였다(§89② 예외까지 함께 열림).
 * 경계: 원조합원(`original_house`)은 종전대로 비과세 · 상가·토지 원조합원(`original_non_house`)은 해석 확인 전이라 결론을 바꾸지 않는다(리뷰 Q-7).
 * 경위 미입력(직접 API 호출 — 화면은 ⑧이 막는다)은 두 갈래의 결론이 달라 불성립 + 확인 필요다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCaseForm, observeCase, type RulingCase } from "./one-house-rulings/harness";
import { handoff, runCalc, withToday } from "./one-house-pr6b/_helpers";
import { meetsReplacementHouse } from "@/lib/tax-engine/one-house/replacement-house";
import { resolveArticle89Clause2 } from "@/lib/tax-engine/transfer-tax-89-2-exclusion";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

const ID = "156-2-5-replacement-house";
type Origin = "successor" | "original_house" | "original_non_house" | undefined;

/**
 * 리뷰 재현 — 입주권 → 대체주택 B 2019-12-15 취득 → 사업시행인가 2017-03-01 · 거주 30개월 · 완성 전 2022-06-15 양도 8억.
 * 입주권 행의 날짜는 경위마다 뜻이 다르다(`memberOrigin` 규약): 승계취득 = 승계취득일(2019-10-15) · 원조합원(기존주택) = 기존주택 취득일(2012-01-01) ·
 * 상가·토지 원조합원 = 관리처분계획 인가일(2018-06-01).
 */
const RIGHT_DATE: Record<string, string> = { successor: "2019-10-15", original_house: "2012-01-01", original_non_house: "2018-06-01" };
function menu(
  origin: Origin,
  o: { houseAcq?: string; transfer?: string; months?: string; rightAcq?: string } = {},
): RulingCase {
  const transfer = o.transfer ?? "2022-06-15";
  return {
    id: "n02", docNo: "-", docDate: "-", basis: "current", today: transfer, summary: "n02", bucket: "match",
    form: {
      isOneHousehold: true,
      transferDate: transfer,
      contractTotalPrice: "800000000",
      asset: { assetKind: "housing", acquisitionDate: o.houseAcq ?? "2019-12-15" },
      houses: [],
      presaleRights: [
        {
          id: "r", type: "redevelopment_right", acquisitionDate: o.rightAcq ?? RIGHT_DATE[origin ?? "successor"], region: "capital",
          managementDisposalApprovalDate: "2018-06-01",
          ...(origin ? { memberOrigin: origin } : {}),
        },
      ],
      replacementHouseSpecial: true, replBusinessApprovalDate: "2017-03-01",
      replResidenceMonths: o.months ?? "30", replWillResideNewHouse: true, replSoldBeforeCompletion: true,
    } as unknown as RulingCase["form"],
  };
}
/** 본체(§154①)가 불통과인 변형 — 대체주택 보유 1년 5개월 · 거주 14개월(⑤면 비과세 · 아니면 과세) · 2023.2.28. 뒤 양도 */
const SHORT = { houseAcq: "2022-01-15", transfer: "2023-06-15", months: "14", rightAcq: "2021-10-15" };
const ORIGIN_UNMET = "156-2-5-replacement-house-origin";

describe("N-02 판정 메뉴 — 승계취득 입주권 세대에는 대체주택 특례가 서지 않는다", () => {
  it("승계취득 → 과세 · 156-2-5 미적용 · 0102 사유", async () => {
    const o = await observeCase(menu("successor"));
    expect(o.validationErrors).toEqual([]);
    expect(o.isExempt).toBe(false);
    expect(o.appliedExceptions).not.toContain(ID);
    const reasons = Object.values(o.unmetReasons).flat();
    expect(reasons.some((r) => r.includes("승계취득") && r.includes("사전-2023-법규재산-0102"))).toBe(true);
  });
  it("양성 짝 — 원조합원(기존주택)은 종전대로 비과세(156-2-5 적용)", async () => {
    const o = await observeCase(menu("original_house"));
    expect(o.validationErrors).toEqual([]);
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain(ID);
  });
  it("상가·토지 원조합원 — 해석 확인 전이라 결론을 바꾸지 않는다(Q-7 · 종전 비과세)", async () => {
    const o = await observeCase(menu("original_non_house"));
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain(ID);
  });
});

describe("N-02 판정 메뉴 — 본체가 불통과라 대체주택 특례가 결론을 가르는 세대(미충족 특례 경로)", () => {
  it("승계취득 → 과세 · 「적용되지 않은 특례」에 경위 사유(id 고정)", async () => {
    const o = await observeCase(menu("successor", SHORT));
    expect(o.validationErrors).toEqual([]);
    expect(o.isExempt).toBe(false);
    expect(o.unmetExceptions).toContain(ORIGIN_UNMET);
    expect((o.unmetReasons[ORIGIN_UNMET] ?? []).join(" ")).toContain("사전-2023-법규재산-0102");
  });
  it("양성 짝 — 원조합원이면 비과세(156-2-5 적용)", async () => {
    const o = await observeCase(menu("original_house", { ...SHORT, rightAcq: undefined }));
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain(ID);
  });
});

describe("N-02 술어 — 단일 소스(E-5 · §89② 예외가 같은 값을 본다)", () => {
  const base = (origin: Origin) => ({
    acquisitionDate: new Date("2019-12-15"),
    transferDate: new Date("2022-06-15"),
    replacementHouse: {
      businessApprovalDate: new Date("2017-03-01"), replacementResidenceMonths: 30, willResideNewHouse: true, soldBeforeCompletion: true,
    },
    houses: [],
    presaleRights: [
      {
        id: "r", type: "redevelopment_right" as const, acquisitionDate: new Date("2019-10-15"),
        managementDisposalApprovalDate: new Date("2018-06-01"), ...(origin ? { memberOrigin: origin } : {}),
      },
    ],
    householdHousingCount: 1,
  });
  it("승계취득·경위 모름 → 불성립, 원조합원 둘 → 성립", () => {
    expect(meetsReplacementHouse(base("successor") as never)).toBe(false);
    expect(meetsReplacementHouse(base(undefined) as never)).toBe(false);
    expect(meetsReplacementHouse(base("original_house") as never)).toBe(true);
    expect(meetsReplacementHouse(base("original_non_house") as never)).toBe(true);
  });
  it("§89② — 승계취득은 일반 배제 사유(0102), 경위 모름은 확인 필요", () => {
    const common = { propertyType: "housing" as const, isOneHousehold: true };
    const s = resolveArticle89Clause2({ ...base("successor"), ...common } as never, new Date("2021-01-01"));
    expect(s.status).toBe("excluded");
    expect(s.exclusionLabel).toBeDefined();
    expect((s.exclusionReasons ?? []).some((r) => r.includes("사전-2023-법규재산-0102"))).toBe(true);
    const u = resolveArticle89Clause2({ ...base(undefined), ...common } as never, new Date("2021-01-01"));
    expect(u.status).toBe("excluded");
    expect((u.confirmNotes ?? []).some((r) => r.includes("취득 경위") && r.includes("확인 필요"))).toBe(true);
  });
});

describe("N-02 계산기 — 판정 메뉴에서 넘긴 같은 사실", () => {
  async function calc(origin: Origin) {
    const c = menu(origin);
    return withToday(c.today, async () => {
      const t = handoff(buildCaseForm(c));
      t.assets[0] = { ...t.assets[0], fixedAcquisitionPrice: "500000000" };
      return runCalc(t);
    });
  }
  it("승계취득 → 과세 + 0102 사유 경고", async () => {
    const k = await calc("successor");
    expect(k.status).toBe(200);
    expect(k.result.isExempt).toBe(false);
    expect(k.result.totalTax).toBeGreaterThan(0);
    expect((k.result.warnings ?? []).some((w: string) => w.includes("사전-2023-법규재산-0102"))).toBe(true);
  });
  it("본체 불통과 변형 — 경위 사유 경고가 정확히 1건 · 조사 오류(「특례을」) 없음", async () => {
    const c = menu("successor", SHORT);
    const k = await withToday(c.today, async () => {
      const t = handoff(buildCaseForm(c));
      t.assets[0] = { ...t.assets[0], fixedAcquisitionPrice: "500000000" };
      return runCalc(t);
    });
    expect(k.status).toBe(200);
    expect(k.result.isExempt).toBe(false);
    const ws = (k.result.warnings ?? []) as string[];
    expect(ws.filter((w) => w.includes("사전-2023-법규재산-0102"))).toHaveLength(1);
    expect(ws.some((w) => w.includes("특례을"))).toBe(false);
  });
  it("양성 짝 — 원조합원은 비과세 0원", async () => {
    const k = await calc("original_house");
    expect(k.status).toBe(200);
    expect(k.result.isExempt).toBe(true);
    expect(k.result.totalTax).toBe(0);
  });
});

describe("Q-7 — 상가·토지 원조합원 + 대체주택은 계산을 유지하고 「확인 필요」를 고지한다", () => {
  const HINT = "주택이 아닌 부동산을 제공한 원조합원";
  async function calc(origin: Origin) {
    const c = menu(origin);
    return withToday(c.today, async () => {
      const t = handoff(buildCaseForm(c));
      t.assets[0] = { ...t.assets[0], fixedAcquisitionPrice: "500000000" };
      return runCalc(t);
    });
  }
  it("판정 메뉴 — 비과세 + 판정 보류 고지 · 원조합원(주택)에는 없다", async () => {
    const o = await observeCase(menu("original_non_house"));
    expect(o.isExempt).toBe(true);
    expect(o.undetermined).toContain("156-2-5-non-house-origin-unverified");
    expect((await observeCase(menu("original_house"))).undetermined).not.toContain("156-2-5-non-house-origin-unverified");
  });
  it("계산기 — 0원 유지 + 경고 1건 · 원조합원(주택)에는 없다", async () => {
    const k = await calc("original_non_house");
    expect(k.result.totalTax).toBe(0);
    expect(((k.result.warnings ?? []) as string[]).filter((w) => w.includes(HINT))).toHaveLength(1);
    expect((((await calc("original_house")).result.warnings ?? []) as string[]).some((w) => w.includes(HINT))).toBe(false);
  });
});
