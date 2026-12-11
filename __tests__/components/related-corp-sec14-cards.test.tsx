/**
 * §45의3 결과 — ⑱ 분류 표 · ⑭ 전 호 카드 · 고지 3종 (UI 계획서 §6 · T-8).
 * 손으로 만든 result 가 아니라 **실제 엔진 출력**(C-15 손자회사형: 갑→H 50%·을→H 20%, H→C 100%, C→수혜법인 60%)을 렌더한다 —
 * echo 필드명·단위가 어긋나면 이 테스트가 먼저 빨개진다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { RelatedCorpResultSection } from "@/components/calc/results/RelatedCorpResultSection";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

type Row = DeemedFormState["rcIntermediaryCorps"][number];
type Sales = DeemedFormState["rcSalesPartners"][number];
const owner = (individualId: string, ratioPctStr: string) => ({ individualId, ratioPctStr, dividendIncomeStr: "" });
const facts2 = { holdingCompany: true, beneficiaryIsSubOrGrandchild: true, partnerIsOtherSubOrGrandchild: true };

function form(facts: Record<string, boolean> | null): DeemedFormState {
  const rowH = { id: "rowH", corpShareholderId: "rowH", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", upperOnly: true, name: "지주H", owners: [owner("gap", "50"), owner("eul", "20")], corpOwners: [] } as Row;
  const rowC = { id: "rowC", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [], corpOwners: [{ upperRowId: "rowH", ratioPctStr: "100" }] } as Row;
  const b = { id: "B", name: "B법인", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [], ...(facts ? { sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts } } : {}) } as Sales;
  const x = { id: "X", name: "비특수", salesAmountStr: "3000000000", isRelated: false, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;
  return {
    ...INITIAL_DEEMED,
    type: "related_corp",
    giftDate: "2025-12-31",
    rcEnterpriseSize: "small",
    rcTotalSalesStr: "10000000000",
    rcPreTaxAdjOperatingIncomeStr: "2000000000",
    rcTaxableIncomeStr: "2000000000",
    rcCorporateTaxNetStr: "400000000",
    rcShareholders: [
      { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false },
      { id: "eul", name: "을", relation: "relative", directRatioPctStr: "0", isCorporate: false },
      { id: "C", name: "C법인", relation: "other", directRatioPctStr: "60", isCorporate: true },
      { id: "byung", name: "병", relation: "other", directRatioPctStr: "40", isCorporate: false },
    ],
    rcIntermediaryCorps: [rowH, rowC],
    rcSalesPartners: [b, x],
  } as unknown as DeemedFormState;
}

const run = (f: DeemedFormState) => calcDeemedGift(buildDeemedGiftInput(f)!) as DeemedGiftResult;

describe("결과 — 손자회사형 ⑭2호 적용 (C-15)", () => {
  const result = run(form(facts2));
  it("엔진 anchor: 갑 19,200,000 · 을 1,920,000 (⑭2호 적용)", () => {
    expect(result.recipientBreakdown!.map((r) => r.subtotal)).toEqual([19_200_000, 1_920_000]);
  });
  it("⑱ 분류 표: 지주H=⑱1호·C법인=⑱2호, 둘 다 «반영»", () => {
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-sec18-row-0").textContent).toContain("지주H");
    expect(getByTestId("rc-sec18-row-0").textContent).toContain("⑱1호");
    expect(getByTestId("rc-sec18-row-1").textContent).toContain("C법인");
    expect(getByTestId("rc-sec18-row-1").textContent).toContain("⑱2호");
    expect(getByTestId("rc-sec18-counted-0").textContent).toBe("반영");
    expect(getByTestId("rc-sec18-counted-1").textContent).toBe("반영");
  });
  it("⑭ 카드: 한국어 풀어쓰기 산식 + 수증자별 과세제외매출액 합산 + 해석례 고지", () => {
    const { getByTestId, queryByTestId } = render(<RelatedCorpResultSection result={result} />);
    const item = getByTestId("rc-sec14-item-0-0").textContent!;
    expect(item).toContain("매출처 「B법인」");
    expect(item).toContain("매출액 7,000,000,000원 × 지주회사 「지주H」의 특수관계법인에 대한 주식보유비율 40.00% = 과세제외 2,800,000,000원");
    expect(item).toContain("상증령 §34의3⑭2호");
    expect(getByTestId("rc-sec14-total-0").textContent).toContain("2,800,000,000원");
    expect(getByTestId("rc-sec14-total-1").textContent).toContain("출자관계별 추가 과세제외매출액(§⑭)");
    // 신 결과는 «해석례 미확보» 문구를 만들지 않는다(출자관계별 적용 — 책자 근거). 옛 저장 결과에만 박스가 남는다.
    expect(queryByTestId("rc-sec14-interp-notice")).toBeNull();
    expect(result.sec14Clause24Notice).toContain("경유하는 출자관계에만 적용");
    expect(queryByTestId("rc-sec14-unconfirmed-notice")).toBeNull();
  });
  it("옛 저장 결과(sec14ScopeInterpretationNotice 보유)는 종전 박스를 그대로 렌더한다", () => {
    const old = { ...result, sec14ScopeInterpretationNotice: "…해석례를 확보하지 못했으므로 확인이 필요합니다" };
    const { getByTestId } = render(<RelatedCorpResultSection result={old} />);
    expect(getByTestId("rc-sec14-interp-notice").textContent).toContain("해석례를 확보하지 못했으므로 확인이 필요합니다");
  });
});

describe("결과 — 사실 확인 미완(선언 OFF) = 불성립 + 확인 필요 고지", () => {
  const result = run(form({ ...facts2, holdingCompany: false }));
  it("가산 없이 계산되고(합 70,400,000) 미확인 고지·미적용 목록이 뜬다", () => {
    expect(result.recipientBreakdown!.reduce((s, r) => s + r.subtotal, 0)).toBe(70_400_000);
    const { getByTestId, queryByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-sec14-unconfirmed-notice")).toBeTruthy();
    // 「요건 미확인」은 별도 박스가 아니라 ⑭ 카드의 호별 «미적용» 줄과 위 고지로 표시된다
    expect(queryByTestId("rc-sec14-group-not-applied")).toBeNull();
    expect(getByTestId("rc-sec14-skip-0-0-2").textContent).toContain("⑭2호 미적용");
    expect(queryByTestId("rc-sec14-interp-notice")).toBeNull();
  });
});

describe("결과 — 옛 저장 결과(echo 없음)·옛 notice 호환", () => {
  it("sec18Classification·sec14Items 가 없으면 새 카드를 그리지 않고 옛 sec18ScopeNotice 는 그대로 렌더한다", () => {
    const base = run(form(null));
    const legacy = { ...base, sec18Classification: undefined, sec18ScopeNotice: "옛 고지 문구", recipientBreakdown: base.recipientBreakdown!.map((r) => ({ ...r, sec14Items: undefined })) } as DeemedGiftResult;
    const { queryByTestId, getByTestId } = render(<RelatedCorpResultSection result={legacy} />);
    expect(queryByTestId("rc-sec18-classification")).toBeNull();
    expect(queryByTestId("rc-sec14-detail")).toBeNull();
    expect(getByTestId("rc-sec18-scope-notice").textContent).toBe("옛 고지 문구");
  });
});

describe("결과 — 입력했으나 적용하지 못한 ⑭2·4호 목록", () => {
  it("엔진 echo 의 text 를 그대로 한 줄씩 보인다(표시명만)", () => {
    const base = run(form(facts2));
    const result = {
      ...base,
      sec14GroupNotApplied: [
        { partnerName: "B법인", clause: 2, viaCorpName: "지주H", recipientName: "병", reason: "recipient_not_through_via", text: "⑭2호는 수증자 「병」이 지주회사 「지주H」를 통한 출자관계가 없어 적용하지 않았습니다" },
      ],
    } as DeemedGiftResult;
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    expect(getByTestId("rc-sec14-not-applied-0").textContent).toContain("수증자 「병」이 지주회사 「지주H」를 통한 출자관계가 없어");
  });
});

describe("결과 — ⑱ 분류 표의 「제외」(해당 없음) 행 (T-8)", () => {
  /** 갑 직접 15%, Z법인(갑 20% → ⑱1호 아님·개재 아님)이 수혜법인 60% 보유 — 간접분은 간접보유비율에서 빠진다 */
  const zForm = (): DeemedFormState => {
    const rowZ = { id: "rowZ", corpShareholderId: "Z", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [owner("gap", "20")], corpOwners: [] } as Row;
    const b = { id: "B", name: "B법인", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;
    const x = { id: "X", name: "비특수", salesAmountStr: "3000000000", isRelated: false, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;
    return {
      ...form(null),
      rcShareholders: [
        { id: "gap", name: "갑", relation: "self", directRatioPctStr: "15", isCorporate: false },
        { id: "Z", name: "Z법인", relation: "other", directRatioPctStr: "60", isCorporate: true },
        { id: "byung", name: "병", relation: "other", directRatioPctStr: "25", isCorporate: false },
      ],
      rcIntermediaryCorps: [rowZ],
      rcSalesPartners: [b, x],
    } as unknown as DeemedFormState;
  };

  it("분류 표에 「해당 없음」·「제외」(rose)와 제외 사유가 보이고, 엔진 값은 직접 5%분 16,000,000이다", () => {
    const result = run(zForm());
    expect(result.recipientBreakdown!.map((r) => r.subtotal)).toEqual([16_000_000]);
    const { getByTestId } = render(<RelatedCorpResultSection result={result} />);
    const row = getByTestId("rc-sec18-row-0").textContent!;
    expect(row).toContain("Z법인");
    expect(row).toContain("해당 없음");
    expect(row).toContain("간접보유비율에서 제외했습니다");
    expect(getByTestId("rc-sec18-counted-0").textContent).toBe("제외");
    expect(getByTestId("rc-sec18-counted-0").className).toContain("rose");
  });
});
