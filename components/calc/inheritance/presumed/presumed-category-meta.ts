import type { PresumedCategory } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 카테고리별 정적 스타일 매핑 — Tailwind dynamic class purge 차단 (feedback_tailwind_static_tone_mapping).
 */
export const PRESUMED_CATEGORY_META: Record<
  PresumedCategory,
  { label: string; hint: string; buttonClass: string; chipClass: string }
> = {
  real_estate: {
    label: "부동산 및 부동산권리 처분",
    hint: "토지·건물·아파트 등 부동산 및 권리를 처분하고 상속개시일 전 1년·2년 이내에 실제로 받은 금액을 입력합니다(시행령 §11①1호). 명세에 받은 날을 넣으면 기간이 자동으로 나뉘고, 합계 금액 칸을 쓰면 받은 날 기준으로 직접 나눠 넣습니다. 사용처가 확인된 금액은 「사용처 확인 금액」에 따로 입력합니다.",
    buttonClass:
      "border-amber-300 bg-amber-50/60 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-900/40",
    chipClass:
      "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  },
  deposit: {
    label: "현금·예금·유가증권 인출·처분액",
    hint: "현금·예금·적금 인출액과 주식·채권 등 유가증권 처분액의 합계를 입력합니다(§11⑤1호 단일 종류). 통장·위탁자계좌는 기간 중 출금 합계에서 입금 합계를 빼되, 그 통장·계좌에서 출금한 돈이 아닌 입금(따로 마련한 돈)은 빼지 않습니다. 사용처가 확인된 금액은 「사용처 확인 금액」에 따로 입력합니다.",
    buttonClass:
      "border-sky-300 bg-sky-50/60 text-sky-700 hover:bg-sky-100 dark:bg-sky-950/30 dark:text-sky-300 dark:hover:bg-sky-900/40",
    chipClass:
      "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  },
  other_asset: {
    label: "그 밖의 기타재산 처분",
    hint: "영업권·회원권 등 그 밖의 기타재산을 처분하고 상속개시일 전 1년·2년 이내에 실제로 받은 금액을 입력합니다(시행령 §11①1호). 명세에 받은 날을 넣으면 기간이 자동으로 나뉘고, 합계 금액 칸을 쓰면 받은 날 기준으로 직접 나눠 넣습니다. 사용처가 확인된 금액은 「사용처 확인 금액」에 따로 입력합니다. 유가증권은 위 「현금·예금·유가증권」에 입력합니다(§11⑤1호).",
    buttonClass:
      "border-violet-300 bg-violet-50/60 text-violet-700 hover:bg-violet-100 dark:bg-violet-950/30 dark:text-violet-300 dark:hover:bg-violet-900/40",
    chipClass:
      "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
  },
  financial_debt: {
    label: "채무 부담",
    hint: "금융기관 차입금뿐 아니라 임대보증금 등 피상속인이 부담한 채무를 모두 합친 금액을 입력합니다(§15①2호). 사용처가 확인된 금액은 「사용처 확인 금액」에 따로 입력합니다.",
    buttonClass:
      "border-rose-300 bg-rose-50/60 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-900/40",
    chipClass:
      "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  },
};
