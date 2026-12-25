/**
 * 장기임대주택 보유자의 거주주택 양도 비과세 특례 — 타입 정의
 *
 * 소득세법 시행령 §155⑳ (주택수 제외 특례)
 * 소득세법 시행령 §161 (PHRP 기준시가 안분)
 *
 * Design: docs/02-design/features/rental-housing-residence-exception.engine.design.md
 */

import type { ArticleFailCode } from "../../rental-article/check";
import type { AptTransferDeadlineExtension } from "../../rental-article/rules";
import type { AddendumTransitionBasis } from "../../data/rental-155-20-era";
import type { SpouseResidenceEcho } from "../../one-house/spouse-carryover-residence";
import type { Gain95PartEcho } from "./ltc-table-split";

// ============================================================
// 임대주택 단위 입력
// ============================================================

/**
 * 임대구분 (사용자 선택 축) — 의무임대기간·기준시가 상한은 등록기준일·취득방법에서 파생.
 *
 * long_general:      장기일반민간임대 (가/마/다/바목 — 등록기준일로 5/8/10 파생)
 * short_6y:          단기민간임대 6년 (아/자목, 2025.6.4 신설)
 * pre_2018:          구 임대주택법 (5년 · 매입=구법 · 건설=다목 — V-6 ⓐ)
 * existing_business: 기존사업자 매입임대 (나목, 2003.10.29 이전 등록·취득당시 3억·국민주택·2호)
 * unsold_08_09:      미분양 매입임대 (라목, 2008.6.11~2009.6.30 최초분양·비수도권·취득당시 3억·5호·298/149)
 * (말소 사목은 다주택 전용 — §155⑳는 §155⑳㉓ 말소 후 5년 특례로 처리)
 */
export type RentalCategory =
  | "long_general" | "short_6y" | "pre_2018" | "existing_business" | "unsold_08_09";

/**
 * 임대사업 승계 종류 — 상속(조특령 §97⑤3호 준용) · 같은 세대원에게 증여받은 포괄승계(재산세제과-1591) · 그 밖의 포괄양수(5310).
 * 이 타입은 승계 **사실**이다 — 개월 합산은 호출부(④)가 `rentalMonths`에 이미 반영한다(엔진 개월 계산 불변).
 */
export type RentalSuccessionKind = "inheritance" | "household_gift" | "assumption";

/** 수도권/비수도권 구분 (조정대상지역은 isExcluded918Rule 별도 축) */
export type RegionType = "seoul-metro" | "non-metro";

/** 도출 엔진 목 (§167조의3①2호 가~자 — 사목은 다주택 전용이라 §155⑳ 미도출) */
export type RentalArticle = "가" | "나" | "다" | "라" | "마" | "바" | "아" | "자" | "구법";

/**
 * 임대주택 1호 입력 데이터
 *
 * 복수 임대주택 보유 시 배열로 전달. 최소 1호 필수.
 * 거주주택 외의 주택이 **모두** 장기임대주택이어야 한다(§155⑳ 「장기임대주택 … 과 그 밖의 1주택」 — OH-14).
 */
