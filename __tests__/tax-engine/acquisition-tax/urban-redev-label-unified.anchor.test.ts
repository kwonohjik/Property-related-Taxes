/**
 * 계산 단계의 §74 감면 이름 — 요약 줄·지방교육세 감면 산식(감면 종류 표기 「주거환경개선·재개발」)과
 * 감면 단계·최종 납부세액 산식이 같은 이름을 쓴다. 전에는 감면 단계만 「재개발사업 감면」·「주거환경개선사업 감면」이었다.
 * 금액은 바뀌지 않는다 — 문구만 본다.
 */
import { describe, it, expect } from "vitest";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { urbanBuild, urbanBuy } from "../_helpers/urban-redev";

const NAME = "주거환경개선·재개발 감면";
const D = "2025-06-10";

const cases = {
  "⑤ 종전 소유자 청산금 1억(면제분·과세분)": () => urbanBuild(500_000_000, 59, "2024-06-10", {
    urbanRedevProject: "redevelopment", urbanRedevClause: "owner", urbanRedevOwnerStatus: "owner", urbanRedevHousehold: "one_house",
    urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, minTaxSameOwnerPriorTax: 0, urbanRedevLiquidationAmount: 100_000_000,
  } as Partial<AcquisitionTaxInput>),
  "④1호 시행자 대지조성": () => urbanBuild(500_000_000, 59, D, { urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site" }),
  "⑤1호 시행자 대지조성 토지": () => urbanBuy(300_000_000, 0, D, { propertyType: "land", areaSqm: undefined, urbanRedevProject: "redevelopment", urbanRedevClause: "developer_site" }),
};

describe("§74 감면 이름 통일", () => {
  for (const [name, run] of Object.entries(cases)) {
    it(name, () => {
      const r = run();
      expect(r.reductionType).toBe("urban_redev");
      const text = r.steps.map((s) => `${s.label} ${s.formula}`).join("\n");
      expect(text).not.toContain("재개발사업 감면");
      expect(text).not.toContain("주거환경개선사업 감면");
      const step = r.steps.find((s) => s.amount === -r.reductionAmount && s.legalBasis?.includes("§74"))!;
      expect(step.label).toBe(NAME);
      const final = r.steps.find((s) => s.label === "감면 후 최종 납부세액")!;
      expect(final.formula).toContain(`− ${NAME} ${r.reductionAmount.toLocaleString("ko-KR")}`);
    });
  }
});
