/**
 * 회원권(시설물이용권) 입력 검사 — ⑧(화면)과 ⑫(API)가 같이 쓰는 단일 leaf.
 *
 * 입력은 **④가 만든 요청 본문**이다. ⑧도 폼을 다시 파싱하지 않고 ④의 결과를 넘기므로 두 지점이 다른 값을 볼 수 없다.
 * 차단 근거: docs/00-pm/stock-facility-membership.plan.md §5(C10·C11·C13~C18).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isFacilityRightShare } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { FACILITY_ACQUISITION_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { FACILITY_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { FACILITY_CARRYOVER_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { FACILITY_DONOR_CAPEX_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isWithinFacilityCarryoverPeriod } from "@/lib/tax-engine/stock-transfer/stock-facility-right-carryover";
import { isCarryoverRelationExcluded } from "@/lib/tax-engine/carryover-donor-death";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { facilityStdPriceUse } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { isPreFacilityRegime } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { facilityStdPriceSourceIssues } from "./stock-facility-std-price-issues";

export interface FacilityRightIssue {
  field: string;
  message: string;
  /** 마법사 단계(입력 위치 = 검증 위치) */
  step: 1 | 2 | 3;
}

/** 회원권 계산이 읽지 않거나 규정이 달라 받지 않는 주식 전용 입력 */
const UNSUPPORTED_KEYS = [
  "acquisitionLots",
  "transferLots",
  "costAllocationMethod",
  "splitAcquisition",
  "capitalAdjustments",
  "familyBusinessInheritance",
  "burdenedGiftValuationAmount",
  "taxedGiftAdjustment",
  "deemedProfit453",
  "rpSaleCounterparty",
  "rpAcqCounterparty",
] as const;

type Relation = "spouse" | "lineal" | "other" | undefined;

/** 배우자·직계존비속에게 증여받아 이월과세 기간 안에 양도했는가(법 §97의2①) — ④의 취득원인 도출과 ⑫가 같이 쓴다 */
export function isFacilityCarryoverCase(f: {
  donorRelation?: string;
  donorDeceased?: boolean;
  giftDate: unknown;
  transferDate: unknown;
}): boolean {
  if (f.donorRelation !== "spouse" && f.donorRelation !== "lineal") return false;
  const giftDate = toOptionalDate(f.giftDate);
  const transferDate = toOptionalDate(f.transferDate);
  if (!giftDate || !transferDate) return false;
  return (
    isWithinFacilityCarryoverPeriod(giftDate, transferDate) &&
    !isCarryoverRelationExcluded(f.donorRelation as Relation, f.donorDeceased, transferDate)
  );
}

