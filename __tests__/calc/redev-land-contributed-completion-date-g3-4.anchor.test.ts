/**
 * G3-4 — 토지만 출자한 원조합원의 완공APT: **준공일(사용승인서 교부일)** 입력 경로 5단 파이프라인.
 *
 * 엔진 anchor(`land-contributed-apt-holding-start-g3-4`)가 판정을 고정한다면, 이 파일은 그 판정에 **입력이
 * 도달하는지**를 본다 — 입력칸(⑤) → payload(④) → ⑧ 필수 → Zod(⑫) → route(⑭) → 엔진.
 * 한 층만 빠져도(예: ④가 안 보내면) 엔진은 종전 동작(토지 취득일 기산)으로 조용히 떨어진다.
 *
 * 술어는 `landContributedOriginalApt`(⑤·⑧)·`redevCompletionDateInScope`(④) 하나다.
 * 거주요건 판정 기준일(사용승인일 vs 인가일)은 사용자 결정 대기라 이 파일이 고정하지 않는다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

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
import { runCalc, redevAptForm, postTransfer } from "./_helpers/redev-one-house-route";
import { buildRedevelopmentPayload } from "@/lib/calc/transfer-tax-api-redev";
import { validateRedevelopmentAsset } from "@/lib/calc/transfer-tax-validate-redev";
import { collectWithFields } from "@/lib/calc/transfer-tax-validate-field";
import { redevCompletionDateInScope, landContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 토지(2007-02-01 취득) 출자 + 준공 후 1년 4개월 양도(2024-06-01) — 1세대1주택 · 거주 60개월 */
const LAND = (completion: string, over: Record<string, unknown> = {}) => ({
  acquisitionDate: "2007-02-01",
  redevOriginalAssetType: "land",
  redevCompletionDate: completion,
  // #12 — 준공 전 거주는 보유기간 중 거주가 아니다: ⑧이 입주일 < 사용승인일을 막으므로 거주 구간은 사용승인일 이후로 둔다.
  //       (종전 픽스처는 helper 기본값 2019-06-01 입주 — 사용승인 2020/2023보다 앞서 있었다)
  residencePeriods: [{ moveInDate: completion || "2019-06-01", moveOutDate: "2024-06-01" }],
  ...over,
});
const asset = (o: Record<string, unknown> = {}) => redevAptForm({ assetOver: o }).assets[0] as AssetForm;

describe("G3-4 — 범위 술어", () => {
  it("토지 출자 + 원조합원 + 완공APT(동시신고) = 범위 안", () => {
    expect(landContributedOriginalApt(asset(LAND("2023-01-15")))).toBe(true);
    expect(redevCompletionDateInScope(asset(LAND("2023-01-15")))).toBe(true);
  });
  it("승계조합원은 종전대로 범위 안(landContributedOriginalApt는 아님)", () => {
    const a = asset({ redevIsSuccessorMember: "yes", redevOriginalAssetType: "land" });
    expect(redevCompletionDateInScope(a)).toBe(true);
    expect(landContributedOriginalApt(a)).toBe(false);
  });
  it("범위 밖 — 주택 출자 · 입주권 양도 · 청산금 단독신고", () => {
    expect(redevCompletionDateInScope(asset({ redevOriginalAssetType: "housing" }))).toBe(false);
    expect(redevCompletionDateInScope(asset({ redevOriginalAssetType: "land", redevSubject: "right", assetKind: "right_to_move_in" }))).toBe(false);
    expect(
      redevCompletionDateInScope(asset({ redevOriginalAssetType: "land", redevSettlementDirection: "receive", redevReceiveOnlyMode: "yes" })),
    ).toBe(false);
  });
});

