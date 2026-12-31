/**
 * 상속 분양권 행의 피상속인 취득일(⑧) — 상속개시일(`acquisitionDate`)보다 늦으면 모순이다.
 * ④(`presale-rights-payload.ts`)가 싣는 행(분양권 · 상속 · 날짜 입력)만 본다.
 */
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-store";

export function inheritedPresaleRightFactErrors(
  rights: readonly PresaleRightEntry[],
): { field: `presaleRights.${number}.decedentAcquisitionDate`; message: string }[] {
  return rights.flatMap((r, i) => {
    if (r.type !== "presale_right" || !r.isInherited || !r.decedentAcquisitionDate || !r.acquisitionDate) return [];
    if (r.decedentAcquisitionDate <= r.acquisitionDate) return [];
    return [
      {
        field: `presaleRights.${i}.decedentAcquisitionDate` as const,
        message: `분양권·입주권 ${i + 1}: 피상속인이 분양권을 취득한 날은 상속개시일(취득일 칸) 이전이어야 합니다.`,
      },
    ];
  });
}

/**
 * SR1225-06 — 공동상속 권리의 상속지분 지위를 묻는 범위: 상속 · 수유자 아님 · 공동상속. 엔진 `isCoInheritedMinorRight`(영 §167의4④ ·
 * §167의11③ → §167의3②2호)가 읽는 사실과 같은 조건이다. ⑤ 노출 · ④ 전송 · ⑧ 필수 · ⑫(`refineCoInheritedRightShare`)가 이 술어를 쓴다.
 */
export function coInheritedRightShareInScope(r: Pick<PresaleRightEntry, "isInherited" | "nonHeirBequest" | "isCoInherited">): boolean {
  return r.isInherited === true && r.nonHeirBequest !== true && r.isCoInherited === true;
}

/**
 * ④ — 답을 엔진 boolean으로 바꾼다: 「소유자로 봄」 → true, 「소수지분」 → false, 미답 · 범위 밖 → 키 없음.
 * 옛 저장분의 `isLargestCoInheritedShareholder`는 답으로 보지 않는다(Q-5 — 다시 고른다).
 */
export function coInheritedRightShareFacts(r: PresaleRightEntry): { isLargestCoInheritedShareholder?: boolean } {
  if (!coInheritedRightShareInScope(r) || !r.coInheritedShareAnswer) return {};
  return { isLargestCoInheritedShareholder: r.coInheritedShareAnswer === "owner" };
}

/** ⑧ — 범위 안인데 지위를 고르지 않은 행. ④가 싣는 행(취득일 입력)만 본다. */
export function coInheritedRightShareErrors(
  rights: readonly PresaleRightEntry[],
): { field: `presaleRights.${number}.coInheritedShareAnswer`; message: string }[] {
  return rights.flatMap((r, i) =>
    r.acquisitionDate && coInheritedRightShareInScope(r) && !r.coInheritedShareAnswer
      ? [
          {
            field: `presaleRights.${i}.coInheritedShareAnswer` as const,
            message: `분양권·입주권 ${i + 1}: 공동상속 권리의 상속지분 지위(소수지분 · 소유자로 봄)를 고르세요 — 소수지분이면 다주택 중과 주택 수에 넣지 않습니다(소득세법 시행령 §167의4④ · §167의3②2호).`,
          },
        ]
      : [],
  );
}
