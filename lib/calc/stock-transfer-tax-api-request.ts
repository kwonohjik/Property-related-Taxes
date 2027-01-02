/**
 * 주식 양도소득세 계산 요청 — 단건·다종목이 함께 쓴다.
 * 통신 실패와 읽을 수 없는 응답을 여기서 한국어 문구로 바꾼다.
 */

const ENDPOINT = "/api/calc/stock-transfer";

/**
 * 오류 응답 → 화면 메시지. Zod `issues`가 있으면 **사유를 그대로** 보여준다.
 * 종전에는 `err.error`(「Validation failed」)만 던져 어디서 막혔는지 알 수 없는 막다른 오류였다
 * (계획서 `stock-split-lots-ui-bugfix.plan.md` D-4 부수 결함).
 */
export function formatStockApiError(
  err: { error?: string; issues?: { message?: string }[] },
  status: number,
): string {
  const messages = [
    ...new Set((err.issues ?? []).map((i) => i.message).filter((m): m is string => !!m)),
  ];
  if (messages.length > 0) return `입력값을 확인하세요: ${messages.join(" · ")}`;
  return err.error ?? `HTTP ${status}`;
}

/** POST 뒤 `result`를 돌려준다. 실패하면 화면에 그대로 보일 문구로 던진다 */
export async function postStockTransfer(body: unknown): Promise<unknown> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 계산하세요.");
  });
  const data = await res.json().catch(() => {
    throw new Error(`서버 응답을 읽지 못했습니다(오류 번호 ${res.status}). 잠시 후 다시 계산하세요.`);
  });
  if (!res.ok) throw new Error(formatStockApiError(data, res.status));
  return data.result;
}
