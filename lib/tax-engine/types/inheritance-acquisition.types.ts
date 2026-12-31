/**
 * 상속·증여 자산 취득가액 산정(Inheritance Acquisition Price) 공개 타입
 *
 * 양도소득세 계산 시 상속·증여로 취득한 자산의 취득가액은 해당 자산의
 * 상속개시일(또는 증여일) 현재 상속세및증여세법(상증법)상 평가가액으로 본다.
 *
 * 근거 조문:
 *   - 소득세법 §97 — 양도소득 필요경비 (취득가액)
 *   - 소득세법 시행령 §163 ⑨ — 상속·증여 자산의 취득가액 의제
 *   - 소득세법 시행령 §176조의2 ④ — 의제취득일 전 상속: max(환산가액, 취득실가×물가상승률)
 *   - 상증법 §60 — 평가의 원칙 (시가주의 + 보충적평가액)
 *   - 상증법 §61 ~ §66 — 부동산 등 보충적평가방법
 *
 * 평가 우선순위 (시가주의 원칙):
 *   1. 시가 (marketValue) — 유사 매매사례가액·공매·경매·감정가 등
 *   2. 2개 이상 감정평가액 평균 (appraisalAverage)
 *   3. 보충적평가액 (supplementary) — 공시가격 기반
 *      - 토지: 개별공시지가(원/㎡) × 면적
 *      - 주택: 개별주택가격 또는 공동주택가격
 */

/** 평가 대상 자산 종류 */
export type InheritanceAssetKind = "land" | "house_individual" | "house_apart";

/**
 * 상가 §163⑨2호 §164⑥ 취득당시 기준시가(P_A) 산정 입력 (소령 §164⑥ 최초고시 역환산).
 *
 * 오피스텔·상업용건물 기준시가 최초고시(2005-01-01) 전 상속 상가의 취득당시 기준시가를
 * 최초고시 역환산으로 추정한다. 취득당시 실지거래가액 의제 = max(상증법 평가액, 이 P_A).
 * 양도시 값은 P_A 산정에 불요(취득시·최초고시 시점만).
 */
export interface CommercialInheritanceValuationInput {
  /** 전용면적 (㎡) */
  exclusiveArea: number;
  /** 공유면적 (㎡) — 연면적 = exclusiveArea + commonArea */
  commonArea: number;
  /** 대지면적 (㎡) */
  landArea: number;
  /** 최초고시(2005) ㎡당 호별고시가 (원/㎡) */
  unitPriceAtFirstDisclosure: number;
  /** 취득시(상속개시일) 개별공시지가 (원/㎡) */
  landPriceAtAcquisition: number;
  /** 최초고시시(2005) 개별공시지가 (원/㎡) */
  landPriceAtFirstDisclosure: number;
  /** 취득시(상속개시일) 건물 기준시가 (원, 총액) */
  buildingStdPriceAtAcquisition: number;
  /** 최초고시시(2005) 건물 기준시가 (원, 총액) */
  buildingStdPriceAtFirstDisclosure: number;
  /**
   * 이 자산의 기준시가 최초 고시일 — 영 §164⑥ 「해당 자산에 대하여 … 최초로 고시한」(리뷰 2026-11 G-12 (b)).
   * §163⑨2호 구간의 끝(이 날 **전** 상속·증여 — 엄격 `<`)이다. P_A 산식은 날짜를 쓰지 않는다 — 경계와 화면 조회 기준일만 정한다.
   * 입력 타입은 **Date**(⑭가 `toDate`로 변환). 없거나 2005-01-01 미만이면 종전 경계 2005-01-01.
   */
  firstDisclosureDate?: Date;
}

/**
 * 의제취득일(1985.1.1.) — 소득세법 부칙(1985.1.1. 개정)
 * 1984.12.31. 이전에 취득한 자산은 이 날짜에 취득한 것으로 간주한다.
 */
