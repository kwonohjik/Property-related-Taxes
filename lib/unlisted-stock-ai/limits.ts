/**
 * 비상장주식 PDF 자동 입력 — 업로드 한도·전송 방식 (화면·서버 공용 상수 · 계획 V-2 실측 2026-12-17).
 *
 * V-2 실측(사례 K 16쪽 2.75MB · Opus 5.5):
 *   - PDF 1쪽 ≈ 1,600(스캔)~3,100(텍스트 층) 입력 토큰 · 16쪽 전체 33,456토큰.
 *   - 출력 스키마가 다르면 프롬프트 캐시를 공유하지 못한다(같은 스키마 재호출만 적중) → 문서 종류마다 스키마가 다른
 *     추출은 캐시 쓰기(1시간 = 정가 2배)가 오히려 비싸다. Files API도 토큰은 같다.
 *   ⇒ 사용자 결정 D-17: 분류만 파일 전체를 보내고, 추출은 그 문서의 쪽만 잘라(pdf-lib) 보낸다.
 * 분류 호출은 파일 하나를 base64로 한 요청에 담는다 — Anthropic 요청 한도 32MB(base64는 원본의 4/3배)라 파일당 20MB.
 * 쪽 수 상한은 분류 비용 상한이다(100쪽 ≈ 21만 입력 토큰).
 */
export const UNLISTED_AI_LIMITS = {
  maxFiles: 10,
  maxFileBytes: 20 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxTotalPages: 100,
} as const;

/** 문서별 추출 동시 호출 상한 — 실측 1건 13~27초 */
export const UNLISTED_AI_EXTRACT_CONCURRENCY = 4;

/** 문서 전송 방식 — V-2 결정(D-17). 「files_api」·「cached_blocks」는 실측으로 기각 */
export const UNLISTED_AI_DOC_TRANSPORT = "page_split" as const;

/** 쪽에 금액 텍스트 층이 있다고 보는 콤마 숫자 개수 하한 — 실측: 스캔 쪽 0개 · 라벨만 텍스트인 쪽(203쪽) 0개 · 텍스트 쪽 7개 이상 */
export const TEXT_LAYER_MIN_AMOUNTS = 3;
