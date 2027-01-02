/**
 * Anchor — 상증령 §68③ 요건 판정 (가업상속공제 없이 연부연납 20년, 별지 제9호 리뷰 N-60 · Q-15 사용자 결정 2026-12-25)
 *
 * 근거(현행 2026.10.1. 시행본 원문): 1호 중소·중견 / 2호가목 40%(상장 20%) 5년 이상 계속 보유 / 2호나목 5년 이상 계속 경영 +
 * 대표이사 재직 1) 30% 이상 2) 5년 이상 + 상속인 승계 3) 소급 5년 중 3년 이상 / 3호 18세·임원·대표이사.
 */
import { describe, expect, it } from "vitest";
import {
  unmetInstallmentFbRequirements as unmet,
  type InstallmentFbRequirementFacts,
} from "@/lib/tax-engine/credits/installment-family-business";

const MET: InstallmentFbRequirementFacts = {
  deathDate: "2026-03-04", // 당일까지 세므로 2021-03-05부터 만 5년
  isSmeOrMedium: true,
  businessType: "unlisted",
  sharePercent: 40,
  shareHeldSince: "2021-03-05",
  managedSince: "2021-03-05",
  ceoFrom: "2021-03-05",
  heirSucceededCeo: false,
  heirIsAdult: true,
  heirOfficerByDeadline: true,
  heirCeoWithinTwoYears: true,
};
const only = (over: Partial<InstallmentFbRequirementFacts>) => unmet({ ...MET, ...over });

describe("상증령 §68③ 각 호", () => {
  it("모두 갖춤 — 5년째 되는 날이 상속개시일", () => {
    expect(only({})).toEqual([]);
  });

  it("1호·3호는 하나만 빠져도 못 갖춘다", () => {
    expect(only({ isSmeOrMedium: false })).toEqual(["중소기업 또는 중견기업(1호)"]);
    expect(only({ heirIsAdult: false })).toHaveLength(1);
    expect(only({ heirOfficerByDeadline: false })).toHaveLength(1);
    expect(only({ heirCeoWithinTwoYears: false })).toHaveLength(1);
  });

  it("2호가목 지분 — 비상장 40% · 상장 20% · 5년 보유, 개인기업은 지분을 보지 않는다", () => {
    expect(only({ sharePercent: 39.99 })).toHaveLength(1);
    expect(only({ businessType: "listed", sharePercent: 20 })).toEqual([]);
    expect(only({ businessType: "listed", sharePercent: 19.99 })[0]).toContain("20% 이상");
    expect(only({ shareHeldSince: "2021-03-06" })).toHaveLength(1);
    expect(only({ businessType: "individual", sharePercent: undefined, shareHeldSince: undefined })).toEqual([]);
  });

  it("2호나목 경영 5년 — 하루 모자라면 못 갖춘다", () => {
    expect(only({ managedSince: "2021-03-06", ceoFrom: "2021-03-06" })).toEqual(["피상속인 5년 이상 계속 경영(2호나목)"]);
  });

  describe("2호나목 대표이사 재직 — 셋 중 하나", () => {
    // 영위 2006-03-05 ~ 2026-03-04 (7,305일 · 30% = 2,191.5일)
    const long = { managedSince: "2006-03-05" };
    it("1) 영위기간의 30% 이상", () => {
      expect(only({ ...long, ceoFrom: "2006-03-05", ceoTo: "2012-03-04" })).toEqual([]); // 2,192일(퇴임일까지)
      expect(only({ ...long, ceoFrom: "2006-03-05", ceoTo: "2012-03-02" })).toEqual(["피상속인 대표이사 재직 기간(2호나목)"]); // 2,190일
    });
    it("2) 5년 이상은 상속인이 승계해 계속 재직한 때만", () => {
      const fiveYears = { ...long, ceoFrom: "2006-03-05", ceoTo: "2011-03-04" };
      expect(only({ ...fiveYears, heirSucceededCeo: false })).toHaveLength(1);
      expect(only({ ...fiveYears, heirSucceededCeo: true })).toEqual([]);
      expect(only({ ...long, ceoFrom: "2006-03-05", ceoTo: "2011-03-03", heirSucceededCeo: true })).toHaveLength(1);
    });
    it("3) 상속개시일부터 소급 5년 중 3년 이상", () => {
      expect(only({ ...long, ceoFrom: "2023-03-05" })).toEqual([]);
      expect(only({ ...long, ceoFrom: "2023-03-06" })).toHaveLength(1);
    });
    it("3) 3년은 역으로 센다 — 상속개시일 직전 3년에 윤일이 있어도 하루 모자라지 않는다", () => {
      const f = { deathDate: "2025-01-09", managedSince: "1990-01-01", shareHeldSince: "1990-01-01", ceoFrom: "2020-03-01" };
      expect(only({ ...f, ceoTo: "2023-02-28" })).toEqual([]);
      expect(only({ ...f, ceoTo: "2023-02-27" })).toHaveLength(1);
      // 소급 5년 구간 밖(2020-01-10 전) 재직은 세지 않는다
      expect(only({ ...f, ceoFrom: "2018-01-01", ceoTo: "2023-01-08" })).toHaveLength(1);
      expect(only({ ...f, ceoFrom: "2018-01-01", ceoTo: "2023-01-09" })).toEqual([]);
    });
    it("재직 시작일이 없으면 못 갖춘다", () => {
      expect(only({ ceoFrom: undefined })).toEqual(["피상속인 대표이사 재직 기간(2호나목)"]);
    });
  });
});
