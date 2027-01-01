/**
 * 양도세 부담부증여 ⑧ — 사전증여 행·10년 내 기사용 공제 검증. `validateBurdenedGiftAsset`에서 800줄 정책으로 분리(2027-01-02).
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { fieldError } from "./transfer-tax-validate-field";
import { priorGiftDateAfterIssue } from "./prior-gift-date-rule";
import { bgRoundMarriageBirthIssue } from "./transfer-bg-round-marriage-birth";
import { bgR6PriorGiftFieldIssue } from "./transfer-bg-r6-gate";
import { bgPriorRowContext } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgR6InfoFromAsset } from "@/lib/calc/transfer-bg-prior-gifts";
import { isOtherDonorRow } from "@/lib/calc/transfer-bg-prior-gifts";
import { checkDeceasedDonorRule } from "@/lib/calc/prior-gift-deceased-rule";
import { belowThresholdPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { deceasedDonorPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { otherGroupSamePoolPriorNeedsUsedDeduction } from "@/lib/calc/gift-required-inputs";
import { burdenedGiftDonor } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { burdenedGiftPriorGifts } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { GIFT } from "@/lib/tax-engine/legal-codes";

/** 「10년 내 기사용 증여재산공제 합계」가 공란이면 안 되는 사유 — 1천만원 미만 미합산 · 다른 사람의 증여 · 증여자 사망 순 */
function bgPriorUsedDeductionIssue(asset: AssetForm, giftDate: string | undefined): string | undefined {
  if (!giftDate) return undefined;
  const info = bgR6InfoFromAsset(asset);
  const args = [burdenedGiftPriorGifts(info), giftDate, burdenedGiftDonor(info), asset.bgPriorUsedDeduction ?? ""] as const;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const ask = "「10년 내 기사용 증여재산공제 합계」에 그 회차에서 공제받은 금액을 입력하세요(없었으면 0). (상증법 §53 후단)";

  const below = belowThresholdPriorNeedsUsedDeduction(...args);
  if (below > 0) {
    return `사전증여 합계 ${won(below)}이 1천만원 미만이라 과세가액에 합산되지 않지만, 그때 받은 증여재산공제는 10년 공제 한도에 들어갑니다. ${ask}`;
  }
  const other = otherGroupSamePoolPriorNeedsUsedDeduction(...args);
  if (other > 0) {
    return `다른 사람(같은 공제 구분)에게서 10년 내 받은 사전증여 ${won(other)}은 합산되지 않지만, 그때 받은 증여재산공제는 같은 10년 공제 한도에 들어갑니다. ${ask}`;
  }
  const deceased = deceasedDonorPriorNeedsUsedDeduction(...args);
  if (deceased > 0) {
    return `증여자 사망으로 합산되지 않는 10년 내 사전증여 ${won(deceased)}도 그때 받은 증여재산공제는 10년 공제 한도에 들어갑니다. ${ask}`;
  }
  return undefined;
}

