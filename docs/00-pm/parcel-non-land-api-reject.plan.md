# 비토지 요청의 `parcels` — API 직접 호출에서 분리 계산·파트 이월과세가 통째로 사라짐 — 계획서

- 작성: 2026-12-24 · 상태: **v0.2 — Q-1 a 확정(2026-12-24 사용자 결정) · 구현(§5)**
- 출발점: `parcel-carryover-gift.plan.md` §7.1 확인 필요(「건물 파트 이월과세를 API 직접 호출로 parcels와 함께 보내는 조합」) · 사용자 지시 「검증해」
- 검증 깊이: L3(세액 — 단 **API 직접 호출 전용**, 화면 경로 미도달)

## 1. 결과

| # | 요청(⑫ 직접) | parcels 없음 | parcels 추가 | 판정 |
|---|---|---|---|---|
| S | 주택 토지·건물 분리 + 토지 파트 이월과세(`landCarryoverPart` · `carryoverGiftEvent`) — 건물 매매/신축 | 200 · 결정세액 **172,260,000**(분리 ✓) | 200 · **341,010,000** · 분리 상세 없음 · 필지 1개 | 🔴 **결함** — 다필지 분기가 주택에서도 돌아 분리 계산·파트 이월과세를 통째로 건너뜀 |
| H | 같은 주택 분리, 이월과세 없음 | 169,860,000 | 341,010,000 | 🔴 같은 원인 — 이월과세와 무관 |
| G | 일반건물 + 토지 파트 / 건물 파트 이월과세(`generalBuildingValuation.landCarryoverTaxation`·`buildingCarryoverTaxation`) | 155,532,000 | 155,532,000(같음) | ✅ 이월과세는 정상 — 일반건물 경로가 먼저 갈라져 `parcels`를 읽지 않는다(받아 놓고 무시) |
| GB0 | 일반건물 매매 | 158,804,000 | 158,804,000 | 같음(무시) |

mock 세율 · 주택 분리 본문은 `__tests__/calc/_helpers/split-carryover-a-form.ts` `aForm` → ④ 그대로 · 일반건물은 `transfer.route.gb-carryover-formula-drift-n4.anchor.test.ts` 본문.

- 원인: 다필지 분기(`transfer-tax-multi-parcel-branch.ts:70`)는 `parcels` 유무만 본다 — `propertyType`을 보지 않는다. ⑫ `parcels`(`transfer-tax-schema-base-shape.ts:381`)도 자산 종류를 묻지 않는다.
- 화면 경로는 닿지 않는다: ⑤ 다필지 토글은 토지 첫 자산만(`AssetSectionAcquisition.tsx`), ④ `parcelModeActive`는 `assetKind === "land"`일 때만 `parcels`를 싣는다(`transfer-tax-api-primary-context.ts:97-98`).
- #4722(다필지 × 이월과세 차단)의 ⑫ `refineParcelNoCarryover`는 `acquisitionCause === "carryover_gift"`만 본다 — 위 S는 건물 원인이 매매/신축이고 **토지 파트**만 이월과세라 그 차단에 걸리지 않는다.

## 2. 결정 게이트

| Q | 쟁점 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 ✅ a | 비토지 + `parcels` | **a ⑫ 거부** — `propertyType !== "land"`이고 `parcels`가 1개 이상이면 400(「여러 필지 계산은 토지만 지원」). ④·⑤와 같은 범위 · b 엔진 다필지 분기에 `propertyType === "land"` 조건 — 조용히 무시(일반건물처럼) · c 그대로 | a — 받아 놓고 무시(b)는 침묵 strip이다. 화면이 보내지 않는 조합이라 거부해도 사용자 영향 없음 |

## 3. 설계 (권장 a)

- ⑫ `refineParcelLandOnly`(required-refines 또는 `addPropertyRefines`) — 단건·함께 양도 주 자산. 다건은 이미 `parcels` 거부(`transfer-tax-schema-multi-refines.ts:70`). 컴패니언은 `parcels` 채널 없음.
- ⑧ 변경 없음(④가 토지만 싣는다 — 3중 패턴 일치).
- 기존 테스트가 비토지 + `parcels`로 200을 기대하는지 회귀로 확인(grep상 route 테스트의 `parcels`는 토지).

## 4. 테스트 계획

- PL-1: 주택 분리 + `landCarryoverPart` + `parcels` → 400 · 없으면 172,260,000
- PL-2: 일반건물 + `parcels` → 400 · 없으면 155,532,000
- PL-3: 토지 + `parcels` → 200(기존 다필지 무변경)
- 뮤테이션: refine 제거 → PL-1·2

## 5. 구현 (v0.2 · 2026-12-24)

- ⑫ `lib/api/transfer-tax-schema-required-refines.ts` `refineParcelLandOnly` + `PARCELS_LAND_ONLY_MESSAGE` — `parcels` 1개 이상 · `propertyType !== "land"` → 400(path `parcels`). 단건·함께 양도 주 자산 공통 `propertySchema` 경로.
- ⑧ 변경 없음 — ④가 토지만 싣는다(`transfer-tax-api-primary-context.ts:97-98`).
- 검증: anchor PL-1~3(`__tests__/api/transfer.route.parcels-land-only.anchor.test.ts`) · 뮤테이션(refine 무력화 → PL-1·2 실패) · `parcels`·route 관련 회귀 754파일 통과.
