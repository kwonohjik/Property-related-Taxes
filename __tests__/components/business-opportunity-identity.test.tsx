/**
 * @vitest-environment jsdom
 *
 * §45의4 별지 제10호의4서식 인적사항 — 입력 카드(`BoIdentityFields`)와 서식 화면(본표 ②~⑯·부표1·2·3)의 칸 대응.
 * 입력은 표시 전용이라 계산 결과(세액 칸)는 인적사항 유무와 상관없이 같아야 한다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { radioValues } from "./_helpers/radio-values";
import { BoIdentityFields } from "@/components/calc/deemed-gift/business-opportunity-identity-fields";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { BoBesshiDeemedSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { EMPTY_BO_IDENTITY } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { BoRoster, BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(cleanup);

const pct = (p: number) => ({ numer: p, denom: 100 });
type Sh = BoRoster["shareholders"][number];
const ind = (id: string, name: string, relation: Sh["relation"], direct: number): Sh => ({ id, name, relation, directRatio: pct(direct), isCorporate: false });
const corp = (id: string, name: string, direct: number): Sh => ({ id, name, relation: "other", directRatio: pct(direct), isCorporate: true });
const CASE1: BoRoster = {
  shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 30), corp("banpo", "㈜반포", 10), ind("etc", "기타", "other", 20)],
  intermediaryCorps: [{ corpShareholderId: "banpo", stakeInBeneficiary: pct(10), owners: [{ individualId: "kim", ratio: pct(40) }, { individualId: "jung", ratio: pct(40) }] }],
  doneeId: "kim",
};
const BASE = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: pct(44),
  groupRatio: pct(78),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 205_650_000,
  distributableProfit: 2_000_000_000,
  profitMode: "division",
  divisionProfit: 2_850_000_000,
} satisfies BusinessOpportunityInput;

const ID: BusinessOpportunityIdentity = {
  ...EMPTY_BO_IDENTITY,
  doneeName: "직접입력김",
  doneeResidentNumber: "800101-1234567",
  providerName: "㈜제공 외 1",
  providerBizNo: "111-11-11111",
  beneficiaryName: "㈜수혜",
  beneficiaryBizNo: "222-22-22222",
  beneficiaryAddress: "경기 성남시",
  beneficiaryKind: "sme",
  agentName: "세무법인 가나",
  rosterIdNos: { kim: "800101-1111111", banpo: "444-44-44444" },
};

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/ /g, "").trim() ?? null;
const sec = (input: BusinessOpportunityInput, identity?: BusinessOpportunityIdentity) =>
  render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift(input).businessOpportunityDetail!} identity={identity} />).container;

describe("입력 카드 — BoIdentityFields", () => {
  const FORM: DeemedFormState = { ...INITIAL_DEEMED, type: "business_opportunity" };
  const ROSTER_FORM: DeemedFormState = {
    ...FORM,
    boRatioInputMode: "roster",
    boRosterHolders: [
      { id: "kim", name: "김일감", relation: "self", directRatioPctStr: "40", isCorporate: false, dividendFromBeneficiaryStr: "" },
      { id: "banpo", name: "㈜반포", relation: "other", directRatioPctStr: "10", isCorporate: true, dividendFromBeneficiaryStr: "" },
    ],
  };

  it("I-1 직접 입력 모드 — 수증자 성명·주민번호 칸이 있고 명부 번호 칸은 없다", () => {
    const { container: c } = render(<BoIdentityFields form={FORM} set={vi.fn()} sectionNum={7} />);
    for (const id of ["bo-id-donee-name", "bo-id-donee-rrn", "bo-id-donee-email", "bo-id-provider-bizno", "bo-id-beneficiary-name", "bo-id-agent-mgmtno"]) {
      expect(c.querySelector(`[data-testid="${id}"]`), id).toBeTruthy();
    }
    expect(c.querySelector('[data-testid="bo-id-roster"]')).toBeNull();
    expect(c.querySelector('[data-testid="bo-id-donee-from-roster"]')).toBeNull();
  });

  it("I-2 명부 모드 — 수증자 성명·주민번호 입력은 숨기고 명부 행마다 번호 칸(개인=주민, 법인=사업자)", () => {
    const { container: c } = render(<BoIdentityFields form={ROSTER_FORM} set={vi.fn()} sectionNum={7} />);
    expect(c.querySelector('[data-testid="bo-id-donee-name"]')).toBeNull();
    expect(c.querySelector('[data-testid="bo-id-donee-rrn"]')).toBeNull();
    expect(c.querySelector('[data-testid="bo-id-donee-from-roster"]')).toBeTruthy();
    expect(c.querySelector('[data-testid="bo-id-rosterno-kim"]')).toBeTruthy();
    expect(c.querySelector('[data-testid="bo-id-rosterno-banpo"]')).toBeTruthy();
    expect(c.textContent).toContain("김일감 — 주민등록번호");
    expect(c.textContent).toContain("㈜반포 — 사업자등록번호");
  });

  it("I-3 입력하면 boIdentity 전체를 병합한 patch로 set을 부른다(다른 칸을 지우지 않는다) · 옛 폼(boIdentity 없음)도 열린다", () => {
    const set = vi.fn();
    const old = { ...FORM, boIdentity: undefined as never };
    const { container: c } = render(<BoIdentityFields form={{ ...old }} set={set} sectionNum={7} />);
    fireEvent.change(c.querySelector('[data-testid="bo-id-donee-name"]') as HTMLInputElement, { target: { value: "홍" } });
    expect(set).toHaveBeenLastCalledWith({ boIdentity: { ...EMPTY_BO_IDENTITY, doneeName: "홍" } });

    cleanup();
    const set2 = vi.fn();
    const withVals = { ...ROSTER_FORM, boIdentity: { ...EMPTY_BO_IDENTITY, agentName: "가나", rosterIdNos: { kim: "1" } } };
    const { container: c2 } = render(<BoIdentityFields form={withVals} set={set2} sectionNum={7} />);
    fireEvent.change(c2.querySelector('[data-testid="bo-id-rosterno-banpo"]') as HTMLInputElement, { target: { value: "444-44-44444" } });
    expect(set2).toHaveBeenLastCalledWith({ boIdentity: { ...EMPTY_BO_IDENTITY, agentName: "가나", rosterIdNos: { kim: "1", banpo: "444-44-44444" } } });
  });

  it("I-4 법인구분 — 고른 값이 patch에 실린다", () => {
    const set = vi.fn();
    const { container: c } = render(<BoIdentityFields form={FORM} set={set} sectionNum={7} />);
    // 선택지 value 축 — 라벨이 아니라 값을 본다
    expect(radioValues(c, "bo-id-beneficiary-kind")).toEqual(["", "mutual", "general", "midsize", "sme"]);
    fireEvent.click(c.querySelector('[data-testid="bo-id-kind-sme"]') as HTMLElement);
    expect(set).toHaveBeenLastCalledWith({ boIdentity: { ...EMPTY_BO_IDENTITY, beneficiaryKind: "sme" } });
  });
});

describe("서식 화면 — 인적사항 칸", () => {
  it("I-5 본표 — 직접 입력: ②③ 입력값 · ⑥⑦ 증여자 · ⑨⑩ · ⑪ ○ 한 곳 · ⑫", () => {
    const c = sec(BASE, ID);
    expect(text(c, "bo104-id-②")).toBe("직접입력김");
    expect(text(c, "bo104-id-③")).toBe("800101-1234567");
    expect(text(c, "bo104-id-⑥")).toBe("㈜제공 외 1");
    expect(text(c, "bo104-id-⑦")).toBe("111-11-11111");
    expect(text(c, "bo104-id-⑨")).toBe("㈜수혜");
    expect(text(c, "bo104-id-⑩")).toBe("222-22-22222");
    expect(text(c, "bo104-id-⑪")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
    expect(text(c, "bo104-id-⑫")).toBe("세무법인 가나");
    expect(text(c, "bo104-id-④")).toBe(""); // 입력하지 않은 칸은 빈칸
  });

  it("I-6 부표3 ①②③ · 부표1 ①②③⑤ — 수혜법인 입력과 같은 값", () => {
    const c = sec({ ...BASE, roster: CASE1 }, ID);
    expect([text(c, "bo104b-1"), text(c, "bo104b-2"), text(c, "bo104b-3")]).toEqual(["㈜수혜", "222-22-22222", "중소"]);
    expect([text(c, "bo101-1"), text(c, "bo101-2"), text(c, "bo101-3"), text(c, "bo101-5")]).toEqual(["㈜수혜", "222-22-22222", "경기 성남시", "중소"]);
    expect([text(c, "bo101-24"), text(c, "bo101-25")]).toEqual(["㈜제공 외 1", "111-11-11111"]);
  });

  it("I-7 명부 모드 — 본표 ②③은 명부의 수증자 행, 부표1 ⑦·⑪ 법인 번호·㉢·⑱, 입력한 doneeName은 무시", () => {
    const c = sec({ ...BASE, roster: CASE1 }, ID);
    expect(text(c, "bo104-id-②")).toBe("김일감");
    expect(text(c, "bo104-id-③")).toBe("800101-1111111");
    expect(c.textContent).not.toContain("직접입력김");
    expect(text(c, "bo101-holder-0-idno")).toBe("800101-1111111"); // 김일감
    expect(text(c, "bo101-holder-1-idno")).toBe(""); // 정배우 — 입력 안 함
    expect(text(c, "bo101-holder-2-idno")).toBe("444-44-44444"); // ㈜반포 사업자등록번호
    expect(text(c, "bo101-ind-0-corp-idno")).toBe("444-44-44444");
    expect(text(c, "bo101-ind-0-idno")).toBe("800101-1111111"); // ⑭ 김일감
    expect(text(c, "bo101-controller-idno")).toBe("800101-1111111");
    expect(text(c, "bo101-person-0-idno")).toBe("800101-1111111");
  });

  it("I-8 인적사항은 계산에 쓰지 않는다 — 있든 없든 세액·비율 칸이 같다", () => {
    const a = sec({ ...BASE, roster: CASE1 }, ID);
    const aHtml = a.querySelector('[data-testid="bo104-main"]')?.querySelectorAll("[data-testid]");
    const nums = (c: HTMLElement) =>
      [...c.querySelectorAll<HTMLElement>("[data-testid]")]
        .filter((e) => /^bo104-\d/.test(e.dataset.testid ?? ""))
        .map((e) => `${e.dataset.testid}=${e.textContent}`);
    expect(aHtml?.length).toBeGreaterThan(0);
    const withId = nums(a);
    cleanup();
    expect(nums(sec({ ...BASE, roster: CASE1 }))).toEqual(withId);
    expect(withId.length).toBeGreaterThan(5);
  });

  it("I-9 identity가 없는 종전 호출(prop 생략)도 그대로 열린다 — 값 칸은 모두 빈칸", () => {
    const c = sec(BASE);
    for (const k of ["②", "③", "⑥", "⑨", "⑫"]) expect(text(c, `bo104-id-${k}`), k).toBe("");
    expect(text(c, "bo104b-1")).toBe("");
  });
});
