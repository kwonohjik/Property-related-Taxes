# 일괄양도 안분 · 이월과세 C(증여자 쪽 분리)와 증여자 신축 건물(토지 제외)의 안분 키 · 수정 계획서 (V-10)

- 상태: **사용자 결정 2026-12-24 모두 (a) · 구현 §13 · 리뷰 후속 §13.7**
- 버전: v1.1 (v1.0 검토 반영 — 「검토 반영(v1.1)」 절)
- 날짜: 2026-12-24
- 사용자 지시: 「별건 2건 계획서 작성해」 — 2026-12-24 사용자 결정으로 V-5 Q-3(이월과세 C·증여자 신축)이 V-5 PR 범위 밖이 되어, 이 계획서로 따로 다룬다.
- 근거 문서
  - `docs/00-pm/building-std-remaining-fixes.plan.md` — §4 V-5(특히 §4.3 표, §4.5 Q-3, §4.8 「Q-3 해석」), §2.B-3(이월과세 건물 양도시 기준시가 단일화), §5 V-2.
  - 같은 부류의 선례: PR-1(V-7/8) Q-2 a 관례 — ③ 취득 정보에 같은 칸이 있으면 판매 블록은 읽기 전용 합계 + 「③에서 입력」 안내(`components/calc/transfer/BuildingSaleStdParts.tsx:36-46`).
