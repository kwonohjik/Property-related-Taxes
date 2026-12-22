/**
 * 일반건물(토지+건물 일괄) 환산취득가 계산 — **공개 타입**.
 *
 * `general-building-valuation.ts` 800줄 정책 분리(2026-08-06, 923줄 → 타입 이동).
 * 923줄 중 이 블록이 ≈487줄이었고 `GeneralBuildingInput` 하나가 255줄이다.
 *
 * ## 이 파일에는 로직을 두지 않는다
 *
 * 타입 선언만 나열한다 — 함수·상수를 넣기 시작하면 다시 자란다. 규약은
 * `lib/tax-engine/CLAUDE.md`의 「타입 파일 분리 기준」이고, 가드는
 * `__tests__/tax-engine/general-building-valuation-types-split.anchor.test.ts` T-3이다.
 *
 * 종전 경로(`general-building-valuation.ts`)에서 계속 import할 수 있도록 그 파일이 **재수출**한다.
 */
import type { CarryoverTaxationInput } from "./transfer-carryover.types";
import type { ExpropriationValuationDetail } from "../transfer-tax-expropriation-valuation";
import type { PartAcqMode } from "../transfer-tax-split-gain";
import type { SaleSplitExemption } from "../sale-split-deemed-unclear";
import type { SaleSplitJudgmentDetail } from "./transfer-split-gain.types";
import type { ApportionBasisKind } from "../sale-split-apportion-basis";
import type { PreDeemedPurchaseDetail } from "./transfer-pre-deemed-purchase.types";

// ============================================================
// ============================================================
// 공개 타입 (Task #3 — GeneralBuildingInput/Output)
// ============================================================

