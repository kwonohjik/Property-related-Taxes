// @vitest-environment jsdom
/**
 * ⑦ 결과 카드 anchor — 수입금액비율 «필지별 계산»(영 §168의11② 후단): 필지별 판정 표(`NblRevenueParcelTable`)가 보이고, 꺼짐(합산 1개)은 표가 없고 기존 단일 격자가 그대로다.
 * 입력은 엔진 케이스 표(`PARCEL_CASES` — 법문 손계산 R3 등 · raw → ⑭ 매퍼 → 엔진)를 그대로 쓴다 — 가공한 echo가 아니라 실제 엔진 결과를 렌더한다. 한 건은 JSON 왕복(화면이 받는 모양).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, within } from "@testing-library/react";
import { NonBusinessLandResultCard } from "@/components/calc/NonBusinessLandResultCard";
import { NblRevenueParcelTable } from "@/components/calc/NblRevenueParcelTable";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES as R } from "@/lib/tax-engine/non-business-land/types";
import type { NonBusinessLandJudgment } from "@/lib/tax-engine/non-business-land/types";
import { PARCEL_CASES, offRaw, parcelRaw } from "@/__tests__/tax-engine/_helpers/nbl-revenue-parcel-table";

afterEach(cleanup);

const caseOf = (id: string) => PARCEL_CASES.find((c) => c.id === id)!;
const judge = (raw: Record<string, unknown>): NonBusinessLandJudgment => judgeNonBusinessLand(buildNblEngineInput(raw as never)!, R);
const mount = (j: NonBusinessLandJudgment) => render(<NonBusinessLandResultCard judgment={j} />);
const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, " ") ?? "";
const roundTrip = (j: NonBusinessLandJudgment): NonBusinessLandJudgment => JSON.parse(JSON.stringify(j));

describe("⑦ 필지별 판정 표 — 켜짐", () => {
  it("R3: A 600㎡ 6,000,000/1억(6.00%) 충족 · B 400㎡ 0/1억(0.00%) 미충족 · 기준 3% · 인정 600㎡ / 미인정 400㎡ · 합계 1,000㎡", () => {
    const j = judge(parcelRaw(caseOf("R3")));
    const r = mount(j);
    expect(r.getByTestId("nbl-revenue-parcel-result")).toBeTruthy();
    const a = text(r.getByTestId("nbl-revenue-parcel-result-row-0"));
    expect(a).toContain("필지 1");
    expect(a).toContain("600"); // 면적
    expect(a).toContain("6,000,000"); // 당해 수입금액
    expect(a).toContain("100,000,000"); // 당해 토지가액
    expect(a).toContain("6.00%"); // 당해 비율
    expect(a).toContain("3%"); // 기준 비율
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0-verdict"))).toBe("충족");
    const b = text(r.getByTestId("nbl-revenue-parcel-result-row-1"));
    expect(b).toContain("400");
    expect(b).toContain("0.00%");
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-1-verdict"))).toBe("미충족");
    const cells = (id: string) => [...r.getByTestId(id).querySelectorAll("td")].map((td) => td.textContent);
    expect(cells("nbl-revenue-parcel-result-row-0").slice(-2)).toEqual(["600", "0"]); // 사업용 인정 · 미인정
    expect(cells("nbl-revenue-parcel-result-row-1").slice(-2)).toEqual(["0", "400"]);
    expect(text(r.getByTestId("nbl-revenue-parcel-result-total"))).toContain("1,000");
    // 필지별 모드에서 단일 격자(`revenueTestDetail`)는 비어 있어 그리지 않는다
    expect(j.revenueTestDetail).toBeUndefined();
    expect(r.queryByText("§168의11② 수입금액비율")).toBeNull();
  });

  it("직전 수입금액이 있으면 직전 금액 열 + 합산 비율(R8: 필지 A ②=3.00%)", () => {
    const r = mount(judge(parcelRaw(caseOf("R8"))));
    const heads = [...r.getByTestId("nbl-revenue-parcel-result-table").querySelectorAll("th")].map((th) => th.textContent);
    expect(heads).toContain("직전 수입금액");
    expect(heads).toContain("직전 토지가액");
    expect(heads).toContain("합산 비율(당해+직전)");
    const a = text(r.getByTestId("nbl-revenue-parcel-result-row-0"));
    expect(a).toContain("4,000,000"); // 직전 수입금액
    expect(a).toContain("3.00%"); // 합산 비율 (2M+4M)/(1억+1억)
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0-verdict"))).toBe("충족");
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-1-verdict"))).toBe("미충족");
  });

  it("직전 입력이 없으면 직전 열이 없다 · 합산 비율은 «—»", () => {
    const r = mount(judge(parcelRaw(caseOf("R3"))));
    const heads = [...r.getByTestId("nbl-revenue-parcel-result-table").querySelectorAll("th")].map((th) => th.textContent);
    expect(heads).not.toContain("직전 수입금액");
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0"))).toContain("—");
  });

  it("R13: 3필지 — 행 3개 · 충족·미충족·충족 · 합계 면적 1,000 · 인정 700 / 미인정 300", () => {
    const r = mount(judge(parcelRaw(caseOf("R13"))));
    expect(r.getAllByTestId(/^nbl-revenue-parcel-result-row-\d+$/)).toHaveLength(3);
    expect(["0", "1", "2"].map((i) => text(r.getByTestId(`nbl-revenue-parcel-result-row-${i}-verdict`)))).toEqual(["충족", "미충족", "충족"]);
    const total = [...r.getByTestId("nbl-revenue-parcel-result-total").querySelectorAll("td")].map((td) => td.textContent);
    expect(total[0]).toBe("합계");
    expect(total[1]).toBe("1,000");
    expect(total.slice(-2)).toEqual(["700", "300"]);
  });

  it("JSON 왕복 후에도 같은 표 — 화면이 받는 모양", () => {
    const r = mount(roundTrip(judge(parcelRaw(caseOf("R3")))));
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0-verdict"))).toBe("충족");
    expect(text(r.getByTestId("nbl-revenue-parcel-result-total"))).toContain("1,000");
  });

  it("금액·비율·면적 열은 고정폭 + 우측 정렬(콤마 세로 정렬) · 표는 가로 스크롤을 표 안에 가둔다(인쇄는 펼침)", () => {
    const r = mount(judge(parcelRaw(caseOf("R3"))));
    const tds = [...r.getByTestId("nbl-revenue-parcel-result-row-0").querySelectorAll("td")].slice(1);
    for (const td of tds.filter((t) => /^[\d,.%—]+$/.test(t.textContent ?? ""))) expect(td.className).toMatch(/font-mono[\s\S]*tabular-nums|tabular-nums[\s\S]*font-mono/);
    const wrap = r.getByTestId("nbl-revenue-parcel-result-table").parentElement!;
    expect(wrap.className).toContain("overflow-x-auto");
    expect(wrap.className).toContain("print:overflow-visible");
  });
});

describe("⑦ 꺼짐(합산 1개) — 표 없음 · 단일 격자 불변", () => {
  it("echo가 없으면 표가 없고 기존 «§168의11② 수입금액비율» 블록이 그대로다", () => {
    const j = judge(offRaw(caseOf("R3")));
    expect(j.revenueParcelDetail).toBeUndefined();
    const r = mount(j);
    expect(r.queryByTestId("nbl-revenue-parcel-result")).toBeNull();
    expect(r.container.querySelector("p.font-semibold")?.textContent).toBe("§168의11② 수입금액비율"); // 기존 단일 격자 머리글
    expect(text(r.container)).toContain("적용 비율(큰 값)");
  });
});

describe("표 단독 — echo 필드별 표시", () => {
  const base = { id: "a", landArea: 100, currentRevenue: 1, currentLandValue: 10, ratioCurrent: 0.1, actualRatio: 0.1, threshold: 0.03, pass: true, businessArea: 0, nonBusinessArea: 100 };

  it("통과했으나 불인정(도소매 품목·개시일 기간기준) — 판정 «충족 · 사업용 불인정» + 사유를 풀어쓴다", () => {
    const r = render(<NblRevenueParcelTable parcels={[{ ...base, notRecognizedReason: "도소매업 품목이 12호로 인정되지 않아 사업용으로 보지 않음" }, { ...base, id: "b" }]} />);
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0-verdict"))).toBe("충족 · 사업용 불인정");
    expect(text(r.getByTestId("nbl-revenue-parcel-result-row-0-note"))).toContain("필지 1: 도소매업 품목이 12호로 인정되지 않아 사업용으로 보지 않음");
    expect(r.queryByTestId("nbl-revenue-parcel-result-row-1-note")).toBeNull();
  });

  it("당해 사업개시일을 기간기준에 쓴 필지 — 개시일·사업일수·소유일수·충족 여부", () => {
    const r = render(
      <NblRevenueParcelTable
        parcels={[{ ...base, businessArea: 100, nonBusinessArea: 0, businessStartJudged: { startDate: "2022-12-01", businessDays: 578, totalOwnershipDays: 3833, meets: true } }, { ...base, id: "b" }]}
      />,
    );
    expect(text(within(r.container).getByTestId("nbl-revenue-parcel-result-row-0-note"))).toContain("당해 사업개시일 2022-12-01 이후 578일 / 소유 3,833일 — 기간기준 충족");
  });
});
