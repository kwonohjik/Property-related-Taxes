import type { PresumedCategory, PresumedRowPeriod } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 명세 행의 기간 판정 표시 — 편집 창·결과표가 함께 쓴다 */
export const PRESUMED_ROW_PERIOD_LABEL: Record<PresumedRowPeriod, string> = {
  within_1y: "1년 이내",
  within_2y: "1년 초과~2년 이내",
  before_2y: "2년보다 앞섬 — 제외",
  on_or_after_death: "상속개시일 이후 — 제외",
  unknown: "날짜 입력 필요",
};

const DISPOSAL = {
  title: "재산별 명세",
  guide:
    "받은 돈 1건을 한 줄로 넣습니다. 계약금·중도금·잔금은 받은 날이 다르므로 줄을 나누세요. 기간은 계약일이 아니라 받은 날로 자동으로 나뉘고, 2년보다 앞서 받은 돈은 빠집니다.",
  name: "재산명",
  date: "받은 날",
  amount: "받은 금액",
  add: "+ 재산 추가",
};

export const PRESUMED_ROW_META: Record<PresumedCategory, typeof DISPOSAL> = {
  real_estate: DISPOSAL,
  deposit: {
    ...DISPOSAL,
    title: "유가증권 처분 명세",
    guide:
      "주식·채권 등 유가증권을 처분하고 받은 돈만 넣습니다. 예금 인출은 다시 입금한 돈을 빼고 계산해야 하므로 여기에 넣지 말고, 아래에서 통장 거래내역을 불러오거나 합계 금액 칸에 순인출액을 넣으세요.",
    add: "+ 유가증권 추가",
  },
  other_asset: DISPOSAL,
  financial_debt: {
    title: "채무별 명세",
    guide: "부담한 채무 1건을 한 줄로 넣습니다. 기간은 채무를 부담한 날로 자동으로 나뉘고, 2년보다 앞서 부담한 채무는 빠집니다. 채권자 구분은 별지 제9호서식 부표 4를 채우는 데만 쓰고 세액은 바뀌지 않습니다.",
    name: "채권자·종류",
    date: "부담한 날",
    amount: "부담한 금액",
    add: "+ 채무 추가",
  },
};
