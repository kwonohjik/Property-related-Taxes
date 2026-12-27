/**
 * 검증 오류 → 입력칸 이동 E2E 케이스 — **Phase 3 (mixed)**. 규약은 `validation-field-jump-cases.ts` 헤더와 같다.
 * 케이스 이름은 **「mixed: 」 접두**로 시작한다(E2E `-g` 선택용).
 *
 * 대상: `transfer-tax-validate-mixed-use-asset.ts` · `-mixed-area.ts` · `-mixed-use-inheritance.ts`.
 */
import { withPrimary, type FieldJumpCase } from "./validation-field-jump-cases";

const A = 0;

/** 통과하는 겸용주택(매매 실거래가, PHD 없음) — `e2e/mixed-use-amendment.spec.ts`의 정본 시드와 같다 */
const mixedAsset = {
  assetKind: "housing",
  acquisitionCause: "purchase",
  acquisitionDate: "2010-03-15",
  isMixedUseHouse: true,
  mixedCommercialBaseArea: "99999",
  residentialFloorArea: "100",
  nonResidentialFloorArea: "100",
  mixedUseTotalLandArea: "200",
  buildingFootprintArea: "100",
  mixedTransferHousingPrice: "600000000",
  mixedTransferLandPricePerSqm: "5000000",
  mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "300000000",
  mixedAcqLandPricePerSqm: "2500000",
  mixedAcqCommercialBuildingPrice: "50000000",
  // S3-2 — 주택건물 기준시가(나목, 비례 분모): 항등(N = H − 가목) 값 — 취득 300M − 2.5M×100㎡ · 양도 600M − 5M×100㎡
  mixedAcqHousingBuildingStdPrice: "50000000",
  mixedTransferHousingBuildingStdPrice: "100000000",
  mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong",
  fixedAcquisitionPrice: "700000000",
};
/** 겸용 × 부담부증여 정상 시드(귀속만 비움) — 엔진 anchor M-0과 같은 입력. 양도시 4부분 기준시가 합 12억. */
const BG_MIXED = {
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
  bgDonorRelation: "lineal_descendant", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "700000000", bgHousingAppraisalDeclared: "none",
};
const mixed = (patch: Record<string, unknown>) => () =>
  withPrimary({ ...mixedAsset, ...patch }, { contractTotalPrice: "1500000000" });
/** 환산취득가 모드 */
const est = (patch: Record<string, unknown>) => mixed({ useEstimatedAcquisition: true, ...patch });
/** 3-시점(§164⑦) — 취득일 < 최초고시일 */
const phd = (patch: Record<string, unknown>) =>
  est({
    acquisitionDate: "2000-01-01",
    usePreHousingDisclosure: true,
    phdFirstDisclosureDate: "2005-04-30",
    phdFirstDisclosureHousingPrice: "200000000",
    phdLandPricePerSqmAtFirst: "1500000",
    phdLandPricePerSqmAtAcq: "1000000",
    phdBuildingStdPriceAtAcq: "40000000",
    phdBuildingStdPriceAtFirst: "45000000",
    phdBuildingStdPriceAtTransfer: "100000000",
    ...patch,
  });
/** Case A — 주택→상가 일부 용도변경 + 최초공시일 < 용도변경일 */
const caseA = (patch: Record<string, unknown>) =>
  phd({
    hasPartialUsageChange: true,
    partialChangeDirection: "house_to_commercial",
    partialChangeDate: "2012-01-01",
    phdCommercialBuildingStdPriceAtFirst: "30000000",
    ...patch,
  });

