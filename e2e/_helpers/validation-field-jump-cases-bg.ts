/**
 * 검증 오류 → 입력칸 이동 E2E 케이스 — **Phase 3 (bg)**. 규약은 `validation-field-jump-cases.ts` 헤더와 같다.
 * 케이스 이름은 **「bg: 」 접두**로 시작한다(E2E `-g` 선택용).
 *
 * 대상: `lib/calc/transfer-tax-validate-bg.ts`(부담부증여 — 소령 §159). 한 메시지 = 한 케이스.
 */
import { CARRYOVER_DEFAULTS } from "../../lib/stores/calc-wizard-asset-carryover";
import { bundle, validBase, withPrimary, type FieldJumpCase } from "./validation-field-jump-cases";
import { makeDefaultAsset } from "../../lib/stores/calc-wizard-asset-factory";

const A = 0;

/** 0~3단계를 통과하는 부담부증여 주택(기준시가 모드) — probe 실측 */
const bgAsset = (patch: Record<string, unknown> = {}) => ({
  transferType: "burdened_gift",
  bgValuationMode: "sangjeungbeop_standard",
  bgLendingDepositTotal: "100000000",
  bgDonorRelation: "lineal_descendant",
  standardPriceAtAcq: "100000000",
  standardPriceAtTransfer: "300000000",
  ...patch,
});
const bg = (patch: Record<string, unknown> = {}) => () => withPrimary(bgAsset(patch));
/** 시가 모드 — 양도시 시가 + 취득가액 산정방식 */
const market = (patch: Record<string, unknown> = {}) =>
  bg({ bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "200000000", ...patch });
/** 시가 모드 + 감정가액(K-7, 소령 §176의2③2호) — 취득 당시 감정가액 총액을 채운 정상 입력 */
const presumed = (patch: Record<string, unknown> = {}) =>
  market({ bgAcquisitionMethod: "appraisal", bgActualAcquisitionTotal: "", bgPresumedAcquisitionTotal: "200000000", ...patch });