/** 일반건물(토지+건물 일괄) 환산취득가 계산 입력 */
export type GeneralBuildingInput = {
  // 양도 정보
  /** 총 양도가액 (원) — 토지+건물 합계 */
  totalTransferPrice: number;
  /** 양도일 */
  transferDate: Date;
  /**
   * 계약서에 **구분 기재**된 토지 양도가액 (원) — Phase 2.
   *
   * 「소득세법」 제100조 제2항은 「각각 구분하여 기장」이 **원칙**이고 안분은 구분이 불분명할
   * 때의 예외다. 있으면 기준시가 비율 안분 대신 이 값을 쓴다.
   *
   * ⚠️ 그대로 쓰는 것이 아니라 같은 조 **제3항** 판정을 거친다 — 안분계산한 가액과 **100분의
   * 30 이상** 차이가 나면 「불분명한 때로 보아」 안분값으로 되돌린다.
   *
   * 한쪽만 주면 반대쪽은 `총액 − 입력값`으로 도출되고, **도출된 파트도 판정 대상**이다
   * (계획서 §11.3 「한쪽만 검증하고 차액으로 결정」이 실무 자료가 지적한 실수유형).
   */
  landTransferPrice?: number;
  /** 구분 기재된 건물 양도가액 (원) — 위와 동일한 규칙 */
  buildingTransferPrice?: number;
  /** 공유지분 — 지분 몫으로 줄이기 전 계약서 구분 기재(100%). §100③을 이 값으로 판정한다(`sale-split-contract-judgment.ts`). */
  saleSplitContract?: import("../sale-split-contract-judgment").SaleSplitContract;
  /**
   * 「소득세법 시행령」 제166조 제8항 예외 — 선택 시 §100③ 30% 의제가 **발동하지 않는다**.
   * 자동 판정이 불가능해(계약 근거·사실관계) 사용자 입력으로 받는다.
   */
  saleSplitExemption?: SaleSplitExemption;
  /**
   * 양도시 **감정평가가액** (토지분) — 안분 basis 서열 **1순위**
   * (「부가가치세법 시행령」 제64조 제1항 제1호 단서 · 「소득세법 시행령」 제166조 제6항이 차용).
   *
   * ⚠️ 토지·건물 **양쪽 모두 양수**여야 채택된다 — 「감정평가법인등이 **평가한** 가액」이므로
   * 0은 평가 결과가 아니라 **그 파트를 평가하지 않았다**는 뜻이다. 기준시가는 0도 값일 수 있어
   * 기준이 다른데, 그 비대칭은 의도된 것이다(계획서 §13.2).
   */
  landAppraisalAtTransfer?: number;
  /** 양도시 감정평가가액 (건물분) — 위와 동일한 규칙 */
  buildingAppraisalAtTransfer?: number;
  /**
   * 감정일자 — **시기 요건 판정에 필수**다. 유효 창 = **[(양도연도 − 1)-01-01, 양도연도-12-31]**
   * (부가령 §64①1호 괄호 + 「소득세법」 제5조 제1항 역년). 벗어나면 **기준시가로 후퇴**한다.
   */
  appraisalDateAtTransfer?: Date;

  // 취득 정보
  /** 취득일 */
  acquisitionDate: Date;

  // 면적
  /** 토지 부수면적 (㎡) */
  landArea: number;
  /** 건물 연면적 (㎡) */
  buildingArea: number;
  /**
   * 건축물 바닥면적 (㎡) — 비사업용토지 부수토지 한도의 곱셈 기준.
   *
   * 「건축법 시행령」 제119조 제1항 제3호의 **바닥면적**이며 **지하층을 포함한 각 층 중
   * 가장 넓은 값**이다(조심 2025지0451 · 대법원 2012두7073). 같은 조 제2호 **건축면적**이
   * **아니다** — 종전 주석은 "건축물대장 건축면적 또는 1층 바닥면적"이라 했고 오답이었다
   * (2026-07-30 정정).
   */
  buildingFootprintArea: number;

  // 양도시점 기준시가 (안분 분모)
  /** 양도시 개별공시지가 (원/㎡) */
  transferLandPricePerSqm: number;
  /** 양도시 건물기준시가 총액 (원) */
  transferBuildingStdPrice: number;

  // ── §164⑨ 1호 공익수용 특례 (토지 전용 — 계획 D16-GB) ──
  // 법령 조사 결론(2026-07-16): GB에서 §164⑨은 **토지분(가목)에만** 적용한다.
  //   - 시행규칙 §80⑧: "보상액 산정 기초 기준시가 = 보상금 산정 당시 해당 **토지**의 개별공시지가" →
  //     건물분(나목)은 "보상 기초 기준시가" 정의 자체가 없어 대상에서 제외(보수적).
  //   - 국세청 해석 2건(서면-2016-부동산-4026·사전-2018-법령해석재산-0057)도 전부 토지 사안.
  //   - 효과: **토지 환산 분모(§176의2②)만** min[]로 낮춘다. **안분(§166⑥)은 원 개별공시지가 유지** —
  //     안분에 낮춘 값을 넣으면 토지 상대가치 인위적 하락 → 양도가가 건물로 과다 배분(입법의도 밖).
  /** 양도원인 — "public_expropriation" 시에만 §164⑨ 게이트 진입. */
  transferCause?: "general" | "public_expropriation";
  /** NBL2611-C4 — 공익수용 사업인정 고시일(영 §168의14③3호 무조건 의제). 배율 초과분(토지 카드)의 비사업용 판정에 쓴다. 미입력이면 의제 불성립 + 확인 필요. */
  expropriationNoticeDate?: Date;
  /** 토지 보상가액 (원/㎡) — §164⑨ 1호 후보. */
  compensationPerSqm?: number;
  /** 토지 보상산정 기초 개별공시지가 (원/㎡) — §164⑨ 1호 후보(시행규칙 §80⑧). */
  compensationBasisStdPrice?: number;

  // 취득시점 기준시가 (환산 분자)
  /** 취득시 개별공시지가 (원/㎡) */
  acquisitionLandPricePerSqm: number;
  /** 취득시 건물기준시가 총액 (원) */
  acquisitionBuildingStdPrice: number;

  // 신축 취득 / 건물 별도 취득 (사례 32 — §114조의2 가산세)
  /**
   * 건물 취득일 — 소득세법 시행령 §162① 4호 기준 빠른 날
   * (사용승인서 교부일·사실상 사용일·임시사용승인일 중).
   * 미입력 시 acquisitionDate(토지 취득일) fallback ← 사례 31 호환.
   * buildingAcquisitionCause === "newConstruction" 시 validation에서 필수 강제.
   */
  buildingAcquisitionDate?: Date;
  /**
   * 토지 취득일 (M-1a, 2026-08-05). `acquisitionDate`는 **건물** 취득일이므로
   * 토지 카드의 보유기간·세율 기산일은 이 값이다. 미입력 시 `acquisitionDate` fallback(분리 OFF).
   */
  landAcquisitionDate?: Date;
  /**
   * 파트별 취득 방식 (2026-08-05 P3) — 미주입 시 둘 다 환산(이 경로의 기본 = 종전 동작).
   * 한 파트라도 환산이 아니면 그 파트는 실지거래가액을 쓰고 개산공제가 배제된다
   * (`general-building-part-acq.ts`).
   */
  landAcqMode?: PartAcqMode;
  buildingAcqMode?: PartAcqMode;
  /** 파트별 실지거래가액(§97①1호) — 비-환산 파트에서 필수 (감정가액 파트는 이 칸에 감정가액이 실린다) */
  landAcquisitionPrice?: number;
  buildingAcquisitionPrice?: number;
  /**
   * 파트별 **매매사례가액**(영 §176의2③1호) — `landAcqMode`/`buildingAcqMode === "salesCase"`인 파트의 취득가액.
   * 감정가액은 위 `*AcquisitionPrice` 슬롯을 공유하지만 매매사례가액은 주택 split 규약대로 별도 필드다.
   */
  landSalesCaseValue?: number;
  buildingSalesCaseValue?: number;
  /**
   * 토지·건물 **일괄** 취득가액 — 분리 OFF(자산 단위) 감정가액·매매사례가액의 총액 (2026-10-06 A1 F-2).
   *
   * 두 파트 모드가 같은 `appraisal`/`salesCase`이고 파트 값이 둘 다 없을 때 **취득시 기준시가 비율**로
   * 토지·건물에 나눈다(`usesBundledPartAcquisition` — 「소득세법」 §100② 본문 「취득 당시」).
   * 증축(`extensionInfo`) 경로는 이 필드를 **원건물 일괄 실가**로 따로 쓰므로 이 규칙을 적용하지 않는다.
   */
  bundledAcquisitionPrice?: number;
  /**
   * 신축취득 여부. 라우트 헬퍼에서 `buildingAcquisitionCause === "newConstruction"` 으로 도출.
   * 엔진 input에는 boolean으로 normalize 후 전달 (단일 진실 원천 유지).
   */
  isSelfBuilt?: boolean;
  /**
   * 건물 취득원인. 토지의 acquisitionCause와 별개.
   * "newConstruction"일 때 isSelfBuilt=true로 도출.
   *
   * **required** — 라우트 헬퍼 진입 전 3중 차단 (Zod·normalizeAsset M-2·validate)으로
   * 항상 정의됨 보장. 엔진 단위 테스트에서도 명시 입력 필수 (silent fallback 없음).
   */
  buildingAcquisitionCause:
    | "purchase"
    | "inheritance"
    | "gift"
    | "carryover_gift"
    | "newConstruction";

  /**
   * 토지 취득원인 (#4-a 후속 PR).
   * 미입력 시 default "purchase" — 사례 31·32 회귀 호환.
   * "inheritance"·"gift"·"carryover_gift" 시 토지 카드의 단기보유 기산점이
   * decedent/donorAcquisitionDate로 변경됨 (법 §104②1·2호).
   */
  landAcquisitionCause?:
    | "purchase"
    | "inheritance"
    | "gift"
    | "carryover_gift";
  /** 토지 상속 시 피상속인 취득일 (법 §104②1호). */
  decedentAcquisitionDate?: Date;
  /** 상속인이 아닌 수유자(유증·사인증여) — 상속 카드의 §104②1호 통산 미적용(route `buildProperties`). */
  nonHeirBequest?: boolean;
  /** 토지 증여 시 증여자 취득일 (법 §104②2호 — 이월과세 자산). */
  donorAcquisitionDate?: Date;
  /**
   * #7-b: 토지 배우자등 이월과세 (§97조의2) — landAcquisitionCause === "carryover_gift" 시 필수.
   * 단건 엔진의 비교과세(이월 시나리오 vs 통상 max) 로직이 토지 카드에 적용됨.
   */
  landCarryoverTaxation?: CarryoverTaxationInput;
  /**
   * **건물** 배우자등 이월과세 (§97의2) — `buildingAcquisitionCause === "carryover_gift"` 시.
   *
   * 법 §97의2①은 「**토지·건물** 등」이라 건물도 대상이다. 토지+건물을 함께 증여받는 것이
   * 오히려 전형이므로 토지만 지원하면 반쪽이 된다(계획 §6 Q1).
   *
   * ⚠️ 파트마다 **자기 값**을 쓴다 — 증여자 취득일·취득가액이 토지와 다를 수 있고,
   *    증여세 상당액은 영 §163의2②로 **자산별 안분**된 값이 들어온다.
   */
  buildingCarryoverTaxation?: CarryoverTaxationInput;
  /**
   * 다른 피상속인 케이스 — 건물 전용 피상속인 취득일.
   * 미입력 시 `decedentAcquisitionDate` fallback (#6 같은 피상속인 호환).
   * `buildingAcquisitionCause === "inheritance"` 시 단기보유 기산점(법 §104②1호).
   */
  buildingDecedentAcquisitionDate?: Date;
  /**
   * 다른 증여자 케이스 — 건물 전용 증여자 취득일.
   * 미입력 시 `donorAcquisitionDate` fallback (#7-a 같은 증여자 호환).
   * `buildingAcquisitionCause === "gift"` 시 단기보유 기산점(법 §104②2호 — 이월과세 자산).
   */
  buildingDonorAcquisitionDate?: Date;

  /**
   * 증축 정보 (사례 33 — §114조의2 + §166⑥ 증축 안분).
   * 미입력 시 기존 단일 건물 동작 100% 보존 (사례 31·32 회귀 위험 0).
   * extensionDate = 건물2 취득일 (영 §162①4호 빠른 날).
   */
  extensionInfo?: {
    /** 증축일 (=건물2 취득일, 영 §162①4호 빠른 날) */
    extensionDate: Date;
    /** 증축 연면적 (㎡) — 정보용 (위치지수 산정 확장 대비, 산식 미사용, 선택) */
    extensionArea?: number;
    /**
     * 증축 바닥면적 합계 (㎡) — 소득세법 §114조의2① 85㎡ 초과 게이트 전용.
     * 신축은 면적 무관, 증축만 이 값으로 가산세 발동 판정(extensionFloorArea85 > 85).
     * 정보용 extensionArea(연면적)와 구분 — 게이트에는 이 필드만 사용.
     */
    extensionFloorArea85?: number;
    /**
     * 양도시 건물2 기준시가 총액 (원) — UI에서 단가 곱한 총액 받음. ㎡당 단가 아님.
     * acquisitionMode === "estimated" 시 필수. 실가 모드 시 미입력 허용.
     */
    transferExtensionBuildingStdPrice?: number;
    /**
     * 취득시(증축시) 건물2 기준시가 총액 (원) — 환산 분자.
     * acquisitionMode === "estimated" 시 필수. 실가 모드 시 미입력 허용.
     */
    acquisitionExtensionBuildingStdPrice?: number;
    /** 건물2 취득원인 — "newConstruction"(자가증축, default) | "purchase"(매수 증축) */
    extensionAcquisitionCause: "purchase" | "newConstruction";
    /**
     * 토지+건물1 일괄 실거래 취득가액 (원).
     * 원건물이 실가 모드(acquisitionMethod === "actual") 시 필수. 환산 모드 시 미입력 허용.
     * 2-way 안분의 분자.
     */
    actualBundledAcquisitionPrice?: number;
    /**
     * 토지+건물1 일괄 실거래 필요경비 (원).
     * 원건물이 실가 모드(acquisitionMethod === "actual") 시 필수. 환산 모드 시 미입력 허용.
     * 2-way 안분의 분자.
     */
    actualBundledExpenses?: number;
    /**
     * `actualBundledExpenses`의 **성질** — 안분 시점을 가른다(2026-08-07 W-1a).
     *
     * 그 필드는 세 후보(전용 필드·양도비·legacy)를 **한 슬롯**에 담아 성질을 지운다.
     * 종전에는 전부 **취득시** 비율로 안분해, 양도비가 채택된 경우 「소득세법」 제100조
     * 제2항이 정하는 시점(양도비 = **양도 당시**)과 어긋났다.
     *
     * `capital`=취득시 · `transfer`=**양도시** · `mixed`=취득시 유지(legacy 덩어리).
     * 미주입 시 `mixed` 취급 — 종전 동작 불변.
     */
    bundledExpenseNature?: "capital" | "transfer" | "mixed";
    /**
     * 증축분 취득 방식 (필수).
     * - "estimated": 환산취득가 (소령 §176조의2②) — transferExtensionBuildingStdPrice + acquisitionExtensionBuildingStdPrice 필수
     * - "actual":    실거래가 별도 입력 — actualAcquisitionPrice 필수
     *
     * default: "estimated" (사례 33 기존 anchor 호환성 보존).
     * 엔진에서 undefined 시 "estimated" 로 처리.
     */
    acquisitionMode?: "actual" | "estimated";
    /**
     * 증축 실거래 취득가액 (원).
     * acquisitionMode === "actual" 시 필수. 환산 모드 시 미사용.
     */
    actualAcquisitionPrice?: number;
    /**
     * 증축 시 발생한 실제 필요경비 (원).
     * acquisitionMode === "actual" 시에만 유효. 환산 모드 시 미사용.
     * 미입력 시 0 처리.
     */
    actualExpenses?: number;
  };

  // 선택적
  /**
   * 「소득세법」 §104③ 미등기양도자산 — **토지 축**.
   *
   * 🔑 **일반건물은 등기 여부를 토지·건물 각각 판단한다.** 둘은 별개 부동산이고 등기부도
   * 별도라, 건물만 미등기(무허가 신축 등)이고 토지는 등기된 조합이 실무에서 흔하다.
   * §104③의 「그 자산 취득에 관한 등기를 하지 아니하고 양도」도 자산별로 읽힌다.
   *
   * 이 플래그가 가르는 것 둘:
   *   ① 개산공제율 — §163⑥1호 단서(미등기 3/1000). `estimatedDeductionRate()` 단일 경유.
   *   ② 세율군 — 라우트가 토지 카드에 실어 보내면 `classifyRateGroup`이 `unregistered`
   *      버킷(§104①10호 70%)으로 분류한다.
   *
   * ⚠️ **`unapprovedBuilding`(아래)과 다른 축이다.** 그쪽은 「지방세법 시행령」 §101① 단서의
   *    허가·사용승인 미이행(비사업용 판정)이고, 이름만 닮았다.
   */
  unregisteredLand?: boolean;
  /**
   * 「소득세법」 §104③ 미등기양도자산 — **건물 축**.
   *
   * 증축분(건물2 카드)도 이 축을 따른다 — 증축은 민법 §256 부합으로 기존 건물의 일부가 되고,
   * 등기도 별도 소유권보존등기가 아니라 표시변경등기이므로 「그 자산 취득에 관한 등기」는
   * 건물 1동 단위로 판단한다.
   */
  unregisteredBuilding?: boolean;
  /**
   * 용도지역 (§168의12 배율 결정). ZoneType 값.
   * 미입력 시 엔진이 TaxCalculationError 발생. validate 단계에서 사전 차단.
   */
  zoneType?: string;
  /** 수도권 소재 여부. 배율 3배 vs 5배 분기에 사용. */
  isMetropolitan?: boolean;
  /**
   * 「지방세법 시행령」 §101① **단서** 해당 여부 — true 시 배율 계산 없이 토지 전체 비사업용.
   * 근거: §101①단서(별도합산 제외) + 「소득세법」 §104의3①4호나목 → 비사업용.
   *
   * 범위는 **허가·사용승인 미이행 전반**이다 — 무허가 신축뿐 아니라 「건축법」 §19②1호
   * 용도변경 허가·§19⑤·§22 사용승인을 받지 않고 용도를 바꿔 사용 중인 경우도 포함된다
   * (법제처 법령해석례 25-0823, 2026.02.03).
   *
   * ⚠️ **§104③ 미등기양도자산(`unregisteredLand`·`unregisteredBuilding`)과 무관하다.**
   *    종전 이름이 `isUnregistered`여서 그 혼동을 실제로 만들었다(2026-08-11 개명).
   */
  unapprovedBuilding?: boolean;
  /**
   * 양도 당시 이 부동산이 「소득세법」 §104의2② **지정지역**에 있는가 — 양도일이 2009.3.16.~2015.12.31.일 때 배율초과 토지 카드
   * (`land_nbl`)의 §104①8호 중과 유예 판정(`judgeNblRateDeferral`)에만 쓴다. 미입력 = 지정지역으로 보고 중과 유지 + 확인 필요.
   * 사업용 토지 카드·건물 카드에는 싣지 않는다.
   */
  isDesignatedArea?: boolean;
  // ── 사례 35: 주택→상가 용도변경 (사전법규재산 2022-684·881) ──
  /** 주택→상가 단일 용도변경 토글. true 시 conversionDate·wasMultiHouseAtConversion 필수. */
  houseToCommercialConversion?: boolean;
  /** 용도변경일 — houseToCommercialConversion=true 시 필수. */
  conversionDate?: Date;
  /** 변경 당시 다주택자 여부. true → 자산 카드 LTHD 기산일 = conversionDate. */
  wasMultiHouseAtConversion?: boolean;
  // ── 사례 35 후속-1: §99-164-10 환산주택가격 분기 ──
  /** 주택으로 최초공시 후 상가로 용도변경 — 환산취득가 모드에서만 의미. */
  hasFirstDisclosure?: boolean;
  /** 최초공시주택가격 (원). hasFirstDisclosure=true 시 필수. */
  firstDisclosurePrice?: number;
  /** 최초공시 당시 토지 기준시가 총액 (원). hasFirstDisclosure=true 시 필수. */
  firstDisclosureLandStdPrice?: number;
  /** 최초공시 당시 건물 기준시가 총액 (원). hasFirstDisclosure=true 시 필수. */
  firstDisclosureBuildingStdPrice?: number;
  // ── §97②2호 단서 swap (환산 전용, 자산-총액 단위) ──
  /**
   * 자본적지출 (원, 자산 총액 — §97①2호). §97②2호 단서 swap 판정용.
   * 나목(자본적지출+양도비) > 가목(환산취득가+개산공제 합) 시 나목을 필요경비로 적용.
   */
  capitalExpenditure?: number;
  /** 양도비 (원, 자산 총액 — §97①3호). swap 판정용. */
  transferExpense?: number;
  /**
   * 감가상각비 (원, §97③) — **건물분**에 귀속된다(조심2013서4988 「건물분 감가상각누계액」).
   * 원건물 카드(`building`·`building1`)의 취득가액에서 공제하고, §97②2호 단서 비교의 가목은 공제 **후** 값으로 한다.
   * 증축분(`building2`)·토지 카드에는 적용하지 않는다. `attachBuildingDepreciation`이 카드에 싣는다.
   */
  depreciationAmount?: number;
  /**
   * 파트별 자본적지출+양도비 (원) — **직접 귀속**. 하나라도 주어지면 §97②2호 판정이
   * **파트 단위**로 전환된다(O-1 — `general-building-swap.ts` 참조).
   *
   * 「소득세법」 §97②2호 본문의 「자산별로」 + 「소득세법 시행령」 §163⑥이 토지(1호)·건물(2호)을
   * 별개 호로 두는 구조가 근거다. 자산 단위 입력만 있으면 파트별 귀속을 알 수 없어
   * 종전 자산총액 판정을 유지한다.
   */
  landDirectExpenses?: number;
  buildingDirectExpenses?: number;
  /**
   * 자본적지출 중 **증축 전**에 지출한 금액 (원) — 증축(`extensionInfo`)이 있을 때만 읽는다
   * (`docs/00-pm/gb-extension-capex-timing.plan.md` Q-1 a · 2026-10-23).
   *
   * 증축 전에는 증축분이 없었으므로 그 지출은 증축분(`building2`)에 배분하지 않는다(「소득세법 시행령」 §163③ — 지출이 가해진
   * 양도자산의 필요경비). 증축 후 지출은 원건물·증축분에 양도가액 비율로 나눈다(Q-2 a).
   * `capitalExpenditureBeforeExtension` ≤ `capitalExpenditure`(자산 단위 · 토지분 포함) · `buildingDirectExpensesBeforeExtension`
   * ≤ `buildingDirectExpenses`(건물 파트 칸).
   */
  capitalExpenditureBeforeExtension?: number;
  buildingDirectExpensesBeforeExtension?: number;
  /**
   * 공유지분율 (0 < r ≤ 1, 미전달 시 1). **개산공제(소득령 §163⑥) base 축소 전용**.
   *
   * 기준시가·면적은 물건 전체(100%) 값을 유지한다 — 환산 산식에서 분자·분모로 함께 나타나 상쇄되고,
   * §166⑥ 안분 비율도 100% 스케일을 전제하기 때문이다. 호출부가 `TransferTaxInput.ownershipRatio`를
   * 그대로 내려준다(서브엔진 재판정 금지).
   *
   * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.engine.design.md §2.1
   */
  ownershipRatio?: number;
  /**
   * §163⑨ 상속 취득 게이트 — **표시 전용 echo**(Phase 2 C2).
   *
   * 상속 파트의 취득가액 자체는 `landAcquisitionPrice`/`buildingAcquisitionPrice`(파트별
   * 실지거래가액 슬롯)로 들어온다 — 같은 항이 상속개시일 평가액을 「취득당시의 실지거래가액으로
   * **본다**」고 하므로 별도 축이 필요 없다. 이 두 플래그는 결과 카드가 「환산취득가」 대신
   * 「상속개시일 평가액」으로 라벨을 바꾸는 **유일한 소스**다.
   */
  acquisitionByInheritance?: boolean;
  buildingAcquisitionByInheritance?: boolean;
  /** §163⑨ 상속·증여 파트 취득가액의 근거 — 표시 전용 echo(④가 정하고 실가 파트 카드로 되돌린다 · 세액 무관). */
  landSec1639Basis?: GbSec1639Basis;
  buildingSec1639Basis?: GbSec1639Basis;
  /** 파트 슬롯에 이미 들어간 상속·증여 취득세 등 부대비용(영 §89①3호) — 표시 전용 echo(3차 C-1 · 실가 파트 카드 `inheritanceIncidentalCost`). */
  landInheritanceIncidentalCost?: number;
  buildingInheritanceIncidentalCost?: number;
};

