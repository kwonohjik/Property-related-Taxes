/**
 * GeneralBuildingFormSlice — 일반건물(general_building) + 겸용주택(commercial_building) 폼 필드.
 * calc-wizard-asset.ts 800줄 정책 준수를 위해 분리 (Phase 2, 2026-06-22).
 * AssetForm이 이 slice를 extend한다.
 */

export interface GeneralBuildingFormSlice {
  // ── 일반건물(토지+건물 일괄) 환산취득가 (사례 31, 영 §176의2②, §163⑥) ──
  // useEstimatedAcquisition=true + assetKind="general_building" 시 GeneralBuildingBlock 노출.
  /** 양도시 토지 공시지가 (원/㎡). LandPriceLookupField. 안분 분모: ×gbLandArea. */
  gbTransferLandPricePerSqm: string;
  /** 양도시 건물기준시가 총액 (원). 국세청 기준시가 조회. */
  gbTransferBuildingValue: string;
  /** 취득시 토지 공시지가 (원/㎡). LandPriceLookupField. 환산 분자: ×gbLandArea. */
  gbAcqLandPricePerSqm: string;
  /** 취득시 건물기준시가 총액 (원). 환산 분자 + 개산공제 기준액. */
  gbAcqBuildingValue: string;
  /**
   * 토지 부수면적 (㎡). 안분(§166⑥)·환산(§176의2②)·개산공제(§163⑥)·NBL 판정 공통 사용.
   * 시점 구분 없는 **단일** 필드다 — `general-building-valuation.ts:506,535`가
   * 양도시·취득시 단가에 이 값을 각각 곱한다.   *
   * ⚠️ **단일 필드를 2시점 쌍으로 확장하지 말 것**(2026-07-30 F2 검토 결론).
   *    엔진이 시점별 **단가**에 **같은 면적**을 곱하므로 환산 산식에서 면적이 약분되고
   *    비율은 단가비만 반영한다 — 즉 단일성이 **정확성의 근거**다. 2시점으로 나누면
   *    취득/양도에 다른 면적이 들어가 면적비가 단가비를 상쇄해 **양도차익이 0이 되는**
   *    왜곡(B-4)이 재발한다. anchor `area-axis-single-field-invariant.anchor.test.ts`.
   */
  gbLandArea: string;
  /**
   * 건물 연면적(㎡) — **양도 당시** 기준. 증축이 있으면 원건물 + 증축분 **합계**다.
   *
   * 자산 식별·표시용이며 **엔진 계산에 들어가지 않는다**(payload `buildingArea`로 실리지만
   * 소비처 없음 — 2026-08-12 전수 확인). 비사업용토지 부수토지 한도는 **바닥면적**
   * (`gbBuildingFootprintArea`)이 담당하고 연면적은 쓰지 않는다.
   *
   * 실효 경로는 하나뿐이다: **건물기준시가 계산기의 연면적 prefill**. 증축이 있으면 그
   * 계산기가 산정하는 것은 **건물1(원건물)** 기준시가이므로 이 값이 아니라
   * `gbOriginalBuildingArea`를 써야 한다(아래).
   */
  gbBuildingArea: string;
  /**
   * **당초 취득한 원건물(건물1)의 연면적**(㎡) — 증축분 제외. 증축이 있을 때만 입력받는다.
   *
   * 🔀 **파트 축이지 시점 축이 아니다.** `area-axis-single-field-invariant.anchor.test.ts`가
   *    금지하는 것은 **같은 파트의 면적을 취득/양도 2시점으로 쪼개는 것**이고(면적이 약분되지
   *    않아 환산비율이 부푼다 — B-4), 여기서 나누는 축은 엔진이 이미 별개로 다루는
   *    **건물1 / 건물2**다(`general-building-extension.ts` 3-way 안분). 그래서 이 필드는
   *    취득시·양도시 **양쪽 계산에 같은 값**이 쓰인다 — 단일성은 그대로다.
   *
   * 엔진에 전달되지 않는다 — 건물1 기준시가 계산기 prefill 전용이다. 미입력이면 계산기가
   * `gbBuildingArea`로 fallback한다(dead-end 금지). 증축분 면적은 `gbExtensionArea`가 진다.
   */
  gbOriginalBuildingArea: string;
  /**
   * 건축물 바닥면적(㎡) — 「지방세법 시행령」 제101조 제1항 제2호 부수토지 한도의 곱셈 기준.
   *
   * ⚠️ **「건축법 시행령」 제119조 제1항 제3호의 「바닥면적」이며, 지하층을 포함한
   *    각 층의 바닥면적 중 가장 넓은 값**이다(대법원 2015.6.24. 2012두7073 ·
   *    대법원 1994.5.13. 93누18242 · 조심 2011지505 · 조심 2025지0451).
   *
   * 같은 조 제2호의 **건축면적**(외벽 중심선 수평투영면적)이 **아니다** — 조심 2025지0451
   * (2026.03.20, 기각)에서 청구인이 건축면적 기준을 주장했으나 배척됐다. 발코니·연결 다리·
   * 관람석 등이 건축면적에는 산입되나 바닥면적에서는 제외돼 두 값이 유의미하게 다르다.
   *
   * 종전 주석·UI는 "건축물대장 건축면적(= 바닥면적)"으로 안내했고 그것이 오답이었다
   * (2026-07-30 정정). 「소득세법」 제89조 제1항 제3호의 「건물이 **정착**된 면적」
   * (`buildingFootprintArea`, 1층 정착면적)과도 **다른 개념**이다 — 통합 금지.
   */
  gbBuildingFootprintArea: string;

