/**
 * SR1225-105 (결정 Q-45 (가)) — 조특법 §71의2① 인구감소지역주택 판정도 유형은 「주소 자동 판정(고시) → 유형 라디오」 순이다.
 * 중과 12호 다·라목(`resolvePopulationDeclineSecondHome`)과 같은 우선순위 — ⑤ 노출 범위(`popDeclineRowCandidate`)와 엔진(`resolvePopulationDecline71_2`)이 함께 따른다.
 *
 * 시료: 강원 삼척시(고시 인구감소지역 · 다목) 2025-06-01 취득 행에 라디오 「인구감소관심지역」이 남은 경우.
 * 관심지역이면 법률 부칙(제21223호 제14조)상 2025.11.28. 전 취득분은 대상이 아니다 — 라디오를 먼저 읽으면 후보에서 빠진다.
 */
import { describe, it, expect } from "vitest";
import { popDeclineRowCandidate } from "@/lib/calc/pop-decline-71-2-scope";
import { resolvePopulationDecline71_2 } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";

const SAMCHEOK = "5123010100";
const D = (s: string) => new Date(`${s}T00:00:00Z`);

describe("SR1225-105 §71의2 — 고시 판정이 유형 라디오보다 먼저", () => {
  it("⑤ 노출 범위 — 삼척 · 라목이 남은 2025-06-01 취득 행도 후보다", () => {
    expect(popDeclineRowCandidate({ acquisitionDate: "2025-06-01", regionCode: SAMCHEOK, populationAreaType: "interest" })).toBe(true);
  });

  it("엔진 — 같은 행을 인구감소지역 후보로 평가한다(관심지역 시기 게이트로 빠지지 않는다)", () => {
    const r = resolvePopulationDecline71_2({
      houses: [
        { id: "selling", acquisitionDate: D("2015-01-01"), regionCode: "1168010100", isInherited: false },
        { id: "p", acquisitionDate: D("2025-06-01"), regionCode: SAMCHEOK, populationAreaType: "interest", acquisitionOfficialPrice: 300_000_000, isInherited: false },
      ],
      sellingHouseId: "selling",
      transferDate: D("2026-09-01"),
      presaleRights: [],
      alreadyExcludedIds: new Set(),
      otherExcludedCount: 0,
      householdHousingCount: 2,
      sellingIsHousing: true,
    });
    expect(r.entries.map((e) => e.houseId)).toEqual(["p"]);
  });
});
