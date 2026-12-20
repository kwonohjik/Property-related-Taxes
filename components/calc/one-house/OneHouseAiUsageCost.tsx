/**
 * AI 호출 1회 비용 줄 — 추출 미리보기·참고 의견 아래에 붙는다. 금액은 정가 기준 추정(`estimateUsageCostUsd`).
 * 구독 CLI(`ONE_HOUSE_AI_RUNNER=cli`)로 불렀으면 API 요금이 없으므로 금액은 「API로 썼다면」 환산으로만 보인다.
 */
import { estimateUsageCostUsd } from "@/lib/one-house-ai/usage-cost";
import type { ExtractionRun } from "@/lib/one-house-ai/extract";

export function OneHouseAiUsageCost({ model, usage, subscription = false }: { model: string; usage: ExtractionRun["usage"]; subscription?: boolean }) {
  const cost = estimateUsageCostUsd(model, usage);
  const tokens = [
    `입력 ${usage.input.toLocaleString("ko-KR")}`,
    `캐시 읽기 ${usage.cacheRead.toLocaleString("ko-KR")}`,
    `캐시 쓰기 ${usage.cacheWrite.toLocaleString("ko-KR")}`,
    `출력 ${usage.output.toLocaleString("ko-KR")}`,
  ].join(" · ");
  return (
    <p className="text-caption text-muted-foreground" data-testid="one-house-ai-usage-cost" data-billing={subscription ? "subscription" : "api"}>
      {subscription ? (
        <>
          Claude 구독으로 호출 — API 요금 없음(구독 사용 한도에서 차감) ·{" "}
          {cost === null ? (
            <>단가표에 없는 모델({model})이라 API 환산 금액을 내지 않습니다</>
          ) : (
            <>
              API로 썼다면 약 <b>${cost.toFixed(3)}</b> (정가 환산 추정)
            </>
          )}
        </>
      ) : cost === null ? (
        <>이번 호출 비용: 단가표에 없는 모델({model})이라 금액을 내지 않습니다</>
      ) : (
        <>
          이번 호출 비용 약 <b>${cost.toFixed(3)}</b> (정가 기준 추정)
        </>
      )}
      {" — "}토큰 {tokens} · {model}
    </p>
  );
}
