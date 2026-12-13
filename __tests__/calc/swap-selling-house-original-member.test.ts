/**
 * anchor — D6 원조합원 행 전환 (P-03-d · MHS2612-MS-16 · 계획 P-03 §3.6 모델 1 · M16-10).
 *
 * 원조합원 행(완공일 = 행 「취득일」 · 기존주택 취득일 = `rightAcquisitionDate`)을 양도 주택으로 바꾸면
 * 취득일·`landAcquisitionDate`는 기존주택 취득일(판정 메뉴 Step3 규약 — 모델 1)로, 블록은 원조합원·기존주택 취득일로 채워진다.
 * 완공일은 양도 주택에 칸이 없어 비우고 묶음 이름으로 고지한다. 파일은 `swap-selling-house.test.ts`(753줄)와 분리했다(800줄 정책).
 *
 * - SW-17 전환 상태 · 고지 · 자기모순 없음 · 왕복 · 다른 경위(승계 권리·자가 재건축)는 계속 고지
 * - M16-10 route — 전환 뒤 ④ 본문·headline = 전환 전 표 ⑤ B 행 · 1주택 축 parity(취득일이 기존주택 취득일을 읽음)
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { sellingHouseOriginIssue } from "@/lib/calc/selling-house-origin-scope";
import { rosterOriginQuestionOpen } from "@/lib/calc/roster-origin-question";
import { swapSellingHouse, ROW_FIELD_DISPOSITION, SELLING_ORIGIN_ANSWER_NOTICE } from "@/lib/calc/swap-selling-house";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { answeredNo } from "./_helpers/phrp-154-10-answer";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const RIGHT_ORIGIN = "신규 주택 취득 경위(§155① — 분양권·입주권·재건축)";
const COMPLETION_LABEL = "원조합원 신축주택 완공일(취득일 칸은 헐기 전 종전주택 취득일로 옮김)";
type Row = Record<string, unknown> & { id: string };

function form(houses: Row[], sellingAcquisitionDate = "2005-01-01"): OneHouseJudgmentFormData {
  const c = {
    id: "p03d", docNo: "", docDate: "", basis: "current", today: "2026-12-07", summary: "", bucket: "match",
    form: {
      transferDate: "2025-03-04", contractTotalPrice: "1500000000", isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: sellingAcquisitionDate, regionCode: GANGNAM, standardPriceAtTransfer: "900000000" },
      houses,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}
async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await surchargePOST(new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
    method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
  }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  return json.data;
}
const errorsOf = (f: OneHouseJudgmentFormData) => validateAllSurchargeSteps(f).filter((e) => e.severity === "error");

const C: Row = { id: "C", regionCode: SEOCHO, officialPrice: "900000000", acquisitionDate: "2006-01-01", acquisitionOrigin: "general" };
const memberRow = (over: Partial<Row> = {}): Row => ({
  id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2024-01-15",
  acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-05-01", ...over,
});

describe("SW-17 MHS2612-MS-16 원조합원 행 → 양도 주택 (모델 1)", () => {
  it("[17-1] 취득일·landAcquisitionDate = 기존주택 취득일 · 블록 원조합원 · 고지에서 경위 묶음 빠지고 완공일 묶음 추가", () => {
    const { form: next, cleared } = swapSellingHouse(form([memberRow(), C]), "B");
    const a = next.assets[0];
    expect([a.acquisitionDate, a.landAcquisitionDate]).toEqual(["2010-05-01", "2010-05-01"]);
    expect([a.sellingHouseRebuildKind, a.sellingHouseExistingAcquisitionDate]).toEqual(["original_member_house", "2010-05-01"]);
    expect(cleared).not.toContain(RIGHT_ORIGIN);
    expect(cleared).toContain(COMPLETION_LABEL);
  });

  it("[17-2] 자기모순 없음 — ⑧ 경위 오류 null · 취득일 = 기존주택 취득일 · ⑧ 0건", () => {
    const next = swapSellingHouse(form([memberRow(), C]), "B").form;
    expect(sellingHouseOriginIssue(next.assets[0], next.houses.length)).toBeNull();
    expect(next.assets[0].acquisitionDate).toBe(next.assets[0].sellingHouseExistingAcquisitionDate);
  });

  it("[17-3] 완공일 = 기존주택 취득일이면 잃는 날짜가 없어 완공일 묶음을 고지하지 않는다", () => {
    const { cleared } = swapSellingHouse(form([memberRow({ acquisitionDate: "2010-05-01" }), C]), "B");
    expect(cleared).not.toContain(COMPLETION_LABEL);
    expect(cleared).not.toContain(RIGHT_ORIGIN);
  });

  it("[17-4] 기존주택 취득일을 비운 원조합원 행은 옮길 날짜가 없어 지금처럼 고지(경위 묶음)", () => {
    const { form: next, cleared } = swapSellingHouse(form([memberRow({ rightAcquisitionDate: "" }), C]), "B");
    expect(cleared).toContain(RIGHT_ORIGIN);
    expect(next.assets[0].acquisitionDate).toBe("2024-01-15");
    expect(next.assets[0].sellingHouseRebuildKind).toBeUndefined();
  });

  it("[17-5] 승계 권리·자가 재건축·분양권 행은 계속 경위 묶음으로 고지하고 블록을 채우지 않는다", () => {
    for (const origin of ["successor_right", "self_rebuild", "presale", "original_member_non_house"]) {
      const { form: next, cleared } = swapSellingHouse(form([memberRow({ acquisitionOrigin: origin }), C]), "B");
      expect(cleared, origin).toContain(RIGHT_ORIGIN);
      expect(next.assets[0].sellingHouseRebuildKind, origin).toBeUndefined();
      expect(next.assets[0].acquisitionDate, origin).toBe("2024-01-15");
    }
  });

  it("[17-6] 역전환 왕복 — 경위·기존주택 취득일 보존 · 행 취득일은 기존주택 취득일 · 「그 밖의 입력」 고지 없음", () => {
    const once = swapSellingHouse(form([memberRow(), C]), "B").form;
    const back = swapSellingHouse(once, "B");
    const row = back.form.houses.find((h) => h.id === "B")!;
    expect([row.acquisitionOrigin, row.rightAcquisitionDate, row.acquisitionDate]).toEqual(["original_member_house", "2010-05-01", "2010-05-01"]);
    expect(back.cleared).not.toContain("양도 주택의 그 밖의 입력");
  });

  it("[17-7] 자가 재건축 양도 주택은 행으로 옮겨지지 않고 「취득 경위 답」 묶음으로 고지(O-8 — 범위 밖)", () => {
    const f = form([memberRow({ acquisitionOrigin: "general" }), C]);
    f.assets[0] = { ...f.assets[0], sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2004-01-01" };
    const { form: next, cleared } = swapSellingHouse(f, "B");
    expect(cleared).toContain(SELLING_ORIGIN_ANSWER_NOTICE);
    expect(next.houses.find((h) => h.id === "B")!.acquisitionOrigin).not.toBe("self_rebuild");
  });

  it("[17-9] MS-16 ⑤ 경위 질문이 닫힌 행의 남은 값은 옮기지 않는다 — 취득일 그대로 · 경위 묶음 고지 · 표 ⑤ B 행 단계 = 전환 뒤 headline", async () => {
    // 양도 주택(2024-06-01 취득)이 행 B 완공일(2024-01-15)보다 늦어 B의 ⑤ 경위 질문이 닫혀 있다 — 남은 원조합원 값이다
    const before = form([memberRow(), C], "2024-06-01");
    expect(rosterOriginQuestionOpen(before, { id: "B", acquisitionDate: "2024-01-15" }, true)).toBe(false);
    const stageBefore = (await judge(before)).rows!.houses.find((r) => r.houseId === "B")!.stage;
    const { form: next, cleared } = swapSellingHouse(before, "B");
    expect(next.assets[0].acquisitionDate).toBe("2024-01-15");
    expect(next.assets[0].sellingHouseRebuildKind).toBeUndefined();
    expect(cleared).toContain(RIGHT_ORIGIN);
    expect(cleared).not.toContain(COMPLETION_LABEL);
    const swapped: OneHouseJudgmentFormData = {
      ...next, contractTotalPrice: "1500000000",
      assets: [{ ...next.assets[0], residenceInputMode: "direct", residencePeriods: [], rentalHousingException: answeredNo(next.assets[0].rentalHousingException) }],
    };
    const d = await judge(swapped);
    expect(stageBefore).toBe("surcharged");
    expect(d.headline!.result.isSurchargeSuspended).toBe(false);
  });

  it("[17-10] 상속 행 · 기존주택 취득일이 완공일보다 늦은 모순 행은 옮기지 않고 경위 묶음으로 고지", () => {
    for (const over of [{ isInherited: true, inheritedDate: "2024-01-15", decedentSameHouseholdAtInheritance: true }, { rightAcquisitionDate: "2024-03-01" }]) {
      const { form: next, cleared } = swapSellingHouse(form([memberRow(over), C]), "B");
      expect(cleared, JSON.stringify(over)).toContain(RIGHT_ORIGIN);
      expect(next.assets[0].sellingHouseRebuildKind, JSON.stringify(over)).toBeUndefined();
      expect(next.assets[0].acquisitionDate, JSON.stringify(over)).not.toBe(over.rightAcquisitionDate ?? "2010-05-01");
    }
  });

  it("[17-11] 상속 양도 주택에 남은 원조합원 블록은 행으로 되돌리지 않고 「취득 경위 답」 묶음으로 고지", () => {
    const f = form([memberRow({ acquisitionOrigin: "general" }), C]);
    f.assets[0] = { ...f.assets[0], acquisitionCause: "inheritance", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2004-01-01" };
    const { form: next, cleared } = swapSellingHouse(f, "B");
    expect(cleared).toContain(SELLING_ORIGIN_ANSWER_NOTICE);
    expect(next.houses.find((h) => h.id === "B")!.rightAcquisitionDate).not.toBe("2004-01-01");
  });

  it("[17-12] 104-0-9 — 상가·토지 출자 원조합원 답(갈래 + 인가일)은 행으로 옮기지 못해 「취득 경위 답」 묶음으로 고지한다", () => {
    const f = form([memberRow({ acquisitionOrigin: "general" }), C]);
    f.assets[0] = { ...f.assets[0], sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-05-01" };
    const { cleared } = swapSellingHouse(f, "B");
    expect(cleared).toContain(SELLING_ORIGIN_ANSWER_NOTICE);
  });

  it("[17-13] 대조 — 취득 경위 답이 없으면 이 묶음을 고지하지 않는다(그 밖의 남은 칸이 이 이름으로 흘러들지 않는다)", () => {
    const f = form([memberRow({ acquisitionOrigin: "general" }), C]);
    f.assets[0] = { ...f.assets[0], isSelfBuilt: true };
    const { cleared } = swapSellingHouse(f, "B");
    expect(cleared).toContain("양도 주택의 그 밖의 입력");
    expect(cleared).not.toContain(SELLING_ORIGIN_ANSWER_NOTICE);
  });

  it("[17-8] ROW_FIELD_DISPOSITION 값 불변 — 경위 세 칸은 그대로 고지 묶음 이름", () => {
    expect([ROW_FIELD_DISPOSITION.acquisitionOrigin, ROW_FIELD_DISPOSITION.rightAcquisitionDate, ROW_FIELD_DISPOSITION.rightApprovalDate]).toEqual([RIGHT_ORIGIN, RIGHT_ORIGIN, RIGHT_ORIGIN]);
  });
});

describe("M16-10 D6 원조합원 행 전환 route (MHS2612-MS-16)", () => {
  it("[M16-10] ④ 본문 acquisitionDate = 원조합원 기존주택 취득일 · headline = 전환 전 표 ⑤ B 행 결론 · 1주택 축 parity", async () => {
    const before = form([memberRow(), C]);
    const stageBefore = (await judge(before)).rows!.houses.find((r) => r.houseId === "B")!.stage;
    expect(stageBefore).toBe("suspended");

    const cleared = swapSellingHouse(before, "B").form;
    // 전환이 비운 양도 행위 사실(양도가액·거주기간·§154⑩ 답)만 사용자가 다시 채운 상태 — 그 밖의 ⑧ 오류가 없어야 한다
    const swapped: OneHouseJudgmentFormData = {
      ...cleared, contractTotalPrice: "1500000000",
      assets: [{ ...cleared.assets[0], residenceInputMode: "direct", residencePeriods: [], rentalHousingException: answeredNo(cleared.assets[0].rentalHousingException) }],
    };
    expect(errorsOf(swapped)).toEqual([]);
    const body = buildMultiHouseSurchargeApiBody(swapped) as { property: { houses: Record<string, unknown>[] } };
    const selling = body.property.houses.find((h) => h.id === "selling")!;
    expect(selling.acquisitionDate).toBe("2010-05-01");
    expect(selling.originalMemberHouseAcquisitionDate).toBe("2010-05-01");

    const d = await judge(swapped);
    expect(d.headline!.result.isSurchargeSuspended).toBe(true); // 전환 전 B 행 stage와 같은 결론
    expect(d.headline!.result.warnings.filter((w) => w.includes("확인이 필요합니다"))).toEqual([]);

    // 1주택 축 — 같은 폼을 비과세 메뉴 본문으로 만들면 §154①·「취득 당시」·15호 ② 요소가 읽는 취득일이 기존주택 취득일이다
    const oneHouse = buildOneHouseExemptionApiBody(swapped) as unknown as { acquisitionDate?: string; assets?: { acquisitionDate?: string }[] };
    expect(oneHouse.acquisitionDate ?? oneHouse.assets?.[0]?.acquisitionDate).toBe("2010-05-01");
  });
});
