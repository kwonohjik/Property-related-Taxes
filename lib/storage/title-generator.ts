import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import type { LocalTaxType } from "./types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { DEEMED_TYPE_META } from "@/lib/calc/gift-deemed-type-meta";
import type { DeemedGiftType } from "@/lib/tax-engine/gift-deemed/types";
import {
  extractForeignRepresentative,
  foreignPlace,
  type ForeignRepresentative,
} from "./foreign-history";

/**
 * 세목 배지·제목 접두어 — **이력 화면과 같은 문자열을 쓴다**(`HistoryClient`가 이것을 편다).
 * `Record<LocalTaxType, …>`이라 세목을 더하면 `tsc`가 여기서 막는다 — union 전체에서
 * 컴파일 타임 그물이 걸리는 **유일한 지점**이다.
 */
export const TAX_LABEL: Record<LocalTaxType, string> = {
  transfer: "양도소득세",
  acquisition: "취득세",
  inheritance: "상속세",
  gift: "증여세",
  property: "재산세",
  comprehensive_property: "종합부동산세",
  stock_transfer: "주식 양도세",
  stock_valuation: "주식 평가",
  one_house_exemption: "1세대1주택 판정",
  gift_deemed: "증여이익",
  non_business_land_judgment: "비사업용 토지 판정",
};

export function formatDate(dateStr: string | undefined | null): string | null {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    // 날짜만 있는 문자열(`YYYY-MM-DD`)은 UTC 자정이라 UTC 달력으로 읽고, 저장 시각 같은 타임스탬프는 사용자의 로컬 날짜로 읽는다
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
    const y = dateOnly ? d.getUTCFullYear() : d.getFullYear();
    const m = String((dateOnly ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, "0");
    const day = String(dateOnly ? d.getUTCDate() : d.getDate()).padStart(2, "0");
    return `${y}.${m}.${day}`;
  } catch {
    return null;
  }
}

/**
 * 집합건물 세대(동·호)를 주소에 접미한다 — **같은 지번의 두 세대를 가르는 유일한 축**이다.
 *
 * 이것이 없으면 `101동 501호`와 `102동 1201호`가 같은 `businessKey`를 갖고 서로를 덮어썼다
 * (계획서 §1-2 실측). 동·호가 없으면(토지·단독건물) 주소를 그대로 돌려준다.
 *
 * 필드명이 세목별로 다르다 — 양도 `addressDong/addressHo` · 취득·재산 `dong/ho`.
 * 기존 `road ?? addressRoad` 패턴과 같은 방식으로 흡수한다.
 *
 * 동·호가 **둘 다** 비면 상세주소(`addressDetail`)를 붙인다 — 동·호 목록이 없는 상가 등은 호수를 적을 곳이 그 칸뿐이라,
 * 보지 않으면 「1층 12호」를 「1층 13호」가 덮어썼다. 동·호를 고르면 상세주소에도 같은 값이 들어가므로 그때는 붙이지 않는다.
 * 적은 글자 그대로 비교한다(공백만 정리 — 호수만 뽑으면 「지하 1층 12호」와 「1층 12호」가 합쳐진다).
 */
function withUnit(addr: string, src: Record<string, unknown>): string {
  const dong = ((src.addressDong ?? src.dong) as string | undefined)?.trim();
  const rawHo = ((src.addressHo ?? src.ho) as string | undefined)?.trim();
  // AddressSearch의 동은 "201동"처럼 접미가 붙어 오고 호는 "3204"로 온다 — 제목 가독성만 맞춘다
  const ho = rawHo ? (rawHo.endsWith("호") ? rawHo : `${rawHo}호`) : "";
  if (!dong && !ho) {
    const detail = (src.addressDetail as string | undefined)?.trim().replace(/\s+/g, " ");
    return detail ? `${addr} ${detail}` : addr;
  }
  return [addr, dong, ho].filter(Boolean).join(" ");
}

