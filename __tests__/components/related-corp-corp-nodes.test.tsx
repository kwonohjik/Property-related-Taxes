/**
 * §45의3 섹션 3 다층 노드 편집기 + ⑭2호·4호 블록 — 렌더·상호작용 anchor (UI 계획서 §9.1 T-1~T-7).
 * 실제 계산기처럼 `useState` 하니스로 patch 를 적용해 «삭제 → 참조 정리»를 화면에서 확인한다.
 */
import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent, within } from "@testing-library/react";
import { RelatedCorpFields } from "@/components/calc/deemed-gift/related-corp-form";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { RC_NODE_ADD_LIMIT } from "@/components/calc/deemed-gift/related-corp-node-ops";

afterEach(cleanup);

type Row = DeemedFormState["rcIntermediaryCorps"][number];
type Sales = DeemedFormState["rcSalesPartners"][number];

const owner = (individualId: string, ratioPctStr: string) => ({ individualId, ratioPctStr, dividendIncomeStr: "" });
const rowH = (): Row =>
  ({ id: "rowH", corpShareholderId: "rowH", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", upperOnly: true, name: "지주H", owners: [owner("gap", "50")], corpOwners: [] }) as Row;
const rowC = (): Row =>
  ({ id: "rowC", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [], corpOwners: [{ upperRowId: "rowH", ratioPctStr: "100" }] }) as Row;
const salesB = (extra: Partial<Sales> = {}): Sales =>
  ({ id: "B", name: "B", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [], ...extra }) as Sales;

const baseForm = (over: Partial<DeemedFormState> = {}): DeemedFormState =>
  ({
    ...INITIAL_DEEMED,
    type: "related_corp",
    giftDate: "2025-12-31",
    rcEnterpriseSize: "small",
    rcShareholders: [
      { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false, dividendFromBeneficiaryStr: "" },
      { id: "C", name: "C법인", relation: "other", directRatioPctStr: "60", isCorporate: true, dividendFromBeneficiaryStr: "" },
      { id: "byung", name: "병", relation: "other", directRatioPctStr: "40", isCorporate: false, dividendFromBeneficiaryStr: "" },
    ],
    rcIntermediaryCorps: [rowH(), rowC()],
    rcSalesPartners: [salesB()],
    ...over,
  }) as unknown as DeemedFormState;

/** 계산기와 같은 방식(shallow merge)으로 patch 를 적용하는 하니스 */
function Harness({ initial, probe }: { initial: DeemedFormState; probe?: (f: DeemedFormState) => void }) {
  const [form, setForm] = useState(initial);
  probe?.(form);
  return <RelatedCorpFields form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} />;
}

describe("섹션 3 — 두 종류 노드·개인/법인 보유자 구분 (T-3)", () => {
  it("직접 주주 노드와 상위 전용 노드가 배지로 구분되고, 상위 전용은 이름 칸만 있고 직접지분 칸이 없다", () => {
    const { getByTestId, getByLabelText } = render(<Harness initial={baseForm()} />);
    expect(getByTestId("rc-int-kind-0").textContent).toBe("상위 전용 법인");
    expect(getByTestId("rc-int-kind-1").textContent).toBe("수혜법인 직접 주주");
    const upper = getByTestId("rc-int-row-0");
    expect(within(upper).getByLabelText("간접출자법인 1 법인 이름")).toBeTruthy();
    expect(within(upper).queryByPlaceholderText("수혜법인 지분율")).toBeNull();
    expect(within(getByTestId("rc-int-row-1")).getByPlaceholderText("수혜법인 지분율")).toBeTruthy();
    // 개인 보유자 / 상위 법인 보유자 소제목이 분리된다
    expect(upper.textContent).toContain("개인 보유자 (개인 → 이 법인)");
    expect(upper.textContent).toContain("상위 법인 보유자 (법인 → 이 법인)");
    expect(getByLabelText("간접출자법인 2 상위 법인 1")).toBeTruthy();
  });

  it("법인주주가 하나도 없으면 섹션 3 전체가 없다(렌더 게이트 = ④·⑧ 게이트)", () => {
    const f = baseForm({ rcShareholders: baseForm().rcShareholders.map((s) => ({ ...s, isCorporate: false })) });
    const { queryByTestId, queryByText } = render(<Harness initial={f} />);
    expect(queryByTestId("rc-add-upper-corp")).toBeNull();
    expect(queryByText(/간접출자법인 \(법인주주·상위 법인/)).toBeNull();
  });

  it("「+ 상위 법인 추가」는 상위 전용 행을 만들고 corpShareholderId = 행 id 로 둔다", () => {
    let latest!: DeemedFormState;
    const { getByTestId } = render(<Harness initial={baseForm({ rcIntermediaryCorps: [] })} probe={(f) => (latest = f)} />);
    fireEvent.click(getByTestId("rc-add-upper-corp"));
    const added = latest.rcIntermediaryCorps[0];
    expect(added.upperOnly).toBe(true);
    expect(added.corpShareholderId).toBe(added.id);
    expect(added.stakeInBeneficiaryPctStr).toBe("");
    fireEvent.click(getByTestId("rc-add-intermediary"));
    expect(latest.rcIntermediaryCorps[1].upperOnly).toBeUndefined();
    expect(latest.rcIntermediaryCorps[1].corpShareholderId).toBe("");
  });

  it("상위 법인 보유자 select 후보에서 자기·후손은 빠진다(UI로 순환 불가)", () => {
    const { getByLabelText } = render(<Harness initial={baseForm()} />);
    // H(1번째) 에 보유자 추가 → 후보에는 H 자신도, H가 보유한 C 도 없다
    fireEvent.click(document.querySelector('[data-testid="rc-int-corp-owner-add-0"]')!);
    const sel = getByLabelText("간접출자법인 1 상위 법인 1") as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["-- 상위 법인 선택 --"]);
    // C(2번째) 의 기존 보유자 select 에는 H 가 있다
    const selC = getByLabelText("간접출자법인 2 상위 법인 1") as HTMLSelectElement;
    expect([...selC.options].map((o) => o.textContent)).toContain("지주H");
  });

  it("보유자 합계 배지는 100% 초과 시 rose, 비차단 표시", () => {
    const f = baseForm();
    f.rcIntermediaryCorps[1] = { ...rowC(), owners: [owner("gap", "30")], corpOwners: [{ upperRowId: "rowH", ratioPctStr: "80" }] };
    const { getByTestId } = render(<Harness initial={f} />);
    const badge = getByTestId("rc-int-holder-sum-1");
    expect(badge.textContent).toContain("110.00%");
    expect(badge.className).toContain("text-rose-700");
    expect(getByTestId("rc-int-holder-sum-0").className).not.toContain("text-rose-700");
  });
});

describe("노드 삭제 — 참조 정리가 한 번의 patch (T-4 화면판)", () => {
  it("H 삭제 → C의 상위 법인 보유자 행이 사라지고 매출처 ⑭2호 via 가 «해당 없음»으로 복귀", () => {
    let latest!: DeemedFormState;
    const f = baseForm({
      rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: { holdingCompany: true } } })],
    });
    const { getByLabelText, queryByLabelText } = render(<Harness initial={f} probe={(x) => (latest = x)} />);
    expect((getByLabelText("매출처 1 ⑭2호 지주회사") as HTMLSelectElement).value).toBe("rowH");
    fireEvent.click(getByLabelText("간접출자법인 1 삭제"));
    expect(latest.rcIntermediaryCorps.map((r) => r.id)).toEqual(["rowC"]);
    expect(latest.rcIntermediaryCorps[0].corpOwners).toEqual([]);
    expect(latest.rcSalesPartners[0].sec14n2).toBeUndefined();
    expect(queryByLabelText("간접출자법인 1 상위 법인 1")).toBeNull();
    expect((getByLabelText("매출처 1 ⑭2호 지주회사") as HTMLSelectElement).value).toBe("");
  });

  it("법인주주 유형을 바꿔 다른 법인주주가 남으면 상위 전용 노드 H 는 보존된다", () => {
    let latest!: DeemedFormState;
    const f = baseForm();
    f.rcShareholders = [
      ...f.rcShareholders,
      { id: "X", name: "X법인", relation: "other", directRatioPctStr: "0", isCorporate: true, dividendFromBeneficiaryStr: "" } as DeemedFormState["rcShareholders"][number],
    ];
    const { getByLabelText } = render(<Harness initial={f} probe={(x) => (latest = x)} />);
    fireEvent.change(getByLabelText("주주 2 유형"), { target: { value: "person" } }); // C법인 → 개인
    expect(latest.rcIntermediaryCorps.map((r) => r.id)).toEqual(["rowH"]);
  });
});

