/**
 * 재개발/재건축 입력 Zod 스키마 (시행령 §166 본문) — transfer-tax-schema.ts 800줄 정책 분리.
 * propertyType === "redevelopment_apt" 또는 "right_to_move_in" 시 제공.
 * 미정의 시 침묵 stripping 방지를 위해 명시 필수.
 */
import { z } from "zod";
import { REDEV_RECEIVE_SETTLEMENT_LIMIT_MESSAGE } from "@/lib/calc/redev-receive-settlement-limit";
import { redevReceiveSettlementReachesValue } from "@/lib/calc/redev-receive-settlement-limit";
import { REDEV_RIGHTS_VALUE_REQUIRED_MESSAGE } from "@/lib/calc/redev-rights-value-required";
import { redevRightsValueMissing } from "@/lib/calc/redev-rights-value-required";

export const redevelopmentSchema = z
  .object({
    subject: z.enum(["right", "apt"]),
    approvalLawBasis: z.enum(["urban_renovation_art_74", "small_housing_art_29"]),
    approvalDate: z.string().date(),
    rightsValue: z.number().int().nonnegative(),
    // 공유지분 — 물건 전체 권리가액(#11). ★★★ 침묵 stripping 차단: 여기 없으면 route가 제거해 청산금분 12억 비교가 지분가로 돌아간다.
    rightsValueWhole: z.number().int().positive().optional(),
    settlementDirection: z.enum(["pay", "receive"]),
    settlementAmount: z.number().int().nonnegative(),
    settlementSaleDate: z.string().date().optional(),
    preApprovalExpenses: z.number().int().nonnegative(),
    postApprovalExpenses: z.number().int().nonnegative().optional(),
    // ★★★ 침묵 stripping 차단 — 양도비(§97①3호). 엔진이 인가 전·후로 안분한다.
    transferExpense: z.number().int().nonnegative().optional(),
    originalAssetType: z.enum(["land", "housing"]).optional(),
    acquisitionStdPrice: z.number().int().nonnegative().optional(),
    managementDisposalStdPrice: z.number().int().nonnegative().optional(),
    firstDisclosureDate: z.string().date().optional(),
    firstDisclosureHousingPrice: z.number().int().nonnegative().optional(),
    firstDisclosureStdPrice: z.number().int().nonnegative().optional(),
    // PHD 패턴 — Sum_A·Sum_F 산정용 (본문 발동 시 필수)
    landArea: z.number().nonnegative().optional(),
    landPricePerSqmAtAcq: z.number().int().nonnegative().optional(),
    buildingStdPriceAtAcq: z.number().int().nonnegative().optional(),
    landPricePerSqmAtFirst: z.number().int().nonnegative().optional(),
    buildingStdPriceAtFirst: z.number().int().nonnegative().optional(),
    // §164⑦ 산식 괄호 단서(§164⑧ 준용) 전기 자료 — 두 합계가 같을 때만 온다. ★★★ 침묵 stripping 차단. 누락 거부는 취득일을 아는
    // `refineRedevelopment166_3Inputs`가 한다(이 객체에는 취득일이 없다).
    priorLandPricePerSqm: z.number().int().positive().optional(),
    priorBuildingStdPrice: z.number().int().nonnegative().optional(),
    stdPriceAdjustMonths: z.number().int().positive().optional(),
    // 단일 라목값
    managementDisposalHousingPrice: z.number().int().nonnegative().optional(),
    acquisitionHousingPrice: z.number().int().nonnegative().optional(),
    // 사례 45 — 거주월수 분리 입력 (§154⑧1호 통산 + 사전법령해석재산 2020-386)
    priorHouseResidenceMonths: z.number().int().nonnegative().optional(),
    newHouseResidenceMonths: z.number().int().nonnegative().optional(),
    // 거주기간(입주일·퇴거일, YYYY-MM-DD) — 결과 카드/신고서 양식 표 산정 근거 표시용 pass-through
    priorResidenceStartDate: z.string().date().optional(),
    priorResidenceEndDate: z.string().date().optional(),
    newResidenceStartDate: z.string().date().optional(),
    newResidenceEndDate: z.string().date().optional(),
    // 사례 46 — 청산금 수령분 단독 신고
    receiveOnlyMode: z.boolean().optional(),
    exemptionEligibleAtApproval: z.boolean().optional(),
    // §89①4호 본문 — 토지만 출자한 입주권의 세대원 건물 소유 선언(#13). ★★★ 침묵 stripping 차단: 여기 없으면 route가 제거해
    // 「예」 선언도 엔진에 닿지 않고 토지 출자 입주권이 항상 불성립이 된다.
    landHouseholdOwnedBuilding: z.boolean().optional(),
    // ⑫ L-12 — 청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택 자기선언.
    // ★★★ 침묵 stripping 차단: Zod 객체 정의에 없으면 route handler에서 자동 제거된다.
    oneHouseAtSettlementSale: z.boolean().optional(),
    // SR1225-33 — 청산금분을 빼고 신축주택분만 계산. ★★★ 침묵 stripping 차단: 여기 없으면 답이 엔진에 닿지 않아 청산금분이 신축주택 세율로 합산된다.
    settlementSeparate: z.boolean().optional(),
    // 사례 48 — 승계조합원 신축APT 양도 (관리처분 후 입주권 승계 → 신축APT 양도).
    // 사전-2019-법령해석재산-0649 + 시행령 §162①4호.
    isSuccessorMember: z.boolean().optional(),
    // 증여 승계의 「증여자와 계속 같은 세대」 선언(사전-2020-법령해석재산-0691). ★★★ 침묵 stripping 차단: 여기 없으면 route가 제거해 통산이 엔진에 닿지 않는다.
    successorGiftSameHousehold: z.boolean().optional(),
    // 증여 승계 — 증여자가 인가 전부터 종전주택을 보유한 원조합원인가(계획서 redev-successor-gift-holding Q-3 a). ★★★ 침묵 stripping 차단: 여기 없으면
    // route가 제거해 「예」도 엔진에 닿지 않고 세대 보유 통산이 늘 꺼진다.
    successorGiftDonorHouseMember: z.boolean().optional(),
    completionDate: z.string().date().optional(),
    // #12 — 세대원 건물 출자 통산(토지 출자 원조합원 완공APT의 §154① 비과세 보유·거주 요건). ★★★ 침묵 stripping 차단.
    householdBuilding: z
      .object({
        acquisitionDate: z.string().date(),
        residenceMonths: z.number().int().nonnegative().optional(),
      })
      .optional(),
    // 사례 36 — 1세대1입주권 비과세 C-1 안전장치 (a) 자동 검증용.
    // 인가일 기준 종전주택 보유 월수. 24개월 미만 시 UI 경고 카드 노출 (차단 X — 자기선언 우선).
    // 엔진 계산에는 직접 미사용 (비과세 판단은 exemptionEligibleAtApproval 기준).
    // §89①4호 가목 → §89①3호 가목 보유 2년 요건 참조.
    priorHouseHoldingMonths: z.number().int().nonnegative().optional(),
    // §89①4호 나목 — 「해당 1주택을 취득한 날부터 3년 이내에 해당 조합원입주권을 양도할 것」
    // ★★★ 침묵 stripping 차단: Zod 객체 정의에 없으면 route handler에서 자동 제거된다.
    otherHouseAcquisitionDate: z.string().date().optional(),
    // §89①4호 나목 괄호 「대통령령으로 정하는 사유」(시행령 §155⑱ 1~5호) — 「다른 주택 취득일부터 3년이 되는 날 현재」.
    // ★★★ 침묵 stripping 차단: Zod 객체 정의에 없으면 route handler에서 자동 제거된다 — 사유가 있어도 나목이 불성립했다(S05-4).
    otherHouseDisposalDelayReason: z
      .enum(["kamco", "auction", "public_sale", "cash_settlement_suit", "expropriation_suit"])
      .optional(),
    // ⑫ 나목 ⑱ 「그 방법으로 양도」(D-06) — 침묵 stripping 차단.
    otherHouseDisposalDelayDisposedByThatMethod: z.boolean().optional(),
    // 사례 37 — 토지 출자 §166③ 환산 (subject="right" + originalAssetType="land")
    // ★★★ 침묵 stripping 차단: Zod 객체 정의에 없으면 route handler에서 자동 제거됨.
    landStdPriceAtAcq: z.number().int().nonnegative().optional(),
    landStdPriceAtApproval: z.number().int().nonnegative().optional(),
    // 사례 38/39 — 단독주택 출자 §166③ 2-point 환산취득가
    // ★★★ 침묵 stripping 차단: Zod 객체 정의에 없으면 route handler에서 자동 제거됨.
    housingStdPriceAtAcq: z.number().int().nonnegative().optional(),
    housingStdPriceAtApproval: z.number().int().nonnegative().optional(),
  })
  .refine(
    // subject="apt"(완공 APT 양도, 사례 46)에서만 settlementSaleDate 필수.
    // subject="right"(입주권 양도, 사례 36 R-5)는 신축 완공 전 권리 양도 — 잔금일(saleDate)이 양도일이므로 불필요.
    (v) => v.subject !== "apt" || v.settlementDirection !== "receive" || v.settlementSaleDate != null,
    { message: "완공된 신축아파트를 양도하면서 청산금을 수령한 경우 소유권이전 고시일의 다음날이 필요합니다" },
  )
  .refine(
    (v) => v.receiveOnlyMode !== true || v.settlementDirection === "receive",
    { message: "「청산금 수령분 단독 신고」는 청산금을 수령한 경우에만 선택할 수 있습니다" },
  )
  .refine(
    (v) => !redevRightsValueMissing(v),
    { message: REDEV_RIGHTS_VALUE_REQUIRED_MESSAGE, path: ["rightsValue"] },
  )
  .refine(
    (v) => !redevReceiveSettlementReachesValue(v),
    { message: REDEV_RECEIVE_SETTLEMENT_LIMIT_MESSAGE, path: ["settlementAmount"] },
  )
  .refine(
    (v) => v.subject !== "apt" || v.originalAssetType != null,
    { message: "완공된 신축아파트를 양도하는 경우 출자한 종전 자산의 종류(주택·토지)가 필요합니다" },
  )
  .refine(
    (v) =>
      (v.acquisitionStdPrice == null && v.managementDisposalStdPrice == null) ||
      (v.acquisitionStdPrice != null && v.managementDisposalStdPrice != null),
    { message: "환산 모드: 취득시 기준시가와 관리처분일 기준시가는 함께 입력해야 함" },
  )
  .optional();
