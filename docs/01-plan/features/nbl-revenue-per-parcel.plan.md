# 비사업용 토지 — 수입금액비율 필지별 계산 (영 §168의11② 후단) Plan

- 상태: **Plan 확정 → Do(엔진 먼저)** · 작성 2026-12-15 · 브랜치 `feat/nbl-parcel-revenue-ratio`
- 근거 보고: 엔진 시니어(`non-business-land-tax-senior`)·UI 시니어(`transfer-tax-ui-senior`) 병렬 Plan. 프로브는 모두 임시 파일로 돌리고 삭제함.
- 이전 보류(2026-06-29, `nbl-revenue-deemed-rent-common-parcel.plan.md` §1-C·§3-C)는 사용자가 2026-12-15 해제함.

## 0. 사용자 결정 (2026-12-15 확정)

- **Q-A = 면적 안분 + 다른 목 재판정(I-1 + R-c)**: 통과 필지 면적만 다목 사업용 인정, 미달 필지는 기존 `pickWiderExclusion`으로 호별·나목과 넓은 쪽 합성.
- **Q-B = v1 필지당 5칸 + 영위 기간 배타**: 면적·당해 수입금액·당해 토지가액·직전 수입금액·직전 토지가액(직전 2칸은 선택 — 직전 수입이 있으면 직전 토지가액 필수). 간주임대료·공통수입·필지별 개시일은 미지원(화면 안내).
- **Q-C = ②·③2호·④ 키워드를 함께 `verify:legal` 매니페스트에 등록**(② 후단 verbatim 포함).
- 보류 해제: 2026-06-29 보류(재제안 금지)를 사용자가 2026-12-15 직접 해제.

## 1. 법문 (KoreanLaw MCP 현행 본문, 엔진 시니어 조회)

영 §168의11②: 「…수입금액비율은 과세기간별로 계산하되, 다음 각 호의 비율 중 큰 것으로 한다. **이 경우 당해 토지에서 발생한 수입금액을 토지의 필지별로 구분할 수 있는 경우에는 필지별로 수입금액비율을 계산한다.**」

- ②1호 = 당해 연간수입금액 ÷ 당해 토지가액, ②2호 = (당해+직전 수입) ÷ (당해+직전 토지가액).
- 법문은 **미달 필지가 무엇이 되는지**(필지 전체 / 면적 안분 / 다른 목 재판정)를 명시하지 않는다 → 사용자 결정 Q-A.
- 수입금액비율 호(2호 다목·10호·11호 다목·12호)에는 규칙 §83의4상 **기준면적이 없다**(엔진 시니어가 규칙 본문 조회 — 이 세션에서 본인 재대조는 안 함). 따라서 §168의11⑤ 연접 다필지(기준면적 초과분 귀속)는 수입금액비율에 걸리지 않는다. 프로브 C3(⑤ OFF)·C3'(⑤ ON)가 같은 결과.

## 2. 현행이 틀리는 칸 (프로브 실측 · 양도 2024-12-31 · 주차장운영업 3%)

| # | 입력(필지 A 600㎡ / B 400㎡, 각 토지가액 1억) | 법문 기대(Q-A=I-1 가정) | 현행(합산 1개) |
|---|---|---|---|
| R3 | A 6,000,000(6%) / B 0 | **0.4**(B 비사업용) | 합산 3.00% 통과 → **0 (틀림)** |
| R4 | A 4,000,000(4%) / B 0 | **0.4** | 합산 2.00% 미달 → **1 (틀림)** |
| R5 | A 3,000,000(3%) / B 2,000,000(2%) | **0.4** | 합산 2.50% → 1 (틀림) |
| R8 | A 당해 2M·직전 4M(②3.00%) / B 당해 1M·직전 1M(1%) | **0.4** | 합산 ②2.00% → 1 (틀림) |
| R9′ | 공유 영위 306일: A 2,515,069 / B 2,515,068 (연환산 후 3,000,000 통과 / 2,999,999 미달) — 필지별 취득일은 v1 밖이라 공유 영위일수로 같은 경계를 만듦 | **0.4** | 합산 통과 → 0 (틀림) |
| R10 | A 간주임대료 31,000,000(31%) / B 0 | (v1 간주임대료 미지원 — 구현·anchor 제외) | 합산 15.5% → 0 (틀림, 필지별 모드를 끄면 합산) |
| R13 | 3필지: A 5%·B 0·C 3% (500/300/200㎡) | **0.3** | 합산 2.67% → 1 (엔진 실측 완료: 필지 비율 A 0.05·B 0·C 0.03 → 비사업용 0.3) |
| R1·R2·R6·R7·R11·R12 | 필지 1개 / 전부 통과 / 전부 미달 / 구분 불가 | 현행과 동일 | 일치 |

