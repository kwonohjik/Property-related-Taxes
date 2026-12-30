/**
 * I-26 표 — 묶음 F(수집기 밖 고지 · 판정 메뉴 route 단위 · 2026-11-23 표 확장).
 *
 * 결론 불변 셀은 대부분 같은 사실에 **미등기**(`isUnregistered` — 1세대1주택 비과세 배제)를 더한 것이다 — 미확정 사실은 그대로이고
 * 결론은 다른 사유로 과세로 정해진다. 입주권 양도는 미등기 칸이 닿지 않아 관리처분인가일 비과세 요건 「아니오」로 과세를 정한다.
 */
import fs from "node:fs";
import type { PipelineCell, PipelineContractRow } from "./contract-pipeline";
import { INHERITED_PRESALE_RIGHT_SEPARATE_HOUSEHOLD_ID, INHERITED_SPECIAL_OVERLAP_UNVERIFIED_ID, MERGE_PREDECESSOR_UNVERIFIED_ID, REVERSE_DOUBLE_MERGE_UNVERIFIED_ID } from "@/lib/tax-engine/one-house/pending";
import { REPLACEMENT_SMALL_PROJECT_ERA_ID } from "@/lib/tax-engine/one-house/replacement-house";
import { REPLACEMENT_NON_HOUSE_ORIGIN_ID } from "@/lib/tax-engine/one-house/replacement-house";
import { REPLACEMENT_INHERITED_BOTH_POOLS_ID, REPLACEMENT_INVENTORY_HOUSE_ID, REPLACEMENT_SPECIAL_HOUSE_COMPLETED_ID } from "@/lib/tax-engine/one-house/replacement-house";
import { SAME_DAY_RIGHT_UNVERIFIED_ID } from "@/lib/tax-engine/one-house/same-day-right";
import { DEMOLISHED_BEFORE_BALANCE_UNVERIFIED_ID } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { MERGE_RENTAL_CARVEOUT_MISSING_ID, MERGE_RENTAL_CARVEOUT_NOTICE_ID } from "@/lib/tax-engine/one-house/merge-rental-carveout";
import { CONVERTED_RENTAL_RIGHT_UNCONFIRMED_ID } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/article-89-2-gate";

type Form = PipelineCell["form"];
const unregistered = (c: PipelineCell): PipelineCell => ({ ...c, form: { ...c.form, isUnregistered: true } });
/**
 * 양도일 현재 비거주자(2010.1.1. 이후 양도 · §121② 단서) — 판정 뒤 단계가 비과세를 거둔다. 거둔 판정에서 비과세 전제 고지를 지우는 회수 필터
 * (`revokeOneHouseExemption`)를 지나는 결론 불변 셀이다. 역순 합가·2중첩은 본체가 비과세일 때만 적용 특례를 남겨 미등기 셀로는 그 게이트에 닿지 않는다
 * (`settled` 게이트를 지워도 미등기 셀은 침묵 — 동치 · 2026-11-23 뮤테이션 실측).
 */
const nonResident = (c: PipelineCell): PipelineCell => ({ ...c, form: { ...c.form, transferorNonResident: true } });
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** 1주택 + 승계 입주권(2020-07-01) — 2024-06-01 양도는 권리 취득 3년 경과 · 예외 미선언 → §89② 배제(본체는 비과세) */
const THREE_YEAR: PipelineCell = {
  today: "2024-06-02",
  form: {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "500000000",
    asset: { assetKind: "housing", acquisitionDate: "2019-06-01", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" },
    presaleRights: [{ id: "r1", type: "redevelopment_right", acquisitionDate: "2020-07-01", region: "capital", memberOrigin: "successor" }],
  } as Form,
};

/** 혼인 2주택 + 입주권 2개(D-41) — 합가 전 보유 구성 미선택 → §156의2⑨ 불성립 */
const MERGED: PipelineCell = {
  today: "2023-10-16",
  form: {
    isOneHousehold: true, transferDate: "2023-10-15", contractTotalPrice: "800000000", marriageDate: "2023-01-10", isFirstTransferredInMerge: true,
    asset: { assetKind: "housing", acquisitionDate: "2020-05-10", addressJibun: "경상북도 구미시 송정동 1", fixedAcquisitionPrice: "500000000" },
    houses: [{ id: "b", region: "non_capital", acquisitionDate: "2021-07-20", acquisitionOrigin: "general", mergeOrigin: "counterpart_side" }],
    presaleRights: [
      { id: "c", type: "redevelopment_right", acquisitionDate: "2022-09-25", region: "non_capital", memberOrigin: "successor", mergeOrigin: "seller_side" },
      { id: "d", type: "redevelopment_right", acquisitionDate: "2022-11-01", region: "non_capital", memberOrigin: "successor", mergeOrigin: "counterpart_side" },
    ],
  } as unknown as Form,
};

/** 주택·입주권 같은 날 취득(D-40 O-3) — 선후를 몰라 §156의2④ 예외 불성립 + 확인 필요 */
const CONFIRM: PipelineCell = {
  today: "2024-06-14",
  form: {
    isOneHousehold: true, transferDate: "2024-06-14", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2021-06-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "36" },
    presaleRights: [{ id: "r", type: "redevelopment_right", acquisitionDate: "2021-06-15", region: "non_capital", memberOrigin: "successor" }],
    rightThreeYearExceptionKind: "new_house", rightNewHouseCompletionDate: "2023-01-02", rightMovedInWithin3Years: true, rightResidedOneYearOrMore: true,
  } as Form,
};