/** 한 소스(자산 또는 top-level 폼)에서 주소 + 세대를 뽑는다. 주소가 없으면 null. */
function pickAddress(src: Record<string, unknown>): string | null {
  const road = (src.road ?? src.addressRoad) as string | undefined;
  const jibun = (src.jibun ?? src.addressJibun) as string | undefined;
  const addr = road?.trim() || jibun?.trim();
  return addr ? withUnit(addr, src) : null;
}

export function extractAddress(input: Record<string, unknown>): string | null {
  // 양도세: input.assets[0].addressRoad or addressJibun
  const assets = input.assets as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(assets) && assets.length > 0) {
    const addr = pickAddress(assets[0]);
    if (addr) return addr;
  }
  // [S3] 다건 직접입력(MultiTransferFormData): properties[0].form.assets[0]
  const properties = input.properties as
    | Array<{ form?: { assets?: Array<Record<string, unknown>> } }>
    | undefined;
  if (Array.isArray(properties) && properties.length > 0) {
    const firstAsset = properties[0]?.form?.assets?.[0];
    if (firstAsset) {
      const addr = pickAddress(firstAsset);
      if (addr) return addr;
    }
  }
  // 취득세·재산세 등 단일 구조 — road/jibun 또는 addressRoad/addressJibun 모두 인식
  return pickAddress(input);
}

export function extractTransferDate(input: Record<string, unknown>): string | null {
  // transferDate는 TransferFormData top-level 필드
  const direct = formatDate(input.transferDate as string | undefined);
  if (direct) return direct;
  // [S3] 다건 직접입력: properties[0].form.transferDate (top-level transferDate 부재)
  const properties = input.properties as Array<{ form?: { transferDate?: string } }> | undefined;
  if (Array.isArray(properties) && properties.length > 0) {
    return formatDate(properties[0]?.form?.transferDate);
  }
  return null;
}

/**
 * 주식 양도세 — 이력 1건의 **대표 종목**.
 *
 * 다종목 합산 이력은 `{ __multiStock: true, items: [...] }`로 저장된다(계획서 §4.1). 종목명·
 * 양도일·businessKey·제목이 **모두 이 한 곳을 거쳐** 대표를 고르므로, 축이 하나로 유지된다.
 *
 * 대표는 **items[0]**이다 — 이력 합산으로 편입되면 양도일 오름차순의 첫 종목이고(§103②의
 * 「먼저 양도한 자산부터」와 같은 순서), 마법사에서 직접 확정했다면 첫 확정 종목이다.
 * 종목을 뒤에 추가해도 대표가 바뀌지 않아 **같은 신고서가 같은 record를 갱신**한다.
 */
function stockRepresentative(inputData: Record<string, unknown>): Record<string, unknown> {
  if (inputData.__multiStock !== true) return inputData;
  const items = inputData.items as Array<Record<string, unknown>> | undefined;
  return Array.isArray(items) && items.length > 0 ? items[0] : inputData;
}

/**
 * 주식 양도세 — 다종목 합산 이력의 **종목 수**. 단건이면 null.
 * 제목의 「외 N건」이 이 값을 쓴다 — 단건과 다종목을 라벨만으로 가르기 위함이다.
 */
export function extractStockItemCount(inputData: Record<string, unknown>): number | null {
  if (inputData.__multiStock !== true) return null;
  const items = inputData.items as unknown[] | undefined;
  return Array.isArray(items) && items.length > 0 ? items.length : null;
}

/**
 * 주식 양도세 — 종목명 추출.
 * securityName (StockTransferFormData 메타 필드) 사용.
 */
export function extractStockSecurityName(inputData: Record<string, unknown>): string | null {
  const name = stockRepresentative(inputData).securityName as string | undefined;
  return name?.trim() || null;
}

/**
 * 주식 양도세 — 대표 양도일 추출.
 * 규칙: transferLots 배열이 비어있지 않으면 마지막 요소의 transferDate,
 *       아니면 top-level transferDate.
 */