  // ── 일반건물 비사업용토지 판정 ──
  // 근거: 「소득세법」 제104조의3 제1항 제4호 나목 → 「지방세법」 제106조 제1항 제2호
  //       → 「지방세법 시행령」 제101조 제1항 제2호·제2항(용도지역별 적용배율).
  /** 용도지역. 「지방세법 시행령」 제101조 제2항 배율 결정 기준 (필수 — 미입력 시 계산 차단). */
  gbZoneType: string;
  /**
   * @deprecated 2026-07-30 — 배율에 영향 없음.
   * 「지방세법 시행령」 제101조 제2항에는 수도권 축이 없다(용도지역만으로 결정).
   * 종전에는 「소득세법 시행령」 제168조의12(주택 부수토지) 배율을 잘못 적용해
   * 이 값이 3배/5배를 갈랐다. UI 토글은 제거했고 배관만 남겼다 —
   * 다른 소비처 없음(`transfer-tax-api-gb.ts` → 엔진 `isMetropolitan` 미사용).
   */
  gbIsMetropolitan: boolean;
  /**
   * 「지방세법 시행령」 §101① 단서 해당 여부 — true 시 부속토지 전량 비사업용.
   * 무허가 신축 + 불법 용도변경(허가·사용승인 미이행) 포함 — 법제처 해석례 25-0823.
   *
   * ⚠️ **§104③ 미등기양도자산(아래 `gbLandUnregistered`·`gbBuildingUnregistered`)과 무관하다.**
   *    종전 이름이 `gbIsUnregistered`여서 그 혼동을 실제로 만들었다(2026-08-11 개명).
   */
  gbUnapprovedBuilding: boolean;

  /**
   * 「소득세법」 §104③ **미등기양도자산** — 토지 축 / 건물 축.
   *
   * ⚠️ **바로 위 `gbUnapprovedBuilding`과 전혀 다른 축이다.** 그쪽은 「지방세법 시행령」 §101① 단서의
   *    허가·사용승인 미이행(부속토지 전량 비사업용)이고, 이름만 닮았다.
   *
   * 일반건물은 등기 여부를 **토지·건물 각각** 판단한다 — 둘은 별개 부동산이고 등기부도 별도라
   * 건물만 미등기(무허가 신축)이고 토지는 등기된 조합이 실무에서 흔하다. 증축분(건물2 카드)은
   * 건물 축을 따른다(민법 §256 부합 — 표시변경등기이지 별도 소유권보존등기가 아니다).
   *
   * 이 두 값이 가르는 것: ① 개산공제율(§163⑥1호 단서 3/1000) ② 세율군(§104①10호 70% 버킷).
   * 그래서 GB는 폼-전역 `isUnregistered`를 쓰지 않는다(단일 boolean으로는 표현 불가).
   */
  gbLandUnregistered: boolean;
  gbBuildingUnregistered: boolean;

