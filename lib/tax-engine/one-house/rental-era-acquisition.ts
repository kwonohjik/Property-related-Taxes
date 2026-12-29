/**
 * 「소득세법 시행령」 대통령령 제29523호 부칙 제7조①(「이 영 시행 이후 **취득하는 주택**부터」 — 2019.2.12.)을 가르는 거주주택 취득일 — 단일 leaf.
 *
 * §155⑳ 생애 한 차례·1주택 한정 괄호, §154⑩ 단독 경로의 거주요건, 마·바목 범위 고지가 같은 날을 본다(엔진·⑤·⑧ 공용).
 *
 * | 취득 경위 | 취득일 | 근거 |
 * |---|---|---|
 * | 증여 — 증여일부터 양도일까지 증여자와 계속 같은 세대 | 세대가 보유를 시작한 날 | 서면-2021-부동산-8004(2019.2.12. 전 취득 주택의 지분을 그 뒤 같은 세대 배우자에게 증여 → 종전규정) |
 * | 증여 — 별도 세대 · 미확인 | 증여를 받은 날(이월과세를 적용해도 같다) | 영 §162①5호 · 사전-2023-법규재산-0444 · 사전-2026-법규재산-0353(§154① 거주요건 사안) |
 * | 상속 — 피상속인과 동일세대 | 상속개시일(현행 유지) | 해석을 확인하지 못했다 |
 *
 * 다르게 읽으면 결론이 달라질 수 있는 날을 `alternative`로 함께 돌려준다 — 판정부가 **결론을 가를 때만** 확인 필요를 고지한다.
 * 조합원입주권으로 완공된 주택은 권리의 증여이지 주택의 증여가 아니므로 이 규칙을 쓰지 않는다(완공일 등 종전 날짜).
 */
import type { TransferTaxInput } from "../types/transfer.types";
import { giftHouseholdConsolidationStart, type GiftHouseholdBasis } from "./gift-household-basis";
import { sameHouseholdInheritanceHoldingStart } from "./same-household-inheritance-start";

export type RentalEraAlternativeKind = "gift_same_household" | "gift_unconfirmed" | "inheritance_same_household";

export interface RentalEraAcquisition {
  date: Date;
  alternative?: { date: Date; kind: RentalEraAlternativeKind };
}

/** 별도 세대라고 **확인된** 답인가 — 증여자 사망·이혼 후 재결합은 정면 해석이 없어 미확인 쪽에 둔다(통산 고지와 같은 갈래). */
const confirmedSeparate = (b: GiftHouseholdBasis) =>
  b.continuousSameHousehold === false && b.donorDeceased !== true && b.rejoinedAfterDivorce !== true;

export function resolveRentalEraAcquisition(
  input: Pick<TransferTaxInput, "acquisitionDate" | "acquisitionCause" | "giftHouseholdBasis"> &
    Partial<Pick<TransferTaxInput, "redevelopment" | "donorAcquisitionDate" | "decedentSameHouseholdBeforeInheritance" | "decedentCohabitationHoldingStartDate">>,
): RentalEraAcquisition {
  const { acquisitionDate, giftHouseholdBasis: b } = input;
  if (input.redevelopment) return { date: acquisitionDate };
  if (b) {
    // 이월과세 적용 계산(A)의 `acquisitionDate`는 증여자 취득일이다 — 보유기간 의제(법 §95④ 단서)이지 취득시기가 아니다.
    const own = b.holdingAlreadyAtDonor ? b.giftDate : acquisitionDate;
    const start = giftHouseholdConsolidationStart(b);
    if (start) return { date: start, alternative: { date: own, kind: "gift_same_household" } };
    if (confirmedSeparate(b) || b.donorAcquisitionDate.getTime() >= own.getTime()) return { date: own };
    return { date: own, alternative: { date: b.donorAcquisitionDate, kind: "gift_unconfirmed" } };
  }
  if (input.acquisitionCause === "gift" && input.donorAcquisitionDate && input.donorAcquisitionDate < acquisitionDate) {
    return { date: acquisitionDate, alternative: { date: input.donorAcquisitionDate, kind: "gift_unconfirmed" } };
  }
  const inherited = sameHouseholdInheritanceHoldingStart(input as Parameters<typeof sameHouseholdInheritanceHoldingStart>[0]);
  return inherited ? { date: acquisitionDate, alternative: { date: inherited, kind: "inheritance_same_household" } } : { date: acquisitionDate };
}

const ADDENDA = "대통령령 제29523호 부칙 제7조①";

/** 다르게 읽으면 결론이 달라질 때의 확인 필요 고지 — §155⑳ 본문 괄호와 §154⑩ 거주요건이 같은 문장을 쓴다. */
export function rentalEraAlternativeNotice(kind: RentalEraAlternativeKind): string {
  switch (kind) {
    case "gift_same_household":
      return (
        `증여자와 계속 같은 세대라 거주주택을 세대가 처음 취득한 날(2019.2.12. 전)에 취득한 것으로 보아 종전 규정을 적용했습니다(${ADDENDA} · ` +
        "서면-2021-부동산-8004). 이 회신은 배우자에게 주택 지분을 증여한 사안입니다 — 주택 전부를 증여받았거나 배우자가 아닌 가족에게 증여받았으면 " +
        "직접 해석을 확인하지 못했고, 증여일을 취득일로 보면 결론이 달라지므로 확인이 필요합니다."
      );
    case "gift_unconfirmed":
      return (
        `증여를 받은 날(2019.2.12. 이후)을 거주주택의 취득일로 보아 개정 규정을 적용했습니다(${ADDENDA} · 소득세법 시행령 §162①5호). ` +
        "2019.2.12. 전에 취득한 증여자와 증여일부터 양도일까지 계속 같은 세대였다면 종전 규정이 적용되어 결론이 달라집니다(서면-2021-부동산-8004) — 확인이 필요합니다."
      );
    case "inheritance_same_household":
      return (
        `상속개시일(2019.2.12. 이후)을 거주주택의 취득일로 보아 개정 규정을 적용했습니다(${ADDENDA} · 소득세법 시행령 §162①5호). ` +
        "피상속인과 같은 세대로 2019.2.12. 전부터 보유한 주택이라 세대가 처음 취득한 날로 보면 결론이 달라집니다 — 같은 세대 증여는 그렇게 회신했지만" +
        "(서면-2021-부동산-8004) 상속을 직접 다룬 해석을 확인하지 못해 확인이 필요합니다."
      );
  }
}
