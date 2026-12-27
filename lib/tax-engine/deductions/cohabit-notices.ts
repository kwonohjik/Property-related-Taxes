/**
 * 동거주택 상속공제(§23의2) 결과 고지 — 결과 화면 「주의 사항」·PDF·저장 결과에 함께 실린다(result.warnings).
 * 계산을 바꾸지 않는다. 법령에 직접 답이 없는 자리와, 입력하지 않아 가정한 것만 알린다.
 */
import { INH } from "../legal-codes";
import type { CohabitDeductionDetail } from "../types/inheritance-deduction-detail.types";
import type { InheritanceTaxInput } from "../types/inheritance-gift.types";
import { cohabitHeirDisplayName, isCohabitHouseItem } from "./inheritance-cohabit-helpers";

export function cohabitNotices(
  detail: CohabitDeductionDetail | undefined,
  input: Pick<InheritanceTaxInput, "estateItems" | "deductionInput" | "decedentType">,
): string[] {
  if (!detail || input.decedentType === "non_resident") return []; // 거주자의 사망에만 적용한다 — 계산한 것이 없다
  const out: string[] = [];

  for (const j of detail.heirJudgments ?? []) {
    const cy = j.cohabitYears;
    if (!cy) continue;
    const who = cohabitHeirDisplayName(j);
    if (cy.restartDate) {
      out.push(
        `${who} — 부득이한 사유로 인정되지 않는 기간에 떨어져 살아 동거가 끊긴 것으로 보고 ${cy.restartDate}부터 다시 세었습니다(사전-2024-법규재산-0419 · 조심 2022서1899). 실제로 끊겼는지는 사실판단 사항이라 확인 필요입니다.`,
      );
    }
    if (cy.reasonBreakdown.some((b) => b.type === "mobilization" && b.clampedDays > 0)) {
      out.push(
        `${who} — 소집으로 떨어져 산 기간을 징집과 같게 보아 계산했습니다. ${INH.COHABIT_REASON_CONSCRIPTION}는 「징집」만 적고 있고 소집을 다룬 해석례를 찾지 못했습니다(확인 필요).`,
      );
    }
    if (cy.failsOnlyByFormerAdultAge) {
      out.push(
        `${who} — 2013.7.1. 전에는 만 20세가 성년이라(당시 민법 §4) 그때까지를 미성년 기간으로 뺐습니다. 만 19세로 세면 10년이 됩니다. 어느 시점의 민법으로 보는지 직접 다룬 해석례를 찾지 못했습니다(확인 필요).`,
      );
    }
  }

  if ((detail.ancillaryLandLimitReduction ?? 0) > 0 && detail.cappedDeduction > 0) {
    out.push(
      `동거주택의 배율 초과 토지는 주택 평가액을 토지·건물 기준시가 비율로 나눈 토지 몫에서 뺐습니다(상증령 §49③ 단서 · 부가가치세법 시행령 §64의 방식). ${INH.COHABIT_DEDUCTION}에서 이 금액을 구하는 방법을 직접 정한 규정·회신은 찾지 못했습니다(확인 필요).`,
    );
  }

  const nameOf = (item: { name?: string }) => `「${item.name?.trim() || "이름 없음"}」`;
  const house = input.estateItems.find(isCohabitHouseItem);
  if (house && detail.cappedDeduction > 0 && !input.deductionInput.cohabitHouseRightType) {
    out.push(
      `${nameOf(house)}의 동거주택 자산 종류(일반주택·입주권·분양권)를 고르지 않아 일반주택으로 계산했습니다. 1+1 입주권·분양권이면 공제 대상이 아닙니다.`,
    );
  }
  if (detail.exclusionReason === "one_plus_one_right" || detail.exclusionReason === "sale_right") {
    const kind = detail.exclusionReason === "sale_right" ? "분양권" : "1+1 조합원입주권";
    out.push(`동거주택으로 지정한 자산이 ${kind}이라 동거주택 상속공제를 적용하지 않았습니다(${INH.COHABIT_DEDUCTION}).`);
  }
  // 종류를 바꾸거나 예전 화면에서 지정한 카드 — 주택 카드가 아니면 세지 않는다. 화면에 그 표시가 보이지 않아 여기서 알린다
  for (const item of input.estateItems) {
    if (item.isCohabitantHouse !== true || isCohabitHouseItem(item)) continue;
    out.push(
      `${nameOf(item)}에 동거주택 지정이 남아 있지만 주택 카드가 아니라 세지 않았습니다. 상속받은 주택이면 카드 종류를 주택으로 바꾸세요. 주택이 아니면 이 지정은 계산에 쓰이지 않습니다.`,
    );
  }
  return out;
}
