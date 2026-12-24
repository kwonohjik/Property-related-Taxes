/**
 * 감면(reductions) Zod payload → 엔진 TransferReduction 변환 (⑭ Date 변환)
 *
 * route.ts 800줄 정책 분리 (2026-06-11).
 */

import type { z } from "zod";
import type { reductionSchema } from "@/lib/api/transfer-tax-schema-sub";
import type { TransferReduction } from "@/lib/tax-engine/transfer-tax";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import { toEngineAptDeadlineExtension } from "@/lib/api/transfer-route-multi-house";

type ReductionPayload = z.infer<typeof reductionSchema>;

/** `filedFrom2027` — 신고 단위 값(2027.1.1. 이후 예정 · 확정신고 여부). 조특법 §97의10 부칙 §59② 판정에만 쓴다. */
export function mapReductionsToEngine(
  reductions: ReductionPayload[],
  filedFrom2027?: "yes" | "no" | "unknown",
): TransferReduction[] {
  return reductions.map((r): TransferReduction => {
    if (r.type === "public_expropriation") {
      return { ...r, businessApprovalDate: new Date(r.businessApprovalDate) };
    }
    // §77의2 대토보상 — 사업인정고시일 string → Date 변환 (⑭, optional). 미상 시 undefined 유지
    if (r.type === "replacement_land_comp") {
      return {
        ...r,
        businessApprovalDate: r.businessApprovalDate ? new Date(r.businessApprovalDate) : undefined,
      };
    }
    if (r.type === "public_rental_land") return { ...r, filedFrom2027 };
    if (r.type === "gb_designated_land") {
      return {
        ...r,
        designationDate: new Date(r.designationDate),
        triggerDate: new Date(r.triggerDate),
        releasedDate: r.releasedDate ? new Date(r.releasedDate) : undefined,
      };
    }
    if (r.type === "self_farming") {
      return {
        ...r,
        incorporationDate: r.incorporationDate ? new Date(r.incorporationDate) : undefined,
      };
    }
    // Phase 2 (2026-06-11): 장기임대 §97 시리즈 — string 일자 → Date 변환 (⑭)
    if (
      r.type === "rental_97_main" ||
      r.type === "rental_97_proviso" ||
      r.type === "rental_97_2" ||
      r.type === "rental_97_3" ||
      r.type === "rental_97_4" ||
      r.type === "rental_97_5"
    ) {
      return {
        ...r,
        registrationDate: r.registrationDate ? new Date(r.registrationDate) : undefined,
        rentalStartDate: r.rentalStartDate ? new Date(r.rentalStartDate) : undefined,
        rentHistory: r.rentHistory?.map((h) => ({
          contractDate: new Date(h.contractDate),
          contractType: h.contractType,
          monthlyRent: h.monthlyRent,
          deposit: h.deposit,
        })),
        vacancyPeriods: r.vacancyPeriods?.map((v) => ({
          startDate: new Date(v.startDate),
          endDate: new Date(v.endDate),
        })),
        // 조특령 §97⑤4호 — 5호 미만 기간 (D1-01). §97 본문·단서에만 있는 필드지만
        // 이 분기가 §97 시리즈 6종 공용이라 optional chaining으로 함께 변환한다.
        // ⚠️ `...r` spread만 믿으면 string이 그대로 엔진에 도달해
        //    `differenceInDays`가 조용히 NaN을 낸다(⑭ 침묵 stripping과 같은 층위).
        ...("belowMin5UnitsPeriods" in r && r.belowMin5UnitsPeriods
          ? {
              belowMin5UnitsPeriods: r.belowMin5UnitsPeriods.map((v) => ({
                startDate: new Date(v.startDate),
                endDate: new Date(v.endDate),
              })),
            }
          : {}),
        // §97의5①2호 — 조기 종료 시 10년 판정의 종점 (§97의5 전용 필드 — 다른 5종에는 키가 없다)
        ...("rentalEndDate" in r && r.rentalEndDate
          ? { rentalEndDate: toOptionalDate(r.rentalEndDate) }
          : {}),
        ...("taxRegistrationDate" in r && r.taxRegistrationDate
          ? { taxRegistrationDate: toOptionalDate(r.taxRegistrationDate) }
          : {}),
        // §97의4 — 조특령 §97⑤3호 상속 합산 · 민특법 §6⑤ 자동말소일 (리뷰 R-3·R-4). `...r`만 믿으면 string이 엔진에 도달한다.
        ...("inheritance974" in r && r.inheritance974
          ? {
              inheritance974: {
                inheritanceDate: toDate(r.inheritance974.inheritanceDate, "inheritance974.inheritanceDate"),
                decedentRegistrationDate: toDate(r.inheritance974.decedentRegistrationDate, "inheritance974.decedentRegistrationDate"),
                decedentRentalStartDate: toDate(r.inheritance974.decedentRentalStartDate, "inheritance974.decedentRentalStartDate"),
              },
            }
          : {}),
        // V-13 — §97의5 조특령 §97의5③ → §97⑤3호 상속 합산. `...r`만 믿으면 string이 엔진에 도달한다.
        ...("inheritance975" in r && r.inheritance975
          ? {
              inheritance975: {
                inheritanceDate: toDate(r.inheritance975.inheritanceDate, "inheritance975.inheritanceDate"),
                decedentRegistrationDate: toDate(r.inheritance975.decedentRegistrationDate, "inheritance975.decedentRegistrationDate"),
                decedentRentalStartDate: toDate(r.inheritance975.decedentRentalStartDate, "inheritance975.decedentRentalStartDate"),
              },
            }
          : {}),
        // V-14 — §97의3 조특령 §97의3④ → §97⑤3호 상속 합산. `...r`만 믿으면 string이 엔진에 도달한다.
        ...("inheritance973" in r && r.inheritance973
          ? {
              inheritance973: {
                inheritanceDate: toDate(r.inheritance973.inheritanceDate, "inheritance973.inheritanceDate"),
                decedentRegistrationDate: toDate(r.inheritance973.decedentRegistrationDate, "inheritance973.decedentRegistrationDate"),
                decedentRentalStartDate: toDate(r.inheritance973.decedentRentalStartDate, "inheritance973.decedentRentalStartDate"),
              },
            }
          : {}),
        // 소령 §167의3⑪ 연장 사실 — 날짜 Date 변환 (isApartment974는 boolean이라 `...r`로 온다)
        ...("aptDeadlineExtension974" in r && r.aptDeadlineExtension974
          ? { aptDeadlineExtension974: toEngineAptDeadlineExtension(r.aptDeadlineExtension974) }
          : {}),
        ...("autoCancelledDate974" in r && r.autoCancelledDate974
          ? { autoCancelledDate974: toOptionalDate(r.autoCancelledDate974) }
          : {}),
        ...("voluntaryCancelledDate974" in r && r.voluntaryCancelledDate974
          ? { voluntaryCancelledDate974: toOptionalDate(r.voluntaryCancelledDate974) }
          : {}),
        // PR-C §97의3④ 후단 — 변경 신고일·수리일. `...r`만 믿으면 string이 엔진에 도달해 비교가 조용히 틀린다.
        ...("shortTermConversion" in r && r.shortTermConversion
          ? {
              shortTermConversion: {
                reportedDate: toDate(r.shortTermConversion.reportedDate, "shortTermConversion.reportedDate"),
                acceptedDate: toDate(r.shortTermConversion.acceptedDate, "shortTermConversion.acceptedDate"),
              },
            }
          : {}),
        // 령 §97의5①2호·3호 간주기간 — `...r`만 믿으면 string이 엔진에 도달해 비교가 조용히 틀린다
        ...("deemedRentalPeriods" in r && r.deemedRentalPeriods
          ? {
              deemedRentalPeriods: r.deemedRentalPeriods.map((p) => ({
                reason: p.reason,
                startDate: toDate(p.startDate, "deemedRentalPeriods.startDate"),
                endDate: toDate(p.endDate, "deemedRentalPeriods.endDate"),
              })),
            }
          : {}),
      } as TransferReduction;
    }
    // §99의4 농어촌·고향주택 (2026-06-11): string 일자 → Date 변환 (⑭ — 단건+다건 공용)
    if (r.type === "new_99_4_rural" || r.type === "new_99_4_hometown") {
      return {
        ...r,
        ruralHouseAcquisitionDate: toOptionalDate(r.ruralHouseAcquisitionDate),
      } as TransferReduction;
    }
    // P1 §99 신축주택 (2026-06-11): string 일자 → Date 변환 (⑭)
    // (income-deduction-router는 coerceOptionalDate로 string도 수용하나, 엔진 입력 계약은 Date)
    if (r.type === "new_99") {
      return {
        ...r,
        contractDate99: toOptionalDate(r.contractDate99),
        usageApprovalDate99: toOptionalDate(r.usageApprovalDate99),
      } as TransferReduction;
    }
    // P1 §98의8 준공후미분양 50% (2026-06-11): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98_8") {
      return {
        ...r,
        contractDate988: toOptionalDate(r.contractDate988),
        rentalContractDate988: toOptionalDate(r.rentalContractDate988),
        rentalStartDate988: toOptionalDate(r.rentalStartDate988),
        businessRegistrationDate988: toOptionalDate(r.businessRegistrationDate988),
        rentalRegistrationDate988: toOptionalDate(r.rentalRegistrationDate988),
        rentalVacancyPeriods988: r.rentalVacancyPeriods988?.map((v, i) => ({
          startDate: toDate(v.startDate, `rentalVacancyPeriods988[${i}].startDate`),
          endDate: toDate(v.endDate, `rentalVacancyPeriods988[${i}].endDate`),
        })),
        rentalEndDate988: toOptionalDate(r.rentalEndDate988),
      } as TransferReduction;
    }
    // P5 §98 (2026-06-12): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98") {
      return {
        ...r,
        contractDate98: toOptionalDate(r.contractDate98),
      } as TransferReduction;
    }
    // P4 §98의2·§98의4 (2026-06-12): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98_2") {
      return {
        ...r,
        contractDate982: toOptionalDate(r.contractDate982),
      } as TransferReduction;
    }
    if (r.type === "unsold_98_4") {
      return {
        ...r,
        contractDate984: toOptionalDate(r.contractDate984),
      } as TransferReduction;
    }
    // P3 §98의3·§98의5·§98의6 (2026-06-12): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98_3") {
      return {
        ...r,
        contractDate983: toOptionalDate(r.contractDate983),
        downPaymentCompletedDate983: toOptionalDate(r.downPaymentCompletedDate983),
        constructionStartDate983: toOptionalDate(r.constructionStartDate983),
        usageApprovalDate983: toOptionalDate(r.usageApprovalDate983),
      } as TransferReduction;
    }
    if (r.type === "unsold_98_5") {
      return {
        ...r,
        contractDate985: toOptionalDate(r.contractDate985),
      } as TransferReduction;
    }
    if (r.type === "unsold_98_6") {
      return {
        ...r,
        rentalContractDate986: toOptionalDate(r.rentalContractDate986),
        rentalStartDate986: toOptionalDate(r.rentalStartDate986),
        businessRegistrationDate986: toOptionalDate(r.businessRegistrationDate986),
        rentalRegistrationDate986: toOptionalDate(r.rentalRegistrationDate986),
        rentalVacancyPeriods986: r.rentalVacancyPeriods986?.map((v, i) => ({
          startDate: toDate(v.startDate, `rentalVacancyPeriods986[${i}].startDate`),
          endDate: toDate(v.endDate, `rentalVacancyPeriods986[${i}].endDate`),
        })),
        rentalEndDate986: toOptionalDate(r.rentalEndDate986),
      } as TransferReduction;
    }
    // P2 §98의7 9억↓ 미분양 (2026-06-11): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98_7") {
      return {
        ...r,
        contractDate987: toOptionalDate(r.contractDate987),
      } as TransferReduction;
    }
    // P2 §99의2 신축·미분양·1세대1주택 (2026-06-11): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_99_2") {
      return {
        ...r,
        contractDate992: r.contractDate992 ? new Date(r.contractDate992) : undefined,
        usageApprovalDate992: r.usageApprovalDate992 ? new Date(r.usageApprovalDate992) : undefined,
      } as TransferReduction;
    }
    // §98의9 수도권 밖 준공후미분양 (2026-06-11): string 일자 → Date 변환 (⑭)
    if (r.type === "unsold_98_9") {
      return {
        ...r,
        unsoldHouseAcquisitionDate: toOptionalDate(r.unsoldHouseAcquisitionDate),
      } as TransferReduction;
    }
    // §99의3 (Phase 2): string 일자 → Date 변환 (⑭ 경로 일원화 — F-5).
    // 다른 조문과 달리 엔진 내부(evalNew993)가 coerceOptionalDate로 string도 수용했으나, 일관성을
    // 위해 mapper에서 변환한다. 엔진의 coerceOptionalDate fallback은 비-route 호출자(테스트 등)
    // 방어로 유지(이중 안전 — Date도 그대로 통과).
    if (r.type === "new_99_3") {
      return {
        ...r,
        contractDate993: r.contractDate993 ? new Date(r.contractDate993) : undefined,
        usageApprovalDate993: r.usageApprovalDate993 ? new Date(r.usageApprovalDate993) : undefined,
      } as TransferReduction;
    }
    return r;
  });
}
