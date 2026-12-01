/**
 * 국세청 「건물 기준시가 계산서」 어댑터 — 엔진 result + 폼 표시 컨텍스트 → 계산서 모델(순수).
 *
 * 설계: docs/02-design/features/building-std-price-nts-report.ui.design.md
 * 양도 = 서식 2벌(양도당시 + 취득당시), 상증 = 1벌. 엔진 산식 무관 — breakdown echo를 칸에 매핑만.
 */
import type {
  BuildingStandardPriceResult,
  BuildingStdPriceBreakdown,
  AncillaryApportionment,
  AncillaryFacilityKind,
  LandParcel,
} from "@/lib/tax-engine/types/building-standard-price.types";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";

/**
 * 면적 합의 float 잡음(10.1 + 20.2 = 30.299999999999997)만 지운다 — 엔진이 면적을 곱하는 정밀도
 * (micro-㎡ 6자리, building-standard-price-helpers.ts `floorAreaProduct`)로 정규화한다.
 * 2자리(`round2`)로 깎으면 소수 3자리 이상 입력에서 행 ⑨(100.125)와 Ⅲ 합계·Ⅱ 연면적(100.13)이
 * 한 서식 안에서 어긋난다(F-40 후속).
 */
function normalizeAreaSum(area: number): number {
  return Math.round(area * 1_000_000) / 1_000_000;
}

/** 부속 종류 한글 라벨 — 계산서 Ⅳ "용도(구분)" 칸 표기용 */
const ANCILLARY_KIND_LABEL: Record<AncillaryFacilityKind, string> = {
  parking: "주차장",
  machine: "기계실",
  boiler: "보일러실",
  shelter: "대피소",
  rooftop: "옥탑",
  other: "공용",
};

/** 계산서 Ⅲ·Ⅳ 한 행(층별) */
export interface NtsReportRow {
  floorLabel: string; // 층별(지상1·지하1 등) — breakdown.label
  basePrice: number; // ⓐ 기준금액
  structureIndex?: number; // ① 구조지수(정수 100기준)
  usageLabel?: string; // 용도/용도(구분) — applyNotes.usage
  usageIndex?: number; // ② 용도지수
  locationIndex?: number; // ⑥ 위치지수
  residualRate: number; // ⑦ 잔가율
  adjustmentItems?: { nos: number[]; rate: number }[]; // ⓧⓨⓩ 조정률(번호)
  pricePerM2?: number; // ⑧ ㎡당 금액
  floorArea?: number; // ⑨ 건물면적
  standardPrice: number; // ⑩ 기준시가
}

/**
 * Ⅱ 구조·구조지수①·내용연수·잔가율⑦ 한 묶음 — 구조가 다른 부분마다 1개(dedup, 첫 등장 순).
 * 작성요령(「기준시가 서식」 p.83) Ⅱ-3 「층별 구조가 틀린 경우에는 층별로 각각을 기재」 ·
 * Ⅱ-7 「구조가 달라 내용연수가 서로 다른 경우에는 각각의 내용연수 및 잔가율을 적용」(F-41).
 */
export interface NtsStructurePart {
  structureLabel?: string;
  structureIndex?: number; // ①
  durableYears?: number; // 내용연수
  residualGroup?: string; // 그룹별(I~IV)
  residualRate?: number; // ⑦
}

/** Ⅱ ③④⑤ 다필지 1행 — ⑤ = floor(③×④) */
export interface NtsLandRow {
  areaM2: number; // ③
  pricePerM2: number; // ④
  landValue: number; // ⑤ 행별
}

/** Ⅰ 구분 ○ 위치 */
export type NtsMarkCell = "transfer" | "acq2001" | "acq2000" | "inheritance" | "gift";

