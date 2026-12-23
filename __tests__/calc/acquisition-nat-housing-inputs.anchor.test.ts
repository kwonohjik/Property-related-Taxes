/**
 * 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) 화면 입력 — 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑧↔⑫ 격자 · 엔진 도달
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §7.2·§8·§10.3 · 결정 §15)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { natHousingFieldFlags } from "@/lib/calc/acquisition-nat-housing-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { natHousingInputIssue } from "@/lib/tax-engine/acquisition-nat-housing-scope";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 2026-06-01 주택 매매 5억 · 1주택 — 유형·배율 칸은 비워 둔다 */
const house = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "500000000", balancePaymentDate: "2026-06-01", areaSqm: "84", houseCountAfter: "1",
  ...p,
});
const natKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("natHousing"));
const step5 = (f: FormState) => validateStep(5, f);
const MSG_KIND = /주택 유형\(공동주택 \/ 단독주택 \/ 다가구주택\)을 선택하세요/;

describe("술어 — 가시성·필수 (면적 × 읍·면 한도)", () => {
  it("주택이 아니거나 면적 0이면 카드가 없다", () => {
    expect(natHousingFieldFlags(house({ propertyType: "land" })).visible).toBe(false);
    expect(natHousingFieldFlags(house({ areaSqm: "" })).visible).toBe(false);
    expect(natHousingFieldFlags(house({ areaSqm: "0" })).visible).toBe(false);
  });
  it("간주취득은 카드가 없다(Step1 면적 칸이 없다)", () => {
    expect(natHousingFieldFlags(house({ acquisitionCause: "deemed_major_shareholder" })).visible).toBe(false);
  });
  it("면적 ≤ 85 필수 · > 85 선택(카드는 보인다) · 읍·면 on이면 100까지 필수", () => {
    expect(natHousingFieldFlags(house({ areaSqm: "85" }))).toMatchObject({ visible: true, withinLimit: true, kindRequired: true });
    expect(natHousingFieldFlags(house({ areaSqm: "85.004" })).kindRequired).toBe(true); // round2 → 85
    expect(natHousingFieldFlags(house({ areaSqm: "85.01" }))).toMatchObject({ visible: true, withinLimit: false, kindRequired: false });
    expect(natHousingFieldFlags(house({ areaSqm: "95", isRuralRegion: true })).kindRequired).toBe(true);
    expect(natHousingFieldFlags(house({ areaSqm: "95", isRuralRegion: false })).kindRequired).toBe(false);
    expect(natHousingFieldFlags(house({ areaSqm: "100.01", isRuralRegion: true })).kindRequired).toBe(false);
  });
  it("공동주택은 배율·가구·금액 칸이 없다", () => {
    expect(natHousingFieldFlags(house({ natHousingKind: "collective" }))).toMatchObject({ landRatio: false, withinUnits: false, nonScaleBase: false });
  });
  it("단독·다가구(≤한도) + 토지 포함 원인 → 배율 칸 · 초과 답이면 금액 칸", () => {
    for (const kind of ["single_family", "multi_household"] as const) {
      expect(natHousingFieldFlags(house({ natHousingKind: kind }))).toMatchObject({ landRatio: true, nonScaleBase: false });
      expect(natHousingFieldFlags(house({ natHousingKind: kind, natHousingLandRatio: "within" })).nonScaleBase).toBe(false);
      expect(natHousingFieldFlags(house({ natHousingKind: kind, natHousingLandRatio: "over" })).nonScaleBase).toBe(true);
    }
  });
  it("원시취득(신축)은 배율 칸이 숨는다 · 다가구 > 한도면 가구 칸만(S14)", () => {
    const base = { acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01", constructionCost: "500000000" } as const;
    expect(natHousingFieldFlags(house({ ...base, natHousingKind: "multi_household" }))).toMatchObject({ visible: true, landRatio: false });
    const over = house({ ...base, areaSqm: "90", natHousingKind: "multi_household" });
    expect(natHousingFieldFlags(over)).toMatchObject({ landRatio: false, withinUnits: true, nonScaleBase: false });
    expect(natHousingFieldFlags({ ...over, natHousingWithinUnits: "exists" })).toMatchObject({ withinUnits: true, nonScaleBase: true });
    expect(natHousingFieldFlags({ ...over, natHousingWithinUnits: "none" }).nonScaleBase).toBe(false);
  });
  it("다가구 90㎡(> 한도) — 가구 칸 · 이하 가구 있음이면 배율 칸·금액 칸(S11) · 단독 90㎡는 칸 없음", () => {
    const multi = house({ areaSqm: "90", natHousingKind: "multi_household" });
    expect(natHousingFieldFlags(multi)).toMatchObject({ withinUnits: true, landRatio: false, nonScaleBase: false });
    expect(natHousingFieldFlags({ ...multi, natHousingWithinUnits: "exists" })).toMatchObject({ landRatio: true, nonScaleBase: true });
    expect(natHousingFieldFlags({ ...multi, natHousingWithinUnits: "none" })).toMatchObject({ landRatio: false, nonScaleBase: false });
    expect(natHousingFieldFlags(house({ areaSqm: "90", natHousingKind: "single_family" }))).toMatchObject({ landRatio: false, withinUnits: false, nonScaleBase: false });
  });
  it("부담부증여 — 유상·무상 2칸 · 배우자·직계존비속 간은 1칸(R-10)", () => {
    const bg = house({ acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000", natHousingKind: "single_family", natHousingLandRatio: "over" });
    expect(natHousingFieldFlags({ ...bg, giftorRelation: "other" }).burdenedTwo).toBe(true);
    expect(natHousingFieldFlags({ ...bg, giftorRelation: "" }).burdenedTwo).toBe(true);
    expect(natHousingFieldFlags({ ...bg, giftorRelation: "spouse" })).toMatchObject({ nonScaleBase: true, burdenedTwo: false });
    expect(natHousingFieldFlags({ ...bg, giftorRelation: "lineal_ascendant" }).burdenedTwo).toBe(false);
  });
  it("§16 증축 카드가 켜지면 판정 면적 = 기존 연면적 + §16 연면적 칸(새로 증축한 연면적 · §15 Q10 · R-5) — 1단계 주거전용면적과 더하지 않는다", () => {
    const ext = house({
      acquisitionCause: "extension", usageApprovalDate: "2026-06-01", constructionCost: "300000000", areaSqm: "20",
      isRuralHousingReduction: true, ruralHousingExistingArea: "60", ruralHousingGrossArea: "40", natHousingKind: "multi_household",
    });
    expect(natHousingFieldFlags(ext)).toMatchObject({ scaleAreaSqm: 100, withinLimit: false, withinUnits: true });
    // 연면적 칸이 비면(직접 API와 같은 입력) 종전처럼 1단계 면적을 증축분으로 읽는다
    expect(natHousingFieldFlags({ ...ext, ruralHousingGrossArea: "" })).toMatchObject({ scaleAreaSqm: 80, withinLimit: true });
    expect(natHousingFieldFlags({ ...ext, isRuralHousingReduction: false })).toMatchObject({ scaleAreaSqm: 20, withinLimit: true });
  });
});

describe("④ 변환", () => {
  it("유형 미선택이면 아무것도 싣지 않는다(엔진 legacy)", () => {
    expect(natKeys(buildAcquisitionTaxBody(house()))).toEqual([]);
    expect(natKeys(buildAcquisitionTaxBody(house({ areaSqm: "120" })))).toEqual([]);
  });
  it("공동주택 — 유형만(배율·금액 잔존값은 싣지 않는다)", () => {
    const b = buildAcquisitionTaxBody(house({ natHousingKind: "collective", natHousingLandRatio: "over", natHousingWithinUnits: "exists", natHousingNonScaleBase: "100000000" }));
    expect(natKeys(b)).toEqual(["natHousingKind"]);
    expect(b.natHousingKind).toBe("collective");
  });
  it("단독 — 배율 초과 + 금액", () => {
    const b = buildAcquisitionTaxBody(house({ natHousingKind: "single_family", natHousingLandRatio: "over", natHousingNonScaleBase: "100,000,000" }));
    expect(b).toMatchObject({ natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 });
    expect(b).not.toHaveProperty("natHousingWithinUnitsExist");
    expect(b).not.toHaveProperty("natHousingNonScaleOnerousTaxBase");
  });
  it("단독 — 배율 이내이면 금액 잔존값은 싣지 않는다", () => {
    const b = buildAcquisitionTaxBody(house({ natHousingKind: "single_family", natHousingLandRatio: "within", natHousingNonScaleBase: "100000000" }));
    expect(b).toMatchObject({ natHousingLandOverRatio: false });
    expect(b).not.toHaveProperty("natHousingNonScaleTaxBase");
  });
  it("면적이 한도를 넘으면 단독 선택의 배율 잔존값은 싣지 않는다", () => {
    const b = buildAcquisitionTaxBody(house({ areaSqm: "90", natHousingKind: "single_family", natHousingLandRatio: "over", natHousingNonScaleBase: "100000000" }));
    expect(natKeys(b)).toEqual(["natHousingKind"]);
  });
  it("다가구 90㎡ — 가구 있음 + 금액 · 없음이면 금액 안 싣는다", () => {
    const f = house({ areaSqm: "90", natHousingKind: "multi_household", natHousingWithinUnits: "exists", natHousingLandRatio: "within", natHousingNonScaleBase: "150000000" });
    expect(buildAcquisitionTaxBody(f)).toMatchObject({ natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingLandOverRatio: false, natHousingNonScaleTaxBase: 150_000_000 });
    const none = buildAcquisitionTaxBody({ ...f, natHousingWithinUnits: "none" });
    expect(natKeys(none).sort()).toEqual(["natHousingKind", "natHousingWithinUnitsExist"]);
    expect(none.natHousingWithinUnitsExist).toBe(false);
  });
  it("신축 + 다가구 > 한도 — 배율 안 싣고 가구·금액만(S14)", () => {
    const f = house({
      acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01", constructionCost: "500000000",
      areaSqm: "90", natHousingKind: "multi_household", natHousingWithinUnits: "exists", natHousingLandRatio: "over", natHousingNonScaleBase: "100000000",
    });
    const b = buildAcquisitionTaxBody(f);
    expect(b).not.toHaveProperty("natHousingLandOverRatio");
    expect(b).toMatchObject({ natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 100_000_000 });
  });
  it("부담부증여 — 합계 = 유상 + 무상(덧셈) · 유상분 몫 · 한쪽 0 허용", () => {
    const bg = house({
      acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000",
      giftorRelation: "other", natHousingKind: "single_family", natHousingLandRatio: "over",
      natHousingNonScaleBase: "40000000", natHousingNonScaleBaseGratuitous: "60000000",
    });
    expect(buildAcquisitionTaxBody(bg)).toMatchObject({ natHousingNonScaleTaxBase: 100_000_000, natHousingNonScaleOnerousTaxBase: 40_000_000 });
    const zero = buildAcquisitionTaxBody({ ...bg, natHousingNonScaleBase: "0" });
    expect(zero).toMatchObject({ natHousingNonScaleTaxBase: 60_000_000, natHousingNonScaleOnerousTaxBase: 0 });
    const spouse = buildAcquisitionTaxBody({ ...bg, giftorRelation: "spouse" });
    expect(spouse).toMatchObject({ natHousingNonScaleTaxBase: 40_000_000 });
    expect(spouse).not.toHaveProperty("natHousingNonScaleOnerousTaxBase");
  });
  it("토지·간주취득은 싣지 않는다", () => {
    expect(natKeys(buildAcquisitionTaxBody(house({ propertyType: "land", natHousingKind: "collective" })))).toEqual([]);
    expect(natKeys(buildAcquisitionTaxBody(house({ acquisitionCause: "deemed_land_category", natHousingKind: "collective" })))).toEqual([]);
  });
  it("§16 연면적 칸 — 카드가 켜진 경우만 ruralHousingGrossArea를 싣는다", () => {
    const rh = house({
      acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01", constructionCost: "100000000", areaSqm: "84",
      isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: "no", ruralHousingGrossArea: "120",
    });
    expect(buildAcquisitionTaxBody(rh).ruralHousingGrossArea).toBe(120);
    expect(buildAcquisitionTaxBody({ ...rh, isRuralHousingReduction: false })).not.toHaveProperty("ruralHousingGrossArea");
  });
});

describe("⑧ 검증 (step 5)", () => {
  it("V1 한도 이하 + 유형 미선택 → 차단 · 한도 초과는 통과", () => {
    expect(step5(house())).toMatch(MSG_KIND);
    expect(step5(house({ areaSqm: "86" }))).toBeNull();
    expect(step5(house({ natHousingKind: "collective" }))).toBeNull();
  });
  it("V1 저장본 이상값은 미선택과 같이 막는다(③ 보존)", () => {
    const restored = normalizeAcquisitionForm({ ...house(), natHousingKind: "weird" } as never);
    expect(restored.natHousingKind).toBe("weird");
    expect(step5(restored)).toMatch(MSG_KIND);
  });
  it("V2 배율 미선택 · V4 금액 0", () => {
    expect(step5(house({ natHousingKind: "single_family" }))).toMatch(/배율 이내인지 선택하세요/);
    expect(step5(house({ natHousingKind: "single_family", natHousingLandRatio: "within" }))).toBeNull();
    const over = house({ natHousingKind: "single_family", natHousingLandRatio: "over" });
    expect(step5(over)).toMatch(/서민주택이 아닌 부분의 과세표준\(원\)을 입력하세요/);
    expect(step5({ ...over, natHousingNonScaleBase: "100000000" })).toBeNull();
  });
  it("V3 한도 이하 가구 미선택", () => {
    const multi = house({ areaSqm: "90", natHousingKind: "multi_household" });
    expect(step5(multi)).toMatch(/이하 가구가 있는지 선택하세요/);
    expect(step5({ ...multi, natHousingWithinUnits: "none" })).toBeNull();
  });
  it("V5 부담부증여 — 합계 > 0 필요 · 한쪽 0 허용", () => {
    const bg = house({
      acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000",
      giftorRelation: "other", natHousingKind: "single_family", natHousingLandRatio: "over",
    });
    expect(step5(bg)).toMatch(/유상분·무상분/);
    expect(step5({ ...bg, natHousingNonScaleBase: "0", natHousingNonScaleBaseGratuitous: "0" })).toMatch(/유상분·무상분/);
    expect(step5({ ...bg, natHousingNonScaleBase: "0", natHousingNonScaleBaseGratuitous: "50000000" })).toBeNull();
  });
  it("V6 화면이 아는 과세표준(매매 거래금액)보다 크면 차단", () => {
    const f = house({ natHousingKind: "single_family", natHousingLandRatio: "over", natHousingNonScaleBase: "600000000" });
    expect(step5(f)).toMatch(/전체 과세표준\(500,000,000원\)보다 큽니다/);
    expect(step5({ ...f, natHousingNonScaleBase: "500000000" })).toBeNull();
  });
  it("부담부증여 부분별 상한 — 유상분 몫 ≤ min(채무, 시가인정액) · 무상분 몫 ≤ 시가인정액 − 채무(엔진 422 앞에서 막는다)", () => {
    const bg = house({
      acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000", giftorRelation: "other",
      natHousingKind: "single_family", natHousingLandRatio: "over", natHousingNonScaleBase: "200000000", natHousingNonScaleBaseGratuitous: "300000000",
    });
    expect(step5(bg)).toBeNull();
    expect(step5({ ...bg, natHousingNonScaleBase: "200000001" })).toMatch(/유상분 과세표준\(200,000,000원\)보다 큽니다/);
    expect(step5({ ...bg, natHousingNonScaleBaseGratuitous: "300000001" })).toMatch(/무상분 과세표준\(300,000,000원\)보다 큽니다/);
    // 시가인정액이 없으면 전체 가액을 몰라 무상분 상한은 막지 않는다(계산 단계 422 문구 — route anchor) · 유상분 상한(채무)은 그대로 막는다
    const noMv = { ...bg, marketValue: "" };
    expect(step5({ ...noMv, natHousingNonScaleBaseGratuitous: "300000001" })).toBeNull();
    expect(step5({ ...noMv, natHousingNonScaleBase: "200000001" })).toMatch(/유상분 과세표준\(200,000,000원\)보다 큽니다/);
  });
  it("숨은 칸의 잔존값은 막지 않는다 — 공동주택 선택 뒤 남은 배율·금액", () => {
    expect(step5(house({ natHousingKind: "collective", natHousingLandRatio: "over", natHousingNonScaleBase: "0" }))).toBeNull();
  });
  it("⑧ §16 카드 — 연면적 칸 미입력 차단(1단계 면적은 대신하지 않는다)", () => {
    const rh = house({
      acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01", constructionCost: "100000000", areaSqm: "120",
      isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true,
    });
    expect(step5(rh)).toMatch(/연면적\(㎡\)을 입력하세요/);
    expect(step5({ ...rh, ruralHousingGrossArea: "120", ruralHousingOvercrowded: "no" })).toBeNull();
    // 1단계 주거전용면적을 비우면 서민주택 판정 카드가 숨고 6호가 고지 없이 전부 과세된다 — §16 카드가 켜지면 차단(종전 ⑧ 유지)
    expect(step5({ ...rh, areaSqm: "", ruralHousingGrossArea: "120", ruralHousingOvercrowded: "no" })).toMatch(/1단계 주거전용면적\(㎡\)을 입력하세요/);
  });
});

describe("⑧ ↔ ⑫ 격자 — ⑧ 통과 ⇒ 엔진과 같은 판정 함수·Zod가 nat 필드를 거부하지 않는다", () => {
  const causes: Partial<FormState>[] = [
    {},
    { acquisitionCause: "gift", contractDate: "2026-06-01", marketValue: "500000000" },
    { acquisitionCause: "inheritance", balancePaymentDate: "2026-06-01" },
    { acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01", constructionCost: "500000000" },
    { acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000", giftorRelation: "other" },
    { acquisitionCause: "burdened_gift", contractDate: "2026-06-01", marketValue: "500000000", encumbrance: "200000000", giftorRelation: "spouse" },
  ];
  const kinds: FormState["natHousingKind"][] = ["", "collective", "single_family", "multi_household"];
  const areas = ["84", "85.01", "90", "120"];
  const ratios: FormState["natHousingLandRatio"][] = ["", "within", "over"];
  const units: FormState["natHousingWithinUnits"][] = ["", "exists", "none"];

  it("전수 격자", () => {
    let passed = 0;
    for (const c of causes) for (const kind of kinds) for (const area of areas) for (const rural of [false, true])
      for (const ratio of ratios) for (const wu of units) {
        const f = house({
          ...c, areaSqm: area, isRuralRegion: rural, natHousingKind: kind, natHousingLandRatio: ratio, natHousingWithinUnits: wu,
          natHousingNonScaleBase: "100000000", natHousingNonScaleBaseGratuitous: "50000000",
        });
        if (step5(f) !== null) continue;
        passed++;
        const body = buildAcquisitionTaxBody(f);
        const parsed = acquisitionTaxInputSchema.safeParse(body);
        const natIssues = parsed.success ? [] : parsed.error.issues.filter((i) => String(i.path[0]).startsWith("natHousing"));
        expect(natIssues, JSON.stringify({ c, kind, area, rural, ratio, wu })).toEqual([]);
        expect(natHousingInputIssue(body as never), JSON.stringify({ c, kind, area, rural, ratio, wu })).toBeNull();
      }
    expect(passed).toBeGreaterThan(100);
  });
});

describe("⑧ ↔ ⑫ 격자 — §16 증축 × 다가구·단독 (판정 면적 = 기존 연면적 + 연면적 칸)", () => {
  it("전수 격자", () => {
    let passed = 0;
    for (const area of ["20", "50", "90"]) for (const gross of ["", "20", "40"]) for (const existing of ["40", "60"])
      for (const kind of ["", "collective", "single_family", "multi_household"] as FormState["natHousingKind"][])
        for (const wu of ["", "exists", "none"] as FormState["natHousingWithinUnits"][]) {
          const f = house({
            acquisitionCause: "extension", usageApprovalDate: "2026-06-01", constructionCost: "300000000", areaSqm: area,
            isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: "no",
            ruralHousingExistingArea: existing, ruralHousingGrossArea: gross,
            natHousingKind: kind, natHousingWithinUnits: wu, natHousingNonScaleBase: "100000000",
          });
          if (step5(f) !== null) continue;
          passed++;
          const body = buildAcquisitionTaxBody(f);
          const ctx = JSON.stringify({ area, gross, existing, kind, wu });
          expect(natHousingInputIssue(body as never), ctx).toBeNull();
          const parsed = acquisitionTaxInputSchema.safeParse(body);
          const natIssues = parsed.success ? [] : parsed.error.issues.filter((i) => String(i.path[0]).startsWith("natHousing"));
          expect(natIssues, ctx).toEqual([]);
        }
    expect(passed).toBeGreaterThan(20);
  });
});

describe("엔진 도달 — 계획서 §6 예시", () => {
  const engineOf = (f: FormState) => {
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
    expect(parsed.success).toBe(true);
    return calcAcquisitionTax((parsed.success ? parsed.data : {}) as unknown as AcquisitionTaxInput);
  };
  it("공동주택 84㎡ 농특세 0 · 86㎡ 1,000,000", () => {
    expect(engineOf(house({ natHousingKind: "collective" })).ruralSpecialTax).toBe(0);
    expect(engineOf(house({ areaSqm: "86", natHousingKind: "collective" })).ruralSpecialTax).toBe(1_000_000);
  });
  it("예시 1 — 단독 84㎡ 배율 초과 · 비서민 1억 → 농특세 200,000 · echo partial", () => {
    const r = engineOf(house({ natHousingKind: "single_family", natHousingLandRatio: "over", natHousingNonScaleBase: "100000000" }));
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.natHousingScope).toMatchObject({ mode: "partial", housingKind: "single_family", nonScaleTaxBase: 100_000_000, taxBase: 500_000_000 });
  });
  it("예시 2 — 다가구 가장 큰 가구 90㎡ · 이하 가구 있음 · 비서민 1.5억 → 농특세 300,000", () => {
    const r = engineOf(house({ areaSqm: "90", natHousingKind: "multi_household", natHousingWithinUnits: "exists", natHousingLandRatio: "within", natHousingNonScaleBase: "150000000" }));
    expect(r.ruralSpecialTax).toBe(300_000);
  });
  it("유형 미선택(직접 API 경로와 같은 legacy) 84㎡ — 농특세 0 · 86㎡ 1,000,000", () => {
    expect(engineOf(house({ natHousingKind: "" })).ruralSpecialTax).toBe(0);
    expect(engineOf(house({ areaSqm: "86" })).ruralSpecialTax).toBe(1_000_000);
  });
});