공통 원인: 합산 비율 = 필지별 비율의 토지가액 가중평균이라, 필지별 비율이 임계 양쪽으로 갈리면 합산이 어느 쪽이어도 틀린다. **필지 1개이면 현행 = 법문**(프로브 C1·C2·C7·EQ1).

## 3. 설계 결정(Plan 단계에서 내가 정한 것 — 반론 있으면 알려 주세요)

| 항목 | 결정 | 근거 |
|---|---|---|
| 데이터 모델 | 별도 토글 `nblRevenuePerParcel` + 별도 목록 `nblRevenueParcels[]`. 엔진은 `revenueTest.parcels?` 추가, `computeRevenueTest`는 필지마다 N회 호출(무변경) | 엔진: `nblOtherParcels`에 얹으면 ⑤ 토글(`nblOtherUseParcels`)에 강결합돼 건축물 이력 질문이 사라지고 기준면적 귀속이 켜진다(`nbl-other-state-history-scope.ts:43·60`). UI 시니어 안(항목에 얹기)은 기각 |
| OFF 호환 | 토글 OFF = 키 부재 = 현행과 **동일 결과** | E3-② `revenueHistory`와 같은 패턴 |
| 행 구성(v1) | 면적(㎡) + 당해 수입금액 + 당해 토지가액 + 직전 수입금액(선택) + 직전 토지가액(직전 수입이 있으면 필수) | 지번이 없어 토지가액 자동조회 불가 → 수기. 직전 토지가액만 있는 경우는 허용(비율②는 ①보다 클 수 없음) |
| 자산 단위 공유 | 업종·개시일·직전 영위일수는 필지 간 공유 | 필지마다 업종·개시일이 다른 경우는 v1 범위 밖(표현 불가 → 화면 안내) |
| 영위 기간(개시·폐업) 표 | **배타**. 둘 다 true인 저장 상태는 **영위 기간이 이긴다**(기존 출시 기능 보존) — ④⑤⑧은 같은 술어를 읽고 ⑫·엔진은 둘이 함께 오면 거부(INVALID_INPUT/400) | 필지×연도 표는 입력 폭증 + 엔진 재설계 |
| 빈칸/0 | 면적·당해 수입금액·당해 토지가액 빈칸은 ⑧ 차단, **당해 수입 0은 허용**(수입 없는 필지가 정상). 직전 2칸은 선택 | 자동 fallback 금지 · 단일 모드의 `>0` 필수와 다르게 감 |
| 면적 합 | Σ필지 면적 ≠ 자산 면적이면 차단(자동 보정 금지) | 면적 안분의 분모 |
| 필지 1개 | 최소 2행 강제(토글을 켜면 빈 행 2건을 채우고, 2행이면 삭제 불가). 1건으로 복원된 저장 상태는 ⑭가 `parcels` 키를 빼 단일 계산과 동일 | 엔진·UI 공통 |
| 범위 밖 | §114⑦ `parcelMode`(NBL 자산 단위 1개) · 다건 합산 · 필지별 업종 · 필지별 토지가액 자동조회 | 별도 축 |

### Q-A 반영 전제(권장안 I-1 + R-c)
통과 필지 면적만 다목(수입금액비율) 사업용으로 인정 → **면적 합 비율**로 `areaProportioning` 구성 → 미달 필지 면적은 기존 `pickWiderExclusion`으로 호별·나목과 넓은 쪽 합성(현행 다목 부분인정과 같은 구조, `other-land-merge.ts:41`). 한계: 호·나목 입력이 자산 단위라 필지 귀속이 없어 겹침을 알 수 없다(기존 한계와 동일, 「확인 필요」 고지).

## 4. 14 동기화 지점 (실제 경로 · grep 근거 보고서 기준)