/** 계산서 1벌(시점) */
export interface NtsReportInstance {
  /** Ⅰ ○ 위치 */
  markCell: NtsMarkCell;
  /** Ⅰ 일자 — "2023.1.1" 또는 "2023년"(일자 미입력) 또는 "2001.1.1 건물 기준시가"(취득당시 2001 텍스트) */
  dateLabel: string;
  /** 취득당시 칸 보조 텍스트(작성례 2 양도당시 칸의 "2001.1.1 건물 기준시가") */
  acqNoteLabel?: string;
  /**
   * 배치(일괄) 계산서의 시점 라벨 — "최초공시일 · 주택분" 등.
   * `markCell` 만으로는 취득시와 최초공시일이 **같은 칸(취득당시)** 이라 구별되지 않으므로,
   * 서버 PDF 부제가 이 값을 우선 쓴다. 화면은 자체 `titleOverride` 를 쓴다(단일 출처는 키 파서).
   */
  timepointLabel?: string;
  // Ⅱ 기본현황(건물 공통)
  address?: string;
  /** 구조·①·내용연수·⑦ — 주용도 부분별 dedup. 단일 건물이면 1개 */
  structureParts: NtsStructurePart[];
  usageSummary?: string; // 건물용도 요약
  usageIndexSummary?: string; // ② 용도지수 요약(용도와 같은 순서·dedup, "1.00 · 1.00")
  landAreaM2: number; // ③ (다필지 = Σ③)
  landPricePerM2: number; // ④ (다필지 = 평균지가 — 행별 ④ 는 `landParcels`)
  landValue: number; // ⑤ = floor(③×④) (다필지 = Σ floor(③×④))
  avgLandPrice: number; // ⑤÷③ (다필지 = ⑤÷Σ③)
  /**
   * 다필지(상속·증여) 필지별 ③④⑤ — 있으면 ③④ 는 이 행들이 원천이고 위 스칼라는 합·평균이다.
   * 단일 필지·양도는 undefined(스칼라가 ③④ 그 자체). 렌더러는 이 값의 유무로 행 표기를 가른다.
   */
  landParcels?: NtsLandRow[];
  locationIndex?: number; // ⑥
  totalFloorArea: number; // 건물전체 연면적
  floorsAbove?: number;
  floorsBelow?: number;
  builtYear: number;
  // Ⅲ 주용도
  mainRows: NtsReportRow[];
  mainTotalArea: number;
  mainTotal: number;
  // Ⅳ 부속
  ancillaryRows: NtsReportRow[];
  ancillaryTotalArea: number;
  ancillaryTotal: number;
  /**
   * Ⅴ 안분계산 — **양도 복합**에서만 시점별로 둔다. 주용도지수(Ⅲ·Ⅳ 의 ② 와 같은 값)가 시점마다 달라(작성례 (1) 95 ↔ (2) 90)
   * 취득당시 서식에 양도당시 지수가 찍히면 같은 서식 안에서 모순된다(리뷰 2026-11 F-39). 상증은 모델 공용 1벌을 쓴다.
   */
  apportionment?: AncillaryApportionment;
  // Ⅵ
  buildingTotal: number; // ⑪ = Ⅲ합 + Ⅳ합
  // ※ 2000.12.31 이전 취득(양도 취득당시 instance)
  acqBase?: {
    total2001: number;
    rate?: number;
    converted: number;
    /** ※(4) 취득당시 토지가액 = floor(③ × 취득당시 ㎡당 공시지가). 미입력 시 undefined */
    landValue?: number;
    /** ※합계 = (3) + (4). (4) 가 없으면 undefined */
    total?: number;
  };
}

export interface NtsReportModel {
  instances: NtsReportInstance[];
  /** Ⅴ 안분계산(상증 공용 1벌). 양도 복합은 각 instance 의 `apportionment` — 이 필드는 비운다 */
  apportionment?: AncillaryApportionment;
}

