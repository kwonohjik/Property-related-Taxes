/**
 * 생애최초 감면의 §13의2 중과 배제(lift) × 다른 §180 감면 — 취득세 감면 후속 리뷰 2026-12-22 AF-04(X-01)
 *
 * 지방세특례제한법 §36의3① 「… 지방세를 감면(이 경우 「지방세법」 제13조의2의 세율을 적용하지 아니한다)한다」 — 중과 배제는
 * 생애최초 감면을 적용할 때만이다. 다른 감면(지방 미분양 §33의3④ 등)을 고르면 중과세율로 산출한 세액에서 감면해야 하므로
 * 「생애최초 적용(기본세율)」과 「다른 감면 적용(중과세율)」 두 시나리오의 감면 뒤 취득세를 견주어 하나만 적용한다(§180).
 * 종전에는 lift 계산(1%) 안에서 미분양이 생애최초를 이겨 「1% 세율 + 미분양 감면」이라는 어느 쪽도 아닌 세액이 나왔다.
 *
 * 시료: 개인 · 비조정 · houseCountAfter 3(주거용 오피스텔 2채 — §13의3 주택 수 가산, §36의3 주택 소유엔 불포함) · 수도권 밖 · 84㎡ · 2026-06-01
 */
import { describe, it, expect } from "vitest";
import { house, unsold } from "./regional-housing-fixtures";
import { replBuy } from "../_helpers/replacement";

const base = { houseCountAfter: 3, isRegulatedArea: false, isMetropolitanRegion: false, areaSqm: 84 } as const;
const both = (price: number, ordinance: number) =>
  house(price, "2026-06-01", { ...base, isFirstHome: true, ...unsold({ unsoldAptOrdinanceRate: ordinance }) });

describe("AF-04 생애최초 lift × 지방 미분양(§33의3④) — 두 시나리오 비교", () => {
  it("6억·조례 25%: 생애최초(1% 6,000,000 − 2,000,000) 4,600,000 < 미분양(8% 48,000,000 × 50%) 25,200,000 → 생애최초", () => {
    const r = both(600_000_000, 0.25);
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
    // 미분양 상세는 「중복 감면 배제」 — lift 계산의 세액(1%)으로 구한 판정액을 「더 큰 생애최초」와 견주는 문구를 쓰지 않는다
    expect(r.unsoldAptDetail?.isEligible).toBe(false);
    expect(r.unsoldAptDetail?.amount).toBe(0);
    const reason = r.unsoldAptDetail?.ineligibleReasons.at(-1) ?? "";
    expect(reason.startsWith("요건은 충족하지만")).toBe(true);
    expect(reason).toContain("제13조의2");
    expect(reason).not.toContain("더 큰 생애최초");
    const w = r.warnings.join("\n");
    expect(w).toContain("지방 미분양 아파트 감면은 「지방세법」 제13조의2의 중과세율(8%)로 산출한 세액에서 감면해 감면 뒤 취득세가 24,000,000원 — 생애최초 감면(감면 뒤 취득세 4,000,000원)을 적용합니다");
    expect(w).not.toContain("지방 미분양 아파트 감면 적용");
    expect(w).toContain("생애최초 주택 취득 감면 적용");
  });

  it("5억·조례 25%: 생애최초 3,500,000 (종전 미분양이 1% 세액에서 이겨 3,250,000)", () => {
    const r = both(500_000_000, 0.25);
    expect(r.reductionType).toBe("first_home");
    expect(r.totalTaxAfterReduction).toBe(3_500_000);
  });

  it("6억·조례 10%: 생애최초 4,600,000", () => {
    const r = both(600_000_000, 0.1);
    expect(r.reductionType).toBe("first_home");
    expect(r.totalTaxAfterReduction).toBe(4_600_000);
  });

  it("4억·조례 25%(회귀 — 종전에도 생애최초 2,400,000): 1% 세액 기준의 거짓 동액 고지(2,000,000원)는 더 이상 나오지 않는다", () => {
    const r = both(400_000_000, 0.25);
    expect(r.reductionType).toBe("first_home");
    expect(r.totalTaxAfterReduction).toBe(2_400_000);
    expect(r.warnings.join("\n")).not.toContain("감면세액이 생애최초 감면과 같습니다");
  });

  it("대조군: 생애최초 없이 미분양만 → 8% 중과 세액에서 50% · 납부 25,200,000", () => {
    const r = house(600_000_000, "2026-06-01", { ...base, ...unsold({ unsoldAptOrdinanceRate: 0.25 }) });
    expect(r.appliedRate).toBe(0.08);
    expect(r.reductionType).toBe("unsold_apt");
    expect(r.totalTaxAfterReduction).toBe(25_200_000);
  });

  it("대조군: 중과가 없는 1주택은 lift가 없어 한 계산 안의 §180 비교 그대로 — 5억·조례 25% 미분양 2,500,000 > 생애최초 2,000,000", () => {
    const r = house(500_000_000, "2026-06-01", { areaSqm: 84, isFirstHome: true, ...unsold({ unsoldAptOrdinanceRate: 0.25 }) });
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionType).toBe("unsold_apt");
    expect(r.reductionAmount).toBe(2_500_000);
  });
});

describe("AF-04 보완 — §180 단서 1차 감면(§73) 뒤 생애최초를 함께 적용한 lift 계산", () => {
  it("3주택 · 4억 · 보상금 1억 · §73 + 생애최초 → §73 3,000,000 + 생애최초 2,000,000 함께 · 「하나만 적용」 비교 고지 없음", () => {
    // 생애최초 없이: 8% 32,000,000 − §73 8,000,000 = 24,000,000 / 함께: 1% 4,000,000 − §73 1,000,000 − 생애최초 2,000,000 = 1,000,000
    const r = replBuy(400_000_000, 100_000_000, "2025-06-01", { houseCountAfter: 3, isFirstHome: true, areaSqm: 84 });
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionType).toBe("replacement");
    expect(r.stackedReduction?.type).toBe("first_home");
    expect(r.stackedReduction?.amount).toBe(2_000_000);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_300_000);
    const w = r.warnings.join("\n");
    expect(w).not.toContain("하나만 적용");
    expect(w).not.toContain("토지수용 대체취득 감면은 「지방세법」 제13조의2의 중과세율");
    // 순차 적용 고지(§180 단서)는 그대로
    expect(w).toContain("토지수용 대체취득(§73) 면제와 다른 감면을 함께 적용했습니다");
  });
});

