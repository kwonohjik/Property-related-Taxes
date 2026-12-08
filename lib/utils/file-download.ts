/**
 * 파일 다운로드 유틸 — Blob + a[download] 표준 패턴 단일화.
 *
 * 클라이언트 전용(document·URL.createObjectURL 사용). 서버에서 호출 금지.
 */
import { todayKstDate } from "@/lib/korean-law/today";

/**
 * blob URL 해제 지연 — 다운로드는 클릭 뒤 비동기로 시작되므로 같은 틱에 해제하면 저장이 실패할 수 있다
 * (FileSaver.js anchor 분기의 40초와 같은 값). iOS Safari의 사용자 활성화 만료 문제는 별개다 — 확인 필요(r2-pdf-robust-08).
 */
const REVOKE_DELAY_MS = 40_000;

/** JSON 데이터를 파일로 다운로드 (들여쓰기 2). */
export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  downloadBlob(blob, filename);
}

/** Blob을 파일로 다운로드. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/**
 * YYYY-MM-DD 스탬프 — 파일명용. 한국 달력일(KST)이다.
 * 종전 `toISOString().slice(0, 10)`(UTC)은 KST 00:00~08:59에 전날 날짜를 붙였다(pdf-core-14).
 */
export function formatIsoStamp(): string {
  return todayKstDate().toISOString().slice(0, 10);
}
