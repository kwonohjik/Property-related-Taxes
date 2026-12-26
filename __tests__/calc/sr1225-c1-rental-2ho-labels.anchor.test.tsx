/**
 * 묶음 C1 — 술어 경계(SR1225-18 C1-18e · C1-18g · C1-18h)와 문구(SR1225-15 · 19 · 21 · 64 · 67 · 70) anchor.
 *
 * - C1-18e 장기일반으로 등록한 도시형 생활주택인 아파트는 민간임대주택에 관한 특별법 §6⑤(2021.3.16. 시행) · §6①11호(2021.5.17. 시행)
 *   도시형 괄호 뒤 말소가 단서 · 사목의 말소가 아니다 — 앞날은 대상, 그날부터는 아니다.
 * - C1-67 ⑳ 기준시가 초과 문구는 원 단위로 쓴다(6.00억원으로 반올림돼 초과가 안 보였다).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { provisoAddenda5Target } from "@/lib/tax-engine/rental-cancellation-deeming";
import { getRentalTypeLabel } from "@/lib/tax-engine/multi-house-surcharge-count";
import { buildFailMessage } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/fail-messages";
import type { HouseInfo } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { RentalUnitInput } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/types";
import { HouseEntryRentalTypeSection } from "@/components/calc/transfer/HouseEntryRentalTypeSection";
import { rentalTerminatedTypeInScope } from "@/lib/calc/rental-terminated-type-scope";

const ts = (d: string) => Date.parse(`${d}T00:00:00Z`);
const urbanLongTermApt = {
  id: "h2",
  isLongTermRental: true,
  rentalType: "A",
  isApartment: true,
  isUrbanLifeHousingApartment: true,
  terminatedRegistrationType: "long_term_general",
  rentalRegistrationDate: new Date("2016-06-01"),
} as unknown as HouseInfo;

describe("C1-18e 도시형 장기일반 아파트의 말소일 경계 (SR1225-18)", () => {
  it("자동말소 2021-03-15 → 대상 / 03-16 → 아님", () => {
    expect(provisoAddenda5Target(urbanLongTermApt, ts("2021-03-15"), "auto")).toBe(true);
    expect(provisoAddenda5Target(urbanLongTermApt, ts("2021-03-16"), "auto")).toBe(false);
  });
  it("자진말소 2021-05-16 → 대상 / 05-17 → 아님", () => {
    expect(provisoAddenda5Target(urbanLongTermApt, ts("2021-05-16"), "voluntary")).toBe(true);
    expect(provisoAddenda5Target(urbanLongTermApt, ts("2021-05-17"), "voluntary")).toBe(false);
  });
  it("짝: 단기로 등록한 도시형 아파트는 날짜와 무관하게 대상", () => {
    const short = { ...urbanLongTermApt, terminatedRegistrationType: "short_term" } as HouseInfo;
    expect(provisoAddenda5Target(short, ts("2024-06-01"), "auto")).toBe(true);
  });
});

describe("C1-18h 부칙 제5조① 「이 법 시행 당시」 — 2020.8.18. 이후 등록분은 대상이 아니다 (SR1225-18 · V-C1-04)", () => {
  // 가목 비아파트 · 말소 전 유형 단기 · 자동말소 — 등록일만 다르다
  const shortNonApt = (registered: string) =>
    ({
      id: "h1", isLongTermRental: true, rentalType: "A", isApartment: false, terminatedRegistrationType: "short_term",
      rentalRegistrationDate: new Date(registered), rentalRegisteredDate: new Date(registered),
    }) as unknown as HouseInfo;
  it("엔진: 등록 2020-08-18 → 대상 아님 / 2020-08-17 → 대상", () => {
    expect(provisoAddenda5Target(shortNonApt("2020-08-18"), ts("2024-06-01"), "auto")).toBe(false);
    expect(provisoAddenda5Target(shortNonApt("2020-08-17"), ts("2024-06-01"), "auto")).toBe(true);
  });
  it("⑤ · ⑧ · ④ · ⑫ 범위: 등록 2020-08-18 → 묻지 않는다 / 2020-08-17 → 묻는다", () => {
    const facts = (registered: string) => ({
      isLongTermRental: true, rentalType: "A", isApartment: false, rentalCancellationReason: "auto", rentalCancelledDate: "2024-06-01",
      rentalRegistrationDate: registered, rentalRegisteredDate: registered,
    });
    expect(rentalTerminatedTypeInScope(facts("2020-08-18"))).toBe(false);
    expect(rentalTerminatedTypeInScope(facts("2020-08-17"))).toBe(true);
  });
});

describe("C1-18g ⑤ 명부 사목 행 — 화면에 없는 도시형 값으로 말소 전 유형을 묻지 않는다 (V-C1-03)", () => {
  afterEach(cleanup);
  const row = (over: Record<string, unknown>) =>
    ({
      id: "h1", isLongTermRental: true, rentalType: "G", saMokBaseArticle: "가", isApartment: true, isUrbanLifeHousingApartment: true,
      rentalRegistrationDate: "2016-06-01", rentalRegisteredDate: "2016-06-01", ...over,
    }) as never;
  it("3호 미선언 → 라디오 없음 / 3호 선언(계산기) → 라디오", () => {
    render(<HouseEntryRentalTypeSection house={row({})} idPrefix="a" onUpdate={() => {}} rosterTaxIncentiveSent />);
    expect(screen.queryByTestId("rental-terminated-type-a")).toBeNull();
    render(<HouseEntryRentalTypeSection house={row({ isTaxIncentiveRental: true })} idPrefix="b" onUpdate={() => {}} rosterTaxIncentiveSent />);
    expect(screen.getByTestId("rental-terminated-type-b")).toBeTruthy();
  });
  it("1주택 판정 메뉴(3호 칸을 싣지 않는다) → 3호 선언이어도 라디오 없음", () => {
    render(<HouseEntryRentalTypeSection house={row({ isTaxIncentiveRental: true })} idPrefix="c" onUpdate={() => {}} rosterTaxIncentiveSent={false} />);
    expect(screen.queryByTestId("rental-terminated-type-c")).toBeNull();
  });
});

describe("C1-67 ⑳ 기준시가 초과 문구 (SR1225-67)", () => {
  it("600,000,001원 → 「입력값: 600,000,001원」", () => {
    const msg = buildFailMessage("STANDARD_PRICE_EXCEEDED", 0, "가", 5, 600_000_000, {
      standardPriceAtRentalStart: 600_000_001,
    } as RentalUnitInput);
    expect(msg).toContain("6억원 초과");
    expect(msg).toContain("입력값: 600,000,001원");
  });
});

describe("유형 라벨 (SR1225-19 · 70)", () => {
  it("마 · 바목은 연수를 이름에서 빼고, 사목은 자진말소 후 1년 이내 양도", () => {
    expect(getRentalTypeLabel("E")).toBe("마. 장기일반 매입임대");
    expect(getRentalTypeLabel("F")).toBe("바. 장기일반 건설임대");
    expect(getRentalTypeLabel("G")).toBe("사. 자진말소 후 1년 이내 양도");
  });
});

describe("요건 칩 문구 (SR1225-15 · 19 · 21 · 64)", () => {
  afterEach(cleanup);
  const show = (rentalType: string) =>
    render(
      <HouseEntryRentalTypeSection
        house={{ id: "h", isLongTermRental: true, rentalType } as never}
        idPrefix="t"
        onUpdate={() => {}}
      />,
    );
  it("다목 — 「2호 이상 임대(지역 무관)」", () => {
    show("C");
    expect(screen.getByText("2호 이상 임대(지역 무관)")).toBeTruthy();
    expect(screen.queryByText(/같은 시·군 2호 이상 보유/)).toBeNull();
  });
  it("라목 — 5호 칩 설명 · 아파트 칩은 단기민간임대주택까지 · 2020.10.7. 이후 양도분", () => {
    show("D");
    expect(screen.getByText(/가목 5호 이상 또는 같은 시·군의 나목 2호 이상이 있으면 합산합니다/)).toBeTruthy();
    expect(screen.getByText("2020.7.11 이후 등록한 아파트 또는 단기민간임대주택 (결격) — 2020.10.7. 이후 양도분")).toBeTruthy();
  });
  it("마목 — 아파트 칩 · 단기→장기 칩에 2020.10.7. 이후 양도분", () => {
    show("E");
    expect(screen.getByText("2020.7.11 이후 등록 아파트 (결격) — 2020.10.7. 이후 양도분")).toBeTruthy();
    expect(screen.getByText("단기→장기 변경신고분(2020.7.11 이후) (결격) — 2020.10.7. 이후 양도분")).toBeTruthy();
  });
  it("사목 — 「자진말소일」", () => {
    show("G");
    expect(screen.getByText("자진말소일")).toBeTruthy();
  });
});