describe("G3-4 ④ — payload", () => {
  it("토지 출자 원조합원: 준공일을 보낸다", () => {
    expect(buildRedevelopmentPayload(asset(LAND("2023-01-15"))).completionDate).toBe("2023-01-15");
  });
  /**
   * 주택 출자 원조합원도 준공일을 싣는다(리뷰 NH-36 · Q-15) — 그 칸은 감면 패널 신축주택 카테고리에 보이고(숨은 값이 아니다),
   * §99·§99의3 조합원 갈래 판정만 읽는다. 엔진의 다른 준공일 판정(비과세 보유 기산·§155 등)은 승계·토지 출자로 거른다 —
   * 같은 입력의 감면 없는 세액이 수정 전과 같음은 `transfer.route.nh99-redev-member.anchor.test.ts` 「감면 없는 세액 불변」이 고정한다.
   */
  it("주택 출자 원조합원 — §99·§99의3 조합원 갈래용으로 보낸다(NH-36)", () => {
    expect(
      buildRedevelopmentPayload(asset({ redevOriginalAssetType: "housing", redevCompletionDate: "2023-01-15" })).completionDate,
    ).toBe("2023-01-15");
  });
  it("승계조합원은 종전대로 보낸다(회귀 가드)", () => {
    expect(
      buildRedevelopmentPayload(asset({ redevIsSuccessorMember: "yes", redevCompletionDate: "2020-03-01" })).completionDate,
    ).toBe("2020-03-01");
  });
});

describe("G3-4 ⑧ — 필수 입력", () => {
  it("토지 출자 + 준공일 미입력 → 차단(입력칸 redevCompletionDate로 이동)", () => {
    const { result: err, fieldOf } = collectWithFields(() => validateRedevelopmentAsset(asset(LAND("")), "자산1", true));
    expect(err).toContain("준공일");
    expect(fieldOf(err!)).toBe("redevCompletionDate");
  });
  it("준공일 < 인가일 → 차단", () => {
    const err = validateRedevelopmentAsset(asset(LAND("2015-01-01")), "자산1", true); // 인가 2016-06-01
    expect(err).toContain("인가일 이후");
  });
  it("준공일 입력 → 통과", () => {
    expect(validateRedevelopmentAsset(asset(LAND("2023-01-15")), "자산1", true)).toBeNull();
  });
  // MHS2612-MS-20 (O-37·O-38) — 종전 「1세대가 아니면 준공일 없이 통과」를 의도적으로 뒤집었다: 준공일은 이제 다주택 중과 12의2·구 12호 기산과
  //   위기 취득 판정일이 1세대·양도일과 무관하게 읽는다. 비우면 엔진이 토지 취득일로 세는 침묵 fallback이 된다. 1세대 여부는 메시지 갈래에만 쓴다.
  it("🔑 1세대가 아니어도 준공일은 필수 — 메시지는 「1세대1주택 비과세」·「취득 당시」를 말하지 않는다(R20-6)", () => {
    const err = validateRedevelopmentAsset(asset(LAND("")), "자산1", false);
    expect(err).toContain("준공일");
    expect(err).toContain("다주택 중과 한시 유예·단기세율·위기 취득 특례 판정의 기준일");
    expect(err).not.toContain("1세대1주택 비과세");
    expect(err).not.toContain("취득 당시");
    expect(validateRedevelopmentAsset(asset(LAND("")), "자산1")).toContain("준공일"); // 미전달도 필수
  });
  it("1세대면 비과세 보유기간·「취득 당시」 조정대상지역까지 말한다(R20-6b — 분기 제거 뮤턴트를 죽인다)", () => {
    const err = validateRedevelopmentAsset(asset(LAND("")), "자산1", true);
    expect(err).toContain("1세대1주택 비과세 보유기간·「취득 당시」 조정대상지역·다주택 중과 한시 유예·단기세율·위기 취득 특례 판정의 기준일");
  });
  it("입력돼 있으면 1세대 여부와 무관하게 인가일 이후여야 한다", () => {
    expect(validateRedevelopmentAsset(asset(LAND("2015-01-01")), "자산1", false)).toContain("인가일 이후");
  });
  it("대조 — 주택 출자 원조합원은 준공일 없이 통과(필수 아님)", () => {
    expect(validateRedevelopmentAsset(asset({ redevOriginalAssetType: "housing", redevCompletionDate: "" }), "자산1")).toBeNull();
  });
  it("대조 — 청산금 단독신고는 신축주택을 양도하지 않아 준공일을 요구하지 않는다", () => {
    const a = asset(LAND("", { redevSettlementDirection: "receive", redevSettlementAmount: "100000000", redevReceiveOnlyMode: "yes", redevSettlementSaleDate: "2024-06-01" }));
    expect(validateRedevelopmentAsset(a, "자산1") ?? "").not.toContain("준공일");
  });
});

