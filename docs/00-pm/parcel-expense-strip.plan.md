# 다필지 필지 자본적지출·양도비 침묵 strip · 계산 후 사이드바 개산공제 누락 — 기록

- 작성: 2026-12-23 · 상태: **구현 완료(같은 PR)** · 검증 깊이 L3(세액 변경)
- 출발점: V-7 리뷰 LOW-2(사이드바 개산공제 누락)를 실측하다 ⑫ 누락을 함께 발견

## 1. 결함 2건

| # | 결함 | 위치 | 영향 |
|---|---|---|---|
| D-1 | 다필지 `parcelSchema`(⑫)에 `capitalExpenditure`·`transferExpense`가 없다 — ④가 보낸 필지별 자본적지출(§97①2호)·양도비(§97①3호)가 Zod에서 조용히 지워진다. 엔진은 legacy `expenses`(0)만 받아 필요경비 0 · §97②2호 단서 비교도 못 한다 | `lib/api/transfer-tax-schema-sub.ts` `parcelSchema` | **세액 과대** |
| D-2 | 계산 후 사이드바 필요경비가 `Σ 필지 expenses`만 더한다 — 엔진 `ParcelResult`는 환산 필지의 개산공제를 `estimatedDeduction`에 두고 `expenses`는 0이다 | `lib/stores/transfer-per-asset-summary.ts` 다필지 분기 | 표시만(세액 무관) |

## 2. 실측 (route probe · master `b393371c8`)

매매 2015 · 양도가 5억 · 필지 1 환산(취득시 ㎡당 1,000,000 · 100㎡) · 필지 2 실가 5천만 + 자본적지출 1천만 + 양도비 5백만.

| | 필지 2 필요경비 | 양도차익 | 결정세액(mock 세율) | 사이드바 필요경비(계산 후) |
|---|---|---|---|---|
| 수정 전 | 0 (⑫ strip) | 322,000,000 | 81,892,400 | 0 (엔진 3,000,000) |
| 수정 후 | 15,000,000 | 307,000,000 | 77,104,400 | 18,000,000 (= 엔진) |

- ④ 전송값은 수정 전에도 `capitalExpenditure: 1,000,000` 등으로 실려 있었다 — strip은 ⑫에서 일어난다.
- 계산 전 사이드바는 화면 칸을 더해(`parcelExpenseSum`) 엔진과 달랐다 — 이 불일치가 D-1을 가렸다.
- 기존 B-7 테스트 픽스처가 개산공제를 `expenses`에 넣어 D-2를 가렸다(엔진 모양으로 정정 · 기대값 불변).

## 3. 수정

- D-1: `parcelSchema`에 두 필드(`z.number().int().nonnegative().optional()`) — ⑬ 필지 배열 통째 · ⑭ route `...p` spread라 엔진까지 닿는다.
- D-2: `expense = Σ(p.expenses + p.estimatedDeduction)`.
- 사용자 결정 사항 없음 — ⑫ 동기화 누락과 합산 항 누락이라 고칠 방향이 하나다.

## 4. 검증

- anchor `__tests__/api/transfer.route.multi-parcel-expense-strip.anchor.test.ts` PX-1~4(필지 필요경비 · §97② 단서 swap · 계산 전후 사이드바)
- 뮤테이션 2건(⑫ 두 필드 제거 · 사이드바 개산공제 항 제거) — 각각 잡힘
- 회귀: 필지·사이드바·스키마·route 관련 595파일 통과(B-7 픽스처 정정 후)

## 5. 같이 넣은 것

- `__tests__/api/transfer.route.bg-axis-b-share-building-two-parts.anchor.test.ts`의 미사용 import·상수 2건 제거(eslint 경고 2건).