/** 양도가 안분 결과 */
export type GeneralBuildingAllocation = {
  /** 토지 양도가 (원) */
  land: number;
  /** 건물 양도가 (원) */
  building: number;
};

/** 환산취득가 결과 */
export type GeneralBuildingAcquisition = {
  /** 토지 환산취득가 (원) */
  land: number;
  /** 건물 환산취득가 (원) */
  building: number;
};

/** 개산공제 결과 */
export type GeneralBuildingEstimatedDeduction = {
  /** 토지 개산공제 (원) */
  land: number;
  /** 건물 개산공제 (원) */
  building: number;
  /**
   * 개산공제 base로 **실제 사용된 값** = `floor(취득시 기준시가 × 지분율)`.
   * 표시 산식 「… × 3%」가 표시된 개산공제를 그대로 만들어내게 하는 echo다 — 100% 기준시가를
   * 노출하면 지분 자산에서 산식이 자기 값을 못 만든다(`feedback_engine_result_display_drift`).
   * 단독소유면 기준시가와 같다.
   */
  landBase?: number;
  /**
   * 개산공제 base로 **실제 사용된 값** = `floor(취득시 기준시가 × 지분율)`.
   * 표시 산식 「… × 3%」가 표시된 개산공제를 그대로 만들어내게 하는 echo다 — 100% 기준시가를
   * 노출하면 지분 자산에서 산식이 자기 값을 못 만든다(`feedback_engine_result_display_drift`).
   * 단독소유면 기준시가와 같다.
   */
  buildingBase?: number;
  /**
   * 개산공제율로 **실제 사용된 값**(§163⑥ 3/100 · 1호 단서 미등기 3/1000) — 토지분.
   *
   * 🔴 base echo만으로는 부족했다(2026-09-20). 표시 층 6곳이 율을 「3%」로 박아, 미등기
   * 자산에서 **적힌 산식이 적힌 값을 만들어내지 못했다** — 실측으로 base 238,000,000 ·
   * 개산공제 714,000인데 화면은 「238,000,000 × 3%」(= 7,140,000)라고 적었다. 세액은 맞고
   * 검산만 10배 어긋난 것이다. base와 같은 이유로 율도 echo한다.
   * 산출은 `estimatedDeductionRate()` 단일 경유 — 표시 층이 율을 다시 판정하지 않는다.
   */
  landRate?: number;
  /** 개산공제율로 실제 사용된 값 — 건물분(증축분 포함, 건물 1동 단위로 등기 여부를 본다). */
  buildingRate?: number;
  /**
   * 증축분(건물2) 개산공제 base로 **실제 사용된 값** = `floor(취득시 증축 기준시가 × 지분율)`.
   *
   * 🔴 토지·건물1은 base echo가 있었는데 증축분만 없어, 표시 층이 100% 값(`acqExtensionStdTotal`)을
   * 적었다 — 지분 자산에서 **적힌 산식이 적힌 값을 만들어내지 못했다**(실측 지분 0.5:
   * 「1,000,000 × 3% = 15,000」인데 1,000,000 × 3% = 30,000). F-20.
   *
   * **개산공제 경로에서만 채운다** — 증축분을 실가로 직접 입력하면 그 필요경비는 개산공제가
   * 아니라 실비라 율도 base도 없다. `undefined`가 그 신호다(F-19와 같은 규율).
   */
  extensionBase?: number;
};

