/**
 * 지번주소 → 19자리 PNU 구성 — Vworld `req/address` getcoord 로 법정동코드(10자리)를 얻고 본번·부번을 붙인다.
 *
 * `standard-price`(공시가격)·`development-restriction-zone`(개발제한구역 조회) 라우트가 같이 쓴다.
 * 이미 PNU를 가진 호출부(주소 검색 결과 `item.id`)는 이 경로를 거치지 않는다.
 */

import { classifyVworldStatus, vworldErrorMessage } from "@/lib/address/vworld-status";

const VWORLD_ADDR_URL = "https://api.vworld.kr/req/address";
const VWORLD_DOMAIN = process.env.VWORLD_DOMAIN ?? "http://localhost:3000";

interface AddrStructure {
  level4LC?: string;
  [key: string]: unknown;
}

interface AddrResponse {
  response?: {
    status?: string;
    error?: { level?: string; code?: string; text?: string };
    refined?: { structure?: AddrStructure };
  };
}

/**
 * 지번 → 법정동코드. `error` 는 Vworld 가 요청을 거부했음(인증키 만료 등)을 뜻한다 —
 * `null`(주소를 못 찾음)과 섞으면 키 만료가 「지번 주소를 확인해 주세요」로 위장된다.
 */
export async function getLegalDongCode(
  jibun: string,
  apiKey: string,
): Promise<{ code: string | null; error?: string }> {
  const params = new URLSearchParams({
    service: "address", request: "getcoord", version: "2.0",
    crs: "epsg:4326", address: jibun, refine: "true",
    simple: "false", format: "json", type: "parcel", key: apiKey,
  });
  try {
    const res = await fetch(`${VWORLD_ADDR_URL}?${params}`, {
      cache: "no-store",
      headers: { Accept: "application/json", Referer: VWORLD_DOMAIN },
    });
    if (!res.ok) return { code: null, error: `주소 좌표 서비스 HTTP ${res.status}` };
    const data: AddrResponse = await res.json();
    const st = classifyVworldStatus(data);
    if (st.kind === "error") return { code: null, error: vworldErrorMessage("주소 좌표 서비스", st) };
    if (st.kind === "not_found") return { code: null };
    const code = data.response?.refined?.structure?.level4LC;
    return { code: code && code.length >= 10 ? code.slice(0, 10) : null };
  } catch (err) {
    console.warn("[pnu-from-jibun] getcoord fetch failed", err);
    return { code: null, error: "주소 좌표 서비스에 연결하지 못했습니다." };
  }
}

export function buildPnu(legalDongCode: string, jibun: string): string | null {
  const parts = jibun.trim().split(/\s+/);
  let token = parts[parts.length - 1] ?? "";
  // 대지구분: 1 = 대지(일반토지), 2 = 산(임야)
  // Vworld `address.parcel`은 산번지를 「… 행현리 산 100」처럼 **공백을 넣어** 주는 표기와
  // 「산100」 붙임 표기가 모두 온다. 마지막 토큰만 보면 앞의 표기에서 판정이 실패해
  // 대지구분이 "1"로 남고, 19자리 형식검증을 통과한 채 **같은 본번의 대지 필지**가 조회된다.
  // 직전 토큰이 정확히 "산"인 경우만 본다 — 「산성동」·「산북면」 같은 지명은 걸리지 않는다.
  let landType = "1";
  if (token.startsWith("산")) { landType = "2"; token = token.slice(1); }
  else if (parts[parts.length - 2] === "산") { landType = "2"; }
  const [mainStr, subStr] = token.split("-");
  const mainNum = parseInt(mainStr ?? "0", 10);
  const subNum  = parseInt(subStr  ?? "0", 10);
  if (isNaN(mainNum) || mainNum <= 0) return null;
  const pnu = legalDongCode + landType
    + String(mainNum).padStart(4, "0")
    + String(subNum).padStart(4, "0");
  return pnu.length === 19 ? pnu : null;
}
