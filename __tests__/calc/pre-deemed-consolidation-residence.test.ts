// 의제취득일(1985.1.1.)을 동일세대 통산 거주에도 적용 (계획서 pre-deemed-inherit-gift-residence.plan.md v1.3 — Q-2 B 사용자 결정 2026-12-22)
//
// 1984.12.31. 이전에 취득한 주택은 1985.1.1.에 취득한 것으로 본다(법률 제4803호 부칙 제8조) → 보유기간은 그날부터(법 §95④·영 §154⑤) →
// 통산하는 거주도 「보유기간 중 거주기간」(영 §154① 괄호·§159의4)이므로 1985.1.1. 이후만 센다.
// 통산 칸은 개월 수라 날짜로 자를 수 없다 — 상한(`maxPriorResidenceMonthsBetween`)을 1985.1.1.부터 세고, 엔진은 넘는 값을 상한으로 자른다.
import { describe, it, expect } from "vitest";
import {
  maxPriorResidenceMonthsBetween,
  giftHouseholdPriorResidenceMonths,
  priorResidenceCapLabel,
  priorResidenceDeemedHint,
} from "@/lib/tax-engine/one-house/gift-household-basis";
import { cohabitationResidenceMonthsCap, resolveExemptionRequirementResidenceMonths } from "@/lib/tax-engine/one-house/residence-months";
import { landPartResidenceMaxMonths, collectSplitLandResidenceIssues } from "@/lib/tax-engine/transfer-split-land-residence";
import { cohabitationResidenceMonthsError } from "@/lib/calc/same-household-inheritance-order";
import { priorResidenceMonthsError } from "@/lib/calc/gift-household-payload";
import { addPropertyRefines } from "@/lib/api/transfer-tax-schema-refines";
import { carryoverHouseholdStartIssues } from "@/lib/api/transfer-tax-schema-split-carryover";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

const D = (s: string) => new Date(s);
const DEEMED = "의제취득일(1985.1.1.)부터";

describe("공용 상한 leaf — 시작일을 1985-01-01로 올린다", () => {
  it("1980 시작 · 2000-03-01 → 1985-01-01부터 182개월(종전 242)", () => {
    expect(maxPriorResidenceMonthsBetween(D("1980-01-01"), D("2000-03-01"))).toBe(182);
  });
  it("회귀 0 — 1990 시작은 그대로 120개월", () => {
    expect(maxPriorResidenceMonthsBetween(D("1990-01-01"), D("2000-01-01"))).toBe(120);
  });
  it("상속개시일·증여일 자체가 1985 전 → 0", () => {
    expect(maxPriorResidenceMonthsBetween(D("1980-01-01"), D("1984-06-01"))).toBe(0);
  });
  it("상속 §154⑧3호 상한(`cohabitationResidenceMonthsCap`)도 같은 leaf", () => {
    expect(cohabitationResidenceMonthsCap("1983-01-01", "1985-06-01")).toBe(5);
  });
  it("문구 기산일 · 안내 — 1985 전이면 의제취득일, 아니면 호출부 이름 · 안내 없음", () => {
    expect(priorResidenceCapLabel("1980-01-01", "세대 보유 시작일").from).toBe("의제취득일(1985.1.1.)");
    expect(priorResidenceCapLabel("1990-01-01", "세대 보유 시작일")).toEqual({ from: "세대 보유 시작일", note: "" });
    expect(priorResidenceDeemedHint("1984-12-31")).toContain("1985.1.1. 이후 거주 개월만");
    expect(priorResidenceDeemedHint("1985-01-01")).toBeUndefined();
    expect(priorResidenceDeemedHint("")).toBeUndefined();
  });
});

describe("엔진 — 넘는 통산 개월은 상한으로 자른다", () => {
  const inherited = (start: string, inheritance: string, months: number) =>
    resolveExemptionRequirementResidenceMonths({
      acquisitionCause: "inheritance",
      acquisitionDate: D(inheritance),
      residencePeriodMonths: 0,
      decedentSameHouseholdBeforeInheritance: true,
      decedentCohabitationHoldingStartDate: D(start),
      decedentCohabitationResidenceMonths: months,
    } as unknown as TransferTaxInput);

  it("상속 — 동일세대 1983-01-01~상속개시 1985-06-01 · 29개월 입력 → 5개월만 통산(표2 대상 판정 거주 2년 미달)", () => {
    expect(inherited("1983-01-01", "1985-06-01", 29)).toBe(5);
  });
  it("회귀 0 — 1985 이후 시작이면 입력값 그대로(1985-01-01~1987-06-01 · 29개월)", () => {
    expect(inherited("1985-01-01", "1987-06-01", 29)).toBe(29);
  });
  it("증여 — 세대 보유 1980 · 증여 2000-03-01 · 240개월 입력 → 182개월", () => {
    expect(
      giftHouseholdPriorResidenceMonths({
        giftDate: D("2000-03-01"),
        donorAcquisitionDate: D("1975-01-01"),
        continuousSameHousehold: true,
        householdHoldingStartDate: D("1980-01-01"),
        priorHouseholdResidenceMonths: 240,
      }),
    ).toBe(182);
  });
});

