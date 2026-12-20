/**
 * 토지등급 이력 조회 API — 1990.8.30. 전 취득 토지 §164④ 환산용 (VWorld `ned/data/ladgrdList` 프록시)
 *
 * GET /api/address/land-grade?pnu={19자리} | ?jibun={지번주소}
 *
 * 응답: `{ pnu, history: [{changeDate, grade}], otherKinds: string[], parcelChanges }` — 정렬·중복 제거됨.
 *   `parcelChanges` = 토지이동 이력의 분할로 생김·합병 사건(`getLandMoveAttr`, 계획서 §12) · 그 조회가 실패하면 `null`
 *   (등급 이력은 그대로 돌려준다 — 화면은 일반 대조 안내로 되돌린다).
 * 세 칸(현재·직전·취득시)은 **클라이언트가** `pickPre1990Grades`로 고른다(취득 기준일이 화면마다 다르다).
 *
 * 계획서: docs/02-design/features/pre1990-land-grade-lookup.plan.md §5.2 — 오류 코드는 형제 `standard-price`와 같다.
 * 레이트 리밋: `app/api/address/*` 공통으로 없다.
 */
import { NextRequest, NextResponse } from "next/server";
import { buildPnu, getLegalDongCode } from "@/lib/address/pnu-from-jibun";
import { fetchLandGradeHistory } from "@/lib/address/vworld-ladgrd";
import { fetchParcelChangeEvents } from "@/lib/address/vworld-land-move";

const VWORLD_DOMAIN = process.env.VWORLD_DOMAIN ?? "http://localhost:3000";
const VWORLD_DOMAIN_HOST = new URL(VWORLD_DOMAIN).hostname;

const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error: { code, message }, ...extra }, { status });

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  let pnu = searchParams.get("pnu")?.trim() ?? "";
  const jibun = searchParams.get("jibun")?.trim() ?? "";

  // 앞 공백이 붙은 키는 INVALID_KEY로 거부된다(메모리 feedback_vworld_key_env_leading_space_not_expired).
  const apiKey = process.env.VWORLD_API_KEY?.trim();
  if (!apiKey) return fail(500, "VWORLD_API_KEY_MISSING", "VWORLD_API_KEY가 설정되지 않았습니다.");

  try {
    if (!pnu) {
      if (!jibun) return fail(400, "MISSING_PNU", "pnu 또는 jibun 파라미터가 필요합니다.");
      const { code: dongCode, error: dongCodeError } = await getLegalDongCode(jibun, apiKey);
      if (dongCodeError) {
        console.error(`[land-grade] ${dongCodeError}`);
        return fail(502, "VWORLD_API_ERROR", dongCodeError);
      }
      if (!dongCode) return fail(404, "DONG_CODE_NOT_FOUND", "법정동코드를 조회할 수 없습니다. 지번 주소를 확인해 주세요.");
      const built = buildPnu(dongCode, jibun);
      if (!built) return fail(422, "PNU_BUILD_FAILED", `법정동코드(${dongCode})와 지번(${jibun})으로 PNU를 구성할 수 없습니다.`);
      pnu = built;
    }

    const r = await fetchLandGradeHistory(pnu, apiKey, { origin: VWORLD_DOMAIN, host: VWORLD_DOMAIN_HOST });
    if (r.failed) {
      return r.rejection
        ? fail(502, "VWORLD_API_ERROR", r.rejection, { pnu })
        : fail(502, "NED_FETCH_FAILED", "토지등급 조회 서비스에 연결하지 못했습니다. 잠시 후 다시 시도하거나 직접 입력하세요.", { pnu });
    }
    if (r.records.length === 0) {
      return fail(404, "GRADE_NOT_FOUND", `토지등급 이력 없음 (PNU: ${pnu})`, { pnu, otherKinds: r.otherKinds });
    }
    const moves = await fetchParcelChangeEvents(pnu, apiKey, { origin: VWORLD_DOMAIN, host: VWORLD_DOMAIN_HOST });
    if (!moves.ok) console.warn(`[land-grade] 토지이동 이력: ${moves.reason}`);
    return NextResponse.json({ pnu, history: r.records, otherKinds: r.otherKinds, parcelChanges: moves.ok ? moves.events : null });
  } catch (err) {
    console.error("[land-grade]", err);
    return fail(500, "INTERNAL_ERROR", "토지등급 조회 중 오류가 발생했습니다.");
  }
}
