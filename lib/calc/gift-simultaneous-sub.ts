/**
 * 동시증여 추가 건이 첫 번째 건에서 이어받는 값 — ⑤ 화면·⑧ 검증·④ 변환 공용(단일 소스)
 *
 * 동시증여는 같은 수증자가 같은 날 받은 증여다(상증령 §46①2호). 증여일과 수증자의 나이(미성년 여부·주민등록번호)는
 * 첫 번째 건의 것을 쓴다 — 추가 건에 저장된 값은 읽지 않는다. 읽을 때마다 파생하고 store에 되쓰지 않는다.
 */
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";

/** 수증자의 나이를 정하는 입력 — 첫 번째 건 폼에만 저장한다 */
export type GiftDoneeFacts = Pick<FormState, "doneeResidentNumber" | "isMinorDonee">;

export function simultaneousSubForm(main: GiftDoneeFacts & Pick<FormState, "giftDate">, sub: GiftSubFormState): GiftSubFormState {
  return {
    ...sub,
    giftDate: main.giftDate,
    doneeResidentNumber: main.doneeResidentNumber,
    isMinorDonee: main.isMinorDonee,
  };
}