export function extractStockTransferDate(inputData: Record<string, unknown>): string | null {
  const src = stockRepresentative(inputData);
  const lots = src.transferLots as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(lots) && lots.length > 0) {
    const last = lots[lots.length - 1];
    return formatDate(last.transferDate as string | undefined);
  }
  return formatDate(src.transferDate as string | undefined);
}

/**
 * 국외전출세 — 대표 종목의 **출국일**. 국외전출세가 아니거나 출국일이 비면 null.
 *
 * 국외전출세 폼의 기준일은 `transferDate`(양도일)가 아니라 `etDepartureDate`다 — 양도일만 읽으면
 * 같은 사례명·다른 출국일이 같은 businessKey가 되어 서로를 덮어쓴다(14지점 점검 F4).
 * 키·제목이 모두 이 한 곳을 거친다.
 */
export function extractExitTaxDepartureDate(inputData: Record<string, unknown>): string | null {
  const src = stockRepresentative(inputData);
  if (src.marketType !== "exit_tax") return null;
  return formatDate(src.etDepartureDate as string | undefined);
}

/**
 * 주식 평가 도구 — 대표 종목(평가대상회사)명 추출.
 * inputData.stockItems[0]에서 상장 companyName → 비상장 V2 corpName → name 순.
 * V2는 활성 모드일 때만 본다 — 간편평가로 돌아간 종목에 남은 V2 법인명을 쓰지 않는다 (U-05).
 */
export function extractStockValuationName(inputData: Record<string, unknown>): string | null {
  const items = inputData.stockItems as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(items) || items.length === 0) return null;
  const first = items[0];
  const companyName = (first.companyName as string | undefined)?.trim();
  const name = (first.name as string | undefined)?.trim();
  const v2 = resolveActiveUnlistedValuation(first as unknown as EstateItem).unlistedStockValuationV2;
  const corp = v2?.corpName?.trim();
  return companyName || corp || name || null;
}

/**
 * 국외자산 부동산 양도세 제목 — `양도소득세 (국외 부동산) — 미국 {소재지} 외 1건 (양도 2026.07.10)`.
 * 대표는 첫 국외 자산이다(`foreign-history.ts`). 소재지가 비면 국가만, 둘 다 비면 양도일만 싣는다.
 */
function foreignTitle(label: string, rep: ForeignRepresentative): string {
  const base = `${label} (국외 부동산)`;
  const place = foreignPlace(rep) ?? rep.country;
  const name = place && rep.assetCount > 1 ? `${place} 외 ${rep.assetCount - 1}건` : place;
  const date = formatDate(rep.transferDate);
  if (name && date) return `${base} — ${name} (양도 ${date})`;
  if (name) return `${base} — ${name}`;
  if (date) return `${base} — 양도 ${date}`;
  return base;
}

/**
 * 세목·입력값 기반 계산 이력 title 자동 생성.
 * 주소·날짜가 입력된 경우 포함하여 식별력을 높임.
 * 미입력 필드는 기본 레이블만 사용.
 */