export const DEEMED_ACQUISITION_DATE = new Date("1985-01-01T00:00:00.000Z");

/**
 * 취득가액 산정 방법
 *
 * 의제취득일 전 상속:
 *   - pre_deemed_max: max(① 상증법 §60~66 평가액, ② §164④~⑦ 취득당시 기준시가, ③ 환산취득가)
 *     ①② = 소령 §163⑨ 본문·1호·2호 (법 §97①1호 **가목** — 취득당시 실지거래가액 의제)
 *     ③  = 소령 §163⑫ → §176조의2②·③3호 (법 §97①1호 **나목** — 추계)
 *     ※ 물가상승률 방식(§176조의2④2호)은 무상취득에 부적용 — **구현하지 않는다**
 *       (호2의 base인 취득당시 실지거래가액·매매사례·감정가액이 무상취득엔 부존재.
 *        조심2023서0676도 §163⑨ 의제가액에 물가상승률을 곱하는 변형을 기각했다)
 *
 * 의제취득일 이후 상속 / 일반 상속:
 *   - market_value:      매매사례가액 (시가, 상증법 §60 ①)
 *   - appraisal:         감정평가액 평균 (상증법 §60 ⑤)
 *   - auction_public_sale: 수용·경매·공매가액 (상증법 §60 ②)
 *   - similar_sale:      유사매매사례가액 (상증법 시행령 §49)
 *   - supplementary:     보충적평가액 (상증법 §61)
 */
export type InheritanceAcquisitionMethod =
  | "market_value"          // 매매사례 (시가)
  | "appraisal"             // 감정평가
  | "auction_public_sale"   // 수용·경매·공매
  | "similar_sale"          // 유사매매사례
  | "supplementary"         // 보충적평가
  | "pre_deemed_max";       // 의제취득일 전 max(상증법 평가액, §164 기준시가, 환산)

export interface InheritanceAcquisitionInput {
  /** 상속개시일 (의제취득일 분기 기준) */
  inheritanceDate: Date;

  /** 자산 종류 */
  assetKind: InheritanceAssetKind;

  // ── 보충적평가 보조 입력 ──

  /** 토지 면적 (㎡) — assetKind === "land"일 때 필수 */
  landAreaM2?: number;

  /**
   * 상속개시일 직전 공시된 단가 또는 공시가격 (원).
   * - land: 개별공시지가 (원/㎡)
   * - house_individual: 개별주택가격 (원, 총액)
   * - house_apart: 공동주택가격 (원, 총액)
   */
  publishedValueAtInheritance?: number;

  /**
   * 시가 (원, 선택).
   * 유사 매매사례가액·감정가·공매가액 등 시가로 인정되는 금액.
   * 지정 시 보충적평가보다 우선 적용.
   */
  marketValue?: number;

  /**
   * 감정평가액 평균 (원, 선택).
   * 상증법 §60 ⑤: 평가기간 내 2개 이상 감정평가 평균.
   */
  appraisalAverage?: number;

  // ── 의제취득일 이후 상속 (case B): 상속세 신고가액 ──

  /**
   * 상속세 신고 시 평가가액 (원).
   * 신고한 평가방법에 따른 금액을 그대로 취득가액으로 한다.
   */
  reportedValue?: number;

  /** 신고 시 적용한 평가방법 */
  reportedMethod?: InheritanceAcquisitionMethod;

  /**
   * 증여받은 자산 — 엔진 내부 주입(STEP 0.45가 `acquisitionCause === "gift"`에서 정한다 · 와이어 필드 아님).
   * 산식·단계 문구만 바꾼다(「증여세 신고가액」). 증여는 화면이 평가방법을 묻지 않아 ④가 `reportedMethod`를
   * `supplementary`로 채우므로 그 방법 이름을 문구에 쓰지 않는다. 값 계산은 같다.
   */
  isGift?: boolean;