export function facilityRightIssues(body: Record<string, unknown>): FacilityRightIssue[] {
  if (!isFacilityRight(body)) return [];
  const out: FacilityRightIssue[] = [];
  const add = (step: 1 | 2 | 3, field: string, message: string) => out.push({ step, field, message });
  const positive = (k: string) => typeof body[k] === "number" && (body[k] as number) > 0;
  const before = (d: Date | undefined, limit: string) => d !== undefined && d < toOptionalDate(limit)!;

  const isShare = isFacilityRightShare(body);
  const cause = body.acquisitionCause;
  const acquisitionDate = toOptionalDate(body.acquisitionDate);
  const transferDate = toOptionalDate(body.transferDate);
  const donorDate = toOptionalDate(body.donorAcquisitionDate);
  const isCarryover = cause === "carryover_gift";

  // ── 1단계: 날짜·취득원인 ──
  const acquisitionDateLabel = cause === "inheritance" ? "상속개시일" : cause === "purchase" ? "취득일" : "증여받은 날";
  if (!acquisitionDate) add(1, "acquisitionDate", `${acquisitionDateLabel}을 입력하세요`);
  if (!transferDate) add(1, "transferDate", "양도일을 입력하세요");
  if (acquisitionDate && transferDate && acquisitionDate > transferDate)
    add(1, "acquisitionDate", `${acquisitionDateLabel}이 양도일보다 늦습니다`);
  if (before(acquisitionDate, FACILITY_ACQUISITION_MIN_DATE))
    add(1, "acquisitionDate", "1985.1.1. 전에 취득한 회원권은 의제취득일 규정(소득세법 시행령 §176의2④)이 따로 있어 계산하지 않습니다");
  if (before(transferDate, FACILITY_TRANSFER_MIN_DATE))
    add(1, "transferDate", "2009.2.4. 전에 양도한 회원권은 당시 기준시가 규정이 달라 계산하지 않습니다");
  if (cause !== "purchase" && cause !== "inheritance" && cause !== "gift" && !isCarryover)
    add(1, "acquisitionCause", "회원권의 취득 원인은 매매·상속·증여 중에서 선택하세요");
  if ((cause === "gift" || isCarryover) && !body.donorRelation)
    add(1, "donorRelation", "증여자와의 관계를 선택하세요 (소득세법 §97의2①)");
  if (
    cause === "gift" &&
    isFacilityCarryoverCase({
      donorRelation: body.donorRelation as string | undefined,
      donorDeceased: body.donorDeceased as boolean | undefined,
      giftDate: body.acquisitionDate,
      transferDate: body.transferDate,
    })
  )
    add(1, "acquisitionCause", "이월과세(소득세법 §97의2①) 대상 증여입니다 — 증여자의 취득 내용을 입력하세요");
  if (isCarryover) {
    if (!donorDate) add(1, "donorAcquisitionDate", "증여자의 취득일을 입력하세요 (소득세법 §97의2①)");
    if (donorDate && acquisitionDate && donorDate > acquisitionDate)
      add(1, "donorAcquisitionDate", "증여자의 취득일이 증여받은 날보다 늦습니다");
    if (before(donorDate, FACILITY_ACQUISITION_MIN_DATE))
      add(1, "donorAcquisitionDate", "증여자가 1985.1.1. 전에 취득한 회원권은 의제취득일 규정이 따로 있어 계산하지 않습니다");
    if (!before(transferDate, FACILITY_TRANSFER_MIN_DATE) && before(transferDate, FACILITY_CARRYOVER_TRANSFER_MIN_DATE))
      add(1, "transferDate", "2017.7.1. 전에 양도한 이월과세 회원권은 세액 비교 규정(소득세법 §97의2②3호)이 없던 때라 계산하지 않습니다");
  }
  for (const key of UNSUPPORTED_KEYS) {
    const v = body[key];
    if (v === undefined || (Array.isArray(v) && v.length === 0)) continue;
    add(1, "otherAssetKind", `회원권 계산에서는 받지 않는 주식 전용 입력입니다 (${key})`);
  }
  if (body.shareCount !== 1) add(1, "shareCount", "회원권은 1건씩 입력하세요");

  // ── 2단계: 가액 ──
  if (body.transferPriceMode !== "actual" || body.transferActualInputMode !== "total")
    add(2, "transferPriceMode", "회원권의 양도가액은 실지거래가액 총액으로 입력하세요 (소득세법 §96①)");
  if (!positive("transferTotalPrice")) add(2, "transferTotalPrice", "양도가액을 입력하세요");

  const mode = body.acquisitionMode;
  // 산식으로 구하는 칸은 직접 입력을 요구하지 않는다 — 대신 산식의 원재료를 검사한다
  const source = body.facilityStdPriceSource as { method?: string } | undefined;
  const stdUse = facilityStdPriceUse(body);
  const requireStd = (key: string, label: string) => {
    if (source && (key !== "facilityStdPriceAtTransfer" || source.method === "sale_price")) return;
    if (positive(key)) return;
    // 2009.2.4. 전 취득분은 고시된 시가표준액이 없고 부칙으로 구한 기준시가를 쓴다
    const holderDate = key === "donorAcquisitionStdPrice" ? donorDate : acquisitionDate;
    if (key !== "facilityStdPriceAtTransfer" && holderDate && isPreFacilityRegime(holderDate))
      add(2, key, `${label} 기준시가를 입력하세요 (${STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009})`);
    else add(2, key, `${label} 시가표준액을 입력하세요 (소득세법 시행령 §165⑧3호)`);
  };
  if (mode !== "actual" && cause !== "purchase")
    add(2, "acquisitionMode", "상속·증여받은 회원권의 취득가액은 상속개시일·증여일 평가액입니다 (소득세법 시행령 §163⑨)");
  else if (mode !== "actual" && isShare)
    add(2, "acquisitionMode", "주주회원권은 실지거래가액으로만 계산합니다");
  if (mode === "actual") {
    if (body.acquisitionActualInputMode !== "total" || !positive("acquisitionTotalPrice"))
      add(2, "acquisitionTotalPrice", cause === "purchase" ? "취득가액을 입력하세요" : `${acquisitionDateLabel} 평가액을 입력하세요`);
  } else {
    requireStd("facilityStdPriceAtAcquisition", "취득 당시");
    if (mode === "estimated") requireStd("facilityStdPriceAtTransfer", "양도 당시");
    else if (!positive("acquisitionMarketSamplePrice"))
      add(2, "acquisitionMarketSamplePrice", "매매사례가액 또는 감정가액을 입력하세요 (소득세법 시행령 §176의2③)");
  }
  if (isCarryover) {
    const donorMethod = body.donorAcquisitionMethod;
    if (donorMethod !== "actual" && isShare)
      add(2, "donorAcquisitionMethod", "주주회원권은 증여자의 실지거래가액으로만 계산합니다");
    if (donorMethod === "actual") {
      if (!positive("donorAcquisitionPrice")) add(2, "donorAcquisitionPrice", "증여자의 취득가액을 입력하세요");
    } else if (donorMethod === "sale_case" || donorMethod === "estimated") {
      requireStd("donorAcquisitionStdPrice", "증여자 취득 당시");
      if (donorMethod === "estimated") requireStd("facilityStdPriceAtTransfer", "양도 당시");
      else if (!positive("donorAcquisitionMarketSamplePrice"))
        add(2, "donorAcquisitionMarketSamplePrice", "증여자 취득 당시 매매사례가액 또는 감정가액을 입력하세요");
    } else add(2, "donorAcquisitionMethod", "증여자 취득가액 산정 방식을 선택하세요");
  }

  if (source && !stdUse) add(2, "facilityStdPriceSource", "시가표준액을 쓰지 않는 취득가액 산정 방식에는 산식 입력을 받지 않습니다");
  if (source && stdUse) for (const i of facilityStdPriceSourceIssues(body, stdUse)) add(2, i.field, i.message);

  // ── 3단계: 필요경비·신고 ──
  if (isCarryover) {
    if (positive("donorCapitalExpenditure") && before(transferDate, FACILITY_DONOR_CAPEX_TRANSFER_MIN_DATE))
      add(3, "donorCapitalExpenditure", "증여자의 자본적지출은 2024.1.1. 이후 양도분부터 필요경비가 됩니다 (소득세법 §97의2①2호)");
    if (positive("giftTaxAmount")) {
      if (!positive("transferredAssetValue"))
        add(3, "transferredAssetValue", "양도한 회원권의 증여 당시 가액을 입력하세요 (소득세법 시행령 §163의2②)");
      if (!positive("giftTaxableValue"))
        add(3, "giftTaxableValue", "증여세 과세가액을 입력하세요 (소득세법 시행령 §163의2②)");
    }
  }
  if (positive("unpaidTax") && !body.paymentDeadline && body.manualLatePaymentPenalty === undefined)
    add(3, "paymentDeadline", "납부지연가산세를 계산하려면 법정납부기한을 입력하세요 (경과일수 기산점입니다).");
  return out;
}
