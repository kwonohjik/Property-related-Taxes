/**
 * 국가유공자 대부금(지특법 §29①)·천재지변 피해(§92①⑤) 감면 — 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §3·§7 · D-6·D-7·D-8)
 *
 * 카드 노출은 엔진 판정과 같은 축이다 — §29① 원인은 엔진 `VETERAN_LOAN_CAUSES`를 그대로 쓰고, §92 원인·물건은 엔진 `assessCalamityReduction`
 * (`acquisition-calamity-reduction.ts`)의 상수(건축 3종·유상 3종·상속 2종 / ① 주택·건물 / ⑤ 주택·건물·토지·농지)와 같다(입력 격자 anchor가 엔진과 대조한다).
 * 시점 게이트는 엔진 `acquisition-veteran-calamity-era.ts` 단일 소스 — 구간을 여기서 재정의하지 않는다.
 * 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴). 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 * ④가 body 조립 도중 부를 때는 `acquisitionDate`를 넘겨 폼 body 재조립 순환을 피한다.
 */
import { isOfficetelFirstHomeSelected } from "@/components/calc/acquisition/shared";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import type { FormState } from "@/components/calc/acquisition/shared";
import { round2 } from "@/lib/tax-engine/area-utils";
import { VETERAN_LOAN_CAUSES } from "@/lib/tax-engine/acquisition-veteran-loan-reduction";
import { ACQUISITION_VETERAN_CALAMITY_CONST as C } from "@/lib/tax-engine/legal-codes";
import { calamityDeadline } from "@/lib/tax-engine/acquisition-veteran-calamity-era";
import { resolveCalamityRegime } from "@/lib/tax-engine/acquisition-veteran-calamity-era";
import { resolveVeteranLoanRegime } from "@/lib/tax-engine/acquisition-veteran-calamity-era";
import { veteranLoanReceiptDeadline } from "@/lib/tax-engine/acquisition-veteran-calamity-era";
import { differenceInCalendarDays } from "@/lib/tax-engine/utc-date";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import { isReplacementReductionVisible } from "@/components/calc/acquisition/shared";
import { isRentalReductionVisible } from "@/components/calc/acquisition/shared";
import { isUrbanRedevReductionVisible } from "@/components/calc/acquisition/shared";
import { localReductionNames } from "@/lib/calc/acquisition-local-reduction-fields";
import { businessReductionNames } from "@/lib/calc/acquisition-business-reduction-fields";
import type { CalamityRegime, VeteranLoanRegime } from "@/lib/tax-engine/acquisition-veteran-calamity-era";

const VETERAN_PROPERTIES = ["housing", "land", "land_farmland", "building"];
const CALAMITY_BUILD_CAUSES = ["new_construction", "extension", "reconstruction"];
const CALAMITY_BUY_CAUSES = ["purchase", "auction", "exchange"];
const CALAMITY_BEREAVED_CAUSES = ["inheritance", "inheritance_farmland"];

/** 전용면적 칸이 85㎡ 이하인가 — 엔진 `round2(areaSqm) <= 85`. 미입력·0 이하는 undefined(1호·2호를 가를 수 없다) */
/** §92⑤ 유족 관계 선택지 — 엔진·Zod enum과 같다(⑧은 이 밖의 값을 미선택으로 막는다) */
export const BEREAVED_RELATIONS = ["parent", "spouse", "child", "other"] as const;

export function veteranHousingClause(form: Pick<FormState, "areaSqm">): "ho1" | "ho2" | undefined {
  const a = parseFloat(form.areaSqm);
  if (!(a > 0)) return undefined;
  return round2(a) <= C.HOUSING_MAX_AREA_SQM ? "ho1" : "ho2";
}

