/**
 * ⑧↔⑫ 특례 연령 요건 미입력 차단 격자 (조특법 §30의5①·§30의6① — RO2612 확인 필요 4 단계 3)
 *
 * ⑧ `validateStep(3)`(주 건·동시증여 추가 건) / ⑫ `giftTaxInputSchema`(④ buildGiftTaxInput → JSON 왕복)가
 * 같은 입력에서 같이 막고 같이 통과하는지 — 특례 2종 × 증여일(2007·2008·2025) × 연령 입력.
 * 미입력만 막는다. 미충족(문턱 미만)은 둘 다 통과(엔진이 특례 불성립 + 경고 — 영위기간 10년 미만과 같은 정책).
 */
import { describe, it, expect } from "vitest";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { specialTreatmentAgeMissingMessage } from "@/components/calc/gift-tax-form-validate-items";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 } as EstateItem;
const stock = {
  id: "s",
  category: "unlisted_stock",
  name: "가업주식",
  marketValue: 1_000_000_000,
  unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 1_000_000_000 },
  corporateTotalAssets: 1_000_000_000,
} as EstateItem;

type Ages = Pick<FormState, "specialTreatmentDoneeAge" | "specialTreatmentDonorAge" | "specialTreatmentDoneeMarried" | "doneeResidentNumber">;

function form(type: "startup" | "family_business", giftDate: string, ages: Partial<Ages>): FormState {
  return {
    ...INITIAL_FORM,
    giftDate,
    donor: "father",
    giftItems: [type === "startup" ? cash : stock],
    specialTreatment: type,
    startupInvestmentCompleted: type === "startup",
    familyBusinessYears: type === "family_business" ? "15" : "",
    specialTreatmentDoneeAge: "",
    specialTreatmentDonorAge: "",
    specialTreatmentDoneeMarried: false,
    ...ages,
  };
}

/** ⑫ — 연령 칸 경로의 이슈만(다른 규칙과 섞이지 않게) */
function zodAgeIssue(f: FormState): string | null {
  const body = JSON.parse(JSON.stringify(buildGiftTaxInput(f)));
  const r = giftTaxInputSchema.safeParse(body);
  if (r.success) return null;
  const hit = r.error.issues.find(
    (i) => i.path[0] === "creditInput" && String(i.path[1]).startsWith("specialTreatmentDo"),
  );
  return hit ? hit.message : null;
}