| # | 지점 | 파일 | 비고 |
|---|---|---|---|
| ① | 폼 | `lib/stores/calc-wizard-asset-nbl-other.ts` | `NblRevenueParcelFormItem` + `nblRevenuePerParcel`·`nblRevenueParcels` |
| ② | initial | `calc-wizard-asset-nbl.ts`(`NBL_DEFAULTS`) **와** `calc-wizard-asset-factory.ts` | 한쪽만 넣으면 `nbl-defaults-and-migrate-guards` 실패 |
| ③ | normalize | `calc-wizard-asset-migrate-nbl.ts` | `calc-wizard-asset-migrate.ts`(769줄)는 **건드리지 않음** |
| ④ | API 변환 | `lib/calc/non-business-land-request.ts` + 신규 단일 술어 `nbl-revenue-parcel-scope.ts` | `nbl*` prefix-pick 자동 운반 + 술어 거짓이면 stale 필지 값 제거(이름을 `nbl`로 시작시켜야 안전망 유지) |
| ⑤ | UI | 신규 `RevenueParcelSection.tsx` + `OtherLandDetailSection.tsx` 소폭 + `RevenuePeriodSection.tsx`(배타 disabled). ToggleCard `trailing` 법령 모달은 `<label>` 안 버튼이 라벨 클릭·접근성을 가로채 제거 | 양도 마법사·판정 메뉴 공용 → 두 화면 모두 반영 |
| ⑥ | 사이드바 | 해당 없음 | 수입·연접 항목 자체가 없음(grep) |
| ⑦ | 결과 | 신규 `NblRevenueParcelTable.tsx` + `NonBusinessLandResultCard.tsx` 소폭 | echo는 `id`로 조인(index 금지). 열 이름은 「미인정 면적」 — 엔진 echo는 다목(수입금액비율)에서 인정되지 않은 면적일 뿐 호별·나목 재판정 뒤 최종 비사업용 면적과 다를 수 있다 |
| ⑧ | validation(숨은 단일 칸 검증 건너뜀 포함 — `transfer-tax-validate-nbl.ts`) | 신규 `transfer-tax-validate-nbl-revenue-parcel.ts` + 엔진 leaf `revenue-parcels-issue.ts` | ⑧·⑫가 같은 leaf 호출 |
| ⑨⑩⑪ | enum·컴패니언·취득일 fallback | 해당 없음 | 신규 enum·날짜 없음 |
| ⑫ | Zod | `lib/api/transfer-tax-schema-nbl.ts` + `-refines.ts` | **누락 시 침묵 strip** — 라우트 관통 anchor + 뮤테이션 필수 |
| ⑬ | body spread | 변경 없음 예상 | `nonBusinessLandRaw` 통째 운반 — **관통 anchor로 증명 필요** |
| ⑭ | 엔진 input 매핑 | 신규 `form-mapper-revenue-parcels.ts` (`form-mapper-helpers.ts` 682줄 비대 방지) | |
| 엔진 | 타입·leaf·단계 | `revenue-test.types.ts` · 신규 `revenue-parcels.ts` · 신규 `other-land-revenue-parcels.ts`(필지 분기·합성 본체) · `other-land-revenue-history.ts`(분기 2줄) · `other-land.ts`(래퍼)·`other-land-helpers.ts`(trace) · `types.ts`·`engine.ts` echo | `other-land.ts` 718줄·`types.ts` 702줄 — 800줄 미만 |
| 법령 | 상수·매니페스트 | `legal-codes/transfer-nbl.ts` `NBL.REVENUE_PARCEL` · `additions-transfer-decree-nbl-ho.ts` | 키워드 = ② 후단 verbatim, 등록 후 `npm run verify:legal`. ②·③·④ 본문도 현재 키워드 대상 아님(grep 0건) — 함께 등록 여부 Q-C |

## 5. 구현 순서 · 검증