describe("G3-4 ⑫·⑭ — route", () => {
  it("🔑 토지 출자 + 1세대1주택 + 준공 1년 4개월 — 입력부터 엔진까지 도달해 비과세가 아니다(수정 전: 전액 비과세 · 세액 0)", async () => {
    const r = await runCalc(
      redevAptForm({ count: "1", assetOver: LAND("2023-01-15", { redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000" }) }),
    );
    expect(r.issues).toEqual([]); // ⑧ 전 단계 — 준공일을 넣으면 막히지 않는다
    expect(r.status).toBe(200);
    expect((r.body.redevelopment as { completionDate?: string }).completionDate).toBe("2023-01-15");
    expect(r.result.isExempt).toBe(false);
    expect(r.result.totalTax).toBeGreaterThan(0);
  });

  it("긍정 짝 — 준공 2020-01-01(양도까지 4년 이상)은 같은 사실에서 비과세 판정이 유지된다", async () => {
    const r = await runCalc(
      redevAptForm({ count: "1", assetOver: LAND("2020-01-01", { redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000" }) }),
    );
    expect(r.status).toBe(200);
    expect(r.result.exemptReason).toMatch(/1세대1주택/);
  });

  it("⑧ 전 단계 — 준공일을 비우면 collectStepIssues가 그 칸으로 막는다", async () => {
    const r = await runCalc(
      redevAptForm({ count: "1", assetOver: LAND("", { redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000" }) }),
    );
    expect(r.issues.some((i) => i.field === "redevCompletionDate")).toBe(true);
  });

  // MHS2612-MS-20 (O-37·O-38) — 종전 「1세대가 아니면 준공일 없이도 통과 · 세액은 준공일과 무관」을 의도적으로 뒤집었다. 준공일은 이제 다주택 중과 12의2 기산·위기 취득
  //   판정일이 1세대와 무관하게 읽어 세액에 쓰인다(비우면 토지 취득일로 세는 침묵 fallback) — 비움은 ⑧ 오류 + ⑫ 400이다.
  it("🔑 1세대가 아닌 토지 출자 완공APT — 준공일을 비우면 ⑧ 오류 + ⑫ 400(필수), 넣으면 200", async () => {
    const mk = (completion: string) =>
      redevAptForm({
        count: "2",
        formOver: { isOneHousehold: false },
        assetOver: LAND(completion, { redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000" }),
      });
    const without = await runCalc(mk(""));
    expect(without.issues.some((i) => i.field === "redevCompletionDate")).toBe(true);
    expect(without.status).toBe(400);
    const withDate = await runCalc(mk("2023-01-15"));
    expect(withDate.issues.some((i) => i.field === "redevCompletionDate")).toBe(false);
    expect(withDate.status).toBe(200);
  });

  it("⑫ — 준공일 없이 직접 호출하면 400(필수)", async () => {
    const r = await runCalc(
      redevAptForm({ count: "1", assetOver: LAND("2023-01-15", { redevActualAcquisitionPrice: "100000000", fixedAcquisitionPrice: "100000000" }) }),
    );
    const body = JSON.parse(JSON.stringify(r.body)) as { redevelopment: Record<string, unknown> };
    delete body.redevelopment.completionDate;
    const res = await postTransfer(body as unknown as Record<string, unknown>);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.json)).toContain("준공일");
  });
});