describe("⑧ — 상한 초과 문구가 의제취득일을 말한다", () => {
  const inh = (start: string, months: string) =>
    cohabitationResidenceMonthsError({
      acquisitionCause: "inheritance",
      acquisitionDate: "2000-03-01",
      decedentSameHouseholdBeforeInheritance: true,
      decedentCohabitationHoldingStartDate: start,
      decedentCohabitationResidenceMonths: months,
    });
  it("상속 1980 시작 · 200개월 → 「의제취득일(1985.1.1.)부터 상속개시일까지(182개월)」 · 182 → 통과", () => {
    expect(inh("1980-01-01", "200")).toContain(`${DEEMED} 상속개시일까지(182개월)`);
    expect(inh("1980-01-01", "200")).toContain("소득세법 부칙 제8조");
    expect(inh("1980-01-01", "182")).toBeNull();
  });
  it("회귀 — 1990 시작은 종전 문구(동일세대 거주·보유 개시일부터)", () => {
    expect(inh("1990-01-01", "200")).toContain("동일세대 거주·보유 개시일부터 상속개시일까지(122개월)");
  });
  it("증여·이월과세 공용 — 1980 시작 · 200개월 → 의제취득일 문구 · 1990 시작은 종전", () => {
    expect(priorResidenceMonthsError("200", "1980-01-01", "2000-03-01")).toContain(`${DEEMED} 증여일까지(182개월)`);
    expect(priorResidenceMonthsError("182", "1980-01-01", "2000-03-01")).toBeNull();
    expect(priorResidenceMonthsError("200", "1990-01-01", "2000-03-01")).toContain("세대 보유 시작일부터 증여일까지(122개월)");
  });
  it("D2 토지 파트 — 토지 1980 · 건물 증여 2000-03-01 → 상한 182 · 의제취득일 문구", () => {
    expect(landPartResidenceMaxMonths({ landAcquisitionDate: "1980-01-01", buildingAcquisitionDate: "2000-03-01" })).toEqual({ max: 182, startedByDonor: false, deemed: true });
    const issues = collectSplitLandResidenceIssues({
      isSplitable: true, landAcquisitionCause: "purchase", buildingAcquisitionCause: "gift",
      landAcquisitionDate: "1980-01-01",
      buildingAcquisitionDate: "2000-03-01",
      landPartDonorSameHousehold: true,
      landPartPriorHouseholdResidenceMonths: 200,
    } as never);
    expect(issues.map((i) => i.message).join()).toContain(`${DEEMED} 건물 증여일까지(182개월)`);
  });
});

describe("⑫ — 같은 상한", () => {
  const issuesOf = (data: Record<string, unknown>) => {
    const out: string[] = [];
    addPropertyRefines(data as never, { addIssue: (i: { message?: string }) => out.push(i.message ?? "") } as never);
    return out.filter((m) => m.includes("거주 개월"));
  };
  it("상속 — 1980 시작 · 상속개시 2000-03-01 · 200개월 → 의제취득일 문구 · 182 → 없음", () => {
    const base = {
      propertyType: "housing", acquisitionCause: "inheritance", acquisitionDate: "2000-03-01", transferDate: "2026-02-19",
      decedentSameHouseholdBeforeInheritance: true, decedentCohabitationHoldingStartDate: "1980-01-01",
    };
    expect(issuesOf({ ...base, decedentCohabitationResidenceMonths: 200 }).join()).toContain(`${DEEMED} 상속개시일까지(182개월)`);
    expect(issuesOf({ ...base, decedentCohabitationResidenceMonths: 182 })).toEqual([]);
  });
  it("이월과세 — 세대 보유 1980 · 등기접수 2020-03-01 · 500개월 → 의제취득일 문구", () => {
    const out: string[] = [];
    carryoverHouseholdStartIssues(
      { giftRegistryDate: "2020-03-01", donorAcquisitionDate: "1975-01-01", donorSameHouseholdContinuous: true, donorHouseholdHoldingStartDate: "1980-01-01", donorPriorHouseholdResidenceMonths: 500 },
      (_path, message) => out.push(message),
    );
    expect(out.join()).toContain(`${DEEMED} 증여 등기접수일까지(422개월)`);
  });
});