/** 공동상속 소수지분 주택 + 승계 입주권(D-42) — §156의2③ 직접 적용은 한 독법 */
const READING: PipelineCell = {
  today: "2024-06-14",
  form: {
    isOneHousehold: true, transferDate: "2024-06-14", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2018-01-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "30" },
    houses: [{
      id: "co", acquisitionDate: "2015-03-01", region: "non_capital", isInherited: true, inheritedDate: "2015-03-01", isCoInherited: true,
      isLargestCoInheritedShareholder: false, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, acquisitionOrigin: "general",
    }],
    // SR1225-43 — 가액기준 지역 권리는 가액이 필수(3억 초과라 결론 불변)
    presaleRights: [{ id: "r", type: "redevelopment_right", acquisitionDate: "2023-03-15", region: "non_capital", memberOrigin: "successor", rightValue: "500000000" }],
  } as Form,
};

/** 별도세대 상속 분양권(피상속인 2019 취득 · 평가셋 N-E067) */
const INHERITED_PRESALE: PipelineCell = {
  today: "2023-09-04",
  form: {
    isOneHousehold: true, transferDate: "2024-04-15", contractTotalPrice: "600000000",
    asset: { assetKind: "housing", acquisitionDate: "2015-03-15" },
    presaleRights: [{
      id: "b", type: "presale_right", acquisitionDate: "2021-02-10", region: "capital", isInherited: true, decedentSameHouseholdAtInheritance: false,
      decedentHouseholdSeparate: true, decedentAcquisitionDate: "2019-06-15", decedentOwnedHouseAtDeath: true,
    }],
  } as Form,
};

/** 역순 이중 합가(동거봉양 2018 → 혼인 2019 · D4 M-1) */
const REVERSE_MERGE: PipelineCell = {
  today: "2026-04-11",
  form: {
    isOneHousehold: true, transferDate: "2026-04-10", contractTotalPrice: "800000000",
    marriageDate: "2019-03-01", parentalCareMergeDate: "2018-06-01", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true,
    asset: { assetKind: "housing", acquisitionDate: "2015-04-01" },
    houses: [
      { id: "spouse", acquisitionOrigin: "general", region: "capital", acquisitionDate: "2014-02-01", mergeOrigin: "second_merge_side" },
      { id: "parents", acquisitionOrigin: "general", region: "capital", acquisitionDate: "2005-01-01", mergeOrigin: "counterpart_side" },
    ],
  } as Form,
};

/** 혼인합가 — 상대 쪽 주택이 혼인 전 보유분을 헐고 혼인 뒤 완공한 자가 재건축(N-04) */
const MERGE_PREDECESSOR: PipelineCell = {
  today: "2026-06-16",
  form: {
    isOneHousehold: true, transferDate: "2026-06-15", contractTotalPrice: "800000000", marriageDate: "2020-05-01", isFirstTransferredInMerge: true,
    asset: { assetKind: "housing", acquisitionDate: "2015-03-01" },
    houses: [{ id: "b", region: "capital", acquisitionDate: "2022-01-10", acquisitionOrigin: "self_rebuild", rightAcquisitionDate: "2016-01-01", mergeOrigin: "counterpart_side" }],
  } as Form,
};

