/**
 * SR1225-136 — 상가를 주택으로 바꾼 겸용주택의 거주 입력 · 소재지 코드 재검증 후속.
 *
 * [1] 취득 때 전부 상가였던 겸용(주거 0㎡)은 주택이던 기간이 용도변경일~양도일뿐이다(「소득세법 시행령」 §154⑤ 단서 · §154① 「그 보유기간 중 거주기간」).
 *     그보다 긴 거주기간이 ⑧ · ⑫를 지나면 단건(표1)과 함께 양도(표2)가 갈렸다(60개월: 단건 97,337,063 · 함께 양도 32,839,360).
 *     값을 자르지 않고 ⑧ · ⑫가 입력 오류로 막는다. 일부만 바꾼 겸용(당초 주택분 있음)은 막지 않는다.
 * [2] 법정동 코드 없이 주소 문자열만 있는 겸용은 용도변경일의 조정대상지역을 판정하지 못해 취득일 기준 답(불리언)으로 판정한다.
 *     판정 · 세액은 그대로 두고, 그 날의 판정이 결론을 가를 수 있을 때만 「확인 필요」 고지를 한 건 낸다.
 *
 * 시료: 마포 겸용(주거 200㎡ · 상가 100㎡) · 건물 2015-03-15 환산취득 · 2026-06-10 양도 · 11억 · 1주택.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { LAND, MIX, blockedFields, count, mkForm, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1", acquisitionDate: "2015-03-15" };
/** 취득 때 주거 100㎡ · 상가 200㎡ */
const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
/** 취득 때 전부 상가 */
const ALL_COMMERCIAL = { partialChangeAcqResidentialArea: "0", partialChangeAcqCommercialArea: "300", mixedAcqHousingPrice: "" };
const C2H = (date: string, o: J = {}): J =>
  MIX({
    ...MAPO, useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: date, actualSalePrice: "1100000000", ...o,
  });
type F = ReturnType<typeof mkForm>;
const withLand = (f: F) => ({ ...f, assets: [...f.assets, LAND()], contractTotalPrice: String(Number(f.contractTotalPrice) + 100_000_000) }) as F;
/** 토지 먼저 — 겸용이 둘째 자산(컴패니언) */
const landFirst = (f: F) => {
  const b = withLand(f);
  return { ...b, assets: [{ ...b.assets[1], assetId: "asset-land1" }, { ...b.assets[0], assetId: "asset-mix2" }] } as F;
};
const NOT_REGULATED = { isRegulatedArea: false };
const form = (shape: J, o: J = {}, change = "2024-12-01") => mkForm({ assets: [C2H(change, { ...shape, ...o })], houses: [], form: NOT_REGULATED });
const messages = (f: F) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.message));
const status = async (f: F): Promise<string> => {
  try {
    await run(f);
    return "200";
  } catch (e) {
    return String(e).slice(7, 10);
  }
};

