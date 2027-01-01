/**
 * 부표 7 카드 — 2027.7.1. 이후 상속의 지분 감소는 경영 연수를 받기 전에는 계산하지 않는다 (상증법 §72의2③3호)
 */
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BesshiBuppyo7Calculator } from "@/components/calc/inheritance/besshi-buppyo-7";
import { afterEach } from "vitest";
import { bp7Notes } from "@/components/calc/inheritance/besshi-buppyo-7/besshi-buppyo-7-table";
import { calcDeferralRecapture } from "@/lib/tax-engine/deductions/family-business-deferral-recapture";

afterEach(cleanup);

const note = (start: string, extra: { decedentManagementYears?: number; isRenewedDeferral?: boolean }) =>
  bp7Notes({
    deathDate: start,
    code: "03",
    deferredTax: 100,
    reapply: false,
    result: calcDeferralRecapture({
      inheritanceStartDate: new Date(start),
      filingDeadline: new Date(start),
      violationDate: new Date("2050-01-01"),
      deferredTax: 100,
      code: "03",
      decreasedSharePercent: 10,
      initialSharePercent: 50,
      ...extra,
    }),
  }).join("\n");

describe("부표 7 전액 징수 기간 안내", () => {
  it("적용한 기간을 적는다", () => {
    expect(note("2027-07-01", { decedentManagementYears: 25 })).toContain("15년 이내이면 전부");
    expect(note("2027-06-30", {})).toContain("5년 이내이면 전부");
    expect(note("2027-07-01", { isRenewedDeferral: true })).toContain("기간과 관계없이");
  });
});

function typeDate(index: number, [y, m, d]: string[]) {
  fireEvent.change(screen.getAllByLabelText("연도")[index], { target: { value: y } });
  fireEvent.change(screen.getAllByLabelText("월")[index], { target: { value: m } });
  fireEvent.change(screen.getAllByLabelText("일")[index], { target: { value: d } });
}

describe("부표 7 카드 — 경영 연수 입력", () => {
  it("2027-07-01 상속·지분 감소는 경영 연수를 넣어야 서식이 나온다", () => {
    render(<BesshiBuppyo7Calculator />);
    fireEvent.click(screen.getByRole("switch", { name: /가업상속 납부유예 추징/ }));
    typeDate(0, ["2027", "07", "01"]);
    typeDate(2, ["2034", "01", "01"]);
    fireEvent.change(screen.getByRole("textbox", { name: /납부유예 받은 상속세/ }), { target: { value: "1000000000" } });
    fireEvent.change(screen.getByLabelText("추징사유"), { target: { value: "03" } });
    expect(screen.getByTestId("bp7-years-block")).toBeTruthy();
    expect(screen.queryByTestId("bp7-sheet")).toBeNull();

    fireEvent.change(screen.getByLabelText("피상속인 경영 연수"), { target: { value: "19" } });
    expect(screen.getByTestId("bp7-years-block").textContent).toContain("20년 이상");

    fireEvent.change(screen.getByLabelText("피상속인 경영 연수"), { target: { value: "30" } });
    expect(screen.queryByTestId("bp7-years-block")).toBeNull();
    expect(screen.getByTestId("bp7-sheet").textContent).toContain("1,000,000,000");
  });
});

describe("부표 7 카드 — 계산할 수 없는 입력은 서식 대신 이유를 보인다", () => {
  function open(code: string, violation: string[]) {
    render(<BesshiBuppyo7Calculator />);
    fireEvent.click(screen.getByRole("switch", { name: /가업상속 납부유예 추징/ }));
    typeDate(0, ["2027", "07", "01"]);
    typeDate(2, violation);
    fireEvent.change(screen.getByRole("textbox", { name: /납부유예 받은 상속세/ }), { target: { value: "1000000000" } });
    fireEvent.change(screen.getByLabelText("추징사유"), { target: { value: code } });
    fireEvent.click(screen.getByRole("switch", { name: /재차 납부유예/ }));
  }

  it("재차 유예 + 03은 두 지분율을 넣어야 한다", () => {
    open("03", ["2031", "01", "01"]);
    expect(screen.getByTestId("bp7-block").textContent).toContain("지분율");
    expect(screen.queryByTestId("bp7-sheet")).toBeNull();
    fireEvent.change(screen.getByLabelText("감소한 지분율(%)"), { target: { value: "10" } });
    expect(screen.queryByTestId("bp7-sheet")).toBeNull();
    fireEvent.change(screen.getByLabelText("상속개시일 현재 지분율(%)"), { target: { value: "50" } });
    expect(screen.queryByTestId("bp7-block")).toBeNull();
    expect(screen.getByTestId("bp7-sheet").textContent).toContain("200,000,000");
  });

  it("재차 유예 + 04는 적용하지 않는 사유", () => {
    open("04", ["2031", "01", "01"]);
    expect(screen.getByTestId("bp7-block").textContent).toContain("§72의2⑦");
    expect(screen.queryByTestId("bp7-sheet")).toBeNull();
  });

  it("재차 유예 토글 설명이 비율 징수를 알린다", () => {
    open("03", ["2031", "01", "01"]);
    expect(screen.getByTestId("bp7-root").textContent).toContain("감소 비율만 징수");
  });
});
