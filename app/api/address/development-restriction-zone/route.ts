/**
 * 개발제한구역 조회 API — 비사업용 토지 「개발제한구역 안의 토지」 칸의 수동 조회 버튼용.
 *
 * GET /api/address/development-restriction-zone
 *   ?pnu={19자리PNU}      우선 사용 (주소 검색 결과 item.id)
 *   &jibun={지번주소}     pnu 없을 때 PNU 구성에 사용
 *
 * 처리: (jibun → PNU) → NED `getLandUseAttr`(토지이용계획 속성) → 「개발제한구역」 행의 포함·저촉·접함 판정
 * 응답: { relation: "inside"|"partial"|"adjacent"|"unknown"|"none", updatedAt?, pnu }
 *
 * - 점조회 레이어(LT_C_UD801) 대신 PNU 조회를 쓴다 — 필지 일부만 걸친 「저촉」은 점조회가 놓친다(2026-12-15 실측).
 * - 현재 시점 자료다. 양도일 당시 상태와 다를 수 있어 화면이 그 점을 고지한다 — 이 값으로 칸을 자동으로 켜지 않는다.
 * - NED 는 `response.status` 가 없다 — 거부는 컨테이너(`landUses`)의 `resultCode` 로만 드러난다(`standard-price` 와 같은 규약).
 */

import { NextRequest, NextResponse } from "next/server";
import { vworldErrorMessage } from "@/lib/address/vworld-status";
import { buildPnu, getLegalDongCode } from "@/lib/address/pnu-from-jibun";
import { classifyDevelopmentRestriction, type LandUseAttrRow } from "@/lib/geo/development-restriction-zone";

const VWORLD_NED_URL = "https://api.vworld.kr/ned/data/getLandUseAttr";
const VWORLD_DOMAIN = process.env.VWORLD_DOMAIN ?? "http://localhost:3000";
const VWORLD_DOMAIN_HOST = new URL(VWORLD_DOMAIN).hostname;
const MAX_PAGES = 5;

interface LandUseContainer {
  field?: LandUseAttrRow | LandUseAttrRow[];
  totalCount?: string;
  resultCode?: string;
  resultMsg?: string;
}

interface LandUseRawResponse {
  landUses?: LandUseContainer;
  response?: { totalCount?: string; resultCode?: string; resultMsg?: string };
}

class LookupError extends Error {}

/** 토지이용계획 행 전체 수집. 거부·연결 실패는 throw — 「자료 없음」(빈 배열)과 구별한다. */
async function fetchLandUseRows(pnu: string, apiKey: string): Promise<LandUseAttrRow[]> {
  const rows: LandUseAttrRow[] = [];
  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
    const params = new URLSearchParams({
      key: apiKey,
      pnu,
      format: "json",
      numOfRows: "1000",
      pageNo: String(pageNo),
      domain: VWORLD_DOMAIN_HOST,
    });
    let data: LandUseRawResponse;
    try {
      const res = await fetch(`${VWORLD_NED_URL}?${params}`, {
        cache: "no-store",
        headers: { Accept: "application/json", Referer: VWORLD_DOMAIN },
      });
      if (!res.ok) throw new LookupError(`토지이용계획 조회 서비스 HTTP ${res.status}`);
      data = (await res.json()) as LandUseRawResponse;
    } catch (err) {
      if (err instanceof LookupError) throw err;
      throw new LookupError(`토지이용계획 조회 서비스에 연결하지 못했습니다. (${String(err)})`);
    }
    const rejectedBy = data.landUses?.resultCode ? data.landUses : data.response?.resultCode ? data.response : undefined;
    if (rejectedBy?.resultCode) {
      throw new LookupError(
        vworldErrorMessage("토지이용계획 조회 서비스", {
          code: rejectedBy.resultCode,
          text: rejectedBy.resultMsg || `NED resultCode=${rejectedBy.resultCode}`,
        }),
      );
    }
    const container = data.landUses;
    if (!container) break;
    const raw = container.field;
    const items = (raw ? (Array.isArray(raw) ? raw : [raw]) : []).filter(
      (it) => it && typeof it === "object" && Object.keys(it).length > 0,
    );
    rows.push(...items);
    const total = parseInt(container.totalCount ?? "0", 10);
    if (items.length === 0 || (total > 0 && rows.length >= total)) break;
  }
  return rows;
}

function failed(message: string, status: number, code: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  let pnu = searchParams.get("pnu")?.trim() ?? "";
  const jibun = searchParams.get("jibun")?.trim() ?? "";

  const apiKey = process.env.VWORLD_API_KEY;
  if (!apiKey) return failed("VWORLD_API_KEY가 설정되지 않았습니다.", 500, "VWORLD_API_KEY_MISSING");

  if (!pnu) {
    if (!jibun) return failed("pnu 또는 jibun 파라미터가 필요합니다.", 400, "MISSING_PNU");
    const { code: dongCode, error: dongCodeError } = await getLegalDongCode(jibun, apiKey);
    if (dongCodeError) {
      console.error(`[development-restriction-zone] ${dongCodeError}`);
      return failed(dongCodeError, 502, "VWORLD_API_ERROR");
    }
    if (!dongCode) return failed("법정동코드를 조회할 수 없습니다. 지번 주소를 확인해 주세요.", 404, "DONG_CODE_NOT_FOUND");
    const built = buildPnu(dongCode, jibun);
    if (!built) return failed(`법정동코드(${dongCode})와 지번(${jibun})으로 PNU를 구성할 수 없습니다.`, 422, "PNU_BUILD_FAILED");
    pnu = built;
  }

  let rows: LandUseAttrRow[];
  try {
    rows = await fetchLandUseRows(pnu, apiKey);
  } catch (err) {
    if (!(err instanceof LookupError)) throw err;
    console.error(`[development-restriction-zone] ${err.message}`);
    return failed(err.message, 502, "VWORLD_API_ERROR");
  }
  // 실측한 필지(2026-12-15, 서울·하남 약 20곳)는 모두 용도지역 등 행이 있었다 — 한 줄도 없으면 「개발제한구역 없음」으로 단정하지 않고 자료 없음으로 올린다.
  if (rows.length === 0) return failed("이 필지의 토지이용계획 자료가 없습니다. 지번을 확인해 주세요.", 404, "LAND_USE_NOT_FOUND");
  return NextResponse.json({ ...classifyDevelopmentRestriction(rows), pnu });
}