export interface VeteranLoanFlags {
  acquisitionDate: string;
  regime: VeteranLoanRegime;
  /** 카드 노출 — 개인 · 대부 목적 원인(구입·신축·개량) · 주택·토지·농지·건물 */
  visible: boolean;
  /** 카드 켬 + 취득일이 판정 범위 안 — 칸·body·⑧의 기준 */
  on: boolean;
  /** 카드는 켜졌으나 취득일이 판정 범위(2011.1.1.~2029.12.31.) 밖 */
  outOfRange: boolean;
  /** 주택이면 전용면적으로 가른 호(미입력이면 undefined) */
  clause: "ho1" | "ho2" | undefined;
  receiptDate: boolean;
  /** 대부금 칸 — 전용 85㎡ 이하 주택(1호)이 아닐 때만 */
  loanAmount: boolean;
}

export function veteranLoanFlags(form: FormState, acquisitionDate?: string): VeteranLoanFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
  const regime = resolveVeteranLoanRegime(date);
  const visible = form.acquiredBy === "individual" && VETERAN_LOAN_CAUSES.includes(form.acquisitionCause) && VETERAN_PROPERTIES.includes(form.propertyType);
  const on = visible && form.isVeteranLoanReduction && !regime.outOfRange;
  const clause = form.propertyType === "housing" ? veteranHousingClause(form) : "ho2";
  return {
    acquisitionDate: date, regime, visible, on,
    outOfRange: visible && form.isVeteranLoanReduction && !!regime.outOfRange,
    clause,
    receiptDate: on,
    loanAmount: on && clause === "ho2",
  };
}

export interface CalamityFlags {
  acquisitionDate: string;
  regime: CalamityRegime;
  /** building: ①(건축·대체취득) / bereaved: ⑤(유족 상속) / undefined: 카드 없음 */
  path: "building" | "bereaved" | undefined;
  visible: boolean;
  /** 카드 켬 + 판정 범위 안(2011.1.1. 이후 · ⑤는 상속개시일 2024.1.1. 이후) — 칸·body·⑧의 기준 */
  on: boolean;
  /** 카드는 켜졌으나 취득일이 판정 범위 밖 */
  outOfRange: boolean;
  /** ① 신축 계열(복구 건축) — 과세표준 전체가 건축물분이라 건축물분 칸이 없다 */
  buildCause: boolean;
  lossDate: boolean;
  floorAreas: boolean;
  /** ① 매매·공매·경매·교환 — 과세표준 중 건축물분 */
  buildingValue: boolean;
  bereaved: boolean;
}

export function calamityFlags(form: FormState, acquisitionDate?: string): CalamityFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
  const regime = resolveCalamityRegime(date);
  const cause = form.acquisitionCause;
  const bereavedCause = CALAMITY_BEREAVED_CAUSES.includes(cause);
  const buildCause = CALAMITY_BUILD_CAUSES.includes(cause);
  const buyCause = CALAMITY_BUY_CAUSES.includes(cause);
  const path: CalamityFlags["path"] = bereavedCause
    ? (form.acquiredBy === "individual" && ["housing", "building", "land", "land_farmland"].includes(form.propertyType) ? "bereaved" : undefined)
    : (buildCause || buyCause) && ["housing", "building"].includes(form.propertyType) ? "building" : undefined;
  const visible = path !== undefined;
  const outOfRange = visible && form.isCalamityReduction && (!!regime.outOfRange || (path === "bereaved" && !regime.bereavedAllowed));
  const on = visible && form.isCalamityReduction && !outOfRange;
  return {
    acquisitionDate: date, regime, path, visible, on, outOfRange, buildCause,
    lossDate: on && path === "building",
    floorAreas: on && path === "building",
    buildingValue: on && path === "building" && buyCause,
    bereaved: on && path === "bereaved",
  };
}

/** 화면이 취득일을 아는가 — 날짜 칸이 비면 엔진은 오늘을 임시 취득일로 쓴다(미리보기는 이때 보이지 않는다) */
const knownAcquisitionDate = (form: FormState): string | null => formAcquisitionDateAnyProperty(form);

const days = (later: string, earlier: string) => differenceInCalendarDays(parseISO(later), parseISO(earlier));