export type RentalUnitInput = {
  /** 세무서 사업자등록일 (소득세법 §168) */
  businessRegistrationDate: Date;
  /** 지자체 임대사업자등록신청일 (민특법 §5) — 「등록 신청」 경계(⑳ 본문 2020.7.10.·8.18.) */
  rentalRegistrationDate: Date;
  /** 지자체 임대사업자 등록일(등록증) — 「등록을 한」 경계·기산(V-3 · `registeredDateOf`). 미제공이면 신청일 */
  rentalRegisteredDate?: Date;
  /** 임대구분 (도출 목·의무기간·cap의 파생 소스) */
  rentalCategory: RentalCategory;
  /** 매입임대 / 건설임대 구분 */
  rentalAcquisitionType: "purchase" | "construction";
  /** 아파트 여부 (2020.7.11 이후 등록 아파트는 장기일반 불가·단기/건설은 항상 제외) */
  isApartment: boolean;
  /**
   * 「주택법」에 따른 도시형 생활주택인 아파트 — 소령 §167의3①2호 가목2) 괄호(「도시형 생활주택인 아파트는 제외한다.
   * 이하 이 목, 나목2)ㆍ라목8) 및 마목4)에서 같다」)로 **아파트 양도기한(⑪) 게이트에서만** 아파트가 아니다.
   * 마목2)(2020.7.11. 이후 등록 신청 아파트 배제)에는 괄호가 없어 그대로 아파트다(`isApartment`가 가른다).
   * 미제공 = 도시형 아님(양도기한 적용 — 불리 쪽).
   */
  isUrbanLifeHousingApartment?: boolean;
  /** 소재지 구분 (수도권/비수도권 — cap 산정축) */
  region: RegionType;
  /**
   * 소재지 법정동코드(10자리, 주소 검색) — ⑳이 **불성립**해 이 호를 다주택 중과 주택 수에 넣을 때(결정 #20 C) 영 §167의3①1호
   * 지역기준(수도권·광역시 등) / 가액기준(그 밖의 지방)을 가른다. `region`(수도권/비수도권 — ⑳ 가액 상한 축)과 다른 축이다.
   * 미제공 = 모름 → 무조건 산입(불리).
   */
  regionCode?: string;
  /**
   * 거주주택 양도일 현재 이 임대주택(부수토지 포함)의 기준시가 — 영 §167의3①1호 「해당 주택 … 또는 그 밖의 주택의 양도 당시
   * 3억원을 초과하지 않는 주택」은 중과 주택 수에서 뺀다. 가액기준 지역(`regionCode`)일 때만 쓴다. 미제공 = 모름 → 산입(불리).
   */
  officialPriceAtTransfer?: number;
  /**
   * 918 조정취득 배제 (2018.9.14 이후 조정대상지역 신규취득):
   * - 마목(장기 매입): hard 배제.
   * - 아목(단기 매입): 계약금 지급 증빙(hasContractDepositProof) 있으면 carve-out.
   * (구 isRegulatedAreaNewAcq rename — D-2 아목 게이트 다주택 정합)
   * ※ 생산 경로는 Zod(rentalUnitSchema)가 required 강제 — 엔진 타입은 미해당 목(가/다/구법 등)
   *    구성 편의를 위해 optional. 미제공 시 false/0 default(check.ts falsy·adapter).
   */
  isExcluded918Rule?: boolean;
  /** 마목 1)·아목 4) 918 carve-out — 조정대상지역 공고 전 취득 또는 계약 + 계약금 지급 증빙 */
  hasContractDepositProof?: boolean;
  /** 마·바목 단기→장기 변경신고 배제 여부 */
  isExcludedShortToLongChange?: boolean;
  /** 임대개시일 당시 기준시가 (원) — 가/다/마/바/아/자/구법 가액요건 */
  standardPriceAtRentalStart: number;
  /** 취득당시 기준시가 (원) — 나목 가액요건(취득당시 3억, 지역무관). 미제공 시 adapter 0 */
  acquisitionOfficialPrice?: number;
  /** 국민주택규모(전용 85㎡·수도권 도시지역 60㎡ 이하) 충족 — 나목 요건 */
  isNationalSizeHousing?: boolean;
  /** 대지면적 (㎡) — 건설임대 규모요건(≤298) 판정용 */
  landAreaM2?: number;
  /** 주택 연면적/전용면적 (㎡) — 건설임대 규모요건(≤149) 판정용 */
  totalFloorAreaM2?: number;
  /** 2호 이상 임대 충족 자기확인 — 건설임대(다/바/자)·나목 호수요건 */
  hasMinimum2Units: boolean;
  /** 같은 시·군 5호 이상 임대 충족 — 라목(미분양) 호수요건 */
  hasMinimum5UnitsInCity?: boolean;
  /** 최초 분양계약일 — 라목(미분양) 2008.6.11~2009.6.30 판정용 */
  firstSaleContractDate?: Date;
  /** 실제 임대 개월수 (공실 차감 후) — 승계 호는 전 임대사업자 개월이 이미 합산돼 있다(④) */
  rentalMonths: number;
  /**
   * 임대사업 승계 사실(G-3·G-5) — 결과 echo(`RentalUnitVerdict.succession`)와 포괄양수 확인 필요 고지용이다.
   * `predecessorMonths`는 `rentalMonths`에 **이미 합산된** 전 임대사업자(피상속인·증여자·전 사업자) 개월 — 여기서 다시 더하지 않는다.
   * 목·기한 판정 날짜는 `donorRegistration`이 정한다(증여 필수 · 상속 선택). 미제공 = 승계 없음.
   */
  succession?: { kind: RentalSuccessionKind; predecessorMonths: number };
  /**
   * 같은 세대원에게 증여받아 계속 임대하는 호(포괄승계)의 **증여자 등록 사실** — 있으면 목 도출·아파트 제한·기준시가 상한·등록 기한·
   * ㉓ 대상 목·최초 말소일이 수증자가 아니라 증여자 등록일로 판정된다(`registrationBasis`; 서면-2022-법규재산-4972 ·
   * 사전-2022-법규재산-0744 → 기획재정부 재산세제과-1591). 「양도일 현재」 등록(D10)은 수증자 본인 등록으로 본다.
   * 상속(`succession.kind === "inheritance"`)이면 **피상속인** 등록 사실이다(선택 — 서면-2020-법규재산-1959 유추 · ⑳ 직접 해석 없음 ·
   * 미제공이면 상속인 본인 등록).
   * 날짜 3필드는 본인 등록 3필드와 같은 뜻이다(`rentalRegisteredDate` 미제공이면 신청일).
   * ⚠️ 조특법 §97의3에는 쓰지 않는다 — 반대 결론(기획재정부 재산세제과-954).
   */
  donorRegistration?: {
    businessRegistrationDate: Date;
    rentalRegistrationDate: Date;
    rentalRegisteredDate?: Date;
  };
  /**
   * §155㉓1호 「민특법 §43 임대의무기간의 2분의 1 이상 임대」 판정용 임대개월(V-5). 민특령 §34①2호 — 매입임대는
   * **임대사업자 등록일**(그 뒤 임대 개시면 실제 임대개시일)부터 센다. 세무서 사업자등록일은 기산에 쓰지 않는다
   * (서면-2021-부동산-7820 · 서면-2022-부동산-4280). `rentalMonths`(소령 §167의3③ — 두 등록일 중 늦은 날부터)와 기산이 다르다.
   * 미제공(직접 API·옛 기록)이면 `rentalMonths`를 쓴다.
   */
  halfDutyRentalMonths?: number;
  /**
   * §155㉓ 말소 — 가·다·라·마목 임대주택이 자진말소(민특법 §6①11호, 임대의무기간 1/2 이상)·자동말소
   * (§6⑤)로 **등록이 말소됐다**는 선언. 「말소 이후 5년 이내 양도」는 선언이 아니라
   * `registrationCancellationDate`로 엔진이 판정한다(I-4). 판정 맥락(`EligibilityContext`)이 없는 직접
   * 호출에서는 종전대로 이 값만으로 임대기간요건을 간주 충족한다(RENTAL_PERIOD_SHORT 억제).
   */
  rentalAutoTermination: boolean;
  /**
   * §155㉓ 등록 말소일(I-4) — 「해당 등록이 말소된 이후(장기임대주택을 2호 이상 임대하는 경우에는 최초로
   * 등록이 말소되는 장기임대주택의 등록 말소 이후를 말한다) 5년 이내」의 기산 사건일. `rentalAutoTermination`
   * 이 true인데 없으면(구 기록) ㉓을 판정하지 않는다 — 간주 충족을 주지 않는다.
   */
  registrationCancellationDate?: Date;
  /**
   * 말소 사유 — 다주택 중과 판정(⑳ 불성립 시 카드 호를 명부 행으로 옮길 때)에만 쓴다. `auto` 자동말소(민특법 §6⑤)면
   * 「소득세법 시행령」 §167의3①2호 단서로 임대기간요건을 갖춘 것으로 보고, `voluntary` 자진말소(§6①11호)·미제공은
   * 간주하지 않는다(`rental-cancellation-deeming.ts`). ⑳㉓ 판정은 자진·자동을 가르지 않으므로 이 값을 보지 않는다.
   */
  terminationReason?: "auto" | "voluntary";
  /**
   * §155㉓1호 자진말소 「같은 법(민특법) 제43조에 따른 **임대의무기간**의 2분의 1 이상」 판정용 —
   * 말소된 주택의 종전 「민간임대주택에 관한 특별법」 등록 유형(OH-39).
   * - `short_term`: 종전 민특법 §2 6호 단기민간임대주택 — 「4년 이상」 → 1/2 = 24개월
   * - `long_term_general`: 종전 민특법 §2 5호 장기일반민간임대주택 — 「8년 이상」 → 1/2 = 48개월
   * - 구 임대주택법 등록분(`rentalCategory: "pre_2018"`)은 종전 임대주택법 기간 — `short_term` 5년 → 30개월(V-6 ⓒ) ·
   *   `long_term_general`(구 준공공) 10년 → 60개월(구 임대주택법 시행령 §13①1호 · `terminationDutyYears`)
   * (법률 제17482호 개정 전 본문, MST 211593. 자진말소는 민특법 §6①11호가 이 두 유형만 허용한다.)
   * 소득세법 §167의3 목별 임대기간요건(가목 5년 등)과 **다른 축**이다. 미입력이면 ㉓을 판정하지 않는다.
   */
  terminatedRegistrationType?: "short_term" | "long_term_general";
  /**
   * V-10 — 2020.8.18.(법률 제17482호 시행일) **전에** 재건축·재개발 등으로 멸실됐는가. 자동말소 · 폐지 유형 · 입력 말소일 ≤ 2020-08-18인
   * 호에만 묻는다(`needsPreAddendaDemolitionAnswer`). 멸실된 주택은 부칙 제7조 간주 자동말소로 볼 수 없어 §155㉓을 적용하지 않는다
   * (서면-2022-법규재산-3118[법규과-3158, 2024.12.18.] · 기획재정부 조세정책과-2231, 2024.12.9.). 미제공 = 「모름」 → ㉓ 미적용.
   */
  preAddendaDemolished?: boolean;
  /**
   * §167조의3⑪ 기한 연장 사실(가목2)·나목2)·라목8)·마목4) 아파트) — 미제공 = 「모름」(바닥 초과 양도면
   * 기한 경과 + 확인 필요 고지 · 사용자 결정 2026-10-04). §155㉓ 경로는 이 요건을 적용하지 않는다(`skipAptTransferDeadlineGate`).
   */
  aptDeadlineExtension?: AptTransferDeadlineExtension;
  /**
   * 혼인합가(§155⑤) 판정용 — 이 임대주택을 혼인 전에 누가 보유했는가(양도자 쪽 / 배우자 쪽) 또는 혼인 후 취득.
   * 각각 2주택 이상인 사람끼리의 혼인이면 특례 불가(기획재정부 조세정책과-1199)라 장기임대주택도 양쪽 주택 수에 센다.
   * 판정 메뉴처럼 임대주택이 명부 밖일 때만 쓴다(계산기는 명부 행의 `mergeOrigin`).
   */
  mergeOrigin?: "seller_side" | "counterpart_side" | "after_merge";
  /**
   * 기타 요건 자기확인 체크
   * (임대료 5% 이내 증액·임대차계약 체결·임대료 지급 등 — LawArticleModal 안내 후 사용자 확인)
   */
  requirementsConfirmed: boolean;
};

