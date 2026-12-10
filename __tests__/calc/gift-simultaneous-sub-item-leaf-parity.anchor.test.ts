/**
 * 동시증여 «추가 건» 재산 leaf ⑧ ↔ ⑫ — 공실·신탁수익권·예금(§63④)·가상자산(§60②).
 * 주 건 ⑧은 이 leaf를 걸지만 추가 건 루프에는 없었다. ⑫(giftSubFormSchema)는 추가 건 재산도 같은 스키마로
 * 막으므로 «UI 통과 ↔ API 400»이었다. 채권·정기금·무체재산권은 intangible-ip-followups.anchor.test.ts.
 * 각 케이스: 주 건에 두면 ⑧이 막고(기준), 추가 건에 두면 ⑧도 «동시증여 건 1: » 접두로 막고 ⑫도 막는다.
 */
import { describe, expect, it } from "vitest";

import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2022-06-30";
const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };

const subForm = (items: EstateItem[], stocks: EstateItem[] = []): GiftSubFormState =>
  ({ ...INITIAL_FORM, giftDate: DATE, donor: "grandparent", giftItems: items, stockItems: stocks }) as GiftSubFormState;

const formWithSub = (items: EstateItem[], stocks: EstateItem[] = []): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor: "sibling",
  giftItems: [cash],
  simultaneousGiftForms: [subForm(items, stocks)],
});

const formMain = (items: EstateItem[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor: "sibling",
  giftItems: items,
});

const zodBlocks = (f: FormState): boolean => {
  const [base, ...rest] = buildSimultaneousGiftInputs(f);
  return !giftSimultaneousRequestSchema.safeParse(
    JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })),
  ).success;
};

const cases: [string, EstateItem, RegExp][] = [
  [
    "공실 — 미임대 면적만 입력(전체 연면적 없음)",
    { id: "b", category: "real_estate_building", name: "상가", vacantBuildingArea: 30 },
    /전체 건물 연면적을 입력하세요/,
  ],
  [
    "신탁수익권 — 수익자 다름인데 첫 수익 지급일 없음",
    { id: "t", category: "trust_benefit", name: "신탁", trustBeneficiaryType: "diff_income" },
    /첫 수익 지급일/,
  ],
  [
    "예금 §63④ 자동 — 예입원금 없음",
    { id: "f", category: "financial", name: "예금", savingsValuationMode: "auto" },
    /예입원금을 입력하세요/,
  ],
  [
    "가상자산 — 보유 수량 없음",
    { id: "k", category: "crypto_asset", name: "코인" },
    /보유 수량을 입력하세요/,
  ],
];

describe("추가 건 재산 leaf — 주 건과 같은 ⑧, ⑫와 일치", () => {
  for (const [label, item, msg] of cases) {
    it(`${label}`, () => {
      // 기준: 주 건 ⑧(1단계)
      expect(validateStep(1, formMain([item]))).toMatch(msg);
      // 추가 건: ⑧(3단계)도 막고 ⑫도 막는다
      const f = formWithSub([item]);
      expect(validateStep(3, f)).toMatch(new RegExp(`^동시증여 건 1: .*${msg.source}`));
      expect(zodBlocks(f)).toBe(true);
    });
  }

  it("추가 건 stockItems의 예금·가상자산 — giftItems와 같이 전수", () => {
    const f = formWithSub([cash], [{ id: "k2", category: "crypto_asset", name: "코인" }]);
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: .*보유 수량을 입력하세요/);
  });

  it("정상 입력은 통과 — 오탐 없음", () => {
    const ok: EstateItem[] = [
      { id: "b", category: "real_estate_building", name: "상가", totalBuildingArea: 100, vacantBuildingArea: 30 },
      { id: "k", category: "crypto_asset", name: "코인", cryptoQuantity: 1, cryptoUnitPrice: 1_000_000 },
    ];
    const f = formWithSub(ok);
    expect(validateStep(3, f)).toBeNull();
    expect(zodBlocks(f)).toBe(false); // ⑫ 차단이 입력 자체 때문임을 가르는 대조군
  });
});