  /**
   * 개별주택가격 미공시 상속주택의 §164⑦ 취득당시 기준시가 (원, 미스케일).
   * post-deemed(의제취득일 이후) 주택 & 상속개시일 < 2005-04-30 시,
   * 취득가액 = max(reportedValue[① 상증법 평가액], 이 값[② §164⑦]). 소령 §163⑨2호.
   * helpers가 houseValuationResult.housePriceAtInheritanceUsed로 주입. 양도가 스케일 없음.
   */
  houseValuationStdPrice?: number;

  /**
   * 상업용건물·오피스텔 기준시가 미공시 상속 상가의 §164⑥ 취득당시 기준시가 (원, 미스케일).
   * post-deemed(의제취득일 이후) 상가 & 상속개시일 < 2005-01-01(최초고시 전) 시,
   * 취득가액 = max(reportedValue[① 상증법 평가액], 이 값[② §164⑥]). 소령 §163⑨2호.
   * helpers가 commercialInheritanceValuation로부터 P_A(최초고시 역환산)를 산정해 주입. 양도가 스케일 없음.
   * (houseValuationStdPrice와 배타 — 자산은 주택 or 상가.)
   */
  commercialValuationStdPrice?: number;

  /**
   * 건물(토지 제외) 기준시가 고시 前 상속·증여 건물의 §164⑤ 취득당시 기준시가 (원, 지분 안분 후).
   * post-deemed(의제취득일 이후) 건물 & 기준일 연도 ≤ 2000(`ACQ_BASE_RATE_MAX_ACQ_YEAR` — 일반건물 경로와 같은 구간) 시,
   * pre-deemed(의제취득일 전) 건물은 ③ 분자(`standardPriceAtDeemedDate`)와 같은 값을 helpers가 주입한다(Q-34 a — 3자 max의 ②),
   * 취득가액 = max(reportedValue[① 상증법 평가액], 이 값[② §164⑤]). 소령 §163⑨2호.
   * helpers가 `TransferTaxInput.inheritedBuildingSec164Value`(100%)를 지분으로 안분해 주입한다(A07 — 다른 슬롯과 같은 지점).
   * (house/commercial/landValuationStdPrice와 배타 — 자산은 하나.)
   * 계획서: docs/00-pm/building-163-9-proviso-164-5.plan.md
   */
  buildingValuationStdPrice?: number;

  /**
   * 의제취득일 전 건물의 ③ 분자를 ②(§164⑤)로 **쓰지 않는다** — 증여세 계산기 부담부증여 비주택 건물(상가 포함 분류 · ② = §164⑥ 8칸, Q-38).
   * 생략 = 양도세 계산기 규칙(② = 분자 · 사용자 결정 Q-34 a · Q-37 a — 계획서 building-163-9-proviso-164-5.plan.md §9).
   */
  deemedStdNotSec164?: boolean;

  /**
   * 개별공시지가 미공시 상속·증여 토지의 §164④ 취득당시 기준시가 (원, 총액·미스케일).
   * 상속개시일·증여일 < 1990-08-30(개별공시지가 최초고시) 시,
   * 취득가액 = max(reportedValue[① 상증법 평가액], 이 값[② §164④]). 소령 §163⑨**1호**.
   * helpers가 pre1990LandResult.standardPriceAtAcquisition으로 주입. 양도가 스케일 없음.
   * (house/commercialValuationStdPrice와 배타 — 자산은 토지 or 주택 or 상가.)
   *
   * ⚠️ 같은 값이 ③의 **환산 분자**(standardPriceAtDeemedDate)로도 쓰이므로 **필드를 분리**한다
   *    (주택 houseValuationStdPrice와 같은 이유 — 역할이 둘).
   *    ⭐ **시점은 pre/post가 갈린다**(B-1) — post-deemed는 상속개시일, pre-deemed는
   *    **의제취득일(1985.1.1.)**. 「소득세법」 부칙(법률 제4803호) **§8【양도자산의 취득시기에 관한
   *    의제】**가 "1984.12.31. 이전에 취득한 것은 1985.1.1.에 취득한 것으로 본다"고 정하므로
   *    §164④의 「취득당시」도 그날이다. 정면 결정 **조심2010서1195**(§163⑨ + 부칙으로 의제취득일
   *    기준시가를 적용한 처분을 **기각**).
   *    ⚠️ 엔진은 이 시점을 강제하지 못한다 — 산식에 날짜가 없고 값은 사용자 입력 등급에서 온다.
   *    통제점은 UI 라벨(`sec164AcqTimePointLabel`)이다. 계획서:
   *    docs/02-design/features/sec164-clause-a-deemed-date-timing-b1.plan.md
   */
  landValuationStdPrice?: number;