  /**
   * 건물 취득원인 (일반건물 전용, 사례 32 이후).
   * - "purchase": 매매
   * - "inheritance": 상속
   * - "gift": 증여
   * - "newConstruction": 신축(자가건축) — §114조의2 가산세 판정 기준
   * - "carryover_gift": 배우자등 이월과세 — 법 §97의2①은 「**토지·건물** 등」이라 건물도 대상이다
   * undefined: 미선택 (⑧ validate에서 차단)
   */
  gbBuildingAcquisitionCause?:
    | "purchase"
    | "inheritance"
    | "gift"
    | "newConstruction"
    | "carryover_gift";
  /**
   * **건물 파트** 이월과세 입력 — `gbBuildingAcquisitionCause === "carryover_gift"` 시.
   *
   * 토지는 자산-수준 `carryover`를 쓰고, 건물은 이 필드를 쓴다. 증여자 취득일·취득가액이
   * 파트마다 다를 수 있기 때문이다(법 §95④·§97의2①1호).
   *
   * 🔑 **증여 사건 정보(등기일·산출세액·과세가액·배제선언)는 한 벌만** 쓴다 — 토지도 이월과세면
   *    `carryover` 쪽, **건물만**이면 화면의 유일한 블록인 이 필드 쪽이다(`gbCarryoverEventSource`).
   */
  buildingCarryover?: import("./calc-wizard-asset-carryover").CarryoverTaxationForm;
  /**
   * ⛔ `gbBuildingAcquisitionDate` 폐기 (2026-08-05 M-1a).
   * 건물 취득일은 **`acquisitionDate`**, 토지 취득일은 **`landAcquisitionDate`**다
   * (주택·건물과 동일한 split 규약). legacy 키는 `migrateGbAcquisitionDateConvention`이
   * 1회 스왑 후 삭제한다. 이 자리에 건물 전용 날짜 필드를 다시 만들지 말 것.
   */

  /**
   * 토지·건물(원건물) 일괄 취득 시 발생한 필요경비 (원).
   * 사례 33 일괄 모드 전용 — `useEstimatedAcquisition === false && gbHasExtension === true`일 때 의미 가짐.
   * 중개수수료·취득세·인지대 등 취득가액(§97①1호 가목·시행령 §163①1호)에 드는 부대비용. 미입력 시 0원 처리.
   * 엔진은 토지·건물1 안분(취득시 기준시가 비율)에 사용 — `actualBundledExpenses`로 매핑.
   * 이 필드 신설 전(legacy)에는 `transferExpense`(양도비) 필드가 임시 매핑되었으나 의미 충돌로 분리.
   */
  gbBundledAcquisitionExpenses: string;

  // ── 사례 33: 증축 건물 환산취득가 (소득세법 시행령 §176의2②, §166⑥) ──
  /**
   * 증축 유무 ToggleCard.
   * true 시 extensionInfo 서브객체를 빌드하여 API에 전달.
   * false(default) 시 나머지 5필드 무시 — normalize에서 폐기.
   */
  gbHasExtension: boolean;

  /**
   * 증축일 (건물2 취득일, YYYY-MM-DD).
   * 영 §162①4호 기준: 사용승인서 교부일·사실상 사용일·임시사용승인일 중 빠른 날.
   * 범위: 토지 취득일(exclusive) ~ 양도일(exclusive).
   */
  gbExtensionDate: string;

  /**
   * 증축 면적 (㎡, 정보용 — 산식 미사용).
   * 현 시점 안분식에 미사용. 위치지수 산정 등 후속 확장 대비.
   * 선택 필드: 모르는 경우 비워도 계산에 영향 없음.
   */
  gbExtensionArea: string;

  /**
   * 양도시 건물2(증축분) 기준시가 총액 (원).
   * ⚠ 면적 × 단가가 아닌 총액 직접 입력. 안분 분모 3항의 건물2 성분.
   */
  gbTransferExtensionBuildingStdPrice: string;

  /**
   * 취득시(증축시) 건물2 기준시가 총액 (원).
   * ⚠ 면적 × 단가가 아닌 총액 직접 입력. 환산 비율 분자: 취득시 총액 / 양도시 총액.
   */
  gbAcquisitionExtensionBuildingStdPrice: string;

  /**
   * 증축 취득원인.
   * "newConstruction": 자가증축 (default). §114조의2 가산세 대상.
   * "purchase": 증축부 매수. §114조의2 적용 여부는 엔진 판단.
   */
  gbExtensionAcquisitionCause: "purchase" | "newConstruction";

  /**
   * 증축분 취득방식.
   * "estimated": 환산취득가 (default) — 증축시·양도시 건물기준시가 비율로 산정.
   * "actual": 실거래가 — gbExtensionActualAcquisitionPrice 직접 입력.
   * 빈 문자열: 미선택 (normalize에서 "estimated" fallback).
   */
  gbExtensionAcquisitionMode: "" | "actual" | "estimated";

  /**
   * 증축 실거래가 (원).
   * gbExtensionAcquisitionMode === "actual" 시 필수.
   * validate에서 차단.
   */
  gbExtensionActualAcquisitionPrice: string;