export const MIXED_FIELD_JUMP_CASES: FieldJumpCase[] = [
  // 겸용주택 × 부담부증여 — 일괄 차단은 사라졌다(PR-3). 조합별 가드가 «그 입력칸»으로 보낸다(엔진 MB-1~18 · UI P1 범위).
  {
    name: "mixed: 겸용 × 부담부증여 — 채무 귀속 미선택", field: "bgMortgageAttribution", step: 0, assetIndex: A,
    message: /^자산: 담보차입금 600,000,000원이 주택·상가 중 어디에 속하는지 선택하세요/,
    form: mixed({ ...BG_MIXED }),
  },
  {
    // PR-7b-7a — 상속 취득도 계산한다(소령 §163⑨ 평가액 = 취득가액). 종전 「취득원인 칸 차단」 대신 비어 있는 평가액 칸으로 보낸다.
    name: "mixed: 겸용 × 부담부증여 — 상속 취득은 상속개시일 주택분 평가액 칸", field: "mixedHousingInheritedValueOverride", step: 0, assetIndex: A,
    message: /^자산: 겸용주택 부담부증여: 증여자가 상속·증여받은 때의 주택분·상가분 상증법 평가액/,
    form: mixed({ ...BG_MIXED, bgMortgageAttribution: "unallocated", acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01" }),
  },
  {
    name: "mixed: 겸용 × 부담부증여 — 개별주택가격 미공시 환산과 함께 계산 불가", field: "usePreHousingDisclosure", step: 0, assetIndex: A,
    message: /^자산: 겸용주택 부담부증여는 개별주택가격 미공시 환산/,
    form: mixed({ ...BG_MIXED, bgMortgageAttribution: "unallocated", usePreHousingDisclosure: true }),
  },
  // ── 취득일 ──
  { name: "mixed: acquisitionDate (건물 취득일)", field: "acquisitionDate", step: 0, assetIndex: A, message: /^자산: 건물 취득일을 입력하세요/, form: mixed({ acquisitionDate: "" }) },
  {
    name: "mixed: landAcquisitionDate", field: "landAcquisitionDate", step: 0, assetIndex: A, message: /^자산: 토지 취득일을 입력하세요/,
    form: mixed({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "" }),
  },

  {
    // B0 — 토지·건물 취득일이 다르면 개별주택가격(건물 취득일)과 짝인 건물 취득일 기준 공시지가가 필수
    name: "mixed: mixedAcqLandPricePerSqmAtBuildingAcq (건물 취득일 기준 공시지가)", field: "mixedAcqLandPricePerSqmAtBuildingAcq", step: 0, assetIndex: A,
    message: /^자산: 건물 취득일\(2010-03-15\) 기준 주택부수토지/,
    form: est({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2005-06-10" }),
  },

  {
    // S3-2 — 주택분 기준시가 비례 분모(나목). 비-PHD면 취득시·양도시 모두 필수
    name: "mixed: mixedAcqHousingBuildingStdPrice (취득시 주택건물 기준시가)", field: "mixedAcqHousingBuildingStdPrice", step: 0, assetIndex: A,
    message: /^자산: 취득시 주택건물 기준시가를 입력하세요/,
    form: est({ mixedAcqHousingBuildingStdPrice: "" }),
  },
  {
    name: "mixed: mixedTransferHousingBuildingStdPrice (양도시 주택건물 기준시가)", field: "mixedTransferHousingBuildingStdPrice", step: 0, assetIndex: A,
    message: /^자산: 양도시 주택건물 기준시가를 입력하세요/,
    form: est({ mixedTransferHousingBuildingStdPrice: "" }),
  },

  // ── 면적 정보 ──
  { name: "mixed: residentialFloorArea", field: "residentialFloorArea", step: 0, assetIndex: A, message: /^자산: 주택 연면적\(㎡\)을 입력하세요/, form: mixed({ residentialFloorArea: "" }) },
  { name: "mixed: nonResidentialFloorArea", field: "nonResidentialFloorArea", step: 0, assetIndex: A, message: /^자산: 상가 연면적\(㎡\)을 입력하세요/, form: mixed({ nonResidentialFloorArea: "" }) },
  { name: "mixed: mixedUseTotalLandArea", field: "mixedUseTotalLandArea", step: 0, assetIndex: A, message: /^자산: 전체 토지 면적/, form: mixed({ mixedUseTotalLandArea: "" }) },
  { name: "mixed: buildingFootprintArea", field: "buildingFootprintArea", step: 0, assetIndex: A, message: /^자산: 건물 정착면적/, form: mixed({ buildingFootprintArea: "" }) },
  {
    name: "mixed: mixedResidentialLandAreaOverride (범위)", field: "mixedResidentialLandAreaOverride", step: 0, assetIndex: A, message: /^자산: 주택 부수토지 면적은 0 이상/,
    form: mixed({ mixedResidentialLandAreaOverride: "999" }),
  },
  {
    name: "mixed: mixedCommercialLandAreaOverride (범위)", field: "mixedCommercialLandAreaOverride", step: 0, assetIndex: A, message: /^자산: 상가 부수토지 면적은 0 이상/,
    form: mixed({ mixedCommercialLandAreaOverride: "999" }),
  },
  {
    name: "mixed: mixedResidentialFootprintOverride (범위)", field: "mixedResidentialFootprintOverride", step: 0, assetIndex: A, message: /^자산: 주택 정착면적 면적은 0 이상/,
    form: mixed({ mixedResidentialFootprintOverride: "999" }),
  },
  {
    // 상가 부수토지 비사업용 판정(「지방세법 시행령」 §101①2호·②) — 판정 경로(1동)에서 건물 전체 바닥면적 미입력 → 바닥면적 칸으로 이동. 표시 순서상 건물의 구분보다 먼저 묻는다.
    name: "mixed: mixedCommercialBaseArea", field: "mixedCommercialBaseArea", step: 0, assetIndex: A, message: /^자산: 건물 전체의 바닥면적/,
    form: mixed({ mixedCommercialBaseArea: "" }),
  },
  {
    // 바닥면적 입력 + 용도지역 미선택 — 상가 부수토지 100㎡ > 상가 몫 바닥면적 4㎡ × 최소 배율 3배 → 용도지역 칸으로 이동(상가 판정 문구). 토지 200㎡는 주택 쪽 질문이 서지 않는 크기다.
    name: "mixed: mixedZoneType (상가 판정)", field: "mixedZoneType", step: 0, assetIndex: A, message: /^자산: 용도지역을 세분해 선택하세요 — 상가 부수토지가 건물 바닥면적의 최소 배율/,
    form: mixed({ mixedCommercialBaseArea: "8", mixedCommercialLocalStdPrice: "1000000000000", mixedZoneType: "" }),
  },
  {
    // 「지방세법 시행령」 §101①2호 나목 — 바닥면적 입력 + 상가 부수토지 100㎡ > 상가 몫 바닥면적 4㎡ → 상가 건물 시가표준액 칸으로 이동. 표시 순서상 용도지역보다 먼저 묻는다(미달이면 용도지역을 읽지 않는다).
    name: "mixed: mixedCommercialLocalStdPrice", field: "mixedCommercialLocalStdPrice", step: 0, assetIndex: A, message: /^자산: 상가 부분 건물의 시가표준액/,
    form: mixed({ mixedCommercialBaseArea: "8", mixedCommercialLocalStdPrice: "", mixedZoneType: "" }),
  },
  {
    // 「지방세법」 §106② 건물의 구분(1동/1구) 미선택 + 주거 ≥ 50% + 배율 초과(전체 토지 2000㎡ > 건물 전체 정착 100㎡ × 3배) → 건물의 구분 칸으로 이동. 표시 순서상 수도권·용도지역보다 먼저 묻는다.
    name: "mixed: mixedBuildingUnit", field: "mixedBuildingUnit", step: 0, assetIndex: A, message: /^자산: 건물의 구분/,
    form: mixed({ mixedUseTotalLandArea: "2000", mixedBuildingUnit: undefined }),
  },
  {
    // 주택 부수토지 1000㎡ > 주택 정착 50㎡ × 3배 → 배율이 세액을 가른다
    name: "mixed: mixedZoneType", field: "mixedZoneType", step: 0, assetIndex: A, message: /^자산: 부수토지가 정착면적의/,
    form: mixed({ mixedUseTotalLandArea: "2000", mixedZoneType: "" }),
  },

  {
    // NBL2611-V4-HS06 — 수도권 여부 미선택 + 배율이 갈림(주택 부수토지 1000㎡ > 정착 50㎡ × 3배, 5배 한도 안이 아님) → 수도권 여부 칸으로 이동
    name: "mixed: mixedIsMetropolitanArea", field: "mixedIsMetropolitanArea", step: 0, assetIndex: A, message: /^자산: 수도권 여부를 선택하세요/,
    form: mixed({ mixedUseTotalLandArea: "2000", mixedZoneType: "general_residential", mixedIsMetropolitanArea: undefined }),
  },

  // ── 양도시 기준시가 ──
  { name: "mixed: mixedTransferHousingPrice", field: "mixedTransferHousingPrice", step: 0, assetIndex: A, message: /^자산: 양도시 개별주택공시가격을 입력하세요/, form: mixed({ mixedTransferHousingPrice: "" }) },
  { name: "mixed: mixedTransferLandPricePerSqm", field: "mixedTransferLandPricePerSqm", step: 0, assetIndex: A, message: /^자산: 양도시 개별공시지가/, form: mixed({ mixedTransferLandPricePerSqm: "" }) },

  // ── 매매 실거래가·매매사례 총액 + 취득시 안분 기준시가 ──
  { name: "mixed: fixedAcquisitionPrice (실거래가 총액)", field: "fixedAcquisitionPrice", step: 0, assetIndex: A, message: /^자산: 겸용주택 취득 실거래가액을 입력하세요/, form: mixed({ fixedAcquisitionPrice: "" }) },
  {
    name: "mixed: similarSalesValue (매매사례 총액)", field: "similarSalesValue", step: 0, assetIndex: A, message: /^자산: 겸용주택 매매사례가액을 입력하세요/,
    form: mixed({ isSalesCaseAcquisition: true, similarSalesValue: "" }),
  },
  {
    name: "mixed: mixedAcqHousingPrice (실거래가 안분)", field: "mixedAcqHousingPrice", step: 0, assetIndex: A, message: /^자산: 취득시 개별주택공시가격을 입력하세요\. \(주택분\/상가분/,
    form: mixed({ mixedAcqHousingPrice: "" }),
  },
  {
    name: "mixed: mixedAcqCommercialBuildingPrice (실거래가 안분)", field: "mixedAcqCommercialBuildingPrice", step: 0, assetIndex: A, message: /^자산: 취득시 상가건물 기준시가와 개별공시지가를 입력하세요\. \(주택분\/상가분/,
    form: mixed({ mixedAcqCommercialBuildingPrice: "" }),
  },
  {
    name: "mixed: mixedAcqLandPricePerSqm (실거래가 안분)", field: "mixedAcqLandPricePerSqm", step: 0, assetIndex: A, message: /^자산: 취득시 상가건물 기준시가와 개별공시지가를 입력하세요\. \(주택분\/상가분/,
    form: mixed({ mixedAcqLandPricePerSqm: "" }),
  },

  // ── 환산취득가 ──
  {
    name: "mixed: mixedAcqHousingPrice (환산 분자)", field: "mixedAcqHousingPrice", step: 0, assetIndex: A, message: /^자산: 취득시 개별주택공시가격을 입력하세요\. \(주택분 환산취득가/,
    form: est({ mixedAcqHousingPrice: "" }),
  },
  {
    name: "mixed: mixedAcqCommercialBuildingPrice (환산 상가분)", field: "mixedAcqCommercialBuildingPrice", step: 0, assetIndex: A, message: /^자산: 취득시 상가건물 기준시가와 개별공시지가를 입력하세요\. \(상가분 취득가액/,
    form: est({ mixedAcqCommercialBuildingPrice: "" }),
  },
  {
    name: "mixed: mixedAcqLandPricePerSqm (환산 상가분)", field: "mixedAcqLandPricePerSqm", step: 0, assetIndex: A, message: /^자산: 취득시 상가건물 기준시가와 개별공시지가를 입력하세요\. \(상가분 취득가액/,
    form: est({ mixedAcqLandPricePerSqm: "" }),
  },

  // ── 3-시점(§164⑦) ──
  { name: "mixed: phdFirstDisclosureDate", field: "phdFirstDisclosureDate", step: 0, assetIndex: A, message: /^자산: 최초 고시일을 입력하세요/, form: phd({ phdFirstDisclosureDate: "" }) },
  {
    name: "mixed: phdFirstDisclosureDate (§164⑦ 대상 아님)", field: "phdFirstDisclosureDate", step: 0, assetIndex: A, message: /^자산: 취득일\(의제취득일/,
    form: phd({ phdFirstDisclosureDate: "1999-01-01" }),
  },
  { name: "mixed: phdFirstDisclosureHousingPrice", field: "phdFirstDisclosureHousingPrice", step: 0, assetIndex: A, message: /^자산: 최초 고시 개별주택가격/, form: phd({ phdFirstDisclosureHousingPrice: "" }) },
  { name: "mixed: phdLandPricePerSqmAtFirst", field: "phdLandPricePerSqmAtFirst", step: 0, assetIndex: A, message: /^자산: 최초공시일 토지 단위 공시지가/, form: phd({ phdLandPricePerSqmAtFirst: "" }) },
  { name: "mixed: phdBuildingStdPriceAtAcq", field: "phdBuildingStdPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 취득시 주택건물 기준시가를 입력하세요. \(개별주택가격 미공시/, form: phd({ phdBuildingStdPriceAtAcq: "" }) },
  { name: "mixed: phdBuildingStdPriceAtFirst", field: "phdBuildingStdPriceAtFirst", step: 0, assetIndex: A, message: /^자산: 최초공시일 주택건물 기준시가/, form: phd({ phdBuildingStdPriceAtFirst: "" }) },
  { name: "mixed: phdBuildingStdPriceAtTransfer", field: "phdBuildingStdPriceAtTransfer", step: 0, assetIndex: A, message: /^자산: 양도시 주택건물 기준시가를 입력하세요. \(개별주택가격 미공시/, form: phd({ phdBuildingStdPriceAtTransfer: "" }) },

  // ── Case A(주택→상가 일부 용도변경, 최초공시 < 용도변경) ──
  {
    // Case A에서만 도달한다 — 비-Case A는 앞 「상가분 취득가액 산정」이 같은 값을 먼저 묻는다
    name: "mixed: phdLandPricePerSqmAtAcq (Case A)", field: "phdLandPricePerSqmAtAcq", step: 0, assetIndex: A, message: /^자산: 취득시 토지 단위 공시지가/,
    form: caseA({ phdLandPricePerSqmAtAcq: "", mixedAcqLandPricePerSqm: "" }),
  },
  { name: "mixed: phdBuildingStdPriceAtAcq (Case A)", field: "phdBuildingStdPriceAtAcq", step: 0, assetIndex: A, message: /^자산: 취득시 주택건물 기준시가를 입력하세요. \(개별주택가격 미공시/, form: caseA({ phdBuildingStdPriceAtAcq: "" }) },
  { name: "mixed: phdBuildingStdPriceAtFirst (Case A)", field: "phdBuildingStdPriceAtFirst", step: 0, assetIndex: A, message: /^자산: 최초공시일 주택건물 기준시가/, form: caseA({ phdBuildingStdPriceAtFirst: "" }) },
  { name: "mixed: phdBuildingStdPriceAtTransfer (Case A)", field: "phdBuildingStdPriceAtTransfer", step: 0, assetIndex: A, message: /^자산: 양도시 주택건물 기준시가를 입력하세요. \(개별주택가격 미공시/, form: caseA({ phdBuildingStdPriceAtTransfer: "" }) },
  {
    name: "mixed: mixedAcqCommercialBuildingPrice (Case A 취득시 상가건물)", field: "mixedAcqCommercialBuildingPrice", step: 0, assetIndex: A, message: /^자산: 4부분 안분 — 취득시 상가건물/,
    form: caseA({ mixedAcqCommercialBuildingPrice: "" }),
  },
  {
    name: "mixed: phdCommercialBuildingStdPriceAtFirst (Case A)", field: "phdCommercialBuildingStdPriceAtFirst", step: 0, assetIndex: A, message: /^자산: 4부분 안분 — 최초고시 상가건물/,
    form: caseA({ phdCommercialBuildingStdPriceAtFirst: "" }),
  },

  // ── 보유 중 일부 용도변경 ──
  {
    name: "mixed: partialChangeDirection", field: "partialChangeDirection", step: 0, assetIndex: A, message: /^자산: 보유 중 일부 용도변경 — 취득시 자산 구성/,
    form: est({ hasPartialUsageChange: true, partialChangeDirection: "" }),
  },
  {
    name: "mixed: partialChangeAcqResidentialArea (형식)", field: "partialChangeAcqResidentialArea", step: 0, assetIndex: A, message: /^자산: 취득시 주택 연면적이 잘못되었습니다/,
    form: est({ hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house", partialChangeAcqResidentialArea: "-1" }),
    unreachableInUi: "면적 칸(`DecimalInput`)이 숫자·소수점 외 문자를 지운다(「-」 포함) — 음수·비숫자를 넣을 수 없다",
  },
  {
    name: "mixed: partialChangeAcqCommercialArea (형식)", field: "partialChangeAcqCommercialArea", step: 0, assetIndex: A, message: /^자산: 취득시 상가 연면적이 잘못되었습니다/,
    form: est({ hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house", partialChangeAcqCommercialArea: "-1" }),
    unreachableInUi: "면적 칸(`DecimalInput`)이 숫자·소수점 외 문자를 지운다(「-」 포함) — 음수·비숫자를 넣을 수 없다",
  },
  {
    // 화면에는 phdCommercialBuildingStdPriceAtAcq 입력칸이 없다(폐지 — 같은 값을 mixedAcqCommercialBuildingPrice가 받는다).
    // 그 값이 stale로 남아야만 앞 Case A 검증을 지나 여기에 닿는다. 주택건물 1원 = 비우면 앞에서 막히고, 상가분 자동 안분은 0원이 되는 값.
    name: "mixed: mixedAcqCommercialBuildingPrice (주택→상가 용도변경)", field: "mixedAcqCommercialBuildingPrice", step: 0, assetIndex: A,
    message: /^자산: 보유 중 일부 용도변경\(주택→상가\) — 취득시 상가건물/,
    form: caseA({ mixedAcqCommercialBuildingPrice: "", phdCommercialBuildingStdPriceAtAcq: "30000000", phdBuildingStdPriceAtAcq: "1" }),
    unreachableInUi:
      "`phdCommercialBuildingStdPriceAtAcq`는 입력칸이 없는 폐지 필드다 — 화면의 Case A 취득시 상가건물 칸은 `mixedAcqCommercialBuildingPrice`를 쓰고, 그 값이 비면 앞 「4부분 안분 — 취득시 상가건물」이 먼저 막는다",
  },
  {
    name: "mixed: partialChangeDate (3-시점 동시 사용)", field: "partialChangeDate", step: 0, assetIndex: A, message: /^자산: 보유 중 일부 용도변경 \+ 개별주택가격 미공시 환산 동시 사용 시/,
    // 상가→주택 × PHD는 앞에서 PHD 토글로 막힌다(`mixedPhdBlockedByCommercialToHouse`) — 날짜 검사는 주택→상가로 본다
    form: phd({ hasPartialUsageChange: true, partialChangeDirection: "house_to_commercial", partialChangeDate: "" }),
  },
  {
    // 두 시점 합계가 같은 2005년 취득 — 겸용은 전기 자료를 받지 않아 환산 토글로 보낸다
    name: "mixed: §164⑦ 괄호 단서(§164⑧ 준용)", field: "usePreHousingDisclosure", step: 0, assetIndex: A,
    message: /^자산: 취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다/,
    form: phd({ acquisitionDate: "2005-04-09", phdLandPricePerSqmAtAcq: "1500000", phdBuildingStdPriceAtAcq: "45000000" }),
  },
  {
    // 2005.4.30. 전 상속은 환산을 끌 수 없다 — 준용 가액을 받는 칸으로 보낸다
    name: "mixed: §164⑦ 괄호 단서(§164⑧ 준용) — 2005.4.30. 전 상속", field: "mixedPhdProvisoHousingPrice", step: 0, assetIndex: A,
    message: /^자산: 취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다/,
    form: phd({
      acquisitionCause: "inheritance", acquisitionDate: "2005-04-09", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01",
      useEstimatedAcquisition: false, phdLandPricePerSqmAtAcq: "1500000", phdBuildingStdPriceAtAcq: "45000000",
    }),
  },
  {
    name: "mixed: usePreHousingDisclosure (상가→주택 × §164⑦)", field: "usePreHousingDisclosure", step: 0, assetIndex: A, message: /^자산: 취득시 전체가 상가였던 겸용주택/,
    form: phd({ hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house", partialChangeDate: "2015-06-01" }),
  },
  {
    // SR1225-136 — 상가 → 주택은 비과세 보유기간을 이 날부터 센다(⑧ 필수)
    name: "mixed: partialChangeDate (상가→주택 필수)", field: "partialChangeDate", step: 0, assetIndex: A, message: /^자산: 상가를 주택으로 바꾼 날\(용도변경일\)을 입력하세요/,
    form: est({ hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house", partialChangeDate: "" }),
  },
  {
    name: "mixed: partialChangeDate (형식)", field: "partialChangeDate", step: 0, assetIndex: A, message: /^자산: 용도변경일 형식이 잘못되었습니다/,
    form: phd({ hasPartialUsageChange: true, partialChangeDirection: "house_to_commercial", partialChangeDate: "2012-13-45" }),
    unreachableInUi: "날짜 칸(`DateInput`)이 월·일을 범위 안으로 자른다(`clampDay`) — 형식이 잘못된 날짜를 넣을 수 없다",
  },

  {
    name: "mixed: 겸용 × 부담부증여 — 의제취득일 전 상속은 §164⑦ 토글 필수(PR-7b-7b)", field: "usePreHousingDisclosure", step: 0, assetIndex: A,
    message: /^자산: 겸용주택 부담부증여: 의제취득일\(1985\.1\.1\.\) 전에 상속·증여받은 주택분/,
    form: mixed({ ...BG_MIXED, bgMortgageAttribution: "unallocated", acquisitionCause: "inheritance", acquisitionDate: "1983-03-15", inheritanceStartDate: "1983-03-15", decedentAcquisitionDate: "1970-01-01" }),
  },
  // ── 상속·증여 취득 겸용 ──
  {
    name: "mixed: 단서 구간(2005.4.30. 전) 상속 — §164⑦ 토글 필수(R-1)", field: "usePreHousingDisclosure", step: 0, assetIndex: A,
    message: /^자산: 개별주택가격 공시\(2005\.4\.30\.\) 전에 상속받은 주택분의 취득당시 기준시가는 §164⑦ 환산가액/,
    form: mixed({
      acquisitionCause: "inheritance", acquisitionDate: "1995-03-15", inheritanceStartDate: "1995-03-15", decedentAcquisitionDate: "1980-01-01",
      mixedHousingInheritedValueOverride: "100000000", mixedCommercialInheritedValueOverride: "100000000",
    }),
  },
  {
    name: "mixed: mixedHousingInheritedValueOverride (상속 주택분)", field: "mixedHousingInheritedValueOverride", step: 0, assetIndex: A, message: /^자산: 상속개시일 주택분 평가액/,
    form: mixed({ acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", publishedValueAtInheritance: "700000000", mixedAcqHousingPrice: "" }),
  },
  {
    name: "mixed: mixedCommercialInheritedValueOverride (상속 상가분)", field: "mixedCommercialInheritedValueOverride", step: 0, assetIndex: A, message: /^자산: 상속개시일 상가분 평가액/,
    form: mixed({ acquisitionCause: "inheritance", decedentAcquisitionDate: "2000-01-01", publishedValueAtInheritance: "700000000", mixedAcqCommercialBuildingPrice: "" }),
  },
  {
    name: "mixed: mixedHousingGiftValueOverride (증여 주택분)", field: "mixedHousingGiftValueOverride", step: 0, assetIndex: A, message: /^자산: 증여일 주택분 평가액/,
    form: mixed({ acquisitionCause: "gift", mixedAcqHousingPrice: "" }),
  },
  {
    name: "mixed: mixedCommercialGiftValueOverride (증여 상가분)", field: "mixedCommercialGiftValueOverride", step: 0, assetIndex: A, message: /^자산: 증여일 상가분 평가액/,
    form: mixed({ acquisitionCause: "gift", mixedAcqCommercialBuildingPrice: "" }),
  },
  // 양도가액 토지·건물 안분 방식(계획서 mixed-use-sale-split-basis §4.4) — `transfer-tax-validate-mixed-use-sale-split.ts`
  {
    name: "mixed: 겸용 안분 — 계약서 구분 기재 건물 양도가액 미입력", field: "buildingTransferPrice", step: 0, assetIndex: A,
    message: /^자산: 계약서에 구분 기재된 토지·건물 양도가액을 둘 다 입력하세요/,
    form: mixed({ saleSplitMode: "actual", landTransferPrice: "900000000", buildingTransferPrice: "" }),
  },
  {
    name: "mixed: 겸용 안분 — 감정평가가액 한쪽만", field: "buildingAppraisalAtTransfer", step: 0, assetIndex: A,
    message: /^자산: 양도시 감정평가가액은 토지·건물 양쪽 모두 필요합니다/,
    form: mixed({ saleSplitMode: "appraisal", landAppraisalAtTransfer: "900000000", buildingAppraisalAtTransfer: "" }),
  },
];
