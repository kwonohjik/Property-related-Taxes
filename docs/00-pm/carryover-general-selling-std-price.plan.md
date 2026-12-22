# 이월과세 「일반 기준시가 환산」 양도 주택 — 양도시 기준시가가 중과 판정에 닿지 않음 — 수정 계획서

- 작성: 2026-12-22 · 상태: **구현 완료 — 결정 Q-1 a · Q-2 a 확정(2026-12-22, 사용자 결정 — 권고안)** · 검증 깊이 **L3**(세액이 바뀌는 경로가 있다)
- 발견 경위: 교재 사례(상암동 1643 상암월드컵파크 3단지 307동 — 부 → 자 증여 2021.06.19., 자 양도 2026.02.16., 이월과세 + 일반 기준시가 환산) 풀이.
  결과 화면에 「양도 주택의 양도 당시 기준시가가 입력되지 않아 1억원 이하 중과배제(소득세법 시행령 §167의10①9호) 해당 여부를 판정하지 못했습니다」가 떴다.
  이월과세 카드에 양도시 기준시가 636,000,000원을 넣었는데도 그랬다. 그 사례 세액(45,262,901)은 유예(§167의10①12의2)로 일반세율이라 변하지 않는다.
- 선행 계획서: `calc-selling-house-std-price-value-region.plan.md`(양도 주택 기준시가 단일 leaf 도입) · `bg-market-selling-std-price-o5.plan.md`(부담부증여 시가 모드 O-5).
  두 문서 모두 이월과세(`carryover_gift`)를 **범위 안·밖 어느 쪽으로도 다루지 않았다**(문서 grep 0건) — 의도된 제외가 아니라 누락이다.

## 1. 결함

같은 사실(양도 주택의 양도 당시 기준시가)을 받는 칸이 이월과세 일반 환산에서는 **둘**이다.

1. 이월과세 카드의 `carryover.donorStandardPriceAtTransfer`(환산 분모 · ⑧ 필수)
2. ② 양도정보의 「양도 당시 기준시가」(`asset.standardPriceAtTransfer` — `SellingStdPriceField`)

환산은 1번만 쓰고, 중과 판정의 양도 주택 행은 2번만 읽는다. 사용자가 1번만 채우면(교재 풀이도 그랬다) 그 결과는 다음과 같다.

- **지역기준(서울 등)**: 2번은 선택 칸이라 비어도 통과한다. 그러면 양도 주택 행 `officialPrice = 0`이 되어 9호(1억 이하) 판정 불가 경고가 뜨고 **중과가 그대로 적용된다**. 양도시 기준시가가 1억 이하인 주택이면 9호 배제를 놓쳐 **세액이 과다**하다(§1.2 G-low).
- **가액기준(조정대상지역이던 지방)**: 2번이 ⑧ 필수라 **같은 값을 두 번 입력**해야 한다. 두 값이 다르면 환산과 중과 판정이 서로 다른 기준시가를 쓴다.

### 1.1 경로 (실측 인용 · origin/master 2ae8bf6e9)