// ============================================================
// 메인 입력 타입
// ============================================================

/**
 * 장기임대주택 거주주택 비과세 특례 입력
 *
 * TransferTaxInput.rentalHousingException? 으로 전달됨.
 */
export type RentalHousingExceptionInput = {
  /** 특례 적용 여부 토글 */
  applyException: boolean;
  /**
   * 시나리오 선택
   * A: 자가 거주주택 양도 (임대주택은 계속 보유)
   * B: 임대주택 → 거주주택으로 전환 후 양도 (직전거주주택보유주택, PHRP)
   */
  scenario: "A" | "B";
  /**
   * 임대주택 목록. 시나리오 A는 최소 1호. 시나리오 B는 **0호 가능**(I-5) —
   * 양도일 현재 공동보유 중인 장기임대주택이 하나도 없으면(전부 처분·등록말소 후 미보유) §155⑳이 아니라
   * §154⑩(PHRP 표준 경로)로 판정한다. 이때는 `wasRegisteredRentalOrChildcare`(§154⑩1호)와
   * `priorResidenceTransferDate`(§154⑩2호 PHRP 확인)가 요건을 대신하고, 거주기간은 취득 시기에 따라
   * `postRegistrationResidenceMonths`(2019.2.12 이후 취득) 또는 일반 거주기간(그 전 취득)을 쓴다.
   */
  rentalUnits: RentalUnitInput[];
  // ─── B 시나리오 전용 (scenario === 'B' 시 필수) ───
  /** D_prior: 직전거주주택 양도일 */
  priorResidenceTransferDate?: Date;
  /** P_acq: PHRP(임대→거주 전환 주택) 취득 당시 기준시가 (원) */
  standardPriceAtAcquisition?: number;
  /** P_prior: 직전거주주택 양도 당시 PHRP의 기준시가 (원) */
  standardPriceAtPriorTransfer?: number;
  /** P_transfer: PHRP 양도 당시 기준시가 (원) */
  standardPriceAtTransfer?: number;
  /**
   * B 시나리오 전용 — §155⑳1호 괄호 「직전거주주택보유주택의 경우에는 법 제168조에 따른 사업자등록과
   * 「민간임대주택에 관한 특별법」 제5조에 따른 임대사업자 등록을 한 날 … **이후의 거주기간**」(OH-15).
   * 전체 거주기간(`TransferTaxInput.residencePeriodMonths`)은 장특 표2 거주분에만 쓰고, 1호 거주요건은
   * 이 값으로 판정한다. 미입력이면 B의 거주요건을 충족으로 보지 않는다.
   */
  postRegistrationResidenceMonths?: number;
  /**
   * 대통령령 제29523호(2019-02-12)~제35349호(2025-02-27) 구간의 「생애 한 차례만 거주주택을 최초로
   * 양도하는 경우에 한정」 판정 사실(OH-40) — 장기임대주택을 보유한 상태에서 이미 거주주택을
   * §155⑳ 요건을 갖춘 상태로 양도한 적이 있는가(과세로 신고했어도 포함 — 사전-2023-법규재산-0393). 미입력이면 판정 보류 경고를 낸다(요건 미충족으로 단정하지 않는다).
   */
  priorRentalExemptionHistory?: "none" | "used";
  /**
   * 합가 상대 쪽 주택(임대주택 외)에 2년 이상 거주했는가 — 기준-2024-법규재산-0061의 사실.
   * `withMergeRentalCarveout`만 읽는다. 미제공 = 모름 = 그 경로 불성립.
   */
  counterpartHouseResidedTwoYears?: boolean;
  /**
   * 대통령령 제29523호 부칙 제7조② 경과조치 — 2019-02-12 당시 그 거주주택에 거주 중이었거나, 그 전에
   * 매매계약을 체결하고 계약금을 지급한 사실이 증빙서류로 확인된다(종전 규정 적용). 미입력 = false.
   */
  residenceTransitionUnderAddendum?: boolean;
  /**
   * D11 — 위 경과조치의 사유(부칙 제7조② 1호 거주 · 2호 계약금 + 2019.2.12. 전 등록 임대주택 소유 여부).
   * 생애 1회 제한(OH-40)은 `isAddendumTransitionEffective`로만 푼다 — 사유가 없으면 풀지 않는다.
   */
  residenceTransitionBasis?: AddendumTransitionBasis;
  /**
   * §154⑩1호(I-5) — 이 주택이 「민간임대주택에 관한 특별법」 §5에 따라 임대주택으로 등록되거나
   * 「영유아보육법」 §12·§13에 따른 어린이집으로 설치·운영된 사실이 있는가. `rentalUnits`가 0호인
   * 시나리오 B(§154⑩ 경로)에서만 판정에 쓰인다 — §167조의3①2호 요건(면적·가액·의무기간)은 인용하지
   * 않는 **단순 등록·운영 사실**이다. 미입력·false면 §154⑩1호 불충족.
   *
   * 🔑 거주기간 요건은 이 필드와 별도로 취득 시기에 따라 갈린다(2019.2.12 이후 취득 →
   * `postRegistrationResidenceMonths` 재사용 · 그 전 취득 → 일반 거주기간, `eligibility.ts` 상단 주석).
   * `rentalUnits`가 0호인 시나리오 B에서 별도 필드가 필요하지 않다 — §154⑩ 경로도 §155⑳ PHRP와
   * 같은 필드를 쓴다.
   */
  wasRegisteredRentalOrChildcare?: boolean;
};

