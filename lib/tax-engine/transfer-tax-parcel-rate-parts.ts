/**
 * 다필지 자산의 **필지별 세율 파트** — 취득일이 다른 필지는 필지마다 자기 취득일로 세율을 정한다(사용자 결정 2026-12-24).
 *
 * 「소득세법」 §104②의 보유기간은 「해당 자산의 취득일부터 양도일까지」이고, 필지마다 취득일이 다르면 §104①2·3호(단기)·8호(비사업용)와
 * 부칙 제9270호 §14①(2009.3.16.~2012.12.31. 취득 중과 배제)의 결과가 필지마다 다르다. 종전에는 가장 이른 취득일 하나로 전체 세율을 정해,
 * 6개월 보유 필지에도 기본세율이 붙었다(60㎡ 2025-08 취득 + 40㎡ 2010 취득 · 5억 양도: 113,860,000 → 142,510,000).
 *
 * ⚠️ 확인 필요 — 한 자산으로 신고한 여러 필지를 각각의 자산으로 본다고 정면으로 답한 양도소득세 해석례는 찾지 못했다(2026-12-24 조회).
 *   가까운 것은 법인46012-2439(자산재평가법 — 취득시기가 다른 토지가 합병되면 개별필지로 나눠 세율을 구분 적용)이다.
 *
 * 세율 판정이 같은 필지는 한 파트로 묶는다 — 모든 필지의 판정이 자산 취득일 기준과 같으면 파트를 만들지 않는다(종전 자산 단위 계산 그대로).
 */
import { rateHoldingBasis } from "./rate-holding-months";
import { isCrisisAcqExempt } from "./legal-codes/surcharge-transition";
import { resolveShortTermRate } from "./data/short-term-rate-history";
import { parcelExpropriationEligibility } from "./public-expropriation-reduction";
import type { ParcelResult } from "./multi-parcel-transfer";
import type { TransferTaxInput } from "./types/transfer.types";

export interface ParcelRatePart {
  kind: "land" | "non_business_land";
  /** 표시 이름이자 파트 식별자 — 「필지 1·3」 · 한 필지 중 일부만 비사업용이면 「필지 1 비사업용분」 */
  label: ParcelPartLabel;
  /** 세율 기산일 — 묶인 필지 중 가장 이른 실효 취득일(판정이 같으므로 어느 필지를 써도 세율이 같다) */
  basisDate: Date;
  /** 양도소득금액(양도차익 − 장기보유특별공제) — 차손이면 음수 */
  income: number;
  /** 이 파트에 든 필지 번호(1부터) */
  parcelNos: number[];
  /** 조특법 §77 수용 감면의 취득 시기 요건 충족 여부 — 필지마다 갈린 자산에만 있다. 이때는 필지를 하나씩 파트로 둔다(차손 통산이 감면소득을 바꾼다). */
  expropriationEligible?: boolean;
}

export type ParcelPartLabel = `필지 ${string}`;

/** 세율 보유기간이 필지 취득일로 정해지지 않는 자산 — 자산 단위 계산을 그대로 둔다. */
const rateIgnoresParcelDate = (input: TransferTaxInput): boolean =>
  input.isUnregistered ||
  input.manualHoldingPeriodOverride !== undefined ||
  input.primaryContextForCompanionRate !== undefined ||
  input.landNature === "appurtenant_to_housing" ||
  input.forceFlatRate20 === true ||
  input.suppressShortTermRate === true ||
  input.transferType === "burdened_gift";

/** 필지 취득일을 넣은 세율 판정 입력 — §104② 단서(상속 = 피상속인 취득일)는 하류 `rateHoldingBasis`가 그대로 적용한다. */
export const parcelRateInput = (input: TransferTaxInput, acquisitionDate: Date): TransferTaxInput =>
  ({ ...input, acquisitionDate, landAcquisitionDate: undefined });

interface RateProfile {
  /** 보유 1년 미만 · 1년 이상 2년 미만 · 2년 이상 */
  band: "under12" | "under24" | "long";
  months: number;
  /** 부칙 제9270호 §14① 취득 구간 — 비사업용 파트에만 뜻이 있다 */
  crisis: boolean;
}

function rateProfileOf(input: TransferTaxInput): RateProfile {
  const { months } = rateHoldingBasis(input);
  return { band: months < 12 ? "under12" : months < 24 ? "under24" : "long", months, crisis: isCrisisAcqExempt(input.acquisitionDate) };
}

const profileKey = (kind: ParcelRatePart["kind"], p: RateProfile) => (kind === "land" ? p.band : `${p.band}|${p.crisis}`);

