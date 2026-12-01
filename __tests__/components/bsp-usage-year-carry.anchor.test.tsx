/**
 * Pre-Do anchor — 기준시가 리뷰 2026-11 F-19: 연도를 바꿀 때 용도 가드가 「번호 존재」만 봐서
 * 번호 체계가 바뀐 연도에서 **다른 용도**의 지수가 조용히 적용된다.
 *
 * 화면과 같은 경로: 폼 렌더 → 연도(날짜) 변경 → 「기준시가 계산하기」 → validate → toEngineInput → 엔진.
 * 사례: 2017 #29 「오피스텔(주거용·사무용)」(140) → 2018 에서 #29 는 「사무소…」(115), 같은 이름은 #28(140).
 *   수정 전 상증 2017→2018: 72,100,000(#29 사무소) — 이름 기준 #28: 87,800,000.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import type { BuildingStandardPriceResult } from "@/lib/tax-engine/building-standard-price";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { emptyCompositePart } from "@/lib/calc/building-std-price-form";
import { listUsageOptions } from "@/lib/tax-engine/data/building-standard-price";

afterEach(cleanup);

type Call = { result: BuildingStandardPriceResult | null; err: string | null };

function mount(initialForm: Partial<BuildingStdPriceFormState>, lockedTaxType: BuildingStdPriceFormState["taxType"]) {
  const onResult = vi.fn();
  render(<BuildingStdPriceForm lockedTaxType={lockedTaxType} onResult={onResult} initialForm={initialForm} />);
  const calc = (): Call => {
    fireEvent.click(screen.getByText("기준시가 계산하기"));
    const c = onResult.mock.calls[onResult.mock.calls.length - 1];
    return { result: c[0] as BuildingStandardPriceResult | null, err: (c[2] as string | null) ?? null };
  };
  return { calc };
}

/** 연도 Select 에서 옵션을 고른다(트리거 = 현재 값 「N년」 텍스트) */
function pickYear(current: string, next: string, nth = 0) {
  // 같은 연도 글자가 안내문 등에 또 있을 수 있어 트리거는 첫 번째(폼 위쪽) 것을 쓴다
  fireEvent.click(screen.getAllByText(`${current}년`)[nth]);
  const opt = screen.getByRole("option", { name: `${next}년` });
  // base-ui Select 는 단순 click 만으로는 선택되지 않는다 — 실제 포인터 순서를 흉내 낸다
  fireEvent.mouseMove(opt);
  fireEvent.pointerDown(opt);
  fireEvent.mouseDown(opt);
  fireEvent.pointerUp(opt);
  fireEvent.mouseUp(opt);
  fireEvent.click(opt);
}

const VAL = {
  floorArea: "100",
  builtYear: "2010",
  valLandPrice: "3000000",
  valStructureKey: "rc",
  taxType: "inheritance_gift" as const,
};

const TRANS = {
  floorArea: "100",
  builtYear: "2005",
  taxType: "transfer" as const,
  acqLandPrice: "1000000",
  transLandPrice: "3000000",
  acqStructureKey: "rc",
  transStructureKey: "rc",
};

describe("F-19 전제 — 연도표 실측", () => {
  it("2017 #29 와 2018 #29 는 다른 용도, 같은 이름은 2018 #28", () => {
    const a = listUsageOptions(2017).find((o) => o.no === 29)!;
    const b = listUsageOptions(2018).find((o) => o.no === 29)!;
    expect(a.label).toBe("오피스텔(주거용·사무용)");
    expect(b.label).not.toBe(a.label);
    expect(listUsageOptions(2018).find((o) => o.label === a.label)?.no).toBe(28);
  });
});