// ============================================================
// 결과 타입
// ============================================================

/** 요건 미충족 임대주택 단위 정보 (code는 공용 predicate check.ts의 ArticleFailCode 단일 소스) */
export type RentalUnitFailReason = {
  unitIndex: number;
  code: ArticleFailCode;
  message: string;
};

/** 임대주택 호별 판정기준 echo (결과카드 P5 표시용 — 산식 무변경) */
export type RentalUnitVerdict = {
  unitIndex: number;
  derivedArticle: RentalArticle;
  requiredYears: number;
  stdPriceCap: number;
  effectiveRegDate: string; // ISO date (max 두 등록일)
  sizeRequired: boolean;    // 건설 규모요건 적용 여부
  /**
   * 임대사업 승계 echo(Q-6) — 입력에 승계가 있을 때만. 증여·상속에 전 임대사업자 등록이 있으면 그 날짜 3필드(YYYY-MM-DD)를 함께 싣는다.
   * `effectiveRegDate`·`derivedArticle`은 그때 전 임대사업자 등록 기준 값이다.
   */
  succession?: {
    kind: RentalSuccessionKind;
    predecessorMonths: number;
    donorBusinessRegistrationDate?: string;
    donorRentalRegistrationDate?: string;
    donorRentalRegisteredDate?: string;
  };
};