/** §29① 수령일 미리보기 한 줄 — 취득일(위 단계)이 없거나 수령일이 달력에 없으면 undefined */
export function veteranReceiptPreview(form: FormState): string | undefined {
  const acq = knownAcquisitionDate(form);
  const receipt = form.veteranLoanReceiptDate.trim();
  if (!acq || !isRealIsoDate(receipt)) return undefined;
  const regime = resolveVeteranLoanRegime(acq);
  const deadline = veteranLoanReceiptDeadline(acq);
  const n = days(receipt, acq);
  if (receipt > deadline) {
    return regime.within60Days
      ? `기간 밖 — 취득일(${acq}) 후 ${n}일 수령, 60일 이내(${deadline}까지)여야 합니다`
      : `기간 밖 — 2018.12.31. 이전 취득은 취득일(${acq})까지 대부금을 받아야 합니다`;
  }
  if (n < 0) return `취득일 전 수령 — 취득일(${acq})보다 ${-n}일 앞섭니다`;
  if (n === 0) return `취득일(${acq})에 수령`;
  return `취득일 후 ${n}일 수령 — 60일 이내(${deadline}까지)`;
}

/** §92① 멸실일 미리보기 한 줄 — 취득일(위 단계)이 없거나 멸실일이 달력에 없으면 undefined */
export function calamityLossPreview(form: FormState): string | undefined {
  const acq = knownAcquisitionDate(form);
  const loss = form.calamityLossDate.trim();
  if (!acq || !isRealIsoDate(loss)) return undefined;
  const deadline = calamityDeadline(loss);
  if (acq < loss) return `취득일(${acq})이 멸실일 전입니다 — 멸실·파손 뒤에 복구·대체취득해야 합니다`;
  if (acq > deadline) return `기간 밖 — 멸실일부터 ${days(acq, loss)}일, 2년(${deadline}까지)을 넘었습니다`;
  return `멸실일부터 ${days(acq, loss)}일 — 2년 이내(${deadline}까지)`;
}

/** 지금 켜져 있는(카드가 보이는) 다른 감면 이름 — §180 안내 배너용. 표시만 하고 계산에는 쓰지 않는다. §74는 §92와만 큰 1건 경쟁 */
export function otherReductionNames(form: FormState, opts: { withUrbanRedev: boolean }): string[] {
  const names: string[] = [];
  const housingIndividual = form.propertyType === "housing" && form.acquiredBy === "individual";
  if (housingIndividual && form.isFirstHome) names.push("생애최초 주택");
  if (isOfficetelFirstHomeSelected(form)) names.push("생애최초 오피스텔");
  if (housingIndividual && form.isBirthChildcare) names.push("출산·양육");
  if (housingIndividual && form.isJeonseFraudVictim) names.push("전세사기피해자");
  if (isRentalReductionVisible(form) && form.isPrivateRentalReduction) names.push("민간임대사업자");
  if (opts.withUrbanRedev && isUrbanRedevReductionVisible(form) && form.isUrbanRedevReduction) names.push("주거환경개선·재개발(§74)");
  const agri = agriFieldFlags(form);
  if (agri.selfCult) names.push("자경농지");
  if (agri.facility) names.push("농업용 시설");
  if (agri.returnFarmer) names.push("귀농인");
  if (seominFieldFlags(form).on) names.push("서민주택");
  names.push(...localReductionNames(form));
  names.push(...businessReductionNames(form));
  return names;
}

/** 인구감소지역·미분양·농어촌 주택개량·빈집 카드용 — 켜져 있는 다른 감면 이름(자기 자신 제외). §73·§92·§29①도 함께 보인다 */
export function competingReductionNames(form: FormState, self: string): string[] {
  const names = otherReductionNames(form, { withUrbanRedev: true }).filter((n) => n !== self);
  if (isReplacementAlsoOn(form)) names.push("토지수용 대체취득(§73)");
  if (calamityFlags(form).on) names.push("천재지변 피해(§92)");
  if (veteranLoanFlags(form).on) names.push("국가유공자 대부금(§29①)");
  return names;
}

/** §73 대체취득이 함께 켜져 있는가 — §73·§92는 큰 1건(§180 단서) */
export const isReplacementAlsoOn = (form: FormState): boolean => isReplacementReductionVisible(form) && form.isReplacementReduction;