/** 상가·토지 원조합원 입주권 + 대체주택(§156의2⑤) — Q-7 */
const NON_HOUSE_ORIGIN: PipelineCell = {
  today: "2022-06-15",
  form: {
    isOneHousehold: true, transferDate: "2022-06-15", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2019-12-15" },
    houses: [],
    presaleRights: [{ id: "r", type: "redevelopment_right", acquisitionDate: "2018-06-01", region: "capital", managementDisposalApprovalDate: "2018-06-01", memberOrigin: "original_non_house" }],
    replacementHouseSpecial: true, replBusinessApprovalDate: "2017-03-01", replResidenceMonths: "30", replWillResideNewHouse: true, replSoldBeforeCompletion: true,
  } as unknown as Form,
};

/** 재건축 대상 B(2021-11-15 완성) + 다른 한 채 A + 대체주택 양도(2024-06-15) — A가 무엇인지에 따라 ⑤가 선다 */
const replacementCompleted = (a: Record<string, unknown>): PipelineCell => ({
  today: "2024-06-16",
  form: {
    isOneHousehold: true, transferDate: "2024-06-15", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2016-10-15" },
    houses: [
      { id: "A", region: "non_capital", acquisitionDate: "1999-04-15", acquisitionOrigin: "general", ...a },
      { id: "B", region: "capital", acquisitionDate: "2001-08-15", acquisitionOrigin: "general" },
    ],
    replacementHouseSpecial: true, replBusinessApprovalDate: "2016-07-15", replCompletionDate: "2021-11-15", replResidenceMonths: "60", replWillResideNewHouse: true,
  } as unknown as Form,
});
const REPLACEMENT_HERITAGE = replacementCompleted({ oneHouseCulturalHeritage: true });
const REPLACEMENT_INVENTORY = replacementCompleted({ isInventoryHouse: true });
/** 상속주택 ② + 공동상속 소수지분 ③ — 대체주택 취득 전 상속(② 행은 §156의2⑦ 겹침, ③ 행은 주택 수 제외) */
const bothPools = replacementCompleted({ isInherited: true, inheritedDate: "2015-02-11", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true });
const REPLACEMENT_BOTH_POOLS: PipelineCell = {
  ...bothPools,
  form: {
    ...bothPools.form,
    houses: [
      ...(bothPools.form as unknown as { houses: object[] }).houses,
      { id: "X", region: "non_capital", acquisitionDate: "2015-03-11", acquisitionOrigin: "general", isInherited: true, isCoInherited: true, inheritedDate: "2015-03-11", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true },
    ],
  } as unknown as Form,
};

/** 별도세대 상속주택(§155② 제외) + 부득이한 사유 수도권 밖 주택(§155⑧ · 평가셋 E162) — 상속 제외 뒤 ⑧로 비과세 */
const OVERLAP: PipelineCell = {
  today: "2024-04-12",
  form: {
    isOneHousehold: true, transferDate: "2024-04-11", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2010-08-15" },
    houses: [
      { id: "inh", region: "non_capital", acquisitionDate: "1995-01-01", isInherited: true, inheritedDate: "2016-05-01", isCoInherited: false, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, acquisitionOrigin: "general" },
      { id: "b", region: "non_capital", regionCode: "4311110100", acquisitionDate: "2017-02-03", oneHouseUnavoidableOutsideCapital: true, unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalUnresolved: true, acquisitionOrigin: "general" },
    ],
  } as Form,
};

/** 일시적 2주택(종전 2015 · 신규 2023) + 양도일 당일 취득한 입주권 — 보유로 세면 2주택 + 1권리로 §89② 배제 */
const SAME_DAY: PipelineCell = {
  today: "2024-06-02",
  form: {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "500000000",
    asset: { assetKind: "housing", acquisitionDate: "2015-03-15" },
    houses: [{ id: "new", region: "non_capital", acquisitionDate: "2023-10-01", acquisitionOrigin: "general" }],
    presaleRights: [{ id: "s", type: "redevelopment_right", acquisitionDate: "2024-06-01", region: "non_capital", memberOrigin: "successor" }],
  } as Form,
};

