/**
 * 가업상속공제 요건의 조항 번호 — 상속개시일에 시행 중이던 상증령 기준(표시 전용).
 *
 * 2016.2.5. 전: 지분 §15③ 본문 · 피상속인 대표이사 §15④1호 · 상속인 §15④2호 (MST 171442).
 * 대통령령 제26960호(2016.2.5.)가 §15③1호·2호로 옮겼다. 임원 취임은 2024.2.29.부터 다목이고, 그 전에는 대표이사 취임과 한 목(라).
 */
import { allowsJointFamilyBusinessHeirs } from "./family-business-value";

const HEIR_OFFICER_ITEM_DA_FROM = "2024-02-29";

export type FamilyBusinessRequirementKey =
  | "share" | "ceo" | "heir" | "heirAdult" | "heirEngagement" | "heirOfficer" | "heirCeo";

export function usesPre2016FamilyBusinessNumbering(deathDate: string | undefined): boolean {
  return !allowsJointFamilyBusinessHeirs(deathDate);
}

export function familyBusinessOfficerItem(deathDate: string | undefined): "다" | "라" {
  return deathDate && deathDate < HEIR_OFFICER_ITEM_DA_FROM ? "라" : "다";
}

/** 「§15③2호 가」. `mok`이면 「§15③2호가목」 */
export function familyBusinessRequirementNo(
  key: FamilyBusinessRequirementKey,
  deathDate: string | undefined,
  mok = false,
): string {
  const old = usesPre2016FamilyBusinessNumbering(deathDate);
  const heir = old ? "§15④2호" : "§15③2호";
  const item = (ho: string, letter: string) => (mok ? `${ho}${letter}목` : `${ho} ${letter}`);
  switch (key) {
    case "share":
      return old ? "§15③" : item("§15③1호", "가");
    case "ceo":
      return old ? "§15④1호" : item("§15③1호", "나");
    case "heir":
      return heir;
    case "heirAdult":
      return item(heir, "가");
    case "heirEngagement":
      return item(heir, "나");
    case "heirOfficer":
      return item(heir, familyBusinessOfficerItem(deathDate));
    case "heirCeo":
      return item(heir, "라");
  }
}

/** 구법 번호에는 「구」를 붙인다 — 조문 팝업이 현행 조문을 열지 않게 */
export function familyBusinessDecreeName(deathDate: string | undefined): "상증령" | "구 상증령" {
  return usesPre2016FamilyBusinessNumbering(deathDate) ? "구 상증령" : "상증령";
}

export function familyBusinessRequirementCitation(
  key: FamilyBusinessRequirementKey,
  deathDate: string | undefined,
  mok = false,
): string {
  return `${familyBusinessDecreeName(deathDate)} ${familyBusinessRequirementNo(key, deathDate, mok)}`;
}
