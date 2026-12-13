/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 PR-4 화면 층 — 표시 전용 입력 카드(`RelatedCorpIdentityFields`)와 순수 연산(고아 키 정리).
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §2 Q-9·11·12·13 · 부록 A §A-1~A-6 (c) 칸 · PR-4 lib 결과 노트.
 *
 * 불변
 *  - 이 입력은 전부 **계산에 쓰지 않는다** — 채워도 `buildDeemedGiftInput` 결과(요청 본문)가 같다.
 *  - 키 = 엔진 입력 행 `id`(`parties[주주 id]`·`partners[매출처 id]`) — 입력 순서(인덱스)가 아니다. 화면에는 id가 보이지 않는다.
 *  - 행을 지우면 그 행의 `parties`·`partners` 키도 같은 patch에서 정리된다(`applyDeemedPatch` — onChange 경로, effect 아님).
 *  - 서식 입력은 접힘 섹션이고, 비워도 계산·결과는 그대로이며 서식 칸만 빈칸이라는 안내가 접혀 있을 때도 보인다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { useEffect, useState } from "react";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";
import { RelatedCorpIdentityFields } from "@/components/calc/deemed-gift/related-corp-identity-fields";
import { applyDeemedPatch, pruneRcIdentity } from "@/components/calc/deemed-gift/related-corp-identity-ops";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { makeRcSalesRow, makeRcShareholderRow, makeRcUpperCorpRow } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { EMPTY_RC_IDENTITY, RC_LARGE_CORP_KIND_OPTIONS, RC_SPECIAL_RELATION_OPTIONS, rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";

afterEach(cleanup);

const sh = (id: string, name: string, relation: string, corp = false) => ({ ...makeRcShareholderRow(id), name, relation, isCorporate: corp, directRatioPctStr: "30" });
const sale = (id: string, name: string, related: boolean) => ({ ...makeRcSalesRow(id), name, isRelated: related, salesAmountStr: "1000" });
const FORM = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "related_corp",
  rcEnterpriseSize: "small",
  rcShareholders: [sh("sh-kim", "김일감", "self"), sh("sh-pk", "박기타", "other"), sh("sh-gn", "㈜강남", "other", true)],
  rcSalesPartners: [sale("sp-a", "㈜강남매출", true), sale("sp-b", "㈜강북매출", false)],
  ...over,
});