  /**
   * 증축 시 발생한 실제 필요경비 (원).
   * gbExtensionAcquisitionMode === "actual" 시 입력 가능.
   * 미입력 시 0원 처리.
   */
  gbExtensionActualExpenses: string;

  /**
   * §114조의2① 85㎡ 초과 게이트 전용 증축부분 바닥면적 합계 (㎡).
   * extensionArea(연면적 정보용)와 별도 필드. extensionAcquisitionCause==="newConstruction" 시만 유효.
   * 미입력(0)이면 85㎡ 이하 처리로 가산세 미발동.
   */
  gbExtensionFloorArea85: string;

  /**
   * 자본적지출 중 **증축 전**에 지출한 금액 (원) — 증축이 있을 때만 쓴다(`docs/00-pm/gb-extension-capex-timing.plan.md` Q-1 a).
   * `gbCapexBeforeExtension`은 자산 단위 「자본적지출」(`capitalExpenditure`)의, `gbBuildingCapexBeforeExtension`은 분리 ON
   * 건물 파트 칸(`buildingDirectExpenses`)의 일부다. 그 칸에 금액이 있으면 필수(0 허용) — 비우면 증축 전·후를 알 수 없다.
   * 증축 전 지출은 원건물에만, 증축 후 지출은 원건물·증축분에 양도가액 비율로 나눈다.
   */
  gbCapexBeforeExtension: string;
  gbBuildingCapexBeforeExtension: string;

  // ── 사례 35: 주택→상가 용도변경 (사전법규재산 2022-684) ──
  /** 주택→상가 단일 용도변경 토글 (general_building 한정). */
  gbHouseToCommercialConversion: boolean;
  /** 용도변경일 (YYYY-MM-DD). gbHouseToCommercialConversion=true 시 필수. */
  gbConversionDate: string;
  /** 변경 당시 다주택자 여부. null=미선택(강제). true=다주택 → LTHD 기산일 이동. */
  gbWasMultiHouseAtConversion: boolean | null;

  // ── 사례 35 후속-1: §99-164-10 환산주택가격 (취득가액 불명 케이스) ──
  /**
   * "주택으로 최초공시 후 상가로 용도변경" 토글.
   *
   * 노출·검증 조건은 `isGbFirstDisclosureApplicable`(`lib/calc/gb-first-disclosure.ts`)이
   * 단일 소스다 — **파트 축**(토지·건물 중 하나라도 환산)이지 `useEstimatedAcquisition`
   * 플래그 단독이 아니다. 플래그로 판정하면 분리 취득 + 파트만 환산에서 API와 어긋난다.
   */
  gbHasFirstDisclosure: boolean;
  /**
   * 주택가격이 최초로 고시된 날 (YYYY-MM-DD).
   *
   * ① 최초공시 시점 개별공시지가의 **기준연도 추천·Vworld 조회**와 ② 건물기준시가
   * 3시점 일괄 계산의 **고시 체계 연도**가 이 값을 읽는다.
   *
   * ⚠️ 상가(§164⑥)의 「최초고시 2005」처럼 상수로 고정할 수 **없다** — 그쪽은 국세청장의
   *    전국 단일 고시 사건이지만 개별주택가격은 시장·군수·구청장이 물건별로 공시하고,
   *    집행기준 99-164-10도 연도를 못박지 않는다. §164⑦ PHD(`phdFirstDisclosureDate`)와
   *    같은 성격이라 같은 방식(날짜 입력)을 쓴다.
   */
  gbFirstDisclosureDate: string;
  /** 최초공시주택가격 (원). gbHasFirstDisclosure=true 시 필수. */
  gbFirstDisclosurePrice: string;
  /**
   * 최초공시 당시 **㎡당 개별공시지가** (원/㎡). `LandPriceLookupField`.
   * 토지 기준시가 총액은 저장하지 않고 `× gbLandArea`로 파생한다 — 취득·양도 시점과 같은 계약.
   */
  gbFirstDisclosureLandPricePerSqm: string;
  /**
   * 최초공시 당시 토지 기준시가 **총액** (원) — **legacy**.
   *
   * 종전 UI가 총액을 직접 받던 필드다. 통합 후 입력 UI는 위 ㎡당 단가로 바뀌었지만,
   * 구형 sessionStorage 호환을 위해 **폐지하지 않는다**. 소비는 반드시
   * `gbFirstDisclosureLandStdPriceOf()`를 거친다(단가 우선 · 총액 fallback).
   */
  gbFirstDisclosureLandStdPrice: string;
  /** 최초공시 당시 건물 기준시가 총액 (원). */
  gbFirstDisclosureBuildingStdPrice: string;
  /**
   * §163⑨ 상속개시일 건물 신고가액 (원, 문자열). gbBuildingAcquisitionCause === "inheritance" 시 필수.
   * 상속세 신고서·결정통지서상 건물 평가액(상증법 §60~66). 취득당시 실지거래가액 의제 —
   * 환산·개산공제(§163⑥) 미적용. Phase 1은 공시된 정상 케이스만(미공시 §163⑨2호 max는 Phase 2).
   */
  gbBuildingInheritedValue: string;
  /**
   * 일반건물 **파트별** 상속·증여 취득세 등 부대비용(원, 100% 기준) — 소득세법 시행령 §163①1호 → §89①3호.
   * 그 파트의 §163⑨ 취득가액(평가액 · 단서 구간이면 영 §164 가액과 큰 금액)에 더한다(④ `gbSec1639Acquisition`).
   * 노출·전송 술어 `gbInheritanceIncidentalPartState` — 계획서 docs/00-pm/inheritance-incidental-remaining-closed.plan.md C-1.
   */
  gbLandInheritanceIncidentalCost: string;
  gbBuildingInheritanceIncidentalCost: string;
  /**
   * 건물 파트 **피상속인 취득일** (YYYY-MM-DD) — 분리 ON + 건물 상속일 때 건물 카드에서 받는다
   * (2026-09-30 D3). 「소득세법」 제95조 제4항·제104조 제2항 제1호 단기보유 통산의 기산일이다.
   * 비우면 토지도 상속인 경우 토지의 피상속인 취득일(`decedentAcquisitionDate`)을 쓴다(엔진 fallback과 같다).
   * 소비는 `gbBuildingOwnDecedentDate()`를 거친다 — 분리 OFF·비상속에서 남은 값이 새지 않게.
   */
  gbBuildingDecedentAcquisitionDate: string;