  // ── 공동주택 국세청 고시 가액 유무 (영 §163⑨ 단서 2호 — `apart-nts-price.ts`) ──
  /**
   * 상속개시일·증여일 당시 국세청장이 고시한 공동주택 기준시가가 있었는가 — `house_apart`에서만 읽는다.
   * `false`일 때만 ②(§164⑥·⑦)를 연다. 생략·`true` = 닫힘(「모름」 없음 — ⑫가 답을 필수로 받는다).
   */
  apartNtsPriceExisted?: boolean;
  /** 「없었음」일 때 그 공동주택의 첫 가격을 낸 기관 — 국세청 고시(§164⑥) / 국토교통부 공시(§164⑦). 조문 표기용 */
  apartFirstPriceAgency?: "nts" | "molit";
  /** 「없었음」일 때 그 공동주택의 첫 가격 고시·공시일 — 기준일 < 이 날 ≤ 양도일(⑫) */
  apartFirstPriceDate?: Date;

  /**
   * 취득세ㆍ등록면허세 기타 부대비용 (원 — 지분 자산은 ④가 지분율을 곱해 보낸다).
   * 소득세법 시행령 §163①1호 → §89①3호: 상속·증여 자산의 취득원가 = 취득 당시 시가 + 취득세ㆍ등록면허세 기타 부대비용.
   * 실가 경로(의제취득일 이후 전부 · 의제취득일 전 ①② 채택)일 때만 채택 가액에 더한다 — 평가 방법 비교(max)는 더하기 **전** 값으로 한다.
   * ③ 환산취득가액이 채택되면 더하지 않는다(추계 — 필요경비는 개산공제 §163⑥).
   */
  incidentalCost?: number;

  // ── 의제취득일 전 상속·증여 (case A): 가목 max(①,②) 우선, 나목 ③은 확인 불가 시 ──

  /** @deprecated 물가상승률 방식 폐지(상속·증여 미적용). Phase 2에서 제거 예정 — 엔진 미사용 */
  decedentAcquisitionDate?: Date;

  /** @deprecated 물가상승률 방식 폐지(상속·증여 미적용). Phase 2에서 제거 예정 — 엔진 미사용 */
  decedentActualPrice?: number;

  /** 양도일 */
  transferDate?: Date;

  /** 양도가액 (원) — 환산취득가 공식의 분자 */
  transferPrice?: number;

  /**
   * 의제취득일(1985.1.1.) 시점 기준시가 (원).
   * 토지: 1990.8.30. 이전 토지등급가액 환산 결과 또는 직접 입력.
   * 건물: 국세청 기준시가.
   */
  standardPriceAtDeemedDate?: number;

  /** 양도시 기준시가 (원) */
  standardPriceAtTransfer?: number;
}

/**
 * 의제취득일 전 상속·증여(case A) 취득가액 후보.
 * 취득가액 = max(① 상증법 §60~66 평가액, ③ 환산취득가). [Phase 1]
 * 근거: 소령 §163⑨·§176조의2④, 국심2003부602·2003서3266, 조심2023서0676.
 * ※ 상속·증여 자산엔 생산자물가상승률 방식(§176조의2④2호) 부적용
 *   (호2 base=취득당시 실지거래가액·매매·감정가액이 무상취득엔 부존재).
 * ※ ② 소령 §164④~⑦ 취득당시 기준시가는 Phase 2에서 별도 후보로 추가 예정
 *   (환산 분자 standardPriceAtDeemedDate와 구분되는 값·시점 확정 필요).
 */
