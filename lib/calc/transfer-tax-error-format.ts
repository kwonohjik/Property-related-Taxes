/**
 * 양도세 API fieldErrors 한국어 변환.
 *
 * Zod 스키마 검증 실패 시 영문 필드 경로·메시지를 사용자가 이해 가능한
 * 한국어 메시지로 변환한다.
 *
 * 사용처: lib/calc/transfer-tax-api.ts (callTransferAPI 응답 처리)
 */

/** 필드 경로 → 한국어 라벨 매핑 */
const FIELD_LABEL: Record<string, string> = {
  // 기본 거래
  transferDate: "양도일자",
  acquisitionDate: "취득일자",
  transferPrice: "양도가액",
  acquisitionPrice: "취득가액",
  // 400에서 와이어 경로가 그대로 보이던 금액 칸(계획서 remaining-4-measurements.plan.md §D · Q-51 a)
  totalSalePrice: "양도가액 합계(함께 양도)",
  "inheritedAcquisition.reportedValue": "상속·증여 평가액(상속세·증여세 신고가액)",
  "burdenedGiftInfo.mortgageDebtAmount": "부담부증여 채무액(근저당)",

  // 환산취득가
  useEstimatedAcquisition: "환산취득가 사용",
  standardPriceAtAcquisition: "취득시 기준시가",
  standardPriceAtTransfer: "양도시 기준시가",
  // §166⑥ 일괄양도 안분 키 — 주 자산은 폼-전역, 컴패니언은 자산-수준 전용 필드.
  // 화면 라벨은 위와 같다(같은 「양도시 기준시가」 칸에서 입력한다).
  standardPriceAtTransferForApportion: "양도시 기준시가",

  // 거주·세대
  residencePeriodMonths: "거주기간",
  "priorReductionUsage.year": "감면 이력 연도",
  isOneHousehold: "1세대 여부",
  householdHousingCount: "세대 보유 주택 수",

  // 기타
  isRegulatedArea: "조정대상지역 여부",
  wasRegulatedAtAcquisition: "취득시 조정대상지역 여부",
  isUnregistered: "미등기 여부",
  surchargeReliefHouse: "중과 가산율 완화 대상",
  filedFrom2027: "2027년 이후 신고 여부",
  annualBasicDeductionUsed: "기사용 기본공제",
  longResidenceFacts: "장기거주 1세대1주택 기본공제 요건",
  isNonBusinessLand: "비사업용 토지 여부",
  acquisitionCause: "취득 원인",
  decedentAcquisitionDate: "피상속인 취득일",
  donorAcquisitionDate: "증여자 취득일",
  expenses: "필요경비",
  capitalExpenditure: "자본적 지출",
  depreciationAmount: "감가상각비",
  transferExpense: "양도비",
  buyerPaysTransferTax: "매수자 양도소득세 부담",
  buyerPaidTaxScope: "매수자가 부담하는 세금",
  // 특수관계인 가격 조정(소득세법 §96③·영 §163⑩) — ⑧이 먼저 막지만 400이 도달해도 와이어 경로가 보이지 않게 한다
  rpSaleCounterparty: "양도 거래 상대방",
  rpSaleMarketValue: "양도 시가",
  rpSaleJustifiableReason: "양도 거래관행상 정당한 사유",
  rpSaleCorpDisposition: "양도 법인 소득처분 여부",
  rpAcqCounterparty: "취득 거래 상대방",
  rpAcqMarketValue: "취득 시가",
  rpAcqJustifiableReason: "취득 거래관행상 정당한 사유",
  rpAcqGiftTaxed: "취득 증여세 과세 여부",
  rpAcqCorpDisposition: "취득 법인 소득처분 여부",
  rpAcqCorpDispositionAmount: "취득 법인 소득처분 금액",

  // 토지/건물 분리
  landAcquisitionDate: "토지 취득일",
  landAcquisitionCause: "토지 취득원인",
  landPartDonorSameHousehold: "건물 증여자와 증여일부터 계속 같은 세대 여부",
  landPartPriorHouseholdResidenceMonths: "건물 증여 전 같은 세대 거주 개월 수",
  landHoldingResidenceMonths: "토지 보유기간 중 거주 개월 수",
  "companionAssets.landHoldingResidenceMonths": "토지 보유기간 중 거주 개월 수(함께 양도 자산)",
  "mixedUse.landHoldingResidencePeriodYears": "토지 보유기간 중 거주 연수(겸용주택)",
  landDecedentAcquisitionDate: "토지 피상속인 취득일",
  landDonorAcquisitionDate: "토지 증여자 취득일",
  landGiftSameHousehold: "토지 증여자와의 동일세대 여부",
  landDecedentSameHousehold: "토지 상속 당시 동일세대 여부",
  landSameHousehold: "토지분 동일세대 사실",
  landRebuildPriorHouse: "구주택 멸실·신축 통산",
  "landRebuildPriorHouse.startMode": "구주택 시작 구분(토지 취득 때부터 / 취득 뒤)",
  "landRebuildPriorHouse.priorHouseStartDate": "구주택 취득일",
  "landRebuildPriorHouse.demolitionDate": "구주택 멸실일",
  "landRebuildPriorHouse.footprintUnchanged": "신축주택 정착면적 미증가 확인",
  landSec164Value: "토지 영 §164④ 가액(토지등급 환산)",
  landSec164ValueWhole: "토지 영 §164④ 가액(지분 반영 전)",
  isPartialAreaTransfer: "일부 양도 여부",
  buildingSec164Value: "건물 영 §164⑦ 가액(건물 몫)",
  buildingHouseKind: "주택 구분(단독·다가구/공동주택)",
  buildingBundledStdPrice: "국세청 일괄 고시 오피스텔·상업용 건물인지",
  landHouseExisted: "토지를 받을 당시 주택이 있었는지",
  landHouseSec164Value: "토지 영 §164⑦ 가액(토지 몫)",
  houseFirstDisclosureDate: "개별주택가격 최초 공시일",
  selfOwns: "본인 소유 부분",
  buildingOwnerSameHousehold: "건물(주택) 소유자와 같은 세대 여부",
  landOnlyBuildingSoldTogether: "건물도 함께 양도하는지 여부",
  buildingOwnerHouseholdMerged: "건물(주택) 소유자와 세대 합가 여부",
  buildingOwnerHouseholdMergeDate: "세대 합가일",
  landSplitMode: "토지/건물 분리 방식", // @deprecated — saleSplitMode로 대체, 하위호환 라벨만 유지
  landAcqMode: "토지 취득가액 방식",
  buildingAcqMode: "건물 취득가액 방식",
  saleSplitMode: "토지·건물 양도가액 방식",
  landSalesCaseValue: "토지 매매사례가액",
  buildingSalesCaseValue: "건물 매매사례가액",

  // PHD §164⑦
  "preHousingDisclosure.firstDisclosureDate": "최초 고시일",
  "preHousingDisclosure.firstDisclosureHousingPrice": "최초 고시 주택공시가격",
  "preHousingDisclosure.transferHousingPrice": "양도시 주택공시가격",
  "preHousingDisclosure.landArea": "토지 면적",
  "preHousingDisclosure.landPricePerSqmAtAcquisition": "취득시 토지 ㎡당 공시지가",
  "preHousingDisclosure.landPricePerSqmAtFirstDisclosure": "최초공시 토지 ㎡당 공시지가",
  "preHousingDisclosure.landPricePerSqmAtTransfer": "양도시 토지 ㎡당 공시지가",
  "preHousingDisclosure.buildingStdPriceAtAcquisition": "취득시 건물 기준시가",
  "preHousingDisclosure.buildingStdPriceAtFirstDisclosure": "최초공시 건물 기준시가",
  "preHousingDisclosure.buildingStdPriceAtTransfer": "양도시 건물 기준시가",

  // 신축·증축
  isSelfBuilt: "본인 신축·증축 여부",
  buildingType: "신축·증축 유형",
  constructionDate: "신축·증축 완공일",
  extensionFloorArea: "증축 바닥면적",

  // 이월과세 × 증여자 신축·증축(§114조의2) — ⑫ 400 이 가리키는 와이어 경로(화면 라벨과 같다)
  "carryoverTaxation.donorBuilt": "증여자 신축·증축 정보",
  "carryoverTaxation.donorBuilt.buildingType": "증여자 신축·증축 구분",
  "carryoverTaxation.donorBuilt.constructionDate": "증여자 신축·증축일",
  "carryoverTaxation.donorBuilt.extensionFloorArea": "증축 바닥면적",
  "carryoverTaxation.donorBuilt.extensionStdPriceAtAcquisition": "증축 부분 취득 당시 기준시가",
  "carryoverTaxation.donorBuilt.housing": "일체 주택 건물분 입력",
  // 토지·건물 분리 이월과세 건물 파트(PR-3) — 같은 화면 라벨
  "buildingCarryoverPart.donorBuilt": "증여자 신축·증축 정보",
  "buildingCarryoverPart.donorBuilt.buildingType": "증여자 신축·증축 구분",
  "buildingCarryoverPart.donorBuilt.constructionDate": "증여자 신축·증축일",
  "buildingCarryoverPart.donorBuilt.extensionFloorArea": "증축 바닥면적",
  "buildingCarryoverPart.donorBuilt.extensionStdPriceAtAcquisition": "증축 부분 취득 당시 기준시가",

  // 일반건물 건물 파트 이월과세(PR-5a) — 엔진 모양(`buildingCarryoverTaxation`)·신규 파트 모양(`buildingCarryoverPart`) 둘 다 같은 화면 라벨
  "generalBuildingValuation.buildingCarryoverTaxation.donorBuilt": "증여자 신축·증축 정보",
  "generalBuildingValuation.buildingCarryoverTaxation.donorBuilt.buildingType": "증여자 신축·증축 구분",
  "generalBuildingValuation.buildingCarryoverTaxation.donorBuilt.constructionDate": "증여자 신축·증축일",
  "generalBuildingValuation.buildingCarryoverTaxation.donorBuilt.extensionFloorArea": "증축 바닥면적",
  "generalBuildingValuation.buildingCarryoverTaxation.donorBuilt.extensionStdPriceAtAcquisition": "증축 부분 취득 당시 기준시가",
  "generalBuildingValuation.buildingCarryoverPart.donorBuilt": "증여자 신축·증축 정보",
  "generalBuildingValuation.buildingCarryoverPart.donorBuilt.buildingType": "증여자 신축·증축 구분",
  "generalBuildingValuation.buildingCarryoverPart.donorBuilt.constructionDate": "증여자 신축·증축일",
  "generalBuildingValuation.buildingCarryoverPart.donorBuilt.extensionFloorArea": "증축 바닥면적",
  "generalBuildingValuation.buildingCarryoverPart.donorBuilt.extensionStdPriceAtAcquisition": "증축 부분 취득 당시 기준시가",

  // 1990 토지
  "pre1990Land.acquisitionDate": "1990 토지 취득일",
  "pre1990Land.gradeAtAcquisition": "1990 취득시 토지등급",

  // 겸용주택
  "mixedUse.residentialFloorArea": "주거용 면적",
  "mixedUse.nonResidentialFloorArea": "비주거용 면적",
  "mixedUse.totalLandArea": "총 토지면적",
  // 양도가액 안분 기준·감가상각·건물 귀속 양도비(계획서 mixed-use-sale-split-basis §4.4)
  "mixedUse.landTransferPrice": "겸용주택 토지 양도가액(계약서 구분)",
  "mixedUse.landAppraisalAtTransfer": "겸용주택 양도시 토지 감정평가가액",
  "mixedUse.preHousingDisclosure.firstDisclosureDate": "겸용주택 최초 고시일",
  // S3-2 — 겸용 주택분 기준시가 비례 분모(나목) · 양도시 개별주택가격. 컴패니언은 `companionAssets.N.mixedUse…`(인덱스 정규화 후 접두 `companionAssets.`).
  "mixedUse.acquisitionStandardPrice.housingBuildingPrice": "겸용주택 취득시 주택건물 기준시가",
  "mixedUse.transferStandardPrice.housingBuildingPrice": "겸용주택 양도시 주택건물 기준시가",
  "mixedUse.transferStandardPrice.housingPrice": "겸용주택 양도시 개별주택가격",
  "companionAssets.mixedUse.acquisitionStandardPrice.housingBuildingPrice": "겸용주택 취득시 주택건물 기준시가",
  "companionAssets.mixedUse.transferStandardPrice.housingBuildingPrice": "겸용주택 양도시 주택건물 기준시가",
  "companionAssets.mixedUse.transferStandardPrice.housingPrice": "겸용주택 양도시 개별주택가격",

  // 일반건물(토지+건물 일괄) 환산취득가 §176의2②
  "generalBuildingValuation.landArea": "토지 부수면적",
  "generalBuildingValuation.buildingArea": "건물 연면적",
  "generalBuildingValuation.buildingFootprintArea": "건물 수평투영면적",
  "generalBuildingValuation.transferLandPricePerSqm": "양도시 토지 ㎡당 공시지가",
  "generalBuildingValuation.transferBuildingStdPrice": "양도시 건물기준시가 총액",
  "generalBuildingValuation.acquisitionLandPricePerSqm": "취득시 토지 ㎡당 공시지가",
  "generalBuildingValuation.acquisitionBuildingStdPrice": "취득시 건물기준시가 총액",

  // 상업용건물·오피스텔 환산취득가 §164⑥
  "commercialBuildingValuation.preDisclosure": "호별고시 전 취득 여부",
  "commercialBuildingValuation.firstDisclosureDate": "이 자산의 기준시가 최초 고시일",
  "commercialInheritanceValuation.firstDisclosureDate": "이 상가의 기준시가 최초 고시일",
  "commercialBuildingValuation.unitArea": "전용면적",
  "commercialBuildingValuation.unitPriceAtTransfer": "양도시 호별 ㎡당 고시가",
  "commercialBuildingValuation.unitPriceAtFirstOrAcq": "취득(또는 최초고시) 시점 호별 ㎡당 고시가",
};

