/**
 * N-28 — 공익법인 출연 주식 한도 비율의 시기 구분 (상증법 §16②).
 *
 * 법령 본문 확인(법제처 시행본·부칙):
 *   - 1997.1.1. 시행(제5193호)~2007: 100분의 5.
 *   - 제8828호(2007.12.31.): 성실공익법인등 100분의 10. 부칙 §3 — 2008.1.1. 이후 출연하는 분부터.
 *   - 제14388호 부칙 §3: 성실 10%에서 상호출자제한기업집단 특수관계 제외 — 2017.7.1. 이후 출연분.
 *   - 제15224호(2017.12.19.): 성실 + 의결권 미행사 + 자선·장학·사회복지 100분의 20. 부칙 §1·§9 — 2018.1.1. 이후 출연분.
 *   - 제17654호(2020.12.22.): 본문 100분의 10(가목 20·나목 5·다목 5). 부칙 §3·§5 — 2021.1.1. 이후 **개시하는
 *     과세기간·사업연도** 분부터. 상속개시일 기준이 아니다.
 *
 * 출연은 상속개시일부터 신고기한(§67① 6개월 · §67④ 9개월, 국세기본법 §5① 연장 포함)까지다(§16①). 그래서
 * 시행일마다 「신고기한 < 시행일 = 옛 비율 확정 / 상속개시일 >= 시행일 = 새 비율 확정 / 그 사이 = 알림」이다.
 *   - 2008.1.1.: 거주자 2007년 6월까지 개시분은 기한이 2007년 안, 비거주자(9개월)는 2007년 3월까지.
 *   - 2018.1.1.: 거주자 2017년 6월 개시분은 기한 2017.12.31.(일) → 2018.1.2.로 늘어 확정되지 않는다.
 *   - 2021(사업연도): 거주자 2020년 6월 · 비거주자 2020년 3월 개시분까지 종전 확정, 2022년 개시분부터 현행 확정.
 */
import { describe, it, expect } from "vitest";
import {
  computeRelatedStockExcess,
  relatedStockTypeOptions,
  type PublicInterestType,
} from "@/lib/tax-engine/public-interest-stock-limit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { exemptionCheckedItemSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const NON_RESIDENT = { decedentType: "non_resident" } as const;
const HEIR_ABROAD = { decedentType: "resident", foreignAddressHeir: true } as const;
type Address = typeof NON_RESIDENT | typeof HEIR_ABROAD | Record<string, never>;

const run = (deathDate: string | undefined, type: PublicInterestType, address: Address = {}) =>
  computeRelatedStockExcess({
    donatedShares: 30_000,
    totalShares: 100_000,
    priorHeld: 0,
    type,
    valuePerShare: 100_000,
    opening: { deathDate, ...address },
  });

describe("§16② 비율 — 상속개시일로 확정되는 종전 시기", () => {
  it.each([
    ["2005-06-01", "legacy_general", 0.05],
    ["2007-06-30", "legacy_sincere", 0.05], // 거주자 신고기한 2007.12.30. — 성실 10%(2008 출연분)에 닿지 않는다
    ["2007-07-01", "legacy_sincere", 0.1],
    ["2015-06-01", "legacy_sincere", 0.1],
    ["2017-05-31", "legacy_sincere_charity", 0.1], // 신고기한 2017.11.30. — 20%는 2018 출연분부터
    ["2017-06-01", "legacy_sincere_charity", 0.2], // 신고기한 2017.12.31.(일) → 2018.1.2.
    ["2019-06-01", "legacy_general", 0.05],
    ["2019-06-01", "legacy_sincere", 0.1],
    ["2019-06-01", "legacy_sincere_charity", 0.2],
    ["2020-06-30", "legacy_general", 0.05],
  ] as const)("%s %s → %s", (deathDate, type, ratio) => {
    expect(run(deathDate, type).ratio).toBe(ratio);
  });

  it.each(["general", "charity_no_voting", "mutual_investment_restricted", "art48_11_unmet"] as const)(
    "2019 상속에 저장돼 있던 현행 유형 %s는 5%%로 계산하고 다시 고르라고 알린다",
    (type) => {
      const r = run("2019-06-01", type);
      expect(r.ratio).toBe(0.05);
      expect(r.notice).toContain("유형");
    },
  );

  it("그 시기에 없던 비율을 고르면 알린다 · 맞게 고르면 알리지 않는다", () => {
    expect(run("2005-06-01", "legacy_sincere").notice).toContain("2008.1.1.");
    expect(run("2016-06-01", "legacy_sincere_charity").notice).toContain("2018.1.1.");
    expect(run("2019-06-01", "legacy_sincere").notice).toBeUndefined();
  });
});