| 층 | 위치 | 동작 |
|---|---|---|
| ④ 환산 | `lib/calc/transfer-tax-api-carryover.ts:115-127` | `estimationMode === "general"`이면 `donorStandardPriceAtTransfer`로 최상위 `standardPriceAtTransfer`를 덮어쓴다(교재 사례 본문 636,000,000) |
| ④ 엔진 leaf | `lib/calc/engine-std-price-at-transfer.ts:50` | `isCarryoverGeneral` → `carryover.donorStandardPriceAtTransfer` |
| ④ 중과 행 leaf | `lib/calc/selling-std-price-scope.ts:66-71` `sellingHouseStdPriceAtTransfer` | `asset.standardPriceAtTransfer` · PHD 칸 · 상속 3시점 칸만 읽는다 — **이월과세 칸을 읽지 않는다** |
| ④ 양도 주택 행 | `lib/calc/transfer-tax-api-houses.ts:194` | `officialPrice: sellingHouseStdPriceAtTransfer(primary)` → 교재 사례 본문 `houses[selling].officialPrice = 0` |
| ⑤ 중복 칸 | `components/calc/transfer/asset-sections/AssetSectionTransfer.tsx:88-99` · `selling-std-price-scope.ts:109-117` `sellingStdPriceInputElsewhere` | 매매 환산(`purchaseEstimatedFieldShown`)·PHD·의제취득일 전 환산은 「다른 칸이 이미 받는다」로 숨기는데, **이월과세 일반 환산은 목록에 없다** → 2번 칸이 따로 뜬다 |
| ⑧ | `lib/calc/transfer-tax-validate-asset.ts:433-436` → `sellingStdPriceIssue`(`selling-std-price-scope.ts:120-130`) | 가액기준이면 2번을 요구한다. 이 검사는 이월과세 검증(`validateAssetAcquisition`)보다 **먼저** 돈다 |
| 엔진 | `lib/tax-engine/multi-house-surcharge.ts:538-548` · `multi-house-surcharge-exclusion.ts:89-92` | 행 값 0 = 판정 불가 → 9호 배제 없이 경고 |
| 연쇄 | `lib/calc/selling-house-12ho-9ho.ts:42-56` | 9호 단서(정비구역 소재) 질문의 노출·전송도 같은 leaf를 쓴다 → 지금은 이월과세 일반 환산에서 그 질문이 열리지 않는다 |

🔴 **정정(구현 중 재측정)**: PHD·APD 이월과세 모드도 같은 결함이다. 처음 probe는 store에 `usePreHousingDisclosure: true`를 넣어 「정상」으로 잘못 읽었다.
실제 화면에서 그 플래그는 꺼져 있다(`CarryoverEstimationSection`이 렌더 사본에만 켠다 — `phd-toggle-scope.ts` `carryoverPhdMode` 주석). 플래그 없이 재측정하면 `phdFlagEffective = false` · `leaf = 0` · `elsewhere = false`이다(② 칸이 따로 뜬다).
⇒ 축은 `carryoverPhdMode`(④ `phdPayloadActive`가 `preHousingDisclosure`를 싣는 술어)다. leaf·⑤·⑧이 그 술어도 본다.

### 1.2 실측 (2026-12-22 · throwaway probe(삭제함) — `callTransferTaxAPI` 본문 → `/api/calc/transfer` route)

공통: 서울 마포구 상암동(1144012700) · 2주택(명부 1행 · 서울) · 조정대상지역 · 부 → 자 증여(직계존비속 · 별도 세대) · 증여 등기 2021-06-19.

| # | 양도일 | 환산 방식 | 이월과세 칸 양도시 기준시가 | ② 칸 | 양도 행 `officialPrice` | 판정 | 총세액 |
|---|---|---|---|---|---|---|---|
| 교재 | 2026-02-16 | 일반 | 636,000,000 | 비움 | **0** | 유예(일반세율) + 9호 판정 불가 경고 | (교재 사례 45,262,901 — 결론 불변) |
| G-low | 2026-06-01 | 일반 | 90,000,000 | 비움 | **0** | **2주택 중과 +20%p** + 9호 판정 불가 경고 | **31,722,532** |
| G-low 수정 모의 | 2026-06-01 | 일반 | 90,000,000 | 90,000,000 | 90,000,000 | 9호 배제 → 일반세율 | **10,005,600** (⑧이 정비구역 질문을 요구) |
| PHD-low | 2026-06-01 | PHD | (PHD 카드 칸 90,000,000) | 비움 | **0** (실제 화면 상태 — 위 정정) | 일반 환산과 같은 결함 | — |
| APD-low | 2026-06-01 | APD | (PHD 카드 칸 90,000,000) | 비움 | **0** | 같은 결함 | — |

⇒ G-low에서 과다 세액은 **21,716,932원**이다. ② 칸을 채우면 지금도 맞게 계산되므로 엔진은 정상이고, 결함은 클라이언트 leaf(④·⑤·⑧)에 있다.

## 2. 수정 설계