/** 폼에서 추출하는 시점 표시 정보 */
export interface NtsPointContext {
  /** Ⅰ 일자 라벨(YYYY.M.D 또는 "{year}년") */
  dateLabel: string;
  landPricePerM2: number;
  year: number;
  /**
   * ※표 (4) 전용 — **취득당시**(취득일 직전 고시분) ㎡당 개별공시지가.
   * `landPricePerM2` 와 별개다: 취득 ≤2000 경로의 그 값은 위치지수 산정용 **2001.1.1 기준**이다.
   * 계산사례 마. 실측 — 취득 2000.2.1 · 대지 130㎡:
   *   ※(4) 234,000,000 = 130 × 1,800,000(1999.6.30) ↔ Ⅵ⑤ 291,200,000 = 130 × 2,240,000(2001).
   * 미입력이면 undefined 로 남긴다(0 원으로 단정하지 않는다 — 화면·PDF 는 「—」).
   */
  atTimeLandPricePerM2?: number;
}

/** 어댑터 입력 — 엔진 result 외 표시 전용 컨텍스트(소재지·일자·토지·층수) */
export interface NtsReportContext {
  taxType: "transfer" | "inheritance_gift";
  inheritanceGiftKind?: "inheritance" | "gift";
  address?: string;
  builtYear: number;
  floorsAbove?: number;
  floorsBelow?: number;
  /** ③ 부속토지 면적(㎡) — 다필지(`landParcels` 있음)에서는 쓰지 않는다 */
  landAreaM2: number;
  /**
   * 다필지 부속토지(상속·증여, 엔진 `landParcels` 와 같은 필터를 거친 필지) — **있으면**(빈 배열 포함)
   * ③④⑤·평균지가·Ⅵ 토지가액의 단일 원천이다. 화면에서 숨은 단일 필드(`landAreaM2`·시점 공시지가)는
   * 이때 어떤 경우에도 쓰지 않는다(F-17). 양도 모드는 범위 밖(계획서 :150)이라 싣지 않는다.
   */
  landParcels?: LandParcel[];
  /** 상증 1시점 */
  valuation?: NtsPointContext;
  /** 양도 양도시 */
  transfer?: NtsPointContext;
  /** 양도 취득시 */
  acquisition?: NtsPointContext;
}

const isMainRow = (b: BuildingStdPriceBreakdown) => b.ancillaryKind === undefined;

function toRow(b: BuildingStdPriceBreakdown): NtsReportRow {
  const isAnc = b.ancillaryKind !== undefined;
  // 부속 행: 층별 = 위치 층(ancillaryFloorLabel) / 용도 = 종류(귀속 부분). other(단일 합계)는 기존 label 유지.
  const usageLabel = isAnc
    ? b.ancillaryKind === "other"
      ? b.label
      : `${ANCILLARY_KIND_LABEL[b.ancillaryKind!]}(${b.attributedTo ?? ""} 귀속)`
    : b.applyNotes?.usage;
  return {
    floorLabel: isAnc ? (b.ancillaryFloorLabel ?? "") : (b.label ?? ""),
    basePrice: b.basePrice,
    structureIndex: b.structureIndex,
    usageLabel,
    usageIndex: b.usageIndex,
    locationIndex: b.locationIndex,
    residualRate: b.residualRate,
    adjustmentItems: b.adjustmentItems,
    pricePerM2: b.pricePerM2,
    floorArea: b.floorArea,
    // ⑩ = ⑧ × ⑨ — 표 머리 산식대로 **환산 전** 값을 싣는다.
    // 취득 ≤2000 단독 경로의 `standardPrice` 는 산정기준율을 이미 곱한 값이라 그대로 쓰면
    // 같은 행에서 「⑧ × ⑨ ≠ ⑩」이 된다(실측 93,366,000 vs 92,152,242).
    // 복합 경로는 원래 환산 전 값을 싣고 환산은 ※표에서만 하며, 국세청 작성례(2)가 그 규약을
    // 정본으로 고정한다(⑪ 154,960,000 환산 전 / ※(3) 157,439,360 환산 후) ⇒ 단독을 복합에 맞춘다.
    // 세액 경로는 `convertedTotal` 을 쓰므로 **표시 한정**이다(F-27).
    standardPrice:
      b.acqBaseRate !== undefined && b.pricePerM2 !== undefined && b.floorArea !== undefined
        ? multiplyByArea(b.pricePerM2, b.floorArea)
        : b.standardPrice,
  };
}

