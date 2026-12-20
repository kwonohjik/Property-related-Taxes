/**
 * §164④ 「토지등급 조회」 — 계획서 pre1990-land-grade-lookup.plan.md §5.3·§6 P3
 * 이력은 VWorld 실측 원문(호근동 628-2, 2026-12-20)을 라우트 응답 형태로 바꿔 쓴다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Pre1990LandValuationInput, type Pre1990FormSlice } from "@/components/calc/inputs/Pre1990LandValuationInput";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOGEUN_HISTORY = [
  { changeDate: "1981-09-01", grade: 48 },
  { changeDate: "1984-07-01", grade: 112 },
  { changeDate: "1985-07-01", grade: 130 },
  { changeDate: "1990-01-01", grade: 135 },
  { changeDate: "1991-01-01", grade: 144 },
];

const FORM: Pre1990FormSlice = {
  pre1990Enabled: true, pre1990PricePerSqm_1990: "54000", pre1990PricePerSqm_atTransfer: "",
  pre1990Grade_current: "", pre1990Grade_prev: "", pre1990Grade_atAcq: "", pre1990GradeMode: "number",
};

function stubGrade(body: unknown, ok = true) {
  const fetchMock = vi.fn(async (_url: string) => ({ ok, json: async () => body }) as unknown as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderCard(form: Partial<Pre1990FormSlice> = {}, props: Record<string, string | undefined> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <Pre1990LandValuationInput
      form={{ ...FORM, ...form }}
      onChange={onChange}
      jibun="제주특별자치도 서귀포시 호근동 628-2"
      acquisitionDate="1988-12-03"
      transferDate="2026-02-16"
      acquisitionArea="2417"
      alwaysOpen
      {...props}
    />,
  );
  return { onChange, ...utils };
}
const click = () => fireEvent.click(screen.getByRole("button", { name: "토지등급 조회" }));

describe("§164④ 토지등급 조회", () => {
  it("🔴 호근동 628-2 → 세 칸 135·130·130 + 번호 모드를 한 번의 patch로", async () => {
    const fetchMock = stubGrade({ pnu: "5013010400106280002", history: HOGEUN_HISTORY, otherKinds: [] });
    const { onChange } = renderCard();
    click();
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        pre1990GradeMode: "number",
        pre1990Grade_current: "135",
        pre1990Grade_prev: "130",
        pre1990Grade_atAcq: "130",
      }),
    );
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/address/land-grade?jibun=");
    expect(screen.getByTestId("pre1990-grade-history").textContent).toContain("1990-01-01");
  });

  it("🔴 「등급가액 직접 입력」 값이 있을 때 못 고른 칸은 비운다 — 번호 모드로 바뀌며 가액이 등급번호로 읽히지 않게", async () => {
    // 취득일(1985-07-01) 전 이력이 없음 → ③ no_record
    stubGrade({ history: [{ changeDate: "1986-01-01", grade: 130 }], otherKinds: [] });
    const { onChange } = renderCard(
      { pre1990GradeMode: "value", pre1990Grade_current: "300", pre1990Grade_prev: "300", pre1990Grade_atAcq: "300" },
      { acquisitionDate: "1985-07-01" },
    );
    click();
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledWith({
      pre1990GradeMode: "number",
      pre1990Grade_current: "130",
      pre1990Grade_prev: "130",
      pre1990Grade_atAcq: "",
    });
    expect(screen.getByTestId("pre1990-grade-lookup").textContent).toContain("이전 값 300 → 빈칸");
  });

  it("조회 실패 → 칸을 건드리지 않고 원문 메시지", async () => {
    stubGrade({ error: { code: "GRADE_NOT_FOUND", message: "토지등급 이력 없음 (PNU: 1)" } }, false);
    const { onChange } = renderCard();
    click();
    await waitFor(() => expect(screen.getByText(/토지등급 이력 없음/)).toBeTruthy());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("지번·취득일이 없거나 취득일이 1990-08-30 이후면 버튼 비활성", () => {
    renderCard({}, { jibun: undefined });
    expect((screen.getByRole("button", { name: "토지등급 조회" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    renderCard({}, { acquisitionDate: undefined });
    expect((screen.getByRole("button", { name: "토지등급 조회" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    renderCard({}, { acquisitionDate: "1990-08-30" });
    expect((screen.getByRole("button", { name: "토지등급 조회" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("조회 뒤 취득일이 바뀌면 다시 조회하라고 알린다", async () => {
    stubGrade({ history: HOGEUN_HISTORY, otherKinds: [] });
    const { rerender, onChange } = renderCard();
    click();
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    rerender(
      <Pre1990LandValuationInput form={FORM} onChange={onChange} jibun="제주특별자치도 서귀포시 호근동 628-2"
        acquisitionDate="1986-01-01" transferDate="2026-02-16" acquisitionArea="2417" alwaysOpen />,
    );
    expect(screen.getByTestId("pre1990-grade-lookup-stale")).toBeTruthy();
  });

  it("🔴 응답 전에 취득일이 바뀌면 그 응답은 버린다", async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => { resolve = r; })));
    const { rerender, onChange } = renderCard();
    click();
    rerender(
      <Pre1990LandValuationInput form={FORM} onChange={onChange} jibun="제주특별자치도 서귀포시 호근동 628-2"
        acquisitionDate="1986-01-01" transferDate="2026-02-16" acquisitionArea="2417" alwaysOpen />,
    );
    await act(async () => {
      resolve({ ok: true, json: async () => ({ history: HOGEUN_HISTORY, otherKinds: [] }) } as unknown as Response);
    });
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ pre1990GradeMode: "number" }));
    expect(screen.getByText(/결과를 버렸습니다/)).toBeTruthy();
  });

  it("🔴 gradeBaseDate가 있으면 그 날짜로 ③을 고른다(상속개시일 ≠ 취득일)", async () => {
    stubGrade({ history: HOGEUN_HISTORY, otherKinds: [] });
    const { onChange } = renderCard({}, { acquisitionDate: "1988-12-03", gradeBaseDate: "1985-03-01" });
    click();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ pre1990Grade_atAcq: "112" })));
  });

  it("「공시가격 조회」 버튼과 따로 있다(Q-2)", () => {
    renderCard();
    expect(screen.getByRole("button", { name: "공시가격 조회" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "토지등급 조회" })).toBeTruthy();
  });
});

describe("§164④ 토지등급 조회 — 분할·합병 경고(계획서 §12)", () => {
  it("🔴 취득 뒤 「604번에서 분할」 → 분할 전 이력 없음 경고 · 취득 전 사건은 빼고 ③ 기준일 뒤만", async () => {
    stubGrade({
      history: [{ changeDate: "1992-01-01", grade: 150 }],
      otherKinds: [],
      parcelChanges: [
        { date: "1980-05-01", kind: "merged", reason: "600 번과 합병" },
        { date: "1992-10-19", kind: "split_from", reason: "604번에서 분할" },
      ],
    });
    renderCard({}, { jibun: "제주특별자치도 서귀포시 호근동 604-2" });
    click();
    const box = await screen.findByTestId("pre1990-grade-parcel-changed");
    expect(box.textContent).toContain("1992-10-19 「604번에서 분할」");
    expect(box.textContent).toContain("분할 전 필지(모번지)의 토지대장 등급");
    expect(box.textContent).not.toContain("600 번과 합병");
    expect(screen.queryByTestId("pre1990-grade-parcel-unknown")).toBeNull();
  });

  it("🔴 취득 뒤 합병 → 합병된 필지 이력 없음 경고", async () => {
    stubGrade({ history: HOGEUN_HISTORY, otherKinds: [], parcelChanges: [{ date: "1993-04-13", kind: "merged", reason: "608 번과 합병" }] });
    renderCard();
    click();
    const box = await screen.findByTestId("pre1990-grade-parcel-changed");
    expect(box.textContent).toContain("1993-04-13 「608 번과 합병」");
    expect(box.textContent).toContain("말소된 지번");
  });

  it("사건 없음 → 같은 필지 안내 · 일반 대조 안내는 내지 않는다", async () => {
    stubGrade({ history: HOGEUN_HISTORY, otherKinds: [], parcelChanges: [] });
    renderCard();
    click();
    expect((await screen.findByTestId("pre1990-grade-parcel-same")).textContent).toContain("1988-12-03 뒤");
    expect(screen.queryByTestId("pre1990-grade-parcel-changed")).toBeNull();
    expect(screen.queryByTestId("pre1990-grade-parcel-unknown")).toBeNull();
  });

  it("토지이동 이력 조회 실패(`parcelChanges: null`·필드 없음) → 일반 대조 안내", async () => {
    stubGrade({ history: HOGEUN_HISTORY, otherKinds: [], parcelChanges: null });
    renderCard();
    click();
    expect((await screen.findByTestId("pre1990-grade-parcel-unknown")).textContent).toContain("토지대장 등본과 대조");
  });
});
