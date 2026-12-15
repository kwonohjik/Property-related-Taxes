/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) — 폼 → ④ 와이어 → ⑧ → ⑫ Zod·refine → ⑭ 매퍼 → 엔진 → 세액 관통 anchor + ⑧ ↔ ⑫ parity 격자.
 * 선례: `nbl-revenue-period-client.anchor.test.ts` · `nbl-revenue-period-validate-parity.anchor.test.ts`.
 *
 * 침묵 strip 방어(⑫ 칸 누락은 TS 미감지): 필지 칸이 Zod에서 빠지면 엔진이 «합산 1개(자산 단위 칸은 ④가 비운다 → 수입 0)»로 돌아 비사업용 비율이 0.4가 아니라 1이 된다 — 아래 «도달 가드»가 잡는다.
 * ⑬(body spread) 변경 없음의 증거: `nonBusinessLandRaw`가 통째로 운반되므로 body에 새 칸이 그대로 실린다는 단언.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { allIssues, captureBody, postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { PARCEL_CASES, parcelFormRows, summedAssetCells, type ParcelCase, type ParcelRowSpec } from "../tax-engine/_helpers/nbl-revenue-parcel-table";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { nblRevenuePerParcelOn } from "@/lib/calc/nbl-revenue-parcel-scope";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const c = (id: string) => PARCEL_CASES.find((x) => x.id === id)!;

/** 잡종지 1,000㎡ · 취득가 3억 · 양도가 10억 단건 — 필지별 계산 ON(표의 행). 자산 단위 단일 칸은 «숨은 stale 합산값»으로 둔다(④가 비워 보내야 한다). */
function formOf(x: ParcelCase, over: Partial<AssetForm> = {}, on = true): TransferFormData {
  const f = createDefaultTransferFormData();
  f.transferDate = x.transfer ?? "2024-12-31";
  f.filingDate = "2025-12-31";
  f.contractTotalPrice = "1000000000";
  f.assets = [
    Object.assign({ ...makeDefaultAsset(1) }, {
      assetKind: "land", acquisitionCause: "purchase", acquisitionDate: x.acq ?? "2014-01-01", acquisitionArea: "1000", transferArea: "1000",
      addressJibun: "서울 강남구 테스트동 1", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", isNonBusinessLand: true,
      nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential",
      nblOtherPropertyTaxType: "comprehensive", nblOtherHasBuilding: false, nblOtherStateHistoryMode: "unchanged",
      nblRevenueBusinessType: "parking_operation", nblRevenueCurrentBusinessStartDate: x.start ?? "",
      ...summedAssetCells(x.rows),
      ...(on ? { nblRevenuePerParcel: true, nblRevenueParcels: parcelFormRows(x.rows) } : {}),
    }, over) as AssetForm,
  ];
  return f;
}

async function run(f: TransferFormData, mutate?: (raw: Loose) => void) {
  const body = await captureBody(f);
  const raw = body.nonBusinessLandRaw as Loose;
  mutate?.(raw);
  const r = await postTransfer(body);
  return { ...r, body, raw, nbl: r.result?.nonBusinessLandJudgmentDetail as Loose | undefined };
}
const issue8 = (f: TransferFormData) => allIssues(f).find((i) => (i.field ?? "").startsWith("nblRevenue"));

describe("route 관통 — 케이스 표(필지별 ON, 단건): 폼 → ④ → ⑧ → ⑫ → ⑭ → 엔진 → 세액", () => {
  it.each(PARCEL_CASES.map((x) => [x.id, x.scenario, x] as const))("%s — %s", async (_id, _s, x) => {
    expect(allIssues(formOf(x)), "⑧ 통과").toEqual([]);
    const res = await run(formOf(x));
    expect(res.status, JSON.stringify(res.json).slice(0, 400)).toBe(200);
    expect(res.nbl?.isNonBusinessLand).toBe(x.nonBusinessRatio > 0);
    expect(res.nbl?.surcharge?.nonBusinessAreaRatio).toBe(x.nonBusinessRatio);
    expect((res.nbl?.revenueParcelDetail as Loose[]).map((p) => [p.id, p.pass])).toEqual(x.rows.map((r, i) => [r.id, x.pass[i]]));
    expect(res.nbl?.revenueTestDetail).toBeUndefined();
  });

  it("⑬ 변경 없음 · ④ 와이어: body의 nonBusinessLandRaw에 필지 칸이 그대로 실리고 읽히지 않는 자산 단위 금액 칸은 비워진다", async () => {
    const res = await run(formOf(c("R3")));
    expect(res.raw.nblRevenuePerParcel).toBe(true);
    expect(res.raw.nblRevenueParcels).toEqual(parcelFormRows(c("R3").rows));
    for (const k of ["nblRevenueCurrentRevenue", "nblRevenueCurrentLandValue", "nblRevenuePriorRevenue", "nblRevenuePriorLandValue", "nblRevenueCurrentDeposit", "nblRevenueCommonRevenue"]) expect(res.raw[k], k).toBe("");
    expect(res.raw.nblRevenueCommonApportion).toBe(false);
  });

  it("⑫ 도달 가드(침묵 strip): `nblRevenueParcels`만 지워도 · `nblRevenuePerParcel`만 지워도 판정이 달라진다 — Zod가 칸을 strip하면 이 단언이 깨진다", async () => {
    const base = await run(formOf(c("R3")));
    expect(base.nbl?.areaProportioning?.nonBusinessRatio).toBe(0.4);
    const noRows = await run(formOf(c("R3")), (raw) => { delete raw.nblRevenueParcels; });
    expect(noRows.status).toBe(200);
    expect(noRows.nbl?.revenueParcelDetail).toBeUndefined(); // 행이 없으면 현행(자산 단위 칸이 비어 수입 0 → 전량 비사업용)
    expect(noRows.nbl?.surcharge?.nonBusinessAreaRatio).toBe(1);
    const noToggle = await run(formOf(c("R3")), (raw) => { delete raw.nblRevenuePerParcel; });
    expect(noToggle.nbl?.revenueParcelDetail).toBeUndefined();
    // 행 안의 각 칸도 도달해야 한다 — 직전 수입·직전 토지가액(R8)·면적(R13)
    const r8 = await run(formOf(c("R8")));
    expect((r8.nbl?.revenueParcelDetail as Loose[])[0]).toMatchObject({ priorRevenue: 4_000_000, priorLandValue: 100_000_000, ratioCombined: 0.03 });
    const r13 = await run(formOf(c("R13")));
    expect((r13.nbl?.revenueParcelDetail as Loose[]).map((p) => p.landArea)).toEqual([500, 300, 200]);
  });

  it("세액: 전부 통과(R6) = 합산 사업용 거래와 같고, 전부 미달(R7) = 합산 비사업용 거래와 같다 · 부분(R3·R13)은 두 값 사이(§104⑤ 한 필지 구분 = 각각 별개 자산 — MAX)", async () => {
    const single = (cur: number) => ({ ...c("R6"), rows: [{ id: "A", area: 1000, cur }] as ParcelRowSpec[] });
    const bizTax = (await run(formOf(single(6_000_000), {}, false))).result?.calculatedTax as number;
    const nblTax = (await run(formOf(single(0), {}, false))).result?.calculatedTax as number;
    expect(nblTax).toBeGreaterThan(bizTax);
    expect((await run(formOf(c("R6")))).result?.calculatedTax).toBe(bizTax);
    expect((await run(formOf(c("R7")))).result?.calculatedTax).toBe(nblTax);
    for (const id of ["R3", "R13"]) {
      const t = (await run(formOf(c(id)))).result?.calculatedTax as number;
      expect(t, id).toBeGreaterThanOrEqual(bizTax);
      expect(t, id).toBeLessThanOrEqual(nblTax);
    }
  });

  it("현행 대조(과소 해소): R3은 합산 3.00%라 현행(필지별 OFF)은 전량 사업용(세액 = 사업용) · 필지별 ON은 40% 비사업용 판정", async () => {
    const off = await run(formOf(c("R3"), {}, false));
    const on = await run(formOf(c("R3")));
    expect(off.nbl?.isNonBusinessLand).toBe(false);
    expect(on.nbl?.isNonBusinessLand).toBe(true);
    expect(off.nbl?.revenueParcelDetail).toBeUndefined();
  });

  it("OFF·stale: 토글 꺼짐 + 남은 필지 행 = 키 부재와 판정 객체가 같다(④가 `false`·`[]`로 덮어 쓴다)", async () => {
    const stale = await run(formOf(c("R3"), { nblRevenuePerParcel: false, nblRevenueParcels: parcelFormRows(c("R3").rows) as never }));
    const none = await run(formOf(c("R3"), {}, false));
    expect(stale.raw.nblRevenuePerParcel).toBe(false);
    expect(stale.raw.nblRevenueParcels).toEqual([]);
    expect(JSON.stringify(stale.nbl)).toBe(JSON.stringify(none.nbl));
  });
});

describe("⑧ ↔ ⑫ parity 격자 — ⑫가 400이면 반드시 ⑧이 막는다(UI 통과 → 400 금지)", () => {
  const rowsWith = (patch: (rows: Array<Record<string, string>>) => void): Partial<AssetForm> => {
    const rows = parcelFormRows(c("R3").rows);
    patch(rows);
    return { nblRevenueParcels: rows as never };
  };
  type Row = { id: string; over: Partial<AssetForm>; field8: string | null; blocked12: boolean };
  const rows: Row[] = [
    { id: "기본(R3) — 통과", over: {}, field8: null, blocked12: false },
    { id: "면적 빈칸", over: rowsWith((r) => { r[0].landArea = ""; }), field8: "nblRevenueParcels.A.landArea", blocked12: true },
    { id: "면적 0", over: rowsWith((r) => { r[1].landArea = "0"; }), field8: "nblRevenueParcels.B.landArea", blocked12: true },
    { id: "당해 수입금액 빈칸(0과 다르다)", over: rowsWith((r) => { r[1].currentRevenue = ""; }), field8: "nblRevenueParcels.B.currentRevenue", blocked12: true },
    { id: "당해 수입금액 0 — 허용(수입 없는 필지)", over: {}, field8: null, blocked12: false },
    { id: "당해 수입금액 음수", over: rowsWith((r) => { r[1].currentRevenue = "-1"; }), field8: "nblRevenueParcels.B.currentRevenue", blocked12: true },
    { id: "당해 수입금액 형식 불량", over: rowsWith((r) => { r[0].currentRevenue = "abc"; }), field8: "nblRevenueParcels.A.currentRevenue", blocked12: true },
    { id: "당해 토지가액 빈칸", over: rowsWith((r) => { r[0].currentLandValue = ""; }), field8: "nblRevenueParcels.A.currentLandValue", blocked12: true },
    { id: "당해 토지가액 0", over: rowsWith((r) => { r[1].currentLandValue = "0"; }), field8: "nblRevenueParcels.B.currentLandValue", blocked12: true },
    { id: "직전 수입만 있고 직전 토지가액 없음", over: rowsWith((r) => { r[0].priorRevenue = "1000000"; r[0].priorLandValue = ""; }), field8: "nblRevenueParcels.A.priorLandValue", blocked12: true },
    { id: "직전 수입 0 + 직전 토지가액 빈칸 — 허용(수입이 0이라 ②에 영향 없음)", over: rowsWith((r) => { r[0].priorRevenue = "0"; r[0].priorLandValue = ""; }), field8: null, blocked12: false },
    { id: "직전 토지가액만 있고 직전 수입 빈칸 — 허용", over: rowsWith((r) => { r[0].priorLandValue = "100000000"; }), field8: null, blocked12: false },
    { id: "직전 수입 음수", over: rowsWith((r) => { r[0].priorRevenue = "-5"; r[0].priorLandValue = "100000000"; }), field8: "nblRevenueParcels.A.priorRevenue", blocked12: true },
    { id: "면적 합 ≠ 자산 면적(0.01㎡ 부족)", over: rowsWith((r) => { r[1].landArea = "399.99"; }), field8: "nblRevenueParcels", blocked12: true },
    { id: "면적 합 ≠ 자산 면적(초과)", over: rowsWith((r) => { r[1].landArea = "400.01"; }), field8: "nblRevenueParcels", blocked12: true },
    { id: "id 중복(복원된 저장값 방어)", over: rowsWith((r) => { r[1].id = "A"; }), field8: "nblRevenueParcels.A.id", blocked12: true },
    { id: "영위 기간 토글과 동시(복원된 저장값) — 배타", over: { nblRevenuePeriodOn: true }, field8: "nblRevenuePerParcel", blocked12: false /* ④ 단일 술어가 영위 기간을 우선해 필지 칸을 `false`·`[]`로 보낸다 */ },
    // ── 비활성: 필지 1건(= 합산 1개와 같다) · 업종 없음 · 토글 꺼짐 — 불량 행이 있어도 막지 않는다 ──
    { id: "필지 1건 + 불량 값 — 모드 비활성(자산 단위 칸이 말한다)", over: { nblRevenueParcels: [{ id: "ONE", landArea: "", currentRevenue: "abc", currentLandValue: "", priorRevenue: "", priorLandValue: "" }] as never }, field8: null, blocked12: false },
    { id: "토글 꺼짐 + 불량 stale 행", over: { nblRevenuePerParcel: false, ...rowsWith((r) => { r[0].landArea = ""; }) }, field8: null, blocked12: false },
    { id: "업종 «해당 없음» + 켜진 토글 + 불량 stale 행", over: { nblRevenueBusinessType: "", ...rowsWith((r) => { r[0].landArea = ""; }) }, field8: null, blocked12: false },
    { id: "지목을 농지로 바꾼 뒤 남은 stale 행 → ⑧ 건너뜀 · ④가 비워 ⑫ 통과", over: { nblLandType: "farmland", nblZoneType: "agriculture_forest", nblFarmingSelf: true, ...rowsWith((r) => { r[0].landArea = ""; }) }, field8: null, blocked12: false },
  ];

  it.each(rows.map((r) => [r.id, r] as const))("%s", async (_id, row) => {
    const f = formOf(c("R3"), row.over);
    const found = issue8(f);
    expect(found?.field ?? null, `⑧ field — ${found?.message ?? ""}`).toBe(row.field8);
    const s = (await postTransfer(await captureBody(f))).status;
    expect(s === 400, `⑫ 400 여부(status ${s})`).toBe(row.blocked12);
    if (row.blocked12) expect(found, "⑫가 막는데 ⑧이 통과 = UI 통과 → API 400 모순").toBeDefined();
  });

  it("직접 API 계약(⑫ 단독): 필지별 + 영위 기간을 둘 다 보내면 400 · 자산 단위 칸에 불량 stale이 있어도 필지별 ON이면 막지 않는다(엔진이 읽지 않는 칸)", async () => {
    const both = await run(formOf(c("R3")), (raw) => { raw.nblRevenuePeriodOn = true; });
    expect(both.status).toBe(400);
    expect(JSON.stringify(both.json)).toContain("함께 쓸 수 없습니다");
    const stale = await run(formOf(c("R3")), (raw) => { raw.nblRevenuePriorRevenue = "9999"; raw.nblRevenuePriorLandValue = ""; });
    expect(stale.status).toBe(200);
    expect(stale.nbl?.areaProportioning?.nonBusinessRatio).toBe(0.4);
  });

  it("영위 기간 우선: 저장 상태가 둘 다 true면 ④가 필지 칸을 비워 보낸다(술어 `nblRevenuePerParcelOn` 거짓) — ⑧은 그 상태를 별도 문구로 막는다", () => {
    const f = formOf(c("R3"), { nblRevenuePeriodOn: true });
    expect(nblRevenuePerParcelOn(f.assets[0] as AssetForm)).toBe(false);
    expect(issue8(f)?.message).toContain("함께 쓸 수 없습니다");
  });
});

describe("⑧ 문구·점프 키·순서", () => {
  it("문구 = ⑫와 같은 leaf 문구(⑧은 «자산: 수입금액비율 필지별 계산 — » 접두만 더한다) · 점프 키 = 필지 id 키(행 위치가 아니다)", async () => {
    const f = formOf(c("R3"), { nblRevenueParcels: parcelFormRows(c("R3").rows).map((r, i) => (i === 1 ? { ...r, landArea: "399.99" } : r)) as never });
    const i8 = issue8(f)!;
    expect(i8.field).toBe("nblRevenueParcels");
    expect(i8.message.startsWith("자산: 수입금액비율 필지별 계산 — ")).toBe(true);
    const r = await postTransfer(await captureBody(f));
    expect(JSON.stringify(r.json)).toContain(i8.message.split("필지별 계산 — ")[1]);
    const row = issue8(formOf(c("R3"), { nblRevenueParcels: parcelFormRows(c("R3").rows).map((x, i) => (i === 1 ? { ...x, currentRevenue: "" } : x)) as never }))!;
    expect(row.field).toBe("nblRevenueParcels.B.currentRevenue");
    expect(row.message).toContain("필지 2번");
  });

  it("필지별 ON이면 숨은 자산 단위 칸(당해 수입금액 빈칸 · 직전 토지가액 없음)을 ⑧이 요구하지 않는다 · OFF에서는 현행 문구 그대로", () => {
    const on = formOf(c("R3"), { nblRevenueCurrentRevenue: "", nblRevenueCurrentLandValue: "", nblRevenuePriorRevenue: "9", nblRevenuePriorLandValue: "" });
    expect(issue8(on)).toBeUndefined();
    const off = formOf(c("R3"), { nblRevenuePerParcel: false, nblRevenueCurrentRevenue: "" });
    expect(issue8(off)?.field).toBe("nblRevenueCurrentRevenue");
    expect(issue8(off)?.message).toBe("자산: 수입금액비율 업종 선택 시 당해 과세기간 수입금액을 입력하세요.");
  });
});
