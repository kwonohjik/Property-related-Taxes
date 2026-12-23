/**
 * ⑫ 취득세 입력 Zod — 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 필드
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4 · 컴패니언 — `acquisition-input.ts`가 800줄 정책으로 커져 별도 파일)
 *
 * 엔진 타입 `RegionalHousingReductionInput`과 1:1 미러다(키 누락은 `acquisition-input.ts` 하단 컴파일 타임 가드가 막는다).
 * 필수값 미입력은 엔진이 감면 불성립 + 「…입력 필요」 사유로 처리한다(차단은 화면 ⑧ 몫). 조례율은 법정 범위(0~25%)만 막는다.
 */
import { z } from "zod";

const dateOrEmpty = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 합니다")
  .optional()
  .or(z.literal(""))
  .transform((v) => v || undefined);

const ordinanceRate = z.number().min(0).max(0.25).optional();

export const regionalHousingReductionShape = {
  regionCode: z.string().regex(/^\d{5,10}$/, "시군구 코드 5자리 이상 숫자여야 합니다").optional(),

  isPopDeclineReduction: z.boolean().optional(),
  popDeclineHousehold: z.enum(["no_house", "one_house", "other"]).optional(),
  popDeclineExistingSameSigungu: z.boolean().optional(),
  popDeclineOrdinanceRate: ordinanceRate,

  isUnsoldAptReduction: z.boolean().optional(),
  unsoldAptConfirmed: z.boolean().optional(),
  unsoldAptFirstFromBuilder: z.boolean().optional(),
  unsoldAptOccupiedUnderYear: z.boolean().optional(),
  unsoldAptIsApartment: z.boolean().optional(),
  unsoldAptOrdinanceRate: ordinanceRate,

  isRuralHousingReduction: z.boolean().optional(),
  ruralHousingSelected: z.boolean().optional(),
  ruralHousingResideIntent: z.boolean().optional(),
  ruralHousingExistingArea: z.number().nonnegative().optional(),
  ruralHousingGrossArea: z.number().nonnegative().optional(),
  ruralHousingOvercrowded: z.boolean().optional(),
  ruralHousingResided1Year: z.boolean().optional(),
  ruralHousingResidentAtAcq: z.boolean().optional(),

  isVacantHouseReduction: z.boolean().optional(),
  vacantHouseDemolishDate: dateOrEmpty,
  vacantHouseDemolishDateKind: z.enum(["actual", "registry"]).optional(),
  vacantHouseConfirmed: z.boolean().optional(),
  vacantHouseMultiUnit: z.boolean().optional(),
  vacantHouseAllUnitsVacant: z.boolean().optional(),
  vacantHouseOrdinanceRate: ordinanceRate,
};
