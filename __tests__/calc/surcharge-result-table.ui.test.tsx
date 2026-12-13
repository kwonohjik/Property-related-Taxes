/**
 * anchor(⑦) — 다주택 중과 판정 결과 뷰(계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.5 · §7.3 · P7).
 *
 * 실제 route 응답을 렌더한다 — 손으로 만든 응답은 엔진과 어긋나도 초록이 된다.
 * - RV-1 행 순서: 양도 예정 주택(강조) → 명부 순서 → 권리 → 양도일 현재 미보유
 * - RV-2 금액 칸: 정렬·고정폭 숫자 클래스 · 「원」 없음 · 미입력 「—」
 * - RV-3 ③ 산입 ○/× + 불산입 사유 · RV-4 ④ 주소 미입력 · RV-5 ⑤ 다른 행은 「(간이)」
 * - RV-6 상세: 단계 번호 · 결론 단계 표시 · 문장에 내부 id 없음
 * - RV-7 세율 영향: 3주택 이상 +30%p · 장특 배제 / 한시 유예 가목 · 나·다목 기한(MHS2612-MS-68)
 * - RV-8 범위 밖: 사유 + 비과세 요약만(표 없음) · RV-9 계산기 넘기기 버튼
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry, PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { makeHouse } from "./one-house-rulings/harness";
import { surchargeCardTone } from "@/components/calc/results/surcharge/surcharge-labels";
import { TONE } from "@/components/calc/shared/tones";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
afterEach(cleanup);

const GANGNAM = "1168010100";
const ASAN = "4420010100";
const row = (id: string, over: Partial<HouseEntry>) =>
  makeHouse(id, { acquisitionDate: "2010-01-01", regionCode: GANGNAM, officialPrice: "500000000", acquisitionOrigin: "general", ...over });

function form(transferDate: string, houses: HouseEntry[], rights: PresaleRightEntry[] = [], sellingPrice = ""): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: sellingPrice, residenceInputMode: "direct", residencePeriods: [] }],
    houses,
    presaleRights: rights,
  } as OneHouseJudgmentFormData;
}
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
async function show(f: OneHouseJudgmentFormData, onCalculateTax?: () => void) {
  const result = await judge(f);
  render(
    <MultiHouseSurchargeResultView
      result={result}
      formHouses={f.houses}
      formRights={f.presaleRights}
      sellingStdPrice={f.assets[0].standardPriceAtTransfer}
      onCalculateTax={onCalculateTax}
    />,
  );
  return result;
}

// 3주택(강남 둘 + 아산 2억) + 양도일 뒤 취득한 행 + 입주권 1
const RIGHT = { id: "r1", type: "redevelopment_right", acquisitionDate: "2019-01-01", region: "capital", rightValue: "" } as unknown as PresaleRightEntry;
const threeHouse = () =>
  form("2021-06-01", [
    row("h1", {}),
    row("h2", { regionCode: ASAN, region: "non_capital", officialPrice: "200000000" }),
    row("h3", { regionCode: "", region: "capital", officialPrice: "" }),
    row("h9", { acquisitionDate: "2022-01-01" }),
  ], [RIGHT], "900000000");

describe("RV-1~5 — 표", () => {
  it("[RV-1] 행 순서와 양도 예정 주택 강조", async () => {
    await show(threeHouse());
    const ids = within(screen.getByTestId("surcharge-table"))
      .getAllByRole("row")
      .map((r) => r.getAttribute("data-testid"))
      .filter(Boolean);
    expect(ids).toEqual(["surcharge-row-selling", "surcharge-row-h1", "surcharge-row-h2", "surcharge-row-h3", "surcharge-row-r1", "surcharge-row-h9"]);
    expect(screen.getByTestId("surcharge-row-selling").className).toMatch(/bg-violet-50/);
    expect(screen.getByTestId("surcharge-row-h9").textContent).toMatch(/양도일 현재 보유하지 않음/);
  });

  it("[RV-1b] 주택신축판매업자 재고 행 — 보유 중이라 「보유하지 않음」이 아니라 재고주택 문구(집행기준 104-167의3-6)", async () => {
    await show(
      form("2021-06-01", [
        row("h1", {}),
        row("h2", { regionCode: ASAN, region: "non_capital", officialPrice: "200000000" }),
        row("hb", { isInventoryHouse: true, inventoryBusinessKind: "new_house_builder" }),
        row("h9", { acquisitionDate: "2022-01-01" }),
      ], [], "900000000"),
    );
    const t = screen.getByTestId("surcharge-row-hb").textContent ?? "";
    expect(t).toContain("재고주택(주택신축판매업자) — 중과 주택 수에 넣지 않습니다");
    expect(t).not.toContain("보유하지 않음");
    expect(screen.getByTestId("surcharge-row-h9").textContent).toContain("양도일 현재 보유하지 않음"); // 양도일 뒤 취득 행은 그대로
  });

  it("[RV-2] 금액 칸 — 오른쪽 정렬·고정폭 숫자 · 「원」 없음 · 미입력 「—」", async () => {
    await show(threeHouse());
    const sell = screen.getByTestId("surcharge-cell-price-selling");
    expect(sell.className).toMatch(/text-right/);
    expect(sell.className).toMatch(/font-mono/);
    expect(sell.className).toMatch(/tabular-nums/);
    expect(sell.className).toMatch(/whitespace-nowrap/);
    expect(sell.textContent).toBe("900,000,000");
    expect(screen.getByTestId("surcharge-cell-price-h3").textContent).toBe("—");
    expect(screen.getByTestId("surcharge-table").textContent).not.toMatch(/\d원/);
  });

  it("[RV-3] ③ 산입 ○ / 불산입 × + 사유", async () => {
    await show(threeHouse());
    expect(within(screen.getByTestId("surcharge-cell-counted-h1")).getByLabelText("산입")).toBeTruthy();
    const h2 = screen.getByTestId("surcharge-cell-counted-h2");
    expect(within(h2).getByLabelText("불산입")).toBeTruthy();
    // MHS2612-MS-48 — 수도권 읍·면에도 붙는 사유라 「지방」을 쓰지 않는다(가액기준 지역으로 말한다)
    expect(h2.textContent).toMatch(/가액기준 지역 · 양도 당시 기준시가 3억 이하/);
    expect(h2.textContent).not.toMatch(/지방/);
  });

  it("[RV-4] ④ 소재지 코드 없는 행 — 「주소 미입력 · 확인 필요」 · ① 수동 지역 구분", async () => {
    await show(threeHouse());
    expect(screen.getByTestId("surcharge-cell-regulated-h3").textContent).toMatch(/주소 미입력 · 확인 필요/);
    expect(screen.getByTestId("surcharge-cell-criteria-h3").textContent).toMatch(/지역기준 · 주소 미입력/);
    expect(within(screen.getByTestId("surcharge-cell-regulated-h1")).getByLabelText("조정대상지역")).toBeTruthy();
  });

  it("[RV-5] ⑤ 양도 예정 주택은 정밀, 다른 행은 「(간이)」 · 요약은 응답의 중과 주택 수", async () => {
    const r = await show(threeHouse());
    expect(screen.getByTestId("surcharge-cell-ifSold-selling").textContent).not.toMatch(/간이/);
    expect(screen.getByTestId("surcharge-cell-ifSold-h1").textContent).toMatch(/\(간이\)/);
    expect(screen.getByTestId("surcharge-count-summary").textContent).toContain(String(r.headline!.result.effectiveHouseCount));
  });

  it("[RV-5 짝] 요약은 표의 행 수가 아니라 응답 값이다 — 아산 2억 불산입: 행 3 · 중과 주택 수 2", async () => {
    const r = await show(form("2021-06-01", [row("h1", {}), row("h2", { regionCode: ASAN, region: "non_capital", officialPrice: "200000000" })]));
    expect([r.rows!.houses.length, r.headline!.result.effectiveHouseCount]).toEqual([3, 2]);
    expect(screen.getByTestId("surcharge-count-summary").textContent).toMatch(/포함\) 2$/);
  });
});

describe("RV-6·7 — 상세 · 세율 영향", () => {
  it("[RV-6] 단계 번호 · 결론 단계 표시 · 내부 id 없음", async () => {
    await show(threeHouse());
    const detail = screen.getByTestId("surcharge-selling-detail");
    expect(detail.textContent).toMatch(/①/);
    expect(detail.textContent).toMatch(/여기서 결론/);
    expect(detail.textContent).not.toMatch(/\bh[0-9]\b|selling/);
  });
  it("[RV-7] 3주택 이상 중과 — 기본세율 +30%p · 장특 배제", async () => {
    await show(threeHouse());
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("3주택 이상 중과");
    expect(screen.getByTestId("surcharge-rate-line").textContent).toBe("기본세율 + 30%p");
    expect(screen.getByTestId("surcharge-rate-lthd").textContent).toMatch(/적용하지 않습니다/);
  });
  it("[RV-7 짝] 한시 유예(2026-04-01 양도 — 목 신설 2026-02-27 뒤) — 이론상 유형 + 유예 근거 가목 · 장특 일반", async () => {
    await show(form("2026-04-01", [row("h1", {}), row("h2", {})]));
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("3주택 이상 중과 — 한시 유예");
    expect(screen.getByTestId("surcharge-rate-suspension").textContent).toMatch(/^가목 — /);
    // MHS2612-MS-78-M15 — 한시 유예면 세율 줄이 「기본세율 — 한시 유예」다(`SurchargeRateImpactCard`의 `r.suspension` 분기)
    expect(screen.getByTestId("surcharge-rate-line").textContent).toBe("기본세율 — 한시 유예");
    expect(screen.getByTestId("surcharge-rate-lthd").textContent).toMatch(/일반 요건대로/);
  });
  it("[RV-7 목 신설 전 짝] 한시 유예(2024 양도 — 목 신설 전) — 목 표기 없이 양도 기간만 (MHS2612-MS-28 · D-10, ⑤ 단계 `transitionItemCitation`과 같은 규칙)", async () => {
    await show(form("2024-06-01", [row("h1", {}), row("h2", {})]));
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("3주택 이상 중과 — 한시 유예");
    const line = screen.getByTestId("surcharge-rate-suspension").textContent!;
    expect(line).toBe("2022.5.10.~2026.5.9. 양도 · 보유 2년 이상");
    expect(line).not.toMatch(/가목|나목|다목/);
    expect(screen.getByTestId("surcharge-rate-lthd").textContent).toMatch(/일반 요건대로/);
  });
});

describe("RV-7 나·다목 한시 유예 문구 (MHS2612-MS-68)", () => {
  // 양도 2026-08-01 · 강남 2주택. 기한 2026-08-03 = 4개월 만료일(토요일)의 다음 영업일.
  const base = () => form("2026-08-01", [row("h1", {})]);
  it("[RV-7 다목] 「다목 — 2026-08-03까지 양도」", async () => {
    const f = { ...base(), gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, depositReceiptConfirmed: true } } as OneHouseJudgmentFormData;
    await show(f);
    expect(screen.getByTestId("surcharge-rate-suspension").textContent).toBe("다목 — 2026-08-03까지 양도");
  });
  it("[RV-7 나목] 「나목 — 2026-08-10까지 양도」", async () => {
    const f = {
      ...base(),
      gracePeriod: { contractDate: "2026-04-10", isLandPermitTarget: true, permitApplicationDate: "2026-04-01", permitGranted: true, depositReceiptConfirmed: true },
    } as OneHouseJudgmentFormData;
    await show(f);
    expect(screen.getByTestId("surcharge-rate-suspension").textContent).toBe("나목 — 2026-08-10까지 양도");
  });
});

describe("RV-8·9", () => {
  it("[RV-8] 2018.4.1. 전 양도 — 범위 밖 사유와 비과세 요약만", async () => {
    await show(form("2018-03-31", [row("h1", {})]));
    expect(screen.getByTestId("surcharge-scope-unsupported").textContent).toMatch(/2018년 4월 1일 전/);
    expect(screen.queryByTestId("surcharge-table")).toBeNull();
    expect(screen.getByTestId("surcharge-exemption-summary")).toBeTruthy();
  });
  it("[RV-9] 「이 사실로 양도세 계산」은 넘겨받은 동작을 부른다 · 없으면 버튼도 없다", async () => {
    const onCalc = vi.fn();
    await show(form("2021-06-01", [row("h1", {})]), onCalc);
    fireEvent.click(screen.getByTestId("surcharge-calculate-tax"));
    expect(onCalc).toHaveBeenCalledTimes(1);
    cleanup();
    await show(form("2021-06-01", [row("h1", {})]));
    expect(screen.queryByTestId("surcharge-calculate-tax")).toBeNull();
  });
});

describe("RV-10·11 조합원입주권 양도 표 (V-5)", () => {
  // 구미(가액기준) 입주권 · 종전 주택의 가격 2.5억 + 강남 주택 2채
  const rightSale = (value: string) => {
    const f = form("2021-06-01", [row("h1", {}), row("h2", {})]);
    return {
      ...f,
      assets: [{ ...f.assets[0], assetKind: "right_to_move_in", regionCode: "4719010100" }],
      surchargeSellingRightValue: value,
    } as OneHouseJudgmentFormData;
  };
  async function showRightSale(f: OneHouseJudgmentFormData, edit?: (r: MultiHouseSurchargeJudgmentResponse) => MultiHouseSurchargeJudgmentResponse) {
    const result = await judge(f);
    render(
      <MultiHouseSurchargeResultView
        result={edit ? edit(result) : result}
        formHouses={f.houses}
        formRights={f.presaleRights}
        sellingStdPrice={undefined}
        sellingRightValue={f.surchargeSellingRightValue}
        onSwapSelling={() => {}}
      />,
    );
  }

  it("[RV-10] 범위 밖 사유 + 표 — 양도 예정 입주권 행이 맨 위 · 주택은 모두 간이 · 전환 버튼 없음 · 주택 수 2", async () => {
    await showRightSale(rightSale("250000000"));
    expect(screen.getByTestId("surcharge-scope-unsupported").textContent).toMatch(/조합원입주권/);
    expect(screen.queryByTestId("surcharge-conclusion")).toBeNull();
    const rows = within(screen.getByTestId("surcharge-table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["surcharge-row-selling-right", "surcharge-row-h1", "surcharge-row-h2"]);
    expect(rows[0].textContent).toContain("양도 예정 조합원입주권");
    expect(rows[0].textContent).toContain("250,000,000");
    expect(screen.getByTestId("surcharge-cell-counted-selling-right").textContent).toMatch(/불산입/);
    expect(screen.getByTestId("surcharge-cell-ifSold-h1").textContent).toMatch(/\(간이\)/);
    expect(screen.queryByTestId("surcharge-swap-h1")).toBeNull();
    expect(screen.getByTestId("surcharge-table").textContent).toMatch(/양도 대상이 조합원입주권이라/);
    expect(screen.getByTestId("surcharge-count-summary").textContent).toMatch(/2$/);
  });

  it("[RV-11] 응답에 주택 수가 없으면(행마다 다름) 요약 줄을 그리지 않는다", async () => {
    await showRightSale(rightSale(""), (r) => ({ ...r, rightSaleHouseCount: undefined }));
    expect(screen.getByTestId("surcharge-table")).toBeTruthy();
    expect(screen.queryByTestId("surcharge-count-summary")).toBeNull();
  });
});

// MHS2612-MS-72 · MS-40 — 혼인 배우자 차감 표 ③ 셀(행 ③ 라벨 + 엔진 detail, 권리 ③ 라벨) — 「3주택」 표기가 없어야 한다.
describe("RV-M 혼인 배우자 차감 ③ 셀 (MHS2612-MS-72 · MS-40)", () => {
  const marriageForm = (rights: PresaleRightEntry[]) => ({
    ...form(
      "2021-06-01",
      [
        row("h1", { acquisitionDate: "2015-01-01", mergeOrigin: "seller_side" }),
        ...(rights.length === 0 ? [row("h2", { acquisitionDate: "2015-01-01", mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" })] : []),
      ],
      rights,
      "500000000",
    ),
    marriageDate: "2020-01-01",
    marriageNewAcquisition: "no", // MHS2612-MS-15
  }) as OneHouseJudgmentFormData;

  it("[RV-M1] 주택 경로 — 행 ③ 「혼인합가 배우자 보유 주택 차감」 + detail(§167의3⑨) · 「3주택」 없음", async () => {
    await show(marriageForm([]));
    const cell = screen.getByTestId("surcharge-cell-counted-h2");
    expect(cell.textContent).toContain("혼인합가 배우자 보유 주택 차감");
    expect(cell.textContent).toContain("소득세법 시행령 §167의3⑨");
    expect(cell.textContent).not.toContain("3주택");
  });

  it("[RV-M2] 권리 경로 — 행 ③ detail은 §167의4⑤ · 권리 ③ 「혼인 배우자 보유 차감(§167의4⑤)」", async () => {
    const r = { id: "r1", type: "redevelopment_right", acquisitionDate: "2018-01-01", region: "capital", rightValue: "", spouseHeldAtTransfer: "yes" } as unknown as PresaleRightEntry;
    const f = marriageForm([r]);
    await show({
      ...f,
      houses: [
        ...f.houses,
        row("h2", { acquisitionDate: "2015-01-01", mergeOrigin: "seller_side" }),
        row("h3", { acquisitionDate: "2015-01-01", mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" }),
      ],
    });
    expect(screen.getByTestId("surcharge-cell-counted-r1").textContent).toContain("혼인 배우자 보유 차감(§167의4⑤)");
    // 행 ③ — 권리 경로면 주택 행 detail도 §167의4⑤(「§167의3⑨」·「3주택」 아님)
    const houseCell = screen.getByTestId("surcharge-cell-counted-h3");
    expect(houseCell.textContent).toContain("혼인합가 배우자 보유 주택 차감");
    expect(houseCell.textContent).toContain("소득세법 시행령 §167의4⑤");
    expect(houseCell.textContent).not.toContain("§167의3⑨");
    expect(houseCell.textContent).not.toContain("3주택");
  });
});

describe("HS 표 ⑤ 보유기간 기산일 줄 (MHS2612-MS-16 · MS-24)", () => {
  // 양도 주택 2015-01-01(강남) + 명부 B(⑤ 경위 질문이 열린 행) + C — 양도 2025-03-04
  const hsForm = (b: Partial<HouseEntry>) =>
    ({
      ...form("2025-03-04", [row("B", { acquisitionDate: "2024-01-15", ...b }), row("C", { acquisitionDate: "2016-01-01" })], [], "900000000"),
    }) as OneHouseJudgmentFormData;

  it("[HS-1] 원조합원 기존주택 취득일로 센 행 — 「보유기간 기산일 2010-05-01(기존주택 취득일)」", async () => {
    await show(hsForm({ acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-05-01" }));
    const line = screen.getByTestId("surcharge-cell-holding-start-B");
    expect(line.textContent).toContain("보유기간 기산일 2010-05-01(기존주택 취득일)");
    expect(screen.queryByTestId("surcharge-cell-holding-start-C")).toBeNull();
  });

  it("[HS-2] 상속개시일로 센 행 — 「(상속개시일)」 + 영 §162①5호 근거 · 확인 필요 줄은 결론이 갈릴 때만", async () => {
    await show(
      hsForm({ acquisitionDate: "2010-01-01", isInherited: true, inheritedDate: "2020-01-01", decedentSameHouseholdAtInheritance: true }),
    );
    const line = screen.getByTestId("surcharge-cell-holding-start-B");
    expect(line.textContent).toContain("보유기간 기산일 2020-01-01(상속개시일)");
    expect(line.textContent).toContain("§162");
    expect(screen.getByTestId("surcharge-cell-holding-start-notice-B").textContent).toContain("상속개시일부터 셌습니다");
  });

  it("[HS-3] 일반 취득 행은 줄이 없다", async () => {
    await show(hsForm({ acquisitionOrigin: "general" }));
    expect(screen.queryByTestId("surcharge-cell-holding-start-B")).toBeNull();
    expect(screen.queryByTestId("surcharge-cell-holding-start-notice-B")).toBeNull();
  });
});

// MHS2612-MS-43 (Q-4) RV-15 — 「1세대 아님」: 상세 ③ 중과 배제 단계에 반사실 문장이 있고, 표 ⑤ 서초 행에는 S1 문구가 없다(ON 짝에는 있다).
describe("RV-15 1세대 아님 설명 (MS-43)", () => {
  const q4Form = (isOneHousehold: boolean) =>
    ({ ...form("2026-11-02", [row("h2", { regionCode: "1165010100", officialPrice: "800000000", acquisitionDate: "2025-12-01" })], [], "900000000"), isOneHousehold }) as OneHouseJudgmentFormData;
  const S1_TEXT = "일시적 2주택 등 소득세법 시행령 §155 특례";

  it("[RV-15] OFF — 배제 단계에 「1세대가 아니라고 선택해 …」 + §167의10①15호 · 표 ⑤에 S1 문구 없음 / ON 짝은 S1 문구 있고 문장 없음", async () => {
    await show(q4Form(false));
    const exclusion = screen.getByTestId("surcharge-step-exclusion");
    const line = within(exclusion).getByText(/^1세대가 아니라고 선택해 적용하지 않은 중과 배제:/);
    expect(line.textContent).toContain("§167의10①15호");
    // 새 법령 칩 없음(basis []) — 칩 묶음(div.flex-wrap)은 basis가 있을 때만 그려지고, 칩 라벨 span은 그 안에서만 나온다
    expect(exclusion.querySelector("div.flex-wrap")).toBeNull();
    expect(exclusion.querySelectorAll("span")).toHaveLength(0);
    expect(document.body.textContent).not.toContain(S1_TEXT);
    expect(document.body.textContent).not.toMatch(/\b(selling|h2)\b/);
    cleanup();
    await show(q4Form(true));
    expect(document.body.textContent).toContain(S1_TEXT);
    expect(document.body.textContent).not.toContain("1세대가 아니라고 선택해");
  });
});

// MHS2612-MS-30 · MS-35 · MS-46 · MS-47 — P-10-b 결과 화면. 이 describe의 모든 행은 취득일을 명시한다(공유 `row()` 기본 2010-01-01은 위기 창 안이라 일부러 쓸 때만).
describe("RV-16~19 위기 취득 라벨·톤 · ④ 확인 필요 · 미보유 권리 (P-10-b)", () => {
  const withSelling = (f: OneHouseJudgmentFormData, over: Record<string, unknown>) =>
    ({ ...f, ...over, assets: [{ ...f.assets[0], ...(over.asset as object) }] }) as OneHouseJudgmentFormData;
  const SEOCHO = "1165010100";

  it("[RV-16] MS-30 — 양도 주택이 위기 취득 → 결론 「2주택 중과 대상 — 세율 가산 없음」 = 설명문 결론 verdict · 톤 amber(렌더)", async () => {
    const f = withSelling(form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2015-01-01" })], [], "900000000"), { asset: { acquisitionDate: "2010-06-01" } });
    const r = await show(f);
    const label = screen.getByTestId("surcharge-conclusion-label").textContent;
    expect(label).toBe("2주택 중과 대상 — 세율 가산 없음");
    expect(label).toBe(r.headline!.narrative.steps.at(-1)!.verdict);
    expect(surchargeCardTone(r.headline!.result)).toBe("amber");
    const card = screen.getByTestId("surcharge-conclusion").firstElementChild as HTMLElement;
    for (const c of TONE.amber.card.split(" ")) expect(card.className).toContain(c);
    expect(card.className).not.toContain("border-rose-200");
  });

  it("[RV-16 짝] 일반 중과는 rose · 행 ⑤ 위기 취득 행만 「세율 가산 없음」 · 창 밖 행은 그대로", async () => {
    const f = form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2010-06-01" }), row("h2", { regionCode: SEOCHO, acquisitionDate: "2015-01-01" })], [], "900000000");
    const r = await show(f);
    expect(surchargeCardTone(r.headline!.result)).toBe("rose");
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("3주택 이상 중과");
    expect((screen.getByTestId("surcharge-conclusion").firstElementChild as HTMLElement).className).toContain("border-rose-200");
    expect(screen.getByTestId("surcharge-cell-ifSold-h1").textContent).toMatch(/중과 대상 — 세율 가산 없음/);
    expect(screen.getByTestId("surcharge-cell-ifSold-h2").textContent).not.toMatch(/세율 가산 없음/);
  });

  it("[RV-16 짝2] 양도 주택은 창 밖 · 행만 위기 취득 → 행 ⑤ 「2주택 중과 대상 — 세율 가산 없음 (간이)」", async () => {
    const r = await show(form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2010-06-01" })], [], "900000000"));
    expect(r.headline!.result.surchargeType).toBe("multi_house_2");
    expect(screen.getByTestId("surcharge-cell-ifSold-h1").textContent).toMatch(/^2주택 중과 대상 — 세율 가산 없음 \(간이\)/);
  });

  const noAddress = (isRegulatedArea: boolean) =>
    withSelling(form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2015-01-01" })], [], "900000000"), {
      isRegulatedArea,
      isRegulatedAreaTouched: true,
      asset: { regionCode: "" },
    });
  it("[RV-17] MHS2612-MS-47 — 양도 주택 주소 없음 · 조정대상지역 직접 「예」 → ○ + 「직접 선택 · 주소 미입력 · 확인 필요」", async () => {
    await show(noAddress(true));
    const cell = screen.getByTestId("surcharge-cell-regulated-selling");
    expect(within(cell).getByLabelText("조정대상지역")).toBeTruthy();
    expect(cell.textContent).toContain("직접 선택 · 주소 미입력 · 확인 필요");
    // 명부 행(코드 있음)은 그대로 — 꼬리가 없다
    expect(screen.getByTestId("surcharge-cell-regulated-h1").textContent).not.toContain("확인 필요");
  });
  it("[RV-17 짝] 같은 시료 「아니오」 → × + 같은 꼬리 (regionCodeMissing이 아니라 응답의 양도일 지정 값을 읽는다)", async () => {
    await show(noAddress(false));
    const cell = screen.getByTestId("surcharge-cell-regulated-selling");
    expect(within(cell).getByLabelText("조정대상지역 아님")).toBeTruthy();
    expect(cell.textContent).toContain("직접 선택 · 주소 미입력 · 확인 필요");
  });

  it("[RV-18] MHS2612-MS-46 (가) — 양도일 뒤 취득한 분양권은 표에서 사라지지 않는다 · 회색 행 「양도일 현재 보유하지 않음」", async () => {
    const r1 = { id: "r1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital", rightValue: "" } as unknown as PresaleRightEntry;
    await show(form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2015-01-01" })], [r1], "900000000"));
    const tr = screen.getByTestId("surcharge-row-r1");
    expect(tr.textContent).toContain("분양권 1");
    expect(tr.textContent).toContain("양도일 현재 보유하지 않음 — 주택 수에 넣지 않습니다");
    expect(tr.className).toContain("text-muted-foreground");
    // 보유 권리는 이 행이 아니다 — 같은 시료의 보유 분양권은 ③ 셀을 가진다
    cleanup();
    await show(form("2021-06-01", [row("h1", { regionCode: SEOCHO, acquisitionDate: "2015-01-01" })], [{ ...r1, acquisitionDate: "2019-01-01" }], "900000000"));
    expect(screen.getByTestId("surcharge-cell-counted-r1")).toBeTruthy();
  });

  it("[RV-19] MHS2612-MS-35 — 지구 한정 동(매탄) 미응답 → ④ 「○ · … 안인지 확인 필요」 + ⑤ 확인 필요 / 지구 밖 선언 → × · 확인 필요 없음 / 안 선언 → ○ · 확인 필요 없음", async () => {
    const mk = (inDistrict: boolean | undefined) =>
      form("2019-06-01", [row("h2", { regionCode: "4111710100", acquisitionDate: "2015-01-01", ...(inDistrict === undefined ? {} : { inDesignatedDistrict: inDistrict }) })], [], "900000000");
    const r = await show(mk(undefined));
    const district = r.rows!.houses.find((h) => h.houseId === "h2")!.regulated!.districtOnly!.district;
    const cell = screen.getByTestId("surcharge-cell-regulated-h2");
    expect(within(cell).getByLabelText("조정대상지역")).toBeTruthy();
    expect(cell.textContent).toContain(`${district} 안인지 확인 필요`);
    expect(screen.getByTestId("surcharge-district-unanswered-h2")).toBeTruthy();
    expect(screen.getByTestId("surcharge-cell-ifSold-h2").textContent).toContain("지구 안인지 답하지 않아");
    cleanup();
    await show(mk(false));
    expect(within(screen.getByTestId("surcharge-cell-regulated-h2")).getByLabelText("조정대상지역 아님")).toBeTruthy();
    expect(screen.queryByTestId("surcharge-district-unanswered-h2")).toBeNull();
    expect(screen.getByTestId("surcharge-cell-ifSold-h2").textContent).not.toContain("확인 필요");
    cleanup();
    await show(mk(true));
    expect(screen.queryByTestId("surcharge-district-unanswered-h2")).toBeNull();
    expect(screen.getByTestId("surcharge-cell-regulated-h2").textContent).not.toContain("확인 필요");
  });
});

// MHS2612-MS-64 · MS-66 · MS-74 — 표시 규칙(role=img · ToneCard) · 안내 notices 렌더
describe("RV-12~14 표시 규칙 (P-12-c)", () => {
  it("[RV-12] MHS2612-MS-64 — ○/× 글리프는 role=img로 이름을 갖는다(③ 산입·불산입 · ④ 조정대상지역·아님)", async () => {
    await show(threeHouse());
    expect(within(screen.getByTestId("surcharge-cell-counted-h1")).getByRole("img", { name: "산입" })).toBeTruthy();
    expect(within(screen.getByTestId("surcharge-cell-counted-h2")).getByRole("img", { name: "불산입" })).toBeTruthy();
    expect(within(screen.getByTestId("surcharge-cell-regulated-h1")).getByRole("img", { name: "조정대상지역" })).toBeTruthy();
    expect(within(screen.getByTestId("surcharge-cell-regulated-h2")).getByRole("img", { name: "조정대상지역 아님" })).toBeTruthy();
  });

  it("[RV-13] MHS2612-MS-66 — 「확인이 필요합니다」 상자는 rose ToneCard · 제목 1회 · li 수 = checks 수 · checks 0건이면 상자 없음", async () => {
    // 리뷰 probe vA-C60-01과 같은 입력 — 조정대상지역 직접 「예」 · 양도 주택 주소 없음
    const f = { ...form("2021-06-01", [row("h1", {}), row("h2", {})]), isRegulatedArea: true, isRegulatedAreaTouched: true };
    f.assets = [{ ...f.assets[0], regionCode: "" }] as typeof f.assets;
    const r = await show(f);
    const checks = r.headline!.narrative.checks;
    expect(checks.length).toBe(2);
    const box = screen.getByTestId("surcharge-checks");
    expect(box.textContent!.split("확인이 필요합니다").length - 1).toBe(1);
    expect(box.querySelectorAll("li").length).toBe(checks.length);
    for (const cls of TONE.rose.card.split(" ")) expect(box.firstElementChild!.className).toContain(cls);
    cleanup();
    // 음성 짝 — 주소가 있는 기본 시료의 실제 응답은 checks가 0건이고 상자가 없다
    const r0 = await show(form("2021-06-01", [row("h1", {}), row("h2", {})]));
    expect(r0.headline!.narrative.checks).toEqual([]);
    expect(screen.queryByTestId("surcharge-checks")).toBeNull();
  });

  it("[RV-14] MHS2612-MS-74 — notices의 고지는 surcharge-result 안 sky 카드로 보이고, 빈 배열이면 없다", async () => {
    const f = form("2021-06-01", [row("h1", {})]);
    const result = await judge(f);
    const NOTICE = "양도일이 오늘보다 뒤입니다 — 시험용 고지";
    const props = { formHouses: f.houses, formRights: f.presaleRights, sellingStdPrice: f.assets[0].standardPriceAtTransfer };
    render(<MultiHouseSurchargeResultView result={{ ...result, notices: [NOTICE] }} {...props} />);
    const card = within(screen.getByTestId("surcharge-result")).getByText(NOTICE).closest("div")!;
    for (const cls of TONE.sky.card.split(" ")) expect(card.className).toContain(cls);
    cleanup();
    render(<MultiHouseSurchargeResultView result={{ ...result, notices: [] }} {...props} />);
    expect(screen.queryByText(/양도일이 오늘보다 뒤입니다/)).toBeNull();
  });
});
