/**
 * 주식 대주주 세율 연혁 — 소득세법 §104①11호 (ST-10 · Q-5)
 *
 * 단일세율이 적용되는 구간만 돌려준다. `undefined` = 현행 규칙(비중소 1년 미만 30% · 그 밖 3억 누진).
 *
 * | 양도일 | 중소기업 | 중소 외 1년 이상 | 중소 외 1년 미만 |
 * |---|---|---|---|
 * | ~2015.12.31. | 10% | 20% | 30% |
 * | 2016.1.1.~2017.12.31. | 20% | 20% | 30% |
 * | 2018.1.1.~2019.12.31. | 20% | 누진 | 30% |
 * | 2020.1.1.~ | 누진 | 누진 | 30% |
 *
 * 2001.12.31. 이전은 확인하지 못해 2002년 이후 규정으로 계산하고 결과에 알린다.
 */
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import type { StockTransferResult } from "./types/stock-transfer.types";

export type MajorFlatRate = NonNullable<StockTransferResult["majorFlatRate"]>;

const SME_10_BEFORE = new Date("2016-01-01");
const NON_SME_PROGRESSIVE_FROM = new Date("2018-01-01");
const SME_PROGRESSIVE_FROM = new Date("2020-01-01");
const UNVERIFIED_BEFORE = new Date("2002-01-01");

export function resolveMajorStockFlatRate(
  transferDate: Date,
  isSME: boolean,
  isShortTerm: boolean,
): MajorFlatRate | undefined {
  // 비중소 1년 미만 30%는 전 구간 공통 — 단일세율 갈래 대상이 아니다
  if (!isSME && isShortTerm) return undefined;
  const t = transferDate.getTime();
  const flat = (rate: 0.1 | 0.2, text: string): MajorFlatRate => ({
    rate,
    basis: `${STOCK.SECTION_104_1_11} — ${text}`,
  });
  if (isSME) {
    if (t >= SME_PROGRESSIVE_FROM.getTime()) return undefined;
    if (t >= NON_SME_PROGRESSIVE_FROM.getTime()) {
      return flat(0.2, "2018.1.1.~2019.12.31. 양도분은 중소기업 대주주 20% 단일세율");
    }
    if (t >= SME_10_BEFORE.getTime()) {
      return flat(0.2, "2016.1.1.~2017.12.31. 양도분은 중소기업 대주주 20% 단일세율");
    }
    return flat(0.1, "2015.12.31. 이전 양도분은 중소기업 대주주 10% 단일세율");
  }
  if (t >= NON_SME_PROGRESSIVE_FROM.getTime()) return undefined;
  return flat(0.2, "2017.12.31. 이전 양도분은 중소기업 외 대주주(1년 이상 보유) 20% 단일세율");
}

const isMajorCategory = (c: StockTransferResult["taxCategory"]) => c === "listed_major" || c === "unlisted_major";

/** 분류·보유기간까지 받아 대주주 단일세율을 고른다 — 과세표준이 0이어도 같은 값이다(표시용) */
export function majorFlatRateOf(
  taxCategory: StockTransferResult["taxCategory"],
  transferDate: Date,
  isSME: boolean,
  isShortTerm: boolean,
): MajorFlatRate | undefined {
  return isMajorCategory(taxCategory) ? resolveMajorStockFlatRate(transferDate, isSME, isShortTerm) : undefined;
}

/** 대주주 세율 연혁에 붙는 안내 — 입력 칸을 만들지 않는 경과조치와 확인하지 못한 구간 */
export function majorStockRateNotices(
  taxCategory: StockTransferResult["taxCategory"],
  transferDate: Date,
  isSME: boolean,
): string[] {
  if (!isMajorCategory(taxCategory)) return [];
  const notices: string[] = [];
  const t = transferDate.getTime();
  if (isSME && t >= SME_10_BEFORE.getTime() && t < NON_SME_PROGRESSIVE_FROM.getTime()) {
    notices.push(
      "보호예수된 중소기업 대주주 주식은 보호예수 해제일부터 6개월까지 종전 규정(10%)을 적용합니다" +
        "(2015.12.15. 개정 부칙). 보호예수 여부는 계산에 반영하지 않았습니다.",
    );
  }
  if (t < UNVERIFIED_BEFORE.getTime()) {
    notices.push(
      "2001.12.31. 이전 대주주 세율은 확인하지 못해 2002년 이후 규정으로 계산했습니다. 확인이 필요합니다.",
    );
  }
  return notices;
}
