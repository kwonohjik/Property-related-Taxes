/**
 * anchor — 12의2·구 12호 「법 §95④ 보유기간」 기산점 (P-03-a · MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 폼 → ④ `buildMultiHouseSurchargeApiBody` → route POST(⑫⑭) → 응답. 표 ⑤ 행 결과를 읽는다.
 * 시료: 강남 양도 주택 2005-01-01 + 명부 B(강남) + C(서초 2006-01-01) · 양도 2025-03-04 · 1세대 · ⑧ 0건.
 *
 * - M16-1~5·8·9·11·12 원조합원 기존주택 취득일(명부 행 ④ echo — ⑤ 경위 질문이 열린 행만)
 * - M24-1~5·7 상속 행의 기산은 상속개시일(영 §162①5호)
 *
 * (P-03-b 몫: M16-6·7 양도 주택 블록, M24-6 · P-03-d 몫: M16-10 D6 원조합원 전환 — `swap-selling-house-original-member.test.ts`에 둔다)
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { POST as POST_OH } from "@/app/api/calc/one-house-exemption/route";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { handoff, runCalc } from "./one-house-pr6b/_helpers";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
type Row = Record<string, unknown> & { id: string };

function form(houses: Row[], top: Record<string, unknown> = {}, asset: Record<string, unknown> = {}): OneHouseJudgmentFormData {
  const c = {
    id: "p03a", docNo: "", docDate: "", basis: "current", today: "2026-12-07", summary: "", bucket: "match",
    form: {
      transferDate: "2025-03-04",
      contractTotalPrice: "1500000000",
      isOneHousehold: true,
      asset: {
        assetKind: "housing", acquisitionDate: "2005-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "900000000", ...asset,
      },
      houses,
      ...top,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await surchargePOST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  return json.data;
}
const rowOf = (d: MultiHouseSurchargeJudgmentResponse, id: string) => d.rows!.houses.find((r) => r.houseId === id)!;
const errorsOf = (f: OneHouseJudgmentFormData) => validateAllSurchargeSteps(f).filter((e) => e.severity === "error");

const C: Row = { id: "C", regionCode: SEOCHO, officialPrice: "900000000", acquisitionDate: "2006-01-01", acquisitionOrigin: "general" };
const memberRow = (over: Partial<Row> = {}): Row => ({
  id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2024-01-15",
  acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-05-01", ...over,
});
const generalRow = (acquisitionDate: string, over: Partial<Row> = {}): Row => ({
  id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate, acquisitionOrigin: "general", ...over,
});

describe("MS-16 원조합원 기존주택 취득일 — 표 ⑤ 명부 행 (MHS2612-MS-16)", () => {
  it("[M16-1] 완공 2024-01-15 · 기존주택 2010-05-01 → 한시 유예(기존주택 취득일부터 센다) · echo", async () => {
    const f = form([memberRow(), C]);
    expect(errorsOf(f)).toEqual([]);
    const row = rowOf(await judge(f), "B");
    expect(row.stage).toBe("suspended");
    expect(row.result.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12의2" });
    expect(row.result.warnings.filter((w) => w.includes("확인이 필요합니다"))).toEqual([]);
  });

  it("[M16-2] 대조 — 같은 사실을 일반 취득 2010-05-01로 넣으면 한시 유예", async () => {
    const d = await judge(form([generalRow("2010-05-01"), C]));
    expect(rowOf(d, "B").stage).toBe("suspended");
    expect(rowOf(d, "B").result.holdingStart).toBeUndefined();
  });

  it("[M16-3] 자가 재건축은 괄호 밖 — 완공일부터 센다(중과 불변)", async () => {
    const f = form([memberRow({ acquisitionOrigin: "self_rebuild" }), C]);
    expect(errorsOf(f)).toEqual([]);
    const row = rowOf(await judge(f), "B");
    expect(row.stage).toBe("surcharged");
    expect(row.result.holdingStart).toBeUndefined();
  });

  it("[M16-4] 양도 2020-03-02 · 완공 2015-01-15 · 기존 2005-05-01 → 구 12호 10년 보유 배제 + echo(배제 반환부에도)", async () => {
    const f = form([memberRow({ acquisitionDate: "2015-01-15", rightAcquisitionDate: "2005-05-01" }), C], { transferDate: "2020-03-02" });
    expect(errorsOf(f)).toEqual([]);
    const row = rowOf(await judge(f), "B");
    expect(row.result.exclusionReasons.map((e) => e.type)).toContain("long_holding_10y_until_2020_06_30");
    expect(row.result.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12" });
  });

  it("[M16-5] 대조 — 같은 사실을 일반 취득 2005-05-01로 넣으면 10년 보유 배제", async () => {
    const d = await judge(form([generalRow("2005-05-01"), C], { transferDate: "2020-03-02" }));
    expect(rowOf(d, "B").result.exclusionReasons.map((e) => e.type)).toContain("long_holding_10y_until_2020_06_30");
  });

  it("[M16-8] 경계 — 기존주택 2023-03-05(2년 충족) 유예 / 2023-03-06(2년 미만) 중과", async () => {
    const at = async (date: string) => rowOf(await judge(form([memberRow({ rightAcquisitionDate: date }), C])), "B").stage;
    expect(await at("2023-03-05")).toBe("suspended");
    expect(await at("2023-03-06")).toBe("surcharged");
  });

  it("[M16-9] 1주택 메뉴 본문에는 새 키가 없고 중과 본문에는 있다", () => {
    const f = form([memberRow(), C]);
    const rowsOf = (b: { property: Record<string, unknown> }) => (b.property.houses as Record<string, unknown>[]).find((h) => h.id === "B")!;
    expect(rowsOf(buildMultiHouseSurchargeApiBody(f) as never).originalMemberHouseAcquisitionDate).toBe("2010-05-01");
    const oneHouse = (buildOneHouseExemptionApiBody(f) as unknown as { houses?: Record<string, unknown>[] }).houses ?? [];
    expect(oneHouse.length).toBeGreaterThan(0); // 전제 — houses가 비면 아래 not.toContain이 공허하게 통과한다
    expect(JSON.stringify(oneHouse)).not.toContain("originalMemberHouseAcquisitionDate");
    expect(JSON.stringify(oneHouse)).not.toContain("originalMemberNonHouse");
  });

  it("[M16-11] 완공일이 양도 주택 취득일보다 앞선 원조합원 행 — 경위 질문이 닫혀 새 echo 없음(남은 한계 P-03-V11)", async () => {
    const f = form([memberRow(), C], {}, { acquisitionDate: "2024-06-01" });
    const body = buildMultiHouseSurchargeApiBody(f) as { property: { houses: Record<string, unknown>[] } };
    expect(body.property.houses.find((h) => h.id === "B")!.originalMemberHouseAcquisitionDate).toBeUndefined();
    const row = rowOf(await judge(f), "B");
    expect(row.result.holdingStart).toBeUndefined();
    expect(row.stage).toBe("surcharged"); // 남은 한계 고정 — 완공일 기산
  });

  it("[M16-12] 질문이 닫힌 뒤 남은 stale 값은 싣지 않는다 — 결론은 일반 취득 완공일 기산", async () => {
    const open = form([memberRow(), C]);
    expect(rowOf(await judge(open), "B").stage).toBe("suspended");
    // 양도 주택 취득일을 2024-02-01로 고쳐 B(2024-01-15)의 경위 질문이 닫힘 — 경위·날짜 값은 행에 남는다.
    const closed = form([memberRow(), C], {}, { acquisitionDate: "2024-02-01" });
    const body = buildMultiHouseSurchargeApiBody(closed) as { property: { houses: Record<string, unknown>[] } };
    expect(body.property.houses.find((h) => h.id === "B")!.originalMemberHouseAcquisitionDate).toBeUndefined();
    expect(rowOf(await judge(closed), "B").stage).toBe("surcharged");
  });
});

describe("MS-24 상속 행 기산은 상속개시일 (MHS2612-MS-24)", () => {
  const inh = (over: Partial<Row> = {}): Row => ({
    id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2000-01-01",
    isInherited: true, inheritedDate: "2024-01-15", decedentSameHouseholdAtInheritance: true, ...over,
  });

  it("[M24-1] 동일세대 상속 · 취득 2000-01-01 · 개시 2024-01-15 → 중과(개시일부터 센다)", async () => {
    const f = form([inh(), C]);
    expect(errorsOf(f)).toEqual([]);
    const row = rowOf(await judge(f), "B");
    expect(row.stage).toBe("surcharged");
    expect(row.result.holdingStart).toMatchObject({ kind: "inheritance" });
  });

  it("[M24-2] 취득 = 개시 2024-01-15 → 중과 · echo 없음(불변)", async () => {
    const row = rowOf(await judge(form([inh({ acquisitionDate: "2024-01-15" }), C])), "B");
    expect(row.stage).toBe("surcharged");
    expect(row.result.holdingStart).toBeUndefined();
  });

  it("[M24-3] 별도세대 상속 → 상속주택 5년 배제(불변)", async () => {
    const row = rowOf(await judge(form([inh({ decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true }), C])), "B");
    expect(row.result.exclusionReasons.map((e) => e.type)).toContain("inherited_house_5years");
  });

  it("[M24-4] 완공 예외 — 취득 2024-01-15 · 개시 2020-01-01 → 중과(취득일 기산 불변)", async () => {
    const row = rowOf(await judge(form([inh({ acquisitionDate: "2024-01-15", inheritedDate: "2020-01-01" }), C])), "B");
    expect(row.stage).toBe("surcharged");
    expect(row.result.holdingStart).toBeUndefined();
  });

  it("[M24-5] D6 전환(V1 행) — 400이 요구한 칸만 채우도록 막힌다(불변)", async () => {
    const f = form([inh(), C]);
    const swapped = swapSellingHouse(f, "B").form;
    expect(errorsOf(swapped).length).toBeGreaterThan(0);
    // ⑫ — ⑧을 우회해 직접 POST해도 400(피상속인 취득일 등 요구)
    const res = await surchargePOST(
      new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
        method: "POST",
        headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildMultiHouseSurchargeApiBody(swapped)),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("[M24-7] 상속 권리 완공 반례 — 취득 2010-01-01 · 개시 2020-01-01 → 표 ⑤ B에 확인 필요 1줄 / 개시 2024-01-15면 0줄", async () => {
    const hit = rowOf(await judge(form([inh({ acquisitionDate: "2010-01-01", inheritedDate: "2020-01-01" }), C])), "B");
    expect(hit.result.holdingStart).toMatchObject({ kind: "inheritance" });
    expect(hit.result.warnings.filter((w) => w.includes("상속개시일부터 셌습니다"))).toHaveLength(1);
    const same = rowOf(await judge(form([inh({ acquisitionDate: "2010-01-01", inheritedDate: "2024-01-15" }), C])), "B");
    expect(same.result.warnings.filter((w) => w.includes("상속개시일부터 셌습니다"))).toEqual([]);
  });
});

// P-03-b — 양도 주택(headline) 행. 주택은 양도 주택 + 명부 B·C(2주택 이상) · 양도 2025-03-04 · 1세대.
describe("MS-16 양도 주택 원조합원 블록 (P-03-b · MHS2612-MS-16)", () => {
  const B: Row = { id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2005-01-01", acquisitionOrigin: "general" };

  it("[M16-6] 블록 모델 — 양도 주택 취득일 2024-01-15(완공일) + 블록 원조합원 2010-05-01 → headline 한시 유예 · ④ 본문에 기존주택 취득일", async () => {
    const asset = { acquisitionDate: "2024-01-15", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-05-01" };
    const f = form([B, C], {}, asset);
    expect(errorsOf(f)).toEqual([]);
    const body = buildMultiHouseSurchargeApiBody(f) as { property: { houses: Record<string, unknown>[] } };
    expect(body.property.houses.find((h) => h.id === "selling")!.originalMemberHouseAcquisitionDate).toBe("2010-05-01"); // MHS2612-MS-16
    const d = await judge(f);
    expect(d.headline!.result.isSurchargeSuspended).toBe(true);
    expect(d.headline!.result.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12의2" });
    expect(d.headline!.result.warnings.filter((w) => w.includes("확인이 필요합니다"))).toEqual([]); // MHS2612-MS-20 — W3 0줄(반사실도 유예)
  });

  it("[M16-6b] 대조 — 갈래를 「일반 취득」으로 두면(날짜 없음) 완공일부터 세어 중과", async () => {
    const d = await judge(form([B, C], {}, { acquisitionDate: "2024-01-15" }));
    expect(d.headline!.result.isSurchargeSuspended).toBeFalsy();
    expect(d.headline!.result.surchargeApplicable).toBe(true);
  });

  it("[M16-7] 힌트 모델 — 양도 주택 취득일 2010-05-01 → 한시 유예(불변)", async () => {
    const d = await judge(form([B, C], {}, { acquisitionDate: "2010-05-01" }));
    expect(d.headline!.result.isSurchargeSuspended).toBe(true);
  });

  it("[M16-6d] 계산기 경로 — 같은 입력의 결과가 한시 유예 + echo(근거 줄 재료)를 싣는다", async () => {
    const asset = { acquisitionDate: "2024-01-15", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-05-01" };
    const { status, result } = await runCalc(handoff(form([B, C], {}, asset)));
    expect(status).toBe(200);
    expect(result.multiHouseSurchargeEvaluation.isSurchargeSuspended).toBe(true);
    expect(result.multiHouseSurchargeEvaluation.holdingStart).toMatchObject({ kind: "original_member_house", provision: "12의2" });
  });

  it("[M16-6c] 1주택 본문(비과세 메뉴)도 양도 행의 기존주택 취득일을 싣는다 — §156의2·§156의3의 종전주택 취득일", () => {
    const asset = { acquisitionDate: "2024-01-15", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-05-01" };
    const oneHouse = buildOneHouseExemptionApiBody(form([B, C], {}, asset)) as unknown as { houses?: Record<string, unknown>[] };
    expect(oneHouse.houses?.find((h) => h.id === "selling")).toMatchObject({ originalMemberHouseAcquisitionDate: "2010-05-01" });
  });
});

describe("MS-24 양도 행 상속개시일 (P-03-b · MHS2612-MS-24)", () => {
  it("[M24-6] 양도 주택 상속 · 취득 2000-01-01 · 숨은 상속개시일 2024-01-15 → headline 중과(엔진은 개시일 기산) · 화면 게이트도 같은 결론", async () => {
    const B: Row = { id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2005-01-01", acquisitionOrigin: "general" };
    const asset = {
      acquisitionCause: "inheritance", acquisitionDate: "2000-01-01", inheritanceDate: "2024-01-15",
      decedentSameHouseholdBeforeInheritance: true, decedentAcquisitionDate: "1995-01-01", decedentCohabitationHoldingStartDate: "1995-01-01",
    };
    const f = form([B, C], {}, asset);
    const d = await judge(f);
    expect(d.headline!.result.holdingStart).toMatchObject({ kind: "inheritance" });
    expect(d.headline!.result.isSurchargeSuspended).toBeFalsy();
    // 화면 게이트(한시 유예 경과조치 칸 노출 범위)는 엔진과 같이 「창 안 아님」 → 칸이 열린다.
    // 대조 — 숨은 상속개시일이 없으면(취득일 2000-01-01 기산) 창 안 · 2년 이상이라 칸이 닫힌다.
    expect(gracePeriodInScope({ ...form([B, C], {}, { ...asset, inheritanceDate: "" }), householdHousingCount: "3" })).toBe(false);
    expect(gracePeriodInScope({ ...f, householdHousingCount: "3" })).toBe(true);
  });
});

// P-03-c — O-37 위기 취득 특례 판정일 (MHS2612-MS-20). 주택을 출자한 원조합원은 종전주택 취득일로 판정한다(O-50 기본안).
describe("O-37 주택 출자 원조합원 위기 취득 판정일 (P-03-c · MHS2612-MS-20)", () => {
  const B: Row = { id: "B", regionCode: GANGNAM, officialPrice: "900000000", acquisitionDate: "2005-01-01", acquisitionOrigin: "general" };
  const block = { acquisitionDate: "2024-01-15", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-05-01" };
  const W3 = "위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 종전주택 취득일로 판정했습니다";
  const w3Of = (warnings: string[]) => warnings.filter((w) => w.includes(W3));

  it("[M37-1] 양도 2026-12-01 · 블록 모델 headline — 위기 취득 세율 배제 · crisisAcquisition echo · 설명문 ⑤ 원조합원 문장 · W3 1줄", async () => {
    const f = form([B, C], { transferDate: "2026-12-01" }, block);
    expect(errorsOf(f)).toEqual([]);
    const r = (await judge(f)).headline!.result;
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.surchargeApplicable).toBe(false);
    expect(r.crisisAcquisition).toMatchObject({ kind: "original_member_house", date: "2010-05-01", rowAcquisitionDate: "2024-01-15", excluded: true });
    expect(w3Of(r.warnings)).toHaveLength(1);
    const d = await judge(f);
    expect(JSON.stringify(d.headline!.narrative)).toContain("헐기 전 종전주택 취득일(2010-05-01)로 보았습니다");
  });

  it("[M37-2] 양도 2026-12-01 · 명부 행 B 원조합원(행 2024-01-15 + 기존 2010-05-01) → 표 ⑤ B 위기 취득 · W3 1줄", async () => {
    const r = rowOf(await judge(form([memberRow(), C], { transferDate: "2026-12-01" })), "B").result;
    expect(r.surchargeApplicable).toBe(false);
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(w3Of(r.warnings)).toHaveLength(1);
  });

  // SR1225-144 (결정 Q-52) — 뒤집었다: 자가 재건축도 헐기 전 종전주택 취득일(2010-05-01)로 위기 취득을 판정한다(수정 전: 가산 · echo 없음).
  //   W3(원조합원 문장)는 여전히 0줄이고 자가 재건축 고지가 대신 1줄이다. 한시 유예 기산은 완공일 그대로다.
  it("[M37-3] 같은 사실의 자가 재건축 행 — 위기 취득 판정일 = 종전주택 취득일(SR1225-144) · W3 0줄 · 자가 재건축 고지 1줄", async () => {
    const r = rowOf(await judge(form([memberRow({ acquisitionOrigin: "self_rebuild" }), C], { transferDate: "2026-12-01" })), "B").result;
    expect(r.surchargeApplicable).toBe(false);
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.crisisAcquisition).toMatchObject({ kind: "self_rebuild_house", date: "2010-05-01", rowAcquisitionDate: "2024-01-15", excluded: true });
    expect(w3Of(r.warnings)).toEqual([]);
    expect(r.warnings.filter((w) => w.includes("헐기 전 종전주택 취득일로 위기 취득 특례를 판정했습니다"))).toHaveLength(1);
  });

  it("[F2-144-3] SR1225-144 자가 재건축 보유 행 종전 2004-02-01 · 완공 2011-06-01 → 가산(원조합원 행과 같다)", async () => {
    const row = (origin: string) => memberRow({ acquisitionOrigin: origin, rightAcquisitionDate: "2004-02-01", acquisitionDate: "2011-06-01" });
    const self = rowOf(await judge(form([row("self_rebuild"), C], { transferDate: "2026-12-01" })), "B").result;
    const member = rowOf(await judge(form([row("original_member_house"), C], { transferDate: "2026-12-01" })), "B").result;
    expect(self.surchargeApplicable).toBe(true);
    expect(self.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(self.surchargeApplicable).toBe(member.surchargeApplicable);
  });

  it("[M37-4] 모델 1(취득일 = 기존주택 취득일) — 위기 취득 불변 · W3 0줄 · echo 없음 · 설명문 ⑤ 원조합원 문장 없음", async () => {
    const d = await judge(form([B, C], { transferDate: "2026-12-01" }, { acquisitionDate: "2010-05-01" }));
    const r = d.headline!.result;
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.crisisAcquisition).toBeUndefined();
    expect(w3Of(r.warnings)).toEqual([]);
    expect(JSON.stringify(d.headline!.narrative)).not.toContain("헐기 전 종전주택 취득일");
  });

  it("[M37-5] 양도 2025-03-04 · 블록 모델 — 한시 유예 · 위기 취득 표지 true · W3 0줄(반사실도 유예라 가산 여부 같음)", async () => {
    const r = (await judge(form([B, C], {}, block))).headline!.result;
    expect(r.isSurchargeSuspended).toBe(true);
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(w3Of(r.warnings)).toEqual([]);
  });

  it("[M16-6 W3 0줄] 한시 유예 양도 2025-03-04 · 블록 모델 headline에는 위기 취득 확인 필요가 없다", async () => {
    const r = (await judge(form([B, C], {}, block))).headline!.result;
    expect(r.warnings.filter((w) => w.includes("위기 취득 특례"))).toEqual([]);
  });
});

// P-03-e — MS-02 이월과세 대상 증여 주택 반사실 확인 필요(결론 불변). 강남 양도(증여) + 서초 보유(2015) · 2주택 · 1세대.
describe("MS-02 이월과세 증여 주택 — 증여자 취득일 기산 반사실 확인 필요 (P-03-e · MHS2612-MS-02)", () => {
  const SC: Row = { id: "sc", regionCode: SEOCHO, officialPrice: "900000000", acquisitionDate: "2015-01-01", acquisitionOrigin: "general" };
  const CARRYOVER_CHECK = "증여자 취득일부터 세어 결론이 달라집니다";
  const giftAsset = (over: Record<string, unknown> = {}) => ({
    acquisitionCause: "gift",
    acquisitionDate: "2025-06-01",
    donorAcquisitionDate: "2000-06-01",
    giftDonorRelation: "lineal",
    giftSameHousehold: "no",
    standardPriceAtTransfer: "1000000000",
    ...over,
  });
  const giftForm = (assetOver: Record<string, unknown> = {}, top: Record<string, unknown> = {}) =>
    form([SC], { transferDate: "2026-03-01", ...top }, giftAsset(assetOver));
  const checksOf = (d: MultiHouseSurchargeJudgmentResponse) => d.headline!.narrative.checks.filter((c) => c.includes(CARRYOVER_CHECK));
  /** 판정 메뉴 → 계산기 핸드오프(중과 메뉴) + 이월과세 채택 비교용 가액 칸. */
  const carryoverHandoff = (f: OneHouseJudgmentFormData, co: Record<string, string>): TransferFormData => {
    const merged = { ...createDefaultTransferFormData(), ...toTransferFormPatch(f, undefined, undefined, "surcharge") } as TransferFormData;
    merged.assets[0] = { ...merged.assets[0], carryover: { ...merged.assets[0].carryover, ...co } } as never;
    return merged;
  };
  const NARRATIVE_SENTENCE = "이월과세가 적용되면 달라질 수 있습니다 — 보유기간을 증여자 취득일부터 센 결론은 「확인 필요」에 적었습니다."; // MHS2612-MS-02
  const stepSentences = (d: MultiHouseSurchargeJudgmentResponse, id: string) => d.headline!.narrative.steps.find((st) => st.id === id)?.sentences ?? [];
  const warnOf = (d: MultiHouseSurchargeJudgmentResponse) => d.headline!.result.warnings.filter((c) => c.includes(CARRYOVER_CHECK));

  it("[M02-1] windowA 직계존속 · 증여 2025-06-01 · 증여자 취득 2000-06-01 · 양도 2026-03-01 → 중과 불변 + 한시 유예 확인 필요 1줄(§97의2② 정정 문구)", async () => {
    const f = giftForm();
    expect(errorsOf(f)).toEqual([]);
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.headline!.result.isSurchargeSuspended).toBeFalsy();
    expect(checksOf(d)).toHaveLength(1);
    expect(warnOf(d)).toHaveLength(1);
    expect(checksOf(d)[0]).toContain("(한시 유예)");
    expect(checksOf(d)[0]).toContain("이월과세를 적용한 결정세액과 적용하지 않은 결정세액의 비교");
    expect(checksOf(d)[0]).not.toContain("증여세 상당액을 더한");
    expect(JSON.stringify(d.headline!.narrative.steps)).toContain("이월과세가 적용되면 달라질 수 있습니다"); // 설명문 문장
    // 문장은 결론이 갈린 단계(한시 유예)에만 붙고 배제 단계에는 없다 — 단계 선택 뮤턴트 가드
    expect(stepSentences(d, "suspension")).toContain(NARRATIVE_SENTENCE);
    expect(stepSentences(d, "exclusion")).not.toContain(NARRATIVE_SENTENCE);
  });

  it("[M02-2] 12호 — 배우자 · 증여 2019-01-01 · 증여자 취득 2005-01-01 · 양도 2020-03-01 → 중과 불변 + 12호 배제 확인 필요 1줄", async () => {
    const f = giftForm({ acquisitionDate: "2019-01-01", donorAcquisitionDate: "2005-01-01", giftDonorRelation: "spouse" }, { transferDate: "2020-03-01" });
    expect(errorsOf(f)).toEqual([]);
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(d.headline!.result.exclusionReasons).toEqual([]);
    expect(checksOf(d)).toHaveLength(1);
    expect(checksOf(d)[0]).toContain("2020.6.30.까지 10년 보유 중과 배제");
    // 12호는 유예 단계가 없고 문장은 배제 단계 끝에 붙는다
    expect(d.headline!.narrative.steps.some((st) => st.id === "suspension")).toBe(false);
    expect(stepSentences(d, "exclusion")).toContain(NARRATIVE_SENTENCE);
  });

  it("[M02-3] gift2yr — 증여 2023-06-01(증여일부터도 2년 이상) → 한시 유예 · 추가 없음", async () => {
    const d = await judge(giftForm({ acquisitionDate: "2023-06-01" }));
    expect(d.headline!.result.isSurchargeSuspended).toBe(true);
    expect(checksOf(d)).toEqual([]);
    expect(warnOf(d)).toEqual([]);
  });

  it("[M02-4] windowOther — 그 밖의 친족은 이월과세 대상이 아니다 → 중과 · 추가 없음", async () => {
    const d = await judge(giftForm({ giftDonorRelation: "other" }));
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(checksOf(d)).toEqual([]);
  });

  it("[M02-5] 1주택 메뉴 — 관계를 실어도 1주택 판정 결과는 관계 없는 본문과 같다(P-03-V8 · GiftHouseholdBasis.donorRelation은 1주택 판정이 읽지 않는다)", async () => {
    const f = giftForm({ giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "2000-06-01" });
    const body = buildOneHouseExemptionApiBody(f) as unknown as Record<string, unknown>;
    expect(body.giftDonorRelation).toBe("lineal"); // 긍정 짝 — 새 키가 실제로 실린다
    const post = async (b: Record<string, unknown>) =>
      (await POST_OH(
        new NextRequest("http://localhost/api/calc/one-house-exemption", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify(b),
        }),
      ).then((r) => r.json())) as { data?: unknown; error?: unknown };
    const { giftDonorRelation: _omit, ...legacy } = body;
    void _omit;
    const withRelation = await post(body);
    expect(withRelation.data, JSON.stringify(withRelation.error)).toBeDefined();
    expect(withRelation.data).toEqual((await post(legacy)).data);
  });

  it("[M02-6] 핸드오프 parity — 메뉴 → 계산기, 이월과세 A 채택 짝: 계산기 결론은 한시 유예(메뉴 확인 필요 문장이 말한 쪽)", async () => {
    const f = giftForm();
    const d = await judge(f);
    expect(checksOf(d)).toHaveLength(1);
    const { status, result } = await runCalc(carryoverHandoff(f, { donorAcquisitionPrice: "100,000,000", giftDateValuation: "1,000,000,000", giftTaxAmount: "0" }));
    expect(status).toBe(200);
    expect(result.multiHouseSurchargeEvaluation.isSurchargeSuspended).toBe(true);
    expect(result.carryoverTaxationDetail?.adoptedScenario).toBe("A"); // MHS2612-MS-02 — A 채택 짝
    expect(result.determinedTax).toBe(374_610_000);
    expect(result.appliedRate).toBe(0.42);
  });

  it("[M02-7] 같은 짝, B 채택(취득가 14억 · 평가 14.5억) — 계산기는 중과. 메뉴 headline 중과 + 확인 필요가 함께 있어도 모순 아님", async () => {
    const f = giftForm();
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(checksOf(d)).toHaveLength(1);
    const { status, result } = await runCalc(carryoverHandoff(f, { donorAcquisitionPrice: "1,400,000,000", giftDateValuation: "1,450,000,000", giftTaxAmount: "0" }));
    expect(status).toBe(200);
    expect(result.multiHouseSurchargeEvaluation.isSurchargeSuspended).toBeFalsy();
    expect(result.multiHouseSurchargeEvaluation.surchargeApplicable).toBe(true);
    expect(result.carryoverTaxationDetail?.adoptedScenario).toBe("B"); // MHS2612-MS-02 — B 채택 짝
    expect(result.determinedTax).toBe(33_250_000);
  });

  it("[M02-8] 기간 경과(적격 판정 음성) — 직계존속 · 증여 2014-01-01(5년 규칙) · 증여자 취득 2005-01-01 · 양도 2020-03-01 → 중과 · 추가 없음", async () => {
    const f = giftForm({ acquisitionDate: "2014-01-01", donorAcquisitionDate: "2005-01-01" }, { transferDate: "2020-03-01" });
    expect(errorsOf(f)).toEqual([]);
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(checksOf(d)).toEqual([]);
  });

  it("[M02-9] 배우자 · 증여자 사망 · M02-1과 같음 → 중과 · 추가 없음(relation_invalid — §97의2① 사망으로 혼인관계가 소멸된 경우는 제외)", async () => {
    const f = giftForm({ giftDonorRelation: "spouse", giftDonorDeceased: true });
    expect(errorsOf(f)).toEqual([]);
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(checksOf(d)).toEqual([]);
  });

  it("[M02-10] M02-9 폼의 ④ 본문 — 사망 분기에도 giftDonorRelation: spouse와 giftDonorDeceased: true가 함께 실린다", () => {
    const body = buildMultiHouseSurchargeApiBody(giftForm({ giftDonorRelation: "spouse", giftDonorDeceased: true })) as { property: Record<string, unknown> };
    expect(body.property.giftDonorRelation).toBe("spouse");
    expect(body.property.giftDonorDeceased).toBe(true);
  });

  it("[M02-11] ⑫ refine — rejoined + 관계 lineal 직접 호출 400 · 관계 없이 rejoined만 보내면 200(옛 본문 호환)", async () => {
    const f = giftForm({ giftDonorRelation: "spouse", giftSameHousehold: "rejoined" });
    const body = buildMultiHouseSurchargeApiBody(f) as { property: Record<string, unknown> };
    expect(body.property.giftRejoinedAfterDivorce).toBe(true);
    const post = async (property: Record<string, unknown>) =>
      surchargePOST(
        new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify({ ...body, property }),
        }),
      );
    expect((await post({ ...body.property, giftDonorRelation: "lineal" })).status).toBe(400);
    const { giftDonorRelation: _omit, ...legacy } = body.property;
    void _omit;
    expect((await post(legacy)).status).toBe(200);
    expect((await post(body.property)).status).toBe(200); // 긍정 짝 — 배우자 + rejoined
  });
});