### 2.1 술어 단일화 — `isCarryoverGeneralEstimation(asset)`

`transfer-tax-api-primary-context.ts:127-133`의 `isCarryoverGeneral` 식을 leaf 하나로 뺀다(같은 식 · 파트 이월과세 건물·재개발 §166③ 제외 포함).
`primaryAcquisitionModeFlags`는 이 leaf를 부르도록 바꾼다(동치 — 본문 불변).
⚠️ 순환 import 확인: `selling-std-price-scope.ts`는 이미 `transfer-land-part-cause`·`redev-acquisition-price-source`를 import한다. 새 leaf는 `partCarryover`·`isRedevCarryoverDonorBasis`만 쓰므로 순환이 생기지 않는지 tsc와 vitest로 확인한다.

### 2.2 ④ leaf — `sellingHouseStdPriceAtTransfer`

```ts
if (isCarryoverGeneralEstimation(asset)) return parseAmount(asset.carryover?.donorStandardPriceAtTransfer ?? "");
```

PHD 분기는 `phdFlagEffective(asset) || carryoverPhdMode(asset)`로 넓히고, 일반 환산 줄은 그 **뒤**에 둔다 — ④ `primaryEngineStdPriceAtTransfer`가 `usesPhd`를 먼저 보는 순서와 같다(두 이월과세 모드는 `estimationMode`로 배타다).
이 한 줄로 양도 주택 행(`transfer-tax-api-houses.ts:194`), 명부 없는 구성의 전용 키(`sellingHouseStdPricePayload`), 함께 양도의 주 자산(`multi-transfer-property-payload.ts:386`), 9호 단서 질문(`selling-house-12ho-9ho.ts`)이 함께 따라온다.

### 2.3 ⑤ 중복 칸 숨김 — `sellingStdPriceInputElsewhere`

목록에 `carryoverPhdMode(asset)`·`isCarryoverGeneralEstimation(asset)`를 더한다(매매 환산 `purchaseEstimatedFieldShown`과 같은 이유 — 같은 사실 칸을 두 개 두지 않는다).

### 2.4 ⑧ 앵커 — `sellingStdPriceIssue`

이월과세 일반 환산이면 `field: "carryover.donorStandardPriceAtTransfer"`, 이월과세 PHD·APD면 `"phdTransferHousingPrice"`를 돌려준다. 이 검사가 이월과세 검증보다 먼저 돌아서, 그대로 두면 숨긴 칸으로 앵커가 간다.
반환 타입의 field 유니온에 그 키를 더한다.

## 3. 사용자 결정 필요

- **Q-1 옛 이력의 두 값이 다를 때** — 이월과세 일반 환산 + ② 칸에도 값이 남은 저장 이력.
  - (a) 권고: 이월과세 칸이 이긴다. 화면에 남는 칸이 그것이고, 환산이 이미 그 값을 쓴다.
  - (b) ② 칸이 이긴다. 옛 이력의 세액은 보존되지만 숨긴 칸이 세액을 정한다.
- **Q-2 ② 칸 처리**
  - (a) 권고: 숨긴다(§2.3). 매매 환산·PHD와 같은 규칙이다.
  - (b) 보이되 이월과세 값으로 미리 채운 읽기 전용 칸으로 둔다.

## 4. 검증 계획

1. anchor `__tests__/calc/carryover-general-selling-std-price.anchor.test.ts`
   - leaf: 교재 사례 폼 → `sellingHouseStdPriceAtTransfer = 636,000,000` · 본문 `houses[selling].officialPrice = 636,000,000`.
   - 세액: G-low → 9호 배제 · 총세액 10,005,600(§1.2 수정 모의 실측은 정비구역 미답 상태 — 「아니오」로 답해도 같은지 이 anchor에서 확인). 수정 전 31,722,532를 뮤테이션 대조값으로 쓴다.
   - ⑤: `sellingStdPriceInputElsewhere = true`.
   - ⑧: 가액기준 + 이월과세 칸 비움 → 앵커 `carryover.donorStandardPriceAtTransfer`.
   - 회귀 0: PHD·APD 이월과세, 매매 환산, 매매 실가, 파트 이월과세 건물, 재개발 이월과세의 leaf 값이 수정 전과 같다(격자).
