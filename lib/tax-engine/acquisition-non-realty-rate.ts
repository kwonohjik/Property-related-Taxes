/**
 * 부동산 외 취득의 세율 — 「지방세법」 §12①(1~7호)과 부가세 과세 범위.
 *
 * - 광업권·어업권·양식업권(6호)·회원권(7호)·입목(5호)은 종류를 묻지 않고 1천분의 20.
 * - 차량·기계장비·선박·항공기는 종류마다 세율이 달라 종류(`NonRealtyKind`)가 있어야 한다. 없으면 추정하지 않고 오류로 막는다.
 * - 취득원인으로 세율이 갈리는 것은 등기·등록 대상 선박(1호 가목)뿐이다.
 * - 간주취득(§15②)은 이 표를 쓰지 않는다 — `getBasicRate`가 중과기준세율로 처리한다.
 *
 * 지방교육세(§150 1호)는 부동산·기계장비(§124 자동차 제외)·항공기·선박만, 농어촌특별세는 §124 자동차가 비과세(농특세법 §4 10호의2)다.
 */
import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_NON_REALTY as L } from "./legal-codes";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";

/** 부동산(「지방세법」 §6 2호 — 토지·건축물) */
const REALTY: ReadonlySet<string> = new Set(["housing", "land", "land_farmland", "building"]);

/** §11 부동산 세율·부동산 중과(§13②·§13①전단)를 쓰는 물건인가 */
export function isRealtyProperty(propertyType: string): boolean {
  return REALTY.has(propertyType);
}

/** 공장 신설·증설 중과(§13①후단) 대상 — 건축물·부속토지와 공장용 차량·기계장비(시행규칙 §7②1호) */
export function isFactorySurchargeObject(propertyType: string): boolean {
  return isRealtyProperty(propertyType) || propertyType === "vehicle" || propertyType === "machinery";
}

export const NON_REALTY_KINDS = [
  "car_passenger", "car_passenger_light", "car_motorcycle_small", "car_other_private", "car_other_private_light", "car_commercial", "vehicle_non_car",
  "machinery_registered", "machinery_dump_mixer", "machinery_unregistered",
  "vessel_registered", "vessel_registered_built", "vessel_small", "vessel_other",
  "aircraft_exempt", "aircraft_general", "aircraft_heavy",
] as const;
export type NonRealtyKind = (typeof NON_REALTY_KINDS)[number];

type KindProperty = "vehicle" | "machinery" | "vessel" | "aircraft";

interface KindSpec {
  property: KindProperty;
  /** 화면 선택지 */
  label: string;
  description?: string;
  /** 표준세율. 등기·등록 대상 선박은 취득원인으로 갈려 함수가 정한다 */
  rate: number | ((acquisitionCause: string) => number);
  /** 지방세법 §124 자동차(등록·신고 차량, 덤프트럭·콘크리트믹서트럭) — 농어촌특별세 비과세 · 지방교육세 없음 */
  isCar?: boolean;
}

const ORIGINAL_CAUSES: ReadonlySet<string> = new Set(["new_construction", "extension", "reconstruction", "reclamation"]);
const isInheritance = (cause: string) => cause === "inheritance" || cause === "inheritance_farmland";

/** §12①1호 가목 — 상속 25 · 상속 외 무상 30 · 원시취득 20.2 · 수입·주문 건조 20.2 · 그 밖 30 (1천분율) */
const registeredVesselRate = (builtOrImported: boolean) => (cause: string) => {
  if (isInheritance(cause)) return 0.025;
  if (cause === "gift" || cause === "donation") return 0.03;
  return builtOrImported || ORIGINAL_CAUSES.has(cause) ? 0.0202 : 0.03;
};

