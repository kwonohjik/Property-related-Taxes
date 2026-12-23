/**
 * ⑩ 일반 주택 §164⑦ 3-시점 환산의 산식 괄호 단서(§164⑧ 준용) — 전기 자료 없이 비율 1로 계산하지 않도록 막는다.
 * 판정은 엔진·화면(⑤⑧)과 같은 `resolveSec164_7Proviso`다. 겸용주택(`mixedUse.preHousingDisclosure`)은 다루지 않는다.
 */
import { z } from "zod";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { phdSplitPathTaken } from "@/lib/tax-engine/housing-excess-split";
import { resolveSec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
import { SEC164_7_PRIOR_REQUIRED_MESSAGE } from "@/lib/tax-engine/sec164-7-proviso";
import { SEC164_7_SEPARATE_DATES_MESSAGE } from "@/lib/tax-engine/sec164-7-proviso";
import type { preHousingDisclosureSchema } from "./transfer-tax-schema-acq-deemed";

interface PhdProvisoData {
  acquisitionCause?: string;
  acquisitionDate: string;
  landAcquisitionDate?: string;
  useEstimatedAcquisition: boolean;
  preHousingDisclosure?: unknown;
  carryoverTaxation?: { donorAcquisitionDate?: string; useEstimatedAcquisition?: boolean } | null;
}

export function refineSec164_7Prior(data: PhdProvisoData, ctx: z.RefinementCtx): void {
  const phd = data.preHousingDisclosure as z.infer<typeof preHousingDisclosureSchema> | null | undefined;
  if (!phd) return;
  // 엔진이 3-시점 환산을 쓰지 않는 요청(실가 모드에 남은 값 등)은 거부하지 않는다
  const carryover = data.acquisitionCause === "carryover_gift" ? data.carryoverTaxation : undefined;
  const used = carryover
    ? carryover.useEstimatedAcquisition === true
    : phdSplitPathTaken(data as unknown as Parameters<typeof phdSplitPathTaken>[0]);
  if (!used) return;

  const acquisitionDate = toOptionalDate(carryover ? carryover.donorAcquisitionDate : data.acquisitionDate);
  const firstDisclosureDate = toOptionalDate(phd.firstDisclosureDate);
  if (!acquisitionDate || !firstDisclosureDate) return;
  const proviso = resolveSec164_7Proviso({
    ...phd,
    sumAtAcq: phd.landPricePerSqmAtAcquisition * phd.landArea + phd.buildingStdPriceAtAcquisition,
    sumAtFirst: phd.landPricePerSqmAtFirstDisclosure * phd.landArea + phd.buildingStdPriceAtFirstDisclosure,
    acquisitionDate,
    firstDisclosureDate,
  });
  if (proviso.kind === "not_applicable") return;
  const separate = !!data.landAcquisitionDate && data.landAcquisitionDate !== data.acquisitionDate;
  if (!separate && proviso.kind === "applied") return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ["preHousingDisclosure", "priorLandPricePerSqm"],
    message: separate ? SEC164_7_SEPARATE_DATES_MESSAGE : SEC164_7_PRIOR_REQUIRED_MESSAGE,
  });
}
