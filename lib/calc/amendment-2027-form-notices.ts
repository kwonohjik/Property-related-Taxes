/**
 * 「개정 미반영」 고지 — **계산 전 입력 화면**용. 폼에서 알 수 있는 사실(`amendment-2027-form-facts.ts`)만으로 `data/amendment-2027-notice.ts`에 묻는다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { amendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import { mergeAmendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";
import { amendment2027FormFacts } from "./amendment-2027-form-facts";
import { longResidencePayload } from "./long-residence-scope";

export function amendment2027FormNotices(form: TransferFormData): Amendment2027Notice[] {
  const lists = amendment2027FormFacts(form).map(({ facts, isMixedHead }, i) => {
    // 비거주자라고 답한 주택은 이주 감면 대상이 아니다 — 결과(`isOneHouseSale`)와 같다. ④가 보내는 답만 본다(질문이 닫힌 뒤 카드에 남은 답은 보내지 않는다).
    const nonResident = longResidencePayload(form, i).longResidenceFacts?.nonResident === "yes";
    const notices = amendment2027Notices(nonResident ? { ...facts, isOneHouse: false } : facts);
    return isMixedHead ? notices.filter((n) => n.id !== "long_residence_deduction") : notices;
  });
  return mergeAmendment2027Notices(lists) ?? [];
}