/** Ⅱ·Ⅲ·Ⅳ·Ⅵ 본문 — breakdown 목록(인터리브) → instance 본문 채움 */
function fillBody(
  breakdowns: BuildingStdPriceBreakdown[],
): Pick<
  NtsReportInstance,
  | "mainRows"
  | "mainTotalArea"
  | "mainTotal"
  | "ancillaryRows"
  | "ancillaryTotalArea"
  | "ancillaryTotal"
  | "buildingTotal"
  | "structureParts"
  | "usageSummary"
  | "usageIndexSummary"
  | "locationIndex"
> {
  const mains = breakdowns.filter(isMainRow);
  const anc = breakdowns.filter((b) => !isMainRow(b));
  const mainRows = mains.map(toRow);
  const ancillaryRows = anc.map(toRow);
  // 면적 합은 float 잡음만 지운다(F-40) — 입력 정밀도는 유지(`normalizeAreaSum`).
  const mainTotalArea = normalizeAreaSum(mains.reduce((s, b) => s + (b.floorArea ?? 0), 0));
  // 합계는 **행 ⑩(toRow 결과)** 을 더한다 — 엔진 원값을 더하면 취득 ≤2000 단독 경로에서
  // 환산 후 값이 되어 「⑪ = Ⅲ·Ⅳ 합계」(작성요령 Ⅵ-1)·「※(1) = ⑪」(※-2)이 깨진다(F-21, 실측
  // 행 93,366,000 ↔ 합계 92,152,242). 환산 후 값은 ※(3) 에만 둔다.
  const mainTotal = mainRows.reduce((s, r) => s + r.standardPrice, 0);
  const ancillaryTotalArea = normalizeAreaSum(anc.reduce((s, b) => s + (b.floorArea ?? 0), 0));
  const ancillaryTotal = ancillaryRows.reduce((s, r) => s + r.standardPrice, 0);
  const head = mains[0];
  const structureParts: NtsStructurePart[] = [];
  const seenStructure = new Set<string>();
  for (const b of mains) {
    const part: NtsStructurePart = {
      structureLabel: b.applyNotes?.structure,
      structureIndex: b.structureIndex,
      durableYears: b.durableYears,
      residualGroup: b.residualGroup,
      residualRate: b.residualRate,
    };
    const key = JSON.stringify(part);
    if (!seenStructure.has(key)) {
      seenStructure.add(key);
      structureParts.push(part);
    }
  }
  // 용도·용도지수를 같은 순서·dedup(용도 라벨 기준)으로 묶어 Ⅱ 칸에 함께 표기.
  const usagePairs: { usage: string; index?: number }[] = [];
  const seenUsage = new Set<string>();
  for (const b of mains) {
    const u = b.applyNotes?.usage;
    if (u && !seenUsage.has(u)) {
      seenUsage.add(u);
      usagePairs.push({ usage: u, index: b.usageIndex });
    }
  }
  return {
    mainRows,
    mainTotalArea,
    mainTotal,
    ancillaryRows,
    ancillaryTotalArea,
    ancillaryTotal,
    buildingTotal: mainTotal + ancillaryTotal,
    structureParts,
    usageSummary: usagePairs.map((p) => p.usage).join(" · ") || undefined,
    usageIndexSummary:
      usagePairs.length > 0
        ? usagePairs.map((p) => (p.index === undefined ? "" : (p.index / 100).toFixed(2))).join(" · ")
        : undefined,
    locationIndex: head?.locationIndex, // 위치지수는 건물 공통
  };
}