  // ── 겸용주택 분리계산 (sodt §160①단서, 2022.1.1 이후) ──
  /** 겸용주택 여부 토글 */
  isMixedUseHouse: boolean;
  /** 주택 전용면적 (㎡) — 공통면적 안분 전 (연면적 파생 원천) */
  residentialExclusiveArea: string;
  /** 상가 전용면적 (㎡) — 공통면적 안분 전 */
  commercialExclusiveArea: string;
  /** 공통(공용)면적 (㎡) — 전용면적 비율로 안분 */
  commonArea: string;
  /** 주택 연면적 (㎡) — 전용+공통안분 파생 결과 (UI read-only) */
  residentialFloorArea: string;
  /** 비주택(상가·사무·근린·주차장) 연면적 합계 (㎡) — 파생 결과 */
  nonResidentialFloorArea: string;
  /** 건물 정착면적 = 1층 면적 (㎡) */
  buildingFootprintArea: string;
  /**
   * 전체 토지 면적 (㎡) — 겸용주택용. 시점 구분 없는 **단일** 필드다
   * (`transfer-tax-mixed-use-helpers.ts:246,262`가
   *  `landAreaAtAcquisition = landAreaAtFirstDisclosure = totalLandArea`로 명시 대입).
   * 주거·상가 안분값(`residentialLandArea` 등)은 **분해값**이라 별개 필드가 정본이다.   *
   * ⚠️ **단일 필드를 2시점 쌍으로 확장하지 말 것**(2026-07-30 F2 검토 결론).
   *    엔진이 시점별 **단가**에 **같은 면적**을 곱하므로 환산 산식에서 면적이 약분되고
   *    비율은 단가비만 반영한다 — 즉 단일성이 **정확성의 근거**다. 2시점으로 나누면
   *    취득/양도에 다른 면적이 들어가 면적비가 단가비를 상쇄해 **양도차익이 0이 되는**
   *    왜곡(B-4)이 재발한다. anchor `area-axis-single-field-invariant.anchor.test.ts`.
   */
  mixedUseTotalLandArea: string;
  /**
   * 주택 부수토지 면적 수동 지정 (㎡) — PHD OFF 전용, 취득·양도 양시점 공통.
   * 빈값=자동 안분(전체 × 주택연면적비율). UI는 상가칸 편집→역산(전체−상가) 저장.
   */
  mixedResidentialLandAreaOverride: string;
  /**
   * 상가 부수토지 면적 수동 지정 (㎡) — PHD OFF 전용, 취득·양도 양시점 공통.
   * 빈값=자동(잔액). 주택·상가 둘 다 지정 시 잔액 미적용 → 합계 불일치는 validate가 차단.
   */
  mixedCommercialLandAreaOverride: string;
  /**
   * 주택 정착면적 수동 지정 (㎡) — §168의12 배율초과 NBL 판정에 사용.
   * 빈값=자동(정착면적 × 주택연면적비율). UI는 상가 정착칸 편집→역산(전체−상가) 저장.
   */
  mixedResidentialFootprintOverride: string;
  /** 양도시 개별주택공시가격 (원) */
  mixedTransferHousingPrice: string;
  /** 양도시 상가건물 기준시가 (원, 토지 제외) */
  mixedTransferCommercialBuildingPrice: string;
  /** 양도시 개별공시지가 (원/㎡) */
  mixedTransferLandPricePerSqm: string;
  /**
   * §164⑨1호 공익수용 — 상가분 토지 보상액 총액 (원) — 겸용 상가분 min 후보 (P7/D8).
   * 주택분 보상은 P5 필드(housingCompensationTotal·housingCompensationBasisTotal) 재사용.
   */
  mixedCommercialLandCompensationTotal: string;
  /** §164⑨1호 상가분 토지 보상액 산정 기초 개별공시지가 총액 (원) */
  mixedCommercialLandCompensationBasisTotal: string;
  /** 취득시 개별주택공시가격 (원, PHD 토글 ON 시 비활성) */
  mixedAcqHousingPrice: string;
  /**
   * 취득당시 주택가액(소득세법 시행령 §164⑧ 준용 · 원) — 2005.4.30. 전 상속·증여 겸용주택에서 두 시점 기준시가 합계가 같을 때만 받는다.
   * 공시된 가격(`mixedAcqHousingPrice`)과 뜻이 다른 값이라 칸을 나눴다 — 한 칸이면 취득일을 바꿀 때 남은 값이 다른 뜻으로 쓰인다.
   */
  mixedPhdProvisoHousingPrice: string;
  /** 취득시 상가건물 기준시가 (원, 신축 시점) */
  mixedAcqCommercialBuildingPrice: string;
  /** 취득시 개별공시지가 (원/㎡) */
  mixedAcqLandPricePerSqm: string;
  /**
   * 취득시 ㎡당 개별공시지가 — **건물 취득일 기준** (원/㎡, 문자열). 토지·건물 취득일이 다를 때만 쓰인다.
   * 개별주택공시가격(건물 취득일 기준)을 가목(같은 날짜의 주택부수토지 기준시가) : 나목(주택건물 기준시가) 비례로 나누는 분모(S3-2) — 토지 취득일 기준인
   * `mixedAcqLandPricePerSqm`과 **다른 값**이며 서로 대체하지 않는다. 노출·전송·필수 술어:
   * `lib/calc/mixed-use-acq-date-split.ts` `needsMixedAcqLandPriceAtBuildingAcq`.
   */
  mixedAcqLandPricePerSqmAtBuildingAcq: string;
  /**
   * 취득시 **주택건물 기준시가**(나목, 원, 문자열) — 국세청 건물 기준시가 중 **주택 부분 연면적만**의 값(상가 부분·토지 제외).
   * 개별주택가격(H)을 가목(토지 기준시가) : 나목 비율로 토지분·건물분에 나누는 비례 분모다(S3-2). 토지·건물 취득일이
   * 다르면 **건물 취득일** 기준. 노출·전송·필수 술어: `lib/calc/mixed-use-housing-std-split.ts`
   * `needsMixedHousingBuildingStdAtAcq` (엔진 leaf `isHousingBuildingStdAtAcqRequired` 어댑터).
   */
  mixedAcqHousingBuildingStdPrice: string;
  /** 양도시 **주택건물 기준시가**(나목, 원, 문자열) — 양도시 가목 : 나목 비례 분모. 술어: `needsMixedHousingBuildingStdAtTransfer`. */
  mixedTransferHousingBuildingStdPrice: string;
  /**
   * 수도권 여부 — **3-state**: `undefined` = 미선택 · `true` = 수도권 · `false` = 수도권 밖 (NBL2611-V4-HS06).
   * 부수토지 배율이 수도권 주·상·공 3배 / 그 밖 도시 5배로 갈릴 때 미선택이면 ⑧이 차단하고 ⑫가 400을 낸다(판정 leaf: `mixed-use-metro-required.ts`).
   * 종전에는 기본값이 `true`라 수도권 밖 입력자가 토글을 건드리지 않으면 3배로 계산돼 초과분이 비사업용 토지(+10%p·장특 배제)로 넘어갔다.
   */
  mixedIsMetropolitanArea?: boolean;
  /** 건물의 구분(「지방세법」 §106②1호 1동 · 2호 1구) — `undefined` = 미선택. 배율 초과가 1동/1구에 따라 갈릴 때만 ⑧이 요구한다. */
  mixedBuildingUnit?: "dong" | "gu";
  /**
   * 건물 전체의 **바닥면적**(㎡) — 상가 부수토지의 비사업용 판정(「지방세법 시행령」 §101①2호·②)에 쓴다. `""` = 미입력.
   * 건축면적(정착면적)·연면적과 다르다(건축물대장의 바닥면적 — 지하층을 포함한 각 층 중 가장 넓은 것). 판정 경로에서만 필수(`mixed-use-commercial-site-required.ts`).
   */
  mixedCommercialBaseArea: string;
  /** 허가·사용승인을 받지 않은 건축물 — 켜면 상가 부수토지 전부가 비사업용이고 바닥면적·용도지역은 읽지 않는다(시행령 §101① 단서). */
  mixedCommercialUnapproved: boolean;
  /**
   * 상가 부분 **건축물 시가표준액**(원 — 「지방세법」 §4② 지방자치단체의 장이 결정한 가액, 양도일 이전 마지막 재산세 과세기준일 현재). `""` = 미입력.
   * 국세청 상가건물 기준시가(`mixedTransferCommercialBuildingPrice`)와 다르다. 「지방세법 시행령」 §101①2호 나목(100분의 2 미달) 판정에 쓴다 —
   * 바닥면적을 넘는 상가 부수토지가 있을 때만 필수(`mixed-use-commercial-site-required.ts`). 지분과 무관한 물건 전체 값이다.
   */
  mixedCommercialLocalStdPrice: string;
  /**
   * 부수토지 배율 판정 용도지역 (「소득세법 시행령」 §168의12·§154⑦). `""` = 미선택.
   *
   * 수도권 여부와 **2축**으로 배율이 갈린다(3배 / 5배 / 10배). 이 축이 없으면 엔진이
   * `"residential"`로 떨어져 도시지역 外 10배·수도권 녹지 5배가 **영원히 도달하지 않는다**
   * (`transfer-tax-mixed-use-helpers.ts:458`의 `?? "residential"`).
   * 값은 `APPURTENANT_ZONE_OPTIONS`(= 엔진 `ZoneType` 키)와 같은 집합이다.
   */
  mixedZoneType: string;