describe("⑭ 박스 — 2호·4호 (T-1·T-5·T-6)", () => {
  it("특수관계 + ⑩ 미선택에서만 렌더, ⑩ 호를 고르면 사라진다", () => {
    const f1 = baseForm();
    const { queryByTestId, rerender } = render(<RelatedCorpFields form={f1} set={() => {}} />);
    expect(queryByTestId("rc-s14n2-0")).not.toBeNull();
    expect(queryByTestId("rc-s14n4-0")).not.toBeNull();
    rerender(<RelatedCorpFields form={baseForm({ rcSalesPartners: [salesB({ exclusionTypes: ["sec10_5"] })] })} set={() => {}} />);
    expect(queryByTestId("rc-s14n2-0")).toBeNull();
    rerender(<RelatedCorpFields form={baseForm({ rcSalesPartners: [salesB({ isRelated: false })] })} set={() => {}} />);
    expect(queryByTestId("rc-s14n4-0")).toBeNull();
  });

  it("법인주주가 없어 섹션 3이 닫혀 있으면 2·4호 블록도 없다(via 를 고를 노드가 없다)", () => {
    const f = baseForm({ rcShareholders: baseForm().rcShareholders.map((s) => ({ ...s, isCorporate: false })), rcIntermediaryCorps: [] });
    const { queryByTestId } = render(<RelatedCorpFields form={f} set={() => {}} />);
    expect(queryByTestId("rc-s14n2-0")).toBeNull();
    expect(queryByTestId("rc-s14n4-0")).toBeNull();
  });

  it("via select 후보 = 완성된 노드 전부(상위 전용 포함), 표시명이 이름이다", () => {
    const { getByLabelText } = render(<Harness initial={baseForm()} />);
    const sel = getByLabelText("매출처 1 ⑭2호 지주회사") as HTMLSelectElement;
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual([
      ["", "-- 해당 없음 --"],
      ["rowH", "지주H"],
      ["rowC", "C법인"],
    ]);
    // ⑭1호 select 도 상위 전용 노드를 고를 수 있다(값은 corpShareholderId)
    const s1 = getByLabelText("매출처 1 간접출자법인") as HTMLSelectElement;
    expect([...s1.options].map((o) => o.value)).toEqual(["", "rowH", "C"]);
  });

  it("법인 선택 → 보유비율·사실 확인 칸이 펼쳐지고, 선언은 OFF 로 시작(ToggleCard 는 OFF 에도 violet 배경)", () => {
    let latest!: DeemedFormState;
    const { getByLabelText, getByTestId, queryByTestId } = render(<Harness initial={baseForm()} probe={(x) => (latest = x)} />);
    expect(queryByTestId("rc-s14n2-stake-0")).toBeNull();
    fireEvent.change(getByLabelText("매출처 1 ⑭2호 지주회사"), { target: { value: "rowH" } });
    expect(latest.rcSalesPartners[0].sec14n2).toEqual({ viaRowId: "rowH", stakePctStr: "", facts: {} });
    expect(getByTestId("rc-s14n2-stake-0")).toBeTruthy();
    const toggle = getByTestId("rc-s14n2-fact-0-holdingCompany");
    expect(toggle.className).toContain("violet");
    expect(toggle.getAttribute("data-checked")).toBeNull();
    fireEvent.click(within(toggle).getByRole("switch"));
    expect(latest.rcSalesPartners[0].sec14n2?.facts).toEqual({ holdingCompany: true });
    // 해당 없음으로 되돌리면 키째 사라진다
    fireEvent.change(getByLabelText("매출처 1 ⑭2호 지주회사"), { target: { value: "" } });
    expect(latest.rcSalesPartners[0]).not.toHaveProperty("sec14n2");
  });

  it("4호 사실 확인은 자법인 관계 + 가·나·다목 4칸이고, 가목 설명은 조문 표현이다", () => {
    const f = baseForm({ rcSalesPartners: [salesB({ sec14n4: { viaRowId: "rowH", stakePctStr: "50", facts: {} } })] });
    const { getByTestId } = render(<Harness initial={f} />);
    for (const k of ["childCorpRelation", "noRulingHolding", "noCrossHolding", "noInterveningHolding"])
      expect(getByTestId(`rc-s14n4-fact-0-${k}`)).toBeTruthy();
    expect(getByTestId("rc-s14n4-fact-0-noRulingHolding").textContent).toContain(
      "지배주주등 및 지배주주의 특수관계인(그 간접출자법인은 제외한다)이 수혜법인 및 특수관계법인의 주식등을 보유하지 않을 것",
    );
  });

  it("비특수관계로 되돌리면 sec14n2·sec14n4 도 키째 지워진다(UX-0 확장)", () => {
    let latest!: DeemedFormState;
    const f = baseForm({
      rcSalesPartners: [
        salesB({
          sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: {} },
          sec14n4: { viaRowId: "rowC", stakePctStr: "20", facts: {} },
        }),
      ],
    });
    const { getByLabelText } = render(<Harness initial={f} probe={(x) => (latest = x)} />);
    fireEvent.change(getByLabelText("매출처 1 특수관계"), { target: { value: "n" } });
    expect(latest.rcSalesPartners[0]).not.toHaveProperty("sec14n2");
    expect(latest.rcSalesPartners[0]).not.toHaveProperty("sec14n4");
    expect(latest.rcSalesPartners[0].isRelated).toBe(false);
  });
});

