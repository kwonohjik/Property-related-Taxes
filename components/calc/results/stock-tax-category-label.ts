import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";

/** 주식 양도세 분류 라벨 — 결과 화면 배지와 부담부증여 카드가 함께 쓴다 */
export const TAX_CATEGORY_LABEL: Record<StockTransferResult["taxCategory"], string> = {
  listed_major: "§94①3 가목 — 상장 대주주",
  listed_non_major_in_market: "§94①3 가목 2) 반대해석 — 장내 비과세",
  // legacy — 2026-08-27 통합 이후 새로 만들지 않는다(저장된 이력 표시용)
  listed_otc_non_major: "§94①3 가목2) — 상장 비대주주 증권시장 밖 양도 (구 분류)",
  listed_off_market_non_major: "§94①3 가목2) — 상장 비대주주 증권시장 밖 양도",
  unlisted_major: "§94①3 나목 — 비상장 대주주",
  unlisted_non_major: "§94①3 나목 — 비상장 소액",
  kotc_sme_mid_exempt: "§94①3 나목 단서 — K-OTC 중소·중견 비과세",
  kotc_venture_exempt: "조특법 §14①7호 — K-OTC 벤처 비과세",
  other_asset_facility_right: "§94①4 나목 — 시설물이용권(회원권)",
  other_asset_block_shareholder: "§94①4 다목 — 과점주주",
  other_asset_heavy_re: "§94①4 라목 — 부동산과다보유",
  other_asset_block_shareholder_nbl: "§94①4 다목 — 과점주주 (§104①9호 비사업용토지 과다소유법인)",
  other_asset_heavy_re_nbl: "§94①4 라목 — 부동산과다보유 (§104①9호 비사업용토지 과다소유법인)",
  out_of_scope_foreign: "§94①3 다목 — 해외주식 (별도 도메인)",
  foreign_stock: "§94①3 다목 — 해외주식 (§118② 준용 · 세율 §104①12호나목)",
  exit_tax: "국외전출세 (§118의9~§118의16)",
};