export const NON_REALTY_KIND_SPECS: Record<NonRealtyKind, KindSpec> = {
  car_passenger: { property: "vehicle", label: "비영업용 승용자동차 — 7%", description: "자가용·법인 업무용 승용차(경차 제외)", rate: 0.07, isCar: true },
  car_passenger_light: { property: "vehicle", label: "비영업용 승용자동차 중 경차 — 4%", description: "자동차관리법의 경형자동차. 경차 감면은 계산하지 않습니다", rate: 0.04, isCar: true },
  car_other_private: { property: "vehicle", label: "그 밖의 비영업용 자동차 — 5%", description: "승합차·화물차·특수차와 배기량 125cc 초과(최고정격출력 12kW 초과) 이륜차", rate: 0.05, isCar: true },
  car_other_private_light: { property: "vehicle", label: "그 밖의 비영업용 자동차 중 경차 — 4%", description: "경형 승합차·화물차 등", rate: 0.04, isCar: true },
  car_commercial: { property: "vehicle", label: "영업용 자동차 — 4%", description: "여객·화물자동차 운수사업 면허를 받거나 등록한 자동차(택시·버스·영업용 화물차 등)", rate: 0.04, isCar: true },
  car_motorcycle_small: { property: "vehicle", label: "소형 이륜자동차 — 2%", description: "총 배기량 125cc 이하이거나 최고정격출력 12kW 이하", rate: 0.02, isCar: true },
  vehicle_non_car: { property: "vehicle", label: "자동차가 아닌 차량 — 2%", description: "궤도로 승객·화물을 나르는 기구 등 자동차관리법상 자동차가 아닌 것", rate: 0.02 },
  machinery_registered: { property: "machinery", label: "건설기계관리법 등록대상 — 3%", description: "굴착기·지게차·기중기 등(덤프트럭·콘크리트믹서트럭 제외)", rate: 0.03 },
  machinery_dump_mixer: { property: "machinery", label: "등록된 덤프트럭·콘크리트믹서트럭 — 3%", description: "지방세법상 자동차로 보아 지방교육세·농어촌특별세가 없습니다", rate: 0.03, isCar: true },
  machinery_unregistered: { property: "machinery", label: "건설기계관리법 등록대상이 아닌 기계장비 — 2%", rate: 0.02 },
  vessel_registered: { property: "vessel", label: "등기·등록 대상 선박 — 3%(상속 2.5% · 원시취득 2.02%)", description: "소형선박 제외 · 이미 있는 선박을 사거나 상속·증여받은 경우", rate: registeredVesselRate(false) },
  vessel_registered_built: { property: "vessel", label: "등기·등록 대상 선박을 수입하거나 주문해 건조 — 2.02%", description: "소형선박 제외 · 취득원인이 상속·증여이면 그 원인의 세율(2.5%·3%)로 계산합니다", rate: registeredVesselRate(true) },
  vessel_small: { property: "vessel", label: "소형선박·동력수상레저기구 — 2.02%", description: "선박법의 소형선박과 등록 대상 동력수상레저기구(요트·모터보트 등)", rate: 0.0202 },
  vessel_other: { property: "vessel", label: "그 밖의 선박 — 2%", description: "위 어디에도 해당하지 않는 선박", rate: 0.02 },
  aircraft_general: { property: "aircraft", label: "최대이륙중량 5,700kg 미만 — 2.02%", rate: 0.0202 },
  aircraft_heavy: { property: "aircraft", label: "최대이륙중량 5,700kg 이상 — 2.01%", rate: 0.0201 },
  aircraft_exempt: { property: "aircraft", label: "등록하지 않아도 되는 항공기 — 2%", description: "항공안전법 제7조제1항 단서의 항공기(군·경찰·세관용 등)", rate: 0.02 },
};

const FLAT: Readonly<Record<string, { rate: number; legalBasis: string }>> = {
  mining_right: { rate: 0.02, legalBasis: L.RATE_MINING_FISHING_RIGHT },
  fishing_right: { rate: 0.02, legalBasis: L.RATE_MINING_FISHING_RIGHT },
  membership: { rate: 0.02, legalBasis: L.RATE_MEMBERSHIP },
  standing_tree: { rate: ACQUISITION_CONST.STANDING_TREE_RATE, legalBasis: ACQUISITION.RATE_STANDING_TREE },
};
const KIND_BASIS: Record<KindProperty, string> = {
  vehicle: L.RATE_VEHICLE, machinery: L.RATE_MACHINERY, vessel: L.RATE_VESSEL, aircraft: L.RATE_AIRCRAFT,
};
/** 종류 질문 이름 — 화면 카드 제목·검증 문구 공용 */
export const NON_REALTY_KIND_QUESTION: Readonly<Record<string, string>> = {
  vehicle: "차량 종류", machinery: "기계장비 종류", vessel: "선박 종류", aircraft: "항공기 종류",
};

/** 종류를 골라야 세율이 정해지는 물건인가(간주취득 제외) */
export function nonRealtyKindRequired(p: { propertyType: string; acquisitionCause: string }): boolean {
  return p.propertyType in KIND_BASIS && !p.acquisitionCause.startsWith("deemed_");
}

/** 물건 유형에 맞는 종류인가 — 물건을 바꾼 뒤 남은 선택을 거른다 */
export function matchingNonRealtyKind(propertyType: string, kind: string | undefined): NonRealtyKind | undefined {
  const spec = kind ? (NON_REALTY_KIND_SPECS as Record<string, KindSpec | undefined>)[kind] : undefined;
  return spec?.property === propertyType ? (kind as NonRealtyKind) : undefined;
}

