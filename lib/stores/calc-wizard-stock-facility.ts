/**
 * 주식 양도세 폼 — 회원권(시설물이용권 · 소득세법 §94①4호 나목) 슬라이스 (①②③).
 *
 * 양도가액·취득가액·매매사례가액·증여자 값·필요경비는 기존 주식 칸을 같이 쓴다. 여기에는 회원권에만 있는 값만 둔다.
 */
export interface StockFacilityFormSlice {
  /** "" = 회원권이 아님. `marketType: "other_asset"`일 때만 의미가 있다 */
  otherAssetKind: "" | "facility_right" | "facility_right_share";
  /** 취득 당시 시가표준액(원) */
  facilityStdPriceAtAcquisition: string;
  /** 양도 당시 시가표준액(원) */
  facilityStdPriceAtTransfer: string;
  /** 추계 취득가액의 종류 — 계산은 매매사례가액과 같다 */
  facilityEstimateBasis: "sale_case" | "appraisal";

  // ── 취득 당시 기준시가를 산식으로 구할 때 ──
  // 금액·날짜를 산식마다 따로 둔다. 한 칸을 나눠 쓰면 취득일을 바꿨을 때 다른 뜻의 금액으로 조용히 읽힌다.
  /** 취득 당시 시가표준액을 정하는 방법 */
  facilityStdPriceMode: "direct" | "formula";
  /** 양도 당시 시가표준액이 있는가 (2009.2.4. 이후 취득) */
  facilityHasTransferStd: YesNo;
  /** 골프회원권인가 (2009.2.4. 전 취득) */
  facilityIsGolf: YesNo;
  /** 취득 당시 국세청장이 고시한 가액이 있는가 (2009.2.4. 전 취득한 골프회원권) */
  facilityHasNtsAtAcquisition: YesNo;
  /** 소칙 §81③1호 */
  facilityFirstNoticePrice: string;
  facilityFirstNoticeDate: string;
  /** 소칙 §81③2호 */
  facilitySalePrice: string;
  facilitySaleDate: string;
  /** 영 부칙 §22①② — 2009.2.4. 당시 시가표준액과 그 고시일(②만) */
  facilityStd2009Price: string;
  facilityStd2009NoticeDate: string;
  /** 영 부칙 §22① */
  facilityNtsAtAcquisition: string;
  facilityNtsAt2009: string;
  /** 영 부칙 §22③ */
  facilityNtsFirstNoticePrice: string;
  facilityNtsFirstNoticeDate: string;
  /** 지수 표에 없는 달이 있을 때 직접 넣는 생산자물가지수 */
  facilityIndexBase: string;
  facilityIndexAcquisition: string;
  facilityIndexTransfer: string;
}

type YesNo = "" | "yes" | "no";

/** 산식 입력 중 문자열을 그대로 복원하는 칸 */
const FORMULA_TEXT_KEYS = [
  "facilityFirstNoticePrice",
  "facilityFirstNoticeDate",
  "facilitySalePrice",
  "facilitySaleDate",
  "facilityStd2009Price",
  "facilityStd2009NoticeDate",
  "facilityNtsAtAcquisition",
  "facilityNtsAt2009",
  "facilityNtsFirstNoticePrice",
  "facilityNtsFirstNoticeDate",
  "facilityIndexBase",
  "facilityIndexAcquisition",
  "facilityIndexTransfer",
] as const satisfies ReadonlyArray<keyof StockFacilityFormSlice>;

type FormulaText = Pick<StockFacilityFormSlice, (typeof FORMULA_TEXT_KEYS)[number]>;

function formulaText(read: (key: string) => string): FormulaText {
  return Object.fromEntries(FORMULA_TEXT_KEYS.map((k) => [k, read(k)])) as unknown as FormulaText;
}

export function createInitialStockFacilitySlice(): StockFacilityFormSlice {
  return {
    otherAssetKind: "",
    facilityStdPriceAtAcquisition: "",
    facilityStdPriceAtTransfer: "",
    facilityEstimateBasis: "sale_case",
    facilityStdPriceMode: "direct",
    facilityHasTransferStd: "",
    facilityIsGolf: "",
    facilityHasNtsAtAcquisition: "",
    ...formulaText(() => ""),
  };
}

/** 저장된 폼 복원 — 회원권 이전 이력에는 키가 없으므로 기본값("" = 주식)으로 채운다 */
export function normalizeStockFacilitySlice(raw: Record<string, unknown>): StockFacilityFormSlice {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const yesNo = (v: unknown): YesNo => (v === "yes" || v === "no" ? v : "");
  const kind = raw.otherAssetKind;
  return {
    otherAssetKind:
      raw.marketType === "other_asset" && (kind === "facility_right" || kind === "facility_right_share") ? kind : "",
    facilityStdPriceAtAcquisition: str(raw.facilityStdPriceAtAcquisition),
    facilityStdPriceAtTransfer: str(raw.facilityStdPriceAtTransfer),
    facilityEstimateBasis: raw.facilityEstimateBasis === "appraisal" ? "appraisal" : "sale_case",
    // 산식이 생기기 전 이력은 모두 직접 입력이다
    facilityStdPriceMode: raw.facilityStdPriceMode === "formula" ? "formula" : "direct",
    facilityHasTransferStd: yesNo(raw.facilityHasTransferStd),
    facilityIsGolf: yesNo(raw.facilityIsGolf),
    facilityHasNtsAtAcquisition: yesNo(raw.facilityHasNtsAtAcquisition),
    ...formulaText((k) => str(raw[k])),
  };
}