1. **Pre-Do anchor(엔진 먼저, 현행에서 FAIL 확인)**: R3·R4·R5·R8·R9′·R13 법문 손계산(R10은 v1 제외) + 필지 1개≡OFF(E-EQ) + OFF 바이트 동일(E-OFF). 3필지(R13) 엔진 실측 포함. 부분 통과 × 건축물 이력(`applyStateHistory`)·유예(`applyGraceToNonBusinessRemainder`)·`areaRatio4` 합계 1 여부를 이때 프로브.
2. UI 마크업 baseline 불변 증거: 변경 전 sha 5건(주차장·도소매·영위기간 ON 3건 재측정 일치 + 업종 없음 필지별 ON·§168의11⑤ 2필지 2건 신규 고정). 업종 없는 2건은 변경 후 불변, 업종 있는 3건은 토글 카드가 새로 나오므로 sha가 달라지되 **토글 노드 하나만 떼면 변경 전 sha와 일치**(anchor로 고정). 기존 fixture 9건 재생성 불필요 예상.
3. 엔진 타입·leaf → `judgeRevenueStep` 분기 → ⑭ 매퍼 → ⑫·⑧(같은 leaf, ⑧↔⑫ parity 격자) → 폼 ①②③④ → UI ⑤⑦.
4. Check: `ui-engine-sync-checker`(14지점) + `bkit:gap-detector`, `tsc`, `npx vitest run __tests__/tax-engine/non-business-land/ __tests__/calc/`, E2E(신규 spec — Network body 신규 필드 도달·390px 가로 스크롤·라이트/다크·판정 메뉴 스모크).

규모 추정(보고서 기준, 추정치): 소스 약 900줄 신규·수정 + 테스트 약 1,600줄. 신규 파일 약 8개.

## 6. 남은 「확인 필요」

- ~~3필지 엔진 실행(R13) · 부분 통과 × 이력·유예 상호작용~~ — 해소(anchor 고정: 부분 통과면 이력을 읽지 않고, 유예는 합성 뒤 적용).
- 규칙 §83의4 「수입금액비율 호엔 기준면적 없음」 — 엔진 시니어 조회분, 구현 전 본인 재대조.
- 12호 「그 밖에 유사한 토지」에 기준면적이 걸리는지.
- 필지별 모드 × 이월과세 취득일(`nblAcquisitionDateOf`) · 공유 지분 raw refine 경로.
- 판정 메뉴 E2E(`nbl-judgment-menu.spec.ts`)가 영향 없는지 — 실행해 봐야 함.
- 저장 이력 `inputHash` 영향(모든 AssetForm 필드 추가 공통).
- 필지별 모드를 켠 사용자가 간주임대료·공통수입이 있는 경우 — v1 미지원 안내문 문구.

## 7. 구현 중 확정된 해석 (엔진 시니어, 갭 분석에서 타당 판정)

1. **필지별 DM-01**: 통과 필지마다 단일 계산과 같은 당해 사업개시일 규칙을 적용한다(직전 비율② 통과 필지는 전 기간 인정). 없으면 개시일 입력이 침묵으로 무시돼 «필지 1개 ≡ 현행»이 깨진다.
2. **영위 기간 우선**: 둘 다 true인 저장 상태는 영위 기간이 이긴다.
3. **`id`**: UI가 고유 id를 발급하고 ⑧·⑫가 빈·중복 id를 막는다(echo 조인 보호, 점프 키도 id). ③ migrate는 id를 다시 매긴다.
4. **면적 합**: 마이크로㎡ 정수 비교(`area-limit.ts` 규약)·허용오차 없음·자동 보정 금지.
5. **필지 1건**: ⑭ 매퍼가 `parcels` 키를 만들지 않는다.

## 8. 알려진 한계

- **세액**: 단건 `calculateTransferTax`는 한 필지가 비사업용과 그 외로 나뉘면 §104⑤ 후단 「1호 vs 2호 큰 값」으로 계산한다(`computePartialNblTax`). R3 시료에서 판정 비율은 0.4로 바뀌지만 세액은 합산과 같았다(192,330,000원). 이번 변경 이전부터의 동작이며 이 PR은 판정·결과 카드를 바로잡는다.
- 입력 단계 390px 페이지 전체 가로 스크롤 81px — 필지별 OFF에서도 같은 기존 문제(별건).
- 미해결: 규칙 §83의4 재대조 · 12호 기준면적 여부 · 이월과세 취득일(`nblAcquisitionDateOf`) × 필지별 모드 · 공유 지분 refine에서 면적 합 규칙이 지분 raw마다 돌 때 UI 통과→API 400 가능성(실측 필요, 세액 오류는 아님) · `inputHash` 영향.