  // ── 상속 취득 겸용주택 — §163⑨ 취득가액 직접 산정 (엔진 정합, acquisitionByInheritance 파생) ──
  /**
   * 상속개시일 주택분 신고가액 override (원, 문자열). 선택 입력.
   * 시가·감정·매매사례로 상속세 신고한 경우에만 입력. 미입력 시 mixedAcqHousingPrice(보충적평가)로 fallback.
   * acquisitionCause === "inheritance" 일 때만 UI 노출.
   */
  mixedHousingInheritedValueOverride: string;
  /**
   * 상속개시일 상가분 신고가액 override (원, 문자열). 선택 입력.
   * 미입력 시 (mixedAcqCommercialBuildingPrice + mixedAcqLandPricePerSqm×상가부수토지면적)로 fallback.
   */
  mixedCommercialInheritedValueOverride: string;
  /**
   * 겸용주택 **주택분·상가분** 상속·증여 취득세 등 부대비용(원, 100% 기준 — ④가 지분율을 곱한다) — 소득세법 시행령 §163①1호 → §89①3호.
   * 그 몫의 §163⑨ 취득가액(평가액 · 미공시 주택이면 영 §164⑦ 가액과 큰 금액) 뒤에 더한다(엔진 `transfer-tax-mixed-use-inheritance.ts`).
   * 노출·전송 술어 `mixedInheritanceIncidentalShown` — 계획서 docs/00-pm/inheritance-incidental-remaining-closed.plan.md C-2(Q-2 b · 자동 안분 안 함).
   */
  mixedHousingInheritanceIncidentalCost: string;
  mixedCommercialInheritanceIncidentalCost: string;
  /**
   * 상속(실가) 모드 주택분 실제 필요경비 — 자본적지출·양도비 (원, 문자열). 선택 입력.
   * 개산공제(§163⑥, 취득시 기준시가×3%) 대체 — 상속은 실지거래가액 의제라 개산공제 미적용.
   */
  mixedHousingInheritedExpense: string;
  /** 상속(실가) 모드 상가분 실제 필요경비 (원, 문자열). 선택 입력. 위와 동일 축. */
  mixedCommercialInheritedExpense: string;

