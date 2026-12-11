/**
 * §45의3 입력 폼 — 외국인투자기업 토글(섹션 1) · ⑭ 박스 게이트(⑩3호 잔여) · 안내 문구 (UI 계획서 T-g2·T-f1·T-h1).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { RelatedCorpFields } from "@/components/calc/deemed-gift/related-corp-form";
import { INITIAL_DEEMED, makeRcSalesRow, makeRcShareholderRow, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { isRcSec14Visible } from "@/lib/calc/gift-deemed-rc-graph-gate";

afterEach(cleanup);

const salesRow = (over: Partial<ReturnType<typeof makeRcSalesRow>>) => ({
  ...makeRcSalesRow("s1"),
  name: "특관",
  salesAmountStr: "1000000000",
  isRelated: true,
  ...over,
});
const formWith = (row: ReturnType<typeof makeRcSalesRow>, over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "related_corp",
  giftDate: "2025-12-31",
  rcShareholders: [{ ...makeRcShareholderRow("sh1"), name: "갑", relation: "self", directRatioPctStr: "100" }],
  rcSalesPartners: [row],
  ...over,
});

describe("T-f1 외국법인·외국인투자기업 토글 (섹션 1 맨 위)", () => {
  it("OFF 기본 → 켜면 set({ rcBeneficiaryForeign: true }) · 켜져 있으면 안내가 보인다", () => {
    const set = vi.fn();
    const { getByTestId, queryByTestId, rerender } = render(<RelatedCorpFields form={formWith(salesRow({}))} set={set} />);
    expect(queryByTestId("rc-foreign-on-note")).toBeNull();
    const toggle = getByTestId("rc-foreign-excluded");
    fireEvent.click(toggle.querySelector("button, input, [role=switch]") ?? toggle);
    expect(set).toHaveBeenCalledWith({ rcBeneficiaryForeign: true });
    rerender(<RelatedCorpFields form={formWith(salesRow({}), { rcBeneficiaryForeign: true })} set={set} />);
    expect(getByTestId("rc-foreign-on-note").textContent).toContain("종전대로 검증");
  });

  it("외국법인 30% 판정 시점 안내는 사업연도 종료일로 갈린다(3밴드 — 엔진 헬퍼 그대로)", () => {
    const at = (d: string) => render(<RelatedCorpFields form={formWith(salesRow({}), { giftDate: d })} set={() => {}} />);
    let r = at("2018-12-31");
    expect(r.getByTestId("rc-foreign-band-note").textContent).toContain("직접 소유만");
    r.unmount();
    r = at("2019-06-30");
    expect(r.getByTestId("rc-foreign-band-note").textContent).toContain("확인 필요");
    r.unmount();
    r = at("2025-12-31");
    expect(r.getByTestId("rc-foreign-band-note").textContent).toContain("간접 소유를 포함");
  });

  it("④ 전송: OFF는 키 없음 · ON이면 beneficiaryForeignExcluded: true (구 입력 byte 동일)", () => {
    const base = formWith(salesRow({}), { rcEnterpriseSize: "small", rcTotalSalesStr: "1000000000", rcTaxableIncomeStr: "1", rcPreTaxAdjOperatingIncomeStr: "1" });
    const off = buildDeemedGiftInput(base) as unknown as Record<string, unknown>;
    expect("beneficiaryForeignExcluded" in off).toBe(false);
    const on = buildDeemedGiftInput({ ...base, rcBeneficiaryForeign: true }) as unknown as Record<string, unknown>;
    expect(on.beneficiaryForeignExcluded).toBe(true);
  });
});

describe("T-g2 ⑭ 박스 게이트 — 특수관계 && (⑩ 없음 | 전부 ⑩3호)", () => {
  const boxOpen = (row: ReturnType<typeof makeRcSalesRow>) => {
    const r = render(<RelatedCorpFields form={formWith(row)} set={() => {}} />);
    const open = r.queryByLabelText("매출처 1 간접출자법인") !== null;
    r.unmount();
    return open;
  };
  it("⑩ 없음·⑩3호만 → 열림 / ⑩ 전액 호·⑩3호+전액 호·비특수 → 닫힘 (화면 술어 = ④·⑧ 술어)", () => {
    const cases: [string[], boolean, boolean][] = [
      [[], true, true],
      [["sec10_3"], true, true],
      [["sec10_1"], true, false],
      [["sec10_3", "sec10_5"], true, false],
      [[], false, false],
    ];
    for (const [types, related, expected] of cases) {
      const row = salesRow({ exclusionTypes: types as never, isRelated: related, beneficiaryStakePctStr: "30" });
      expect(isRcSec14Visible(row)).toBe(expected);
      expect(boxOpen(row)).toBe(expected);
    }
  });
  it("⑩3호면 «잔여 매출액에 ⑭ 적용» 안내(재산세제과-228)와 ⑩2·3호 합산 안내가 보인다", () => {
    const row = salesRow({ exclusionTypes: ["sec10_3"], beneficiaryStakePctStr: "30" });
    const { getByTestId } = render(<RelatedCorpFields form={formWith(row)} set={() => {}} />);
    expect(getByTestId("rc-sec14-remainder-note-0").textContent).toContain("재산세제과-228");
    expect(getByTestId("rc-sec14-remainder-note-0").textContent).toContain("상속증여세과-517");
    expect(getByTestId("rc-sec10-holding-note-0").textContent).toContain("재산세제과-4");
  });
  it("⑩ 전액 호를 고르면 «일부만 해당하면 행을 나눠 입력» 안내(법령해석과-3220) — ⑭ 박스가 열린 행·비특수에는 없다", () => {
    const at = (row: ReturnType<typeof makeRcSalesRow>) => {
      const r = render(<RelatedCorpFields form={formWith(row)} set={() => {}} />);
      const t = r.queryByTestId("rc-sec10-split-note-0")?.textContent ?? null;
      r.unmount();
      return t;
    };
    expect(at(salesRow({ exclusionTypes: ["sec10_5"] }))).toContain("법령해석과-3220");
    expect(at(salesRow({ exclusionTypes: ["sec10_3", "sec10_5"], beneficiaryStakePctStr: "30" }))).toContain("행 두 개로 나눠");
    expect(at(salesRow({ exclusionTypes: [] }))).toBeNull();
    expect(at(salesRow({ exclusionTypes: ["sec10_3"], beneficiaryStakePctStr: "30" }))).toBeNull();
    expect(at(salesRow({ exclusionTypes: [], isRelated: false }))).toBeNull();
  });
  it("T-g3 stale: ⑩3호 + ⑭ 값 → 전액 호로 바꾸면 ④ body에서 ⑭ 키가 빠지고 ⑩3호로 돌리면 다시 실린다", () => {
    const common = { rulingStakes: [{ shareholderId: "sh1", ratioPctStr: "40" }] };
    const mk = (types: string[]) =>
      buildDeemedGiftInput(
        formWith(salesRow({ ...common, exclusionTypes: types as never, beneficiaryStakePctStr: "30" }), {
          rcEnterpriseSize: "large", rcTotalSalesStr: "1000000000",
        }),
      ) as unknown as { salesPartners: { rulingShareholderStakes?: unknown }[] };
    expect(mk(["sec10_3"]).salesPartners[0].rulingShareholderStakes).toBeTruthy();
    expect(mk(["sec10_1"]).salesPartners[0].rulingShareholderStakes).toBeUndefined();
    expect(mk(["sec10_3"]).salesPartners[0].rulingShareholderStakes).toBeTruthy();
  });
});

describe("안내 문구 — 근거 표기", () => {
  it("직접지분(자기주식 제외)·특수관계(사업연도 중 성립) hint · 중소·중견 정의 카드", () => {
    const { container, getByText } = render(<RelatedCorpFields form={formWith(salesRow({}))} set={() => {}} />);
    const text = container.textContent ?? "";
    expect(text).toContain("자기주식·자기출자지분을 뺀 수로 보유 주식수를 나눈 비율");
    expect(text).toContain("서면법규과-1487");
    expect(getByText(/중소·중견기업 판정 기준/)).toBeTruthy();
    expect(text).toContain("공시대상기업집단에");
  });
  it("⑭ 보유비율 hint: 2·3호는 재산세제과-4, «해석례를 확보하지 못했습니다»는 없다", () => {
    const { container } = render(<RelatedCorpFields form={formWith(salesRow({ sec14n2: { viaRowId: "x", stakePctStr: "", facts: {} } as never }), {
      rcShareholders: [{ ...makeRcShareholderRow("c1"), isCorporate: true }, { ...makeRcShareholderRow("sh1"), name: "갑", directRatioPctStr: "10" }],
      rcIntermediaryCorps: [{ id: "x", corpShareholderId: "c1", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", owners: [] }],
    })} set={() => {}} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("해석례는 확보하지 못했습니다");
    expect(text).toContain("지배주주등의 이 법인에 대한 보유비율은 직접보유비율과 간접보유비율의 합계입니다");
  });
});
