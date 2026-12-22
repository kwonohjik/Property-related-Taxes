# §164⑦ 3-시점 토글 자동 켜짐 — 사용자가 끈 값이 되살아남 · 공동주택 (계획서 v1.1)

- 작성: 2026-12-22 · 기준 master `6405fc874`
- 계기: 2026-12-22 교재 강남 양코아파트 A동 풀이(취득 1983-06-15 · 단지 국세청 고시 1983년). 「취득 당시 공동주택가격 미공시 (§164⑥·⑦ 3-시점 계산)」 토글이 저절로 켜져서 직접 꺼야 계산이 진행됐다.
- 상태: **Q-1 (a) · Q-2 (a) — 사용자 결정 2026-12-22 「둘다 추천안으로 진행해」** · 구현 §9

## 1. 현상 (throwaway probe 실측 — 2026-12-22)

### 1.1 렌더 probe (vitest jsdom · `CompanionAcquisitionCauseSection` 마운트 · 매매 · 주택 · 환산)

| # | 시료 | 마운트 전 `usePreHousingDisclosure` | 마운트 후 |
|---|---|---|---|
| P1 | 단독 · 취득 2003-05-01 | false | **true** (자동 켜짐) |
| P2 | P1에서 사용자가 끈 상태(false)로 다시 마운트 | false | **true** (되살아남) |
| P3 | 공동주택(라디오 apartment · 동 101 · 호 1001) · 2003 | false | **true** |
| P4 | 공동주택 · 취득 1983-06-15 · 최초 고시일 빈칸 | false | **true** |
| P5 | 공동주택 · 1983-06-15 · 최초 고시일 1983-02-18 | false | false (억제 — `isPhdEligible` false) |
| P6 | 단독 · 2003 · **실거래가** | false | true (토글은 안 보임 · #2509 이후 무해) |
| P7 | 단독 · 2006-05-01 | false | false |
| P8 | **겸용주택** · 2003 · 끈 상태로 다시 마운트 | false | **true** (되살아남) |
| P9 | 동·호만 있음(라디오 individual) · 2003 | false | **true** |

- 기본값은 `makeDefaultAsset(1).usePreHousingDisclosure === false`다. 「한 번도 건드리지 않음」과 「사용자가 끔」이 같은 `false`라서 구분되지 않는다(P2·P8).

### 1.2 E2E probe (Playwright · 실제 마법사 · 시드 = 매매 주택 2003-01-10 · 환산)

| 단계 | 단독: 스위치 / 저장값 | 공동(동·호 + 라디오 apartment): 스위치 / 저장값 |
|---|---|---|
| 1 진입(③ 펼침) | true / true | true / true |
| 2 사용자가 끔 | false / false | false / false |
| 3 「보유 상황」으로 이동 | — / false | — / false |
| 4 「이전」으로 복귀 | **true / true** | **true / true** |
| 5 새로고침 | **true / true** | **true / true** |

⇒ 끈 뒤 단계를 오가거나 새로고침하면 **다시 켜진다**. 공동주택이 국세청 고시 단지라면 다시 켜진 패널이 최초 고시일을 요구한다. 최초 고시일을 넣으면 「3-시점 환산 대상이 아닙니다 — 끄세요」(⑧ `transfer-tax-validate-phd-general.ts:31-35`)가 나온다. 사용자는 같은 토글을 다시 꺼야 한다.

## 2. 원인 (코드 확인)

`components/calc/transfer/CompanionAcqPurchaseBlock.tsx:220-240`

- `useEffect(..., [acqDatePrePHD])`: 취득일이 2005-04-29 전이면 `usePreHousingDisclosure: true`를 쓴다.
- 의존 배열이 날짜 하나라서 **마운트할 때마다** 한 번씩 돈다. 단계 이동·새로고침·자산 카드 재마운트가 모두 해당한다.
- 억제 조건 확인 결과
  - `!usePreHousingDisclosure` 하나뿐이다.
  - 그래서 사용자가 끈 `false`도 「아직 안 켬」으로 읽는다.
  - 주택 종류(단독·공동)는 보지 않는다(P3·P4·P9).
  - 최초 고시일이 이미 입력되어 있고 `isPhdEligible`이 false일 때만 억제된다(P5).
- 겸용주택도 같은 effect가 켠다(조건 `assetKind === "housing" || isMixedUse` — P8).

## 3. 법령 (KoreanLaw MCP 현행 소득세법 시행령 §164 원문 확인 — 2026-12-22)

- **§164⑦**: 「「부동산 가격공시에 관한 법률」에 따른 개별주택가격 및 공동주택가격…이 공시되기 전에 취득한 주택의 취득당시의 기준시가는 다음 산식에 의하여 계산한 가액으로 한다」. 분자는 「국토교통부장관이 당해 주택에 대하여 최초로 공시한 주택가격」이다.
- **§164⑥**: 「…기준시가가 고시되기 전에 취득한…공동주택의 취득당시의 기준시가」. 분자는 「국세청장이 당해 자산에 대하여 최초로 고시한 기준시가」다.
- 따라서 쓸 조문은 주택 종류에 따라 갈린다.
  - **단독·다가구**: 개별주택가격 첫 공시 전에 취득했으면 §164⑦ 산식을 써야 한다. 2005-04-29 전 취득이면 자동으로 켜는 현행 기본값은 이 조문과 같은 방향이다.
  - **공동주택**: 단지마다 처음 매겨진 가격(국세청장 고시 기준시가 또는 국토부 공시 공동주택가격)의 날짜가 다르다. 취득일(1984.12.31. 이전 취득은 의제취득일 1985.1.1.) 현재 이미 고시가 있었으면 §164⑥·⑦ 대상이 아니고, 그 고시 가격을 취득시 기준시가로 쓴다(§164③ 직전 기준시가). 국세청 공동주택 기준시가 첫 고시일은 1983.2.18.이다(사용자 제공 V-1 — memory `project_phd_non_estimated_dead_end_plan`).
- 2005-04-29 전에 취득한 공동주택 가운데 국세청 고시 단지가 얼마나 되는지는 **확인 필요**다. 저장소에 자료가 없다. 그래서 공동주택에서 「켜짐」과 「꺼짐」 중 어느 기본값이 더 자주 맞는지는 단정하지 않는다.

## 4. 범위와 이미 결정된 것

- 이전 결정 phd-appraisal-dead-end Q-7(2026-10-24 「자동 ON 유지」)
  - 그때 질문은 「effect에 **방식(환산) 조건**을 추가할까」였다. 이번 질문과 다르다.
  - 그 결정(방식 축은 읽는 쪽 술어 `phdFlagEffective`가 해결)은 그대로 둔다. P6처럼 실거래가에서 켜지는 것은 이번 범위가 아니다.
- 이월과세(`CarryoverEstimationSection`)는 자기 패널이 렌더 사본에만 플래그를 넣는다. 이 effect와 관계없다.
- 세액 산식·④·⑧·⑫는 바꾸지 않는다.
- 저장값 `usePreHousingDisclosure`의 뜻도 바꾸지 않는다.

## 5. 사용자 결정

### Q-1 사용자가 끈 값을 어떻게 지킬까 (단독·공동·겸용 공통)

| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| **(a) ★ 1회 래치 필드** | 폼 전용 `phdAutoOnApplied: boolean`을 추가한다(기본 false, ④ 미전송). effect는 `!phdAutoOnApplied`일 때만 돌고, 켤 때 `{ usePreHousingDisclosure: true, phdAutoOnApplied: true }`를 한 patch로 쓴다. 자산 종류를 바꿔 토글이 사라질 때 리셋(`housing-flag-reset.ts:92-93`)은 두 키를 함께 false로 한다. | 수정이 effect 1곳 + 리셋 1곳 + 기본값으로 모인다. 겸용 토글 2곳(`MixedUseAssetMajorStdPrice`·`MixedUseLegacyStdPrice`)은 건드리지 않는다. | 필드 1개가 늘어난다. 끈 뒤 취득일을 2010 → 2003으로 다시 바꿔도 다시 켜지지 않는다(이미 한 번 켰기 때문). |
| (b) 「사용자가 끔」 표지 필드 | `phdAutoOnDeclined`를 토글 3곳(일반 1 · 겸용 2)의 OFF 이벤트에서 true로 둔다. | 「사용자가 끔」이라는 뜻이 직접 드러난다. | 쓰는 곳이 3곳으로 흩어진다. 나중에 토글을 하나 추가하면 놓칠 수 있다. |
| (c) 이벤트로 옮김 | effect를 없애고 취득일 입력 onChange에서 켠다. | effect 예외가 사라진다. | 양도세 화면 컴포넌트(`components/calc/transfer`·`app/calc/transfer-tax`)에서 `acquisitionDate:`를 쓰는 줄이 53곳이다(grep · 토지·피상속인·증여자 취득일 제외). 판정 메뉴 넘기기·이력 복원처럼 입력 이벤트가 없는 경로에서는 단독주택도 켜지지 않아 §164⑦을 놓친다. |
| (d) 기본값을 undefined로 | 3-상태(미정/켬/끔)로 만든다. | 필드가 늘지 않는다. | `migrate-rental-split.ts:496`이 undefined → false로 채운다. 옛 세션·이력이 모두 「사용자가 끔」으로 읽혀 단독주택 자동 켜짐이 사라진다. |

- 옛 세션·이력에는 새 필드가 없다(undefined = false). 마운트할 때 한 번은 현행처럼 켜지고, 그 뒤에는 지켜진다. 이것은 현행보다 나빠지지 않는다.

### Q-2 공동주택은 처음부터 켤까

| 안 | 내용 | 비고 |
|---|---|---|
| **(a) ★ 공동주택으로 판정된 자산은 켜지 않는다 + 꺼진 토글에 안내** | effect 조건에 `resolveHousingKind(asset) !== "apartment"`를 추가한다. 판정 신호: PHD 라디오 apartment · 상속 주택 구분 · 동·호 둘 다 — `lib/calc/phd-housing-term.ts:70-79`, 배율 초과 카드·⑧이 쓰는 단일 정의. 공동주택이면 토글 설명에 「취득일(1984.12.31. 이전 취득은 1985.1.1.) 현재 이 단지에 국세청장 고시 기준시가나 공동주택가격이 없었으면 켜세요. 있었으면 끈 채로 그 가격을 취득시 기준시가에 넣습니다(§164③·⑥·⑦)」를 붙인다. | 강남 교재 사례처럼 국세청 고시 단지는 한 번도 끌 필요가 없다. 고시가 없던 단지는 사용자가 켜야 한다. 꺼 두고 계산해도 ⑧이 막지 않는다. 대신 취득시 기준시가 칸이 필수라 빈 값으로는 진행되지 않는다. |
| (b) 현행 유지(공동주택도 켬) | Q-1만 고친다. 끄면 그대로 남는다. | 국세청 고시 단지는 한 번 끄면 된다. |

- (a)의 한계는 주소 검색(동·호)보다 취득일을 먼저 넣은 경우다. 그때는 effect가 이미 켰고 래치가 섰으므로, 공동주택으로 판정된 뒤에도 켜진 채 남는다. 사용자가 한 번 끄면 그 값이 유지된다. 주소 이벤트에서 다시 끄는 것은 넣지 않는다. 사용자가 켠 값을 이벤트가 덮어쓰지 않게 하려는 것이다.
- 겸용주택에는 공동주택이 없다(사용자 결정 — 재제안 금지). 그래서 Q-2는 일반 주택 토글에만 해당한다.

## 6. 구현 계획 (★안 기준 · PR 1개)

| 단계 | 파일 | 내용 | 확인 |
|---|---|---|---|
| 1 | `lib/stores/calc-wizard-asset-acq-conversion.ts` · `calc-wizard-asset-factory.ts:252` | `phdAutoOnApplied: boolean`(폼 전용, 주석에 「④⑧⑫ 미사용」) · 기본 false | tsc |
| 2 | `CompanionAcqPurchaseBlock.tsx:220-240` | 조건에 `!phdAutoOnApplied`(Q-1) · `resolveHousingKind !== "apartment"`(Q-2) 추가 · patch에 래치 | 렌더 anchor P1~P9 |
| 3 | `housing-flag-reset.ts:92-93` | 리셋 patch에 `phdAutoOnApplied: false` | 기존 reset anchor |
| 4 | `CompanionAcqPurchaseBlock.tsx:483-502` ToggleCard | 공동주택이면 `description` 안내(Q-2 a) | 렌더 anchor |
| 5 | E2E `e2e/phd-auto-on-user-off.spec.ts` | §1.2 표 반전: 끔 → 이동·복귀·새로고침 후에도 false · 공동주택 진입 false + 안내 · 단독 진입 true(긍정 짝) | 뮤테이션 |

- **14지점**: ①②만 해당한다(폼 필드·기본값). ③ normalize는 undefined를 falsy로 읽으므로 추가하지 않는다. 이 판단은 Do에서 `migrate*` 경유 시드로 실측한다. ④⑤~⑭에는 닿지 않는다(표시·입력 축). 키 커버리지 가드 테스트가 AssetForm 키를 전수 분류하는지는 **확인 필요**다. Do에서 grep과 실행으로 확인한다.
- **기존 테스트 영향(예상 — Do에서 실측)**
  - `transfer-land-part-cause.d2.predo.render.test.tsx` C15 긍정 짝(새 자산 2003 → 자동 ON)은 그대로 통과해야 한다.
  - `e2e/transfer-phd-non-estimated-mode.spec.ts` PH-4(날짜 직접 입력 → 자동 ON 발화)도 같다.
  - 동·호를 채운 시드로 자동 ON을 기대하는 테스트가 있으면 Q-2 (a)에서 반전된다. 목록은 Do 첫 단계에서 실행해 확정한다.
- **뮤테이션**: 래치 조건 제거 시 E2E·anchor 실패, 공동주택 조건 제거 시 실패, 리셋의 래치 해제 제거 시 실패 — 각각 1건 이상 확인.
- 예상 소요: 구현·anchor 1~1.5시간 + E2E·회귀 1시간.

## 7. 확인 필요

- V-1: 2005-04-29 전 취득 공동주택 중 국세청 고시 단지의 비율 — 자료 없음(Q-2 판단 근거로만 쓰고, 단정하지 않는다).
- ~~V-2: AssetForm 키 전수 가드 유무~~ — 종결(§9: grep 0건 · tsc 0건).

## 8. 검증 기록

- probe 원본(세션 한정): scratchpad `zz-probe-phd-auto.test.tsx` · `zz-probe-phd-auto.spec.ts` · 로그 `phd-auto.log` · `phd-auto-e2e.log`. 저장소에서는 삭제했다.
- §164⑥·⑦ 원문: KoreanLaw MCP `get_law_text`(소득세법 시행령 제164조, 시행 2026-12-03 본).

## 9. 구현 (2026-12-22 · Q-1 a · Q-2 a)

| 파일 | 변경 |
|---|---|
| `lib/stores/calc-wizard-asset-acq-conversion.ts` · `calc-wizard-asset-factory.ts` | `phdAutoOnApplied?: boolean`(폼 전용 · 기본 false). 선택 필드로 둬 기존 자산 리터럴·옛 세션(키 없음 = falsy)이 그대로 통과한다. |
| `components/calc/transfer/CompanionAcqPurchaseBlock.tsx` | effect 조건에 `!phdAutoOnApplied` · `!phdApartmentKnown`을 추가했다. 켤 때 `{ usePreHousingDisclosure: true, phdAutoOnApplied: true }`를 한 patch로 쓴다. 공동주택이면 토글 `description`에 안내를 붙인다. `phdApartmentKnown = !isMixedUseHouse && resolveHousingKind(asset) === "apartment"`. |
| `lib/calc/phd-housing-term.ts` | `PHD_APARTMENT_TOGGLE_HINT`(안내 문구 단일 정의 — 화면·anchor·E2E가 같은 상수를 읽는다) |
| `components/calc/transfer/asset-sections/housing-flag-reset.ts` | 자산 종류 전환 리셋이 래치도 함께 false로 돌린다 |

- 14지점: ①②만 바뀌었다. ③ normalize는 추가하지 않았다(선택 필드 · falsy). ④⑤~⑭는 그대로다. V-2(키 전수 가드)는 `Record<keyof AssetForm` · `satisfies Record<keyof AssetForm` grep 0건이고, tsc도 0건이다.
- 테스트
  - anchor `__tests__/calc/phd-auto-on-user-off.anchor.test.tsx` 11건: §1.1 P2·P3·P4·P8·P9 반전, 긍정 짝 A1·A4·B5, 옛 세션 A3, 리셋 A6.
  - E2E `e2e/phd-auto-on-user-off.spec.ts` AO-1·AO-2: §1.2 표 반전.
- 뮤테이션(모두 실패 확인)

  | 뮤테이션 | anchor | E2E |
  |---|---|---|
  | 래치 조건 제거 | 2건 실패 | AO-1 실패 |
  | 공동주택 조건 제거 | 3건 실패 | AO-2 실패 |
  | 래치 쓰기 제거 | 2건 실패 | — |
  | 리셋 래치 해제 제거 | 1건 실패 | — |