/** @param isNonPrimary 함께 양도 묶음의 둘째 이후 자산 — 증여세는 첫 자산의 사전증여·기사용 공제로 계산해 이 자산의 공란은 묻지 않는다 */
export function validateBgPriorGifts(asset: AssetForm, label: string, formTransferDate: string | undefined, isNonPrimary = false): string | null {
  // (6) Phase 3 — 사전증여 행별 부분 입력 검증
  const priorGifts = asset.bgPriorGifts ?? [];
  const rowCtx = bgPriorRowContext(asset);
  for (let i = 0; i < priorGifts.length; i++) {
    const row = priorGifts[i];
    const hasDate = !!row.giftDate;
    const amount = parseAmount(row.giftAmount) || 0;
    if (hasDate && amount <= 0) {
      return fieldError(`bgPriorGifts.${i}.giftAmount`, `${label}: 사전증여 #${i + 1} — 증여일이 입력되었으나 증여재산가액이 0입니다. 가액을 입력하거나 행을 삭제하세요.`);
    }
    if (!hasDate && amount > 0) {
      return fieldError(`bgPriorGifts.${i}.giftDate`, `${label}: 사전증여 #${i + 1} — 증여재산가액이 입력되었으나 증여일이 비어있습니다.`);
    }
    // §58 Phase A — 유효 사전증여 행은 당시 산출세액·과세표준 입력 필수 (미입력 시 공제 누락·이중과세)
    if (hasDate && amount > 0) {
      // 증여일(= 양도일)보다 뒤인 행(상증법 §47② — 같은 날은 허용) — ⑫ refineBgPriorGiftDates와 같은 술어·문구
      const after = priorGiftDateAfterIssue(row.giftDate, formTransferDate, "gift");
      if (after) return fieldError(`bgPriorGifts.${i}.giftDate`, `${label}: 사전증여 #${i + 1} — ${after}`);
      if (isOtherDonorRow(row, rowCtx)) {
        // 이번 증여와 같은 날이면 남은 공제를 두 증여의 가액 비율로 나눈다 — 이 화면은 동시증여를 계산하지 않아 행만 넣으면 조용히 무시된다
        if (row.giftDate === formTransferDate)
          return fieldError(
            `bgPriorGifts.${i}.giftDate`,
            `${label}: 사전증여 #${i + 1} — 이번 증여와 같은 날 다른 사람에게서 받은 증여는 남은 공제를 가액 비율로 나눕니다(${GIFT.SIMULTANEOUS_APPORTIONMENT}). 이 화면은 나누지 않으니, 그 증여 몫의 공제를 「10년 내 기사용 증여재산공제 합계」에 더하고 이 행은 삭제하세요.`,
          );
        continue; // 다른 사람의 증여는 증여일·가액만 받는다
      }
      // 공란만 막고 「0」은 통과 — 공제로 과세표준·산출세액이 0이던 회차(예: §53 5천만 + 혼인 1억 = 1.5억)를 입력할 수 있어야 한다.
      //   엔진은 0과 미입력을 같게 읽는다(§58 공제 0 — 2026-12-15 실측).
      if ((row.computedTax ?? "").trim() === "") {
        return fieldError(`bgPriorGifts.${i}.computedTax`, `${label}: 사전증여 #${i + 1} — §58 기납부세액공제 적용을 위해 당시 산출세액을 입력하세요(없으면 0).`);
      }
      if ((row.giftTaxBase ?? "").trim() === "") {
        return fieldError(`bgPriorGifts.${i}.giftTaxBase`, `${label}: 사전증여 #${i + 1} — §58 한도 산정을 위해 당시 과세표준을 입력하세요(없으면 0).`);
      }
      // §57 — 세대생략이면 그 회차 할증세액(상증령 §46의3② 「종전에 납부한 할증과세액」). 공란만 막고 0은 통과(증여세 마법사와 같은 규칙)
      if (rowCtx.isGenerationSkip && (row.surcharge ?? "").trim() === "") {
        return fieldError(`bgPriorGifts.${i}.surcharge`, `${label}: 사전증여 #${i + 1} — 세대생략 증여라 그 회차의 세대생략 할증세액을 입력하세요(할증이 없었으면 0, 상증령 §46의3②).`);
      }
      // 증여자 사망일 — 토글을 켰으면 날짜 필수·그 회차 증여일 뒤(⑫ 행 superRefine과 같은 `checkDeceasedDonorRule`)
      if (rowCtx.ascendant && row.donorDeceasedDate !== undefined) {
        const deceasedError = checkDeceasedDonorRule({ giftDate: row.giftDate, donorDeceasedDate: row.donorDeceasedDate });
        if (deceasedError) return fieldError(`bgPriorGifts.${i}.donorDeceasedDate`, `${label}: 사전증여 #${i + 1} — ${deceasedError}`);
      }
    }
  }
  // (6-a) §53 후단 — 합산되지 않는 회차의 공제도 10년 한도에 들어간다. 증여세 마법사(`priorUsedDeductionError`)와 같은 술어·같은 엔진 행 매핑
  const usedIssue = isNonPrimary ? undefined : bgPriorUsedDeductionIssue(asset, formTransferDate);
  if (usedIssue) return fieldError("bgPriorUsedDeduction", `${label}: ${usedIssue}`);
  // (6-b) 부표 3 ⑨ — 그 회차 혼인·출산 공제액(§53의2): 필수 행 공란·쓰이지 않는 행 값·합계 1억 초과 차단. 표시·④와 같은 술어(`lib/calc/transfer-bg-round-marriage-birth.ts`)
  const roundMbIssue = bgRoundMarriageBirthIssue(priorGifts, formTransferDate, asset.bgDonorRelation);
  if (roundMbIssue) {
    return fieldError(`bgPriorGifts.${roundMbIssue.index}.roundMarriageBirthDeduction`, `${label}: 사전증여 #${roundMbIssue.index + 1} — ${roundMbIssue.message}`);
  }
  // (6-c) §58 R-6 — 증여세 마법사와 같은 판정(재산세과-602 「그 회차 납부세액공제」·더 이른 증여·「그 회차 증여세 과세가액」).
  //   이 화면 증여세는 증여세 마법사를 거치지 않는다 — ⑫ `refineBgPriorGiftDates`와 같은 함수(`transfer-bg-r6-gate.ts`)
  const r6Issue = bgR6PriorGiftFieldIssue(formTransferDate, asset);
  if (r6Issue) return fieldError(r6Issue.field, `${label}: 부담부증여 증여세 — ${r6Issue.message}`);

  return null;
}