/** 지분 분할 취득(축 B) 60% + 40% — 감정가액을 고른 채 두 지분으로 나눈 상태 */
const axisB = () => {
  const bgPatch = bgAsset({
    bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000",
    bgAcquisitionMethod: "appraisal", bgPresumedAcquisitionTotal: "200000000",
  });
  const f = validBase();
  const a = (idx: number, num: string, over: Record<string, unknown> = {}) => ({ ...f.assets[0], ...makeDefaultAsset(idx), addressJibun: "서울 강남구 테스트동 1-1", acquisitionDate: "2015-03-01", ownershipNumerator: num, ownershipDenominator: "100", ...bgPatch, ...over });
  // 지분 2는 감정가액이 비어 있다 — 지분마다 자기 취득일 기준 값을 받으므로 그 지분 카드에서 막힌다
  return { ...f, assets: [a(1, "60"), a(2, "40", { bgPresumedAcquisitionTotal: "" })] };
};
/** 이월과세(당초 증여자) — 부담부증여 검증이 당초 증여자 취득 당시 값을 먼저 요구한다 */
const carry = (patch: Record<string, unknown> = {}) =>
  bg({
    acquisitionCause: "carryover_gift",
    carryover: { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2014-01-01", donorAcquisitionDate: "2010-01-01", donorRelation: "spouse", giftDateValuation: "300000000", donorAcquisitionPrice: "200000000" },
    ...patch,
  });
/** 부담부증여 × 소유자 분리 범위 안 — 건물만 본인(건물 종류 · 매매 · 기준시가 모드). 증여한 건물분 양도시 3억 · 취득시 1억 · 채무 1억. */
const ownerBldg = (patch: Record<string, unknown> = {}) =>
  bg({
    assetKind: "building", selfOwns: "building_only", hasSeperateLandAcquisitionDate: true,
    buildingStandardPriceAtTransfer: "300000000", buildingStandardPriceAtAcq: "100000000", bgGiftBuildingStdPriceAtTransfer: "300000000", bgOwnerSplitDebtConfirmed: true,
    ...patch,
  });
const priorRow = (patch: Record<string, unknown>) => ({ giftDate: "2020-01-01", giftAmount: "100000000", giftTaxPaid: "", computedTax: "5000000", giftTaxBase: "50000000", ...patch });

export const BG_FIELD_JUMP_CASES: FieldJumpCase[] = [
  {
    // 부담부증여 × 소유자 분리 — 범위 밖(주택)은 계속 막는다(⑤ 토글은 켜는 방향만 잠김 · 켜진 저장값은 끌 수 있다 · `bg-owner-split-scope.ts`). 건물 종류는 아래 «소유자 분리 …» 케이스가 본인 몫을 받는다.
    name: "bg: 소유자 분리 미지원", field: "selfOwns", step: 0, assetIndex: A,
    message: /^자산: 토지·건물 소유자가 다른 자산의 부담부증여는 이 경우 계산하지 않습니다 — 주택\(개별주택가격\)은/,
    form: market({ selfOwns: "building_only", standardPricePerSqmAtAcq: "1000000", acquisitionArea: "100" }),
  },
  // 부담부증여 × 소유자 분리 범위 안(건물·매매·단독 소유) — 증여한 건물분만 입력한다(`bgOwnerSplitActive` · ⑤ `BurdenedGiftOwnerSplitCard`).
  {
    name: "bg: 소유자 분리 채무 확인", field: "bgOwnerSplitDebtConfirmed", step: 0, assetIndex: A,
    message: /^자산: 인수한 채무\(임대보증금 포함\)가 증여자 본인 채무이고 증여한 건물에만 관련된다는 것을 확인하세요/,
    form: ownerBldg({ bgOwnerSplitDebtConfirmed: false }),
  },
  {
    name: "bg: 소유자 분리 양도시 건물 기준시가", field: "buildingStandardPriceAtTransfer", step: 0, assetIndex: A,
    message: /^자산: 토지·건물 소유자가 다르면 증여한 건물분의 평가액으로 계산합니다 — 양도시 건물 기준시가를 입력하세요/,
    form: ownerBldg({ buildingStandardPriceAtTransfer: "" }),
  },
  {
    name: "bg: 소유자 분리 취득시 건물 기준시가", field: "buildingStandardPriceAtAcq", step: 0, assetIndex: A,
    message: /^자산: 토지·건물 소유자가 다르면 증여한 건물분의 취득 당시 기준시가로 취득가액을 정합니다/,
    form: ownerBldg({ buildingStandardPriceAtAcq: "" }),
  },
  {
    name: "bg: 소유자 분리 증여한 부분 시가", field: "bgMarketValueOwnedPart", step: 0, assetIndex: A,
    message: /^자산: 부담부증여 시가 모드 — 증여한 건물분의 양도시 시가 평가액을 입력하세요/,
    form: ownerBldg({ bgValuationMode: "sangjeungbeop_market", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "100000000", bgMarketValueOwnedPart: "" }),
  },
  // 부담부증여 × 같은 날 취득 × 배율 초과 — 토지·건물로 나눌 기준시가를 배율 초과 분리 카드에서 받는다.
  {
    name: "bg: 배율 초과 분리 취득시 공시지가", field: "standardPricePerSqmAtAcq", step: 0, assetIndex: A,
    message: /^자산: 토지 면적이 건물 정착면적의 지역별 배율 한도를 .*취득 당시 ㎡당 개별공시지가/,
    form: bg({ acquisitionArea: "1000", transferArea: "1000", buildingFootprintArea: "55", appurtenantLandZone: "non_urban" }),
  },
  { name: "bg: 평가 유형", field: "bgValuationMode", step: 0, assetIndex: A, message: /^자산: 부담부증여 평가 유형/, form: bg({ bgValuationMode: "" }) },
  { name: "bg: 인수 채무액", field: "bgLendingDepositTotal", step: 0, assetIndex: A, message: /^자산: 부담부증여 인수 채무액\(임대보증금 \+ 담보차입금\)을 입력하세요\.$/, form: bg({ bgLendingDepositTotal: "" }) },
  {
    name: "bg: 인수 채무액 (함께 부담부증여)", field: "bgLendingDepositTotal", step: 0, assetIndex: 0, message: /^자산 1: 부담부증여 인수 채무액.*여러 물건을/,
    form: () => {
      const f = bundle(bgAsset({ bgLendingDepositTotal: "" }));
      return { ...f, assets: [{ ...f.assets[0], ...bgAsset({ bgLendingDepositTotal: "" }) }, f.assets[1]] };
    },
  },
  { name: "bg: 시가 모드 양도시 시가", field: "bgMarketValueAtTransfer", step: 0, assetIndex: A, message: /^자산: 부담부증여 시가 모드 — 양도시 시가/, form: market({ bgMarketValueAtTransfer: "" }) },
  { name: "bg: 시가 모드 취득가액 산정방식", field: "bgAcquisitionMethod", step: 0, assetIndex: A, message: /^자산: 부담부증여 시가 모드 — 취득가액 산정방식/, form: market({ bgAcquisitionMethod: "" }) },
  { name: "bg: 실지취득가액 (주택)", field: "bgActualAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 부담부증여 실지취득가액 안분 — 실지취득가액을/, form: market({ bgActualAcquisitionTotal: "" }) },
  {
    name: "bg: 실지취득가액 (토지)", field: "bgActualAcquisitionLand", step: 0, assetIndex: A, message: /^자산: 부담부증여 실지취득가액 안분 — 토지 실지취득가액/,
    form: market({ assetKind: "land", bgActualAcquisitionTotal: "", bgActualAcquisitionLand: "" }),
  },
  {
    name: "bg: 실지취득가액 (일반건물)", field: "bgActualAcquisitionLand", step: 0, assetIndex: A, message: /^자산: 부담부증여 실지취득가액 안분 — 토지 실지취득가액/,
    form: market({ assetKind: "general_building", bgActualAcquisitionTotal: "" }),
  },
  { name: "bg: 감정가액 (주택)", field: "bgPresumedAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 부담부증여 감정가액 — 취득 당시 감정가액을 입력하세요/, form: presumed({ bgPresumedAcquisitionTotal: "" }) },
  {
    name: "bg: 매매사례가액 (토지)", field: "bgPresumedAcquisitionLand", step: 0, assetIndex: A, message: /^자산: 부담부증여 매매사례가액 — 토지 취득 당시 매매사례가액/,
    form: presumed({ assetKind: "land", bgAcquisitionMethod: "salesCase", bgPresumedAcquisitionTotal: "", bgPresumedAcquisitionLand: "" }),
  },
  {
    name: "bg: 감정가액 (일반건물)", field: "bgPresumedAcquisitionLand", step: 0, assetIndex: A, message: /^자산: 부담부증여 감정가액 — 토지·건물의 취득 당시 감정가액/,
    form: presumed({ assetKind: "general_building", bgPresumedAcquisitionTotal: "" }),
  },
  {
    name: "bg: 감정가액 개산공제 기준 취득시 기준시가", field: "standardPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 부담부증여 감정가액 — 「② 양도정보」의 취득시 기준시가/,
    form: presumed({ standardPriceAtAcq: "" }),
  },
  {
    name: "bg: 상속 자산 감정가액 불가", field: "bgAcquisitionMethod", step: 0, assetIndex: A, message: /^자산: 상속받은 자산은 상속개시일 현재 .*매매사례가액·감정가액을 쓸 수 없습니다/,
    form: presumed({ acquisitionCause: "inheritance" }),
  },
  {
    name: "bg: 이월과세 × 감정가액 — 당초 증여자 감정가액", field: "bgCoDonorPresumedAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 이월과세가 적용되므로 「당초 증여자」.*감정가액을\(를\) 입력하세요/,
    form: carry({ bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000", bgAcquisitionMethod: "appraisal", bgActualAcquisitionTotal: "300000000" }),
  },
  {
    name: "bg: 이월과세 × 감정가액 — 양도인 증여일 평가액", field: "bgActualAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 이월과세 — 양도인\(증여받은 사람\)이 증여받은 때의 상증법 평가액을 입력하세요/,
    form: carry({
      bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000", bgAcquisitionMethod: "appraisal",
      bgActualAcquisitionTotal: "", bgCoDonorPresumedAcquisitionTotal: "200000000",
      bgCoDonorLandStdPriceAtAcq: "0", bgCoDonorBuildingStdPriceAtAcq: "100000000",
    }),
  },
  {
    name: "bg: 지분 분할 취득 × 감정가액 — 지분 카드별 금액", field: "bgPresumedAcquisitionTotal", step: 0, assetIndex: 1, message: /^자산 2: 부담부증여 감정가액 — 취득 당시 감정가액을 입력하세요/,
    form: axisB,
  },
  {
    name: "bg: 증축 5년 이내 감정가액 — 증축한 부분의 감정가액(§114조의2)", field: "bgPresumedExtensionAppraisal", step: 0, assetIndex: A, message: /^자산: 건물을 증축하고 증축일부터 5년 이내에 양도하면서 .*증축한 부분의 감정가액을 입력하세요/,
    form: presumed({ isSelfBuilt: true, buildingType: "extension", extensionFloorArea: "120", constructionDate: "2022-01-01" }),
  },
  {
    name: "bg: 증축한 부분의 감정가액이 감정가액 총액 초과", field: "bgPresumedExtensionAppraisal", step: 0, assetIndex: A, message: /^자산: 증축한 부분의 감정가액이 감정가액 총액\(.+원\)보다 클 수 없습니다/,
    form: presumed({ isSelfBuilt: true, buildingType: "extension", extensionFloorArea: "120", constructionDate: "2022-01-01", bgPresumedExtensionAppraisal: "999999999999" }),
  },
  {
    name: "bg: 상속 자산 환산 불가", field: "bgAcquisitionMethod", step: 0, assetIndex: A, message: /^자산: 상속받은 자산은 상속개시일 현재/,
    form: market({ acquisitionCause: "inheritance", bgAcquisitionMethod: "converted" }),
  },
  { name: "bg: 증여자-수증자 관계", field: "bgDonorRelation", step: 0, assetIndex: A, message: /^자산: 부담부증여 — 증여자-수증자 관계/, form: bg({ bgDonorRelation: "" }) },
  {
    name: "bg: 일반건물 취득시 토지 공시지가", field: "gbAcqLandPricePerSqm", step: 0, assetIndex: A, message: /^자산: 부담부증여 — 취득시 토지 ㎡당 공시지가/,
    form: bg({ assetKind: "general_building", gbAcqLandPricePerSqm: "", gbAcqBuildingValue: "50000000", bgGiftBuildingStdPriceAtTransfer: "300000000" }),
  },
  {
    name: "bg: 일반건물 취득시 건물 기준시가", field: "gbAcqBuildingValue", step: 0, assetIndex: A, message: /^자산: 부담부증여 — 취득시 건물 기준시가/,
    form: bg({ assetKind: "general_building", gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "", bgGiftBuildingStdPriceAtTransfer: "300000000" }),
  },
  { name: "bg: 기준시가 모드 취득시 기준시가 (주택)", field: "standardPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 부담부증여 기준시가 모드 — 「② 양도정보」의 취득시 기준시가/, form: bg({ standardPriceAtAcq: "" }) },
  {
    name: "bg: 기준시가 모드 취득시 기준시가 (토지)", field: "standardPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 부담부증여 기준시가 모드 — 취득시 기준시가\(또는/,
    form: bg({ assetKind: "land", standardPriceAtAcq: "", standardPricePerSqmAtAcq: "" }),
  },
  {
    name: "bg: 입주권 조합원권리가액", field: "bgRightMemberRightsValue", step: 0, assetIndex: A, message: /^자산: 조합원입주권 증여재산 평가 — 조합원권리가액/,
    form: bg({ assetKind: "right_to_move_in", bgRightMemberRightsValue: "", redevRightsValue: "" }),
  },
  {
    name: "bg: 입주권 종전 부동산 실지취득가액", field: "bgActualAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 조합원입주권 부담부증여 — 종전 부동산의 실지취득가액/,
    form: bg({ assetKind: "right_to_move_in", bgRightMemberRightsValue: "300000000", bgActualAcquisitionTotal: "" }),
  },
  { name: "bg: 사전증여 가액", field: "bgPriorGifts.0.giftAmount", step: 0, assetIndex: A, message: /^자산: 사전증여 #1 — 증여일이 입력되었으나/, form: bg({ bgPriorGifts: [priorRow({ giftAmount: "" })] }) },
  { name: "bg: 사전증여 증여일", field: "bgPriorGifts.0.giftDate", step: 0, assetIndex: A, message: /^자산: 사전증여 #1 — 증여재산가액이 입력되었으나/, form: bg({ bgPriorGifts: [priorRow({ giftDate: "" })] }) },
  { name: "bg: 사전증여 산출세액", field: "bgPriorGifts.0.computedTax", step: 0, assetIndex: A, message: /^자산: 사전증여 #1 — §58 기납부세액공제/, form: bg({ bgPriorGifts: [priorRow({ computedTax: "" })] }) },
  { name: "bg: 사전증여 과세표준", field: "bgPriorGifts.0.giftTaxBase", step: 0, assetIndex: A, message: /^자산: 사전증여 #1 — §58 한도 산정/, form: bg({ bgPriorGifts: [priorRow({ giftTaxBase: "" })] }) },
  { name: "bg: 당초 증여자 토지 기준시가", field: "bgCoDonorLandStdPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 이월과세가 적용되므로 「당초 증여자」.*취득 당시 토지·건물 기준시가/, form: carry() },
  {
    name: "bg: 당초 증여자 건물 기준시가", field: "bgCoDonorBuildingStdPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 이월과세가 적용되므로 「당초 증여자」.*취득 당시 토지·건물 기준시가/,
    form: carry({ bgCoDonorLandStdPriceAtAcq: "50000000" }),
  },
  {
    name: "bg: 당초 증여자 실지취득가액 (주택)", field: "bgCoDonorActualAcquisitionTotal", step: 0, assetIndex: A, message: /^자산: 이월과세가 적용되므로 「당초 증여자」.*실지취득가액/,
    form: carry({ bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "200000000" }),
  },
  {
    name: "bg: 당초 증여자 시가 평가액", field: "bgCoDonorMarketValueAtAcquisition", step: 0, assetIndex: A, message: /^자산: 이월과세가 적용되므로 「당초 증여자」.*취득 당시 시가 평가액/,
    form: carry({ bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "500000000", bgAcquisitionMethod: "" }),
  },
];