  // ── 증여 취득 겸용주택 — §163⑨ 취득가액 직접 산정 (D1=옵션B, 상속 필드와 병렬·acquisitionCause==="gift"일 때만 UI 노출) ──
  /** 증여일 주택분 신고가액 override (원, 문자열). 미입력 시 mixedAcqHousingPrice(보충적평가)로 fallback. */
  mixedHousingGiftValueOverride: string;
  /** 증여일 상가분 신고가액 override (원, 문자열). 미입력 시 상가 보충적평가 합계로 fallback. */
  mixedCommercialGiftValueOverride: string;
  /** 증여(실가) 모드 주택분 실제 필요경비 (원, 문자열). 개산공제 대체 — 증여도 실지거래가액 의제라 개산공제 미적용. */
  mixedHousingGiftExpense: string;
  /** 증여(실가) 모드 상가분 실제 필요경비 (원, 문자열). */
  mixedCommercialGiftExpense: string;

  // ── 매매 취득 실거래가 겸용주택 — 법 §100² 안분 (R1 후속·상속/증여 실비 필드와 병렬·purchase 실가 모드만 UI 노출) ──
  /** 매매(실가) 모드 주택분 실제 필요경비 — 자본적지출·양도비 (원, 문자열). 선택 입력(개산공제 대체). */
  mixedHousingActualExpense: string;
  /** 매매(실가) 모드 상가분 실제 필요경비 (원, 문자열). 선택 입력. */
  mixedCommercialActualExpense: string;
  /**
   * 건물에 직접 귀속되는 양도비(원, 문자열 · 물건 전체 100% 기준) — 예: 매수자 요구 철거비. 엔진 `buildingDirectTransferExpense`.
   * 토지로 나누지 않고 주택건물:상가건물만 나눈다(「소득세법」 §100② 후단 「공통되는」 반대해석). 범위: `mixedSaleSplitScope`.
   */
  mixedBuildingDirectTransferExpense: string;

