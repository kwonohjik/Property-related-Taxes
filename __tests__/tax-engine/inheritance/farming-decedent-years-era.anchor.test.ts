/**
 * 영농상속공제 피상속인 종사·경영 기간 — 상속개시일에 따라 2년 / 8년 (리뷰 N-27)
 *
 * 근거: 상증령 §16②1호가·2호가 「8년」은 대통령령 제33278호(2023.2.28. 시행)부터이고,
 * 부칙 제11조 「이 영 시행 전에 상속이 개시된 경우 … 종전의 규정에 따른다」(종전 = 2년).
 * 수용등 1년 간주(§16②1호가 단서)는 대통령령 제30391호(2020.2.11.) 부칙 제2조 — 시행 이후 상속개시분.
 */
import { describe, expect, it } from "vitest";

import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import {
  isFarmingExpropriationDeemed,
  resolveFarmingDecedentYears,
} from "@/lib/tax-engine/data/farming-deduction-limit";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const unmet: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: false,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const corporate: FarmingInheritanceInput = {
  ...unmet,
  type: "corporate",
  decedentCorporateMet: false,
  heirCorporateOfficer: true,
};

describe("N-27 — 종사 기간 연수는 상속개시일로 갈린다", () => {
  it.each([
    ["2016-01-01", 2],
    ["2022-06-01", 2],
    ["2023-01-01", 2],
    ["2023-02-27", 2],
    ["2023-02-28", 8],
    ["2026-06-01", 8],
    [undefined, 8],
    ["", 8],
  ] as const)("%s → %i년", (deathDate, years) => {
    expect(resolveFarmingDecedentYears(deathDate)).toBe(years);
  });

  it.each([
    ["2023-02-27", 2],
    ["2023-02-28", 8],
  ] as const)("탈락 사유에 그 시기의 연수를 적는다 — %s", (deathDate, years) => {
    expect(evaluateFarmingForDeduction(unmet, deathDate).reasons).toEqual([
      `§16②1호가 — 피상속인 ${years}년 직접 영농 종사 미충족`,
    ]);
    expect(evaluateFarmingForDeduction(corporate, deathDate).reasons).toEqual([
      `§16②2호 — 피상속인 법인 ${years}년 경영 + 최대주주 50%+ 미충족`,
    ]);
  });

  it.each([
    ["2020-02-10", false],
    ["2020-02-11", true],
    [undefined, true],
  ] as const)("수용등 1년 간주 %s → %s", (deathDate, deemed) => {
    expect(isFarmingExpropriationDeemed(deathDate)).toBe(deemed);
  });
});