describe("§16② 비율 — 출연일에 따라 갈리는 2007·2017 구간은 2020 구간처럼 알린다", () => {
  it.each([
    ["2007-07-01", {}, "legacy_sincere", 0.1, "2008.1.1."],
    ["2007-04-01", NON_RESIDENT, "legacy_sincere", 0.1, "2008.1.1."],
    ["2007-04-01", HEIR_ABROAD, "legacy_sincere", 0.1, "2008.1.1."],
    ["2017-07-01", {}, "legacy_sincere_charity", 0.2, "2018.1.1."],
    ["2017-04-01", NON_RESIDENT, "legacy_sincere_charity", 0.2, "2018.1.1."],
  ] as const)("%s %o %s → %s + 안내", (deathDate, address, type, ratio, from) => {
    const r = run(deathDate, type, address);
    expect(r.ratio).toBe(ratio);
    expect(r.notice).toContain(from);
    expect(r.notice).toContain("그 전에 출연했으면");
    expect(r.notice!.length).toBeLessThanOrEqual(150);
  });

  it.each([
    ["2008-01-01", "legacy_sincere"],
    ["2018-01-01", "legacy_sincere_charity"],
    ["2017-07-01", "legacy_sincere"], // 10%는 이미 확정
    ["2007-07-01", "legacy_general"], // 5%는 출연일과 무관
  ] as const)("%s %s → 안내 없음", (deathDate, type) => {
    expect(run(deathDate, type).notice).toBeUndefined();
  });

  it.each([
    ["2007-04-01", {}, "legacy_sincere", 0.05], // 거주자 기한 2007.10.1.
    ["2007-03-31", NON_RESIDENT, "legacy_sincere", 0.05], // 비거주자 기한 2007.12.31.
    ["2017-04-01", {}, "legacy_sincere_charity", 0.1], // 거주자 기한 2017.10.31.
    ["2017-03-31", NON_RESIDENT, "legacy_sincere_charity", 0.2], // 비거주자 기한 2017.12.31.(일) → 2018.1.2.
  ] as const)("경계 %s %o %s → %s", (deathDate, address, type, ratio) => {
    expect(run(deathDate, type, address).ratio).toBe(ratio);
  });
});

describe("§16② 비율 — 확정되지 않는 구간과 현행", () => {
  it.each(["2020-07-01", "2020-12-31", "2021-06-01", "2021-12-31"])(
    "%s: 고른 유형대로 계산하고 사업연도 확인을 알린다",
    (deathDate) => {
      expect(run(deathDate, "general").ratio).toBe(0.1);
      expect(run(deathDate, "legacy_general").ratio).toBe(0.05);
      expect(run(deathDate, "general").notice).toContain("사업연도");
      expect(run(deathDate, "legacy_general").notice).toContain("사업연도");
    },
  );

  it("2020년 4~6월 — 거주자는 종전 확정, 9개월이면 확정되지 않는다", () => {
    for (const d of ["2020-04-01", "2020-06-30"]) {
      expect(run(d, "legacy_general").notice).toBeUndefined();
      expect(run(d, "general").ratio).toBe(0.05);
      for (const address of [NON_RESIDENT, HEIR_ABROAD]) {
        expect(run(d, "general", address).ratio).toBe(0.1);
        expect(run(d, "general", address).notice).toContain("사업연도");
      }
    }
    expect(run("2020-03-31", "general", NON_RESIDENT).ratio).toBe(0.05);
  });

  it.each(["2022-01-01", "2026-06-01", undefined])("%s: 현행 비율 · 안내 없음", (deathDate) => {
    expect(run(deathDate, "general").ratio).toBe(0.1);
    expect(run(deathDate, "charity_no_voting").ratio).toBe(0.2);
    expect(run(deathDate, "mutual_investment_restricted").ratio).toBe(0.05);
    expect(run(deathDate, "general").notice).toBeUndefined();
  });

  it("2022 이후에 저장돼 있던 종전 유형은 대응하는 현행 비율 + 다시 고르라는 안내", () => {
    expect(run("2026-06-01", "legacy_general")).toMatchObject({ ratio: 0.1 });
    expect(run("2026-06-01", "legacy_sincere_charity")).toMatchObject({ ratio: 0.2 });
    expect(run("2026-06-01", "legacy_general").notice).toContain("유형");
  });

  it("선택지", () => {
    const current = ["general", "charity_no_voting", "mutual_investment_restricted", "art48_11_unmet"];
    const opts = (deathDate?: string, address: Address = {}) => relatedStockTypeOptions({ deathDate, ...address });
    expect(opts("2026-06-01")).toEqual(current);
    expect(opts(undefined)).toEqual(current);
    // 확정 불가 구간 — 출연받은 사업연도의 답이 있어야 그 시기 유형이 나온다
    const legacy = ["legacy_general", "legacy_sincere", "legacy_sincere_charity"];
    expect(opts("2021-06-01")).toEqual([]);
    expect(relatedStockTypeOptions({ deathDate: "2021-06-01" }, "before_2021")).toEqual(legacy);
    expect(relatedStockTypeOptions({ deathDate: "2021-06-01" }, "from_2021")).toEqual(current);
    expect(relatedStockTypeOptions({ deathDate: "2026-06-01" }, "before_2021")).toEqual(current);
    expect(opts("2019-06-01")).toEqual(["legacy_general", "legacy_sincere", "legacy_sincere_charity"]);
    expect(opts("2015-06-01")).toEqual(["legacy_general", "legacy_sincere"]);
    expect(opts("2005-06-01")).toEqual(["legacy_general"]);
    expect(opts("2007-05-01")).toEqual(["legacy_general"]);
    expect(opts("2007-05-01", NON_RESIDENT)).toEqual(["legacy_general", "legacy_sincere"]);
  });

  it("⑫ 스키마가 종전 유형을 버리지 않는다", () => {
    for (const publicInterestType of ["legacy_general", "legacy_sincere", "legacy_sincere_charity"]) {
      const parsed = exemptionCheckedItemSchema.parse({ ruleId: "inh_public_interest", claimedAmount: 1, publicInterestType });
      expect(parsed.publicInterestType).toBe(publicInterestType);
    }
  });
});