/** 2008 양도 비거주자 1주택(거주 48개월) — §121② 단서는 2010.1.1. 이후 양도분부터 */
const NON_RESIDENT_PRE2010: PipelineCell = {
  today: "2008-06-20",
  form: {
    isOneHousehold: true, transferDate: "2008-06-19", contractTotalPrice: "500000000", transferorNonResident: true,
    asset: { assetKind: "housing", acquisitionDate: "2003-03-15", residenceInputMode: "direct", residencePeriodMonthsAsset: "48" },
  } as Form,
};

/** 2018 양도 비거주자 입주권(관리처분인가 2016 · 인가일 비과세 요건 충족) — §121② 단서의 §89①4호는 2020.1.1. 이후 */
const nonResidentRight = (eligible: "yes" | "no"): PipelineCell => ({
  today: "2018-06-20",
  form: {
    isOneHousehold: true, transferDate: "2018-06-19", contractTotalPrice: "500000000", transferorNonResident: true,
    asset: { assetKind: "right_to_move_in", acquisitionDate: "2010-05-16", redevSubject: "right", redevExemptionEligibleAtApproval: eligible, redevApprovalDate: "2016-04-28" },
  } as Form,
});

/** 2024 계약 · 잔금 전 매매특약 멸실(결정 #46) — 원칙 토지 양도로 과세 · 주택 양도로 본 결정례가 있어 확인 필요 */
const DEMOLISHED: PipelineCell = {
  today: "2024-06-02",
  form: {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "500000000", demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: "2024-01-10",
    asset: { assetKind: "housing", acquisitionDate: "2015-03-15" },
  } as Form,
};

/** 평가셋 E0061 — 동거봉양 합가 + 합가 상대 쪽 장기임대주택 1채(사전-2023-법규재산-0061) 성립 */
const E0061 = (() => {
  const d = JSON.parse(fs.readFileSync("__tests__/calc/one-house-rulings/cases/E0061.json", "utf8"));
  return (Array.isArray(d) ? d[0] : d) as { today: string; form: Form };
})();
const MERGE_RENTAL: PipelineCell = { today: E0061.today, form: clone(E0061.form) };
/** 같은 사실에서 ⑳을 선언하지 않고 상대 쪽 임대를 명부 행으로만 둔 화면(D-10) */
const MERGE_RENTAL_MISSING: PipelineCell = (() => {
  const form = clone(E0061.form) as Form & { asset: Record<string, unknown>; houses: Record<string, unknown>[] };
  form.asset.rentalHousingException = { applyException: false };
  form.houses.push({ id: "r", region: "capital", acquisitionDate: "2019-09-26", mergeOrigin: "counterpart_side", isLongTermRental: true, acquisitionOrigin: "general",
    rentalType: "A", rentalStartOfficialPrice: "300000000" }); // SR1225-12 — 넘기기 뒤 계산기는 장기임대 선언 행에 유형을 요구한다(미등록 행이라 결론 불변)
  return { today: E0061.today, form };
})();

/**
 * N-01 — ⑳ 충족(임대 1호) + 원조합원 입주권(기존주택 2016-01-01 · 관리처분인가 2023-06-01) — ⑳ 임대주택이 전환된 입주권이면 ⑳을 적용한다는 회신이
 * 있으나(서면-2015-법령해석재산-1821 등) 입력이 없어 §89② 배제(본체는 비과세).
 */
const CONVERTED_RENTAL_RIGHT: PipelineCell = {
  today: "2024-06-02",
  form: {
    isOneHousehold: true, transferDate: "2024-06-01", contractTotalPrice: "1000000000", houses: [],
    presaleRights: [
      { id: "p1", type: "redevelopment_right", acquisitionDate: "2016-01-01", region: "capital", memberOrigin: "original_house", managementDisposalApprovalDate: "2023-06-01" },
    ],
    asset: {
      assetKind: "housing", acquisitionDate: "2008-01-01", fixedAcquisitionPrice: "500000000", addressJibun: "서울특별시 종로구 청운동 1",
      residenceInputMode: "direct", residencePeriodMonthsAsset: "60",
      rentalHousingException: {
        applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
        rentalUnits: [
          {
            unitId: "b", businessRegistrationDate: "2023-02-01", rentalRegistrationDate: "2023-02-01", rentalRegisteredDate: "2023-02-01",
            rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
            standardPriceAtRentalStart: "250000000", acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true,
            hasMinimum2Units: true, rentalMonths: "16", requirementsConfirmed: true,
          },
        ],
      },
    },
  } as unknown as Form,
};

