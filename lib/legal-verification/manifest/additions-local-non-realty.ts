/**
 * 검증 매니페스트 추가분 — 취득세 부동산 외 취득의 세율(「지방세법」 §12①)과 부가세 범위
 * (`additions-local.ts`가 800줄에 가까워 따로 둔다)
 */
import type { VerificationRule } from "../verifier-types";

export const LOCAL_NON_REALTY_ADDITIONS: VerificationRule[] = [
  {
    /** acquisition-non-realty.ts `RATE_VESSEL` — 선박 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_VESSEL",
    citation: "지방세법 §12①1호",
    keywords: ["상속으로 인한 취득: 1천분의 25", "상속으로 인한 취득 외의 무상취득: 1천분의 30", "수입에 의한 취득 및 주문 건조에 의한 취득: 1천분의 20.2", "동력수상레저기구: 1천분의 20.2"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RATE_VEHICLE` — 차량 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_VEHICLE",
    citation: "지방세법 §12①2호",
    keywords: ["비영업용 승용자동차: 1천분의 70", "비영업용: 1천분의 50", "영업용: 1천분의 40", "자동차 외의 차량: 1천분의 20"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RATE_MACHINERY` — 기계장비 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_MACHINERY",
    citation: "지방세법 §12①3호",
    keywords: ["기계장비: 1천분의 30", "등록대상이 아닌 기계장비는 1천분의 20으로 한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RATE_AIRCRAFT` — 항공기 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_AIRCRAFT",
    citation: "지방세법 §12①4호",
    keywords: ["그 밖의 항공기: 1천분의 20.2", "5,700킬로그램 이상인 항공기는 1천분의 20.1로 한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RATE_MINING_FISHING_RIGHT` — 광업권·어업권·양식업권 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_MINING_FISHING_RIGHT",
    citation: "지방세법 §12①6호",
    keywords: ["양식업권: 1천분의 20"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RATE_MEMBERSHIP` — 회원권 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RATE_MEMBERSHIP",
    citation: "지방세법 §12①7호",
    keywords: ["골프회원권, 승마회원권, 콘도미니엄 회원권, 종합체육시설 이용회원권 또는 요트회원권: 1천분의 20"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `EDUCATION_TAX_PAYER` — 지방교육세 납세의무자(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.EDUCATION_TAX_PAYER",
    citation: "지방세법 §150 1호",
    keywords: ["부동산, 기계장비(제124조에 해당하는 자동차는 제외한다), 항공기 및 선박의 취득에 대한 취득세의 납세의무자"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `SUCCESSION_ONLY` — 승계취득 한정(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.SUCCESSION_ONLY",
    citation: "지방세법 §7②",
    keywords: ["차량, 기계장비, 항공기 및 주문을 받아 건조하는 선박은 승계취득인 경우에만 해당한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `VEHICLE_TAX_BASE` — 차량·기계장비 과세표준 특례(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.VEHICLE_TAX_BASE",
    citation: "지방세법 §10의5①",
    keywords: ["차량 또는 기계장비를 무상취득하는 경우: 제4조제2항에 따른 시가표준액", "그 신고가액이 제4조제2항에 따른 시가표준액보다 적은 경우 취득당시가액은 같은 항에 따른 시가표준액으로 한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `SPECIAL_ONEROUS_TAX_BASE` — 교환 등의 과세표준 특례 */
    id: "ACQUISITION_NON_REALTY.SPECIAL_ONEROUS_TAX_BASE",
    citation: "지방세법 §10의5③",
    keywords: ["대물변제, 교환, 양도담보 등 유상거래를 원인으로 취득하는 경우"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `VEHICLE_PRICE_EXCEPTION` — 사실상취득가격 인정 사유(시행 2026.12.3. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.VEHICLE_PRICE_EXCEPTION",
    citation: "지방세법 시행령 §18의3",
    keywords: ["천재지변, 화재, 교통사고 등으로 중고 차량이나 중고 기계장비의 가액이 시가표준액보다 낮은 것으로", "지방자치단체조합으로부터 취득하는 경우", "수입으로 취득하는 경우", "경매 또는 공매로 취득하는 경우", "해당 시가표준액을 취득당시가액으로 한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `VEHICLE_SCOPE` — 비영업용 승용차·경자동차·이륜차·영업용의 범위(시행 2026.12.3. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.VEHICLE_SCOPE",
    citation: "지방세법 시행령 §23",
    keywords: ["비영업용 승용자동차", "경형자동차를 말한다", "총 배기량 125시시 이하이거나 최고정격출력 12킬로와트 이하인 이륜자동차", "일반의 수요에 제공하는 용도에 제공되는"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `CAR_LIKE_MACHINERY` — §124 자동차로 보는 건설기계 */
    id: "ACQUISITION_NON_REALTY.CAR_LIKE_MACHINERY",
    citation: "지방세법 시행령 §120",
    keywords: ["등록된 덤프트럭 및 콘크리트믹서트럭을 말한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `FACTORY_SCOPE_CRITERIA` — 중과 대상 공장의 범위(본문 실독 2027-01-01) */
    id: "ACQUISITION_NON_REALTY.FACTORY_SCOPE_CRITERIA",
    citation: "지방세법 시행규칙 §7①",
    keywords: ["별표 2에 규정된 업종의 공장", "도시형 공장은 제외한다", "500제곱미터 이상"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `FACTORY_OBJECT_SCOPE` — 공장 신설·증설 중과 대상 물건 */
    id: "ACQUISITION_NON_REALTY.FACTORY_OBJECT_SCOPE",
    citation: "지방세법 시행규칙 §7②",
    keywords: ["공장용 건축물과 그 부속토지", "5년 이내에 취득하는 공장용 차량 및 기계장비", "노후 등의 사유로 대체취득하는 경우"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `RURAL_EXEMPT_CAR` — 자동차 취득세의 농어촌특별세 비과세(시행 2026.5.12. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.RURAL_EXEMPT_CAR",
    citation: "농어촌특별세법 §4 10호의2",
    keywords: ["제124조에 따른 자동차에 대한 취득세"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `NON_TAXABLE_INHERITED_VEHICLE` — 사용할 수 없는 차량의 상속 비과세(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.NON_TAXABLE_INHERITED_VEHICLE",
    citation: "지방세법 §9⑦",
    keywords: ["차량에 대해서는 상속에 따른 취득세를 부과하지 아니한다", "상속으로 인한 이전등록을 하지 아니한 상태에서 폐차함에 따라 상속개시일이 속하는 달의 말일부터 6개월(외국에 주소를 둔 피상속인이나 상속인이 있는 경우에는 9개월) 이내에 말소등록된 차량"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `INHERITED_VEHICLE_SCOPE` — 비과세 대상 차량의 범위·신청(시행 2026.12.3. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.INHERITED_VEHICLE_SCOPE",
    citation: "지방세법 시행령 §12의3",
    keywords: ["제121조제2항제4호ㆍ제5호 또는 제8호에 해당하는 자동차를 말한다", "상속개시일 현재 「자동차등록령」 제31조제2항 각 호의 사유를 말한다", "그 사유를 증명할 수 있는 서류를 갖추어"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `UNUSABLE_CAR` — 사용할 수 없는 자동차(시행 2026.12.3. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.UNUSABLE_CAR",
    citation: "지방세법 시행령 §121②",
    keywords: ["해당 자동차를 회수하거나 사용할 수 없는 것으로", "자동차해체재활용업자에게 폐차되었음이 증명되는 자동차", "제31조제2항에 해당하는 자동차로서 같은 조 제5항제7호에 해당하는 자동차"],
    keywordMode: "ALL",
  },
  {
    /** acquisition-non-realty.ts `CAR_AGE_LIMIT` — 차령 기준(시행 2026.6.3. 본문 실독 2026-12-25) */
    id: "ACQUISITION_NON_REALTY.CAR_AGE_LIMIT",
    citation: "자동차등록령 §31②",
    keywords: ["차령 11년 이상인 승용자동차", "차령 10년 이상인 승합자동차, 화물자동차 및 특수자동차(경형 및 소형)", "차령 10년 이상인 승합자동차(중형 및 대형)", "차령 12년 이상인 화물자동차 및 특수자동차(중형 및 대형)"],
    keywordMode: "ALL",
  },
];