/** 단일 breakdown(비복합) → instance 본문(Ⅲ 1행, Ⅳ 없음) */
function fillSingle(bd: BuildingStdPriceBreakdown) {
  return fillBody([bd]);
}

/**
 * 시점별 Ⅴ — 엔진은 양도시점 안분표 1벌만 싣는다(면적·비율·종류별 안분면적은 시점 공통). 행의 주용도지수만
 * 그 시점 breakdown 의 주용도 행(부속 제외) 지수로 바꾼다. 행 수가 어긋나면(일부 부분만 부속 수령) 매핑 불가 — 원본을 그대로 둔다.
 */
function apportionmentAtPoint(
  base: AncillaryApportionment | undefined,
  breakdowns: BuildingStdPriceBreakdown[],
): AncillaryApportionment | undefined {
  if (!base) return undefined;
  const mains = breakdowns.filter((b) => b.ancillaryKind === undefined);
  if (mains.length !== base.rows.length) return base;
  return { ...base, rows: base.rows.map((r, i) => ({ ...r, usageIndex: mains[i].usageIndex ?? r.usageIndex })) };
}

function landValueOf(areaM2: number, pricePerM2: number): number {
  return multiplyByArea(pricePerM2, areaM2);
}

/**
 * ③④⑤·평균지가. `parcels` 가 있으면(상증 다필지) 필지별 행 + Σ⑤ · ⑤÷Σ③ — 단일 필드는 읽지 않는다.
 * 없으면 종전 단일 필지 산식 그대로(양도 포함).
 */
function buildLandFields(ctx: NtsReportContext, pricePerM2: number, parcels?: LandParcel[]) {
  let landAreaM2 = ctx.landAreaM2;
  let landPricePerM2 = pricePerM2;
  let landValue = landValueOf(ctx.landAreaM2, pricePerM2);
  let landParcels: NtsLandRow[] | undefined;
  if (parcels) {
    landParcels = parcels.map((p) => ({
      areaM2: p.areaM2,
      pricePerM2: p.pricePerM2,
      landValue: landValueOf(p.areaM2, p.pricePerM2),
    }));
    landAreaM2 = normalizeAreaSum(parcels.reduce((sum, p) => sum + p.areaM2, 0));
    landValue = landParcels.reduce((sum, r) => sum + r.landValue, 0);
    landPricePerM2 = landAreaM2 > 0 ? Math.floor(landValue / landAreaM2) : 0;
  }
  return {
    address: ctx.address,
    landAreaM2,
    landPricePerM2,
    landValue,
    avgLandPrice: landAreaM2 > 0 ? Math.floor(landValue / landAreaM2) : 0,
    ...(landParcels ? { landParcels } : {}),
    totalFloorArea: 0, // 호출부에서 mainTotalArea로 채움
    floorsAbove: ctx.floorsAbove,
    floorsBelow: ctx.floorsBelow,
    builtYear: ctx.builtYear,
  };
}

/**
 * 엔진 result + 컨텍스트 → 계산서 모델.
 * 상증 = 1벌(valuation 또는 복합). 양도 = 2벌(양도당시·취득당시).
 */