/** 종류 미선택·불일치 — 화면·API·계산이 같이 쓰는 단일 술어 */
export function nonRealtyKindIssue(p: { propertyType: string; acquisitionCause: string; nonRealtyKind?: string }): string | null {
  if (!nonRealtyKindRequired(p) || matchingNonRealtyKind(p.propertyType, p.nonRealtyKind)) return null;
  return `${NON_REALTY_KIND_QUESTION[p.propertyType]}를 선택하세요 — 종류마다 취득세율이 다릅니다(${KIND_BASIS[p.propertyType as KindProperty]}).`;
}

/** §12① 표준세율. 부동산이면 undefined. 종류가 필요한 물건에 종류가 없으면 오류 */
export function nonRealtyStandardRate(
  propertyType: string,
  acquisitionCause: string,
  nonRealtyKind?: string,
): { rate: number; legalBasis: string } | undefined {
  if (isRealtyProperty(propertyType) || acquisitionCause.startsWith("deemed_")) return undefined;
  if (FLAT[propertyType]) return FLAT[propertyType];
  const issue = nonRealtyKindIssue({ propertyType, acquisitionCause, nonRealtyKind });
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, issue);
  const { rate, property } = NON_REALTY_KIND_SPECS[nonRealtyKind as NonRealtyKind];
  return { rate: typeof rate === "number" ? rate : rate(acquisitionCause), legalBasis: KIND_BASIS[property] };
}

/** 「지방세법」 §124 자동차 — 농어촌특별세 비과세(농특세법 §4 10호의2) */
export function isLocalTaxCar(propertyType: string, nonRealtyKind?: string): boolean {
  const kind = matchingNonRealtyKind(propertyType, nonRealtyKind);
  return kind !== undefined && NON_REALTY_KIND_SPECS[kind].isCar === true;
}

/** 지방교육세 납세의무가 있는 물건인가 — §150 1호: 부동산·기계장비(§124 자동차 제외)·항공기·선박 */
export function isEducationTaxObject(propertyType: string, nonRealtyKind?: string): boolean {
  if (isRealtyProperty(propertyType) || propertyType === "aircraft" || propertyType === "vessel") return true;
  return propertyType === "machinery" && !isLocalTaxCar(propertyType, nonRealtyKind);
}

/** 부동산 외 취득의 세율 근거·부가세 범위 고지 */
export function nonRealtyNotices(p: { propertyType: string; acquisitionCause: string; nonRealtyKind?: string }): { warnings: string[]; legalBasis: string[] } {
  const std = nonRealtyStandardRate(p.propertyType, p.acquisitionCause, p.nonRealtyKind);
  if (!std) return { warnings: [], legalBasis: [] };
  const warnings: string[] = [];
  const legalBasis: string[] = [std.legalBasis];
  if (p.propertyType === "vehicle") legalBasis.push(L.VEHICLE_SCOPE);
  const isCar = isLocalTaxCar(p.propertyType, p.nonRealtyKind);
  if (isCar) {
    warnings.push(`지방세법상 자동차의 취득세라 농어촌특별세는 비과세이고(${L.RURAL_EXEMPT_CAR}) 지방교육세는 부과되지 않습니다(${L.EDUCATION_TAX_PAYER}).`);
    legalBasis.push(L.RURAL_EXEMPT_CAR, L.EDUCATION_TAX_PAYER);
    if (p.propertyType === "machinery") legalBasis.push(L.CAR_LIKE_MACHINERY);
  } else if (!isEducationTaxObject(p.propertyType, p.nonRealtyKind)) {
    warnings.push(`지방교육세는 부동산·기계장비·항공기·선박을 취득할 때만 부과되어 이 물건에는 없습니다(${L.EDUCATION_TAX_PAYER}).`);
    legalBasis.push(L.EDUCATION_TAX_PAYER);
  }
  if ((p.propertyType !== "vessel" || p.nonRealtyKind === "vessel_registered_built") && p.propertyType in KIND_BASIS && ORIGINAL_CAUSES.has(p.acquisitionCause)) {
    warnings.push(`차량·기계장비·항공기와 주문을 받아 건조하는 선박은 승계취득한 경우에만 취득세 과세대상입니다(${L.SUCCESSION_ONLY}) — 직접 제작한 것이면 과세 여부가 확인 필요입니다. 새 제품을 산 것이면 취득원인을 「매매」로 고르세요.`);
    legalBasis.push(L.SUCCESSION_ONLY);
  }
  return { warnings, legalBasis };
}

/** 세율 표시 — 소수 첫째 자리로 다 나타나면 그대로(「4.0%」), 2.02%처럼 잘리면 전부 적는다 */
export function ratePercentText(rate: number): string {
  const tenths = rate * 1000;
  return Math.abs(tenths - Math.round(tenths)) < 1e-6 ? `${(rate * 100).toFixed(1)}%` : `${(rate * 100).toFixed(4).replace(/\.?0+$/, "")}%`;
}