const BUNDLED_IN_CALC = "계산기는 §89② 배제 고지를 다른 문장(`article89Clause2Notices`)으로 묶어 낸다 — 게이트는 같은 `coreWouldPass`·중과 배제 축(G5-8 anchor)";
const MENU_ONLY = "판정 메뉴 전용 단계(`judgment-pipeline.ts`) — 계산기에는 이 단계가 없다";

export const ROWS_F: PipelineContractRow[] = [
  {
    id: "89-2-three-year-exception-undeclared",
    decides: THREE_YEAR, decidesWhy: "본체 비과세 — 3년 경과 예외 미선언 배제로만 과세",
    silent: unregistered(THREE_YEAR), silentWhy: "미등기 — 예외를 선언해도 과세",
    calcParitySkip: BUNDLED_IN_CALC,
  },
  {
    id: "89-2-merged-household-composition-undeclared",
    decides: MERGED, decidesWhy: "본체 통과 — 합가 전 구성 미선택 불성립으로만 과세",
    silent: unregistered(MERGED), silentWhy: "미등기 — 구성을 골라도 과세",
    calcParitySkip: BUNDLED_IN_CALC,
  },
  {
    id: "89-2-confirm:*",
    decides: CONFIRM, decidesWhy: "본체 통과 — 취득 선후 모름으로 예외 불성립",
    silent: unregistered(CONFIRM), silentWhy: "미등기 — 선후를 알아도 과세",
    calcParitySkip: BUNDLED_IN_CALC,
  },
  {
    id: "89-2-reading:*",
    decides: READING, decidesWhy: "비과세 — 반대 독법이면 §89② 배제로 과세",
    silent: unregistered(READING), silentWhy: "미등기 — 어느 독법이어도 과세(표 확장이 찾은 결함 · 종전: 고지)",
  },
  {
    id: INHERITED_PRESALE_RIGHT_SEPARATE_HOUSEHOLD_ID,
    decides: INHERITED_PRESALE, decidesWhy: "본체 통과 — 상속개시일로 넣은 분양권의 §89② 배제로만 과세",
    silent: unregistered(INHERITED_PRESALE), silentWhy: "미등기 — 분양권을 빼도 과세",
  },
  {
    id: REVERSE_DOUBLE_MERGE_UNVERIFIED_ID,
    decides: REVERSE_MERGE, decidesWhy: "역순 이중 합가 의제로 비과세(서면4팀-598 대칭 독법)",
    silent: nonResident(REVERSE_MERGE), silentWhy: "비거주자(§121②) — 의제가 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(REVERSE_MERGE),
  },
  {
    id: MERGE_PREDECESSOR_UNVERIFIED_ID,
    decides: MERGE_PREDECESSOR, decidesWhy: "상대 쪽 재건축 주택을 헐기 전 취득일로 혼인 전 보유로 보아 비과세",
    silent: nonResident(MERGE_PREDECESSOR), silentWhy: "비거주자(§121②) — 의제가 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(MERGE_PREDECESSOR),
  },
  {
    id: REPLACEMENT_NON_HOUSE_ORIGIN_ID,
    decides: NON_HOUSE_ORIGIN, decidesWhy: "대체주택 특례로 비과세 — 전제 입주권이 상가·토지 원조합원분",
    silent: nonResident(NON_HOUSE_ORIGIN), silentWhy: "비거주자(§121②) — 특례가 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(NON_HOUSE_ORIGIN),
  },
  {
    id: REPLACEMENT_SMALL_PROJECT_ERA_ID,
    decides: NON_HOUSE_ORIGIN, decidesWhy: "대체주택 특례로 비과세 — 사업시행인가 2017.3.1.이라 가로주택정비 등이면 특례 대상이 아니다(제32420호 부칙 제9조)",
    silent: nonResident(NON_HOUSE_ORIGIN), silentWhy: "비거주자(§121②) — 특례가 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(NON_HOUSE_ORIGIN),
  },
  {
    id: REPLACEMENT_SPECIAL_HOUSE_COMPLETED_ID,
    decides: REPLACEMENT_HERITAGE, decidesWhy: "국가유산주택을 빼고 대체주택 특례로 비과세 — 신축주택 완성 뒤 양도를 다룬 해석 없음",
    silent: nonResident(REPLACEMENT_HERITAGE), silentWhy: "비거주자(§121②) — 특례가 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(REPLACEMENT_HERITAGE),
  },
  {
    id: REPLACEMENT_INVENTORY_HOUSE_ID,
    decides: REPLACEMENT_INVENTORY, decidesWhy: "재고주택을 「1주택」에 세어 대체주택 특례 불성립 — 빼면 비과세",
    silent: unregistered(REPLACEMENT_INVENTORY), silentWhy: "미등기 — 재고주택을 빼도 과세",
  },
  {
    id: REPLACEMENT_INHERITED_BOTH_POOLS_ID,
    decides: REPLACEMENT_BOTH_POOLS, decidesWhy: "상속주택 ② + 소수지분 ③이 겹쳐 대체주택 특례 불성립 — ③이 없으면 비과세",
    silent: unregistered(REPLACEMENT_BOTH_POOLS), silentWhy: "미등기 — ③이 없어도 과세",
  },
  {
    id: INHERITED_SPECIAL_OVERLAP_UNVERIFIED_ID,
    decides: OVERLAP, decidesWhy: "상속 제외 뒤 §155⑧ 2중첩으로 비과세",
    silent: nonResident(OVERLAP), silentWhy: "비거주자(§121②) — 중첩이 서도 비과세를 거둔다(회수 필터)",
    calcSilent: unregistered(OVERLAP),
  },
  {
    id: SAME_DAY_RIGHT_UNVERIFIED_ID,
    decides: SAME_DAY, decidesWhy: "당일 권리를 보유로 세면 2주택 + 1권리 §89② 배제로 과세",
    silent: unregistered(SAME_DAY), silentWhy: "미등기 — 권리를 어느 쪽으로 세도 과세",
  },
  {
    id: "121-2-pre2010-non-resident-unverified",
    decides: NON_RESIDENT_PRE2010, decidesWhy: "거주자 기준 비과세 — 2010 전 양도분의 비거주자 배제 적용 여부가 결론을 가른다",
    silent: unregistered(NON_RESIDENT_PRE2010), silentWhy: "미등기 — 거주자여도 과세",
    calcParitySkip: MENU_ONLY,
  },
  {
    id: "121-2-pre2020-non-resident-right-unverified",
    decides: nonResidentRight("yes"), decidesWhy: "거주자 기준 §89①4호 비과세 — 2020 전 양도분의 비거주자 배제 적용 여부가 결론을 가른다",
    silent: nonResidentRight("no"), silentWhy: "관리처분인가일 비과세 요건 「아니오」 — 거주자여도 과세",
    calcParitySkip: MENU_ONLY,
  },
  {
    id: DEMOLISHED_BEFORE_BALANCE_UNVERIFIED_ID,
    decides: DEMOLISHED, decidesWhy: "주택으로 보면 비과세 — 멸실 특약으로 토지 양도 과세",
    silent: unregistered(DEMOLISHED), silentWhy: "미등기 — 주택으로 봐도 과세",
    calcParitySkip: MENU_ONLY,
  },
  {
    id: MERGE_RENTAL_CARVEOUT_NOTICE_ID,
    decides: MERGE_RENTAL, decidesWhy: "상대 쪽 임대 1채를 빼고 합가 특례로 비과세(0061 적용 근거)",
    silent: unregistered(MERGE_RENTAL), silentWhy: "미등기 — 임대를 빼도 과세",
  },
  {
    id: MERGE_RENTAL_CARVEOUT_MISSING_ID,
    decides: MERGE_RENTAL_MISSING, decidesWhy: "⑳ 미선언 — 임대 요건을 입력하면 0061로 비과세가 될 수 있다",
    silent: unregistered(MERGE_RENTAL_MISSING), silentWhy: "미등기 — 임대 요건을 입력해도 과세",
  },
  {
    id: CONVERTED_RENTAL_RIGHT_UNCONFIRMED_ID,
    decides: CONVERTED_RENTAL_RIGHT, decidesWhy: "⑳ 충족 · 본체 비과세 — 원조합원 입주권의 §89² 배제로만 과세(⑳ 임대주택 전환 입주권이면 비과세)",
    silent: unregistered(CONVERTED_RENTAL_RIGHT), silentWhy: "미등기 — 전환 입주권이어도 과세",
  },
];