/** 필지마다 세율 판정이 갈리는가 — 갈리지 않아도 수용 감면 요건만 갈려 파트를 만들 수 있다(그때 세율 문구는 싣지 않는다). */
export function parcelRatesDiffer(parcels: readonly ParcelResult[], input: TransferTaxInput): boolean {
  if (rateIgnoresParcelDate(input)) return false;
  const keyOf = (i: TransferTaxInput) => profileKey(i.isNonBusinessLand ? "non_business_land" : "land", rateProfileOf(i));
  return parcels.some((p) => keyOf(parcelRateInput(input, p.effectiveAcquisitionDate)) !== keyOf(input));
}

/**
 * 필지별 세율 파트. 모든 필지의 세율 판정이 자산 취득일 기준과 같으면 `undefined` — 자산 단위 계산을 유지한다.
 * 조특법 §77 수용 감면의 취득 시기 요건이 필지마다 갈리면 세율이 같아도 만든다(사용자 결정 2026-12-25).
 */
export function buildParcelRateParts(parcels: readonly ParcelResult[], input: TransferTaxInput): ParcelRatePart[] | undefined {
  const isEligible = parcelExpropriationEligibility(input);
  const eligibility = isEligible && parcels.map((p) => isEligible(p.effectiveAcquisitionDate));
  const splitsReduction = eligibility !== undefined && eligibility.includes(true) && eligibility.includes(false);
  if (!splitsReduction && !parcelRatesDiffer(parcels, input)) return undefined;
  const groups = new Map<string, { kind: ParcelRatePart["kind"]; suffix: string; nos: number[]; basisDate: Date; income: number; eligible?: boolean }>();
  parcels.forEach((p, i) => {
    const profile = rateProfileOf(parcelRateInput(input, p.effectiveAcquisitionDate));
    const units: { kind: ParcelRatePart["kind"]; suffix: string; income: number }[] =
      input.isNonBusinessLand && p.nblPartIncome
        ? [
            { kind: "non_business_land", suffix: " 비사업용분", income: p.nblPartIncome.nonBusiness },
            { kind: "land", suffix: " 그 밖의 부분", income: p.nblPartIncome.business },
          ]
        : [{ kind: input.isNonBusinessLand ? "non_business_land" : "land", suffix: "", income: p.transferIncome }];
    for (const u of units) {
      const key = splitsReduction ? `parcel${i}` : profileKey(u.kind, profile);
      const g = groups.get(`${u.kind}|${key}`);
      if (!g) groups.set(`${u.kind}|${key}`, { ...u, nos: [i + 1], basisDate: p.effectiveAcquisitionDate, ...(splitsReduction ? { eligible: eligibility[i] } : {}) });
      else {
        g.nos.push(i + 1);
        g.income += u.income;
        if (p.effectiveAcquisitionDate < g.basisDate) g.basisDate = p.effectiveAcquisitionDate;
      }
    }
  });
  return [...groups.values()].map((g) => ({
    kind: g.kind,
    label: `필지 ${g.nos.join("·")}${g.suffix}`,
    basisDate: g.basisDate,
    income: g.income,
    parcelNos: g.nos,
    ...(g.eligible === undefined ? {} : { expropriationEligible: g.eligible }),
  }));
}

/** 필지 카드의 「적용 세율」 문구 — 필지별 세율 파트가 있을 때만 싣는다(세액 무영향). */
export function parcelRateBasisText(parcel: ParcelResult, input: TransferTaxInput): string {
  const p = rateProfileOf(parcelRateInput(input, parcel.effectiveAcquisitionDate));
  const held = p.band === "under12" ? "보유 1년 미만" : p.band === "under24" ? "보유 1년 이상 2년 미만" : "보유 2년 이상";
  const shortRate = p.band === "long" ? null : resolveShortTermRate(input.transferDate, p.months, "other").rate;
  const short = shortRate === null ? undefined : `${Math.round(shortRate * 100)}%`;
  if (!input.isNonBusinessLand) return `${held} — ${short ?? "기본세율"}`;
  const nbl = p.crisis ? "기본세율(2009.3.16.~2012.12.31. 취득 — 비사업용 토지 중과 배제)" : "비사업용 토지 세율";
  const nblText = short ? `${nbl}과 ${short} 중 큰 세액` : nbl;
  return parcel.nblPartIncome ? `${held} — 비사업용분 ${nblText} · 그 밖의 부분 ${short ?? "기본세율"}` : `${held} — ${nblText}`;
}