/** 실제 상태 + `applyDeemedPatch`(계산기 `set`과 같은 병합)로 도는 하니스 — 입력 → 폼 상태를 본다 */
function Harness({ initial, onForm }: { initial: DeemedFormState; onForm: (f: DeemedFormState) => void }) {
  const [form, setForm] = useState(initial);
  useEffect(() => onForm(form), [form, onForm]);
  return <RelatedCorpIdentityFields form={form} set={(p) => setForm((prev) => applyDeemedPatch(prev, p))} sectionNum={5} />;
}
function mount(over: Partial<DeemedFormState> = {}, open = true) {
  const sink = { form: FORM(over) };
  const r = render(<Harness initial={sink.form} onForm={(f) => { sink.form = f; }} />);
  if (open) fireEvent.click(r.container.querySelector('[data-testid="rc-id-toggle"]') as HTMLElement);
  return { ...r, sink };
}
const q = <T extends HTMLElement = HTMLInputElement>(c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`) as T | null;
const type = (c: HTMLElement, id: string, value: string) => {
  const el = q(c, id);
  expect(el, id).toBeTruthy();
  fireEvent.change(el as HTMLInputElement, { target: { value } });
};

describe("RIF-1 접힘 섹션 — 기본 접힘, 안내는 접혀도 보인다", () => {
  it("접힌 상태에서도 「비워도 계산·결과는 그대로 · 서식 칸만 빈칸」 안내가 보이고 입력 칸은 없다", () => {
    const { container: c } = mount({}, false);
    expect(c.querySelector('[data-testid="rc-id-notice"]')?.textContent).toContain("비워도");
    expect(c.querySelector('[data-testid="rc-id-notice"]')?.textContent).toContain("빈칸");
    expect(c.querySelector('[data-testid="rc-id-notice"]')?.textContent).toContain("증여세 계산 요청에는 실리지 않습니다");
    expect(q(c, "rc-id-beneficiary-name")).toBeNull();
    expect(q(c, "rc-id-sh-0-idno")).toBeNull();
  });
  it("펼치면 입력 칸이 나오고, 다시 누르면 접힌다", () => {
    const { container: c } = mount({}, true);
    expect(q(c, "rc-id-beneficiary-name")).toBeTruthy();
    fireEvent.click(q(c, "rc-id-toggle") as HTMLElement);
    expect(q(c, "rc-id-beneficiary-name")).toBeNull();
  });
});

describe("RIF-2 수혜법인 · 세무대리인 · 개시일 — 수혜법인 단위(단일) 값", () => {
  it("법인명·사업자번호·소재지·세무대리인 5칸이 rcIdentity에 실린다(다른 칸을 지우지 않는다)", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-beneficiary-name", "㈜서울");
    type(c, "rc-id-beneficiary-bizno", "111-11-11111");
    type(c, "rc-id-beneficiary-address", "서울 중구");
    type(c, "rc-id-agent-name", "세무법인 가나");
    type(c, "rc-id-agent-bizno", "222-22-22222");
    type(c, "rc-id-agent-mgmtno", "M-1");
    type(c, "rc-id-agent-birth", "1970-01-01");
    type(c, "rc-id-agent-phone", "02-000-0000");
    expect(sink.form.rcIdentity).toMatchObject({
      beneficiaryName: "㈜서울",
      beneficiaryBizNo: "111-11-11111",
      beneficiaryAddress: "서울 중구",
      agentName: "세무법인 가나",
      agentBizNo: "222-22-22222",
      agentMgmtNo: "M-1",
      agentBirthDate: "1970-01-01",
      agentPhone: "02-000-0000",
    });
  });

  it("④ 사업연도 개시일 — DateInput으로 입력하면 YYYY-MM-DD, 지우면 빈 값(종료일로 되메우지 않는다)", () => {
    const { container: c, sink } = mount({ giftDate: "2025-12-31" });
    const start = c.querySelector('[data-testid="rc-id-fiscal-start"]') as HTMLElement;
    expect(start).toBeTruthy();
    const y = start.querySelector('input[aria-label="연도"]') as HTMLInputElement;
    const m = start.querySelector('input[aria-label="월"]') as HTMLInputElement;
    const d = start.querySelector('input[aria-label="일"]') as HTMLInputElement;
    fireEvent.change(y, { target: { value: "2025" } });
    fireEvent.change(m, { target: { value: "01" } });
    fireEvent.change(d, { target: { value: "01" } });
    expect(sink.form.rcIdentity.fiscalYearStart).toBe("2025-01-01");
    fireEvent.change(y, { target: { value: "" } });
    fireEvent.change(m, { target: { value: "" } });
    fireEvent.change(d, { target: { value: "" } });
    expect(sink.form.rcIdentity.fiscalYearStart).toBe("");
  });

  it("개시일을 입력하지 않은 채 증여일(사업연도 종료일)만 있어도 개시일이 채워지지 않는다(되메우기 없음)", () => {
    const { sink } = mount({ giftDate: "2025-12-31" });
    expect(sink.form.rcIdentity.fiscalYearStart).toBe("");
  });
});

describe("RIF-3 본표 ⑪ 법인구분 Q-12 — 일반 규모(large)일 때만 「일반 / 상호」 선택", () => {
  it("small·medium: 선택 칸 없음 + 자동이라는 안내(기업규모 입력에서 자동)", () => {
    for (const size of ["small", "medium"] as const) {
      const { container: c } = mount({ rcEnterpriseSize: size });
      expect(radioValues(c, "rc-id-large-kind")).toEqual([]);
      expect(c.querySelector('[data-testid="rc-id-kind-auto"]')?.textContent).toContain("자동");
      cleanup();
    }
  });
  it("large: 선택지 값 ['', mutual, general] — 비움이 기본이고 자동 「일반」이 아니다", () => {
    const { container: c, sink } = mount({ rcEnterpriseSize: "large" });
    expect(radioValues(c, "rc-id-large-kind")).toEqual(["", ...RC_LARGE_CORP_KIND_OPTIONS.map((o) => o.value)]);
    expect(radioValues(c, "rc-id-large-kind")).toEqual(["", "mutual", "general"]);
    expect(checkedRadioValue(c, "rc-id-large-kind")).toBe("");
    expect(q(c, "rc-id-kind-auto")).toBeNull();
    fireEvent.click(q(c, "rc-id-large-kind-mutual") as HTMLElement);
    expect(sink.form.rcIdentity.largeCorpKind).toBe("mutual");
    fireEvent.click(q(c, "rc-id-large-kind-general") as HTMLElement);
    expect(sink.form.rcIdentity.largeCorpKind).toBe("general");
    fireEvent.click(q(c, "rc-id-large-kind-none") as HTMLElement);
    expect(sink.form.rcIdentity.largeCorpKind).toBe("");
  });
  it("기업규모를 아직 안 골랐으면(빈 값) 선택 칸도 안내도 아닌 「기업규모를 먼저」 안내", () => {
    const { container: c } = mount({ rcEnterpriseSize: "" as never });
    expect(radioValues(c, "rc-id-large-kind")).toEqual([]);
  });
});

describe("RIF-4 주주·법인별 — 키는 행 id, 최대주주등 3택(Q-9)", () => {
  it("개인 주주는 주민등록번호, 법인 주주는 사업자등록번호 라벨 · 입력은 parties[행 id]에 실린다", () => {
    const { container: c, sink } = mount();
    expect(c.textContent).toContain("김일감");
    expect(c.textContent).toContain("주민등록번호");
    expect(c.textContent).toContain("㈜강남");
    expect(c.textContent).toContain("사업자등록번호");
    type(c, "rc-id-sh-0-idno", "800101-1234567");
    type(c, "rc-id-sh-2-idno", "333-33-33333");
    type(c, "rc-id-sh-0-relation", "본인");
    expect(sink.form.rcIdentity.parties["sh-kim"]).toMatchObject({ idNo: "800101-1234567", relationLabel: "본인" });
    expect(sink.form.rcIdentity.parties["sh-gn"]).toMatchObject({ idNo: "333-33-33333" });
    expect(Object.keys(sink.form.rcIdentity.parties).sort()).toEqual(["sh-gn", "sh-kim"]);
  });

  it("키가 인덱스가 아니라 행 id다 — 행 순서를 바꿔도 입력은 그 사람에게 붙어 있다", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-sh-1-idno", "박번호");
    expect(sink.form.rcIdentity.parties["sh-pk"].idNo).toBe("박번호");
    cleanup();
    const reordered = FORM({
      rcShareholders: [sh("sh-pk", "박기타", "other"), sh("sh-kim", "김일감", "self")],
      rcIdentity: { ...EMPTY_RC_IDENTITY, parties: { "sh-pk": { idNo: "박번호", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" } } },
    });
    const { container: c2 } = render(<Harness initial={reordered} onForm={() => {}} />);
    fireEvent.click(q(c2, "rc-id-toggle") as HTMLElement);
    expect(q(c2, "rc-id-sh-0-idno")?.value).toBe("박번호");
    expect(q(c2, "rc-id-sh-1-idno")?.value).toBe("");
  });

  it("㉠ 「최대주주등 포함」 3택 — 값 ['', yes, no] 라벨 예/아니오/미응답, OFF 상태에도 tone 유지", () => {
    const { container: c, sink } = mount();
    expect(radioValues(c, "rc-id-maxholder-0")).toEqual(["", "yes", "no"]);
    expect(checkedRadioValue(c, "rc-id-maxholder-0")).toBe("");
    fireEvent.click(q(c, "rc-id-sh-0-maxholder-yes") as HTMLElement);
    expect(sink.form.rcIdentity.parties["sh-kim"].maxHolder).toBe("yes");
    fireEvent.click(q(c, "rc-id-sh-0-maxholder-no") as HTMLElement);
    expect(sink.form.rcIdentity.parties["sh-kim"].maxHolder).toBe("no");
    fireEvent.click(q(c, "rc-id-sh-0-maxholder-none") as HTMLElement);
    expect(sink.form.rcIdentity.parties["sh-kim"].maxHolder).toBe("");
    // 다른 주주는 건드리지 않았다
    expect(sink.form.rcIdentity.parties["sh-pk"]).toBeUndefined();
    // 라벨
    const labels = Array.from(c.querySelectorAll('input[name="rc-id-maxholder-0"]')).map((el) => el.closest("label")?.textContent?.trim());
    expect(labels.map((t) => t?.slice(0, 3))).toEqual(["미응답", "예", "아니오"].map((t) => t.slice(0, 3)));
    // 미선택 옵션도 tone 배경 유지(회색 배경 금지)
    const off = (c.querySelector('input[name="rc-id-maxholder-0"][value="yes"]') as HTMLElement).closest("label") as HTMLElement;
    expect(off.className).toMatch(/bg-(sky|slate|emerald|violet|amber|rose|fuchsia|blue)-\d+/);
  });

  it("수증자 연락처(④ 전자우편 ⑤ 주소·전화)는 개인 주주 중 본인·친족 행에만 — 기타·법인에는 없다", () => {
    const { container: c, sink } = mount();
    expect(q(c, "rc-id-sh-0-email")).toBeTruthy(); // 김일감(self)
    expect(q(c, "rc-id-sh-1-email")).toBeNull(); // 박기타(other)
    expect(q(c, "rc-id-sh-2-email")).toBeNull(); // ㈜강남(법인)
    type(c, "rc-id-sh-0-email", "kim@example.test");
    type(c, "rc-id-sh-0-address", "서울 강남구");
    type(c, "rc-id-sh-0-phone", "010-1111-2222");
    expect(sink.form.rcIdentity.parties["sh-kim"]).toMatchObject({ email: "kim@example.test", address: "서울 강남구", phone: "010-1111-2222" });
  });

  it("상위 전용 법인(수혜법인 직접 주주가 아닌 법인)은 corpShareholderId(= 행 id) 키로 사업자번호를 받는다", () => {
    const up = { ...makeRcUpperCorpRow("up-1"), name: "㈜지주" };
    const { container: c, sink } = mount({ rcIntermediaryCorps: [up] });
    type(c, "rc-id-up-0-idno", "444-44-44444");
    expect(sink.form.rcIdentity.parties["up-1"].idNo).toBe("444-44-44444");
    expect(c.textContent).toContain("㈜지주");
  });

  it("화면 어디에도 행 id가 글자로 노출되지 않는다", () => {
    const { container: c } = mount();
    for (const id of ["sh-kim", "sh-pk", "sh-gn", "sp-a", "sp-b"]) expect(c.textContent ?? "").not.toContain(id);
  });
});

describe("RIF-5 매출처별 — 특수관계법인만, 키는 행 id, 특수관계유형 Q-11(자동 판정 없음)", () => {
  it("특수관계 매출처만 입력 칸이 있고 비특수관계는 없다", () => {
    const { container: c } = mount();
    expect(q(c, "rc-id-sales-0-bizno")).toBeTruthy();
    expect(q(c, "rc-id-sales-1-bizno")).toBeNull();
  });
  it("사업자번호·특수관계유형·소재지·전화가 partners[행 id]에 실린다", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-sales-0-bizno", "555-55-55555");
    type(c, "rc-id-sales-0-address", "경기 성남시");
    type(c, "rc-id-sales-0-phone", "031-111-1111");
    fireEvent.change(q<HTMLSelectElement>(c, "rc-id-sales-0-relation") as HTMLSelectElement, { target: { value: "6" } });
    expect(sink.form.rcIdentity.partners["sp-a"]).toEqual({ bizNo: "555-55-55555", address: "경기 성남시", phone: "031-111-1111", specialRelation: "6" });
    expect(sink.form.rcIdentity.partners["sp-b"]).toBeUndefined();
  });
  it("특수관계유형 선택지 = 빈값 + RC_SPECIAL_RELATION_OPTIONS(3~8호) 라벨 그대로, 기본은 빈값", () => {
    const { container: c } = mount();
    const sel = q<HTMLSelectElement>(c, "rc-id-sales-0-relation") as HTMLSelectElement;
    expect(sel.value).toBe("");
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(["", "3", "4", "5", "6", "7", "8"]);
    expect(Array.from(sel.options).slice(1).map((o) => o.textContent)).toEqual(RC_SPECIAL_RELATION_OPTIONS.map((o) => o.label));
  });
  it("자동 판정이 없다는 안내(hint)가 있다", () => {
    const { container: c } = mount();
    expect(c.textContent).toContain("자동으로 정하지 않");
  });
});

describe("RIF-6 부표5 가 ①②④⑤ Q-13 — 금액 입력(영업손실은 음수)", () => {
  it("① 영업손익은 음수 허용 · ②(+)(−)·④·⑤는 0 이상 · 비우면 빈 문자열(입력 안 함)", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-st-income", "-5000");
    type(c, "rc-id-st-plus", "150");
    type(c, "rc-id-st-minus", "50");
    type(c, "rc-id-st-tax", "7000");
    type(c, "rc-id-st-credit", "0");
    expect(sink.form.rcIdentity.statement).toEqual({ operatingIncome: "-5000", adjustPlus: "150", adjustMinus: "50", taxComputed: "7000", taxCredits: "0" });
    type(c, "rc-id-st-credit", "");
    expect(sink.form.rcIdentity.statement.taxCredits).toBe("");
    // 음수 부호는 ①에서만 받는다
    type(c, "rc-id-st-plus", "-9");
    expect(sink.form.rcIdentity.statement.adjustPlus).toBe("9");
  });
  it("「-」만 입력한 도중 상태는 입력한 0으로 저장하지 않는다(빈 값 유지)", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-st-income", "-");
    expect(sink.form.rcIdentity.statement.operatingIncome).toBe("");
  });
});

describe("RIF-7 옛 저장 폼(rcIdentity 없음)·부분 값도 열린다", () => {
  it("rcIdentity가 undefined인 옛 폼 — 펼침·입력 모두 throw 없이 빈 값에서 시작", () => {
    const sink = { form: { ...FORM(), rcIdentity: undefined as never } };
    const set = vi.fn();
    const { container: c } = render(<RelatedCorpIdentityFields form={sink.form} set={set} sectionNum={5} />);
    fireEvent.click(q(c, "rc-id-toggle") as HTMLElement);
    type(c, "rc-id-beneficiary-name", "㈜서울");
    expect(set).toHaveBeenLastCalledWith({ rcIdentity: { ...EMPTY_RC_IDENTITY, beneficiaryName: "㈜서울" } });
    cleanup();
    const partial = { ...FORM(), rcIdentity: { beneficiaryName: "㈜서울", parties: { "sh-kim": { idNo: "1" } } } as never };
    const set2 = vi.fn();
    const { container: c2 } = render(<RelatedCorpIdentityFields form={partial} set={set2} sectionNum={5} />);
    fireEvent.click(q(c2, "rc-id-toggle") as HTMLElement);
    expect(q(c2, "rc-id-sh-0-idno")?.value).toBe("1");
    type(c2, "rc-id-sh-0-relation", "본인");
    const patch = set2.mock.calls.at(-1)?.[0].rcIdentity as RelatedCorpIdentity;
    expect(patch.parties["sh-kim"]).toEqual({ ...rcIdentityOf({ parties: { x: {} as never } }).parties.x, idNo: "1", relationLabel: "본인" });
    expect(patch.beneficiaryName).toBe("㈜서울");
  });
});

describe("RIF-8 계산 요청 본문 불변 — 입력 카드의 값은 buildDeemedGiftInput에 실리지 않는다", () => {
  it("모든 칸을 채운 폼과 빈 폼의 요청 본문이 같다", () => {
    const empty = FORM({ giftDate: "2025-12-31" });
    const { container: c, sink } = mount({ giftDate: "2025-12-31", rcEnterpriseSize: "large" });
    type(c, "rc-id-beneficiary-name", "㈜서울");
    type(c, "rc-id-sh-0-idno", "800101-1234567");
    fireEvent.click(q(c, "rc-id-sh-0-maxholder-yes") as HTMLElement);
    type(c, "rc-id-sales-0-bizno", "555-55-55555");
    fireEvent.change(q<HTMLSelectElement>(c, "rc-id-sales-0-relation") as HTMLSelectElement, { target: { value: "7" } });
    fireEvent.click(q(c, "rc-id-large-kind-mutual") as HTMLElement);
    type(c, "rc-id-st-income", "-1");
    const filled = JSON.stringify(buildDeemedGiftInput(sink.form));
    const base = JSON.stringify(buildDeemedGiftInput({ ...empty, rcEnterpriseSize: "large" }));
    expect(filled).toBe(base);
    for (const secret of ["800101-1234567", "555-55-55555", "㈜서울", "parties", "partners", "rcIdentity"]) expect(filled).not.toContain(secret);
  });
});

describe("RIF-9 고아 키 정리 — 행을 지우면 같은 patch에서 그 행의 parties·partners 키가 사라진다(effect 아님)", () => {
  const ID = (): RelatedCorpIdentity =>
    rcIdentityOf({
      parties: {
        "sh-kim": { idNo: "k", relationLabel: "", maxHolder: "yes", email: "", address: "", phone: "" },
        "sh-pk": { idNo: "p", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" },
        "sh-gn": { idNo: "g", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" },
        "up-1": { idNo: "u", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" },
        "gone": { idNo: "x", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" },
      },
      partners: {
        "sp-a": { bizNo: "a", address: "", phone: "", specialRelation: "6" },
        "sp-b": { bizNo: "b", address: "", phone: "", specialRelation: "" },
        "sp-gone": { bizNo: "z", address: "", phone: "", specialRelation: "" },
      },
    });
  const base = (): DeemedFormState =>
    FORM({ rcIdentity: ID(), rcIntermediaryCorps: [{ ...makeRcUpperCorpRow("up-1"), name: "㈜지주" }] });

  it("pruneRcIdentity — 현재 주주 id·상위 전용 법인 id·매출처 id가 아닌 키는 제거, 나머지는 그대로", () => {
    const out = pruneRcIdentity(base().rcIdentity, base());
    expect(Object.keys(out.parties).sort()).toEqual(["sh-gn", "sh-kim", "sh-pk", "up-1"]);
    expect(Object.keys(out.partners).sort()).toEqual(["sp-a", "sp-b"]);
    expect(out.parties["sh-kim"].maxHolder).toBe("yes");
  });

  it("바뀔 것이 없으면 같은 참조를 돌려준다(불필요한 리렌더 방지)", () => {
    const f = FORM({ rcIdentity: rcIdentityOf({ parties: { "sh-kim": { idNo: "k" } as never } }) });
    expect(pruneRcIdentity(f.rcIdentity, f)).toBe(f.rcIdentity);
  });

  it("applyDeemedPatch — 주주 행 삭제 patch가 같은 갱신에서 parties 키도 지운다", () => {
    const b = base();
    const next = applyDeemedPatch(b, { rcShareholders: b.rcShareholders.filter((s) => s.id !== "sh-pk") });
    expect(next.rcIdentity.parties["sh-pk"]).toBeUndefined();
    expect(next.rcIdentity.parties["sh-kim"]).toBeDefined();
    expect(next.rcIdentity.parties["gone"]).toBeUndefined();
  });
  it("applyDeemedPatch — 매출처 행 삭제 · 상위 전용 법인 삭제도 같다", () => {
    const b = base();
    const n1 = applyDeemedPatch(b, { rcSalesPartners: b.rcSalesPartners.filter((s) => s.id !== "sp-a") });
    expect(n1.rcIdentity.partners["sp-a"]).toBeUndefined();
    expect(n1.rcIdentity.partners["sp-b"]).toBeDefined();
    const n2 = applyDeemedPatch(b, { rcIntermediaryCorps: [] });
    expect(n2.rcIdentity.parties["up-1"]).toBeUndefined();
  });
  it("applyDeemedPatch — 행과 무관한 patch는 rcIdentity를 건드리지 않는다(같은 참조)", () => {
    const b = base();
    const n = applyDeemedPatch(b, { giftDate: "2025-12-31" });
    expect(n.rcIdentity).toBe(b.rcIdentity);
    expect(n.giftDate).toBe("2025-12-31");
  });
  it("하니스(실제 입력 경로) — 주주를 지우기 전 입력한 번호가 지운 뒤에는 상태에 남지 않는다", () => {
    const { container: c, sink } = mount();
    type(c, "rc-id-sh-1-idno", "박번호");
    expect(sink.form.rcIdentity.parties["sh-pk"]).toBeDefined();
    // 계산기 `set`과 같은 경로로 주주 행을 지운다
    // (입력 카드 안에서 지우는 버튼은 없다 — 삭제는 주주현황 카드에서 일어난다)
    const del = { form: sink.form };
    const next = applyDeemedPatch(del.form, { rcShareholders: del.form.rcShareholders.filter((s) => s.id !== "sh-pk") });
    expect(JSON.stringify(next.rcIdentity)).not.toContain("박번호");
  });
});
