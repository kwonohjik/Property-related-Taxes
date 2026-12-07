/**
 * anchor — 12의2·구 12호 보유기간 기산일의 클라이언트 leaf와 화면 게이트 5곳 (P-03-b · MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 엔진(`resolveSurchargeHoldingStart`)·④ 와이어와 화면 게이트가 같은 기산일을 읽는다 — 3중 패턴.
 * 시료: 양도 2025-03-04(한시 유예 창 안) · 양도 주택 + 명부 2행.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  surchargeHoldingStartOfPrimary,
  isSurchargeSuppressedForPrimary,
  surchargeHoldingMetForPrimary,
} from "@/lib/calc/surcharge-holding-start";
import { sellingOriginalMemberHouseDate, sellingHouseOriginIssue } from "@/lib/calc/selling-house-origin-scope";
import { sellingInheritedDate, buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const asset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({ ...makeDefaultAsset(), assetKind: "housing", acquisitionDate: "2024-01-15", ...over }) as AssetForm;
const member = (over: Partial<AssetForm> = {}) =>
  asset({ sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-05-01", ...over });
const inherited = (over: Partial<AssetForm> = {}) =>
  asset({ acquisitionCause: "inheritance", acquisitionDate: "2000-01-01", inheritanceDate: "2024-01-15", ...over });

describe("sellingOriginalMemberHouseDate (MHS2612-MS-16)", () => {
  it("S-1 원조합원 + 기존주택 취득일 ≤ 취득일 + 명부 있음 → 그 날짜", () => {
    expect(sellingOriginalMemberHouseDate(member(), 2)).toBe("2010-05-01");
  });
  it("S-2 명부가 없으면 질문이 닫혀 있다 → undefined", () => {
    expect(sellingOriginalMemberHouseDate(member(), 0)).toBeUndefined();
  });
  it("S-3 자가 재건축은 괄호 밖 → undefined", () => {
    expect(sellingOriginalMemberHouseDate(member({ sellingHouseRebuildKind: "self_rebuild" }), 2)).toBeUndefined();
  });
  it("S-4 기존주택 취득일이 취득일보다 늦으면 버린다(엔진 leaf와 같은 술어)", () => {
    expect(sellingOriginalMemberHouseDate(member({ sellingHouseExistingAcquisitionDate: "2024-02-01" }), 2)).toBeUndefined();
  });
  it("S-5 비주택 자산이면 질문이 닫혀 stale 값을 읽지 않는다", () => {
    expect(sellingOriginalMemberHouseDate(member({ assetKind: "land" }), 2)).toBeUndefined();
  });
});

describe("surchargeHoldingStartOfPrimary — 엔진 우선순위와 같은 순서", () => {
  it("L-1 원조합원 > 행 취득일", () => {
    expect(surchargeHoldingStartOfPrimary(member(), 2)).toBe("2010-05-01");
  });
  it("L-2 상속개시일이 취득일보다 늦으면 상속개시일", () => {
    expect(surchargeHoldingStartOfPrimary(inherited(), 2)).toBe("2024-01-15");
  });
  it("L-3 상속개시일이 취득일 이전(완공 예외)이면 취득일", () => {
    expect(surchargeHoldingStartOfPrimary(inherited({ acquisitionDate: "2024-01-15", inheritanceDate: "2020-01-01" }), 2)).toBe("2024-01-15");
  });
  it("L-4 상속 칸이 비면 취득일", () => {
    expect(surchargeHoldingStartOfPrimary(inherited({ inheritanceDate: "" }), 2)).toBe("2000-01-01");
  });
  it("L-5 일반 취득 → 취득일 · 자산이 없으면 undefined", () => {
    expect(surchargeHoldingStartOfPrimary(asset(), 2)).toBe("2024-01-15");
    expect(surchargeHoldingStartOfPrimary(undefined, 2)).toBeUndefined();
  });
  it("L-6 ④ leaf와 같은 값 — 상속 D2(건물만 상속 + 토지 매매)면 상속 갈래를 쓰지 않는다", () => {
    const a = asset({ acquisitionCause: "purchase", acquisitionDate: "2000-01-01", inheritanceDate: "2024-01-15" });
    expect(sellingInheritedDate(a)).toBeUndefined();
    expect(surchargeHoldingStartOfPrimary(a, 2)).toBe("2000-01-01");
  });
});

describe("게이트 — 같은 기산일로 창 안/밖을 가른다", () => {
  it("G-1 원조합원 블록(취득일 2024-01-15 · 기존 2010-05-01) 양도 2025-03-04 → 한시 유예 대상(창 안 · 2년 이상)", () => {
    expect(isSurchargeSuppressedForPrimary("2025-03-04", member(), 2)).toBe(true);
    expect(isSurchargeSuppressedForPrimary("2025-03-04", asset(), 2)).toBe(false); // 대조: 일반 취득은 보유 1년
  });
  it("G-2 상속 · 숨은 개시일 2024-01-15 → 창 안이 아니다(보유 2년 미만)", () => {
    expect(isSurchargeSuppressedForPrimary("2025-03-04", inherited(), 2)).toBe(false);
    expect(isSurchargeSuppressedForPrimary("2025-03-04", inherited({ inheritanceDate: "" }), 2)).toBe(true);
  });
  it("G-3 경과조치 미리보기 — 보유 2년 충족 여부(창 판정 없음) · 기산일이 없으면 undefined", () => {
    expect(surchargeHoldingMetForPrimary(new Date("2026-08-01"), member(), 2)).toBe(true);
    expect(surchargeHoldingMetForPrimary(new Date("2025-03-04"), asset(), 2)).toBe(false);
    expect(surchargeHoldingMetForPrimary(new Date("2025-03-04"), asset({ acquisitionDate: "" }), 2)).toBeUndefined();
  });
  it("G-4 gracePeriodInScope — 원조합원 블록이면 창 안이라 칸이 닫히고, 블록을 일반 취득으로 돌리면 열린다", () => {
    const rows = [{ id: "B" }, { id: "C" }] as unknown as HouseEntry[];
    const base = { transferDate: "2025-03-04", isOneHousehold: true, householdHousingCount: "3", houses: rows, presaleRights: [] };
    expect(gracePeriodInScope({ ...base, assets: [member()] })).toBe(false);
    expect(gracePeriodInScope({ ...base, assets: [asset()] })).toBe(true);
  });
});

describe("④ 양도 행 와이어", () => {
  const rows = [{ id: "B", acquisitionDate: "2005-01-01" }] as unknown as HouseEntry[];
  const sellingOf = (a: AssetForm, options?: { omitSurchargeOnlyRowFacts?: boolean }) =>
    (buildHousesPayload(a, rows, 0, undefined, "2025-03-04", options) as Record<string, unknown>[])[0];
  it("W-1 원조합원 블록이 열리면 originalMemberHouseAcquisitionDate를 싣는다", () => {
    expect(sellingOf(member()).originalMemberHouseAcquisitionDate).toBe("2010-05-01");
  });
  it("W-2 1주택 본문(omitSurchargeOnlyRowFacts)에는 싣지 않는다", () => {
    expect(sellingOf(member(), { omitSurchargeOnlyRowFacts: true }).originalMemberHouseAcquisitionDate).toBeUndefined();
  });
  it("W-3 상속 inheritedDate는 leaf와 같은 값", () => {
    expect(sellingOf(inherited()).inheritedDate).toBe("2024-01-15");
  });
});

describe("⑧ 메시지 — 헐기 전 날짜가 취득일보다 늦다", () => {
  it("V-1 두 입력 모델 모두 막다른 길이 없는 문구", () => {
    const issue = sellingHouseOriginIssue(member({ sellingHouseExistingAcquisitionDate: "2024-02-01" }), 2);
    expect(issue?.message).toBe("헐기 전 주택 취득일은 양도 주택의 취득일보다 늦을 수 없습니다 — 취득일 칸에 헐기 전 날짜를 넣었다면 같은 날짜를 넣으세요.");
  });
  it("V-2 완공일을 취득일 칸에 넣은 블록 모델(기존주택 ≤ 취득일)은 막지 않는다 — O-7 기본안", () => {
    expect(sellingHouseOriginIssue(member(), 2)).toBeNull();
  });
});

describe("역grep — 게이트가 한 leaf로 모였다", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? (n === "node_modules" || n === ".next" ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
  const root = process.cwd();
  it("R-1 isMultiHouseSurchargeSuppressed( 호출은 leaf 한 곳(정의 파일 제외)", () => {
    const hits = ["app", "components", "lib/calc"]
      .flatMap((d) => walk(join(root, d)))
      .filter((f) => !f.endsWith("transfer-tax-api-helpers.ts"))
      .filter((f) => /isMultiHouseSurchargeSuppressed\(/.test(readFileSync(f, "utf8")))
      .map((f) => f.replace(root + "/", ""));
    expect(hits).toEqual(["lib/calc/surcharge-holding-start.ts"]);
  });
  it("R-2 meetsSurchargeSuspensionHolding( 직접 호출이 app·components에 없다", () => {
    const hits = ["app", "components"]
      .flatMap((d) => walk(join(root, d)))
      .filter((f) => /meetsSurchargeSuspensionHolding\(/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
