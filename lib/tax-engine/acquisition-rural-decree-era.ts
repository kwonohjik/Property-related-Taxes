/**
 * 감면분 농어촌특별세 비과세 근거(농어촌특별세법 시행령 §4 「법 제4조제12호」 목록)의 항 번호 — 시기별
 *
 * 2022.12.31.까지 시행본은 ⑥, 2023.1.1. 시행본(영 제32431호)부터 ⑦이다(③ 증권시장 신설로 밀림). 비과세 여부는 같고
 * 근거 표기만 다르다 — 납세의무 성립일(취득일)에 시행 중인 시행본의 항으로 적는다(후속 리뷰 AF-16).
 */
import { ACQUISITION_BUSINESS_CONST } from "./legal-codes";

/** 취득일 기준 목록 항 — `current`(⑦5호) / `legacy`(⑥5호) 상수 중 하나 */
export function ruralDecreeListBasis(acquisitionDate: string | undefined, current: string, legacy: string): string {
  return acquisitionDate !== undefined && acquisitionDate.slice(0, 10) < ACQUISITION_BUSINESS_CONST.RURAL_DECREE_LIST_7_FROM ? legacy : current;
}