export function buildNtsReportModel(
  ctx: NtsReportContext,
  result: BuildingStandardPriceResult,
): NtsReportModel {
  const instances: NtsReportInstance[] = [];

  if (ctx.taxType === "inheritance_gift") {
    const point = ctx.valuation;
    const price = point?.landPricePerM2 ?? 0;
    const body =
      result.compositeBreakdowns && result.compositeBreakdowns.length > 0
        ? fillBody(result.compositeBreakdowns)
        : result.valuation
          ? fillSingle(result.valuation)
          : undefined;
    if (body) {
      const land = buildLandFields(ctx, price, ctx.landParcels);
      instances.push({
        markCell: ctx.inheritanceGiftKind === "gift" ? "gift" : "inheritance",
        dateLabel: point?.dateLabel ?? "",
        ...land,
        ...body,
        totalFloorArea: normalizeAreaSum(body.mainTotalArea + body.ancillaryTotalArea), // 건물 전체 = 주용도 + 부속
      });
    }
    return { instances, apportionment: result.ancillaryApportionment };
  }

  // 양도 — 양도당시
  // §164⑧ 동일조정기간 양도값은 취득당시 기준시가에서 **파생**돼 ⑧(㎡당 금액)이 없고 양도당시
  // 공시지가 칸도 숨겨진다 — 그대로 그리면 ④⑤ = 0, 총합계에서 토지가액이 빠진 서식이 나온다(F-23).
  // 계획서(building-std-price-nts-report.plan.md §7) 결정 「동일연도 §164⑧ = 본 양식 비대상
  // (기존 결과 카드 유지)」대로 양도당시 벌은 만들지 않는다. 취득당시 벌은 고유 산정값이라 남긴다.
  const tPoint = ctx.transfer;
  const tBody = result.transferComposite
    ? fillBody(result.transferComposite.breakdowns)
    : result.transfer && !result.transfer.sameAdjustmentPeriodDerived
      ? fillSingle(result.transfer)
      : undefined;
  if (tBody && tPoint) {
    const land = buildLandFields(ctx, tPoint.landPricePerM2);
    instances.push({
      markCell: "transfer",
      dateLabel: tPoint.dateLabel,
      ...land,
      ...tBody,
      totalFloorArea: normalizeAreaSum(tBody.mainTotalArea + tBody.ancillaryTotalArea), // 건물 전체 = 주용도 + 부속
      apportionment: result.transferComposite
        ? apportionmentAtPoint(result.ancillaryApportionment, result.transferComposite.breakdowns)
        : undefined,
    });
  }

  // 양도 — 취득당시
  const aPoint = ctx.acquisition;
  const aBody = result.acquisitionComposite
    ? fillBody(result.acquisitionComposite.breakdowns)
    : result.acquisition
      ? fillSingle(result.acquisition)
      : undefined;
  if (aBody && aPoint) {
    const isPre2001 = aPoint.year <= 2000;
    const land = buildLandFields(ctx, aPoint.landPricePerM2);
    instances.push({
      markCell: isPre2001 ? "acq2000" : "acq2001",
      dateLabel: aPoint.dateLabel,
      acqNoteLabel: isPre2001 ? "2001.1.1 건물 기준시가" : undefined,
      ...land,
      ...aBody,
      totalFloorArea: normalizeAreaSum(aBody.mainTotalArea + aBody.ancillaryTotalArea), // 건물 전체 = 주용도 + 부속
      apportionment: result.acquisitionComposite
        ? apportionmentAtPoint(result.ancillaryApportionment, result.acquisitionComposite.breakdowns)
        : undefined,
      acqBase: result.acqBaseConversion
        ? (() => {
            const converted = result.acqBaseConversion.convertedTotal;
            const atTime = aPoint.atTimeLandPricePerM2;
            // ※(4) 는 Ⅵ⑤ 와 **다른 시점**의 토지가액이다(작성요령 ※4) — 같은 산식, 다른 공시지가.
            const landValue =
              atTime !== undefined && atTime > 0 ? landValueOf(ctx.landAreaM2, atTime) : undefined;
            return {
              total2001: result.acqBaseConversion.total2001,
              rate: result.acqBaseConversion.acqBaseRate,
              converted,
              landValue,
              total: landValue === undefined ? undefined : converted + landValue,
            };
          })()
        : undefined,
    });
  }

  // 양도 복합은 시점별 Ⅴ(각 instance) — 공용 1벌은 두지 않는다. 복합이 아니면 안분표 자체가 없다.
  return { instances };
}