describe("F-19 상증 — 평가일 연도 2017→2018 (한 번에 바뀌는 입력)", () => {
  it("같은 이름 용도(#28)로 따라가 금액이 이름 기준과 같다", () => {
    const { calc } = mount({ ...VAL, eventDate: "2017-06-01", valuationYear: "2017", valUsageNo: "29" }, "inheritance_gift");
    expect(calc().err).toBeNull();

    // 연도 칸 한 번에 2018 입력(붙여넣기·직접 점프) — 월·일은 그대로
    fireEvent.change(screen.getAllByLabelText("연도")[0], { target: { value: "2018" } });
    const after = calc();
    expect(after.err).toBeNull();

    cleanup();
    const ref = mount({ ...VAL, eventDate: "2018-06-01", valuationYear: "2018", valUsageNo: "28" }, "inheritance_gift").calc();
    expect(ref.result?.valuation?.standardPrice).toBe(87_800_000);
    // 수정 전: 2018 #29(사무소, 지수 115)로 남아 72,100,000
    expect(after.result?.valuation?.standardPrice).toBe(87_800_000);
    // 지수가 같은 이동(140 → 140)은 안내를 띄우지 않는다
    expect(screen.queryByTestId("bsp-usage-carry-notice")).toBeNull();
  });

  it("같은 이름이 없는 용도는 해제하고 안내 한 줄 — 번호가 같아도 지수가 다르면 말없이 두지 않는다", () => {
    // 2013 #3 「다중주택·다가구·연립·다세대·기숙사 등 기타 주거용건물」 — 2014 표에 같은 이름 없음(지수 100 vs #3 관광호텔 140)
    const { calc } = mount({ ...VAL, eventDate: "2013-06-01", valuationYear: "2013", valUsageNo: "3" }, "inheritance_gift");
    fireEvent.change(screen.getAllByLabelText("연도")[0], { target: { value: "2014" } });
    const notice = screen.getByTestId("bsp-usage-carry-notice");
    expect(notice.textContent).toContain("선택을 해제했습니다");
    expect(notice.textContent).toContain("2013년");
    // 해제됐으므로 검증이 용도 선택을 요구한다(조용히 다른 용도로 계산되지 않는다)
    expect(calc().err).toMatch(/용도/);
  });

  it("지수가 달라지는 이동은 한 줄 안내", () => {
    // 2013 #31 학교·교육원·직업훈련소·학원·연구소·도서관(90) → 2014 #34(100)
    const { calc } = mount({ ...VAL, eventDate: "2013-06-01", valuationYear: "2013", valUsageNo: "31" }, "inheritance_gift");
    fireEvent.change(screen.getAllByLabelText("연도")[0], { target: { value: "2014" } });
    expect(screen.getByTestId("bsp-usage-carry-notice").textContent).toContain("#31");
    expect(screen.getByTestId("bsp-usage-carry-notice").textContent).toContain("#34");
    expect(calc().err).toBeNull();
  });
});

describe("F-19 안내 수명 — 축별 보관 · 다시 고르면 사라짐 (리뷰 보정)", () => {
  it("취득연도로 해제 안내가 뜬 뒤 양도연도를 바꿔도 첫 안내가 남는다", () => {
    // 취득 2013 #3 → 2014 (같은 이름 없음 → 해제), 이어서 양도연도 2026→2025 (용도 #29 는 같은 이름·같은 번호)
    mount(
      { ...TRANS, acquisitionYear: "2013", transferYear: "2026", acqUsageNo: "3", transUsageNo: "29" },
      "transfer",
    );
    pickYear("2013", "2014");
    expect(screen.getByTestId("bsp-usage-carry-notice").textContent).toContain("취득당시 용도");
    pickYear("2026", "2025");
    expect(screen.getByTestId("bsp-usage-carry-notice").textContent).toContain("취득당시 용도");
  });

  it("해제된 용도를 사용자가 다시 고르면 안내가 사라진다", () => {
    mount({ ...VAL, eventDate: "2013-06-01", valuationYear: "2013", valUsageNo: "3" }, "inheritance_gift");
    fireEvent.change(screen.getAllByLabelText("연도")[0], { target: { value: "2014" } });
    expect(screen.getByTestId("bsp-usage-carry-notice")).toBeTruthy();
    fireEvent.click(screen.getByText("용도 선택"));
    const opt = screen.getAllByRole("option")[0];
    fireEvent.mouseMove(opt);
    fireEvent.pointerDown(opt);
    fireEvent.mouseDown(opt);
    fireEvent.pointerUp(opt);
    fireEvent.mouseUp(opt);
    fireEvent.click(opt);
    expect(screen.queryByTestId("bsp-usage-carry-notice")).toBeNull();
  });
});