  // ── 겸용 별개 취득 — 토지·건물 파트별 산정방식·취득가액 (B1) ──
  /**
   * 파트 모델 opt-in — 토지·건물 취득일이 달라(별개 취득) 각 파트가 산정방식(실가·환산·감정·매매사례)과 금액을 따로 갖는다.
   * ⚠️ **신규 자산 initial `true` / 부재 기록 normalize `false`는 의도된 비대칭**이다 — 구 이력(필드 없음)은 총액 모델로 해석된다
   * (기본값 뒤집기 금지, memory `feedback_flipping_enum_default_rewrites_absent_records`). 접근부는 `=== true`로만 읽는다.
   * 술어·파생: `lib/calc/mixed-use-part-acq-split.ts`(`isMixedUsePerPartAcq`).
   */
  mixedAcqPerPartMode: boolean;
  /** S-2 — 건물 파트가 실거래가일 때 「용도별 계약액이 구분돼 있음」 토글(주택건물 계약액 입력). 술어: `mixedBuildingContractActive`. */
  mixedAcqBuildingContractSplit: boolean;
  /** S-2 — 주택건물 계약액(원, 문자열). 상가건물 = 건물 취득가액 − 이 값(표시 전용 도출, store에 쓰지 않는다). */
  mixedAcqHousingBuildingContractPrice: string;

  // ── 보유 중 일부 용도변경 (시행령 §166⑥ + 집행기준 99-164-10) ──
  /** 보유 중 일부 용도변경 토글 — 양도시 겸용이지만 취득시 단일 용도였던 경우 */
  hasPartialUsageChange: boolean;
  /** 용도변경 방향 — 빈 문자열은 미선택 상태 */
  partialChangeDirection: "" | "house_to_commercial" | "commercial_to_house";
  /** 취득시 주택 연면적 (㎡) — 빈값이면 양도시 합계로 자동 도출 */
  partialChangeAcqResidentialArea: string;
  /** 취득시 상가 연면적 (㎡) — 빈값이면 양도시 합계로 자동 도출 */
  partialChangeAcqCommercialArea: string;
  /** 용도변경일 (YYYY-MM-DD, 메모용 — 계산 미사용) */
  partialChangeDate: string;
}
