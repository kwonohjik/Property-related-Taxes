/**
 * 감면분 농특세 비과세 근거 항 번호의 시기 — 취득세 감면 후속 리뷰 2026-12-22 AF-16(G3-01)
 *
 * 농어촌특별세법 시행령 §4 「법 제4조제12호에서 "대통령령으로 정하는 것"이란 다음 각 호의 감면을 말한다」 목록은
 * 2022.12.31.까지 시행본(영 제32449호 2022.2.18. 시행 · MST 240651 — KoreanLaw 실독)에서 ⑥이었고, 2023.1.1. 시행본
 * (영 제32431호 · MST 240321)에서 ③(증권시장 — 신설 2022.2.15.)이 들어오며 ⑦이 됐다. 5호에 「제16조제1항」·「제58조의2」·「제80조」.
 * 세액(감면분 농특세 0원)은 그대로 — 근거 표기만 시기별로.
 */
import { describe, it, expect } from "vitest";
import { built as bBuilt, bought as bBought, kc, fr } from "./business-fixtures";
import { built as rBuilt, rural } from "./regional-housing-fixtures";

const OLD = "농어촌특별세법 시행령 §4⑥5호";
const NEW = "농어촌특별세법 시행령 §4⑦5호";
const ruralBasis = (b: readonly string[] | undefined) => (b ?? []).filter((s) => s.startsWith("농어촌특별세법 시행령 §4"));

const kcAt = (d: string) => bBuilt(1_000_000_000, { ...kc({ knowledgeCenterRegionCode: "51150" }), usageApprovalDate: d });
const frAt = (d: string) => {
  const y = Number(d.slice(0, 4));
  return bBought("land", 500_000_000, {
    ...fr({ factoryRelocOldOperationStopDate: `${y}-05-01`, factoryRelocNewBusinessStartDate: `${y + 1}-01-10`, factoryRelocOldClosedDate: `${y + 1}-03-31`, factoryRelocConstructionStartDate: `${y}-11-01` }),
    balancePaymentDate: d, registrationDate: d,
  });
};
const rhAt = (d: string) => rBuilt(300_000_000, d, rural({ ruralHousingResidentAtAcq: true }));

describe("AF-16 감면분 농특세 비과세 근거 — 2022.12.31.까지 ⑥5호 · 2023.1.1.부터 ⑦5호", () => {
  it.each([
    ["지식산업센터 §58의2", kcAt, "knowledgeCenterDetail"],
    ["공장 지방 이전 §80", frAt, "factoryRelocDetail"],
    ["농어촌 주택개량 §16", rhAt, "ruralHousingDetail"],
  ] as const)("%s — 2022-06-01·2022-12-31은 ⑥5호, 2023-06-01은 ⑦5호 (결과·상세 근거 모두) · 감면분 농특세 0원", (_, at, key) => {
    for (const [d, want] of [["2022-06-01", OLD], ["2022-12-31", OLD], ["2023-06-01", NEW]] as const) {
      const r = at(d);
      const detail = r[key];
      expect(detail?.isEligible, d).toBe(true);
      expect(r.ruralSpecialTaxOnReduction ?? 0, d).toBe(0);
      expect(ruralBasis(r.legalBasis), d).toEqual([want]);
      expect(ruralBasis(detail?.legalBasis), d).toEqual([want]);
      expect(detail?.warnings.join(" ") ?? "", d).not.toContain(want === OLD ? NEW : OLD);
    }
  });

  it("경계 2023-01-01(영 제32431호 시행일)부터 ⑦5호 — 지식산업센터·농어촌 주택개량", () => {
    expect(ruralBasis(kcAt("2023-01-01").legalBasis)).toEqual([NEW]);
    expect(ruralBasis(rhAt("2023-01-01").legalBasis)).toEqual([NEW]);
  });
});
