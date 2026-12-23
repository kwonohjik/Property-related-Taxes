/**
 * 승계조합원 완공 APT(입주권 상속 → 준공 후 양도) — 표시가 계산(준공일 기산 · 단순 차감)과 맞는다.
 * 시료: 교재 재개발 승계조합원 — 상속 2020-04-15 · 준공 2025-12-02 · 양도 2026-02-16 · 920,000,000 − 450,000,000 − 150,000,000.
 * 종전: 신고서 합계 열이 취득일자 2020-04-15·보유기간 5년 10월(세율은 70%), 명세서 산식이 §166 분할 문구, 입력 안내가 종전자산·세율 기산일 문구였다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { getAcqDateForCard } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { applyRedevelopmentOverrides } from "@/components/calc/results/transfer/DetailedStatementRedevOverrides";
import type { StatementItem } from "@/components/calc/results/transfer/DetailedStatementConfig";
import { RedevelopmentDeemedAcquisitionNotice } from "@/components/calc/transfer/RedevelopmentDeemedAcquisitionNotice";
import { CompanionAcqInheritanceBlock } from "@/components/calc/transfer/CompanionAcqInheritanceBlock";
import { RedevelopmentBlock } from "@/components/calc/transfer/RedevelopmentBlock";
import { PostDeemedInputs } from "@/components/calc/transfer/inheritance/PostDeemedInputs";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const d = (s: string) => new Date(s);
const asset = (over: Partial<AssetForm> = {}): AssetForm => ({
  ...makeDefaultAsset(1),
  assetKind: "redevelopment_apt",
  acquisitionCause: "inheritance",
  acquisitionDate: "2020-04-15",
  inheritanceStartDate: "2020-04-15",
  decedentAcquisitionDate: "2010-01-01",
  redevSubject: "apt",
  redevIsSuccessorMember: "yes",
  redevApprovalDate: "2016-02-20",
  redevCompletionDate: "2025-12-02",
  ...over,
});
const form = (a: AssetForm): TransferFormData =>
  ({ ...createDefaultTransferFormData(), transferDate: "2026-02-16", contractTotalPrice: "920,000,000", assets: [a] }) as TransferFormData;

const result = () =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt",
      transferPrice: 920_000_000,
      transferDate: d("2026-02-16"),
      acquisitionPrice: 450_000_000,
      acquisitionDate: d("2020-04-15"),
      isOneHousehold: false,
      redevelopment: {
        subject: "apt",
        approvalLawBasis: "urban_renovation_art_74",
        approvalDate: d("2016-02-20"),
        settlementDirection: "pay",
        postApprovalExpenses: 150_000_000,
        originalAssetType: "housing",
        isSuccessorMember: true,
        completionDate: d("2025-12-02"),
      },
    } as Partial<TransferTaxInput>),
    makeMockRates(),
  );

describe("신고서 양식 — 합계 열 취득일자·보유기간", () => {
  it("승계조합원: 합계 열이 준공일·0년 2월이고 분기 열·세율과 맞는다", () => {
    const r = result();
    expect(r.transferGain).toBe(320_000_000);
    const rows = buildRows(r, "redev-4split", form(asset()));
    const row = (label: string) => rows.find((x) => x.label === label)!.values;
    expect(row("취득일자").total).toBe("2025-12-02");
    expect(row("취득일자").postApprovalExistingHouse).toBe("2025-12-02");
    expect(row("보유기간").total).toBe("0년 2월");
  });

  it("승계조합원: 해당 없는 인가전·청산금 열은 일자·기간이 「-」이고, 원조합원은 종전대로 찍힌다", () => {
    const values = (r: ReturnType<typeof result>, a: AssetForm, label: string) =>
      buildRows(r, "redev-4split", form(a)).find((x) => x.label === label)!.values;
    for (const label of ["양도일자", "취득일자", "보유기간"])
      for (const col of ["preApproval", "settlement"]) expect(values(result(), asset(), label)[col], `${label} ${col}`).toBe("-");
    expect(values(result(), asset(), "양도일자").postApprovalExistingHouse).toBe("2026-02-16");
    // 대조군 — 같은 결과에서 승계 표시만 끄면 두 열에 일자가 찍힌다
    const r = result();
    const original = { ...r, redevelopmentDetail: { ...r.redevelopmentDetail!, successorMemberApplied: undefined } };
    expect(values(original, asset({ redevIsSuccessorMember: "no" }), "취득일자").preApproval).not.toBe("-");
  });

  it("다건 열도 같은 취득일이고, 원조합원은 종전 취득일 그대로다", () => {
    expect(getAcqDateForCard(asset(), "primary")).toBe("2025-12-02");
    expect(getAcqDateForCard(asset({ redevIsSuccessorMember: "no" }), "primary")).toBe("2020-04-15");
  });
});

describe("상세명세서 합계 줄 — 단순 차감 설명", () => {
  it("필요경비~양도소득금액 산식에 §166 분할 문구가 없다", () => {
    const keys = ["expenses", "transferGain", "ltDeduction", "ltHoldingPart", "ltResidencePart", "incomeAmount"];
    const items = new Map(keys.map((k) => [k, { label: k, value: 0, formula: "" } as unknown as StatementItem]));
    applyRedevelopmentOverrides(items as never, result().redevelopmentDetail!, 920_000_000, "apt", "pay");
    for (const k of keys) {
      const it = items.get(k)!;
      expect(`${it.formula} ${it.note ?? ""} ${it.legalBasis}`, k).not.toMatch(/분할별|분기별|인가전|청산금|§166⑤|§166①/);
      expect(it.formula, k).not.toBe("");
    }
    expect(items.get("transferGain")!.formula).toContain("양도가액 − 취득가액 − 필요경비");
    expect(items.get("ltDeduction")!.formula).toContain("준공일");
  });
});

describe("입력 안내", () => {
  it("종전자산 취득가액 카드는 승계조합원에게 뜨지 않고 원조합원에게는 뜬다", () => {
    const { container } = render(<RedevelopmentDeemedAcquisitionNotice acquisitionCause="inheritance" isSuccessorApt />);
    expect(container.textContent).toBe("");
    cleanup();
    render(<RedevelopmentDeemedAcquisitionNotice acquisitionCause="inheritance" />);
    expect(screen.getByText(/종전자산 취득가액 — 상속개시일/)).toBeTruthy();
  });

  it("피상속인 취득일 안내가 세율 기산일이라고 하지 않는다", () => {
    render(<CompanionAcqInheritanceBlock asset={asset()} onChange={() => {}} />);
    const text = screen.getByTestId("decedent-acq-date-uses").textContent ?? "";
    expect(text).toContain("준공일부터");
    expect(text).toContain("세율에 쓰이지 않습니다");
    expect(text).not.toContain("§104②1호");
  });

  it("승계 취득가액 근거는 시행령 §163⑨이고 종전자산 카드가 없다", () => {
    const { container } = render(<RedevelopmentBlock asset={asset()} onChange={() => {}} transferDate="2026-02-16" />);
    const text = container.textContent ?? "";
    expect(text).toContain("시행령 §163⑨(상속개시일·증여일 현재 평가액)");
    expect(text).not.toContain("§162①5호");
    expect(text).not.toContain("종전자산 취득가액 — 상속개시일");
  });
});

describe("피상속인 취득일 · 평가방법 이름 — 입주권 상속", () => {
  const valuation = (over: Partial<AssetForm>) => {
    render(<PostDeemedInputs asset={asset({ inheritanceValuationMethod: "supplementary", ...over })} onChange={() => {}} transferDate="2026-02-16" />);
    return document.body.textContent ?? "";
  };
  it("쓰임이 없으면 「비워 두어도 됩니다」 · 수용이면 그 문장이 없다", () => {
    const { rerender } = render(<CompanionAcqInheritanceBlock asset={asset()} onChange={() => {}} />);
    expect(screen.getByTestId("decedent-acq-date-uses").textContent).toContain("비워 두어도 됩니다");
    rerender(<CompanionAcqInheritanceBlock asset={asset({ transferCause: "public_expropriation" })} onChange={() => {}} />);
    expect(screen.getByTestId("decedent-acq-date-uses").textContent).not.toContain("비워 두어도");
  });
  it.each([
    ["준공 전 상속(입주권) 완공APT", {}, "보충적평가액 (권리가액 등)"],
    ["승계 입주권", { assetKind: "right_to_move_in", isSuccessorRightToMoveIn: true }, "보충적평가액 (권리가액 등)"],
    ["분양권", { assetKind: "presale_right" }, "보충적평가액 (납입액 등)"],
    ["준공 뒤 상속(건물) 완공APT", { acquisitionDate: "2025-12-10", inheritanceStartDate: "2025-12-10" }, "보충적평가액 (공시가격)"],
    ["주택", { assetKind: "housing", redevIsSuccessorMember: "" }, "보충적평가액 (공시가격)"],
  ] as [string, Partial<AssetForm>, string][])("%s → %s", (_n, over, label) => {
    const text = valuation(over);
    expect(text).toContain(label);
    expect(text.includes("상증령 §51②")).toBe(!label.includes("공시가격"));
  });
});
