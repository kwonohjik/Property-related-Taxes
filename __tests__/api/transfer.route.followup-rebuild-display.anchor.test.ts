/**
 * anchor — 헐고 다시 지은 주택의 표시 (세액 불변).
 *  - 자가 재건축의 보유 기산일은 공사기간을 뺀 합성 날짜라 입력에 없다 — 헐기 전 주택 취득일과 「공사기간 제외」로 적는다(요건 검토 고지).
 *  - 「거주기간이 보유기간을 넘는다」는 ⑧(계산기 · 판정 메뉴)·⑫ 문구는 재건축 답이 있으면 「헐린 주택에서 거주한 개월」 칸을 안내한다.
 *
 * 공통 시료: 헐기 전 2021-01-01 · 멸실 2021-06-01 · 사용승인 2022-01-01 · 2023-05-01 양도 — 합성 기산일부터 1년 8개월(2년 미달).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { HOUSE, blockedFields, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const SELF = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2021-01-01", selfRebuildDemolitionDate: "2021-06-01", acquisitionDate: "2022-01-01" };
const MEMBER = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2021-09-01", acquisitionDate: "2022-01-01" };
const base = { transferDate: "2023-05-01", form: { isRegulatedArea: false }, n: 0 };
const single = (o: J) => mkForm({ ...base, assets: [HOUSE({ actualSalePrice: "800000000", ...o })] });

describe("보유 미달 표시 — 입력한 날짜로 적는다", () => {
  it("자가 재건축 — 요건 검토 고지가 헐기 전 주택 취득일과 공사기간 제외를 적는다", async () => {
    const text = (await run(single(SELF))).warnings.join("\n");
    expect(text).toContain("헐기 전 주택 취득일 2021-01-01");
    expect(text).toContain("보유기간(공사기간 제외) 1년 8개월");
    expect(text).not.toContain("보유 기산일");
  }, 60_000);

  it.each([
    ["일반 취득", { acquisitionDate: "2022-01-01" }, "보유 기산일 2022-01-01"],
    ["원조합원 — 기산일이 입력한 헐기 전 취득일", MEMBER, "보유 기산일 2021-09-01"],
    ["자가 재건축 · 멸실일 미입력(통산 없음)", { ...SELF, selfRebuildDemolitionDate: "" }, "보유 기산일 2022-01-01"],
  ])("대조 — %s은 「보유 기산일」 그대로", async (_l, house, expected) => {
    expect((await run(single(house))).warnings.join("\n")).toContain(expected);
  }, 60_000);
});

describe("거주기간 > 보유기간 — ⑧·⑫가 「헐린 주택에서 거주한 개월」 칸을 안내", () => {
  const FIELD = "「헐린 주택에서 거주한 개월」 칸";
  const messages = (o: J) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, single(o)).map((i) => i.message));
  const long = { residenceInputMode: "direct", residencePeriodMonthsAsset: "60" };
  const judgeMessages = (o: J) => {
    const f = single(o);
    const menu = {
      ...createInitialOneHouseJudgmentForm(),
      transferDate: f.transferDate,
      contractTotalPrice: f.contractTotalPrice,
      isOneHousehold: true,
      isRegulatedArea: false,
      assets: f.assets,
      houses: [],
      presaleRights: [],
    } as OneHouseJudgmentFormData;
    return [0, 1, 2, 3].flatMap((s) => validateStepByIndex(menu, s).map((e) => e.message));
  };

  it.each([["자가 재건축", SELF], ["원조합원", MEMBER]])("%s", async (_l, house) => {
    expect(messages({ ...house, ...long }).join("\n")).toContain(FIELD);
    expect(judgeMessages({ ...house, ...long }).join("\n")).toContain(FIELD);
    // ⑫ — 화면 검증을 우회한 요청
    await expect(run(single({ ...house, ...long }))).rejects.toThrow(FIELD);
  }, 60_000);

  it("대조 — 일반 취득에는 그 칸을 말하지 않는다", () => {
    const o = { acquisitionDate: "2022-01-01", ...long };
    expect(blockedFields(single(o))).toContain("residencePeriodMonthsAsset");
    expect(messages(o).join("\n")).not.toContain(FIELD);
    expect(judgeMessages(o).join("\n")).toContain("거주기간");
    expect(judgeMessages(o).join("\n")).not.toContain(FIELD);
  });
});
