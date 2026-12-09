/**
 * §42 재산사용·용역제공 — 행위시법 게이트(상증령 §32(신) 시행 2016.2.5.).
 *
 * 상증령 부칙(대통령령 제26960호) 제2조·제8조: 시행(2016.2.5.) 이후 증여받는 경우부터 적용, 그 전 증여분은 종전 규정.
 * 종전(구 상증령 §31의9)은 재산 사용=재산가액 1억원 이상 · 용역=통상 대가 1천만원 이상 요건이 달라 현행 산식으로 계산할 수 없다.
 * §42의2(조직변경)는 구 영 §31의9①5호(30% 이상 «이거나» 3억원 이상) ≡ 현행 min(30%, 3억)이라 막지 않는다 — 이 파일이 그 «안 막음»도 고정한다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { calcPropertyServiceUseGift } from "@/lib/tax-engine/gift-deemed/property-service-use";
import { PSU_ERA_FROM, resolvePsuEraExclusion } from "@/lib/tax-engine/gift-deemed/property-service-use-era";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

function endToEnd(form: DeemedFormState) {
  const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
  const parsed = deemedGiftInputSchema.safeParse(body);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return calcDeemedGift(parsed.data as DeemedGiftInput)!;
}
const PSU = (giftDate: string, extra: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED, type: "property_service_use", giftDate, psuSubType: "free_use", psuMarketValue: "20,000,000", ...extra,
});
const OC = (giftDate: string): DeemedFormState => ({
  ...INITIAL_DEEMED, type: "org_change", giftDate, ocSubType: "value_change", ocBaseValue: "2,000,000,000",
  ocPreValue: "1,000,000,000", ocPostValue: "2,000,000,000",
});

describe("§42 시행일 경계", () => {
  it("[E-0] 경계 상수 = 상증령 §32(신) 시행일", () => {
    expect(PSU_ERA_FROM).toBe("2016-02-05");
  });
  it("[E-1] 🔴 2016-02-04 증여 — ⑧이 막고 엔진도 던진다", () => {
    expect(validateDeemedInput(PSU("2016-02-04"))).toContain("2016.2.5. 전 증여");
    expect(() => endToEnd(PSU("2016-02-04"))).toThrow(/2016\.2\.5\. 전 증여/);
  });
  it("[E-2] 짝 — 2016-02-05 증여는 현행 기준으로 계산 (무상 2천만원)", () => {
    expect(validateDeemedInput(PSU("2016-02-05"))).toBeNull();
    expect(endToEnd(PSU("2016-02-05")).deemedGiftValue).toBe(20_000_000);
  });
  it("[E-3] 🔴 2015-06-01 증여 — 저가·고가도 막는다", () => {
    const low = PSU("2015-06-01", { psuSubType: "low_price", psuMarketValue: "100,000,000", psuConsideration: "50,000,000" });
    expect(validateDeemedInput(low)).toContain("종전 규정");
    expect(() => endToEnd(low)).toThrow(/종전 규정/);
  });
  it("[E-4] 엔진 직접 호출 — giftDate 미전달은 현행으로 본다(종전 동작·회귀 0)", () => {
    expect(calcPropertyServiceUseGift({ subType: "free_use", marketValue: 20_000_000 }).deemedGiftValue).toBe(20_000_000);
    expect(() => calcPropertyServiceUseGift({ subType: "free_use", marketValue: 20_000_000, giftDate: new Date("2016-02-04") })).toThrow();
  });
  it("[E-5] 술어 단위 — 미전달·경계", () => {
    expect(resolvePsuEraExclusion(undefined)).toBeUndefined();
    expect(resolvePsuEraExclusion("2016-02-04")).toBeDefined();
    expect(resolvePsuEraExclusion("2016-02-05")).toBeUndefined();
  });
});

describe("§42의2 는 막지 않는다 (구 영 §31의9①5호 ≡ 현행 §32의2②)", () => {
  it("[E-6] 2015-06-01·2016-01-15 조직변경도 현행 산식 그대로 계산", () => {
    expect(validateDeemedInput(OC("2015-06-01"))).toBeNull();
    expect(endToEnd(OC("2015-06-01")).deemedGiftValue).toBe(1_000_000_000);
    expect(endToEnd(OC("2016-01-15")).deemedGiftValue).toBe(1_000_000_000);
  });
});