/**
 * aggregate 엔진에 넘길 자산 카드 구조
 * TransferTaxItemInput과 호환 — 나머지 필드는 호출부에서 주입
 */
export type AssetCardForAggregate = {
  /** 자산 식별자 */
  propertyId: string;
  /** 자산 표시명 */
  propertyLabel: string;
  /** 자산 유형 */
  propertyType: "land" | "general_building_unit";
  /** 안분된 양도가 (원) */
  transferPrice: number;
  /** 환산취득가 (원) */
  acquisitionPrice: number;
  /**
   * 감가상각비 (원, §97③) — **원건물 카드에만** set. 이 카드의 취득가액에서 공제할 금액(취득가액 이하로 절삭).
   * `acquisitionPrice`는 공제 **전** 값이다 — 공제는 단건 엔진(`calcTransferGain`)이 한 번만 한다.
   */
  depreciationAmount?: number;
  /** 개산공제 (원) */
  expenses: number;
  /**
   * `expenses` 중 양도자 본인 **자본적지출**(§97①2호) 몫 — 실가 경로(환산 `swap` 없음)의 이월과세 카드만 읽는다.
   * 없으면 분리할 수 없는 한 덩어리(legacy `directExpenses`·§159 개산공제)로 보아 전액을 양도비 쪽에 싣는다 —
   * 신고서 「취득가액」 칸으로 옮겨 얹는 몫이 자본적지출뿐이기 때문이다(계획서 `carryover-a-gb-card-filing-acq-cell-label.plan.md` §5.1).
   */
  expensesCapex?: number;
  /**
   * 환산취득가 사용 여부.
   * - 토지·건물1(실가 안분): false
   * - 건물2(환산취득가): true
   * - 사례 31·32(전체 환산): true
   */
  usedEstimatedAcquisition: boolean;
  /** 환산취득가액 (환산 미사용 시 0) */
  estimatedBase: number;
  /** 개산공제액 (환산 미사용 시 0) */
  estimatedDeduction: number;
  /** 취득일 */
  acquisitionDate: Date;
  /** 양도일 */
  transferDate: Date;
  /** 비사업용토지 여부 */
  isNonBusinessLand: boolean;
  /** 비사업용 토지(`land_nbl`) 카드만 set — 부모 부동산의 지정지역 선언(입력 `isDesignatedArea`). 8호 중과 유예 판정용. */
  isDesignatedArea?: boolean;
  /**
   * 건물 카드만 set. 라우트가 TransferTaxItemInput 매핑 시 isSelfBuilt 패스스루용.
   * 소득세법 §114조의2 ① 가산세 발동 여부 판단에 사용.
   */
  isSelfBuilt?: boolean;
  /**
   * 건물 카드만 set. 영 §162①4호 빠른 날
   * (사용승인서 교부일·사실상 사용일·임시사용승인일 중).
   * 환산취득가액 가산세(소득세법 §114조의2 ①)의 5년 기산점이자
   * 건물 LTHD 보유기간 기산점.
   */
  buildingAcquisitionDate?: Date;
  /** 건물 카드만 — 부담부증여 K-5/K-7 × 본인 신축(PR-5b)·K-5 × 증여자 신축(`donor`, PR-5c)의 §114조의2 신호(`general-building-bg-penalty-signal.ts`). `donor`면 `buildingAcquisitionDate`는 증여자 신축·증축일(5년 기산점만)이고 보유기간 축은 `acquisitionDate`다. */
  penaltyAxis?: { acquisitionMethod: "estimated" | "appraisal"; base: number; donor?: true };
  /**
   * 토지 취득일 (M-1a, 2026-08-05). `acquisitionDate`는 **건물** 취득일이므로
   * 토지 카드의 보유기간·세율 기산일은 이 값이다. 미입력 시 `acquisitionDate` fallback(분리 OFF).
   */
  landAcquisitionDate?: Date;
  /**
   * 파트별 취득 방식 (2026-08-05 P3) — 미주입 시 둘 다 환산(이 경로의 기본 = 종전 동작).
   * 한 파트라도 환산이 아니면 그 파트는 실지거래가액을 쓰고 개산공제가 배제된다
   * (`general-building-part-acq.ts`).
   */
  landAcqMode?: PartAcqMode;
  buildingAcqMode?: PartAcqMode;
  /** 파트별 실지거래가액(§97①1호) — 비-환산 파트에서 필수 */
  landAcquisitionPrice?: number;
  buildingAcquisitionPrice?: number;
  /**
   * 이 카드의 **취득가액 산정 방식 echo** (2026-10-06 A1 E-1) — 결과 표시(⑦)와 §114조의2 판정이 소비한다.
   *
   * boolean `usedEstimatedAcquisition`은 환산 여부만 알아 감정·매매사례 파트가 「실거래가」로 읽혔다
   * (개산공제가 적용된 파트에 「실지거래가액 파트라 개산공제 미적용」이 붙는 거짓 문구).
   * **옛 이력(저장 결과)에는 필드가 없다 — `undefined`는 현행 동작 유지**(소비처가 판정 불가로 처리).
   */
  acquisitionMode?: PartAcqMode;
  /**
   * `acquisitionMode === "actual"`인 카드의 **실거래가가 어디서 왔는가** echo (Phase C E-U2, 표시 전용 — 산식·값 불변).
   *
   * 같은 `actual`이 두 의미다 — 카드 `acquisitionMode`·`usedEstimatedAcquisition`은 둘 다 동일(`actual`·`false`)이라
   * 이 값 없이는 구별할 수 없다:
   *  · `part_input` — 파트별 실거래가를 **직접 입력**(별개 취득, 실/환산 혼합의 실가 파트 등). 결과 산식은 입력값 그대로이며
   *    「양도가액 × 취득시/양도시 기준시가」 같은 환산·안분 등식을 붙이면 거짓이다.
   *  · `bundled_apportion` — 같은 취득일 **일괄 총액**을 취득시 기준시가 비율로 토지·건물에 안분(사례 35). 안분 산식이 맞다.
   *  · `inherited` — 토지·건물 모두 상속(C1)의 상속개시일 평가액(「소득세법 시행령」 §163⑨ — 취득당시 실지거래가액으로 본다). 안분식이 아니다
   *    (종전 표시: 「0 × … = 평가액」 거짓 등식 · `gb-bundled-result-formulas.plan.md` Q-2).
   * 부담부증여 경로와 구 `resultData`는 채우지 않는다 — 소비처는 `undefined`면 종전 표시를 유지한다.
   * `bundledActualAcquisitionPrice > 0`으로 가르면 숨은 자산 단위 총액이 폼에 남아 있을 때(실거래가/실거래가 + stale) 틀린다.
   */
  actualSource?: "part_input" | "bundled_apportion" | "inherited";
  /**
   * 실가 파트가 §163⑨ 상속·증여 파트면 그 취득가액의 근거(표시 전용 — 산식·값 불변). `actualSource`만으로는 부분 상속·증여 파트가
   * `part_input`(「실거래가」)으로 적히고, C1 `inherited`는 단서 ②(영 §164 가액)가 채택돼도 「상속개시일 평가액」으로 적혔다.
   * 구 `resultData`는 없다 — 소비처는 `undefined`면 `actualSource` 표시를 유지한다.
   */
  sec1639Basis?: GbSec1639Basis;
  /**
   * [표시 전용] 카드 `expenses` 중 **취득 부대비용**(취득세·등록면허세·중개수수료 등) 몫 — 세액 불변.
   * 「소득세법 시행령」 §163①1호(→ §89①1호)상 취득가액에 들어가는 금액이라 신고서(별지 제84호서식 부표1 ⑫ = 부표3 ⑤)는
   * 취득가액 칸에 적는다. 증축 일괄의 전용 칸(`bundledExpenseNature: "capital"`)이 일괄 안분된 실가 파트에만 싣는다.
   * 옛 결과에는 없다 — 소비처는 `undefined`면 종전 표시(필요경비 칸)를 유지한다. 계획: `gb-ext-incidental-cost-filing-row`.
   */
  acquisitionIncidentalCost?: number;
  /**
   * [표시 전용] 이 실가 파트 취득가액(§163⑨ 평가액 · 단서 max 뒤)에 **이미 들어 있는** 상속·증여 취득세 등 부대비용(영 §89①3호) — 세액 불변.
   * 위 `acquisitionIncidentalCost`(카드 `expenses` 중 취득 부대비용 몫 — 증축 일괄)와 다른 값이다. 계획: inheritance-incidental-remaining-closed C-1.
   */
  inheritanceIncidentalCost?: number;
  /**
   * 건물 카드에만 set. 토지 카드는 undefined.
   * `propertyType === "general_building_unit"` 카드에만 의미 있음.
   * 라우트가 TransferTaxItemInput 매핑 시 acquisitionCause로 전달.
   */
  buildingAcquisitionCause?:
    | "purchase"
    | "inheritance"
    | "gift"
    | "carryover_gift"
    | "newConstruction";
  /**
   * 토지 카드에만 set (#4-a 후속 PR). 건물 카드는 undefined.
   * 라우트가 TransferTaxItemInput 매핑 시 acquisitionCause로 전달.
   * "inheritance"·"gift" 시 단건/aggregate 엔진의 단기보유 판정 기산점이
   * decedent/donorAcquisitionDate로 변경됨 (법 §104②1·2호).
   */
  landAcquisitionCause?:
    | "purchase"
    | "inheritance"
    | "gift"
    | "carryover_gift";
  /** 토지 상속 시 피상속인 취득일 (법 §104②1호 단기보유 기산점). */
  decedentAcquisitionDate?: Date;
  /** 토지 증여 시 증여자 취득일 (법 §104②2호 단기보유 기산점 — 이월과세 자산). */
  donorAcquisitionDate?: Date;
  /**
   * #7-b: 배우자등 이월과세 (§97조의2) — 토지·건물 카드 각각에 set.
   * 라우트가 TransferTaxItemInput.carryoverTaxation로 전달 →
   * aggregate가 단건 엔진 호출 시 자동 비교과세 수행.
   */
  carryoverTaxation?: CarryoverTaxationInput;
  /**
   * 환산 모드 이월과세 **분자** — 증여자 취득 당시 그 파트의 기준시가 (설계 D9-8).
   * `buildProperties`가 카드 input의 `standardPriceAtAcquisition`으로 옮긴다.
   */
  carryoverDonorStandardPriceAtAcquisition?: number;
  /**
   * 환산 모드 이월과세 **분모** — 그 파트의 **양도 당시** 기준시가.
   *
   * 🔑 사용자에게 받지 않는다 — 일반건물이 이미 아는 값이다(토지 `perSqm × 면적` ·
   *    건물 `transferBuildingStdPrice`). 받으면 화면 안분 산식과 계산이 갈린다.
   */
  standardPriceAtTransferForCarryover?: number;
  /** 환산 이월과세 카드의 개산공제 base 지분율(0<r<1) → 카드 input `lumpSumDeductionOwnershipRatio`. 분자·분모는 100% 그대로. */
  carryoverLumpSumOwnershipRatio?: number;
  /**
   * 증축 건물 카드 여부 (사례 33 — building2 카드에만 true).
   * 결과 카드 배지 표시용. 산식에는 미사용.
   */
  isExtensionBuilding?: boolean;
  /**
   * 건물2(증축) 카드만 "extension" set. 소득세법 §114조의2① 85㎡ 게이트 진입용.
   * 라우트(buildProperties)가 TransferTaxItemInput.buildingType으로 패스스루.
   * 건물1·토지·신축 건물은 undefined(extension 아님 → 신축/일반 취급).
   */
  buildingType?: "new" | "extension";
  /**
   * 증축 바닥면적 합계 (㎡) — buildingType==="extension" 카드만 set.
   * 라우트가 TransferTaxItemInput.extensionFloorArea로 패스스루 → 85㎡ 초과 게이트.
   */
  extensionFloorArea?: number;
  /**
   * 사례 35: 주택→상가 용도변경 LTHD 분기 — 각 자산 카드에 동일 spread.
   * `propertyType === "general_building"` 자산 전체 속성이므로 토지·건물 모든 카드에 전파.
   */
  houseToCommercialConversion?: boolean;
  conversionDate?: Date;
  wasMultiHouseAtConversion?: boolean;
};