/** §155㉓ 「최초 말소일부터 5년 이내」 기한 echo (I-4) — 날짜는 YYYY-MM-DD */
export type CancellationWindow = {
  /** 입력한 말소 호 중 가장 먼저 말소된 날 */
  firstCancellationDate: string;
  /** 그 호(0-based) */
  firstUnitIndex: number;
  /** 역상 말일(민법 §157·§160) */
  calendarEnd: string;
  /** 기한 말일(민법 §161 — 토요일·공휴일이면 익일) — 이 날 당일까지 */
  deadline: string;
  /** 말일이 연장됐거나 공휴일 표가 그 해를 덮지 못할 때만 */
  deadlineNote?: string;
  /** 양도일이 기한 안인가 */
  withinDeadline: boolean;
};

/** 요건 판정 결과 */
export type EligibilityResult = {
  /** 전체 통과 여부 (입력한 임대주택 **전 호** 통과 + 거주주택 요건 충족 — OH-14) */
  passed: boolean;
  /** 미충족 사유 목록 */
  failReasons: RentalUnitFailReason[];
  /** 거주주택 요건 미충족 사유 (보유 2년/거주 2년) */
  residenceFailReasons: string[];
  /**
   * 특례 **적용 전제**(미등기 · 1세대 아님 · 세대 구성 초과) 미충족 사유 — 계산기 결과 카드의 「적용 불가」가 읽는다.
   * 호별·거주 요건 판정 전에 막히는 경로만 채운다(`gate-unmet.ts`). 판정 메뉴 판정은 쓰지 않는다.
   */
  gateFailReasons?: string[];
  /** 인용된 법령 조문 코드 */
  laws: string[];
  /** 호별 판정기준 echo (결과카드 표시용) */
  perUnitVerdict?: RentalUnitVerdict[];
  /**
   * 결론을 바꾸지 않는 **판정 보류·확인 필요 고지**(OH-40 생애 1회 이력 미입력 · 계획서 §7-5 분기).
   * 계산기는 warnings로, 판정 메뉴는 결과 카드로 낸다.
   */
  notices?: string[];
  /**
   * §155㉓ 5년 창(I-4) — 말소일을 입력한 말소 호가 있을 때만. 「최초로 등록이 말소되는」 호의 말소일과
   * 그 5년 기한(민법 §161 연장 반영). 결과 카드·판정 메뉴가 표시한다.
   */
  cancellationWindow?: CancellationWindow;
  /**
   * 의무임대기간을 채우기 전이라 §155㉑로 통과한 호(0-based) — ㉒ 사후 추징 안내 대상.
   * 기간을 채웠거나 ㉓ 말소 특례로 간주 충족한 호는 들어가지 않는다.
   */
  periodPendingUnitIndexes?: number[];
  /** §154⑩ 경로에서 §154① 단서가 결론을 가른 경우의 근거 표기(「§154① 단서 3호 부득이」) — 결과 산식에 붙인다. */
  provisoLabel?: string;
};

