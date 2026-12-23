/**
 * CompanionAcqPurchaseBlock props 타입 정의
 * 800줄 정책에 따라 메인 파일에서 분리.
 */

import type { Pre1990FormSlice } from "@/components/calc/inputs/Pre1990LandValuationInput";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export interface BlockProps {
  acquisitionDate: string;
  onAcquisitionDateChange: (v: string) => void;
  /**
   * 1985.1.1. 전 매매 취득일 덮어쓰기 — 의제취득일(`clamped`)과 원 입력(`original`)을 **호출부의 날짜 키로 한 패치에** 쓴다
   * (영 §176조의2④ 실제 취득일 보존 · 계획서 realestate-pre-deemed-purchase Q-1 B). 없으면 `onAcquisitionDateChange(clamped)`만 —
   * 일반건물처럼 같은 칸이 다른 날짜 키(`landAcquisitionDate`)를 쓰는 호출부가 키를 잃지 않게 한다(PR-3a).
   */
  onAcquisitionDateClamp?: (clamped: string, original: string) => void;
  /** 토지 취득일 칸 덮어쓰기 — 위와 같은 규약(토지 파트 실제 취득일 보존) */
  onLandAcquisitionDateClamp?: (clamped: string, original: string) => void;
  /**
   * Round 9 (2026-05-06): 매매계약일 (분양/매매계약 + 계약금 납부 기준일).
   * 신축·미분양·임대 감면 13개 조문(§99·§99의3·§98 시리즈·§97의2·§97의5·§99의2)의 시한 판정 1차 기준.
   * 주택 자산만 의미 있음. 미입력 시 acquisitionDate fallback.
   */
  assetContractDate?: string;
  onAssetContractDateChange?: (v: string) => void;
  useEstimatedAcquisition: boolean;
  onUseEstimatedChange: (v: boolean) => void;
  /** 감정가액 모드 — 자산-수준 (Step1↔Step3 통합 후) */
  isAppraisalAcquisition?: boolean;
  onIsAppraisalAcquisitionChange?: (v: boolean) => void;
  /**
   * 일반건물 증축 여부. `assetKind === "general_building"` 시만 의미가 있다.
   *
   * 이 값이 **취득가액 칸의 성격**을 가른다: 원건물이 실거래가이고 증축이 있으면 그 칸은
   * 「토지·원건물 일괄 취득가액」이 되고 일괄 필요경비 칸이 함께 열린다(`isBundledExtension`).
   *
   * 🔄 **읽기 전용이 아니다** (2026-08-12 UX 정정). 취득가액 칸 **직전**에 유무 토글을 두어
   *    `props.onAssetChange({ gbHasExtension })`로 쓴다 — 종전에는 쓰기 주체가
   *    `GeneralBuildingBlock`의 「증축 있음」 토글 하나뿐이었는데, 그 토글이 ②건물 기준시가
   *    **뒤**에 있어 사용자가 취득가액 칸을 채우는 시점에 증축 개념이 화면에 아직 없었다
   *    (⇒ 증축 포함 총액을 넣게 된다). CLAUDE.md 「모드 토글은 영향 필드 직전」 규칙.
   *
   *    ⚠️ 두 토글은 **같은 필드를 양방향 read/write**한다(별도 필드 신설·`useEffect` 미러링
   *       금지 — components/calc/CLAUDE.md 「같은 의미 폼 필드의 양방향 read/write 통합」).
   *       아래쪽 토글은 상세 입력(증축일·면적·기준시가·증축분 방식)을 계속 전담한다.
   *
   * 🪤 **종전 결함과 혼동하지 말 것**: 제거된 것은 「토지·건물 일괄 (증축분 별도)」라는 **4번째
   *    라디오 옵션**이었다(취득가액 산정 방식 축이 증축 축을 겸해 조합 상태가 됐다). 여기 토글은
   *    라디오와 **별개 축**이라 그 문제가 재현되지 않는다.
   *    계획서: `docs/02-design/features/transfer-gb-extension-4mode-matrix.plan.md` §6 Q-1
   */
  gbHasExtension?: boolean;
  fixedAcquisitionPrice: string;
  onFixedAcquisitionPriceChange: (v: string) => void;
  /** 환산취득가 분자: 취득시 기준시가 총액 (원) */
  standardPriceAtAcq: string;
  onStandardPriceAtAcqChange: (v: string) => void;
  /** 환산취득가 분모: 양도시 기준시가 총액 (원) */
  standardPriceAtTransfer: string;
  onStandardPriceAtTransferChange: (v: string) => void;
  /** 양도일 (양도시 기준시가 조회 연도 계산용) */
  transferDate?: string;
  /** 공시가격 조회용 지번 주소 */
  jibun?: string;
  /** 공동주택 기준시가 조회용 동(예: "201동") — 세대 식별 */
  dong?: string;
  /** 공동주택 기준시가 조회용 호(예: "3204") — 세대 식별 */
  ho?: string;
  /** 자산 종류 — 공시가격 API 선택 및 토지 면적 계산용 */
  assetKind?: string;
  /**
   * 자산 전체 축 A(「취득가액 산정 방식」 라디오 + 취득가액 금액)를 숨긴다.
   *
   * 일반건물이 **파트별 입력을 자기 2카드에서 직접** 받을 때 쓴다(2026-08-05 P4).
   * `isSeparateAcq`(주택·건물 경로)와 같은 자리를 가리지만, 일반건물은 `isSplitable`에
   * 포함하지 않는다 — 포함시키면 공용 `CompanionAcqDateSection`의 토글·2열 날짜가 함께 켜져
   * 일반건물의 자체 토글·건물 카드 날짜와 **중복**된다.
   */
  hideAssetAcqAxis?: boolean;
  /**
   * 「취득가액 산정 방식」 라디오만 숨기고 실거래가 취득가액 칸을 둔다 — 승계조합원 완공 APT(`isRedevSuccessorAptActualOnly`).
   * 호출부는 추계 플래그도 false로 넘겨 칸이 감정가액·매매사례가액 칸으로 바뀌지 않게 한다(④·⑧과 같은 술어).
   */
  acqBasisActualOnly?: boolean;
  /**
   * 매매로 승계한 조합원 완공 APT(부담부증여 아님) — 산정 방식 라디오 아래에 「취득일 = 사용승인일」 안내를 붙인다
   * (`isRedevSuccessorAptEstimable` · 계획서 redev-successor-apt-estimate Q-1 a). 추계 기준일·취득 당시 기준시가가 입주권 취득일이 아니다.
   */
  successorAptEstimateNote?: boolean;
  /**
   * 추계 기준일 — 「취득시 기준시가」 공시가격 조회·매매사례 조회 기준일. 비우면 `acquisitionDate`.
   * 승계조합원 완공 APT는 취득일이 사용승인일(소득세법 시행령 §162①4호)이라 입주권 취득일(`acquisitionDate`) 대신 준공일을 넘긴다.
   */
  estimateReferenceDate?: string;
  /** 취득 당시 면적 (㎡) — 취득시 기준시가 자동계산, Pre1990 환산용 */
  acquisitionArea?: string;
  onAcquisitionAreaChange?: (v: string) => void;
  /** 취득시 기준시가 면적 입력 라벨 커스텀 (증환지 당초분 = "종전토지 면적") */
  acqAreaLabel?: string;
  /** 양도 당시 면적 (㎡) — 양도시 기준시가 자동계산용 */
  transferArea?: string;
  onTransferAreaChange?: (v: string) => void;
  /** 양도시 기준시가 면적 입력 라벨 커스텀 (증환지 당초분 = "권리면적") */
  transferAreaLabel?: string;
  /** 1990 이전 취득 토지 환산 슬라이스 */
  pre1990Form?: Pre1990FormSlice;
  onPre1990Change?: (patch: Partial<Pre1990FormSlice>) => void;
  /** 취득시 기준시가 ㎡당 단가 (외부 저장 — 없으면 내부 state fallback) */
  standardPricePerSqmAtAcq?: string;
  onStandardPricePerSqmAtAcqChange?: (v: string) => void;
  /** 양도시 기준시가 ㎡당 단가 (외부 저장 — 없으면 내부 state fallback) */
  standardPricePerSqmAtTransfer?: string;
  onStandardPricePerSqmAtTransferChange?: (v: string) => void;
  /** 신축·증축 자산-수준 4필드 (Step1↔Step3 통합 후) */
  isSelfBuilt?: boolean;
  onIsSelfBuiltChange?: (v: boolean) => void;
  buildingType?: "new" | "extension" | "";
  onBuildingTypeChange?: (v: "new" | "extension" | "") => void;
  constructionDate?: string;
  onConstructionDateChange?: (v: string) => void;
  extensionFloorArea?: string;
  onExtensionFloorAreaChange?: (v: string) => void;
  /** 증축부분 취득시 기준시가 총액 (원). buildingType==="extension" 시 필수. Phase 2. */
  extensionStdPriceAtAcquisition?: string;
  onExtensionStdPriceAtAcquisitionChange?: (v: string) => void;
  /** 증축부분에 한정한 감정가액 (원). 감정가액 + 증축 + §114조의2 게이트가 열릴 때만 노출·필수(통상 경로). */
  extensionAppraisalValue?: string;
  onExtensionAppraisalValueChange?: (v: string) => void;
  /** 토지/건물 취득일 분리 (housing·building 공통) */
  hasSeperateLandAcquisitionDate?: boolean;
  onHasSeperateLandAcquisitionDateChange?: (v: boolean) => void;
  landAcquisitionDate?: string;
  onLandAcquisitionDateChange?: (v: string) => void;
  landTransferPrice?: string;
  onLandTransferPriceChange?: (v: string) => void;
  buildingTransferPrice?: string;
  onBuildingTransferPriceChange?: (v: string) => void;
  landAcquisitionPrice?: string;
  onLandAcquisitionPriceChange?: (v: string) => void;
  buildingAcquisitionPrice?: string;
  onBuildingAcquisitionPriceChange?: (v: string) => void;
  landDirectExpenses?: string;
  onLandDirectExpensesChange?: (v: string) => void;
  buildingDirectExpenses?: string;
  onBuildingDirectExpensesChange?: (v: string) => void;
  landStandardPriceAtTransfer?: string;
  onLandStandardPriceAtTransferChange?: (v: string) => void;
  buildingStandardPriceAtTransfer?: string;
  onBuildingStandardPriceAtTransferChange?: (v: string) => void;
  /**
   * 개별주택가격 미공시 취득 §164⑦ 3-시점 모드.
   * 환산취득가 + hasSeperateLandAcquisitionDate === true 일 때만 표시.
   * asset·onAssetChange와 함께 제공해야 한다.
   */
  asset?: AssetForm;
  onAssetChange?: (patch: Partial<AssetForm>) => void;
  /** 토지·건물 소유자 분리 — 본인 소유 부분 */
  selfOwns?: "both" | "building_only" | "land_only";
  onSelfOwnsChange?: (v: "both" | "building_only" | "land_only") => void;
  /** 매매사례가액 추계(§176의2③1호) 모드 토글 */
  isSalesCaseAcquisition?: boolean;
  onIsSalesCaseAcquisitionChange?: (v: boolean) => void;
  /** 매매사례가액 (원) — isSalesCaseAcquisition=true 시 엔진으로 전달 */
  similarSalesValue?: string;
  onSimilarSalesValueChange?: (v: string) => void;
  /** 매매사례가액 출처 — "rtms_auto" 시 배지 표시 */
  similarSalesSource?: "rtms_auto" | undefined;
  onSimilarSalesSourceChange?: (v: "rtms_auto" | undefined) => void;
  /** 취득 주소 시군구코드 — RTMS 자동조회 버튼 활성화 조건 */
  acquisitionSigunguCode?: string;
  /**
   * 첫 자산이 아닌 자산(함께양도 컴패니언·지분 2번째 이후) 여부.
   *
   * 🔴 **§164⑦ 3-시점 환산(PHD) 토글을 숨기는 데 쓴다.** ④가 PHD를 싣는 지점은
   *    `buildPreHousingDisclosurePayload(primary, …)` **한 곳뿐**이고 primary 전용이라,
   *    첫 자산이 아닌 자산에서는 사용자가 11칸을 채워도 **엔진에 도달하지 않는다**
   *    (⑫·⑭를 배관해도 `calcSplitGain`이 `landAcquisitionDate` 부재로 `null`을 반환해
   *     PHD 분기에 진입조차 못 한다 — 실측 응답 바이트 동일).
   *    종전에는 ⑧이 그 11칸을 **필수로 요구**해서, 채우지 않으면 진행이 막히고
   *    채우면 통째로 버려졌다.
   */
  isNonPrimaryAsset?: boolean;
  /** 주 자산 양도시 기준시가 총액이 일괄양도 안분 키인가(`bundleTransferStdIsApportionKey`) — ③ 소유자 분리 매매 환산 건물의 총액 칸을 가른다(V-6). 기본 false — 일반건물 카드(`GeneralBuildingAcquisitionCards`)는 넘기지 않는다(건물 자산이 아님). */
  transferStdIsApportionKey?: boolean;
  /** 축 B 지분 카드(자산 2~N) — ② 양도정보가 숨어 부담부증여 안내가 실제 입력 위치를 가리킨다(`CompanionAcqSpecialAssetNotices` · D-3b). */
  shareAcquisitionOnly?: boolean;
  /**
   * 취득일 칸의 검증 오류 이동 앵커 키(기본 `acquisitionDate`). 일반건물 분리 모드의 토지 카드는
   * 이 칸이 **토지** 취득일이라 `landAcquisitionDate`를 넘긴다 — 건물 취득일 오류가 이 칸으로 오지 않게.
   */
  fieldAcquisitionDate?: string;
  /**
   * 건물을 상속·증여로 취득하고 토지는 매수한 자산(D2) — 호출부(`CompanionAcquisitionCauseSection`)가 `effectiveBuildingCauseMix`로
   * **1회 계산해 주입**한다(재파생 금지). 있으면 이 블록은 **건물 원인 모드**다: 「취득일 다름」 강제 ON·잠금, 건물 칸 라벨은
   * 상속개시일·증여일(의제취득 클램프·배지 없음 — 사실값), 건물 파트는 평가액 고정 칩, 상단 자산 단위 취득가액 축·PHD 토글·
   * 신축/증축 특례는 숨긴다. 토지 매매 4방식·기준시가·자본적지출·축 A는 매매 split 그대로다.
   */
  buildingCause?: "" | "inheritance" | "gift" | "carryover_gift";
}

/** assetKind → StandardPriceInput propertyKind 변환 */
export function toPropertyKind(
  assetKind?: string,
): "land" | "building_non_residential" | "house_individual" | "house_apart" {
  if (assetKind === "housing") return "house_individual";
  if (assetKind === "land") return "land";
  // 재개발 완공 APT — 이 블록의 기준시가 칸은 매매 승계 추계에서만 열린다(원조합원은 영역이 숨는다 · `redevHidesGeneralAcqSection`).
  //   공동주택가격(총액)이다 — ㎡당 단가 × 면적(비주거 건물) 위젯이 아니다(계획서 redev-successor-apt-estimate Playwright 실측).
  if (assetKind === "redevelopment_apt") return "house_apart";
  return "building_non_residential";
}