/** Zod 영문 메시지 → 한국어 변환 패턴 */
const MESSAGE_PATTERNS: { test: RegExp; replace: string | ((m: RegExpMatchArray) => string) }[] = [
  { test: /^Invalid ISO date$/i, replace: "유효한 날짜 형식이 아닙니다 (YYYY-MM-DD, 존재하는 날만 허용)" },
  { test: /^Invalid date$/i, replace: "유효한 날짜가 아닙니다" },
  { test: /^Required$/i, replace: "필수 입력입니다" },
  // Zod v4 메시지: "Invalid input: expected X, received Y"
  { test: /^Invalid input:\s*expected\s+(\w+),\s*received\s+undefined$/i, replace: "필수 입력 항목입니다" },
  { test: /^Invalid input:\s*expected\s+(\w+),\s*received\s+nan$/i, replace: "숫자를 입력하세요" },
  // 309자리 이상 금액은 `Infinity` → JSON `null`로 도착한다(Q-51 a)
  { test: /^Invalid input:\s*expected\s+number,\s*received\s+null$/i, replace: "숫자가 너무 크거나 올바르지 않습니다" },
  { test: /^Invalid input:\s*expected\s+(\w+),\s*received\s+(\w+)$/i, replace: (m) => `예상 자료형 ${m[1]}, 입력값 ${m[2]}` },
  // Zod v3 메시지
  { test: /^Expected (\w+), received undefined$/i, replace: "필수 입력 항목입니다" },
  { test: /^Expected (\w+), received nan$/i, replace: "숫자를 입력하세요" },
  { test: /^Expected (\w+), received (\w+)$/i, replace: (m) => `예상 자료형 ${m[1]}, 입력값 ${m[2]}` },
  { test: /^Number must be greater than 0$/i, replace: "0보다 큰 수를 입력하세요" },
  { test: /^Number must be greater than or equal to 0$/i, replace: "0 이상의 수를 입력하세요" },
  { test: /^Number must be a (positive|non-negative) (integer|number)$/i, replace: "양의 숫자를 입력하세요" },
  { test: /^String must contain at least 1 character/i, replace: "값을 입력하세요" },
  { test: /^Too small/i, replace: "값이 너무 작습니다 (양수를 입력하세요)" },
  { test: /^Too big/i, replace: "값이 너무 큽니다" },
  { test: /^Invalid input$/i, replace: "입력값이 유효하지 않습니다" },
  { test: /^Invalid (option|enum value)\b/i, replace: "선택값이 올바르지 않습니다" },
];