/** §161 안분 산식 추적 데이터 (결과 카드 표기용) */
export type FormulaTrace = {
  /** gain95(표1) — §95① 양도소득금액 (표1 장기보유공제 적용) */
  gain95Table1: number;
  /** gain95(표2) — §95① 양도소득금액 (표2 장기보유공제 적용, 1세대1주택 특례) */
  gain95Table2: number;
  /** r161_1 = (P_prior − P_acq) / (P_transfer − P_acq) (B1·B2-1호) */
  ratio161_1?: number;
  /** r161_2_2 = (P_transfer − P_prior) / (P_transfer − P_acq) (B2-2호) */
  ratio161_2_2?: number;
  /** r_high = (S − 12억) / S (A2·B2 — 고가주택 과세비율) */
  ratioHighValue?: number;
  /** 분자 (P_prior − P_acq)가 음수라 0으로 본 경우 — 사전-2021-법규재산-0585(§161① 직접 · ②1호 유추). 결과 카드가 곱셈 대신 근거를 인쇄한다. */
  numerator1Clamped?: boolean;
  /** 분자 (P_transfer − P_prior)가 음수라 2호를 0으로 본 경우(B2) — 0585 유추, ②2호 직접 해석 없음(확인 필요) */
  numerator2Clamped?: boolean;
  /** §161③ 캡 발동 여부 */
  capApplied: boolean;
  /**
   * 적용한 고가주택 기준금액(원) — 양도일 기준 `resolveHighValueHouseThreshold`(OH-13).
   * 결과 카드가 「12억」을 리터럴로 적지 않고 이 값을 표시한다.
   */
  highValueThreshold?: number;
  /** B2 각 호 과세 양도소득금액 (1호 + 2호 합산 전 개별값) */
  part1?: number;
  part2?: number;
  /**
   * A2 + 배율 초과 부수토지 — 기획재정부 재산세제과-915(2011.10.27.) 회신 방식으로 과세 양도차익을 만든 경우의 echo(결과 카드 표기용).
   * 과세 양도차익(`taxableBeforeLthd`, 표2 장기보유특별공제 적용 전) = 기준면적 이내 토지분(전체 부수토지 안분값 − 초과분, 0 하한) + 건물분 안분값.
   * 이 값에 표2 공제를 적용한 금액이 A2의 과세대상 양도소득금액이다(초과분 자체는 이 특례 밖 — 별도 비사업용 토지 파트).
   */
  highValueExcessRuling?: HighValueExcessRulingTrace;
  /**
   * 토지·건물 파트별 보유연수로 표1·표2 장기보유특별공제를 구한 경우의 파트 echo(결과 카드·고지용 — 재계산 금지).
   * 호출부가 `lthdParts`를 넘긴 경우에만 있다(분리 취득 주택 — 본인이 두 파트를 모두 소유). 없으면 종전 단일 보유연수 산식이다.
   * `gain95Table1`·`gain95Table2`는 두 경우 모두 정본이고 이 필드는 그 분해다.
   */
  partsLthd?: { land: Gain95PartEcho; building: Gain95PartEcho };
};

