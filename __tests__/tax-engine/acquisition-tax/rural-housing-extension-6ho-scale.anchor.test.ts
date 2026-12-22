/**
 * Q-1 (UL-01·G2-01 · 사용자 결정 (b) 2026-12-22) — §16 카드를 켠 증축은 1단계 면적 칸이 「증축분」이라,
 * 6호 농어촌특별세 국민주택 규모(농어촌특별세법 시행령 §4⑤ → 「주택법」 제2조제6호 「1호(戶) 또는 1세대당 85제곱미터 이하」)
 * 판정은 증축 후 전체 연면적(기존 연면적 칸 + 증축분)으로 한다 + 판정 단위 「확인 필요」 고지.
 * §16을 끈 증축은 1단계 라벨대로 전체 면적이 들어오므로 현행(입력 면적 그대로).
 */
import { describe, it, expect } from "vitest";
import { built, rural } from "./regional-housing-fixtures";

const ext = { acquisitionCause: "extension" as const };

describe("Q-1 §16 증축 — 6호 국민주택 규모는 증축 후 전체 연면적", () => {
  it("기존 60 + 증축 50 = 110㎡ · 공사비 3억 2026-06-01 → 6호 600,000 − 280,000 = 320,000 · 합계 6,400,000", () => {
    const r = built(300_000_000, "2026-06-01", { ...ext, ...rural({ ruralHousingExistingArea: 60, areaSqm: 50 }) });
    expect(r.ruralHousingDetail?.isEligible).toBe(true);
    expect(r.ruralSpecialTax).toBe(600_000);
    expect(r.ruralSpecialTaxReduction).toBe(280_000);
    expect(r.totalTaxAfterReduction).toBe(6_400_000);
    const notice = r.warnings.find((w) => w.includes("증축 후 연면적 110㎡") && w.includes("국민주택 규모"));
    expect(notice).toBeDefined();
    expect(notice).toContain("확인 필요");
  });
  it("기존 40 + 증축 50 = 90㎡ → 85㎡ 초과 6,400,000 / 읍·면(100㎡) → 6호 비과세 6,080,000", () => {
    expect(built(300_000_000, "2026-06-01", { ...ext, ...rural({ ruralHousingExistingArea: 40, areaSqm: 50 }) }).totalTaxAfterReduction).toBe(6_400_000);
    const rr = built(300_000_000, "2026-06-01", { ...ext, isRuralRegion: true, ...rural({ ruralHousingExistingArea: 40, areaSqm: 50 }) });
    expect(rr.ruralSpecialTax).toBe(0);
    expect(rr.totalTaxAfterReduction).toBe(6_080_000);
  });
  it("기존 30 + 증축 50 = 80㎡ → 국민주택 규모 이하 · 6호 0 · 합계 6,080,000", () => {
    const r = built(300_000_000, "2026-06-01", { ...ext, ...rural({ ruralHousingExistingArea: 30, areaSqm: 50 }) });
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(6_080_000);
  });
  it("형제 — §16을 끈 증축 50㎡ 입력은 입력 면적 그대로(6호 0) · 고지 없음", () => {
    const r = built(300_000_000, "2026-06-01", { ...ext, areaSqm: 50, ruralHousingExistingArea: 60 });
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.warnings.some((w) => w.includes("증축 후 연면적") && w.includes("국민주택 규모"))).toBe(false);
  });
  it("형제 — §16 신축(증축 아님) 120㎡는 입력 면적 그대로 6호 판정 · 고지 없음", () => {
    const r = built(300_000_000, "2026-06-01", rural({ areaSqm: 120 }));
    expect(r.ruralSpecialTax).toBe(600_000);
    expect(r.warnings.some((w) => w.includes("증축 후 연면적") && w.includes("국민주택 규모"))).toBe(false);
  });
});

describe("AF-20 부칙 제16041호 제9조① 종전 면적 기준 고지 — 증축은 합산 면적으로", () => {
  const addenda = (ws: string[] | undefined) => (ws ?? []).some((w) => w.includes("부칙 제9조①"));
  it("증축 기존 100 + 60 = 160㎡ → 불성립 + 종전 기준 고지", () => {
    const d = built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 60 }) }).ruralHousingDetail;
    expect(d?.isEligible).toBe(false);
    expect(addenda(d?.warnings)).toBe(true);
  });
  it("형제 — 신축 160㎡ 고지 유지 · 증축 100 + 50 = 150㎡ 고지 없음 · 신축 150㎡ 고지 없음", () => {
    expect(addenda(built(100_000_000, "2026-04-01", rural({ areaSqm: 160 })).ruralHousingDetail?.warnings)).toBe(true);
    expect(addenda(built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 50 }) }).ruralHousingDetail?.warnings)).toBe(false);
    expect(addenda(built(100_000_000, "2026-04-01", rural({ areaSqm: 150 })).ruralHousingDetail?.warnings)).toBe(false);
  });
});
