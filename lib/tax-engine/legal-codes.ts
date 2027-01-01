/**
 * 세금 관련 법령 조문 상수 — barrel 파일
 *
 * 실제 상수는 세목별 모듈에 위치:
 *   - ./legal-codes/transfer         — TRANSFER (소득세법 §89~§104). 아래 둘을 `export *`로 재수출
 *   - ./legal-codes/transfer-nbl     — NBL, NBL_REVENUE_THRESHOLDS, ESTIMATED_DEDUCTION_RATE
 *   - ./legal-codes/transfer-house   — MULTI_HOUSE, INHERITED_HOUSE, TRANSFER_RENTAL_HOUSING,
 *                                      TRANSFER_REDUCTION_ARTICLE, REDEVELOPMENT, LTHD_*
 *   - ./legal-codes/acquisition      — ACQUISITION, ACQUISITION_CONST
 *   - ./legal-codes/acquisition-first-home — ACQUISITION_FIRST_HOME, ACQUISITION_FIRST_HOME_CONST (생애최초 §36의3 2027 개정분)
 *   - ./legal-codes/acquisition-rental — ACQUISITION_RENTAL, ACQUISITION_RENTAL_CONST (민간임대사업자 §31·§31의3·§177의2)
 *   - ./legal-codes/acquisition-agri — ACQUISITION_AGRI, ACQUISITION_AGRI_CONST (농업용 시설·귀농인·서민주택 §6②·§6④·§33②)
 *   - ./legal-codes/acquisition-business — ACQUISITION_BUSINESS, ACQUISITION_BUSINESS_CONST (지식산업센터 §58의2·창업중소기업 §58의3·공장 지방 이전 §80)
 *   - ./legal-codes/acquisition-veteran-calamity — ACQUISITION_VETERAN_CALAMITY, ACQUISITION_VETERAN_CALAMITY_CONST (국가유공자 대부금·천재지변 §29①·§92)
 *   - ./legal-codes/acquisition-regional-housing — ACQUISITION_REGIONAL, ACQUISITION_REGIONAL_CONST (인구감소지역 §75의5·미분양 §33의3·농어촌 주택개량 §16·빈집 §75의6)
 *   - ./legal-codes/acquisition-replacement — ACQUISITION_REPLACEMENT, ACQUISITION_REPLACEMENT_CONST (토지수용 대체취득 §73)
 *   - ./legal-codes/acquisition-urban-redev — ACQUISITION_URBAN_REDEV, ACQUISITION_URBAN_REDEV_CONST (주거환경개선·재개발 §74④⑤)
 *   - ./legal-codes/acquisition-burdened-family — ACQUISITION_BURDENED_FAMILY (배우자·직계존비속 부담부증여 유상 인정 §7⑪4호)
 *   - ./legal-codes/acquisition-family-sale — ACQUISITION_FAMILY_SALE, ACQUISITION_FAMILY_SALE_CONST (배우자·직계존비속 매매 증여 간주 §7⑪)
 *   - ./legal-codes/acquisition-non-realty — ACQUISITION_NON_REALTY (부동산 외 취득의 세율 §12①과 부가세 범위)
 *   - ./legal-codes/property         — PROPERTY_EXEMPT, PROPERTY, PROPERTY_CONST, PROPERTY_CAL, PROPERTY_SEPARATE, PROPERTY_SEPARATE_CONST
 *   - ./legal-codes/comprehensive    — COMPREHENSIVE*, COMPREHENSIVE_LAND*, COMPREHENSIVE_EXCL*
 *   - ./legal-codes/inheritance-gift — INH, GIFT, VALUATION, EXEMPTION, TAX_CREDIT
 *   - ./legal-codes/common           — PENALTY, PENALTY_CONST (국세기본법 공통)
 *   - ./legal-codes/building-standard-price — BUILDING_STANDARD_PRICE, BUILDING_STD_PRICE_LEGAL_BASIS_*
 *   - ./legal-codes/income-tax            — INCOME_TAX (소득세법 원천징수 조문)
 *   - ./legal-codes/local-tax             — LOCAL_TAX (지방세법 특별징수 조문)
 *
 * 하위 호환: 기존 `import { TRANSFER, NBL, ... } from "@/lib/tax-engine/legal-codes"` 그대로 작동.
 * 세법 개정 시 해당 세목 파일만 수정하면 된다.
 */

export * from "./legal-codes/transfer";
export * from "./legal-codes/surcharge-transition";
export * from "./legal-codes/surcharge-co-inherited-self";
export * from "./legal-codes/acquisition";
export * from "./legal-codes/acquisition-first-home";
export * from "./legal-codes/acquisition-agri";
export * from "./legal-codes/acquisition-business";
export * from "./legal-codes/acquisition-veteran-calamity";
export * from "./legal-codes/acquisition-regional-housing";
export * from "./legal-codes/acquisition-rental";
export * from "./legal-codes/acquisition-replacement";
export * from "./legal-codes/acquisition-urban-redev";
export * from "./legal-codes/acquisition-28-2-exclusion";
export * from "./legal-codes/acquisition-burdened-family";
export * from "./legal-codes/acquisition-family-sale";
export * from "./legal-codes/acquisition-non-realty";
export * from "./legal-codes/property";
export * from "./legal-codes/comprehensive";
export * from "./legal-codes/inheritance-gift";
export * from "./legal-codes/common";
export * from "./legal-codes/burdened-gift";
export * from "./legal-codes/stock";
export * from "./legal-codes/building-standard-price";
export * from "./legal-codes/income-tax";
export * from "./legal-codes/local-tax";
export * from "./legal-codes/transfer-foreign-realestate";
export * from "./legal-codes/transfer-amendment-2027";
