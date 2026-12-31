/**
 * ⑫⑭ §154⑧1호 헐고 다시 지은 주택(자가 재건축·원조합원 기존주택)의 사실 — 단건·다건·함께 양도 컴패니언 공용.
 */
import { z } from "zod";
import { toDate, toOptionalDate } from "./date-coerce";

export const selfRebuiltHouseSchema = z.object({
  previousAcquisitionDate: z.string().date(),
  originalMember: z.boolean().optional(), // 원조합원 기존주택 — 공사기간 포함 통산
  demolitionDate: z.string().date().optional(),
  previousResidenceMonths: z.number().int().nonnegative().optional(),
});

/** ⑭ — Date 변환(JSON 경유 문자열이 그대로 가면 날짜 비교가 조용히 거짓이 된다) */
export function toEngineSelfRebuiltHouse(f: z.infer<typeof selfRebuiltHouseSchema> | undefined) {
  return f
    ? {
        previousAcquisitionDate: toDate(f.previousAcquisitionDate, "selfRebuiltHouse.previousAcquisitionDate"),
        originalMember: f.originalMember,
        demolitionDate: toOptionalDate(f.demolitionDate),
        previousResidenceMonths: f.previousResidenceMonths,
      }
    : undefined;
}
