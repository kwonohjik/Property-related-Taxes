/**
 * 「소득세법 시행령」 §155⑯ 지역 요건 화면 판정 — 「해당 공공기관 또는 법인이 이전한 시ㆍ군 또는 이와 연접한
 * 시ㆍ군의 지역에 소재하는 경우」(MST 286211 실독).
 *
 * 2026-09-29 E-1 한계(e1z) G3: 판정 메뉴 `Step2.tsx`의 `useMemo` 본문을 그대로 옮겼다(문구·분기 불변). 증여세
 * 부담부증여 양도 경로도 같은 카드(`TempTwoHouseDeadlineExceptionInputs`)를 쓰므로 판정이 한 곳이어야 한다.
 * 엔진(`meetsPublicInstitutionRelocationRegion`)과 같은 leaf(`classifyRelocationRegion`)로 판정한다 — 이 함수는 화면 안내 문구를 붙인다.
 */
import { getAdjacentSigunguCodes } from "@/lib/geo/administrative-district-adjacency";
import { classifyRelocationRegion } from "@/lib/geo/relocation-region-unit";
import { toOptionalDate } from "@/lib/api/date-coerce";

/** §155⑯ 연접 판정 결과 — 두 소재지 코드가 모두 있을 때만 결론을 낸다(없으면 null). */
export interface RelocationRegionVerdict {
  ok: boolean;
  reason: string;
}

export function judgeRelocationRegion(p: {
  publicInstitutionRelocation: boolean | undefined;
  relocatedSigunguCode: string | undefined;
  newHouseSigunguCode: string | undefined;
  /** 행정구역 기준일(결정 Q-21 — 군위 2023.7.1. 편입). 미입력이면 현행 구역. */
  transferDate: string | undefined;
}): RelocationRegionVerdict | null {
  if (!p.publicInstitutionRelocation) return null;
  const from = p.relocatedSigunguCode;
  const to = p.newHouseSigunguCode;
  if (!from || !to) return null;
  // 엔진(`meetsPublicInstitutionRelocationRegion`)과 같은 단위·같은 leaf — 광역시는 전체가 한 「시」, 일반구는 소속 시(E-1).
  const kind = classifyRelocationRegion(from, to, getAdjacentSigunguCodes, toOptionalDate(p.transferDate));
  if (kind === "same_unit") {
    return { ok: true, reason: "이전한 시·군에 신규 주택이 소재합니다 — 지역 요건 충족." };
  }
  if (kind === "no_matrix") {
    return {
      ok: true,
      reason:
        "이전지의 연접 시·군 정보가 없어 자동 판정할 수 없습니다 — 입력하신 선택을 유지합니다.",
    };
  }
  return kind === "adjacent"
    ? { ok: true, reason: "이전한 시·군과 연접한 시·군에 소재합니다 — 지역 요건 충족." }
    : {
        ok: false,
        reason:
          "이전한 시·군과 연접하지 않습니다 — §155⑯ 지역 요건 미충족으로 처분기한 5년이 적용되지 않습니다.",
      };
}
