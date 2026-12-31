/**
 * ⑧ 다주택 중과 판정 메뉴 단계별 검증 (계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.9 · P6a).
 *
 * = 1주택 판정 메뉴의 단계 검증 **전부** + 중과 축.
 *
 * 🔑 1주택 검증을 덜어 내지 않는다(계획서 초판 §5.9 「단계별 규칙을 골라 조합」 정정). 그 오류는 대부분 ⑫ refine의 거울
 *    (같은 `propertySchema`라 중과 route도 같은 조건으로 400을 낸다)이거나 결과에 함께 싣는 1세대1주택 비과세 요약(D3a)이
 *    틀려지는 입력이다. 경고는 진행을 막지 않는다.
 *
 * 중과 축은 계산기 ⑧과 **같은 leaf**(`transfer-tax-validate-surcharge-axis.ts`)를 부르고, 게이트는 ⑤ 위젯과 같은 술어다:
 * - 명부 행: `houseRowSurchargeAxisIssue` — 1주택 검증이 그 행에 이미 오류를 냈으면 더하지 않는다(계산기와 같은 「행별 첫 오류 1건」).
 *   가액기준 행의 기준시가(`houseRowIsValueCriteria`) — 비우면 ④가 0을 싣고 엔진은 0을 미입력으로 본다(MHS2612-MS-61).
 * - 양도 주택: M1 양도 당시 기준시가(`sellingTransferStdPriceRequired`) · 자체 배제 특례 · 공고 전 매매계약
 * - 한시 유예 나·다목: `collectGracePeriodIssues` — 판정 폼엔 주택 수 스칼라가 없어 파생 폼으로(④ 전송과 같은 게이트)
 */
import { parseAmount } from "@/lib/calc/number-parse";
import {
  validateStepByIndex as validateOneHouseStepByIndex,
  type OneHouseJudgmentValidationError,
} from "./one-house-exemption-validate";
import {
  collectGracePeriodIssues,
  collectSellingHouseSurchargeIssues,
  houseRowSurchargeAxisIssue,
} from "./transfer-tax-validate-surcharge-axis";
import { houseRowIsValueCriteria } from "./surcharge-price-criteria";
import { sellingTransferStdPriceRequired } from "./surcharge-price-criteria";
import { surchargeJudgmentDateInScope } from "./surcharge-price-criteria";
import { presaleRightValueErrors } from "./surcharge-price-criteria";
import { householdFactsKindOfForm } from "./household-facts-asset";
import { housesOwnedAtTransfer } from "./household-house-count";
import { spouseHoldingUnansweredIndexes } from "./spouse-holding-scope";
import { spouseHoldingUnansweredMessage } from "./spouse-holding-scope";
import { collectSellingSmallHouseFactsIssues } from "./selling-house-12ho-9ho";
import { employeeHousingEndAfterTransferIssue } from "./employee-housing-usage-status";
import { employeeHousingUsageStatusIssue } from "./employee-housing-usage-status";
import { judgmentSaleIsHousing } from "@/lib/stores/one-house-judgment-form.types";
import { withDerivedHouseCount } from "@/lib/stores/one-house-judgment-form.types";
import { collectSellingCoInheritedIssues } from "./selling-co-inherited";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

type Errors = OneHouseJudgmentValidationError[];

const err = (field: string, message: string): OneHouseJudgmentValidationError => ({ field, message, severity: "error" });

/** ② 양도 대상 — M1 */
function surchargeSaleIssues(form: OneHouseJudgmentFormData): Errors {
  if (!sellingTransferStdPriceRequired(form) || parseAmount(form.assets[0].standardPriceAtTransfer) > 0) return [];
  return [
    err(
      "standardPriceAtTransfer",
      "양도 대상 주택의 양도 당시 기준시가를 입력하세요 — 가액기준 지역이라 3억원 이하면 주택 수에서 빠집니다(소득세법 시행령 §167의3①1호).",
    ),
  ];
}

