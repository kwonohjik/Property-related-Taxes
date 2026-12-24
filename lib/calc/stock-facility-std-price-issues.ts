/**
 * 회원권 취득 당시 기준시가 산식의 입력 검사 — `facilityRightIssues`(⑧·⑫ 공용)가 부른다.
 * 차단 근거: docs/00-pm/facility-std-price-substitute.plan.md §4.6
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { FACILITY_SUBSTITUTE_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { FACILITY_TRANSFER_MIN_DATE } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { isAddendumMethod } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { isPreFacilityRegime } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { needsManualIndex } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { FACILITY_METHOD_TEXT } from "./stock-facility-std-price-labels";
import type { FacilityStdPriceMethod } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";

/** 지수는 기준년을 100으로 한 값이다 — 이보다 크면 소수점을 빠뜨린 입력으로 본다 */
const MAX_INDEX = 1000;

const FIELD = "facilityStdPriceSource";

export function facilityStdPriceSourceIssues(
  body: Record<string, unknown>,
  use: { subject: "self" | "donor"; needsTransfer: boolean },
): Array<{ field: string; message: string }> {
  const source = body[FIELD] as Record<string, unknown>;
  const out: Array<{ field: string; message: string }> = [];
  const donor = use.subject === "donor";
  const who = donor ? "증여자 취득 당시" : "취득 당시";
  const add = (message: string, key?: string) => out.push({ field: key ? `${FIELD}.${key}` : FIELD, message });
  const num = (k: string) => (typeof source[k] === "number" ? (source[k] as number) : 0);

  const acquisitionDate = toOptionalDate(donor ? body.donorAcquisitionDate : body.acquisitionDate);
  const transferDate = toOptionalDate(body.transferDate);
  if (!acquisitionDate) return out; // 취득일 누락은 1단계가 알린다

  const directKeys = [donor ? "donorAcquisitionStdPrice" : "facilityStdPriceAtAcquisition"];
  if (source.method === "sale_price") directKeys.push("facilityStdPriceAtTransfer");
  if (directKeys.some((k) => body[k] !== undefined))
    add("시가표준액을 직접 입력한 값과 산식 입력이 함께 있습니다. 하나만 보내세요");

  const pre = isPreFacilityRegime(acquisitionDate);
  const method = source.method as FacilityStdPriceMethod | undefined;
  if (!method) {
    add(
      pre
        ? `${who} 기준시가의 산식을 정할 수 있게 골프회원권 여부와 ${who} 국세청장 고시가액이 있는지 선택하세요`
        : `${who} 시가표준액의 산식을 정할 수 있게 양도 당시 시가표준액이 있는지 선택하세요`,
      "method",
    );
    return out;
  }
  if (isAddendumMethod(method) !== pre) {
    add(
      pre
        ? `2009.2.4. 전에 취득한 회원권은 ${STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009}의 산식으로 구합니다`
        : `2009.2.4. 이후 취득한 회원권은 ${STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE}의 산식으로 구합니다`,
      "method",
    );
    return out;
  }
  if (!pre && transferDate && transferDate < toOptionalDate(FACILITY_SUBSTITUTE_TRANSFER_MIN_DATE)!)
    add(
      `${STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE}의 산식은 2009.4.14. 이후 양도분부터 적용합니다 (${STOCK_FACILITY_RIGHT.SUBSTITUTE_ADDENDUM})`,
      "method",
    );

  const label = FACILITY_METHOD_TEXT[method];
  if (num("baseAmount") <= 0) add(label.missing, "baseAmount");

  if (method === "nts_ratio") {
    if (num("ntsAtAcquisition") <= 0) add(`${who} 국세청장이 고시한 가액을 입력하세요`, "ntsAtAcquisition");
    if (num("ntsAt2009") <= 0) add("2009.2.4. 당시 국세청장이 고시한 가액을 입력하세요", "ntsAt2009");
    return out;
  }

  const baseDate = toOptionalDate(source.baseDate);
  if (!baseDate) {
    add(`${label.date}을 입력하세요`, "baseDate");
    return out;
  }
  if (method === "first_notice") {
    if (baseDate <= acquisitionDate)
      add(
        `시가표준액 최초 고시일이 ${donor ? "증여자의 " : ""}취득일보다 늦지 않습니다. ${who} 고시된 시가표준액을 직접 입력하세요`,
        "baseDate",
      );
    if (transferDate && baseDate > transferDate)
      add("시가표준액 최초 고시일이 양도일보다 늦습니다. 양도 당시 시가표준액이 없는 경우로 선택하세요", "baseDate");
  }
  if (method === "sale_price" && baseDate > acquisitionDate)
    add(`분양일이 ${donor ? "증여자의 " : ""}취득일보다 늦습니다`, "baseDate");
  if (method === "non_golf_2009" && baseDate > toOptionalDate(FACILITY_TRANSFER_MIN_DATE)!)
    add("2009.2.4. 당시 시가표준액의 고시일은 2009.2.4. 이전이어야 합니다", "baseDate");
  if (method === "nts_first_notice" && baseDate <= acquisitionDate)
    add(
      `국세청장 최초 고시일이 ${donor ? "증여자의 " : ""}취득일보다 늦지 않습니다. ${who} 국세청장 고시가액이 있는 경우로 선택하세요`,
      "baseDate",
    );

  // ── 지수: 전부 표에서 또는 전부 직접 입력 ──
  const manual = needsManualIndex({ method, baseDate }, { acquisitionDate, transferDate, needsTransfer: use.needsTransfer });
  const keys: Array<[string, string]> = [
    ["manualIndexBase", label.month],
    ["manualIndexAcquisition", donor ? "증여자 취득월" : "취득월"],
  ];
  if (method === "sale_price" && use.needsTransfer) keys.push(["manualIndexTransfer", "양도월"]);
  if (manual) {
    for (const [key, month] of keys) {
      const v = num(key);
      if (v <= 0) add(`${month}의 생산자물가지수를 입력하세요`, key);
      else if (v >= MAX_INDEX) add(`${month}의 생산자물가지수를 확인하세요 — 소수점이 빠지지 않았는지 보세요`, key);
      else if (Math.abs(v * 100 - Math.trunc(v * 100 + 0.5)) > 1e-6) add(`${month}의 생산자물가지수는 소수 둘째 자리까지 입력하세요`, key);
    }
  } else if (["manualIndexBase", "manualIndexAcquisition", "manualIndexTransfer"].some((k) => source[k] !== undefined)) {
    add("필요한 달의 생산자물가지수가 모두 표에 있어 직접 입력한 지수는 받지 않습니다", "manualIndexBase");
  }
  return out;
}