/** 일반건물(토지+건물 일괄) 환산취득가 계산 출력 */
export type GeneralBuildingOutput = {
  // 중간 계산값 (테스트·UI 노출용)
  /** 양도가 안분 결과 — 구분 기재가 인정되면 그 값, §100③ 발동 시 안분값 */
  allocation: GeneralBuildingAllocation;
  /**
   * §100③ 판정 상세 — **구분 기재가 있을 때만** 채워진다(Phase 2).
   *
   * 비교 대상이 없는 일괄양도에서 `{deemedUnclear:false}`로 메우면 「판정했고 통과했다」로
   * 침묵 오표시된다. split 경로(`SplitGainResult.saleSplitJudgment`)와 같은 계약이다.
   */
  saleSplitJudgment?: SaleSplitJudgmentDetail;
  /**
   * 양도가액을 **구분 기재 없이 안분**했을 때 엔진이 실제로 쓴 basis 종류 — 표시 전용 echo(`saleSplitJudgment`와 배타).
   * 토지·건물 양도가액이 둘 다 비면 비교 대상이 없어 판정이 비므로, 폼에서 「구분 기재」를 골랐는데 두 칸을 비운 경우의 안내 한 줄이 읽는다.
   * split 경로(`SplitGainResult.saleApportionBasisKind`)와 같은 계약이다. 세액·양도가액에는 영향이 없다.
   */
  saleApportionBasisKind?: ApportionBasisKind;
  /** 환산취득가 결과 */
  acquisition: GeneralBuildingAcquisition;
  /** 개산공제 결과 */
  estimatedDeduction: GeneralBuildingEstimatedDeduction;
  /**
   * §99-164-10 환산주택가격 산정 상세 — `hasFirstDisclosure`로 실제 환산이 적용됐을 때만.
   *
   * 이 값은 **취득당시 기준시가를 덮어쓴 근거**다. 종전에는 override가 조용히 값만 바꾸고
   * 사라져 결과 화면에서 「취득당시 기준시가가 왜 이 값인지」를 볼 수 없었다(2026-08-13 추가).
   */
  convertedHousing?: import("../general-building-converted-housing").ConvertedHousingDetail;

  // 비사업용토지 판정
  /** 건축물 바닥면적 (㎡) — 각 층 중 최대(지하 포함). 사용자 직접 입력 */
  buildingFootprintArea: number;
  /** 적용 배율 (3/5/10배) */
  appliedMultiplier: number;
  /** 배율 산출 근거 ("수도권 주·상·공 3배" 등) */
  multiplierDetail: string;
  /** 인정 한도 = 건축물 바닥면적(각 층 중 최대) × 배율 (㎡) */
  allowedLandArea: number;
  /** true = 사업용 (배율 내, 중과 미발동) */
  isWithinNblRatio: boolean;
  /** 비사업용 초과 면적 (㎡). 사업용이면 0. */
  nonBusinessArea: number;
  /** 비사업용 초과 비율 (0~1). 토지 카드 분할 기준. */
  nonBusinessRatio: number;
  /**
   * NBL2611-C4 — 배율(기준면적) 초과분의 공익수용 무조건 의제(영 §168의14③3호) 고지: 수용인데 고시일이 없으면 확인 필요, 의제 성립이면 근거,
   * 이월과세 토지는 수증일 기준이라 증여자 취득일 기준이면 달라질 수 있다는 고지. 없으면 `undefined`. 결과 화면이 `nonBusinessRatio` 고지와 함께 모은다.
   */
  expropriationDeemNotices?: string[];

  // aggregate 엔진에 넘길 자산 카드 2장
  assetCards: AssetCardForAggregate[];

  // ── 산식 분모/분자 변수 (UI 자산별 산식 인라인 표시용 — optional) ──
  // §166⑥ 양도가 안분 분모: 토지 기준시가 + 건물 기준시가 (+ 증축건물 기준시가, 사례 33)
  /** 양도시 토지 기준시가 총액 (원) = transferLandPricePerSqm × landArea */
  landStdTotal?: number;
  /** 양도시 원건물 기준시가 총액 (원) — sample DB 입력값 그대로 */
  buildingStdTotal?: number;
  /** 양도시 증축건물 기준시가 총액 (원) — 사례 33만 채움 */
  extensionStdTotal?: number;
  /** 취득시 토지 기준시가 총액 (원) — 환산/일괄 안분 분모 */
  acqLandStdTotal?: number;
  /** 취득시 원건물 기준시가 총액 (원) */
  acqBuilding1StdTotal?: number;
  /** 취득시 증축건물 기준시가 총액 (원) — 사례 33 환산 모드만 채움 */
  acqExtensionStdTotal?: number;
  /** 일괄 실가 취득가액 (원) — 실가 모드에서만 채움. UI 안분 산식 분자. */
  bundledActualAcquisitionPrice?: number;
  /** 일괄 실가 양도비(자본적지출+양도비) (원) — 실가 모드에서만 채움. */
  bundledActualExpenses?: number;
  /**
   * 실가 경로 **자산 단위 자본적지출·양도비 echo** — 신규 두 칸 입력일 때만 채운다(legacy `directExpenses` 후퇴·옛 이력은 없음).
   * 표시 계층(`buildGbExpenseFormula`)이 파트 필요경비의 산식을 적을 때 쓴다 — 엔진 산식 변경 없음(echo-field-pattern).
   * `bundledActualExpenses`(legacy 칸)와 **다른 슬롯**이다: 신규 칸 입력에서 그 값은 0이라 산식이 `0 × …`로 값을 못 만들었다.
   */
  bundledActualCapitalExpenditure?: number;
  bundledActualTransferExpense?: number;
  /**
   * 양도비를 토지·건물로 나눌 때 비례시킨 **자산가액**(「소득세법」 §100② 후문) — 구분 기재 채택이면 그 가액, 감정이면 감정가액,
   * 기준시가 안분이면 양도시 기준시가. `assetCards[].transferPrice`(안분 결과)와 다를 수 있다(floor·잔액 흡수).
   */
  bundledActualTransferBasis?: { land: number; building: number };
  /**
   * 파트 자본적지출 칸(`landDirectExpenses`·`buildingDirectExpenses`) 입력값 — 있으면 그 파트의 자본적지출은 안분이 아니라 이 값이다
   * (양도비 몫은 따로 더한다). 표시 계층이 「직접 입력」 항목으로 적는다 — 엔진 산식 변경 없음(echo-field-pattern).
   */
  bundledActualPartCapitalExpenditure?: { land?: number; building?: number };
  /**
   * 카드별 §97②1호 **가산액**(실가 파트의 자본적지출·양도비 몫 — swap 파트 축 `addition`) echo. propertyId → 금액.
   * 최종 필요경비 = 카드 `expenses` + 이 값이다. 표시 계층이 「자기 경비 + 안분 가산」 산식을 적을 때 쓴다(E-1 · 엔진 산식 변경 없음).
   */
  partDirectAddition?: Record<string, number>;
  /**
   * 위 가산분 중 **증축 전 자본적지출**(원건물에만 귀속 — 안분이 아니다)의 카드별 몫 — 표시 계층이 「증축 전 자본적지출 + 안분」으로
   * 나눠 적는다(`gb-extension-capex-timing.plan.md` · echo-field-pattern). 증축 전 지출이 없으면 없다.
   */
  partBeforeExtensionCapex?: Record<string, number>;
  /**
   * 지분 분할(축 B) 실가 경로 — 지분별 필요경비 산식 echo(`bundledActual*` 등). 키 = 지분 인덱스(카드 id 접미사).
   * 금액이 지분마다 달라 결과 상세 한 벌에 실을 수 없다 — 표시 계층이 그 카드의 지분 값으로 덮어 읽는다(gb-extension-capex-residuals L1).
   */
  shareActualExpenseEcho?: Record<string, Partial<GeneralBuildingOutput>>;

  /**
   * §164⑨ 1호 공익수용 특례 산출근거 (토지 전용 — 계획 D16-GB).
   * 게이트(수용·환산·2009.02.04·보상 후보) 미충족 시 undefined. 결과 카드·anchor 표시용.
   */
  expropriationValuationDetail?: ExpropriationValuationDetail;

  /** §163⑨ 상속 취득가액 직접 산정 여부 — 토지분(결과 카드 라벨 분기용, Phase 1 = C1). */
  acquisitionByInheritance?: boolean;
  /** §163⑨ 상속 취득가액 직접 산정 여부 — 건물분. */
  buildingAcquisitionByInheritance?: boolean;
  /** 의제취득일(1985.1.1.) 전 상속·증여 파트의 ①②③ 비교 — 결과 카드가 읽는다(`general-building-pre-deemed.ts`). */
  preDeemedAcquisition?: GbPreDeemedEcho;
  /** 의제취득일 전 «매수» 일괄취득 영 §176조의2④ 비교 내역(실가 모드 · ② · Q-8 a) */
  preDeemedPurchase?: PreDeemedPurchaseDetail;
};

