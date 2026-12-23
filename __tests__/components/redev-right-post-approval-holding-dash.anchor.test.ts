/**
 * anchor: 조합원입주권 양도 신고서 표 — ② 인가후 열의 「보유기간」은 세 분기 모두 「-」.
 *
 * 인가후 양도차익은 장기보유특별공제 대상이 아니다(소득세법 §95② 본문 괄호). 수령(가목)·토지 출자 납부
 * 분기는 이미 「-」였고 주택 출자 납부 분기만 인가일~양도일 기간(예: 7년 4월)을 찍어 표시가 갈렸다
 * (2026-12-23 사용자 「보유기간 칸 표시 통일해」). ① 인가전 열은 §166⑤1호 기간을 그대로 보여야 한다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

const rates = makeMockRates();
const D = (s: string) => new Date(s);

type Redev = NonNullable<TransferTaxInput["redevelopment"]>;

function run(redev: Partial<Redev>, extra: Partial<TransferTaxInput> = {}) {
  const input = baseTransferInput({
    propertyType: "right_to_move_in",
    transferPrice: 520_000_000,
    transferDate: D("2026-03-02"),
    acquisitionDate: D("2007-04-09"),
    acquisitionPrice: 100_000_000,
    expenses: 0,
    useEstimatedAcquisition: false,
    isOneHousehold: false,
    householdHousingCount: 2,
    householdRightCount: 1,
    residencePeriodMonths: 0,
    ...extra,
    redevelopment: {
      subject: "right",
      approvalLawBasis: "urban_renovation_art_74",
      approvalDate: D("2014-10-23"),
      rightsValue: 300_000_000,
      settlementDirection: "pay",
      settlementAmount: 100_000_000,
      preApprovalExpenses: 0,
      postApprovalExpenses: 0,
      originalAssetType: "housing",
      ...redev,
    } as Redev,
  } as Partial<TransferTaxInput>);
  const result = calculateTransferTax(input, rates);
  const dir = (redev.settlementDirection ?? "pay") as "pay" | "receive";
  const { mode, columns } = deriveColumns(result as never, undefined, "right", dir);
  const rows = buildRows(result, mode);
  const holding = rows.find((r) => r.label === "보유기간")!;
  return { mode, keys: columns.map((c) => c.key), holding };
}

describe("입주권 ② 인가후 열 보유기간 = 「-」", () => {
  it("🔴 주택 출자·청산금 납부 (redev-right-pay)", () => {
    const { mode, keys, holding } = run({});
    expect(mode).toBe("redev-right-pay");
    expect(keys).toEqual(["total", "preApproval", "postApproval"]);
    expect(holding.values.postApproval).toBe("-");
    expect(holding.values.preApproval).toBe("7년 6월");
  });

  it("주택 출자·청산금 수령 (redev-right-receive)", () => {
    const { mode, holding } = run({ settlementDirection: "receive", settlementAmount: 50_000_000 }, { transferPrice: 320_000_000 });
    expect(mode).toBe("redev-right-receive");
    expect(holding.values.settlement).toBe("-");
    expect(holding.values.preApproval).toBe("7년 6월");
  });
});