export function generateTitle(
  taxType: LocalTaxType,
  inputData: Record<string, unknown>,
  createdAt: string
): string {
  const label = TAX_LABEL[taxType];
  const address = extractAddress(inputData);

  if (taxType === "transfer") {
    // 국외는 국내 자리(assets[0]·top-level transferDate)를 읽지 않는다 — 숨은 국내 입력이 제목에 새면 안 된다
    const foreign = extractForeignRepresentative(inputData);
    if (foreign) return foreignTitle(label, foreign);
    const date = extractTransferDate(inputData);
    // 다건(multi)은 저장 taxType이 "transfer"라 라벨만으로는 단건과 구분 불가 → "(다건)" 병기
    const multiLabel = inputData.__multiTransfer === true ? `${label} (다건)` : label;
    // §101② 증여자 직접양도 기준 계산 — 같은 물건의 수증자 기준 이력과 목록에서 구별
    const baseLabel = inputData.giftResaleDonorBasis === true ? `${multiLabel} (증여자 기준)` : multiLabel;
    const label2 =
      inputData.amendmentMode === true
        ? inputData.correctionKind === "refund_claim"
          ? `${baseLabel} 경정청구`
          : `${baseLabel} 수정신고`
        : baseLabel;
    if (address && date) return `${label2} — ${address} (양도 ${date})`;
    if (address) return `${label2} — ${address}`;
    if (date) return `${label2} — 양도 ${date}`;
  }

  if (taxType === "acquisition") {
    if (address) return `${label} — ${address}`;
  }

  /**
   * 1세대1주택 판정 — 폼이 `TransferFormData`의 슈퍼셋이라 **양도세와 같은 추출기**가 그대로 돈다
   * (주소는 `assets[0]`, 날짜는 top-level `transferDate`). 양도일은 「양도 예정일」이므로
   * 문구만 「양도예정」으로 갈라 적는다 — 확정 양도와 섞이면 이력에서 구별되지 않는다.
   */
  if (taxType === "one_house_exemption") {
    const date = extractTransferDate(inputData);
    if (address && date) return `${label} — ${address} (양도예정 ${date})`;
    if (address) return `${label} — ${address}`;
    if (date) return `${label} — 양도예정 ${date}`;
  }

  /** 비사업용 토지 판정 — 1주택 판정과 같은 폼 모양(`assets[0]` + `transferDate`)이라 같은 추출기가 돈다. 양도일은 예정일이라 「양도예정」. */
  if (taxType === "non_business_land_judgment") {
    const date = extractTransferDate(inputData);
    if (address && date) return `${label} — ${address} (양도예정 ${date})`;
    if (address) return `${label} — ${address}`;
    if (date) return `${label} — 양도예정 ${date}`;
  }

  if (taxType === "stock_transfer") {
    const securityName = extractStockSecurityName(inputData);
    const date = extractStockTransferDate(inputData);
    // 다종목 합산은 저장 taxType이 같아 라벨만으로는 단건과 구분 불가 → "(다종목)" 병기
    // (부동산 다건의 "(다건)"과 같은 층위 — :141).
    const itemCount = extractStockItemCount(inputData);
    const label2 =
      itemCount !== null ? `${label} (다종목)` : isFacilityRight(inputData) ? "회원권 양도세" : label;
    const name =
      securityName && itemCount !== null && itemCount > 1
        ? `${securityName} 외 ${itemCount - 1}건`
        : securityName;
    const departure = extractExitTaxDepartureDate(inputData);
    if (name && departure) return `${label2} — ${name} (출국 ${departure})`;
    if (name && date) return `${label2} — ${name} (양도 ${date})`;
    if (name) return `${label2} — ${name}`;
    if (date) return `${label2} — 양도 ${date}`;
  }

  if (taxType === "stock_valuation") {
    const sec = extractStockValuationName(inputData);
    const date = formatDate(inputData.valuationDate as string | undefined);
    if (sec && date) return `${label} — ${sec} (평가 ${date})`;
    if (sec) return `${label} — ${sec}`;
    if (date) return `${label} — 평가 ${date}`;
  }

  /**
   * 증여이익 — 유형과 증여일. 주소 축이 없어 이 둘이 사람이 읽는 식별자다
   * (businessKey는 만들지 않는다 — `business-key.ts` gift_deemed 분기).
   */
  if (taxType === "gift_deemed") {
    const typeLabel = DEEMED_TYPE_META[inputData.type as DeemedGiftType]?.label;
    const date = formatDate(inputData.giftDate as string | undefined);
    if (typeLabel && date) return `${label} — ${typeLabel} (증여 ${date})`;
    if (typeLabel) return `${label} — ${typeLabel}`;
  }

  // 기타 세목 + 주소·날짜 미입력: 저장 일시로 구분
  const saved = formatDate(createdAt);
  return saved ? `${label} — ${saved}` : label;
}