2. 뮤테이션: §2.2·§2.3·§2.4를 각각 되돌리면 해당 단언이 실패하는지 확인한다.
3. 기존 테스트: `selling-std-price-scope.test.ts`·`selling-std-price-bg-market.anchor.test.ts`·`phd-non-estimated-method-axis.anchor.test.ts`·`transfer.route.no-roster-selling-std-price.anchor.test.ts`.
4. 브라우저(Playwright · 워크트리 3100):
   - 교재 사례 재계산 → 9호 판정 불가 경고 사라짐 · 총세액 45,262,901 그대로 · ② 칸 없음.
   - G-low → 정비구역 질문이 뜬다 · 답한 뒤 일반세율.

## 5. 범위 밖

- 겸용주택 이월과세 — 겸용은 엔진이 4부분 기준시가에서 직접 만든다(기존 범위 밖과 같다).
- 함께 양도 **컴패니언**의 이월과세 — 양도 주택 행은 주 자산만 싣는다(종전과 같다).
- 판정 메뉴(다주택 중과 판정) — 이월과세 입력이 없다.
- 교재 풀이 중 본 다른 관찰: 양도 주택 행의 `isApartment`가 아파트 주소에서도 false다. 중과 판정 결론에 닿는지는 별건으로 측정한다(측정 전에는 결함으로 단정하지 않는다).

## 6. 구현 결과 (2026-12-22)

- 변경: `lib/calc/carryover-general-estimation.ts`(신규 술어 — `primaryAcquisitionModeFlags.isCarryoverGeneral`이 같은 함수를 부른다) · `lib/calc/selling-std-price-scope.ts`(leaf · ⑤ 숨김 · ⑧ 앵커).
- anchor `__tests__/calc/carryover-general-selling-std-price.anchor.test.ts` 12건 — G-low 정비구역 「아니오」 총세액 10,005,600 · 세율 24%(종전 31,722,532 · 44%).
- 뮤테이션 4종(일반 leaf · PHD leaf · ⑤ 숨김 · ⑧ 앵커) 각각 되돌리면 5·2·3·1건 실패.
- `__tests__/calc` · `__tests__/tax-engine/transfer-tax` · `__tests__/api` 31,925건 통과 · tsc·eslint 0건.
- 브라우저(Playwright · 3100, 교재 상암동): 수정 전 ② 칸 1개 · 양도 행 0 · 9호 경고 있음 → 수정 후 ② 칸 0개 · 양도 행 636,000,000 · 경고 없음 · 총세액 45,262,901 불변.
- 후속(별건 측정 → 수정, 2026-12-22 사용자 지시): 이월과세 PHD·APD ⑧(`transfer-tax-validate-carryover-asset.ts`)은 양도시 가격을 `phdTransferHousingPrice || standardPriceAtTransfer`로 받았는데
  ④ `preHousingDisclosure`는 `phdTransferHousingPrice`만 싣는다(`transfer-tax-api-body-blocks.ts:440`).
  - 실측: ② 칸에만 값(조정·비조정 모두) → ⑧ 통과 · 본문 `transferHousingPrice = 0` · ⑫ 400 「양도시 주택공시가격」(세액 오산은 없음 — 막다른 길).
  - 경로: 옛 이력 · 취득 원인을 바꾸기 전 ② 칸에 남은 값 + 카드 칸 비움(#4588 이후에도 성립).
  - 수정: ⑧의 ② 칸 후퇴 2곳 삭제 — 일반 PHD ⑧(`transfer-tax-validate-phd-general.ts:63`)과 같은 규칙. anchor CS-6(4건 · 후퇴 복원 뮤테이션 시 2건 실패).
  - 브라우저: 수정 전 POST 전송 + 「입력값이 올바르지 않습니다」 → 수정 후 POST 없음 + 「양도시 개별주택가격을 입력하세요」 칸 오류.