// zodOwnMessage: ⑫는 스키마 범위 문구(int·min(0))로 막는다 — 차단 여부만 같으면 된다
const CASES: { label: string; type: "startup" | "family_business"; date: string; ages: Partial<Ages>; blocked: boolean; zodOwnMessage?: boolean }[] = [
  // 2025 창업 — 18/60
  { label: "2025 창업 · 둘 다 빈칸", type: "startup", date: "2025-01-15", ages: {}, blocked: true },
  { label: "2025 창업 · 수증자만", type: "startup", date: "2025-01-15", ages: { specialTreatmentDoneeAge: "30" }, blocked: true },
  { label: "2025 창업 · 부모만", type: "startup", date: "2025-01-15", ages: { specialTreatmentDonorAge: "65" }, blocked: true },
  { label: "2025 창업 · 둘 다(충족)", type: "startup", date: "2025-01-15", ages: { specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" }, blocked: false },
  { label: "2025 창업 · 둘 다(17세 미충족 — 엔진 폴백)", type: "startup", date: "2025-01-15", ages: { specialTreatmentDoneeAge: "17", specialTreatmentDonorAge: "65" }, blocked: false },
  { label: "2025 창업 · 수증자 빈칸이지만 부모 59세(이미 미충족)", type: "startup", date: "2025-01-15", ages: { specialTreatmentDonorAge: "59" }, blocked: false },
  { label: "2025 창업 · 주민번호 + 부모", type: "startup", date: "2025-01-15", ages: { doneeResidentNumber: "950116-1", specialTreatmentDonorAge: "65" }, blocked: false },
  { label: "2025 창업 · 주민번호만", type: "startup", date: "2025-01-15", ages: { doneeResidentNumber: "950116-1" }, blocked: true },
  { label: "2025 창업 · 소수 나이", type: "startup", date: "2025-01-15", ages: { specialTreatmentDoneeAge: "30.5", specialTreatmentDonorAge: "65" }, blocked: true, zodOwnMessage: true },
  // 리뷰 반영 — 주민번호 출생일(2030-01-01)이 증여일보다 뒤면 자동 나이 −5: ⑫ min(0)과 같이 ⑧도 막는다(종전 ⑧ 통과·⑫ 400)
  { label: "2025 창업 · 주민번호 출생일이 증여일 뒤(음수 나이)", type: "startup", date: "2025-01-15", ages: { doneeResidentNumber: "300101-3", specialTreatmentDonorAge: "65" }, blocked: true, zodOwnMessage: true },
  { label: "2025 창업 · 부모 나이 음수", type: "startup", date: "2025-01-15", ages: { specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "-1" }, blocked: true, zodOwnMessage: true },
  // 2007 창업 — 30세 이상이거나 혼인 / 65
  { label: "2007 창업 · 혼인 + 부모(나이 빈칸)", type: "startup", date: "2007-06-01", ages: { specialTreatmentDoneeMarried: true, specialTreatmentDonorAge: "66" }, blocked: false },
  { label: "2007 창업 · 미혼 + 부모(나이 빈칸)", type: "startup", date: "2007-06-01", ages: { specialTreatmentDonorAge: "66" }, blocked: true },
  { label: "2007 창업 · 혼인만", type: "startup", date: "2007-06-01", ages: { specialTreatmentDoneeMarried: true }, blocked: true },
  { label: "2007 창업 · 35세 + 66세", type: "startup", date: "2007-06-01", ages: { specialTreatmentDoneeAge: "35", specialTreatmentDonorAge: "66" }, blocked: false },
  // 2008 창업 — 혼인 요건 없음(혼인 값은 ④가 걷어낸다)
  { label: "2008 창업 · 혼인 + 부모(나이 빈칸)", type: "startup", date: "2008-06-01", ages: { specialTreatmentDoneeMarried: true, specialTreatmentDonorAge: "62" }, blocked: true },
  { label: "2008 창업 · 25세 + 62세", type: "startup", date: "2008-06-01", ages: { specialTreatmentDoneeAge: "25", specialTreatmentDonorAge: "62" }, blocked: false },
  // 가업승계 — 18/60
  { label: "2020 가업 · 빈칸", type: "family_business", date: "2020-06-01", ages: {}, blocked: true },
  { label: "2020 가업 · 부모만", type: "family_business", date: "2020-06-01", ages: { specialTreatmentDonorAge: "70" }, blocked: true },
  { label: "2020 가업 · 둘 다", type: "family_business", date: "2020-06-01", ages: { specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "70" }, blocked: false },
  { label: "2008 가업 · 혼인 + 부모(나이 빈칸)", type: "family_business", date: "2008-06-01", ages: { specialTreatmentDoneeMarried: true, specialTreatmentDonorAge: "70" }, blocked: true },
];

describe("⑧ validateStep(3) ↔ ⑫ giftTaxInputSchema — 연령 미입력 격자", () => {
  for (const c of CASES) {
    it(`${c.label} → ${c.blocked ? "차단" : "통과"} (⑧·⑫ 같은 판정)`, () => {
      const f = form(c.type, c.date, c.ages);
      const fe8 = specialTreatmentAgeMissingMessage(f);
      const z12 = zodAgeIssue(f);
      expect(fe8 !== null).toBe(c.blocked);
      expect(z12 !== null).toBe(c.blocked);
      if (fe8 && z12 && !c.zodOwnMessage) expect(z12).toBe(fe8);
      // validateStep(3) 전체 — 이 픽스처는 연령 말고 막히는 입력이 없다
      expect(validateStep(3, f)).toBe(fe8);
    });
  }
});

// 추가 건 증여자 = 조부모 + §57① 단서 ON(증여자 요건 충족). 단서 OFF는 증여자 요건에서 먼저 불성립이라 나이를 묻지 않는다
// (RO2612 별건 2 리뷰 — special-treatment-donor-parity.anchor.test.ts 「연령 미입력 차단 — 증여자 요건 충족일 때만」)
describe("⑧ 동시증여 추가 건 — 같은 술어(첫 건 증여일)", () => {
  const main = form("startup", "2025-01-15", { specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" });

  it("추가 건 특례 + 나이 빈칸 → 「동시증여 건 1: …」 차단", () => {
    const sub: GiftSubFormState = { ...form("startup", "2025-01-15", {}), donor: "grandparent", isSubstituteGift: true };
    expect(validateStep(3, { ...main, simultaneousGiftForms: [sub] })).toMatch(/^동시증여 건 1: 창업자금 증여세 과세특례의 연령 요건/);
  });

  it("옛 이력 복원 — 추가 건에 연령 키 자체가 없어도(undefined) 빈칸과 같게 막는다", () => {
    const legacy = { ...form("startup", "2025-01-15", {}), donor: "grandparent", isSubstituteGift: true } as GiftSubFormState;
    delete legacy.specialTreatmentDoneeAge;
    delete legacy.specialTreatmentDonorAge;
    delete legacy.specialTreatmentDoneeMarried;
    expect(validateStep(3, { ...main, simultaneousGiftForms: [legacy] })).toMatch(/^동시증여 건 1: .*수증자의 증여일 현재 만 나이/);
  });

  it("추가 건 증여일이 2007로 남아 있어도 첫 건 증여일(2025) 문턱으로 본다 — 혼인만으로 통과하지 않는다", () => {
    const sub = { ...form("startup", "2007-06-01", { specialTreatmentDoneeMarried: true, specialTreatmentDonorAge: "66" }), donor: "grandparent", isSubstituteGift: true } as GiftSubFormState;
    expect(validateStep(3, { ...main, simultaneousGiftForms: [sub] })).toMatch(/^동시증여 건 1: /);
  });
});

describe("④ 숨긴 값·stale 값 미전송", () => {
  it("특례 해제 → 남아 있는 나이·혼인 값을 보내지 않는다", () => {
    const c = buildGiftTaxInput({
      ...form("startup", "2007-06-01", { specialTreatmentDoneeAge: "25", specialTreatmentDonorAge: "66", specialTreatmentDoneeMarried: true }),
      specialTreatment: "",
    }).creditInput;
    expect(c.specialTreatmentDoneeAge).toBeUndefined();
    expect(c.specialTreatmentDonorAge).toBeUndefined();
    expect(c.specialTreatmentDoneeMarried).toBeUndefined();
  });

  it("증여일을 2007 → 2025로 바꾸면 숨은 「혼인=예」를 보내지 않는다", () => {
    const c = buildGiftTaxInput(form("startup", "2025-01-15", { specialTreatmentDoneeAge: "25", specialTreatmentDonorAge: "66", specialTreatmentDoneeMarried: true })).creditInput;
    expect(c.specialTreatmentDoneeMarried).toBeUndefined();
  });

  it("주민번호가 있으면 화면에 숨은 직접 입력 나이(40)가 아니라 자동 나이(29)를 보낸다", () => {
    const c = buildGiftTaxInput(form("startup", "2025-01-15", { doneeResidentNumber: "950116-1", specialTreatmentDoneeAge: "40", specialTreatmentDonorAge: "65" })).creditInput;
    expect(c.specialTreatmentDoneeAge).toBe(29);
  });
});