/** `FormulaTrace.highValueExcessRuling` — A2 회신 방식 산식 구성값 */
export type HighValueExcessRulingTrace = {
  /** 전체 부수토지 양도차익(기준면적 이내분 + 초과분, 안분 전) */
  wholeLandGain: number;
  /** 그 안분값 */
  wholeLandProrated: number;
  /** 배율 초과분 양도차익(안분 전 전액 과세 — 이 특례 밖) */
  excessGain: number;
  /** 기준면적 이내 토지분 과세 양도차익 = max(0, 안분값 − 초과분) — 토지 차손이면 min(0, 안분값 − 초과분) */
  landTaxableGain: number;
  /** 건물분 안분값 */
  buildingTaxableGain: number;
  /** 위 둘의 합 — 표2 장기보유특별공제 적용 전 */
  taxableBeforeLthd: number;
  /** 파트별 표2 장기보유특별공제액(파트 보유연수 산식일 때만) — 합 = taxableBeforeLthd − 특례 과세대상 양도소득금액 */
  landLthd?: number;
  buildingLthd?: number;
};

/**
 * 장기임대주택 거주주택 비과세 특례 계산 결과
 *
 * transfer-tax 엔진의 1세대1주택 비과세·고가주택 분기보다 우선 적용.
 * applied=false 시 일반 분기로 폴백.
 */
