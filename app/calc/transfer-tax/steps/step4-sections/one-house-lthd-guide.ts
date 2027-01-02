import { toOptionalDate } from "@/lib/api/date-coerce";
import { lthd2028EraOf } from "@/lib/tax-engine/data/lthd-2028-era";
import { lthdTableRuleText } from "@/lib/tax-engine/lthd-rate";

/** 1세대 1주택 안내의 장기보유 공제 문장 — 양도일 시행본의 표2. */
export function oneHouseLthdGuide(transferDate: string | undefined): string {
  const date = toOptionalDate(transferDate);
  const era = date && lthd2028EraOf(date);
  return era
    ? ` 거주 2년 이상이면 장기거주 소득공제가 표2(${lthdTableRuleText(era, "t2")})로 적용됩니다.`
    : " 거주 2년 이상이면 장기보유특별공제가 표2(보유 4%/년 + 거주 4%/년, 최대 80%)로 적용됩니다.";
}