describe("F-19 양도 — 연도 Select 로 번호 체계가 바뀐 연도로", () => {
  it("양도연도 2017→2018: 양도당시 용도 #29 → #28, 취득당시는 그대로", () => {
    const { calc } = mount(
      { ...TRANS, acquisitionYear: "2016", transferYear: "2017", acqUsageNo: "29", transUsageNo: "29" },
      "transfer",
    );
    expect(calc().err).toBeNull();
    pickYear("2017", "2018");
    const after = calc();
    expect(after.err).toBeNull();

    cleanup();
    const ref = mount(
      { ...TRANS, acquisitionYear: "2016", transferYear: "2018", acqUsageNo: "29", transUsageNo: "28" },
      "transfer",
    ).calc();
    expect(after.result?.transfer?.standardPrice).toBe(ref.result?.transfer?.standardPrice);
    // 양도 축만 바뀌었으므로 취득시는 건드리지 않는다(2016 #29 유지)
    expect(after.result?.acquisition?.standardPrice).toBe(ref.result?.acquisition?.standardPrice);
  });

  it("취득연도 2017→2018: 취득당시 용도만 따라간다", () => {
    const { calc } = mount(
      { ...TRANS, acquisitionYear: "2017", transferYear: "2026", acqUsageNo: "29", transUsageNo: "29" },
      "transfer",
    );
    pickYear("2017", "2018");
    const after = calc();
    expect(after.err).toBeNull();

    cleanup();
    const ref = mount(
      { ...TRANS, acquisitionYear: "2018", transferYear: "2026", acqUsageNo: "28", transUsageNo: "29" },
      "transfer",
    ).calc();
    expect(after.result?.acquisition?.standardPrice).toBe(ref.result?.acquisition?.standardPrice);
  });

  it("복합 부분의 양도시 용도·취득시 용도도 이름으로 따라간다", () => {
    const part = { ...emptyCompositePart(), structureKey: "rc", floorArea: "100", usageNo: "29", acqUsageNo: "29" };
    const common = { ...TRANS, compositeMode: true, compositeParts: [part] };
    // 취득연도 2017 · 양도연도 2026 — 취득연도만 2018 로
    const { calc } = mount({ ...common, acquisitionYear: "2017", transferYear: "2026" }, "transfer");
    expect(calc().err).toBeNull();
    pickYear("2017", "2018");
    const afterAcq = calc();
    expect(afterAcq.err).toBeNull();

    cleanup();
    const refAcq = mount(
      {
        ...common,
        compositeParts: [{ ...part, acqUsageNo: "28" }],
        acquisitionYear: "2018",
        transferYear: "2026",
      },
      "transfer",
    ).calc();
    expect(afterAcq.result?.acquisitionComposite?.total).toBe(refAcq.result?.acquisitionComposite?.total);
    // 양도시 용도(2026 #29)는 양도연도가 그대로이므로 건드리지 않는다
    expect(afterAcq.result?.transferComposite?.total).toBe(refAcq.result?.transferComposite?.total);
  });

  it("복합 부분 양도연도 변경 — 양도시 용도번호 이동 · 형제(단일 칸)와 같은 규칙", () => {
    const part = { ...emptyCompositePart(), structureKey: "rc", floorArea: "100", usageNo: "29", acqUsageNo: "29" };
    const common = { ...TRANS, compositeMode: true, acquisitionYear: "2016" };
    const { calc } = mount({ ...common, transferYear: "2017", compositeParts: [part] }, "transfer");
    pickYear("2017", "2018");
    const after = calc();
    expect(after.err).toBeNull();

    cleanup();
    const ref = mount(
      { ...common, transferYear: "2018", compositeParts: [{ ...part, usageNo: "28" }] },
      "transfer",
    ).calc();
    expect(after.result?.transferComposite?.total).toBe(ref.result?.transferComposite?.total);
    expect(within(document.body).queryByTestId("bsp-usage-carry-notice")).toBeNull();
  });
});