export type RentalHousingExceptionResult = {
  /** 특례 적용 여부 (요건 미충족 시 false) */
  applied: boolean;
  /** 시나리오 ID */
  scenarioId: "RH-A1" | "RH-A2" | "RH-B1" | "RH-B2";
  /** 요건 판정 결과 */
  eligibility: EligibilityResult;
  /**
   * 과세대상 양도소득금액 (원)
   * A1: 0 (전액 비과세)
   * A2: gain95(표2) × (S − 12억) / S
   * B1: gain95(표1) × r161_1
   * B2: part1 + part2
   */
  taxableGain: number;
  /**
   * 비과세 양도소득금액 (원) — 보고용
   * B 시나리오: gain95(표1) − taxableGain
   * A1: gain95(표2) 전액
   * A2: gain95(표2) × 12억 / S
   */
  exemptGain: number;
  /** 적용된 장기보유공제 표 구분 */
  appliedTable: "table-1" | "table-2" | "mixed";
  /** §161 산식 추적 데이터 */
  formulaTrace: FormulaTrace;
  /**
   * [표시 전용] 함께 양도 부수토지 카드가 짝 주택의 ⑳ B 판정을 따라 같은 §161 안분을 받은 결과(`appurtenant-card-phrp.ts` · 사용자 결정 2026-12-23 A).
   * 요건 판정은 짝 주택의 것이다 — 결과 카드가 토지를 「직전거주주택보유주택」·「요건 충족」으로 적지 않게 한다.
   */
  followsHouseVerdict?: true;
  /** [표시 전용] 배우자 이월과세 — 거주기간별 공제율에 증여 전 거주를 더했을 때만(`CarryoverScenarioADetail.spouseResidence`와 같은 뜻 · 이 경로의 결과에는 이월과세 상세가 없다) */
  spouseResidence?: SpouseResidenceEcho;
  /** 배우자 이월과세를 적용한 계산인가 — 함께 양도한 부수토지 카드의 표2 보유·거주기간이 읽는다(`houseSpouseCarryover`). 세액 무영향 */
  spouseCarryoverApplied?: true;
};