/**
 * pre-deemed 취득가액 후보.
 * ⚠️ `"converted"`만 추계(§176조의2③3호)라 **개산공제(§163⑥) 대상**이다
 *    (`inheritance-acquisition-helpers.ts`의 `isConvertedSelected` 게이트).
 *    `"reported"`(①)·`"sec164"`(②)는 **실지거래가액 의제**(§163⑨)라 실제 필요경비를 쓴다.
 */
export type PreDeemedSelectedMethod = "reported" | "converted" | "sec164";

export interface PreDeemedBreakdown {
  /** ① 상증법 §60~66 평가액 (상속세 신고가액) — null=미입력 */
  reportedAmount: number | null;
  /** ③ 환산취득가: 양도가 × (의제취득일 기준시가 ÷ 양도시 기준시가) — 재개발 종전자산은 §166③ 금액(`convertedBasis`) */
  convertedAmount: number;
  /** ③의 산식 — 재개발·재건축 종전자산이면 「소득세법 시행령」 §166③(표시용). 없으면 §176조의2④. */
  convertedBasis?: "redevelopment_166_3";
  /**
   * ③ 환산취득가(§176조의2④)의 분모 = 엔진이 ③에 실제로 쓴 양도시 기준시가(`calcPreDeemed`의 `input.standardPriceAtTransfer` —
   * 수용·공매·경락이면 `withConversionDenominator`가 차액을 뺀 값). ③을 이 산식으로 계산하지 않았으면(재개발 §166③ · 입력 부족) 없다.
   * 결과 산식 「의제취득일 기준시가 ÷ 양도시 기준시가」의 분모 금액이다(구 이력은 없다 — 금액 없는 종전 문구).
   */
  convertedDenominator?: number;
  /** ② §164④~⑦ 취득당시 기준시가 (§163⑨1호·2호) — null=미주입(opt-in) */
  sec164Amount: number | null;
  /** 채택된 후보 (max) */
  selectedMethod: PreDeemedSelectedMethod;
}

export interface InheritanceAcquisitionResult {
  /** 최종 취득가액 (원) */
  acquisitionPrice: number;
  /** 선택된 산정방법 */
  method: InheritanceAcquisitionMethod;
  /** 상증법·소득세법 근거 */
  legalBasis: string;
  /** 계산 산식 설명 (UI 표시용) */
  formula: string;
  /** 의제취득일 전 상속(case A) 비교 내역 */
  preDeemedBreakdown?: PreDeemedBreakdown;
  /** 경고 메시지 (CPI 범위 외, 입력 누락 fallback 등) */
  warnings?: string[];
  /** 증여받은 자산(입력 `isGift` echo) — 결과 카드가 평가방법 배지를 숨긴다(증여는 방법을 받지 않는다) */
  isGift?: boolean;
  /**
   * [echo] 입력 `incidentalCost` > 0일 때만 — 취득세 등 부대비용(소득세법 시행령 §89①3호).
   * `added` = 채택 가액에 더했는가(③ 환산 채택이면 false). `acquisitionPrice`는 더한 뒤 값이다.
   */
  incidentalCost?: { amount: number; added: boolean };
  /**
   * [echo] 함께 양도 배율 분리 카드일 때만 — `acquisitionPrice`는 이 카드 몫이고, 자산 전체 채택값과 면적을 여기 남긴다
   * (계획서 split-pre-deemed-inherited-land-double-deduction.plan.md Q-4 (a)).
   */
  areaSplit?: { wholeAcquisitionPrice: number; cardAreaM2: number; totalAreaM2: number; part: "appurtenant" | "excess" };
}