describe("SR1225-136 [1] — 전부 상가였던 겸용의 거주기간은 용도변경일~양도일(2024-12-01~2026-06-10 = 18개월)을 넘을 수 없다", () => {
  it("60개월 — ⑧이 막고(무엇을 고칠지 안내) ⑫도 단건 · 함께 양도(첫째 · 둘째) · 지분 모두 400", async () => {
    const f = form(ALL_COMMERCIAL, { residencePeriodMonthsAsset: "60" });
    for (const g of [f, withLand(f), landFirst(f), { ...f, assets: shares(f.assets[0]) } as F]) {
      expect(blockedFields(g)).toContain("residencePeriodMonthsAsset");
      expect(messages(g).some((m) => m.includes("용도변경일(2024-12-01)부터 양도일까지의 18개월을 넘습니다"))).toBe(true);
      expect(await status(g)).toBe("400");
    }
  });

  it("19개월 — ⑧은 막고 ⑫(연수 × 12 = 12개월)는 통과(⑧ 통과 ⇒ ⑫ 통과)", async () => {
    const f = form(ALL_COMMERCIAL, { residencePeriodMonthsAsset: "19" });
    expect(blockedFields(f)).toContain("residencePeriodMonthsAsset");
    expect(await status(f)).toBe("200");
  });

  it("구간 입력 — 용도변경 전 입주로 합계가 18개월을 넘으면 ⑧이 그 구간의 입주일을 막는다", () => {
    const f = form(ALL_COMMERCIAL, { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2021-06-10", moveOutDate: "2026-06-09" }] });
    expect(blockedFields(f)).toContain("residencePeriods.0.moveInDate");
    expect(messages(f).some((m) => m.includes("입주일이 용도변경일(2024-12-01)보다 빠릅니다"))).toBe(true);
  });

  // 재검증 — 합계만 보면 용도변경일 전 거주(합계가 상한 이내)가 ⑧ · ⑫를 지나 비과세가 됐다(종전 세액 0원 · 거주 0이면 97,337,063).
  //   ⑫는 연수만 받아 날짜가 없다 — 구간 날짜를 보는 ⑧이 막는다.
  it("구간 입력 — 합계가 상한 이내여도 용도변경일 전 구간은 ⑧이 막는다(단건 · 함께 양도 첫째 · 둘째 · 지분)", async () => {
    const pre = { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2019-01-01", moveOutDate: "2020-12-31" }] };
    const f = form(ALL_COMMERCIAL, pre, "2022-01-10");
    for (const g of [f, withLand(f), landFirst(f), { ...f, assets: shares(f.assets[0]) } as F]) {
      expect(blockedFields(g)).toContain("residencePeriods.0.moveInDate");
      expect(messages(g).some((m) => m.includes("거주 구간 #1: 입주일이 용도변경일(2022-01-10)보다 빠릅니다"))).toBe(true);
    }
    // ⑫는 연수(2년)만 받아 지나간다 — ⑧이 유일한 문이다. 거주 0이면 과세.
    expect((await run(f)).tax).toBe(0);
    expect((await run(form(ALL_COMMERCIAL, {}, "2022-01-10"))).tax).toBe(97_337_063);
    // 용도변경일에 걸친 구간도 막는다(자르지 않는다)
    const straddle = form(ALL_COMMERCIAL, { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2021-12-01", moveOutDate: "2022-06-30" }] }, "2022-01-10");
    expect(blockedFields(straddle)).toContain("residencePeriods.0.moveInDate");
    // 용도변경일부터의 구간은 막지 않는다 — 24개월 거주로 비과세
    const after = form(ALL_COMMERCIAL, { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2022-01-10", moveOutDate: "2024-01-09" }] }, "2022-01-10");
    expect(blockedFields(after).filter((x) => x.startsWith("residencePeriods"))).toEqual([]);
    expect((await run(after)).tax).toBe(0);
    expect((await run(landFirst(after))).tax).toBe(0);
    // 일부만 바꾼 겸용은 당초 주택분이 취득일부터라 막지 않는다
    expect(blockedFields(form(PART, pre, "2022-01-10")).filter((x) => x.startsWith("residencePeriods"))).toEqual([]);
  });

  it("18개월(경계) — 막지 않고 단건 = 함께 양도(첫째 · 둘째)", async () => {
    const f = form(ALL_COMMERCIAL, { residencePeriodMonthsAsset: "18" });
    expect(blockedFields(f)).not.toContain("residencePeriodMonthsAsset");
    const tax = (await run(f)).tax;
    expect(tax).toBe(97_337_063);
    expect((await run(withLand(f))).tax).toBe(tax);
    expect((await run(landFirst(f))).tax).toBe(tax);
  });

  it("일부만 바꾼 겸용(당초 주택분 있음) — 60개월을 막지 않는다(당초 주택분은 취득일부터)", async () => {
    const f = form(PART, { residencePeriodMonthsAsset: "60" });
    expect(blockedFields(f)).not.toContain("residencePeriodMonthsAsset");
    expect((await run(f)).tax).toBe(71_229_126);
    expect((await run(landFirst(f))).tax).toBe(71_229_126);
  });
});

describe("SR1225-136 [2] — 법정동 코드 없는 겸용: 용도변경일 지역 판정이 결론을 가를 때만 확인 필요 고지", () => {
  const NOTICE = "법정동 코드가 없어 상가를 주택으로 바꾼 날";
  const NO_CODE = { regionCode: "" };

  it.each<[string, J, number, number]>([
    // [모양, 코드 없음 세액(판정 그대로), 코드 있음 세액]
    ["일부 주택", PART, 0, 71_229_126],
    ["전부 상가", ALL_COMMERCIAL, 0, 97_337_063],
  ])("%s · 용도변경 2020-01-10(마포 조정) · 거주 0 — 세액은 그대로, 단건 · 둘째 자산에 고지 1건", async (_l, shape, noCodeTax, codeTax) => {
    const coded = form(shape, {}, "2020-01-10");
    const c = await run(coded);
    expect(c.tax).toBe(codeTax);
    expect(count(c.warnings, NOTICE)).toBe(0);

    const f = form(shape, NO_CODE, "2020-01-10");
    const single = await run(f);
    expect(single.tax).toBe(noCodeTax);
    expect(count(single.warnings, NOTICE)).toBe(1);
    const second = await run(landFirst(f));
    expect(second.tax).toBe(noCodeTax);
    expect(count(second.warnings, NOTICE)).toBe(1);
    // 지분 카드는 카드마다 자산명을 붙여 싣는다(보유 기산 고지와 같은 sink) — 카드당 1건
    const share = await run({ ...f, assets: shares(f.assets[0]) } as F);
    expect(share.tax).toBe(noCodeTax);
    expect(count(share.warnings, NOTICE)).toBe(2);
  });

  it("거주 24개월 — 조정 여부와 무관하게 요건 충족이라 고지하지 않는다", async () => {
    const r = await run(form(PART, { ...NO_CODE, residencePeriodMonthsAsset: "24" }, "2020-01-10"));
    expect(count(r.warnings, NOTICE)).toBe(0);
  });
});

describe("SR1225-136 — 2024.2.29. 전 양도분의 문구는 시행 전인 §154⑤ 단서를 근거로 들지 않는다", () => {
  const OLD = { transferDate: "2023-06-10" };
  const oldForm = (shape: J, o: J, change: string) => mkForm({ assets: [C2H(change, { ...shape, ...o })], houses: [], form: { ...NOT_REGULATED, ...OLD } });

  it("거주 상한 · 구간 차단 문구 — 차단은 그대로", () => {
    const over = messages(oldForm(ALL_COMMERCIAL, { residencePeriodMonthsAsset: "60" }, "2021-12-01")).filter((m) => m.includes("18개월을 넘습니다"));
    const pre = messages(oldForm(ALL_COMMERCIAL, { residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2019-01-01", moveOutDate: "2020-12-31" }] }, "2021-12-01"))
      .filter((m) => m.includes("입주일이 용도변경일(2021-12-01)보다 빠릅니다"));
    expect([over.length, pre.length]).toEqual([1, 1]);
    for (const m of [...over, ...pre]) expect(m).not.toContain("제5항");
  });

  it("코드 없는 소재지의 확인 필요 고지", async () => {
    const r = await run(oldForm(ALL_COMMERCIAL, { regionCode: "" }, "2020-01-10"));
    const notice = r.warnings.filter((w) => String(w).includes("법정동 코드가 없어 상가를 주택으로 바꾼 날"));
    expect(notice).toHaveLength(1);
    expect(String(notice[0])).not.toContain("제5항");
  });
});
