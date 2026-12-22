/**
 * 공장 지방 이전 감면(지특법 §80) 후속 리뷰 anchor — docs/review/acquisition-reduction-followup-2026-12/report.md
 * AF-02 규칙 §8②4호 토지·건축물 동시 취득 · AF-07 조업일·철거일 선후 모순 · Q-2 §13①② 중과(과밀억제권역 안 취득)와 §80 모순
 */
import { describe, it, expect } from "vitest";
import { bought, fr } from "./business-fixtures";

describe("AF-02 규칙 §8②4호 — 토지와 건축물을 동시에 취득하면 6개월 안 사업 시작으로 판정", () => {
  it("기존 공장 토지 10억 + 건물 5억 동시 매입 2026-12-15 · 사업 시작 2027-01-10 · 착공 없음 → 토지분 34,000,000 · 교육세 3,400,000 · 6호 1,700,000 · 납부 6,900,000", () => {
    const r = bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: "yes", factoryRelocConstructionStartDate: undefined }));
    expect(r.factoryRelocDetail?.isEligible).toBe(true);
    expect(r.totalTax).toBe(46_000_000);
    expect(r.reductionAmount).toBe(34_000_000);
    expect(r.localEducationTaxReduction).toBe(3_400_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_700_000);
    expect(r.totalTaxAfterReduction).toBe(6_900_000);
  });
  it("동시 취득 — 사업 시작이 취득일부터 6개월(2027-06-15) 당일 성립 · 다음날 불성립(착공일과 무관)", () => {
    const at = (start: string) => bought("land", 1_000_000_000, fr({
      factoryRelocLandWithBuilding: "yes", factoryRelocNewBusinessStartDate: start, factoryRelocOldClosedDate: "2027-09-01", factoryRelocConstructionStartDate: "2026-12-20",
    })).factoryRelocDetail;
    expect(at("2027-06-15")?.isEligible).toBe(true);
    const late = at("2027-06-16");
    expect(late?.isEligible).toBe(false);
    expect(late?.ineligibleReasons.join(" ")).toContain("동시에 취득");
    expect(late?.ineligibleReasons.join(" ")).toContain("4호");
  });
  it("토지만 취득(아니오)이면 종전대로 착공일 판정 · 토지인데 동시 취득 여부 미응답은 입력 필요 · 정당한 사유면 묻지 않는다", () => {
    expect(bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: undefined })).factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("착공일");
    const un = bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: undefined })).factoryRelocDetail;
    expect(un?.isEligible).toBe(false);
    expect(un?.ineligibleReasons.join(" ")).toContain("(입력 필요) 토지를 건축물과 동시에 취득했는지");
    expect(bought("land", 1_000_000_000, fr({ factoryRelocLandWithBuilding: undefined, factoryRelocJustCause: true })).factoryRelocDetail?.isEligible).toBe(true);
    // 건축물 취득에는 묻지 않는다
    expect(bought("building", 500_000_000, fr({ factoryRelocLandWithBuilding: undefined })).factoryRelocDetail?.isEligible).toBe(true);
  });
});

describe("AF-07 규칙 §8②2호 — 조업 시작·중단일이 대도시 공장 철거·폐쇄일 뒤면 불성립(모순 입력)", () => {
  it("조업 2026-11-01 ~ 2027-12-01 · 철거 2027-03-31 → 불성립(실제 조업 최대 5개월) · 시작이 철거 뒤여도 불성립 · 같은 날은 성립", () => {
    const at = (start: string, stop: string) => bought("land", 1_200_000_000, fr({ factoryRelocOldOperationStartDate: start, factoryRelocOldOperationStopDate: stop })).factoryRelocDetail;
    const d2 = at("2026-11-01", "2027-12-01");
    expect(d2?.isEligible).toBe(false);
    expect(d2?.ineligibleReasons.join(" ")).toContain("철거·폐쇄일(2027-03-31) 뒤");
    expect(at("2027-05-01", "2027-12-01")?.isEligible).toBe(false);
    expect(at("2015-03-01", "2027-03-31")?.isEligible).toBe(true);
  });
});

