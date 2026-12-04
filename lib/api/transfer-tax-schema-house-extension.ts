/**
 * ⑫ 보유 중 수평 증축(`houseFootprintExtension`) — 스키마와 교차 검증. ⑧(`lib/calc/house-footprint-extension.ts` `footprintExtensionError`)과 같은 규칙이다:
 * 현재 정착면적·소재지 구분 필수 · 증축 전 정착면적 < 현재 정착면적 · 주택 취득일 ≤ 증축일 ≤ 양도일.
 * 단건·다건 본체가 `addPropertyRefines`에서 부른다.
 */
import { z } from "zod";

export const houseFootprintExtensionSchema = z.object({
  /** 증축 부분 취득일(영 §162①4호 — 사용승인서 교부일, 그 전 사실상 사용·임시사용승인이면 그중 빠른 날) */
  extensionDate: z.string().date(),
  /** 증축 전 건물 정착면적(㎡) */
  preExtensionFootprintArea: z.number().positive(),
});

export function refineHouseFootprintExtension(
  data: {
    houseFootprintExtension?: z.infer<typeof houseFootprintExtensionSchema> | null;
    buildingFootprintArea?: number;
    appurtenantLandZone?: string;
    acquisitionDate: string;
    transferDate: string;
  },
  ctx: z.RefinementCtx,
): void {
  const ext = data.houseFootprintExtension;
  if (!ext) return;
  const issue = (path: string[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  if (data.buildingFootprintArea === undefined) {
    issue(["buildingFootprintArea"], "증축(houseFootprintExtension)이 있으면 현재(증축 후) 건물 정착면적(buildingFootprintArea)이 필요합니다");
  } else if (!(ext.preExtensionFootprintArea < data.buildingFootprintArea)) {
    issue(["houseFootprintExtension", "preExtensionFootprintArea"], "증축 전 정착면적은 현재(증축 후) 정착면적보다 작아야 합니다");
  }
  if (data.appurtenantLandZone === undefined) {
    issue(["appurtenantLandZone"], "증축(houseFootprintExtension)이 있으면 부수토지 소재지 구분(appurtenantLandZone)이 필요합니다");
  }
  if (ext.extensionDate < data.acquisitionDate) {
    issue(["houseFootprintExtension", "extensionDate"], "증축 부분 취득일은 주택 취득일 이후여야 합니다");
  }
  if (ext.extensionDate > data.transferDate) {
    issue(["houseFootprintExtension", "extensionDate"], "증축 부분 취득일은 양도일 이전이어야 합니다");
  }
}

/**
 * ⑫ 겸용주택 주택 부분 증축(`mixedUse.houseExtension` — 2단계 · 계획서 §11). ⑧(`lib/calc/house-footprint-extension.ts` `mixedUseExtensionError`)과 같은 규칙:
 * 증축 전 주택 연면적 < 현재 주택 연면적 · 증축 전 정착면적 ≤ 현재 정착면적(층만 올리면 같다) · 건물 취득일 ≤ 증축일 ≤ 양도일.
 */
export const mixedUseHouseExtensionSchema = z.object({
  extensionDate: z.string().date(),
  /** 증축 전 주택 연면적(㎡) */
  preExtensionResidentialFloorArea: z.number().positive(),
  /** 증축 전 건물 정착면적(㎡) */
  preExtensionFootprintArea: z.number().positive(),
});

export function refineMixedUseHouseExtension(
  data: {
    mixedUse?: {
      houseExtension?: z.infer<typeof mixedUseHouseExtensionSchema> | null;
      residentialFloorArea?: number;
      buildingFootprintArea?: number;
      buildingAcquisitionDate?: string;
    } | null;
    transferDate: string;
  },
  ctx: z.RefinementCtx,
): void {
  const m = data.mixedUse;
  const ext = m?.houseExtension;
  if (!m || !ext) return;
  const issue = (key: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["mixedUse", "houseExtension", key], message });
  if (m.residentialFloorArea !== undefined && !(ext.preExtensionResidentialFloorArea < m.residentialFloorArea)) {
    issue("preExtensionResidentialFloorArea", "증축 전 주택 연면적은 현재(증축 후) 주택 연면적보다 작아야 합니다");
  }
  if (m.buildingFootprintArea !== undefined && ext.preExtensionFootprintArea > m.buildingFootprintArea) {
    issue("preExtensionFootprintArea", "증축 전 정착면적은 현재(증축 후) 정착면적보다 클 수 없습니다");
  }
  if (m.buildingAcquisitionDate !== undefined && ext.extensionDate < m.buildingAcquisitionDate) {
    issue("extensionDate", "증축 부분 취득일은 건물 취득일 이후여야 합니다");
  }
  if (ext.extensionDate > data.transferDate) {
    issue("extensionDate", "증축 부분 취득일은 양도일 이전이어야 합니다");
  }
}
