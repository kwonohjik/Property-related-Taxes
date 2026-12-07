/**
 * anchor(⑥⑦) — 카드 임대 호의 출처 표시 (MHS2612-MS-45 · 계획 P-05 §3.4 · §5.5).
 *
 * 실제 route 응답(메뉴 · 계산기)을 렌더한다. 엔진은 P-05-b가 카드 호를 중과 주택 집합에 넣고 `cardRentalHouseIds`를 싣는다 —
 * 이 파일은 그 echo를 화면 5곳(요약 줄 · 설명문 이름 · 사이드바 · 계산기 카드 줄 · 시나리오 A 설명)이 읽는지 고정한다.
 * - N1~N4 메뉴 결과(요약 줄 `surcharge-count-card-note` · 설명문 이름) · N5·N5a·N5b 계산기 카드 · SB 사이드바 · RD 시나리오 A 설명
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { MultiHouseSurchargeSidebar } from "@/components/calc/multi-house-surcharge/MultiHouseSurchargeSidebar";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { RentalHousingExceptionSection } from "@/components/calc/transfer/RentalHousingExceptionSection";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { TRANSFER_RENTAL_HOUSING } from "@/lib/tax-engine/legal-codes/transfer";
import { pickValuationDetails } from "@/lib/tax-engine/transfer-tax-aggregate-pickers";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, runCalc } from "./one-house-pr6b/_helpers";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
afterEach(cleanup);

const GANGNAM = "1168010100";
const ASAN = "4420010100";
const ART = TRANSFER_RENTAL_HOUSING.PIT_RD_155_20;
const unit = {
  unitId: "u", businessRegistrationDate: "2019-03-01", rentalRegistrationDate: "2019-03-01", rentalRegisteredDate: "2019-03-01",
  rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
  standardPriceAtRentalStart: "250000000", acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true,
  hasMinimum2Units: true, rentalMonths: "90", requirementsConfirmed: true,
};
const D = { id: "d", region: "capital", regionCode: GANGNAM, acquisitionDate: "2016-01-01", officialPrice: "300000000", isApartment: false, acquisitionOrigin: "general" };

function cardForm(o: { td: string; units: Array<Record<string, unknown>>; residence: string; declared?: boolean; houses?: unknown[]; oneHousehold?: boolean }) {
  return buildCaseForm({
    id: "ms45", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate: o.td, contractTotalPrice: "1500000000", isOneHousehold: o.oneHousehold ?? true, houses: o.houses ?? [D],
      asset: {
        assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000",
        residenceInputMode: "direct", residencePeriodMonthsAsset: o.residence,
        rentalHousingException:
          o.declared === false
            ? { applyException: false }
            : { applyException: true, scenario: "A", rentalUnits: o.units.map((u, i) => ({ ...unit, unitId: `u${i}`, ...u })), priorRentalExemptionHistory: "none" },
      },
    },
  } as unknown as RulingCase);
}
const u1 = [{}];
const u2 = [{}, {}];
// 카드 1호(⑳ 불성립: 거주 0개월 · 2021-06-01) / 카드 2호(⑳ 성립: 거주 48개월 · 2020-08-03) / 미선언 대조
const N1 = () => cardForm({ td: "2021-06-01", units: u1, residence: "0" });
const N2 = () => cardForm({ td: "2020-08-03", units: u2, residence: "48" });
const N3 = () => cardForm({ td: "2020-08-03", units: [{ regionCode: ASAN, region: "non-metro", officialPriceAtResidenceTransfer: "200000000" }], residence: "48" });
const N4 = () => cardForm({ td: "2021-06-01", units: u1, residence: "0", declared: false });

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}
async function show(f: OneHouseJudgmentFormData) {
  const result = await judge(f);
  render(
    <MultiHouseSurchargeResultView
      result={result}
      formHouses={f.houses}
      formRights={f.presaleRights}
      sellingStdPrice={f.assets[0].standardPriceAtTransfer}
      onCalculateTax={() => {}}
    />,
  );
  return result;
}
const countSentence = (r: MultiHouseSurchargeJudgmentResponse) =>
  (r.headline!.narrative.steps.find((s) => s.id === "count") as { sentences: string[] }).sentences.join("\n");

describe("MHS2612-MS-45 메뉴 결과 — 요약 줄 · 설명문 이름", () => {
  it("[N1] 카드 1호 · ⑳ 불성립 — 요약 줄에 출처 · 설명문에 집합 문장", async () => {
    const r = await show(N1());
    expect(r.headline!.result.cardRentalHouseIds).toEqual(["임대주택 1호"]);
    const note = screen.getByTestId("surcharge-count-card-note");
    expect(note.textContent).toContain(`${ART} 장기임대주택 카드의 임대주택 1호를 함께 넣었습니다`);
    expect(note.textContent).toContain("표에는 행이 없습니다");
    expect(note.textContent).not.toContain("셉니다");
    expect(note.textContent).not.toMatch(/이 중/);
    expect(screen.getByTestId("surcharge-selling-detail").textContent).toContain("집합에 넣어 판정했습니다");
  });

  it("[N2] 카드 2호 · ⑳ 성립 — 요약 줄 「2호」(주택 수 4 = 양도 1 + 명부 1 + 카드 2)", async () => {
    const r = await show(N2());
    expect(r.headline!.result.effectiveHouseCount).toBe(4);
    expect(screen.getByTestId("surcharge-count-card-note").textContent).toContain("임대주택 2호를 함께 넣었습니다");
    // 요약 줄의 주택 수는 응답 값 그대로(화면이 다시 세지 않는다) — 같은 <p> 안에 출처 줄이 이어진다
    expect(screen.getByTestId("surcharge-count-summary").textContent).toContain("4");
  });

  it("[N2b] a-1 — 명부 0행 · 카드 2호 · ⑳ 성립: 주택 수 3 = 양도 1 + 카드 2(R4), 요약 줄 「2호」", async () => {
    const r = await show(cardForm({ td: "2020-08-03", units: u2, residence: "48", houses: [] }));
    expect(r.headline!.result.effectiveHouseCount).toBe(3);
    expect(r.headline!.result.cardRentalHouseIds).toHaveLength(2);
    expect(screen.getByTestId("surcharge-count-card-note").textContent).toContain("임대주택 2호를 함께 넣었습니다");
  });

  it("[N3] 카드 호가 지방 3억 이하로 주택 수에서 빠짐 — houseNotes가 「보유 주택」이 아니라 조문 + 카드 이름", async () => {
    const r = await show(N3());
    expect(r.headline!.result.cardRentalHouseIds).toEqual(["임대주택 1호"]);
    const detail = screen.getByTestId("surcharge-selling-detail").textContent ?? "";
    expect(detail).toContain(`${ART} 카드 임대주택 1호:`);
    expect(detail).not.toMatch(/보유 주택: /);
    const sentence = countSentence(r);
    expect(sentence).toContain("주택 수에서 빠지는 호는 제외 목록에 따로 적습니다");
    expect(sentence).not.toContain("셌습니다");
  });

  it("[N4] 역단언 — ⑳ 미선언 · 명부만이면 출처 줄 · 문장 없음", async () => {
    const r = await show(N4());
    expect(r.headline!.result.cardRentalHouseIds).toBeUndefined();
    expect(screen.queryByTestId("surcharge-count-card-note")).toBeNull();
    expect(countSentence(r)).not.toContain("장기임대주택 카드");
  });
});

describe("MHS2612-MS-45 계산기 카드 줄 (⑦)", () => {
  async function calcDetail(f: OneHouseJudgmentFormData) {
    const { status, result } = await runCalc(handoff(f));
    expect(status).toBe(200);
    return result;
  }

  it("[N5] 카드 1호 · ⑳ 불성립(일반 경로) — 「중과 산정 주택 수」 아래 출처 줄", async () => {
    const result = await calcDetail(N1());
    render(<MultiHouseSurchargeDetailCard detail={result.multiHouseSurchargeDetail} />);
    const note = screen.getByTestId("surcharge-detail-card-rental-note");
    expect(note.textContent).toContain(`${ART} 장기임대주택 카드의 임대주택 1호를 함께 넣었습니다`);
    // 계산기 카드에는 표가 없다 — 메뉴 표 요약 줄의 「표에는 행이 없습니다」를 옮겨 오지 않는다
    expect(note.textContent).not.toContain("표에는");
    expect(note.textContent).toContain("보유 주택 목록에는 행이 없습니다");
  });

  it("[N5a] ⑳ 성립 시료(특례 조기 반환 경로) — 카드가 그려지고 출처 줄이 있다", async () => {
    const result = await calcDetail(N2());
    expect(result.multiHouseSurchargeDetail, "⑳ 특례 결과에도 상세 echo").toBeDefined();
    render(<MultiHouseSurchargeDetailCard detail={result.multiHouseSurchargeDetail} />);
    expect(screen.getByTestId("surcharge-detail-card-rental-note").textContent).toContain("임대주택 2호");
  });

  it("[N5b] 다건 전파 관문 — pickValuationDetails가 cardRentalHouseIds를 그대로 옮긴다", async () => {
    const result = await calcDetail(N2());
    const picked = pickValuationDetails(result);
    expect(picked.multiHouseSurchargeDetail?.cardRentalHouseIds).toHaveLength(2);
  });

  it("[N5 역단언] 미선언 — 출처 줄 없음", async () => {
    const result = await calcDetail(N4());
    render(<MultiHouseSurchargeDetailCard detail={result.multiHouseSurchargeDetail} />);
    expect(screen.queryByTestId("surcharge-detail-card-rental-note")).toBeNull();
  });
});

describe("MHS2612-MS-45 중과 메뉴 사이드바 (⑥)", () => {
  async function side(f: OneHouseJudgmentFormData) {
    const result = await judge(f);
    render(<MultiHouseSurchargeSidebar form={f} currentStep={3} onStepClick={() => {}} result={result} />);
    return result;
  }
  it("[SB] 카드 2호 — 「중과 판정 주택 수(조합원입주권·분양권 포함) 4」 + 「판정에 함께 넣은 장기임대주택 카드의 임대주택 2호」", async () => {
    await side(N2());
    const text = document.body.textContent ?? "";
    expect(text).toContain("중과 판정 주택 수(조합원입주권·분양권 포함)");
    expect(text).toContain("판정에 함께 넣은 장기임대주택 카드의 임대주택");
    expect(text).toMatch(/판정에 함께 넣은 장기임대주택 카드의 임대주택\s*2호/);
  });
  it("[SB a-1] 명부 0행 · 카드 2호 — 「중과 판정 주택 수(조합원입주권·분양권 포함)」 값 3(MHS2612-MS-67 단위 없음)", async () => {
    await side(cardForm({ td: "2020-08-03", units: u2, residence: "48", houses: [] }));
    expect(document.body.textContent).toMatch(/중과 판정 주택 수\(조합원입주권·분양권 포함\)\s*3(?!채)/);
  });
  it("[SB 역단언] 미선언 — 항목 없음", async () => {
    await side(N4());
    expect(document.body.textContent).not.toContain("판정에 함께 넣은 장기임대주택 카드의 임대주택");
  });
});

describe("MHS2612-MS-45 시나리오 A 설명 (⑤)", () => {
  it.each(["full", "facts"] as const)("[RD] mode=%s — 요건 충족 여부와 관계없이 임대주택을 넣는다는 문장", (mode) => {
    const f = N2();
    const a = f.assets[0];
    render(
      <RentalHousingExceptionSection rh={a.rentalHousingException} asset={a} acquisitionDate={a.acquisitionDate} transferDate={f.transferDate} mode={mode}
        onChange={() => {}} onChangeResidence={() => {}} />,
    );
    const body = document.body.textContent ?? "";
    expect(body).toContain("요건 불성립 시 임대주택을 더해 판정합니다");
    expect(body).toContain("다주택 중과 판정에는 요건 충족 여부와 관계없이 임대주택을 판정 대상 주택에 넣습니다");
  });
});
