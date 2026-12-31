/**
 * anchor: SR1225-81 — §104⑤ 크로스 합산 화면이 편입한 부동산 결과의 §104⑧ 완화 병기 금액을 합산 금액처럼 보였다 (계획서 E §2.2 — PR E1).
 * 병기 금액은 부동산 신고만 완화 조건으로 다시 계산한 값이다. 합산을 완화 조건으로 다시 계산하지는 않는다 — 문장으로 구분한다.
 */
import { describe, expect, it } from "vitest";
import { crossLawChangeNotices } from "@/lib/calc/cross-104-5-api";
import { withSurchargeReliefReference } from "@/lib/tax-engine/transfer-surcharge-relief";

const realEstate = () =>
  withSurchargeReliefReference(
    {
      determinedTax: 272_560_000,
      localIncomeTax: 27_256_000,
      totalTax: 299_816_000,
      lawChangeNotices: [{ id: "surcharge_relief", tag: "확인 필요", label: "다주택 중과 가산율 한시 완화", text: "원칙 가산율로 계산합니다.", legalBasis: "소득세법 §104 ⑧" }],
    } as Parameters<typeof withSurchargeReliefReference>[0],
    { determinedTax: 222_810_000, localIncomeTax: 32_231_000, totalTax: 255_041_000 },
  );

describe("SR1225-81 크로스 합산 — 편입한 부동산 결과의 완화 병기", () => {
  it("E1-81 병기 금액 앞에 「편입한 부동산 신고만 다시 계산한 금액으로」", () => {
    const [n] = crossLawChangeNotices({}, realEstate());
    expect(n.text).toContain("완화 대상으로 계산하면 편입한 부동산 신고만 다시 계산한 금액으로 결정세액 222,810,000원");
  });
  it("부동산 결과 화면의 문장은 그대로다", () => {
    expect(realEstate().lawChangeNotices?.[0].text).toContain("완화 대상으로 계산하면 결정세액 222,810,000원");
  });
});