describe("Q-2 — 지방세법 §13①② 중과(취득 부동산이 과밀억제권역 안)와 §80(과밀억제권역 밖으로 이전해 취득)은 함께 성립하지 않는다", () => {
  it("법인 과밀억제권역 공장 신설 중과(8%) 토지 5억 → §80 불성립 · 납부 45,000,000", () => {
    const r = bought("land", 500_000_000, { ...fr(), isMetropolitanCongestion: true, isNonUrbanFactory: true, factoryComponent: "land" });
    expect(r.appliedRate).toBe(0.08);
    expect(r.factoryRelocDetail?.isEligible).toBe(false);
    expect(r.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("과밀억제권역");
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(45_000_000);
  });
  it("§13② 대도시 법인(설립 5년 이내) 건축물 8억 → §80 불성립 · 납부 78,400,000", () => {
    const r = bought("building", 800_000_000, { ...fr(), isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true });
    expect(r.factoryRelocDetail?.isEligible).toBe(false);
    expect(r.totalTaxAfterReduction).toBe(78_400_000);
  });
  it("중과가 걸리지 않아도 「과밀억제권역 소재」라고 입력하면 불성립 · 입력하지 않으면 성립(C1)", () => {
    expect(bought("land", 1_200_000_000, { ...fr(), isMetropolitanCongestion: true }).factoryRelocDetail?.isEligible).toBe(false);
    expect(bought("land", 1_200_000_000, fr()).factoryRelocDetail?.isEligible).toBe(true);
  });
  it("불성립 사유가 가리키는 단계 이름은 ⑧·카드 안내와 같은 「법인·특수」(그 칸이 있는 STEPS[4]) — 「1단계」(취득 정보)가 아니다", () => {
    const why = bought("land", 1_000_000_000, { ...fr(), isMetropolitanCongestion: true }).factoryRelocDetail?.ineligibleReasons.join(" ") ?? "";
    expect(why).toContain("「법인·특수」 단계의 「과밀억제권역 소재」·「공장 신설·증설 (§13①)」");
    expect(why).not.toContain("1단계");
  });
});

describe("AF-10 규칙 §8②2호 조업 기간 — 초일 산입 여부로 해석이 갈리는 날에만 확인 필요 고지", () => {
  const at = (start: string, stop: string, leased: "yes" | "no" = "no") =>
    bought("land", 1_200_000_000, fr({ factoryRelocOldLeased: leased, factoryRelocOldOperationStartDate: start, factoryRelocOldOperationStopDate: stop })).factoryRelocDetail;
  const NOTE = "초일";
  it("조업 시작 2026-06-01 · 중단 2026-11-30(만료일 2026-12-01 전날) → 불성립 유지 + 「초일을 넣어 세면 충족 — 확인 필요」", () => {
    const d = at("2026-06-01", "2026-11-30");
    expect(d?.isEligible).toBe(false);
    expect(d?.ineligibleReasons.join(" ")).toContain("2호");
    expect(d?.warnings.join(" ")).toContain(NOTE);
    expect(d?.warnings.join(" ")).toContain("2026-11-30");
    expect(d?.warnings.join(" ")).toContain("확인 필요");
  });
  it("중단 2026-12-01(두 해석 모두 충족) → 성립 · 조업 기간 확인 필요 고지 없음 / 2026-11-29(두 해석 모두 미충족) → 불성립 · 고지 없음", () => {
    const ok = at("2026-06-01", "2026-12-01");
    expect(ok?.isEligible).toBe(true);
    expect(ok?.warnings.join(" ")).not.toContain(NOTE);
    expect(ok?.warnings.join(" ")).not.toContain("조업 기간");
    const no = at("2026-06-01", "2026-11-29");
    expect(no?.isEligible).toBe(false);
    expect(no?.warnings.join(" ")).not.toContain(NOTE);
  });
  it("임차 2년 — 시작 2024-12-01 · 중단 2026-11-30 불성립 + 고지 · 2026-12-01 성립 · 고지 없음", () => {
    const d = at("2024-12-01", "2026-11-30", "yes");
    expect(d?.isEligible).toBe(false);
    expect(d?.warnings.join(" ")).toContain(NOTE);
    const ok = at("2024-12-01", "2026-12-01", "yes");
    expect(ok?.isEligible).toBe(true);
    expect(ok?.warnings.join(" ")).not.toContain(NOTE);
  });
  it("월말 시작 — 2026-08-31 + 6개월: 두 해석 모두 만료일 2027-02-28이라 전날(02-27)도 갈리지 않는다 → 고지 없음", () => {
    const d = at("2026-08-31", "2027-02-27");
    expect(d?.isEligible).toBe(false);
    expect(d?.warnings.join(" ")).not.toContain(NOTE);
    expect(at("2026-08-31", "2027-02-28")?.isEligible).toBe(true);
  });
});