- 인용 기준: 워크트리 `humming-sprouting-mist`, 브랜치 `docs/building-std-followup-plans` = origin/master `5ff184fac`(V-7/8 #4687 · V-5 #4703 · V-2 #4705 · V-6 #4706 머지 뒤). 소스는 고치지 않았다.
- 실측 방법: 화면 패치(`withBuildingStdTotals`) → ⑧(`validateStepDetailed`) → ④(`callTransferTaxAPI`, fetch 캡처) → route `POST /api/calc/transfer`. 세율은 `makeMockRates`(mock). 임시 probe는 실행 뒤 모두 지웠다(§12).
- 세액 영향
  - **증여자 신축 건물(토지 제외) — 있다.** 안분 키가 토지분만이어도 ⑧을 통과하고 결정세액이 6,840,441원 많다(시료). 주 자산·두 번째 이후 자산 모두 같다.
  - **이월과세 C(주 자산) — 없다.** 함께 양도가 있으면 ⑧과 ⑫가 모두 막는다. 단건에는 자산 간 안분이 없다.

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 증여자 신축 건물(토지 제외)의 일괄양도 안분 키를 판매 블록 두 칸(토지 공시지가 + 건물 기준시가)으로 받을지 | **(a)** V-5 술어에서 증여자 신축 제외를 없앤다(한 줄 삭제 · 새 import 없음) |
| Q-2 | 이월과세 C(주 자산) + 함께 양도의 화면(⑧이 막은 상태에서 ㎡당 칸이 두 번 보임) | **(a)** 고치지 않는다 — 세액 영향 0 |
| Q-3 | 화면 문구 「§166⑥ 단서」(영 §166⑥에는 「다만」 단서가 없다)를 이번 PR에서 고칠지 | **(a)** 별건으로 둔다 |
| Q-4 | §2.B-3(이월과세 건물의 안분 키와 환산 분모 이중 입력)과 묶을지 | **(a)** 묶지 않는다 |

공통 관례(다시 묻지 않음): 옛 저장값은 ⑧이 부분 칸을 지목해 막는다(V-5 Q-4 a 등). 합계는 자산 패치 시점에 `withBuildingStdTotals`가 쓴다(useEffect 미러링 아님). ④·⑥·⑫·⑬·⑭는 바꾸지 않는다.

## 검토 반영(v1.1)

- §4.1 「수정 후 예상」: 조회만 한 옛 키 300M의 ⑧ 문구를 STALE → **건물분 입력 요구 문구**로 고쳤다. 종전 위젯은 건물분 칸을 그리지 않아 옛 기록은 「㎡당 있음 · 건물분 빈칸」이다(v1.1 probe).
- §4.4: 「㎡당은 있고 건물분이 빈 옛 기록 → 건물분 칸 · 입력 요구 문구」를 첫 분기로 넣었다. §6.1 DB3을 DB3a(건물분 빈칸 · 입력 요구 문구)와 DB3b(부분 칸 둘 다 · STALE)로 나눴다. §7 M-1·M-2, §10, V-2도 맞췄다.
- 줄 번호 정정: `CompanionSaleModeBlock.tsx` `:172-174` → `:177-178`, `:135-198` → `:136-199`, `:331-333` → `:332-334`(§1.3 · §1.4 · §2.1 · §4.1 · §4.3). `transfer-tax-validate-asset.ts` 주석 `:429` → `:430`(주석 원문 「의제취득일 전·이월과세 C·증여자 신축 제외」로 고쳐 적음).
- §1.5: C 시료 전체 입력을 적고 다시 쟀다. 함께 양도의 ⑧ 첫 오류 `carryoverDonorSplit` 1건 · route 400 `landCarryoverPart`는 재현했다. v1.0의 단건 233,910,000은 기록된 입력으로 재현하지 못해 V-10으로 남기고 v1.1 시료 값(140,448,235)을 적었다.
- Q-3: 빠진 주석 6곳(`app/` 2곳 · `BuildingSaleStdParts.tsx:5` · E2E 머리 주석 2곳 · anchor 머리 주석 1곳)과 `bundled-sale-apportionment.ts:83`을 더했다. (b) 설명을 「`BuildingSaleStdParts.tsx:62`와 `TransferStdPriceCards.tsx:117`을 새로 보게 된다」로 고쳤다. 구분 기재의 「§166⑥ 본문」 인용 2곳은 별건에서 같이 볼 항목으로 적었다(V-11). 추천 (a)는 그대로다.
- §12: 없어진 `zz-probe-v9-*` 서술을 고치고 v1.1 probe 기록을 더했다.
- 결정 색인(Q-1 ~ Q-4)과 추천은 바뀌지 않았다.

## 0. 한 줄 요약

V-5는 「③ 카드(`TransferStdPriceCard`)가 같은 양도시 부분 칸을 이미 그린다」는 이유로 이월과세 C와 증여자 신축을 술어에서 뺐다(`lib/calc/building-std-two-parts.ts:87`, `:103-104`). 그런데 증여자 신축 쪽 ③ 카드는 **일체 주택에서만** 그려진다(`components/calc/transfer/CarryoverDonorBuiltSection.tsx:95`). 그래서 건물(토지 제외)은 양도시 부분 칸이 어디에도 없고, 판매 블록에 종전 위젯(토지 조회 → 총액 = 토지분)만 남아 V-5가 고친 결함이 그대로 있다. 이월과세 C는 함께 양도에서 ⑧·⑫가 막아 세액에 닿지 않는다.

## 1. 결함과 현상 (실측)

### 1.1 결론 표

| 경로 | ⑧ | ⑫ route | 세액 영향 | 판매 블록 | ③ 카드의 양도시 부분 칸 |
|---|---|---|---|---|---|
| 이월과세 C · 주 자산 · 함께 양도(안분·구분 기재 모두) | **막음**(field `carryoverDonorSplit`) | **400**(fieldErrors `landCarryoverPart`) | **0** | 종전 위젯 | 있음(축 A 카드) → ㎡당 칸이 화면에 2개 |
| 이월과세 C · 단건 | 통과 | 200(v1.1 시료 결정세액 140,448,235 · v1.0의 233,910,000은 시료 불완전으로 재현 못 함 — V-10) | 자산 간 안분 없음 | 「구분 기재」 강제 | 축 A 카드(다른 값) |
| 이월과세 C 잔재 · 두 번째 이후 자산 | V-5에서 해결 | — | V-5에서 해결(§4.8) | 두 칸 | 없음 |
| **증여자 신축 · 건물(토지 제외) · 주 자산** | **통과**(키 = 토지분만) | 200 | **있음** — 결정세액 +6,840,441 | 종전 위젯 | **없음** |
| **증여자 신축 · 건물(토지 제외) · 두 번째 이후 자산** | **통과** | 200 | **있음** — 주 자산과 같은 수치 | 종전 위젯 | **없음** |

### 1.2 증여자 신축 건물 — 결정세액 (route 실측 · 계획서 작성 중 재측정)

시료
- 건물(토지 제외) · 취득원인 이월과세(증여) · 증여 등기 2024-05-01 · 증여자 취득 2022-01-10 · 증여자 신축(신축일 2022-01-10).
- 이월과세 일반 환산: 증여자 취득시 기준시가 2억 · 이월과세 블록의 양도시 기준시가(환산 분모) 3억 4천만 · 증여일 평가액 8억 · 증여세 0 · 직계.
- 면적 100㎡ · 양도시 ㎡당 공시지가 3,000,000 · 양도시 건물 기준시가 4천만.
- 함께 양도: 토지 2020-06-01 매수 1억 · 키 3억. 계약 총액 10억 · 양도일 2026-02-16 · 안분 모드.
- 5년이 되는 날이 2027-01-10이라 소득세법 §114조의2 가산세가 걸린다.

| 증여자 신축 | 건물 키 | 위치 | 술어(주/두 번째) | ⑧ 첫 오류 | 안분 양도가(건물) | 결정세액 | 가산세 | totalTax(지방 포함) |
|---|---|---|---|---|---|---|---|---|
| 켜짐 | 300M(토지분만) | 주 자산 | false / false | **없음(통과)** | 500,000,000 | **191,444,541** | 14,705,882 | **226,765,465** |
| 켜짐 | 300M | 두 번째 자산 | 〃 | **없음(통과)** | 500,000,000 | 191,444,541 | 14,705,882 | 226,765,465 |
| 켜짐 | 340M(토지분 + 건물분) | 주 자산 | 〃 | 없음 | 531,250,000 | **184,604,100** | **15,625,000** | **220,252,010** |
| 켜짐 | 340M | 두 번째 자산 | 〃 | 없음 | 531,250,000 | 184,604,100 | 15,625,000 | 220,252,010 |
| 꺼짐(대조) | 300M | 주·두 번째 | true / true | **`buildingStandardPriceAtTransfer`** | (route 강행 500,000,000) | (191,444,541) | 0 | (210,588,995) |
| 꺼짐(대조) | 340M | 주·두 번째 | 〃 | 없음 | 531,250,000 | 184,604,100 | 0 | 203,064,510 |

- 차이(증여자 신축 켜짐 · 키 300M − 340M): 결정세액 **+6,840,441** · 가산세 −919,118 · totalTax **+6,513,455**. 토지분만인 키는 건물 안분 양도가를 낮추고(5억 vs 5.3125억) 함께 양도한 토지 쪽을 높인다. 자산별 결정세액 분해는 재지 않았으므로 차이의 방향·크기는 이 시료의 값이다.
- 가산세 기준: 3억 4천만 키에서 echo `base 312,500,000`(= 531,250,000 × 2억 ÷ 3억 4천만) · `penalty 15,625,000`. 3억 키는 500,000,000 × 2억 ÷ 3억 4천만 = 294,117,647 × 5% = 14,705,882(직접 측정).
- **증여자 신축 토글 하나로 같은 건물이 「⑧ 차단 + 두 칸」(꺼짐)과 「⑧ 통과 + 종전 위젯 + 세액 차이」(켜짐)로 갈린다.**
- `withBuildingStdTotals(증여자 신축 · 키 300M, { buildingStandardPriceAtTransfer: "40000000" })`는 패치를 그대로 돌려준다(총액을 쓰지 않음 — 술어 밖).
- 결과 객체의 `aggregated.determinedTax`에는 §114조의2 가산세가 빠져 있고 가산세는 `penaltyTax`로 따로 나온다. 법문은 「…양도소득 결정세액에 더한다」이다. 이 표시 축은 이번 범위 밖이다(관찰만 · 결함으로 단정하지 않음 · V-9).

### 1.3 증여자 신축 건물 — 화면 (DOM 실측 · 자산 카드 전체 `CompanionAssetCard`)

| 경우 | data-field `standardPriceAtTransfer` | `standardPricePerSqmAtTransfer` | `buildingStandardPriceAtTransfer` | `split-sale-std-card` | 판매 블록 두 칸 | `donor-built-toggle` | 이월과세 블록 양도시 기준시가 칸 |
|---|---|---|---|---|---|---|---|
| 증여자 신축 · 주 자산 · 안분 | 2 | 0 | 0 | 0 | 없음(종전 위젯) | 1 | 1 |
| 증여자 신축 · 두 번째 자산 · 안분 | 2 | 0 | 0 | 0 | 없음(종전 위젯) | 1 | 1 |
| 증여자 신축 · 구분 기재 | 0 | 0 | 0 | 0 | — | 1 | — |
| 대조: 일반 환산 이월과세(증여자 신축 꺼짐) · 주·두 번째 · 안분 | 0 | 1 | 1 | 0 | 있음(V-5) | 1 | 1 |
| 대조: 실가 이월과세 · 주·두 번째 · 안분 | 0 | 1 | 1 | 0 | 있음 | 0 | 0 |

- `standardPriceAtTransfer` 2개는 종전 위젯 하나가 단 이름 두 개다(`StandardPriceInput`의 `data-field`와 `fieldPricePerSqm` — `components/calc/transfer/CompanionSaleModeBlock.tsx:177-178`).
- **판매 블록과 ③ 카드가 같은 필드를 함께 그리지 않는다.** ③에 양도시 부분 칸이 없다. 그래서 PR-1 Q-2 a 관례(읽기 전용 합계 + 「③에서 입력」)는 이 자산에 해당하지 않고, 판매 블록이 **입력 모드 두 칸**을 그대로 받으면 된다.
- 증여자 신축 토글은 두 번째 자산에도 보인다(`donor-built-toggle` 1). `donorBuiltApplicable`(`lib/calc/donor-built-scope.ts:26-36`)은 `isNonPrimary`를 파트 이월과세·분리 판정에만 넘기므로 건물(토지 제외)에서는 위치와 무관하게 켜진다.

### 1.4 토지 조회가 총액을 토지분으로 덮는 기제 (코드 판독)

- 종전 위젯은 `ApportionedPriceBlock`(`CompanionSaleModeBlock.tsx:136-199`) → `StandardPriceInput`이다. 건물은 `toPropertyKind` = `"building_non_residential"`(`:124-131`)이라 「단가 × 면적」 모드다.
- 조회 결과는 ㎡당 칸에 쓰고, 면적이 있으면 총액에 「㎡당 × 면적」을 쓴다(`StandardPriceInput.tsx:190`, `:200-202`). 건물분이 들어갈 자리가 없다.
- 조회 버튼을 실제로 누르는 측정은 하지 않았다. 「조회 결과 = 300M(3,000,000 × 100㎡)」로 놓고 쟀다(V-1 · E2E로 확인).

### 1.5 이월과세 C · 주 자산 · 함께 양도 (조사 probe 실측)

v1.0 시료(조사 probe): 건물(토지 제외) · 이월과세 · C 켬 · 증여 등기 2018-06-01 · 건물 증여자 취득 2005-06-01 2억 · 토지 증여자 1995-03-01 5천만 · 100㎡ · 양도시 ㎡당 3,000,000 · 건물분 4천만 · 총액 340M. 함께 양도 토지는 1.2와 같다. **이 기록에는 C 필수 칸(파트 양도가액 · 증여세 칸 · 파트 취득가액)이 빠져 있어 단건 결정세액 233,910,000을 다시 재현하지 못했다(V-10).**

v1.1 시료(검토 probe · 전체 입력 — C1 anchor는 이것을 쓴다):
- 자산: `assetKind: "building"` · `acquisitionCause: "carryover_gift"` · `carryoverDonorSplit: true` · `transferType: "regular"` · `useEstimatedAcquisition: false` · 취득일 2018-06-01 · 취득·양도 면적 100㎡.
- 건물 쪽 `carryover`: 증여 등기 2018-06-01 · 증여자 취득 2005-06-01 · 증여자 취득가 200,000,000 · 산출 증여세 `giftTaxCalculated` 0 · 증여세 과세표준 `giftTaxBase` 500,000,000 · 직계 · 증여자와 같은 세대 아님.
- 토지 쪽 `landCarryover`: 증여자 취득 1995-03-01 · 증여자 취득가 50,000,000.
- 파트 취득가액(증여일 평가): 토지 `landAcquisitionPrice` 300,000,000 · 건물 `buildingAcquisitionPrice` 200,000,000.
- 양도가액 구분: `saleSplitMode: "actual"` · 토지 800,000,000 · 건물 200,000,000(단건 · `actualSalePrice` · 계약 총액 10억). 함께 양도에서는 토지 400,000,000 · 건물 100,000,000(구분 기재 모드는 `actualSalePrice` 500,000,000 · 함께 양도 토지도 500,000,000).
- 양도시 기준시가: ㎡당 3,000,000 · 건물분 40,000,000 · 총액 340,000,000 · `landStandardPriceAtTransfer` 300,000,000.
- 양도일 2026-02-16 · 신고일 2026-04-30 · 함께 양도 토지는 1.2와 같다(2020-06-01 매수 1억 · 키 3억).

- 같은 시료 단건: ⑧ 통과(step 0·1 오류 0건) · route 200 · 양도차익 500,000,000 · 결정세액 **140,448,235** · totalTax 154,493,058(시료가 유효하다는 대조 · v1.1 probe).
- 함께 양도(안분 모드·구분 기재 모드 모두): route **400** · `fieldErrors` 키는 `landCarryoverPart` 하나(v1.1 probe).

```
{"code":"INVALID_INPUT","message":"입력값이 올바르지 않습니다","fieldErrors":{"landCarryoverPart":["함께 양도(일괄양도)하는 자산이 있으면 첫 자산의 토지·건물 파트 이월과세를 지원하지 않습니다 — §97의2②3호 세액 비교는 신고 전체의 양도소득 결정세액으로 해야 하는데 단건 비교는 다른 자산과의 §104⑤ 누진 합산·§102② 통산을 볼 수 없습니다 (소득세법 §92③2호·§97의2②3호)"]}}
```

- ⑧ 첫 오류(두 모드 모두 · step 0·1 전체에서 이 1건 — v1.1 시료로 재측정 · 코드 경로 `validate-carryover-asset.ts:34-39` → `validate-split-carryover.ts:101-102`): `{"step":0,"assetIndex":0,"field":"carryoverDonorSplit","message":"자산 1: 함께 양도(일괄양도)하는 자산이 있으면 첫 자산의 토지·건물 파트 이월과세를 지원하지 않습니다 — …"}`.
- 화면(DOM · 주 자산 · 안분): 종전 위젯(data-field `standardPriceAtTransfer` 2) + 축 A 카드(`split-sale-std-card` 1 · `carryover-parts-sale-axis` 1 · ㎡당 1 · 건물분 1). 값 3,000,000인 ㎡당 input이 **2개**(같은 필드 `standardPricePerSqmAtTransfer`)다. 구분 기재 모드에서는 ㎡당 input 1개(중복 없음).
- C를 끈 직후: `withBuildingStdTotals(C, { carryoverDonorSplit: false })` = `{ carryoverDonorSplit: false }`(총액을 다시 쓰지 않음 · `building-std-two-parts.ts:201-205`는 부분 키가 없는 패치를 그대로 둔다). 끈 뒤 술어는 true(V-5 두 칸). 남은 총액 300M이면 ⑧ `buildingStandardPriceAtTransfer`(STALE 문구 — 이 시료는 ㎡당·건물분이 둘 다 있다 · 건물분이 비었으면 §4.4처럼 입력 요구 문구), 빈칸이면 같은 field에 UNRECORDED 문구. 그 칸은 V-5 판매 블록에 있으므로 막다른 길이 아니다.

## 2. 원인 (file:line)

### 2.1 증여자 신축 건물

1. **술어가 뺀다.** `lib/calc/building-std-two-parts.ts:94-106` `buildingStdNonPurchaseSaleTwoPartsApplies`의 `:104` `!donorBuiltOn(asset)`. `donorBuiltOn`(`:77-80`)은 「이월과세 · 증여자 신축 켬 · 일반 환산」이면 true다. 주석 `:76`·`:87`이 「③ 카드가 같은 양도시 부분 칸을 그린다」를 이유로 든다.
2. **그 전제가 건물에서는 틀렸다.** `CarryoverDonorBuiltSection.tsx:95` `const housing = !part && !gb && donorBuiltNeedsHousingSplit(asset) && (!bg || c.donorBuiltType === "new");` · `donor-built-scope.ts:44-46` `donorBuiltNeedsHousingSplit` = `asset?.assetKind === "housing"`. 양도시 부분 칸을 그리는 `TransferStdPriceCard`·`LandBuildingSaleSplitSection`은 `:172` `{housing && (` 안(`:208-220`)에만 있다.
3. **⑤ 판매 블록이 종전 위젯으로 간다.** `CompanionSaleModeBlock.tsx:332-334`의 if가 `buildingStdTransferTwoPartsApplies(…, { isNonPrimary })`가 false라 `BuildingSaleStdParts`로 가지 않는다.
4. **⑧이 키를 검사하지 않는다.** `lib/calc/transfer-tax-validate-asset.ts:431-432` `buildingStdTransferPartsError(a, label, { isNonPrimary: index > 0 })`가 같은 술어를 따른다. 주석 `:430`도 「의제취득일 전·이월과세 C·증여자 신축 제외」라고 적는다.
5. **엔진은 총액만 읽는다**(§2.3) — 키가 토지분만이면 그대로 계산된다.

### 2.2 이월과세 C · 주 자산

- 술어가 뺀다: `building-std-two-parts.ts:103` `!effectiveCarryoverDonorSplit(asset, opts)`.
- C는 두 번째 이후 자산에서 꺼진다: `lib/calc/transfer-land-part-cause.ts:398-399` `if (opts?.isNonPrimary) return false`. 부담부증여에서도 꺼진다(`:402`).
- 함께 양도에서 막는 곳
  - 문구 상수: `lib/tax-engine/transfer-split-part-cause.ts:184-186` `PART_CARRYOVER_COMPANION_MESSAGE`.
  - 판정: 같은 파일 `:536-538` — `if (f.hasCompanions && hasPart) issues.push({ field: hasLand ? "landCarryoverPart" : "buildingCarryoverPart", … })`.
  - ⑫ 호출: `lib/api/transfer-tax-schema-required-refines-2a.ts:673-676` — `refineSplitPartCause(…, { supported: true, hasCompanions: (d.companionAssets?.length ?? 0) > 0 })`.
  - ⑧ 호출: `lib/calc/transfer-tax-validate-carryover-asset.ts:34-39` — `validateSplitCarryoverParts(asset, label, formTransferDate, { hasCompanions: (ctx.form?.assets?.length ?? 0) > 1 })` → `lib/calc/transfer-tax-validate-split-carryover.ts:101-102`(`partCarryoverSupported: !ctx.isNonPrimary`, `hasCompanions`) → 화면 앵커 `:140` `kind === "C" ? "carryoverDonorSplit"`.
- 단건에는 자산 간 안분이 없다
  - `components/calc/transfer/asset-sections/AssetSectionTransfer.tsx:90` — `saleBlockMode = usesSelfComputedTransferPrice(asset) ? "apportioned" : singleMode ? "actual" : bundledSaleMode`. `usesSelfComputedTransferPrice`는 부담부증여만 true(`lib/calc/burdened-gift-transfer-price-scope.ts:44-46`)이고 C는 부담부증여에서 꺼지므로 단건 C의 판매 블록은 항상 「구분 기재」다.
  - `lib/calc/transfer-tax-api.ts:6` 주석: 자산 1개 → 단건 엔드포인트, 2개 이상 → 묶음 엔드포인트.
  - 단건 C의 `saleSplitMode: "apportioned"`는 토지·건물 파트 사이의 축 A 안분이고, 그 칸은 C의 ③ 카드(`CarryoverPartsSaleAxis.tsx:49-61` → `LandBuildingSaleSplitSection.tsx:135-141`)가 받는다. 판매 블록 키와 다른 값이다.

### 2.3 엔진이 안분 키로 읽는 값

- 주 자산: ④ `lib/calc/transfer-tax-api-bundled.ts:63-68` `standardPriceAtTransferForApportion = parseAmount(primary.standardPriceAtTransfer)`(지분이면 `applyRatio`) → route `app/api/calc/transfer/bundled-apportionment.ts:146` `standardPriceAtTransfer: primary.standardPriceAtTransferForApportion ?? 0`.
- 두 번째 이후 자산: `lib/calc/engine-std-price-at-transfer.ts:37-40` `assetStdPriceAtTransferInput` → `lib/calc/transfer-tax-api-companion-payload.ts:355-358` → `bundled-apportionment.ts:171-172` `c.standardPriceAtTransferForApportion ?? c.standardPriceAtTransfer ?? 0`.
- **둘 다 자산의 `standardPriceAtTransfer` 총액이다.** 부분 필드(`standardPricePerSqmAtTransfer`·`buildingStandardPriceAtTransfer`)는 안분 키로 읽지 않는다. 실측 body: 키 300M이면 `standardPriceAtTransferForApportion: 300000000`인데 같은 body의 환산 분모 `standardPriceAtTransfer`는 340000000이다.
- 환산 분모(이월과세 일반 환산)는 별도 필드 `carryover.donorStandardPriceAtTransfer`다: 주 자산 `engine-std-price-at-transfer.ts:51`.
- 증여자 신축 페이로드(`lib/calc/transfer-tax-api-donor-built.ts:37-53`)는 일체 주택일 때만(`:51`) 양도시 토지분·건물분을 싣는다. **건물(토지 제외)은 부분 필드를 엔진에 보내지 않는다.**
- 가산세 기준(건물 단독 신축): `lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:237-245` — 특례가 없으면 `detail.scenarioA.acquisitionPrice`(안분 양도가 × 증여자 취득시 기준시가 ÷ 환산 분모). 그래서 안분 키가 바뀌면 가산세도 바뀐다(14,705,882 → 15,625,000).

## 3. 법령 근거 (KoreanLaw MCP 본문 · 2026-12-24 조회)

- **「소득세법」 제100조제2항**(법률 · 시행 2026.7.1.): 「제1항을 적용할 때 양도가액 또는 취득가액을 실지거래가액에 따라 산정하는 경우로서 토지와 건물 등을 함께 취득하거나 양도한 경우에는 이를 각각 구분하여 기장하되 토지와 건물 등의 가액 구분이 불분명할 때에는 취득 또는 양도 당시의 기준시가 등을 고려하여 대통령령으로 정하는 바에 따라 안분계산(按分計算)한다. …」
- **「소득세법 시행령」 제166조제6항**(대통령령 · 공포 2026.12.1. · 시행 2026.12.3.): 「법 제100조제2항의 규정을 적용함에 있어서 토지와 건물 등의 가액의 구분이 불분명한 때에는 「부가가치세법 시행령」 제64조제1항에 따라 안분계산 하며, 이를 적용함에 있어「상속세 및 증여세법」 제62조제1항에 따른 선박 등 그 밖의 유형재산에 대해 … 장부가액이 없는 경우에는 「상속세 및 증여세법」 제62조제1항에 따라 평가한 가액을 기준으로 한다.」 — 「다만」으로 시작하는 단서는 없다(뒷부분은 선박 등 유형재산 규정).
- **「부가가치세법 시행령」 제64조제1항제1호**(대통령령 · 시행 2026.4.1.): 「토지와 건물 또는 구축물 등(이하 이 조에서 "건물등"이라 한다)에 대한 「소득세법」 제99조에 따른 기준시가(이하 이 조에서 "기준시가"라 한다)가 모두 있는 경우: 공급계약일 현재의 기준시가에 따라 계산한 가액에 비례하여 안분(按分) 계산한 금액. 다만, 감정평가가액[…]이 있는 경우에는 그 가액에 비례하여 안분 계산한 금액으로 한다.」
- **「소득세법」 제99조제1항제1호**(법률): 가목 「토지 — 「부동산 가격공시에 관한 법률」에 따른 개별공시지가…」, 나목 「건물 — 건물(다목 및 라목에 해당하는 건물은 제외한다)의 신축가격, 구조, 용도, 위치, 신축연도 등을 고려하여 매년 1회 이상 국세청장이 산정ㆍ고시하는 가액」. 나목에는 딸린 토지 문구가 없다 → 건물(토지 제외) 물건의 기준시가 = 가목 + 나목. 증여자 신축 여부는 이 산정과 무관하다.
- **「소득세법」 제114조의2제1항**(법률): 「거주자가 건물을 신축 또는 증축(…)하고 그 건물의 취득일 또는 증축일부터 5년 이내에 해당 건물을 양도하는 경우로서 제97조제1항제1호나목에 따른 감정가액 또는 환산취득가액을 그 취득가액으로 하는 경우에는 해당 건물의 감정가액(…) 또는 환산취득가액(…)의 100분의 5에 해당하는 금액을 제92조제3항제2호에 따른 양도소득 결정세액에 더한다.」 — 안분 양도가가 환산취득가액을 거쳐 가산세 금액에 닿는 근거.
- **「소득세법」 제97조의2제1항제1호**: 「취득가액은 거주자의 배우자 또는 직계존비속이 해당 자산을 취득할 당시의 제97조제1항제1호에 따른 금액으로 한다.」 · **같은 조 제2항제3호**: 「제1항을 적용하여 계산한 양도소득 결정세액이 제1항을 적용하지 아니하고 계산한 양도소득 결정세액보다 적은 경우」(제1항을 적용하지 않는다). C 차단 문구가 인용하는 조문이다.
- 확인 필요: §92③2호 본문(차단 문구 인용 · 이번 수정과 무관) · 환산취득가액 산식 위임(영 §176의2 · Q-4 판단용) — V-7.

## 4. 설계

### 4.1 증여자 신축 건물 — 술어 확장 (Q-1 (a) · PR 1개)

| 파일 | 변경 |
|---|---|
| `lib/calc/building-std-two-parts.ts:104` | `&& !donorBuiltOn(asset)` 삭제. |
| `lib/calc/building-std-two-parts.ts:76-80` | `donorBuiltOn` 삭제 — 호출처가 `:104` 하나뿐이라(grep: 정의 `:77` · 호출 `:104` · 다른 파일 0) 고아가 된다. |
| 같은 파일 주석 `:65-69`·`:87`·`:92` | 「아래 두 판정」 → 의제취득일 전 하나. `:87` 「이월과세 C(증여자 분리)·증여자 신축(Q-3 · V-10): ③ 카드가 …」 → 「이월과세 C(Q-2 · V-10): 함께 양도에서는 ⑧·⑫가 막고, 단건에는 자산 간 안분이 없다」. `:92` 「이월과세 C·증여자 신축이 꺼진다」 → 「이월과세 C가 꺼진다」. |
| ⑤ `CompanionSaleModeBlock.tsx:332-334` | 코드 변경 없음. 술어를 따라 `BuildingSaleStdParts` 입력 모드(`BuildingSaleStdParts.tsx:47-69`)가 된다 — 비매매라 `buildingTransferPartsInAcqSection`(`building-std-two-parts.ts:237-239` · 매수만)이 false라서다. |
| 기록 `withBuildingStdTotals`(`:184-213`) | 코드 변경 없음. 양도시 술어(`:200`)를 따라 부분 칸 패치 때 합계를 쓴다(`:205`). |
| ⑧ `transfer-tax-validate-asset.ts:428-432` | 코드 변경 없음. 주석 `:430` 「의제취득일 전·이월과세 C·증여자 신축 제외」 → 「의제취득일 전·이월과세 C 제외」. |
| 기존 테스트 | `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V8′(`:149-155`) — 증여자 신축(`built`)이 주·두 번째 모두 false → **true**. 제목과 파일 머리 주석의 Q-3 서술을 고친다. |

- **새 import 0** — `building-std-two-parts.ts`는 leaf만 import한다는 원칙(V-5 §4.8: `donor-built-scope`·`selling-std-price-scope`를 끌어오면 순환 4 → 33 · 284 파일 초기화 순서 오류)을 지킨다. 줄 삭제뿐이라 순환이 늘 수 없다.
- 일체 주택은 자동으로 범위 밖이다 — 술어가 `asset.assetKind === "building"`(`:96`)만 받는다. 일체 주택은 ③ `TransferStdPriceCard`가 받는 쪽이다.
- 엔진·④·⑥·⑫·⑬·⑭ 변경 없음.
- **수정 후 예상**(직접 시뮬레이션은 하지 않았다 — 소스 수정 금지 범위. 근거는 같은 시료에서 증여자 신축만 끈 사례의 실측이며, 수정 후 술어가 그 사례와 같아진다 · V-2):
  - 키 300M(옛 저장값 · 조회만 한 값): ⑧ `buildingStandardPriceAtTransfer`(건물분 입력 요구 문구 — 건물분 칸이 비어 있으므로). 종전 위젯은 ㎡당을 `standardPricePerSqmAtTransfer`에 쓰고(`AssetSectionTransfer.tsx:202-203`) 건물분 칸은 그리지 않으므로(§1.3 · `buildingStandardPriceAtTransfer` 0) 조회만 한 옛 기록은 「㎡당 있음 · 건물분 빈칸 · 총액 300M」이다. 문구는 `building-std-two-parts.ts:264-265` 「양도시 건물 기준시가를 입력하세요 — …」(v1.1 probe 실측 · §12). STALE 문구(`:266-267`)는 건물분까지 있을 때만 나온다.
  - 두 칸 입력 → 총액 340M · ⑧ 통과 · 결정세액 184,604,100 · 가산세 15,625,000 · totalTax 220,252,010. 주·두 번째 자산이 같다.

### 4.2 이월과세 C(주 자산) — 하지 않음 (Q-2 (a))

- 세액 영향 0(⑧·⑫ 차단 · 단건 안분 없음 · 두 번째 자산은 V-5 해결).
- 화면 중복(㎡당 칸 2개)은 ⑧이 막은 상태에서만 보인다. ⑧ 앵커가 C 토글(`carryoverDonorSplit`)로 이동시키고, C를 끄면 V-5 두 칸이 받으며 남은 총액은 ⑧이 건물분 칸을 지목한다(1.5).
- (b)를 고르면: 주 자산 C + 함께 양도 + 안분이면 판매 블록 종전 위젯 대신 안내 한 줄. 술어 쪽에서 C 판정(`effectiveCarryoverDonorSplit` — 이미 `:103`에서 쓰므로 새 import 없음)과 「함께 양도 자산이 있다」를 알아야 한다 — ⑤ props(`singleMode`·`isNonPrimary`)로 받을 수 있다.

### 4.3 14 동기화 지점

| # | 지점 | Q-1 (a) 변경 | 근거 |
|---|---|---|---|
| ① | 폼 상태 타입 | 없음 | 새 필드 없음 — 기존 `standardPricePerSqmAtTransfer`·`buildingStandardPriceAtTransfer`·`standardPriceAtTransfer` |
| ② | initial | 없음 | 〃 |
| ③ | normalize | 없음 | 〃 |
| ④ | API 변환 | 없음 | 총액만 키로 싣는다(`transfer-tax-api-bundled.ts:63-68` · `companion-payload.ts:355-358`) |
| ⑤ | UI 위젯 | 술어를 따라 자동(코드 무변경) | `CompanionSaleModeBlock.tsx:332-334` → `BuildingSaleStdParts.tsx:47-69` |
| ⑥ | 사이드바 | 없음 | 안분 키 집계가 `apportionStdPriceAtTransfer`로 같은 총액을 읽는다(`lib/stores/transfer-per-asset-summary-helpers.ts:150-156`) — 총액이 바르게 기록되면 따라온다 |
| ⑦ | 결과 카드 | 없음 | 엔진 결과 구조 불변 |
| ⑧ | validation | 술어를 따라 자동(주석만) | `transfer-tax-validate-asset.ts:431-432` |
| ⑨⑩ | Zod enum | 없음 | — |
| ⑪ | 취득일 fallback | 없음 | — |
| ⑫ | Zod 입력 객체 | 없음 | — |
| ⑬ | body spread | 없음 | — |
| ⑭ | Route 매핑 | 없음 | `bundled-apportionment.ts:146`·`:171-172` |
| 기록 | `withBuildingStdTotals` | 술어를 따라 자동 | `building-std-two-parts.ts:200`·`:205` · 호출처 `CompanionAssetsSection.tsx:152`(위치 인자 `isNonPrimary: idx > 0`) |

### 4.4 옛 저장값

- 증여자 신축 건물 + 함께 양도 + 안분으로 저장한 이력은 키가 토지분만(조회 결과)이거나 사용자가 직접 넣은 총액이다. 수정 후 다시 계산하면 ⑧이 막는다(공통 관례). 아래 세 경우는 수정 후 술어와 같아지는 「증여자 신축 끔」 대조 시료로 v1.1 probe에서 쟀다(주·두 번째 자산 같음 · §12).
  - **㎡당은 있고 건물분이 빈 옛 기록(가장 흔한 경우 — 종전 위젯으로 조회만 한 기록)** → 건물분 칸(`buildingStandardPriceAtTransfer`) · 「양도시 건물 기준시가를 입력하세요 — …」 입력 요구 문구(`building-std-two-parts.ts:264-265`).
  - 부분 칸이 다 있고 총액이 다르면 → 같은 건물분 칸 · STALE 문구(`:266-267`).
  - ㎡당 칸이 비었으면 → 토지 공시지가 칸(`standardPricePerSqmAtTransfer`)부터 지목한다(`:262-263` · V-5 V6과 같은 헬퍼).
- 그 칸은 수정 후 판매 블록에 있으므로 막다른 길이 아니다.

## 5. 사용자 결정

### Q-1 증여자 신축 건물(토지 제외)의 일괄양도 안분 키를 두 칸으로 받을지

- **(a) 추천 — V-5 술어에서 증여자 신축 제외를 없앤다.** 판매 블록이 입력 모드 두 칸(양도시 토지 공시지가 + 건물 기준시가 + 읽기 전용 합계)이 된다.
  - 이유: ③에 양도시 부분 칸이 없다(DOM 실측). 지금은 키 = 토지분만이어도 ⑧을 통과하고 결정세액이 시료에서 6,840,441원 다르다(주·두 번째 자산 같음). 같은 건물이 증여자 신축 토글 하나로 「⑧ 차단」과 「⑧ 통과 + 세액 차이」로 갈리는 불일치가 사라진다.
  - 비용: 옛 저장 이력이 ⑧에 막힌다(관례). 코드는 술어 한 줄 + 고아 함수 삭제, 새 import 없음.
- (b) 판매 블록은 읽기 전용 합계로 두고, 증여자 신축 ③ 블록에 양도시 두 칸을 새로 만든다.
  - 일체 주택 쪽 모양과 맞지만 ③ 컴포넌트·⑧ 앵커 대상이 늘고, 받는 곳이 판매 블록 하나로 충분한데 위치만 옮기는 것이다. 구분 기재 모드에서는 그 칸이 쓰이지 않는다(엔진이 건물(토지 제외)의 부분 필드를 받지 않음 · §2.3).
- (c) 하지 않는다 — 세액 차이가 ⑧ 통과로 남는다.

### Q-2 이월과세 C(주 자산) + 함께 양도의 화면

- **(a) 추천 — 고치지 않는다.** 세액 영향 0(⑧·⑫ 차단 실측 · 단건에는 자산 간 안분 없음). ⑧ 앵커가 C 토글로 데려가고, C를 끄면 V-5 두 칸이 받는다.
- (b) 화면 정리 — 종전 위젯 대신 「첫 자산의 토지·건물 파트 이월과세는 함께 양도에서 지원하지 않습니다 — 위 오류를 먼저 해결하세요」 한 줄. 막힌 상태에서만 보이는 화면이라 이득이 작고 분기·테스트가 는다.

### Q-3 「§166⑥ 단서」 문구를 이번 PR에서 고칠지

영 §166⑥에는 「다만」 단서가 없다(§3). 근거는 §166⑥ 본문 → 부가령 §64①1호다. V-2 `DerivedSaleStdKey`는 이미 정정했다(`__tests__/components/derived-sale-std-key.anchor.test.tsx`의 「단서」 부재 단언). 남은 화면 문구(grep):
- `components/calc/transfer/BuildingSaleStdParts.tsx:41`, `:62` — Q-1 (a) 뒤 증여자 신축 건물이 `:62` hint를 새로 보게 된다.
- `components/calc/transfer/CompanionSaleModeBlock.tsx:42`, `:195`, `:329`
- `components/calc/transfer/TransferStdPriceCards.tsx:117` — `BuildingSaleStdParts` 입력 모드가 `TransferBuildingStdFields`를 `placement="apportion"`으로 그린다(`BuildingSaleStdParts.tsx:67`). 그 hint가 이 줄이므로 Q-1 (a) 뒤 증여자 신축 건물은 이 문구도 새로 본다.
- 주석(화면 아님): `lib/stores/calc-wizard-form.types.ts:58` · `lib/calc/bundled-sale-mode.ts:7` · `lib/tax-engine/bundled-sale-apportionment.ts:9`, `:83`(「§166⑥ 본문 vs 단서」) · `lib/tax-engine/types/bundled-sale.types.ts:114` · `lib/api/transfer-tax-schema-base-shape.ts:593` · `app/calc/transfer-tax/steps/Step1.tsx:119` · `app/api/calc/transfer/bundled-route.ts:68` · `components/calc/transfer/BuildingSaleStdParts.tsx:5` · `__tests__/calc/building-std-apportioned-two-parts.anchor.test.ts:2` · E2E 머리 주석 `e2e/building-std-apportioned-two-parts.spec.ts:2` · `e2e/bundled-apportion-key-gb-cb.spec.ts:2` · E2E `e2e/transfer-fractional-bundled.spec.ts:139`(문구 단언)
- 별건에서 같이 볼 항목 — 구분 기재(실가) 모드를 「§166⑥ 본문」으로 인용하는 화면 문구: `CompanionSaleModeBlock.tsx:37`, `:319-320`(같은 표기의 주석은 `lib/`·`app/`에 더 있다). 영 §166⑥은 「토지와 건물 등의 가액의 구분이 불분명한 때」의 안분만 정한다(2026-12-24 KoreanLaw MCP 재조회 · §3). 구분 기재의 근거 조문 표기가 무엇이어야 하는지는 확인 필요(V-11).
- grep: `git grep -n "166⑥ 단서" -- ':!docs'` · `git grep -n "166⑥ 본문" -- ':!docs'`(v1.1 · `.claude/plans/` 옛 계획서 사본은 목록에서 뺐다).

- **(a) 추천 — 별건으로 둔다.** 매수·부담부증여 화면에도 걸리고 E2E 문구 단언을 같이 고쳐야 한다. Q-1의 술어 PR과 줄이 겹치지 않는다.
- (b) 이 PR에 포함 — 증여자 신축이 `BuildingSaleStdParts.tsx:62`와 `TransferStdPriceCards.tsx:117`을 새로 보게 되므로 함께 고친다. 범위가 PR-1 매수 화면까지 넓어진다.

### Q-4 §2.B-3(이월과세 건물의 안분 키와 환산 분모 이중 입력)과 묶을지

조사 실측(같은 시료 · 증여자 신축 꺼짐 · 키 340M 고정):

| 이월과세 블록 양도시 기준시가(환산 분모) | ⑧ | 결정세액 | totalTax |
|---|---|---|---|
| 340M | 통과 | 184,604,100 | 203,064,510 |
| 400M | **통과** | **202,716,600** | 222,988,260 |

두 칸(판매 블록 합계 · 이월과세 블록 총액)이 한 화면에 함께 보이고(DOM 실측 — §2.B-3의 「확인 필요」를 닫는다), 둘을 맞춰 보는 검사가 없다.

- **(a) 추천 — 묶지 않는다.**
  - Q-1 (a) 뒤 증여자 신축 건물의 화면은 이미 출하된 「일반 환산 이월과세(증여자 신축 꺼짐)」와 같아진다(§1.3 대조 행). 이중 입력을 새로 만들거나 넓히지 않는다 — 지금도 종전 위젯 + 이월과세 블록 총액으로 이중 입력이다.
  - §2.B-3은 증여자 신축과 무관한 일반 환산 이월과세 건물 전체의 문제다. 바꿀 곳이 다르다(환산 분모 칸 `components/calc/transfer/CarryoverEstimationSection.tsx:163-170` · ④ `engine-std-price-at-transfer.ts:51` · 컴패니언 `topLevelOverrides` · ⑧ 정합 검사).
  - §2.B-3에는 법령 질문이 남는다 — 안분 키의 「기준시가」(부가령 §64①1호 → 소득세법 §99)와 환산 분모의 양도 당시 기준시가(영 §176의2 위임)가 같은 값이어야 하는지. 영 §176의2 본문은 확인하지 않았다(V-7).
  - 묶으면 세액 결함 수정이 §2.B-3의 설계 결정을 기다린다. 위 실측은 §2.B-3 별건 계획의 입력으로 넘긴다.
- (b) 묶는다 — 착수가 §2.B-3 법령 확인과 설계(분모 칸을 키 합계 읽기 전용으로 바꿀지, ⑧ 정합 검사로 막을지)를 기다린다.

## 6. 테스트 계획

### 6.1 anchor — `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts`에 추가(또는 같은 하네스로 새 파일 `building-std-donor-built-apportioned-two-parts.anchor.test.ts`)

시료는 §1.2(증여자 신축 켬 · 토지 동반 · 계약 10억 · 2026-02-16 · 안분).

| ID | 내용 | 수정 전 |
|---|---|---|
| DB1 | 주 자산 · 부분 입력(`typed`) → 총액 340M · ⑧ null · 건물 안분 531,250,000 · 결정세액 184,604,100 · 가산세 15,625,000 · totalTax 220,252,010 | **실패**(술어 false → `typed`가 총액을 쓰지 않음 · 실측 패치 그대로 반환) |
| DB2 | 두 번째 자산(토지가 주) · 같은 값 · `companionAssets[0].standardPriceAtTransferForApportion` 340M | **실패** |
| DB3a | 옛 기록 「㎡당 3,000,000 · 건물분 빈칸 · 총액 300M」(종전 위젯으로 조회만 한 기록) → ⑧ `buildingStandardPriceAtTransfer` · 입력 요구 문구(주·두 번째 각각) | **실패**(⑧ null · v1.1 probe) |
| DB3b | 옛 키 300M + 부분 칸 둘 다(건물분 4천만) → ⑧ `buildingStandardPriceAtTransfer` · STALE 문구(주·두 번째 각각) | **실패**(⑧ null · 실측 결정세액 191,444,541 · totalTax 226,765,465) |
| DB4 | 토지 공시지가 빈칸 → ⑧ `standardPricePerSqmAtTransfer` | **실패** |
| DB5 | 대조 — 일체 주택 증여자 신축은 술어 false(③ `TransferStdPriceCard`가 받는다) | 통과(회귀 가드) |
| DB6 | 단건 · 증여자 신축 · 총액 `""` vs 340M → 결정세액 48,988,870 같음(환산 분모는 이월과세 블록 값) | 통과(면적 패치로 총액이 비어도 무해함 고정) |
| DB7 | 함께 양도 · 구분 기재 · 총액 `""` → ⑧ 통과 · 결정세액 191,444,541 | 통과 |
| C1 | 주 자산 C + 함께 양도(안분·구분 기재) → ⑧ `carryoverDonorSplit` · route 400 `fieldErrors.landCarryoverPart` 문구. 시료는 §1.5의 v1.1 전체 입력 — anchor를 쓸 때 ⑧ 첫 오류가 `carryoverDonorSplit`인지 다시 확인한다 | 통과(Q-2 a 근거 고정) |
| C2 | C를 끈 직후 남은 300M/빈칸 → ⑧ `buildingStandardPriceAtTransfer` STALE/UNRECORDED | 통과 |
| V8′ 갱신 | `built` 주·두 번째 → true | 기존 단언 반전(공유 단언이라 C 쪽 기대값 `false`/`true`는 그대로 둔다) |

- DB6·DB7의 수치는 조사 probe 실측이다(§12).

### 6.2 DOM

- `__tests__/components/building-sale-std-parts.anchor.test.tsx`(`CompanionSaleModeBlock` 단독): 증여자 신축 건물 → `sale-land-std-transfer-persqm` 1 · `split-building-std-transfer` 1 · data-field `standardPriceAtTransfer` 0. **수정 전 실패**(0 · 0 · 2).
- 자산 카드 전체(`CompanionAssetCard` · 주·두 번째 · 안분): `standardPricePerSqmAtTransfer` 1 · `buildingStandardPriceAtTransfer` 1(중복 없음) · `split-sale-std-card` 0. **수정 전 실패**(0 · 0).
- 대조(변화 없음): 주 자산 C 카드(안분) — data-field `standardPriceAtTransfer` 2 · ㎡당 input 2(Q-2 a 고정 — (b)를 고르면 이 행이 바뀐다). 일체 주택 증여자 신축.

### 6.3 E2E (권장)

- `e2e/building-std-apportioned-two-parts.spec.ts`에 BA-4: 증여자 신축 건물 + 토지 함께 양도 · 안분 → 양도시 토지 조회(BA-1의 `**/api/address/standard-price**` mock 재사용) → 건물분 → 합계 340,000,000 → Network body `standardPriceAtTransferForApportion` 340000000. **수정 전 실패**(두 칸이 없다).
- 이 E2E가 §1.4의 「조회 → 총액 = 토지분」 기제(V-1)도 함께 확인한다 — 수정 전 브랜치에서 한 번 돌려 종전 위젯 조회 결과 총액 300,000,000을 기록한다.
- 증여자 신축 토글을 켜려면 이월과세 일반 환산 입력이 먼저 필요하다. `e2e/carryover-donor-built-114-2.spec.ts`의 입력 순서를 재사용할 수 있는지 확인 필요(V-8).

### 6.4 회귀·게이트

- `npx vitest run __tests__/calc/ __tests__/components/ __tests__/api/` · `npx tsc --noEmit`.
- madge 순환: 기준선(V-5 §4.8: 1,132 · 이 파일 4)과 같아야 한다.
- 기존 시료 영향: 증여자 신축 + 함께 양도 + 안분 + 건물(토지 제외)을 쓰는 테스트가 있으면 옛 키가 ⑧에 막힌다. `donorBuilt`와 `contractTotalPrice`/`bundledSaleMode`를 함께 쓰는 파일은 grep으로 40여 개(`__tests__/api/transfer.route.*donor-built*` · `__tests__/calc/carryover-donor-built-114-2.anchor.test.ts` · `__tests__/calc/multi-gb-bg-carryover-donor-built.anchor.test.ts` · `__tests__/lib/calc/multi-transfer-api-sync.test.ts` · E2E `*donor-built*` 등)다. 대부분 일체 주택·일반건물(gb)·부담부증여라 술어 밖일 수 있지만, 실제로 걸리는 파일은 구현 때 술어를 바꾼 뒤 돌려서 확정한다(V-6).

## 7. 뮤테이션 목록 (구현 뒤 각각 원복)

| # | 뮤테이션 | 잡아야 하는 테스트 |
|---|---|---|
| M-1 | `!donorBuiltOn` 복원 | DB1 · DB2 · DB3a · DB3b · DB4 · DOM 두 행 · V8′ |
| M-2 | ⑧ `buildingStdTransferPartsError` 호출 끔(`validate-asset.ts:431-432`) | DB3a · DB3b · DB4 |
| M-3 | `withBuildingStdTotals` 양도시 기록(`:205`) 끔 | DB1(총액 단언) |
| M-4 | 술어의 `assetKind === "building"`을 `!== "land"`로 넓힘 | DB5(일체 주택 false) |
| M-5 | 술어의 `!effectiveCarryoverDonorSplit` 제거 | 주 자산 C DOM 대조 · 기존 V8′ C 쪽 |
| M-6 | ⑤ `isNonPrimary` 전달 끔 | 기존 V8″·D7(두 번째 자산 C 잔재) — DB2는 영향 없음이 정상(증여자 신축은 위치 무관) |

## 8. 위험·남은 한계

- **옛 저장 이력 차단**: §4.4. 관례대로 칸을 지목하므로 막다른 길은 아니다.
- **단건·구분 기재 모드의 면적 패치가 총액을 비움**: 수정 후 술어가 모드와 무관하게 돌아 면적만 고쳐도 총액이 `""`가 된다(V-5 §4.3 「단건·구분 기재 모드」 행과 같은 기제). 결정세액은 같다고 실측했다(단건 48,988,870 · 구분 기재 191,444,541). 단, **감면 기준시가 폴백**(`engine-std-price-at-transfer.ts:59-65` 일대)이 이 자산에서 총액을 읽는 경로는 재지 않았다(V-3).
- **§164⑨ 수용 특례**: 가산세 기준이 특례 분모를 다시 읽는 분기(`transfer-tax-carryover-donor-penalty.ts:239-245`)와 안분 키 변경의 상호작용은 재지 않았다(V-4).
- **지분(축 B · 함께 양도 지분 1/2)**: ④가 지분율을 곱하는 기제는 V-5와 같다(`transfer-tax-api-bundled.ts:63-67` · `companion-payload.ts:355-358` — 코드 판독). 실측 안 함(V-5 · anchor 1건 추가 권장).
- **다건(합산 계산)**: 재지 않았다(V-5 §2.B-11과 같음).
- **§114조의2 「결정세액에 더한다」 vs 결과의 `determinedTax`(가산세 제외)**: 관찰만 · 범위 밖(V-9).
- **원 계획서 서술 오류**: §11의 정정 사항을 `building-std-remaining-fixes.plan.md`에 반영하지 않으면 같은 전제가 다음 작업에 복제된다.

## 9. 확인 필요 레지스터

| V | 항목 | 닫는 방법 |
|---|---|---|
| V-1 | 종전 위젯에서 조회 버튼을 실제로 눌렀을 때 총액 = 토지분(300,000,000)이 되는지 — 이번에는 그 값을 놓고 쟀다 | §6.3 E2E를 수정 전 브랜치에서 실행 |
| V-2 | 수정 후 동작(⑧ 건물분 칸 — 건물분 빈 옛 기록은 입력 요구 문구 · 부분 칸 둘 다 있으면 STALE · 340M → 184,604,100)을 직접 시뮬레이션하지 않았다 — 증여자 신축만 끈 사례에서 유추(v1.1 probe로 끈 사례의 ⑧은 재측정) | DB1~DB4(DB3a·DB3b) anchor |
| V-3 | 감면 기준시가 폴백이 이 자산에서 총액을 읽는 경로 | 감면 시료 probe |
| V-4 | §164⑨ 수용 특례 × 안분 키 | 특례 시료 probe |
| V-5 | 지분 1/2(함께 양도 지분) 안분 키 | anchor 1건 |
| V-6 | 기존 테스트 중 실제로 ⑧에 걸리는 시료 | 구현 브랜치에서 `__tests__/api` · `__tests__/calc` · `__tests__/lib/calc` 실행 |
| V-7 | 「소득세법」 §92③2호 본문 · 「소득세법 시행령」 §176의2(환산취득가액 · Q-4 판단) 본문 | KoreanLaw MCP 조회 |
| V-8 | E2E에서 증여자 신축 토글까지 가는 셀렉터 비용 | 기존 spec 재사용 가능 여부 확인 |
| V-9 | §114조의2 가산세가 `determinedTax`에 빠지고 `penaltyTax`로 따로 나오는 표시 축 | 별건 — 결함 여부 판단 필요 |
| V-10 | §1.5 v1.0 시료의 단건 결정세액 233,910,000 — 기록된 입력에 C 필수 칸이 빠져 재현하지 못했다(v1.1 전체 입력 시료는 140,448,235). Q-2 판단에는 「단건 ⑧ 통과 · 200」만 쓰이므로 결론은 바뀌지 않는다 | C1 anchor를 v1.1 시료로 작성 |
| V-11 | 구분 기재(실가) 모드의 「§166⑥ 본문」 인용 표기(`CompanionSaleModeBlock.tsx:37`, `:319-320`)가 맞는 근거인지 | Q-3 별건에서 KoreanLaw MCP로 법 §100②·③ 본문 대조 |

## 10. 순서

1. 사용자 결정(Q-1 ~ Q-4) → verify: 이 문서 상태 갱신.
2. Pre-Do anchor DB1·DB3a 먼저 작성 → verify: 수정 전 실패(술어 false · ⑧ null).
3. `building-std-two-parts.ts` 한 줄 + 고아 함수·주석, ⑧ 주석, V8′ 갱신 → verify: DB1~DB7(DB3a·DB3b 포함) · C1·C2 · DOM 통과.
4. 뮤테이션 M-1 ~ M-6 → verify: 각각 지정 테스트가 잡는다.
5. 회귀(§6.4) · madge · tsc → verify: 순환 1,132 / 이 파일 4 유지 · tsc 0건.
6. (권장) E2E BA-4.

## 11. 원 계획서(`building-std-remaining-fixes.plan.md`) 정정 사항

- 머리 색인 PR-2 V-5 Q-3 행과 §4.3 · §4.5 · §4.8의 「증여자 신축 — ③ 카드가 같은 양도시 부분 칸을 이미 그린다」는 **일체 주택에만 맞다**. 건물(토지 제외)은 ③에 칸이 없다(`CarryoverDonorBuiltSection.tsx:95`, `:172` · DOM 실측).
- §4.3 표의 「이월과세 증여자 신축(`donor-built-scope.ts:26-36`) | `CarryoverDonorBuiltSection.tsx:215-228` → 같은 카드」 행도 건물 기준으로는 틀리다.
- §4.8 「증여자 신축 + 안분은 재지 않았다(V-10 유지)」 → 이 문서 §1.2로 닫는다(결정세액 +6,840,441 · ⑧ 통과 · 주·두 번째 같음).
- §4.8 「주 자산 C는 함께 양도가 있으면 ⑫가 막아」 → ⑧도 막는다(field `carryoverDonorSplit`). 구분 기재 모드도 같다.
- §2.B-3 「확인 필요(두 칸이 한 화면에 함께 보이는지)」 → 실측으로 닫는다(함께 보임 · 정합 검사 없음 · 분모 400M이면 결정세액 202,716,600).
- 코드 주석 `building-std-two-parts.ts:76`·`:87`과 `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V8′ 제목에도 같은 전제가 있다 — §4.1에서 함께 고친다.

## 12. 검증 기록

- 조사 probe(실행 뒤 삭제): `__tests__/calc/zz-probe-v10-route.test.ts`(route · 1.2 · 1.5 · Q-4 표 · DB6·DB7 수치) · `__tests__/components/zz-probe-v10-dom.test.tsx`(1.3 · 1.5 화면 · jsdom).
- 계획서 작성 중 재측정(실행 뒤 삭제): `__tests__/calc/zz-probe-v10-plan.test.ts` — §1.2 표 8칸(증여자 신축 켬/끔 × 키 300M/340M × 주/두 번째)을 다시 돌려 결정세액 191,444,541 · 184,604,100, 가산세 14,705,882 · 15,625,000, totalTax 226,765,465 · 220,252,010 · 210,588,995 · 203,064,510, 술어·⑧ 첫 오류, `withBuildingStdTotals` 반환을 원 단위까지 확인했다. 조사 때 역산했던 3억 키의 가산세 14,705,882는 이번에 직접 측정했다.
- 코드 인용은 모두 이 워크트리(origin/master `5ff184fac`)에서 다시 열어 확인했다.
- 법령 본문: KoreanLaw MCP `get_law_text`로 소득세법 §97의2 · §99 · §100 · §114조의2, 소득세법 시행령 §166, 부가가치세법 시행령 §64를 2026-12-24에 조회했다.
- v1.0은 작업 트리에 `zz-probe-v9-*` 파일이 있다고 적었으나 v1.1 검토 시점에는 없었다(ls 결과 없음). 검토 중 생긴 `__tests__/calc/zz-probe-rv9.test.ts`는 이 계획서의 probe가 아니다(다른 작업 · 지우지 않음).
- v1.1 검토 probe(실행 뒤 삭제): `__tests__/calc/zz-probe-v10-review.test.ts` — ① 옛 기록 「㎡당 3,000,000 · 건물분 빈칸 · 총액 300M」을 증여자 신축 켬/끔 × 주/두 번째로 돌렸다. 켬: 술어 false · ⑧ null. 끔(수정 후 술어와 같음): ⑧ field `buildingStandardPriceAtTransfer` · 「양도시 건물 기준시가를 입력하세요 — …」. 건물분 4천만을 넣으면 같은 field · STALE 문구. ㎡당을 비우면 `standardPricePerSqmAtTransfer`. ② §1.5 v1.1 C 시료: 단건 ⑧ 0건 · 200 · 결정세액 140,448,235 · totalTax 154,493,058. 함께 양도(안분·구분 기재): step 0·1 오류 `carryoverDonorSplit` 1건 · route 400 · `fieldErrors` 키 `landCarryoverPart`.
- v1.1 줄 번호 재확인: `CompanionSaleModeBlock.tsx:37`·`:42`·`:136-199`·`:177-178`·`:195`·`:319-320`·`:329`·`:332-334`, `transfer-tax-validate-asset.ts:428-432`(주석 `:430`), `building-std-two-parts.ts:262-267`, `AssetSectionTransfer.tsx:202-203`, `BuildingSaleStdParts.tsx:5`·`:41`·`:62`·`:67`, `TransferStdPriceCards.tsx:117`.

## 13. 구현 (2026-12-24 · 사용자 결정 「모두 추천안으로」 = Q-1 ~ Q-4 모두 (a))

브랜치 `fix/building-std-v10-donor-built`(origin/master `a52e630f0`에서 시작). Q-2·Q-3·Q-4는 (a)라서 손대지 않았다(화면 중복·「§166⑥ 단서」 문구·§2.B-3 이중 입력은 그대로).

### 13.1 바꾼 곳

| 파일 | 내용 |
|---|---|
| `lib/calc/building-std-two-parts.ts:91-102` | `buildingStdNonPurchaseSaleTwoPartsApplies`에서 `&& !donorBuiltOn(asset)`을 지웠다. 이제 증여자 신축 건물(토지 제외)도 V-5 술어 안이다. |
| 같은 파일 (옛 `:76-80`) | 호출처가 없어진 `donorBuiltOn`을 지웠다. |
| 같은 파일 `:65-69` · `:82-84` · `:89` | 주석: 「아래 두 판정」 → 의제취득일 전 하나 · 이월과세 C는 「함께 양도에서는 ⑧·⑫가 막고 단건에는 자산 간 안분이 없다」 · 증여자 신축은 빼지 않는 이유(③ 카드는 일체 주택에서만 칸을 그림) · `isNonPrimary` 설명에서 증여자 신축을 뺐다. |
| `lib/calc/transfer-tax-validate-asset.ts:430` | 주석 「의제취득일 전·이월과세 C·증여자 신축 제외」 → 「의제취득일 전·이월과세 C 제외 · 증여자 신축 건물은 포함 — V-10」. 코드는 그대로(술어를 따라 자동). |
| `components/calc/transfer/CompanionSaleModeBlock.tsx:109` | `isNonPrimary` prop 주석에서 「증여자 신축이 꺼진다」를 뺐다. 코드는 그대로(술어를 따라 `BuildingSaleStdParts` 입력 모드). |

- 새 import 없음. madge 순환: master 기준선 **1,141** · 이 파일이 낀 순환 **4** → 수정 뒤 **1,141 · 4**(같음). (§6.4의 1,132는 V-5 당시 값이고 지금 master는 1,141이다.)
- ①②③④⑥⑦⑨~⑭·엔진 변경 없음. ⑤·⑧·기록(`withBuildingStdTotals`)은 같은 술어를 따라 자동으로 바뀐다(§4.3).
- `npx tsc --noEmit -p .` 0건.

### 13.2 테스트

| 파일 | 건수 | 내용 |
|---|---|---|
| `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts`(새 파일) | 16 | DB1·DB2(주·두 번째 · 키 340M · ⑧ 통과 · 건물 안분 531,250,000 · 결정세액 184,604,100 · 가산세 15,625,000 · totalTax 220,252,010) · DB3a·DB3b·DB4(주·두 번째 각각) · **헤드라인**(옛 키 300M을 route에 보내면 결정세액 191,444,541 · 가산세 14,705,882 · totalTax 226,765,465 → 차이 **+6,840,441** · totalTax +6,513,455) · DB5(일체 주택 false) · DB6(단건 48,988,870 같음) · DB7(구분 기재 191,444,541) · C0(C 단건 ⑧ 통과 · 200) · C1(안분·구분 기재 각각 ⑧ `carryoverDonorSplit` · route 400 `landCarryoverPart`) · C2(C를 끈 직후 STALE/UNRECORDED) |
| `__tests__/components/building-std-donor-built-card.anchor.test.tsx`(새 파일 · `CompanionAssetCard` 전체) | 4 | 증여자 신축 주·두 번째: ㎡당 1 · 건물분 1 · 총액 직접 칸 0 · 축 A 카드 0 · 증여자 신축 토글 1. 대조: 주 자산 C 카드 종전 위젯(data-field 2) + 축 A 카드 1 · 값 3,000,000인 ㎡당 input 2(Q-2 a 고정) · 증여자 신축 끈 일반 환산 이월과세는 같은 두 칸 |
| `__tests__/components/building-sale-std-parts.anchor.test.tsx` D8(추가) | 1 | `CompanionSaleModeBlock` 단독 · 증여자 신축 건물 주·두 번째: 두 칸 1·1 · data-field `standardPriceAtTransfer` 0 |
| `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V8′(갱신) | — | 아래 13.4 |
| `e2e/building-std-apportioned-two-parts.spec.ts` BA-4(추가) | 1 | 증여자 신축 건물 + 토지 함께 양도 · 안분 → 판매 블록 토지 조회(mock) → 건물분 → 합계 340,000,000 → 요청 body `standardPriceAtTransferForApportion` 340000000 |

- DB3a 실측: 「㎡당 3,000,000 · 건물분 빈칸 · 총액 300M」 옛 기록은 건물분 칸 + 「양도시 건물 기준시가를 입력하세요」 문구다(§4.4 · V-2 닫음). DB3b(건물분까지 있음)는 STALE 문구.
- DB6은 계획서에서 「수정 전 통과」로 적었는데, 이 anchor는 「면적 패치가 총액을 비운다」(수정 뒤에만 참)도 같이 단언하므로 수정 전에는 그 줄에서 실패한다. 세액 같음(48,988,870)은 수정 전·뒤 모두 같다.

### 13.3 수정 전 실패 · 뮤테이션

- 수정 전(소스만 되돌리고 같은 테스트 실행 · 뒤에 복원 · `cmp`로 확인): **14건 실패 / 45건** — DB1 · DB2 · DB3a×2 · DB3b×2 · DB4×2 · 헤드라인(바른 키 쪽이 기록되지 않아 route 400) · DB6 · DOM 주·두 번째 · D8 · V8′. E2E BA-4도 수정 전에는 `sale-land-std-transfer-persqm`이 없어 실패했다.
- 뮤테이션(파일 문자열 치환 → 4개 테스트 파일 실행 → 복원 · 복원 뒤 소스가 수정본과 같음을 `cmp`로 확인) — 6건 모두 잡혔다.

| # | 뮤테이션 | 잡은 테스트 |
|---|---|---|
| M-1 | 증여자 신축 제외 복원 | 14건(DB1·DB2·DB3a·DB3b·DB4·헤드라인·DB6·DOM 2·D8·V8′) |
| M-2 | ⑧ `buildingStdTransferPartsError` 호출 끔 | 11건(DB3a·DB3b·DB4 각 2 · C2 · 기존 V5·V6·V8a·V8″) |
| M-3 | `withBuildingStdTotals` 양도시 기록 끔 | 9건(DB1·DB2·헤드라인·DB6 · 기존 V1~V4·V10) |
| M-4 | 술어 `assetKind === "building"` → `!== "land"` | DB5 |
| M-5 | 술어 `!effectiveCarryoverDonorSplit` 제거 | 3건(주 자산 C DOM 대조 · V8′ · D7) |
| M-6 | ⑤ `isNonPrimary` 전달 끔 | D7(DB2는 영향 없음 — 증여자 신축은 위치 무관) |

### 13.4 기존 테스트 기대값 변경 (의도한 반전만)

- `building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V8′: 증여자 신축(`built`) 술어 — 주 자산 `false → true`, 두 번째 자산 `false → true`. 단언 배열로는 `[false, false, true] → [false, true, true]`, `[true, false] → [true, true]`. C 쪽(`false`/`true`)은 그대로. 제목과 파일 머리 주석도 고쳤다.
- 그 밖에 기대값을 바꾼 테스트는 없다.

### 13.5 회귀

- `__tests__/{calc,components,api,lib,stores,tax-engine}` 전체 5,855 파일을 150개씩 나눠 실행: 76,093 통과 · 304 todo · **실패 2건** — 둘 다 5초 타임아웃(`__tests__/api/transfer.route.split-land-part-cause.d1.predo.anchor.test.ts` D1-Z3 · `__tests__/calc/gb-bg-carryover-donor-price-residue.test.ts`)이고 따로 다시 돌리면 통과한다(부하 기인 · 이번 변경과 무관). 기존 시료 중 ⑧에 새로 걸린 것은 없다(V-6 닫음).
- E2E(포트 3102 · 이 워크트리 dev 서버): `building-std-apportioned-two-parts.spec.ts` 4건 통과(BA-1~BA-4) · `carryover-donor-built-114-2.spec.ts` + `transfer-split-part-carryover-donor-built.spec.ts` 14건 통과.
- **V-1 닫음**: 수정 전 브랜치에서 throwaway probe로 종전 위젯의 「공시가격 조회」를 실제로 눌렀더니 저장 총액이 300000000(토지분만)이었다.
- throwaway probe(`e2e/zz-probe-v10-v1.spec.ts`)는 실행 뒤 지웠다.

### 13.6 남은 한계

- §8의 한계는 그대로다: 감면 기준시가 폴백(V-3) · §164⑨ 수용 특례(V-4) · 지분 1/2 안분 키(V-5) · 다건 합산 계산 · §114조의2 가산세가 `determinedTax`에 빠지는 표시 축(V-9) — 이번에 재지 않았다.
- 옛 저장 이력(증여자 신축 건물 + 함께 양도 + 안분)은 다시 계산하면 ⑧이 건물분 칸(또는 토지 공시지가 칸)을 지목해 막는다(관례).
- 원 계획서(`building-std-remaining-fixes.plan.md`)의 §11 정정 사항은 이번 커밋에서 그 문서에 반영하지 않았다.
- Q-3(「§166⑥ 단서」 문구 · V-11)과 Q-4(§2.B-3 이중 입력)는 별건이다. 증여자 신축 건물은 이제 `BuildingSaleStdParts.tsx:62`·`TransferStdPriceCards.tsx:117`의 「§166⑥ 단서」 hint를 본다.

### 13.7 리뷰 후속 (2026-12-24 · 같은 브랜치 두 번째 커밋)

리뷰 지적 2건을 다시 재 보고 처리했다.

**(1) 자산 단위 환산 플래그 잔재 — 적용(고침)**

- 현상(throwaway probe로 재확인 · 실행 뒤 삭제): 매매에서 「환산」을 고른 뒤 취득원인을 이월과세로 바꾸면 자산 단위 `useEstimatedAcquisition: true`가 남는다. 취득원인을 바꿀 때 지우는 `giftEstimationClearPatch`(`lib/calc/transfer-tax-split-acq-mode.ts:147`)는 증여·상속만 지우고, 그 라디오(`CompanionAcqPurchaseBlock`)는 매매·D2·건물만 이월과세에서만 그려져(`CompanionAcquisitionCauseSection.tsx:240`) 사용자가 끌 수 없다. 이 잔재가 있으면 V-5 술어가 false가 되어 판매 블록에 종전 위젯이 남고, 옛 키 300M이 ⑧을 통과해 결정세액 **191,444,541**(바른 값 184,604,100보다 +6,840,441)이었다. 증여자 신축(V-10)과 증여자 신축이 아닌 V-5 이월과세 건물, 주·두 번째 자산 모두 같았다.
- 잔재가 계산에 주는 영향(같은 probe): 이월과세 일반 환산은 ④가 환산 분모를 이월과세 블록 값으로 싣는다(`primaryEngineStdPriceAtTransfer`가 `isCarryoverGeneral`을 `isEstimated`보다 먼저 본다 · `engine-std-price-at-transfer.ts:51`). 잔재가 있어도 키 340M이면 184,604,100, 단건은 총액 340M·빈칸·500M 모두 48,988,870으로 같다. 두 번째 자산(컴패니언)은 잔재와 무관하게 키를 싣는다. 그래서 술어 주석이 잔재를 빼는 이유(「④가 숨은 환산 분모를 쓴다」)는 이월과세에는 맞지 않는다.
- 고친 곳: `lib/calc/building-std-two-parts.ts:101` — `asset.useEstimatedAcquisition !== true` → `(asset.acquisitionCause === "carryover_gift" || asset.useEstimatedAcquisition !== true)`. 주석 `:89-91` 추가. 신축(본인 건축)의 잔재는 종전대로 뺀다. 새 import 없음(madge는 다시 돌리지 않았다 — import 변경 없음).
- 테스트(먼저 작성 · 소스만 되돌려 실패 확인 · 복원 뒤 `git diff`로 수정본 확인):
  - `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts` [DB8] 8건 — DB8a 6건(주·두 번째 × 증여자 신축 · 증여자 신축 아님(V-5) · 증여자 실가: 잔재 + 옛 키 300M → 술어 true · ⑧ 건물분 칸) · DB8b(주 자산 잔재 + 부분 입력 → 총액 340M · ⑧ 통과 · 키 340M · 결정세액 184,604,100 · 가산세 15,625,000) · DB8c(신축 잔재는 계속 false — 대조).
  - `__tests__/components/building-sale-std-parts.anchor.test.tsx` D9 — 이월과세 건물 + 잔재: 주·두 번째 모두 두 칸(㎡당 1 · 건물분 1 · 총액 직접 칸 0).
  - 수정 전 **8건 실패**(DB8a 6 · DB8b · D9) / 35건. DB8c는 수정 전·뒤 모두 통과(대조).
- 뮤테이션(소스 문자열 치환 → 3개 anchor 파일 50건 실행 → 복원 · `git diff`가 수정본만 남음을 확인) — 4건 모두 잡혔다.

| # | 뮤테이션 | 결과 |
|---|---|---|
| R-1 | 이월과세 예외 제거(수정 전으로) | 8건 실패 |
| R-2 | 잔재 조건 통째로 제거(신축 잔재도 통과) | 2건 실패(DB8c · 기존 V8‴) |
| R-3 | `"carryover_gift"` → `"gift"` | 8건 실패 |
| R-4 | `||` → `&&` | 19건 실패 |

- 남은 한계(별건 · 이번에 고치지 않음): **주 자산 · 이월과세 증여자 실가(일반 환산 아님) + 잔재**는 수정 전부터 ⑧ 통과 · route 400(`standardPriceAtAcquisition` 「환산취득가 사용 시 취득시 기준시가 필수」)이다. ④(`acqEstimatedLeaf`)가 이월과세에서도 자산 단위 플래그로 `acquisitionMethod: "estimated"`를 싣기 때문이다. 키 300M·340M·빈칸, 단건 모두 같고 이번 수정으로 나아지지도 나빠지지도 않았다(수정 뒤에는 옛 키면 ⑧이 먼저 건물분 칸을 지목한다). 고치려면 취득원인을 이월과세로 바꿀 때 잔재를 지우고 옛 저장값을 정리하거나, ④·⑧이 이월과세에서 자산 단위 플래그를 읽지 않게 해야 한다 — 범위가 넓어 따로 다룬다.

**(2) 증여자 신축 「건물(토지 제외)」의 §114조의2 가산세 base에 부수토지가 들어감 — 결함 확인 · 코드는 고치지 않음(기록만)**

- 법령(KoreanLaw MCP 「소득세법」 §114조의2① · 2026-07-01 시행본 본문): 「…해당 건물의 감정가액(…) 또는 환산취득가액(…)의 100분의 5에 해당하는 금액을 … 결정세액에 더한다.」 — base는 **해당 건물**의 환산취득가액이다.
- 코드(`lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:236-245`): 비주택 신축은 「증여자 환산취득가액 전체가 건물분이다」라며 `detail.scenarioA.acquisitionPrice`를 base로 쓴다. 주택만 토지·건물을 나눈다(`housingBase`). 그런데 「건물(토지 제외)」 자산은 부수토지를 함께 갖는다(`AssetAreaSection.tsx:320-325` U-12 — 그 라벨은 §99①1호 나목의 공시 범위이지 토지가 없다는 뜻이 아니다). 이 계획서 시료도 키 340M 중 300M이 토지분이고 base 312,500,000(= 531,250,000 × 2억 ÷ 3억 4천만)에 토지분이 들어 있다.
- 처리: DB1·DB2·헤드라인·DB8b가 단언하는 가산세 **15,625,000 · 14,705,882는 현행 동작을 고정한 값이지 법령상 검증된 값이 아니다** — anchor 파일 머리 주석에 적었다. 그 anchor가 지키는 축은 안분 키와 결정세액이다.
- 건물분만의 base를 구하려면 증여자 취득 당시 토지분·건물분 기준시가가 필요한데 지금 「건물(토지 제외)」 이월과세에는 그 칸이 없다(양도 당시 두 칸은 V-10으로 생겼다). 새 입력 · 14 동기화 지점 · 산식(주택 `housingBase`를 따를지) 결정이 필요해 별건으로 남긴다(확인 필요).
- 같은 전제가 본인 신축 「건물(토지 제외)」 경로에도 있을 수 있다 — `transfer-tax-finalize.ts:348-352`는 분리 취득 건물 파트(`splitBuildingAxis`)·일체 주택(`selfBuiltAxis`)이 아니면 자산 전체 환산취득가액(`effectiveEstimatedBase`)을 base로 쓰고, `__tests__/tax-engine/transfer-tax/self-built-housing-penalty.anchor.test.ts:284` 「비주택 건물 단독 500,000,000 / 25,000,000」도 「이미 건물분」을 전제로 둔다. 그 시료에 부수토지가 있는지는 재지 않았다(확인 필요).
- 결과 화면 안내는 넣지 않았다 — 문구·위치와 본인 신축 경로까지 묶을지 결정이 필요하다.

**검증**

- `npx tsc --noEmit -p .` 0건.
- 표적: anchor 3파일 + DOM 2파일(`building-std-donor-built-apportioned-two-parts` 24 · `building-sale-std-parts` 11 · `building-std-nonpurchase-apportioned-two-parts` · `building-std-donor-built-card`) 전부 통과.
- 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,855 파일을 150개씩 40묶음으로 실행 — 5,854 파일 통과 · 1 파일 skip, 테스트 **76,104 통과** · 10 skip · 304 todo · **실패 0**. 기대값을 바꾼 기존 테스트는 없다.
- E2E는 이번에 추가·실행하지 않았다(술어 한 줄 · DOM anchor D9가 판매 블록을 직접 본다).
- throwaway probe(`__tests__/calc/zz-probe-residue.test.ts`)는 실행 뒤 지웠다.