describe("§16② — 상속세 전체 계산에 상속개시일이 전달된다", () => {
  const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
  const calc = (
    deathDate: string,
    publicInterestType: PublicInterestType,
    over: Partial<InheritanceTaxInput> = {},
  ) =>
    calcInheritanceTax({
      decedentType: "resident",
      deathDate,
      estateItems: [{ id: "e1", category: "other", name: "재산", marketValue: 6_000_000_000 } as EstateItem],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [CHILD],
      deductionInput: { heirs: [CHILD], deathDate },
      creditInput: { isFiledOnTime: true },
      exemptions: [
        {
          ruleId: "inh_public_interest",
          claimedAmount: 1_000_000_000,
          publicInterestType,
          relatedStockDonatedShares: 10_000,
          relatedStockTotalShares: 100_000,
          relatedStockValuePerShare: 100_000,
        },
      ],
      ...over,
    } as InheritanceTaxInput);

  it("2005 상속 10% 출연: 5% 초과분 5억이 과세가액에 남는다", () => {
    const r = calc("2005-06-01", "legacy_general");
    expect(r.exemptionDetail?.itemResults?.[0]).toMatchObject({ exemptAmount: 500_000_000, taxableOverflow: 500_000_000 });
  });

  it("2021 상속(확정 불가 구간): 계산은 고른 유형 · 그 항목의 결과 경고에 사업연도 안내", () => {
    const r = calc("2021-06-01", "general");
    expect(r.exemptionDetail?.itemResults?.[0]).toMatchObject({ exemptAmount: 1_000_000_000, taxableOverflow: 0 });
    // 비과세·불산입 항목 경고는 결과 화면 항목 카드와 PDF 묶음이 그린다(result.warnings 아님)
    expect(r.exemptionDetail?.itemResults?.[0].warnings.some((w) => w.includes("사업연도"))).toBe(true);
  });

  it("확정 불가 구간의 직접 호출은 답이 없으면 고른 유형 + 안내, 답이 맞으면 안내 없음", () => {
    const opening = { deathDate: "2021-06-01" };
    const base = { donatedShares: 30_000, totalShares: 100_000, priorHeld: 0, valuePerShare: 100_000, opening };
    expect(computeRelatedStockExcess({ ...base, type: "general" }).notice).toContain("사업연도");
    expect(computeRelatedStockExcess({ ...base, type: "general", businessYear: "from_2021" }).notice).toBeUndefined();
    expect(computeRelatedStockExcess({ ...base, type: "legacy_general", businessYear: "before_2021" })).toMatchObject({ ratio: 0.05 });
    expect(computeRelatedStockExcess({ ...base, type: "general", businessYear: "before_2021" }).notice).toContain("사업연도");
  });

  it("2020년 5월 상속 — 비거주자·외국 주소 상속인이면 현행 10%가 가능하고, 거주자는 5%다", () => {
    expect(calc("2020-05-01", "general").exemptionDetail?.itemResults?.[0]).toMatchObject({ taxableOverflow: 500_000_000 });
    for (const over of [{ decedentType: "non_resident" as const }, { foreignAddressHeir: true }]) {
      expect(calc("2020-05-01", "general", over).exemptionDetail?.itemResults?.[0]).toMatchObject({ taxableOverflow: 0 });
    }
  });

  it("2026 상속 현행 10% — 전액 불산입", () => {
    expect(calc("2026-06-01", "general").exemptionDetail?.itemResults?.[0]).toMatchObject({ taxableOverflow: 0 });
  });
});