describe("구 이력 호환 (T-7) — 신규 키가 없는 폼", () => {
  it("corpOwners·upperOnly·name·sec14n2/n4 가 없는 구 행으로도 렌더되고 ④ 출력에 신규 키가 없다", () => {
    const legacy = baseForm({
      rcIntermediaryCorps: [
        { id: "r1", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [owner("gap", "40")] } as Row,
      ],
      rcSalesPartners: [
        { id: "B", name: "B", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales,
      ],
    });
    const { getByTestId, getByLabelText } = render(<RelatedCorpFields form={legacy} set={() => {}} />);
    expect(getByTestId("rc-int-kind-0").textContent).toBe("수혜법인 직접 주주");
    expect(getByTestId("rc-int-holder-sum-0").textContent).toContain("40.00%");
    expect((getByLabelText("매출처 1 ⑭2호 지주회사") as HTMLSelectElement).value).toBe("");
    const wire = JSON.parse(JSON.stringify(buildDeemedGiftInput(legacy))) as {
      intermediaryCorps: Record<string, unknown>[];
      salesPartners: Record<string, unknown>[];
    };
    expect(Object.keys(wire.intermediaryCorps[0]).sort()).toEqual(["corpShareholderId", "owners", "stakeInBeneficiary"]);
    expect(wire.salesPartners[0]).not.toHaveProperty("sec14n2");
    expect(wire.salesPartners[0]).not.toHaveProperty("sec14n4");
  });
});

describe("노드 상한 — 20개에서 추가 버튼 비활성 + 사유 (UI 계획 §3.2 · 엔진 G-7)", () => {
  const upperRows = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({ id: `u${i}`, corpShareholderId: `u${i}`, stakeInBeneficiaryPctStr: "", distributableProfitStr: "", upperOnly: true, name: `U${i}`, owners: [owner("gap", "10")], corpOwners: [] }) as Row);

  it(`노드 ${RC_NODE_ADD_LIMIT}개면 「+ 간접출자법인 추가」·「+ 상위 법인 추가」가 모두 비활성이고 한도 문구가 뜬다`, () => {
    const { getByTestId, container } = render(<Harness initial={baseForm({ rcIntermediaryCorps: upperRows(RC_NODE_ADD_LIMIT) })} />);
    expect((getByTestId("rc-add-intermediary") as HTMLButtonElement).disabled).toBe(true);
    expect((getByTestId("rc-add-upper-corp") as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain(`간접출자법인은 ${RC_NODE_ADD_LIMIT}개까지 입력할 수 있습니다`);
  });

  it(`긍정 짝 — ${RC_NODE_ADD_LIMIT - 1}개면 활성이고 한도 문구가 없다`, () => {
    const { getByTestId, container } = render(<Harness initial={baseForm({ rcIntermediaryCorps: upperRows(RC_NODE_ADD_LIMIT - 1) })} />);
    expect((getByTestId("rc-add-intermediary") as HTMLButtonElement).disabled).toBe(false);
    expect((getByTestId("rc-add-upper-corp") as HTMLButtonElement).disabled).toBe(false);
    expect(container.textContent).not.toContain("개까지 입력할 수 있습니다");
  });
});