/** 한 메시지를 한국어로 변환 (종합부동산세 등 타 세목 포맷터에서 재사용) */
export function translateMessage(msg: string): string {
  for (const { test, replace } of MESSAGE_PATTERNS) {
    const match = msg.match(test);
    if (match) {
      return typeof replace === "function" ? replace(match) : replace;
    }
  }
  return msg; // 한국어 메시지(우리가 superRefine에 한국어로 작성한 것)는 그대로 통과
}

/** 필드 경로를 한국어 라벨로 변환 (없으면 원본 경로 반환) */
export function translateField(field: string): string {
  if (FIELD_LABEL[field]) return FIELD_LABEL[field];
  // 인덱스 경로 정규화: companionAssets.0.transferPrice → companionAssets.transferPrice
  const normalized = field.replace(/\.\d+\./g, ".");
  if (FIELD_LABEL[normalized]) return FIELD_LABEL[normalized];
  return field;
}

/**
 * fieldErrors 객체를 사용자 친화적인 한국어 다중행 메시지로 변환.
 *
 * @param fieldErrors API 응답의 fieldErrors
 * @param baseMessage 상위 메시지 (예: "입력값이 올바르지 않습니다")
 * @returns 줄바꿈으로 구분된 한국어 오류 목록
 */
export function formatFieldErrors(
  fieldErrors: Record<string, string[]>,
  baseMessage: string,
): string {
  const lines: string[] = [baseMessage];
  for (const [field, msgs] of Object.entries(fieldErrors)) {
    const fieldLabel = translateField(field);
    for (const msg of msgs) {
      // `INVALID_INPUT` 400은 대표 문구를 필드에도 싣는다(`lib/api/tax-error-response.ts`) — 두 번 내지 않는다.
      if (msg === baseMessage) continue;
      lines.push(`• ${fieldLabel}: ${translateMessage(msg)}`);
    }
  }
  return lines.join("\n");
}