/** ③ 보유 주택·권리 — 행 중과 축 · 양도 주택 자체 배제 · 한시 유예 */
function surchargeRosterIssues(form: OneHouseJudgmentFormData, oneHouse: Errors): Errors {
  const out: Errors = [];
  const rowsWithError = new Set(
    oneHouse.filter((e) => e.severity === "error" && e.field.startsWith("houses.")).map((e) => e.field.split(".")[1]),
  );
  // MHS2612-MS-59 — ④·⑫가 싣지 않는 행(양도일 당일·이후 취득, §154⑨ 「먼저 양도」)은 중과 ⑧도 묻지 않는다. 라벨은 원래 순번을 유지한다.
  const owned = new Set(housesOwnedAtTransfer(form.houses, form.transferDate, form.assets?.[0]?.assetKind));
  form.houses?.forEach((h, i) => {
    if (!h.acquisitionDate || rowsWithError.has(String(i)) || !owned.has(h)) return;
    const label = `보유 주택 ${i + 1}`;
    if (surchargeJudgmentDateInScope(form) && houseRowIsValueCriteria(h) && parseAmount(h.officialPrice) <= 0) {
      out.push(
        err(
          `houses.${i}.officialPrice`,
          `${label}: 가액기준 지역 주택이면 기준시가(공시가격)를 입력하세요 — 3억원 이하면 주택 수에서 빠집니다(소득세법 시행령 §167의3①1호).`,
        ),
      );
      return;
    }
    // §155⑧ 「각각 1개씩」 둘째 행은 1주택 검증이 그 행의 오류로 이미 막아 위에서 걸러진다 — 사슬 인자는 비운다.
    const issue = houseRowSurchargeAxisIssue(h, label, form.transferDate, undefined);
    if (issue) out.push(err(`houses.${i}`, issue));
  });
  // MHS2612-Q1 — 배우자 쪽 행의 「양도일 현재도 배우자 쪽이 보유하나요」 미응답은 계산기 ⑧과 같은 술어·같은 문구로 막는다(⑤ `Step2`와 같은 파생 폼).
  //   안 막으면 전환·직접 입력 뒤 조용히 차감 없는 3주택 이상 중과(+30%p)가 나온다. 「모름」은 응답이라 막지 않는다. 1주택 검증이 이미 오류를 낸 행은 더하지 않는다.
  for (const i of spouseHoldingUnansweredIndexes(withDerivedHouseCount(form))) {
    // MHS2612-MS-59 — 양도일에 보유하지 않아 ④·⑫가 싣지 않는 행(§154⑨ 같은 날 먼저 양도 등)은 위 행 검사와 같이 묻지 않는다.
    if (rowsWithError.has(String(i)) || !owned.has(form.houses[i])) continue;
    out.push(err(`houses.${i}.spouseHeldAtTransfer`, spouseHoldingUnansweredMessage(`보유 주택 ${i + 1}`)));
  }
  // SR1225-43 — 가액기준 지역 권리의 가액(계산기 ⑧ · ⑫와 같은 술어). 1주택 판정 메뉴는 묻지 않는다.
  for (const e of presaleRightValueErrors(form.presaleRights ?? [], householdFactsKindOfForm(form), form.transferDate)) out.push(err(e.field, e.message));
  // MHS2612-MS-58 — 조합원입주권 양도에는 양도 주택 전용 칸이 닫힌다(⑤ `Step2`의 `judgmentSaleIsHousing` 게이트·④와 같은 술어).
  if (judgmentSaleIsHousing(form)) {
    for (const issue of collectSellingHouseSurchargeIssues(form)) out.push(err(issue.field ?? "sellingHouseExclusion", issue.message));
    // MHS2612-MS-23 — 양도 주택 사원용 제공 상태는 **이 메뉴 ⑧에서만** 묻는다(공용 axis에 두지 않는다). 양도 주택 자신의 4호는 10년 이상만 보고
    //   10년 미만 상태는 표 ⑤·D6(메뉴 전용)에서만 쓰여 계산기 결론에 닿지 않는다 — 계산기엔 그 칸이 없어 막으면 고칠 곳이 없다.
    const se = form.sellingHouseExclusion;
    const sellingEmployeeIssue = se ? (employeeHousingUsageStatusIssue(se) ?? employeeHousingEndAfterTransferIssue(se, form.transferDate)) : null;
    if (sellingEmployeeIssue) out.push(err(`sellingHouseExclusion.${sellingEmployeeIssue.field}`, `양도 주택 ${sellingEmployeeIssue.message}`));
    // MHS2612-MS-05 — 양도 주택 9호 단서 3상태·12호 가·나목 칸. 메뉴 폼엔 주택 수 스칼라가 없어 ⑤(파생 뷰 `Step2` `viewForm`)와 같은 파생 폼으로 판정한다.
    for (const issue of collectSellingSmallHouseFactsIssues(withDerivedHouseCount(form), { judgmentMenu: true })) out.push(err(issue.field, issue.message));
    // MHS2612-COINH — 양도 주택 공동상속 지위 3지선다 미답. 계산기 ⑧과 같은 leaf · 파생 주택 수 폼(⑤ `Step2` viewForm과 같다).
    for (const issue of collectSellingCoInheritedIssues(withDerivedHouseCount(form))) out.push(err(issue.field, issue.message));
    for (const issue of collectGracePeriodIssues(withDerivedHouseCount(form))) out.push(err(issue.field ?? "gracePeriod", issue.message));
  }
  return out;
}

/** 화면 인덱스 → 그 단계의 검증. 인덱스는 1주택 판정 메뉴와 같다(0 세대 · 1 양도 대상 · 2 보유 주택). */
export function validateSurchargeStepByIndex(form: OneHouseJudgmentFormData, step: number): Errors {
  const oneHouse = validateOneHouseStepByIndex(form, step, "surcharge");
  if (step === 1) return [...oneHouse, ...surchargeSaleIssues(form)];
  if (step === 2) return [...oneHouse, ...surchargeRosterIssues(form, oneHouse)];
  return oneHouse;
}

export function getSurchargeStepErrorCount(form: OneHouseJudgmentFormData, step: number): number {
  return validateSurchargeStepByIndex(form, step).filter((e) => e.severity === "error").length;
}

export function getSurchargeStepWarningCount(form: OneHouseJudgmentFormData, step: number): number {
  return validateSurchargeStepByIndex(form, step).filter((e) => e.severity === "warning").length;
}

export function validateAllSurchargeSteps(form: OneHouseJudgmentFormData): Errors {
  return [0, 1, 2].flatMap((step) => validateSurchargeStepByIndex(form, step));
}