/** ④가 싣는 의제취득일 전 상속·증여 파트의 ①② — 그 파트(지분이면 지분 몫)의 금액. */
export interface GbPreDeemedClauseA {
  /** ① 상증법 평가액(상속개시일·증여일 신고가액) */
  reported: number;
  /** ② 영 §164④(토지)·⑤(건물) 가액 */
  sec164: number;
}

/**
 * §163⑨ 상속·증여 파트 취득가액의 근거 — 「소득세법 시행령」 §163⑨ 본문(상속개시일·증여일 평가액을 실지거래가액으로 본다)인가,
 * 단서 1호(토지 — 영 §164④ 가액)·2호(건물 — 영 §164⑤ 가액)로 그 가액이 더 많아 그것을 썼는가. 동점은 본문(①)이다.
 */
export interface GbSec1639Basis {
  cause: "inheritance" | "gift";
  adopted: "reported" | "sec164";
}

/** 파트별 세 후보와 채택 — 동점은 ①② 쪽(Q-5). */
export interface GbPreDeemedPartEcho extends GbPreDeemedClauseA {
  /** ③ 환산취득가액(영 §176조의2④ → ②2호) */
  converted: number;
  adopted: "reported" | "sec164" | "converted";
}

export interface GbPreDeemedEcho {
  land?: GbPreDeemedPartEcho;
  building?: GbPreDeemedPartEcho;
}
