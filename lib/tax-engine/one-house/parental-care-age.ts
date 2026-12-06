/**
 * 동거봉양 합가(「소득세법 시행령」 §155④ · §156의2⑧2호 · §155② 단서)의 **직계존속 연령 요건** 단일 소스 — 결정 #9 (리뷰 G6-2).
 *
 * 조문(KoreanLaw MCP — 현행 MST 290841 원문):
 *   · §155④ 본문 「1주택을 보유하고 있는 60세 이상의 직계존속(다음 각 호의 사람을 포함하며 …)을 동거봉양하기 위하여 세대를 합침으로써」 —
 *     1호 배우자의 직계존속으로서 60세 이상인 사람 · 2호 직계존속(배우자의 직계존속 포함) 중 어느 한 사람이 60세 미만인 경우 ·
 *     3호 요양급여를 받는 60세 미만의 직계존속으로서 재정경제부령으로 정하는 사람.
 *   · §156의2⑧2호 — 60세 요건은 있으나 **요양급여 예외가 없다**.
 *   · §155② 단서 「세대를 합친 날 현재 직계존속 중 어느 한 사람 또는 모두가 60세 이상으로서 1주택을 보유하고 있는 경우만 해당」 —
 *     역시 요양급여 예외가 없다.
 * 연혁(MHS2612-MS-11 · MS-10): §155④3호(요양급여 갈래)는 **2019.2.12. 이후 양도분부터** 적용한다 — 그 전 양도분의 `"155_4"` 경로는
 * `care_benefit`을 인정하지 않는다. 구 §167의10①5호(2023.2.28. 전 2주택 중과 배제)에도 요양급여 갈래가 없다 — 그 경로는 `"156_2_8"`로 본다.
 * 연령 기준일은 **합가일 현재 만 나이**이고 60세 이상인 사람은 주택 보유자가 아니어도 된다(재산세과-291 · 서면법규과-820 ·
 * 사전-2015-법령해석재산-0424). 2009.2.3. 이전 합가분의 여자 55세 기준은 엔진에서 판정하지 않고 안내 문구로만 알린다
 * (오래된 연혁은 범위 밖 — 2026-10-09 혼인합가 2012.2.2. 전 연혁과 같은 방향).
 *
 * 이 leaf가 합가 의제의 모든 소비처(비과세 E-3.5 · 중과 배제 ① 요소 · §155⑳ 합가 중첩 · 이중 합가 · §89② 입주권·분양권 ⑧ ·
 * 양론 C6)에 같은 판정을 준다 — 손술어 사본 금지.
 */
import { PARENTAL_CARE_BENEFIT_155_4_3_TRANSFER_START } from "../legal-codes/transfer-one-house";
import type { ParentalCareParentAge } from "../types/transfer.types";

export type { ParentalCareParentAge };

/** `met` = 연령 요건 충족 · `unmet` = 해당하지 않는다고 선언(사실) · `unknown` = 미선택(모름 → 불성립 + 확인 필요). */
export type ParentalCareAgeVerdict = "met" | "unmet" | "unknown";

/**
 * @param path `"155_4"` = §155④ 경로(요양급여 갈래 인정 — 양도일 2019.2.12. 이후) / `"156_2_8"` = §156의2⑧2호·§155② 단서 경로·구 §167의10①5호 경로(60세 이상만 — 양도일과 무관).
 * @param transferDate 양도일 — `"155_4"`의 `care_benefit`만 이 날짜로 갈린다(MHS2612-MS-11).
 */
export function parentalCareAgeVerdict(
  parentAge: ParentalCareParentAge | undefined,
  path: "155_4" | "156_2_8",
  transferDate: Date,
): ParentalCareAgeVerdict {
  if (parentAge === undefined) return "unknown";
  if (parentAge === "over_60") return "met";
  if (parentAge === "care_benefit") {
    return path === "155_4" && transferDate >= PARENTAL_CARE_BENEFIT_155_4_3_TRANSFER_START ? "met" : "unmet";
  }
  return "unmet";
}

/** 연령 칸을 비워 둔 채 합가 예외를 적용하지 않았을 때의 확인 필요 문구 — 판정 메뉴·계산기가 같은 문장을 쓴다(중립). */
export const PARENTAL_CARE_AGE_CONFIRM_NOTICE =
  "동거봉양 합가의 직계존속 연령 요건(합가일 현재 만 60세 이상 — 일부는 요양급여 받는 60세 미만)을 선택하지 않아 합가 특례를 적용하지 않았습니다. " +
  "합가일 현재 만 나이로 해당 여부를 선택하면 판정합니다(확인 필요).";

/** 연령 요건에 해당하지 않는다고 선언했을 때(사실) 불성립 사유 문구. */
export const PARENTAL_CARE_AGE_UNMET_REASON =
  "직계존속이 합가일 현재 만 60세 미만이고 요양급여 대상도 아니라고 선언했습니다 — 동거봉양 합가 특례는 60세 이상의 직계존속(배우자의 직계존속 포함)을 동거봉양하기 위해 세대를 합친 경우에 적용됩니다(§155④).";

/** §156의2⑧2호·§155② 단서 경로에서 「요양급여 받는 60세 미만」을 골랐을 때 불성립 사유 문구(그 갈래는 §155④에만 있다). */
export const PARENTAL_CARE_AGE_CARE_BENEFIT_NOT_IN_RIGHTS_REASON =
  "요양급여를 받는 60세 미만 직계존속은 §155④3호에만 있고 §156의2⑧2호(입주권·분양권)·§155② 단서(상속주택)에는 없어 이 경로에는 적용하지 않았습니다.";

/** `"155_4"` 경로에서 양도일이 §155④3호 시행일 전이라 요양급여 갈래를 인정하지 않을 때(사실 선언에 따른 불성립) 사유 문구. MHS2612-MS-11 */
export const PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON =
  "요양급여를 받는 60세 미만 직계존속 갈래(§155④3호)는 2019.2.12. 이후 양도분부터 적용되어 이 양도에는 적용하지 않았습니다. 직계존속 중 1명이라도 합가일 현재 만 60세 이상이었다면 「60세 이상」 갈래를 고르세요.";

/** `unmet`일 때의 사유 — `care_benefit`이면 시행일 전 문구, 아니면 종전 문구. MHS2612-MS-11 */
export function parentalCareAgeUnmetReason(parentAge: ParentalCareParentAge | undefined): string {
  return parentAge === "care_benefit" ? PARENTAL_CARE_AGE_CARE_BENEFIT_BEFORE_3HO_REASON : PARENTAL_CARE_AGE_UNMET_REASON;
}
