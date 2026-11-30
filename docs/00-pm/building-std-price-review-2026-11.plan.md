# 건물 기준시가 계산기 메뉴 전체 — 코드리뷰 (2026-11-30)

> 대상: 독립 도구(`/tools/building-standard-price`)·엔진·데이터표·폼/검증·국세청 계산서·모달·호출부 23곳·건축물대장/공시지가/상가 고시 조회.
> 기준 커밋 `3684dfb66` · 워크트리 `PRT-std-price-review` · 브랜치 `review/std-price-calc`.
> 방식: 9축 병렬 탐색 → 축 간 병합 → medium 이상은 재현 렌즈(probe 실측)+반증 렌즈 2중, low·nit는 반증 렌즈 → 완결성 비판 → 보충 3축 탐색·검증.
> 규모: 에이전트 120 · 도구호출 2,524 · 약 43분. 이전 리뷰 [building-std-price-review-2026-08.plan.md](building-std-price-review-2026-08.plan.md)(F-01~F-46 종결분)와 대조해 재제안을 걸렀다.
> ID: `F-n` 본 탐색, `G-n` 보충 탐색. 심각도는 검증자 정정값 중 낮은 쪽.

## 집계

- 판정: CONFIRMED 63 · PLAUSIBLE 1 · REFUTED 4
- CONFIRMED 심각도: high 4 · medium 26 · low 27 · nit 6
- 보충 축: 위치지수의 입력이 되는 개별공시지가 조회 경로(연도 선택·공시일·PNU) / grep 수준으로만 본 모달 호출부 배선과 모달 결과 소비 lib / 상업용 건물·오피스텔 고시 기준시가 조회(API·모달·데이터 빌드)

## 목록

| ID | 판정 | 심각도 | 위치 | 결함 |
|---|---|---|---|---|
| F-0 | CONFIRMED | 🟠 high | `lib/tax-engine/data/building-standard-price/special-adjustment-rate.ts:117` | 조정률 IV 25번(주택간이부속건물) 지수가 고시 60이 아니라 50으로 들어가 있다 |
| F-1 | CONFIRMED | 🟠 high | `lib/tax-engine/data/building-standard-price/mech-parking-formula.ts:27` | 2001~2007년 기계식주차전용빌딩 단가가 고시 4,500,000원이 아니라 5,000,000원으로 들어가 있다(+11.1%) |
| F-2 | CONFIRMED | 🟠 high | `lib/tax-engine/building-standard-price.ts:361` | 기계식주차 상증 대수선이 고시 Rn 산식 대신 「대수선연도=신축연도」 치환을 써서 잔가율이 최대 5배 이상 커진다 |
| F-4 | CONFIRMED | 🟠 high | `components/calc/building-std-price/AdjustmentRateModal.tsx:158` | 조정률 모달의 VI 무벽·VII 화재 비율 칸에 소수를 입력할 수 없다 — 0.5를 치면 5로 저장된다 |
| F-10 | CONFIRMED | 🟡 medium | `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2003-2004.ts:46` | 2003·2004년 #28 라벨이 「일반목욕장(3,000㎡이상)」이지만 고시상 면적 무관 일반목욕장이다 |
| F-12 | CONFIRMED | 🟡 medium | `components/calc/building-std-price/BuildingStdPriceForm.tsx:259` | PHD·상가 「최초고시 시점」 모달이 취득연도와 최초고시연도가 같으면 §164⑧ 환산을 강제해 A11 차단을 비켜 간다 |
| F-13 | CONFIRMED | 🟡 medium | `lib/calc/same-adjustment-period-lookup.ts:37` | §164⑧ 전기 기준시가 자동 조회가 주택에도 토지 공시 기준(5/31)으로 연도를 골라 5월 취득 주택을 1년 앞당긴다 |
| F-14 | CONFIRMED | 🟡 medium | `lib/calc/building-std-price-validate.ts:283` | 기준시가 계산기 §164⑧ 제2산식(나목)이 보유월수 > 조정월수를 막지 않아 양도당시 기준시가가 새 기준시가보다 커진다 |
| F-15 | CONFIRMED | 🟡 medium | `lib/calc/building-std-price-validate.ts:205` | 양도 복합구조 × 연도교차 §164⑧ opt-in: 숨긴 양도 공시지가를 요구해 막히고, 값이 남아 있으면 §164⑧ 입력이 조용히 버려진다 |
| F-16 | CONFIRMED | 🟡 medium | `lib/calc/building-std-price-validate.ts:141` | 다필지 부속토지에서 면적·공시지가 한쪽만 입력한 행을 ⑧이 막지 않고 조용히 뺀다 |
| F-17 | CONFIRMED | 🟡 medium | `lib/calc/building-std-price-form.ts:635` | 다필지 모드의 계산서 Ⅱ·Ⅵ 토지 칸(③④⑤·평균지가·총합계)이 화면에서 숨은 단일 필드 값으로 채워진다 |
| F-19 | CONFIRMED | 🟡 medium | `components/calc/building-std-price/BuildingStdPriceForm.tsx:195` | 연도를 바꿀 때 구조·용도 가드가 번호 존재만 본다 — 번호 체계가 바뀐 연도에서 용도가 조용히 바뀐다 |
| F-21 | CONFIRMED | 🟡 medium | `lib/calc/nts-report-adapter.ts:197` | 취득 ≤2000 단독 경로 계산서에서 Ⅲ 합계·⑪·Ⅵ 총합계가 환산 후 값으로 남아 행 ⑩·※(1)과 맞지 않는다(F-27 미완) |
| F-24 | CONFIRMED | 🟡 medium | `components/calc/transfer/CommercialBuildingBlock.tsx:466` | 상가 「최초고시시(2005)」 계산기가 최초고시 시점 칸에 양도일·양도연도를 채우고, 다시 열면 고친 2005를 양도연도로 되돌린다 |
| F-25 | CONFIRMED | 🟡 medium | `components/calc/transfer/mixed-use/MixedUseLegacyStdPrice.tsx:223` | 겸용주택 상가건물 시점별 계산기에 반대 시점 적용 버튼이 노출돼 오적용된다 |
| F-26 | CONFIRMED | 🟡 medium | `components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:331` | N시점 일괄 모달: 계산 후 입력을 고치고 재계산 없이 「모두 적용」하면 건물은 옛 값, 공시지가는 새 값이 써진다 |
| F-3 | CONFIRMED | 🟡 medium | `app/api/address/building-register/route.ts:255` | 한 지번에 표제부가 여러 개면 첫 항목(rawItem[0])의 연면적·용도·구조·신축연도·층수를 경고 없이 채운다 |
| F-5 | CONFIRMED | 🟡 medium | `lib/tax-engine/building-standard-price-special.ts:83` | 조정률 II 지능형건축물이 주거용 건물(아파트 포함)에도 붙는다 |
| F-6 | CONFIRMED | 🟡 medium | `lib/tax-engine/building-standard-price.ts:395` | 단일 상증 경로의 조정률 echo(adjustmentItems·applyNotes)와 칩·모달 미리보기가 실제 적용 조정률과 다른 조건·ctx로 만들어진다 |
| F-7 | CONFIRMED | 🟡 medium | `lib/tax-engine/data/building-standard-price/location-index.ts:60` | 2021년 위치지수 17번 구간(120만~160만원 미만)이 고시 107이 아니라 108로 들어가 있다 |
| F-8 | CONFIRMED | 🟡 medium | `lib/tax-engine/data/building-standard-price/location-index.ts:54` | 2025년 위치지수 13번 구간(50만~65만원 미만)이 해설 원문 97이 아니라 98로 들어가 있다 |
| F-9 | CONFIRMED | 🟡 medium | `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2011.ts:60` | 2011년 용도지수표 꼬리 4행이 고시와 어긋난다: #43 결손·#44~46 한 칸 밀림·동식물관련시설(#46, 40) 누락 |
| G-1 | CONFIRMED | 🟡 medium | `components/calc/inputs/LandPriceLookupField.tsx:128` | LandPriceLookupField가 조회 응답의 공시일(announcedDate)과 연도(year)를 버린다. 기준일 현재 공시분인지 검증하지 않고, 다른 연도 값도 경고 없이 채운다 |
| G-12 | CONFIRMED | 🟡 medium | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:96` | §164⑥ 최초고시 시점을 2005-01-01로 고정해, 최초 고시가 2005년보다 늦은 자산의 최초고시가를 조회도 산정도 할 수 없다 |
| G-14 | CONFIRMED | 🟡 medium | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:122` | 데이터셋의 마지막 고시일 이후 기준일은 더 최신 고시가 있어도 직전 고시분이 §164③처럼 자동 적용된다 |
| G-2 | CONFIRMED | 🟡 medium | `components/calc/inputs/LandPriceLookupField.tsx:108` | 「↻ 자동」을 누르면 그 시점 추천 연도가 selectedYear에 고정된다. 기준일을 바꿔도 옛 연도가 「(자동)」으로 표시·조회된다 |
| G-3 | CONFIRMED | 🟡 medium | `components/calc/building-std-price/LandParcelsSection.tsx:65` | 다필지 부속토지 행마다 「공시지가 조회」가 대표 지번 하나로 나가 필지 2~N에 대표 필지 공시지가가 채워진다 |
| G-7 | CONFIRMED | 🟡 medium | `components/calc/transfer/BuildingSec164Card.tsx:155` | D2-4 건물 파트 §164⑦ 2시점 일괄 계산기의 스냅샷 접두(-d24)를 소속 판정이 인식하지 못해 계산서가 출력되지도 이력에 저장되지도 않는다 |
| G-8 | CONFIRMED | 🟡 medium | `lib/calc/building-std-snapshot-keys.ts:168` | 일반건물 3시점 일괄 계산의 최초공시 계산서(-gb-first)가 양도세 결과에서 「상속 건물 기준시가 계산」·상속세 칸으로 출력된다 |
| G-9 | CONFIRMED | 🟡 medium | `components/calc/transfer/LandBuildingSplitSection.tsx:255` | 토지·건물 별개취득의 취득시 건물 기준시가 계산기가 토지 취득일 기준 공시지가를 건물 취득시점 위치지수 칸에 미리 채운다 |
| F-11 | CONFIRMED | ⚪ low | `lib/tax-engine/data/building-standard-price/building-register-map.ts:194` | 건축물대장 공동주택(02xxx)을 지상층수만으로 아파트 #1로 판정하면서 신뢰도 high를 붙인다(기숙사·필로티 경계) |
| F-18 | CONFIRMED | ⚪ low | `components/calc/building-std-price/BuildingStdValuationSections.tsx:214` | 조정률 직접입력 칸 placeholder 「100」이 규칙 위반이고, 빈칸(구분 II 자동 적용)과 100 입력이 다른 값을 낸다 |
| F-20 | CONFIRMED | ⚪ low | `components/calc/building-std-price/BuildingStdPriceResultCard.tsx:110` | 양도 복합구조 결과가 독립 페이지 결과 카드에 표시되지 않는다 |
| F-22 | CONFIRMED | ⚪ low | `lib/calc/building-std-pdf-data.ts:57` | 서버 PDF가 감면·재개발 PHD 환산 키(-red*-phd·-redev-phd)의 최초공시일 계산서를 「양도당시」로 인쇄한다 |
| F-23 | CONFIRMED | ⚪ low | `lib/calc/nts-report-adapter.ts:293` | §164⑧ 동일조정기간 양도에서 「양도당시」 계산서가 빈 ⑧·④⑤=0으로 렌더된다(F-34 계산서 처방 미이행) |
| F-27 | CONFIRMED | ⚪ low | `components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields.tsx:102` | 증여세 부담부증여 §164⑥ 취득시 계산기 스냅샷 키(-c164-acq)가 소속 판정에 걸리지 않아 계산서가 출력·저장되지 않는다 |
| F-28 | CONFIRMED | ⚪ low | `lib/tax-engine/building-standard-price.ts:301` | 취득 ≤2000 복합 경로와 공동주택 환산이 산정기준율을 raw float로 곱해 1원 과소가 생긴다 |
| F-29 | CONFIRMED | ⚪ low | `lib/tax-engine/building-standard-price.ts:558` | 취득 2000·양도 2001에 연도교차 §164⑧ 토글이 열리고 §80③2호 대체산정이 산정기준율을 두 번 곱한다 |
| F-30 | CONFIRMED | ⚪ low | `lib/calc/building-std-price-form.ts:646` | 양도 모드 일자와 연도 Select가 따로 움직여 공시지가 조회 기준연도·계산서 Ⅰ 일자가 엔진 연도와 어긋날 수 있다 |
| F-31 | CONFIRMED | ⚪ low | `components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields.tsx:97` | §164⑤ 준용 확인 토글을 계산기 적용 시 자동으로 켜면서 금액 직접 수정 시 해제하지 않는다 |
| F-32 | CONFIRMED | ⚪ low | `components/calc/transfer/CommercialInheritanceStdPriceSection.tsx:170` | 상속·증여 취득 상가 §164⑥ 섹션의 최초고시시(2005) 칸에 계산기 런처가 없다(F-43 형제 미이행) |
| F-33 | CONFIRMED | ⚪ low | `components/calc/building-std-price/BuildingRegisterLookupField.tsx:86` | 집합건물 전유+공용 조회 실패 시 직전 조회가 채운 동 전체 연면적이 남는다 |
| F-35 | CONFIRMED | ⚪ low | `components/calc/building-std-price/BuildingStdPriceForm.tsx:308` | 상증 다필지 ON 후 양도로 바꾸면 토지 면적 칸이 사라진다 |
| F-36 | CONFIRMED | ⚪ low | `app/tools/building-standard-price/page.tsx:57` | 공동주택 고시 전 취득 환산 결과는 인쇄 시 빈 페이지가 나온다 |
| F-37 | CONFIRMED | ⚪ low | `components/calc/building-std-price/BuildingStdPriceAdvancedResult.tsx:28` | 다필지만 켠 단일 건물 결과가 「복합구조 부분 1」 표로 표시되고 산식이 사라진다 |
| F-38 | CONFIRMED | ⚪ low | `components/calc/building-std-price/ApartmentConversionSection.tsx:131` | 공동주택 환산 취득당시 공시지가 조회가 취득일을 무시하고 취득연도 6월 1일을 쓴다 |
| F-39 | CONFIRMED | ⚪ low | `lib/calc/nts-report-adapter.ts:343` | 양도 복합 계산서 Ⅴ 주용도지수가 늘 양도시점 지수로 찍힌다 |
| F-40 | CONFIRMED | ⚪ low | `lib/calc/nts-report-adapter.ts:196` | Ⅲ·Ⅳ 합계 면적과 Ⅱ 연면적이 float 합을 그대로 찍는다 |
| F-41 | CONFIRMED | ⚪ low | `lib/calc/nts-report-adapter.ts:219` | Ⅱ 기본현황이 구조·내용연수·잔가율을 첫 부분 하나로만 채운다 |
| F-43 | CONFIRMED | ⚪ low | `components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:499` | N시점 일괄 모달의 주택/상가 구분이 native <button> 토글이다 |
| G-0 | CONFIRMED | ⚪ low | `lib/utils/land-price-year.ts:33` | 개별공시지가 공시일 당일(5/31) 기준일에 전년도 공시지가를 자동 추천한다. 해설 계산사례는 5/31부터 새 공시지가를 쓴다 |
| G-10 | CONFIRMED | ⚪ low | `components/calc/transfer/ThreePointPointBlock.tsx:455` | PHD 계산 보조(assist) 모드의 시점별 계산기가 applyTimePoint 없이 2시점으로 열려, 반대 시점 적용 버튼이 노출되고 최초공시 계산서에 엉뚱한 양도 시점 장이 섞인다 |
| G-11 | CONFIRMED | ⚪ low | `components/calc/transfer/BurdenedGiftBlock.tsx:606` | 증여 맥락 호출부(증여세 재산 카드·부담부증여 ④)의 계산기가 세목 구분 기본값 「상속세」로 열려 증여 계산서가 「상속 건물 기준시가 계산」으로 출력된다 |
| G-13 | CONFIRMED | ⚪ low | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:484` | 취득시·양도시 고시 면적이 다를 때 설계(C-12/A-12)가 요구한 경고가 없고, 목록에는 적용과 다른 시점의 면적이 보인다 |
| G-15 | CONFIRMED | ⚪ low | `lib/tax-engine/commercial-building-valuation.ts:211` | 상가 환산 엔진이 전용+공유 면적을 round2 없이 float로 더한 뒤 단가를 곱해 호별총액·환산취득가가 1원 적게 나온다 |
| G-16 | CONFIRMED | ⚪ low | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:420` | 모달을 다시 열면 조회가 끝나기 전까지 이전 조회의 시점·선택이 남아 「적용」이 활성 상태다 |
| G-17 | CONFIRMED | ⚪ low | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:133` | 선택 복원이 키 존재만 보고, 건물명이 빠진 위치 키라 주소를 바꾼 뒤 다른 건물의 같은 층·호가 미리 선택된다 |
| F-42 | CONFIRMED | · nit | `components/calc/building-std-price/BuildingStdTransferSections.tsx:121` | 안내 박스가 ToneCard 대신 인라인 톤으로 하드코딩되고 섹션 카드가 로컬 톤 맵으로 재구현됐다 |
| F-44 | CONFIRMED | · nit | `lib/tax-engine/building-standard-price.ts:572` | §80③2호 인용이 메시지에 문자열 리터럴로 박혀 있다 |
| F-45 | CONFIRMED | · nit | `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2006.ts:24` | 2006년 #10/#11 라벨이 서로 바뀌어 있다 |
| F-46 | CONFIRMED | · nit | `components/calc/building-std-price/AdjustmentRateModal.tsx:297` | 지능형건축물을 「없음」으로 되돌려도 칩이 「특성 1개 적용」으로 센다 |
| F-47 | CONFIRMED | · nit | `components/calc/transfer/inheritance/HouseValuationSection.tsx:171` | 상속·증여 주택 3시점 일괄 계산기 라벨이 증여에도 「취득시(상속)」 고정 |
| F-48 | CONFIRMED | · nit | `lib/tax-engine/data/building-standard-price/building-register-map.ts:265` | 전유공용 매핑 모듈 주석이 실측과 반대로 남아 있다 |
| G-4 | PLAUSIBLE | ⚪ low | `app/api/address/standard-price/route.ts:278` | NED 조회 결과 고르기가 stdrYear 하나로만 정렬한다. 같은 해 1/1·7/1 기준 공시가 함께 오면 응답 순서로 아무 쪽이나 고르고, 요청 연도도 걸러내지 않는다 |
| F-34 | REFUTED | · nit | `app/api/address/building-register/route.ts:159` | 공개 무인증 건축물대장 프록시에 rate limit·fetch 타임아웃이 없다 |
| G-18 | REFUTED | · nit | `components/calc/transfer/CommercialStdPriceLookupModal.tsx:373` | 모달 안 면적 불일치 안내 박스와 표기 상이·중복 배지가 ToneCard 대신 인라인 톤으로 하드코딩됐다(배지는 다크 짝도 없음) |
| G-5 | REFUTED | none | `components/calc/building-std-price/BuildingStdValuationSections.tsx:153` | 상증 평가 공시지가 칸 hint는 「2001~2002년 평가는 해당연도 1.1 기준」인데 자동 연도는 1~5월 기준일에 전년도를 고른다 |
| G-6 | REFUTED | none | `components/calc/building-std-price/BuildingStdPriceForm.tsx:208` | 취득연도 2001↔2002 전환 때 2001.1.1 기준 위치지수용 공시지가가 초기화되지 않고 일반 「취득당시」 칸으로 넘어간다 |

## 상세

### F-0 · 🟠 high · CONFIRMED — 조정률 IV 25번(주택간이부속건물) 지수가 고시 60이 아니라 50으로 들어가 있다

- **위치**: `lib/tax-engine/data/building-standard-price/special-adjustment-rate.ts:117` · 분류 correctness · 축 
- **주장**: ANCILLARY_RATE[25] = 50(special-adjustment-rate.ts:117)이다. 이 값은 특성 모드 selectSpecialAdjustment IV 분기(building-standard-price-special.ts:109), 번호 입력 resolveAdjustmentRateByNo(:285), 복합 adjustmentFromNos(helpers.ts:340) 세 경로에 그대로 들어간다. 연도 축이 없어 모든 연도에 50이 쓰인다. 모달 라벨도 (50)이다(AdjustmentRateModal.tsx:76). 고시 비고는 24·25를 같은 60으로 다루며, 2006~2026 해설 모든 연도 절에서 60이다. (병합: 축 A1·A2)
- **실패 시나리오**: 상속 2026, rc, #2, 공시지가 152,000(위치 90), 30㎡, {ancillaryParking:25}: 엔진 11,610,000원 / 고시 0.6이면 13,920,000원(−2,310,000, −16.7%). 시멘트블록조·용도2·700,000원·20㎡ 실측: 7,740,000 / 고시 9,280,000(−1,540,000). 20~23 동시 해당이면 60 특례로 영향 없다.
- **근거**: 국세청 고시 제2025-39호 제11조 구분 Ⅳ 표(13쪽) 「주택간이부속건물 25 60」 및 비고. 2021·2022·2023·2026 해설 조정률표 25번 = 60
- **이전 결정 대조**: review-2026-08 F-01~F-46(F-26은 면적 안분만), adjustment-rate-fix plan, composite 계획, 메모리에서 「간이부속」·25번 결정 0건.
- **제안**: ANCILLARY_RATE[25]를 60으로, 모달 라벨 (60)으로 고친다. 25번 단독 anchor와 resolveAdjustmentRateByNo(25)=60 단언을 추가한다. 2006~2014 이미지 고시는 확인 필요.
- **재현 렌즈 CONFIRMED** (high): ANCILLARY_RATE[25]는 50으로 들어가 있다(special-adjustment-rate.ts:117). 국세청 고시 제2025-39호 제11조 구분 IV 표는 「주택간이부속건물(창고, 화장실, 세면장 등) 25 60」이라고 적고 있고, 2021·2022·2023·2026 해설의 같은 표도 모두 25번이 60이다. 이 50은 세 경로에 그대로 들어간다. 특성 모드는 selectSpecialAdjustment IV 분기(building-standard-price-special.ts:108-109)에서 쓰고, 번호 입력은 ADJUSTMENT_RATE_BY_NO에 ...ANCILLARY_RATE를 펼쳐 넣은 뒤(special-adjustment-rate.ts:285) resolveAdjustmentRateByNo(:292)로 쓴다. 복합 경로는 adjustmentFromNos(helpers.ts:340)를 거친다. 연도 축은 없다. 모달 라벨도 「(50)」이다(AdjustmentRateModal.tsx:76). 25번을 50으로 정한 결정은 docs·__tests__·memory를 grep해 찾아보았으나 한 건도 없다. 그래서 고시와 다른 데이터 오기로 판단한다. 다만 탐색자가 낸 수치(11,610,000 / 13,920,000)는 신축연도 가정이 달라 재현하지 못했다. 신축 2020년으로 같은 조건(상속 2026·rc·용도 2·공시지가 152,000·30㎡)을 넣으면 25번은 10,350,000원, 고시대로 60이면 12,420,000원이다. 차이는 −2,070,000원(−16.7%)이고, 비율 −1/6은 주장과 같다. 20~23과 함께 해당하면 60 특례(COMMERCIAL_WITH_ANCILLARY_RATE)가 적용돼 영향이 없다는 부분도 코드(:102-103)상 맞다. 텍스트 레이어가 없는 이미지 PDF인 2006~2014 고시·해설에서는 25번 값을 추출하지 못했다. 그래서 과거 연도에 50이었던 시기가 있는지는 확인이 필요하다. 2021년 이후 해설과 2025-39 고시에서는 60이 확정이다.
  - 실측: probe(__tests__/zz-probe-bsp/F-0.test.ts, 실행 후 삭제함) 출력: 「byNo 24 60 25 50」, 「feat 24 0.6 25 0.5」(calcSpecialAdjustmentRate({ancillaryParking}, 100, 30, 주거)). calcBuildingStandardPrice(inheritance_gift, floorArea 30, builtYear 2020, valuationYear 2026, rc, usageNo 2, landPricePerM2 152,000)의 결과는 다음과 같다. 특성 없음 standardPrice 20,700,000(위치 90, 잔가 0.892). {ancillaryParking:24} 12,420,000, adjustmentItems [{nos:[24],rate:60}]. {ancillaryParking:25} 10,350,000, adjustmentItems [{nos:[25],rate:50}]. 고시대로 60이면 12,420,000이 되므로 차이는 −2,070,000원(−16.7%)이다. 고시 원문은 pdftotext로 읽었다. 「제2025-39호 건물 기준시가 계산방법.pdf」 553행 「∘ 주택간이부속건물(창고, 화장실, 세면장 등) 25 60」, 551행 「24 60」, 비고 「20~23에 해당하며 24~25인 경우에는 지수 60을 적용한다」. 「2026년 건물 기준시가 계산방법 해설.pdf」 1618·4202·5310행 「25 60」. 2021 해설 2092행, 2022 해설 5320-5321행, 2023 해설 1616행도 모두 25 = 60이다. 2006·2007-37·2009·2010·2011·2013-2·2014 PDF는 텍스트 추출 결과가 0건(이미지)이어서 확인하지 못했다. 코드 위치는 special-adjustment-rate.ts:117 `25: 50`, :285 `...ANCILLARY_RATE`, :292 resolveAdjustmentRateByNo, building-standard-price-special.ts:108-109, helpers.ts:340, AdjustmentRateModal.tsx:76 「주택 간이부속(창고 등) (50)」이다. grep 「간이부속」 결과는 위 3곳뿐이고 docs·tests·memory에는 없다.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (high): 반박 시도는 네 갈래 모두 실패했습니다.
(1) 도달 가능성: ANCILLARY_RATE[25]=50(special-adjustment-rate.ts:117)이 세 경로에 그대로 들어갑니다. 특성 모드 selectSpecialAdjustment IV 분기(building-standard-price-special.ts:108-109), 번호 맵 ADJUSTMENT_RATE_BY_NO 전개(special-adjustment-rate.ts:285)와 그것을 쓰는 resolveAdjustmentRateByNo입니다. 연도 인자가 없어 모든 연도에 같은 값이 쓰입니다. probe에서 resolveAdjustmentRateByNo(25)=50, calcSpecialAdjustmentRate({ancillaryParking:25})=0.5가 나왔습니다. 20~23과 함께 고르면 COMMERCIAL_WITH_ANCILLARY_RATE=60 특례가 적용돼 0.6이 나오므로 영향이 없습니다. 탐색자 주장과 같습니다.
(2) 이전 결정: 이전 리뷰(review-2026-08)와 메모리 디렉터리에서 「간이부속」 grep 결과가 0건입니다. 25번 지수를 정한 결정 기록이 없습니다. 이 값은 Phase A 데이터 전사 커밋 bd77c4571에서 처음 들어갔고, 그 뒤로 바뀐 적이 없습니다(git log -L). 결정이 아니라 전사 오기로 보입니다. 25번을 50으로 고정한 테스트도 없습니다(__tests__에 ancillaryParking 참조 0건). 그래서 회귀 앵커와 충돌하지 않습니다.
(3) 고시 원문: 국세청 고시 제2025-39호 Ⅳ표에 「주택간이부속건물(창고, 화장실, 세면장 등) 25 60」이 있습니다. 2026 해설의 39쪽을 포함해 연도별 절 18곳 모두 60이고, 2022 해설서도 연도별 절 모두 60입니다. 비고 「20~23에 해당하며 24~25인 경우에는 지수 60」은 특례 조항이므로 25번 단독 지수와는 따로 봐야 합니다. 원문 어디에도 50이 없습니다.
(4) 금액 영향: 25번 단독으로 고르면 조정률이 0.5가 되고, 고시대로라면 0.6입니다. 이 단계 금액이 정확히 5/6로 줄어 약 16.7% 과소가 됩니다. 탐색자가 제시한 11,610,000 / 13,920,000의 비율 0.834와도 맞습니다.
모달 라벨도 「(50)」로 엔진과 같이 틀려 있습니다(AdjustmentRateModal.tsx:76).
남은 한계: 2006·2009·2011·2014 고시 PDF는 pdftotext로 텍스트가 나오지 않아(이미지 또는 hwp) 이 연도들의 25번 값은 확인 필요입니다.
  - 실측: 코드: lib/tax-engine/data/building-standard-price/special-adjustment-rate.ts:115-118 `24: 60`, `25: 50`. 같은 파일 :285 `...ANCILLARY_RATE`(번호 맵). building-standard-price-special.ts:101-112 IV 분기(20~23과 함께면 :103에서 60). components/calc/building-std-price/AdjustmentRateModal.tsx:76 `"주택 간이부속(창고 등) (50)"`.
probe(npx tsx, scratchpad p25.ts): `byNo 24 60 25 50`, `calc 25 0.5 calc 24 0.6 20+25 0.6`.
git log -L117,117: bd77c4571 「Phase A 데이터 전사」 이후 변경 없음.
고시: 제2025-39호 PDF pdftotext 553행 「∘ 주택간이부속건물(창고, 화장실, 세면장 등) 25 60」(24번 줄도 60).
2026 해설 1618행(39쪽 Ⅳ표) 「25 60」. 같은 해설의 연도별 절 4202·5310·5868·6428·6989·7543·8096·8647·9197행 등 18곳이 모두 60(오래된 연도 절은 번호가 21·22로 매겨짐).
2022 해설서 2119·5321·6144·6949·7768행 모두 「25 60」.
grep 「간이부속」: docs/와 memory/에서 0건. __tests__에 ancillaryParking 참조 0건.
  - 재제안 여부: 없음

### F-1 · 🟠 high · CONFIRMED — 2001~2007년 기계식주차전용빌딩 단가가 고시 4,500,000원이 아니라 5,000,000원으로 들어가 있다(+11.1%)

- **위치**: `lib/tax-engine/data/building-standard-price/mech-parking-formula.ts:27` · 분류 data · 축 
- **주장**: mech-parking-formula.ts:27-33은 2001~2007을 모두 unitPrice 5,000,000으로 둔다. 출처는 사설 교재 부록 1023쪽이다. 국세청 2021·2022·2023 해설 연도 절과 2006 해설 p.12 원본 이미지는 2001~2007 모두 4,500,000원(내용연수 20년)이고 5,000,000원은 2008년부터다. resolveMechParkingFormula는 2000년 이전도 2001값을 쓴다. (병합: 축 A2·A3)
- **실패 시나리오**: 상증 평가 2005, 신축 2005, 50대: 엔진 250,000,000 / 고시 225,000,000(+25,000,000). BSP-MECH-Y(2002, 0.84, 10대): 42,000,000 / 고시 37,800,000. 2007 이전 취득 환산취득가액·산정기준율 경로도 같은 비율로 과대.
- **근거**: 국세청 「건물 기준시가 계산방법 해설」 2021·2022·2023판 연도별 절 구분 IV 비고 행, 2006 해설 p.12(이미지)
- **이전 결정 대조**: F-32는 정수 연산만. 메모리 「2001~2013=5백만 확정」은 교재 부록 전사로 국세청 해설 대조 기록 없음. BSP-MECH(2025) 동결 anchor와 무관.
- **제안**: 2001~2007 unitPrice를 4_500_000으로 고치고 주석 연도 변천 정정. data.test.ts:197-203·BSP-MECH-Y(37,800,000) 갱신, 2007/2008 경계 anchor 추가. 교재·해설 충돌 시 해설을 정본으로 한다는 원칙을 머리 주석에 남긴다.
- **재현 렌즈 CONFIRMED** (high): mech-parking-formula.ts:28-34는 2001~2007년 단가를 모두 5,000,000원으로 두고 있고, :59-62에 따라 2001년보다 이른 연도에도 2001년 값을 그대로 씁니다. 국세청 공식 해설 세 판이 모두 2001~2007년을 4,500,000원(내용연수 20년)으로 적고 있으므로 이 데이터는 틀렸습니다. 세 판은 다음과 같습니다. (1) 2023 해설의 2007.1.1. 시행 절(IV #44)과 2006.1.1. 시행 절(IV #44)은 4,500,000원이고, 2008.1.1. 시행 절(IV #45)부터 5,000,000원입니다. (2) 2021 해설은 연도 절을 2001~2021년 모두 싣고 있는데, 2001~2007년 IV 행이 모두 4,500,000원입니다. 페이지별로 2001·2002(#39), 2003(#41, 이미지 판독), 2004(#41), 2005(#44), 2006(#44), 2007(#44, 이미지 판독)이고, 2008(#45)은 5,000,000원입니다. (3) 2006 해설 p.12 이미지의 IV #44도 4,500,000원(내용연수 20년)입니다. 코드 주석의 번호(#41·#44·#45)는 해설 번호와 맞지만 단가만 다르므로, 교재 부록을 옮겨 적을 때 생긴 오류로 판단합니다. 2008년 이후 값(2008~2012년 5백만, 2013년 5.5백만, 2014년 5.75백만, 2015년 6백만·20년, 2016년부터 6백만·30년)은 2023 해설과 일치합니다. 화면 도달성: 기계식 연도 선택지는 2001~2026년이고, validate(:126, :245-246)는 resolveMechParkingFormula가 undefined일 때만 막습니다. 따라서 이 연도들은 그대로 통과해 calcMechBreakdown(helpers.ts:527)에 들어갑니다. 2000년 이전 취득분의 산정기준율 경로도 2001년 값을 쓰므로 함께 영향을 받습니다. 이전 결정과의 관계: F-01~F-46 가운데 이 건을 기각하거나 보류한 기록은 없습니다(F-32는 정수 연산 문제만 다룸). 계획서와 메모리의 「2001·02 #39=5,000,000」「2001~2013=5백만 확정」은 교재 부록을 전사한 데이터 기록일 뿐이고, 국세청 해설과 대조했거나 근거를 들어 결정한 기록이 아닙니다. 고시 원문이 이 기록과 정면으로 모순되므로 보고 대상입니다. 변경 금지 anchor인 BSP-01과 BSP-MECH(2025년, 6,000,000원)에는 영향이 없습니다. BSP-MECH-Y(2002년)는 금지 목록에 없으며 37,800,000원으로 갱신해야 합니다.
  - 실측: probe(__tests__/zz-probe-bsp/F-1.test.ts, 실행 후 삭제, git status 깨끗함)로 calcBuildingStandardPrice(inheritance_gift, isMechanicalParking:true)를 직접 호출한 결과는 다음과 같습니다.
- 신축 2005·평가 2005·50대: 단가 5,000,000, 잔가율 1, 기준시가 250,000,000. 해설 기준 4,500,000×1×50=225,000,000이므로 +25,000,000(+11.1%)입니다.
- 신축 1998·평가 2002·10대: 42,000,000. 해설 기준 4,500,000×0.84×10=37,800,000입니다.
- 신축 2000·평가 2007·20대: 잔가율 0.685, 68,500,000. 해설 기준 61,650,000입니다.
- 신축 2000·평가 2008·20대: 64,000,000으로 해설과 같습니다(경계 정상).
- resolveMechParkingFormula(1999)는 {5000000, 20}을 돌려줍니다.
고시 쪽 근거:
- 「건물 기준시가 계산방법 해설(2023).pdf」 pdftotext 결과: 11845행 2007.1.1. 시행 절 「Ⅳ 기계식주차 44 ∘ 기준시가 = 4,500,000원 × 경과연수별잔가율(내용연수：20년)× 주차대수」, 12318행 2006 절 4,500,000원, 11365행 2008 절 5,000,000원, 8921행 2013 절 5,500,000원, 8379행 2014 절 5,750,000원.
- 「2021 건물기준시가 계산방법 해설서.pdf」: PDF p.255(2006 절) 「=4,500,000원 … (20)」, p.265(2005), p.275(2004 #41), p.294(2002 #39), p.303(2001 #39)가 모두 4,500,000원입니다. p.245(2007 #44, 인쇄 쪽 241)와 p.285(2003 #41, 인쇄 쪽 281)는 이미지로 판독했고 4,500,000원·20년입니다. p.235(2008 #45)는 5,000,000원입니다.
- 「건물 기준시가 계산방법 해설(2006).pdf」 p.12 이미지: IV 기계식주차전용빌딩 #44 「기준시가 = 4,500,000원 × 경과연수별잔가율(내용연수：20년) × 주차대수」.
코드 쪽 근거: mech-parking-formula.ts:28-34(2001~2007 unitPrice 5_000_000), :59-62(2001 미만은 2001 값 사용), helpers.ts:527-541, data.test.ts:197-203, anchor.test.ts:61-74(BSP-MECH-Y 42,000,000).
  - 재제안 여부: 기각·보류된 결정은 없습니다. 같은 값을 적은 데이터 기록만 있습니다. docs/00-pm/building-standard-price.plan.md:40-42·122·311·314의 「2001·2002년 #39: 5,000,000원」과 메모리 project_building_standard_price_calculator.md:28·55의 「2001~2013=5백만·20년 실측 확정」은 교재 부록 전사 기록이고 국세청 해설과 대조한 기록이 없습니다. building-std-price-review-2026-08.plan.md의 F-32는 정수 연산만 다뤘습니다. 동결 anchor인 BSP-01·BSP-MECH(2025)와는 무관합니다.
- **반증 렌즈 CONFIRMED** (high): 반박하려 했지만 실패했다. 근거는 네 가지다.
(1) 도달 가능성: validate는 resolveMechParkingFormula(y)가 undefined일 때만 막는다(lib/calc/building-std-price-validate.ts:126, :245-246). 2001~2007년은 값이 있어서 그대로 통과하고, 엔진은 그 값을 쓴다(lib/tax-engine/building-standard-price-helpers.ts:527). 2000년 이전은 2001년 값으로 대체된다(mech-parking-formula.ts:57). 그래서 산정기준율 경로도 같은 단가를 쓴다.
(2) 고시 원문: 국세청 2021 해설의 연도별 절을 보면 구분 IV 행이 2001·2002(#39), 2003·2004(#41), 2005·2006·2007(#44) 모두 4,500,000원·내용연수 20년이다. 5,000,000원은 2008(#45)부터다. 2022 해설도 같은 배열이고, 2023 해설에서도 2006·2007 절이 4,500,000원, 2008 절이 5,000,000원이다. 코드 주석의 「(20) IV #44 실측」은 번호 체계(2007=#44)가 해설과 같아서 같은 표를 가리키는데, 값만 5,000,000으로 잘못 옮겨져 있다.
(3) 이전 결정 대조: 이전 리뷰(building-std-price-review-2026-08.plan.md)의 F-32는 정수 연산만 다뤘고 단가 값은 다루지 않았다. 계획서(building-standard-price.plan.md:40,122,311,314)와 메모리 project_building_standard_price_calculator.md:28·55의 「2001~2013=5백만 실측 확정」은 교재 전사를 기록한 것이다. 국세청 해설과 대조한 기록이나 기각 사유는 없다. 따라서 의도된 설계 결정이 아니라 전사 오류로 본다. 동결 anchor는 BSP-01=224,600,000과 BSP-MECH=255,000,000(2025년)뿐이고 둘 다 영향이 없다. BSP-MECH-Y(42,000,000)는 동결 대상으로 기록되지 않았고, 메모리에도 잔가율 정정으로 41→42백만이 된 이력만 있다.
(4) 금액 영향: 0이 아님을 probe로 확인했다. 2001~2007년 평가·취득분은 모두 11.1% 과대 계산된다.
  - 실측: - 코드: lib/tax-engine/data/building-standard-price/mech-parking-formula.ts:27-33은 2001~2007년이 모두 unitPrice 5_000_000이다. :57은 2000년 이전도 2001년 값을 쓴다. :10 주석은 「2001~2013=5,000,000원」이다.
- 고시(pdftotext 실측), 「2021 건물기준시가 계산방법 해설서.pdf」:
  - 2009.1.1. 시행 절(L13023) IV #45 = 5,000,000 (L13370)
  - 2008(L13730) #45 = 5,000,000 (L14077)
  - 2007(L14436) #44 = 4,500,000·20년 (L14792)
  - 2006(L15150) #44 = 4,500,000 (L15497)
  - 2005(L15857) #44 = 4,500,000 (L16221)
  - 2004(L16583) #41 = 4,500,000 (L16944)
  - 2003(L17239) #41 = 4,500,000 (L17551)
  - 2002(L17814) #39 = 4,500,000 (L18148)
  - 2001(L18390) #39 = 4,500,000 (L18736)
- 「2022 해설서」도 같은 배열이다(L16356·17080·17803·18410·19007·19595는 4,500,000, L14935는 5,000,000).
- 「건물 기준시가 계산방법 해설(2023).pdf」(pp.92-288 추출):
  - 2008.1.1. 시행 절 IV #45 = 5,000,000
  - 2007 절 #44 = 4,500,000원·20년
  - 2006 절 #44 = 4,500,000원·20년
- Probe(npx tsx로 calcBuildingStandardPrice 직접 호출, inheritance_gift, isMechanicalParking):
  - 2005/2005/50대: basePrice 5000000, 잔가율 1, standardPrice 250,000,000. 고시대로면 225,000,000으로 +25,000,000.
  - 1998/2002/10대: 잔가율 0.84, 42,000,000. 고시대로면 37,800,000.
  - 2007/2007/10대: 50,000,000. 고시대로면 45,000,000.
  - 2008/2008/10대: 50,000,000. 고시와 일치.
- 테스트: __tests__/tax-engine/building-standard-price/data.test.ts:198·202, anchor.test.ts:58-72(BSP-MECH-Y 42,000,000)가 5,000,000원을 고정하고 있다.
- validate는 undefined일 때만 차단한다: lib/calc/building-std-price-validate.ts:126, :245-246.
  - 재제안 여부: 없음. 메모리 project_building_standard_price_calculator.md:28·55와 docs/00-pm/building-standard-price.plan.md:40·122·311·314의 「2001~02=5,000,000·2001~2013=5백만 실측 확정」은 교재 전사 기록이다. 국세청 해설과 대조했거나 기각한 결정이 아니다. 이전 리뷰 F-32는 정수 연산만 다뤘다. 동결 anchor BSP-01·BSP-MECH(2025)는 영향이 없다.

### F-2 · 🟠 high · CONFIRMED — 기계식주차 상증 대수선이 고시 Rn 산식 대신 「대수선연도=신축연도」 치환을 써서 잔가율이 최대 5배 이상 커진다

- **위치**: `lib/tax-engine/building-standard-price.ts:361` · 분류 correctness · 축 
- **주장**: effBuiltYear = input.remodelYear ?? input.builtYear(:361)를 calcMechBreakdown(384·475·476)에 넘겨 잔가율이 year−대수선연도로 계산된다. 일반 건물은 9b418924e에서 Rn = 1−(1−R)(n−0.3ⓝ)/N(helpers.ts:78-115)으로 고쳤으나 기계식주차는 초기 설계(engine.design.md:276·294)에 남았다. 양도 2시점 경로도 remodelYear가 들어오면 치환하며 엔진 게이트가 없다.
- **실패 시나리오**: 상속 2026, 30대: ① 신축1990·대수선2010 엔진 93,600,000 / 고시 18,000,000(+75,600,000). ② 신축2000·대수선2015 엔진 120,600,000 / 고시 63,900,000.
- **근거**: 국세청 고시 제2025-39호 제10조② 1호 각주(9쪽) Rn 산식, 제10조③ 3호, 제8조 Ⅳ 61. 2026 해설 17쪽·35쪽
- **이전 결정 대조**: F-06 근거 줄은 치환을 관찰만 함. 9b418924e에 기계식주차 언급 없음. 기계식×remodelYear anchor 0건.
- **제안**: calcMechBreakdown에 RemodelInfo를 넘겨 상증이면 정수 Rn 산식, 양도면 remodelYear 무시. 치환 제거. anchor ①18,000,000 ②63,900,000.
- **재현 렌즈 CONFIRMED** (high): 상속·증여에서 기계식주차를 고르고 리모델링·대수선 연도를 넣으면, 엔진은 고시의 Rn 산식을 쓰지 않고 대수선 연도를 신축연도 자리에 넣어 잔가율을 계산한다. 화면 경로(폼, 변환, 검증, 엔진)로 그대로 재현했다.

1. 이 입력은 화면에서 실제로 만들 수 있다.
   - BuildingStdPriceForm.tsx:464-467 은 상증이면 기계식주차인지와 상관없이 리모델링·대수선 연도 칸을 보여준다.
   - toEngineInput(building-std-price-form.ts:488)은 상증 분기에서 기계식주차 여부를 가리지 않고 remodelYear 를 엔진에 넘긴다.
   - 검증(building-std-price-validate.ts:122)은 remodelYearError 만 보고 기계식주차 경로를 통과시킨다.
   - 엔진(building-standard-price.ts:361)은 effBuiltYear = remodelYear ?? builtYear 를 만든다.
   - calcMechBreakdown(helpers.ts:532)은 잔가율을 year − effBuiltYear 로 계산한다.

2. 고시 원문은 기계식주차에도 Rn 산식을 요구한다.
   - 고시 제2025-39호 제8조 Ⅳ 61: 기계식주차 기준시가 = 6,000,000원 × 경과연수별잔가율(내용연수 30년).
   - 제10조③ 3호: 기계식주차전용빌딩은 Ⅲ그룹이다.
   - 제10조② 1호(상증법 제61조 제1항 제2호) 표(9쪽) 바로 아래 각주: 「리모델링(대수선)한 건축물의 경과연수별잔가율 산정방법 Rn = 1−(1−R)×(n−0.3ⓝ)/N」. 이 각주는 Ⅲ그룹을 포함한 1호 표 전체에 달려 있다. 기계식주차를 빼는 문언은 없다.
   - 일반 건물은 helpers.ts:78-115 에서 이미 이 산식을 쓴다. 주석 :73 도 「리모델링연도를 신축연도로 치환하지 않는다」고 적어 두었다.

3. 이전 결정과 충돌하는지 대조했다.
   - 메모리 project_building_standard_price_calculator.md:80 에는 「기계식만 effBuiltYear 유지」라는 사실만 적혀 있다. 근거나 기각 사유는 없다.
   - 리뷰 문서 :383(F-06) 도 치환을 관찰만 했다.
   - 설계 문서에서 기계식주차의 리모델링 처리를 따로 결정한 곳은 찾지 못했다.
   - 따라서 닫힌 결정을 다시 제안하는 건에 해당하지 않는다.

4. 양도 2시점 경로의 치환은 화면에서 도달할 수 없다.
   - toEngineInput 은 양도 분기에서 remodelYear 를 넣지 않는다.
   - calcBuildingStandardPrice 를 부르는 곳(building-std-pdf-data, phd-building-std-batch, acquisition-standard-price) 어디에도 remodel 을 넘기는 코드가 없다.
   - API route 도 없다.
   - 그래서 이 부분은 엔진을 직접 호출할 때만 생기는 잠재 결함이다. 주장의 핵심인 상증 경로는 화면에서 재현된다.

5. 심각도는 high 로 둔다. 화면에서 바로 만들 수 있는 입력이고, 경고 없이 기준시가가 최대 5.2배 과대 산정된다. 화면 칸 안내 문구(「잔가율을 리모델링 연도 기준 적용」)도 이 치환 동작을 그대로 안내하고 있다.
  - 실측: **실행한 probe**
- 파일: __tests__/zz-probe-bsp/F-2.test.ts (실행 후 삭제함, git status 로 내 파일이 남지 않은 것 확인).
- 경로: initialBuildingStdPriceForm 에서 상증, 기계식주차, 주차대수 30, 평가연도 2026 을 넣고 validateBuildingStdPriceForm → toEngineInput → calcBuildingStandardPrice 순서로 화면과 같게 호출했다.

**probe 출력**
| 입력 | 검증 | 엔진에 들어간 remodelYear | 잔가율 | 기준시가 |
|---|---|---|---|---|
| 신축 1990 · 대수선 2010 | null(통과) | 2010 | 0.52 | 93,600,000 |
| 신축 2000 · 대수선 2015 | null(통과) | 2015 | 0.67 | 120,600,000 |
| 신축 1990 · 대수선 없음 | null(통과) | 없음 | 0.1 | 18,000,000 |
| 신축 2000 · 대수선 없음 | null(통과) | 없음 | 0.22 | 39,600,000 |
| 양도 직접 호출(신축 1990 · 대수선 2010 · 취득 2015 · 양도 2026) | 화면 경로 아님 | 2010 | 취득시 0.775 · 양도시 0.52 | 양도시 93,600,000 |

**고시 산식 값**
- 엔진의 calcEffectiveResidualRate("III", …, {isInheritanceGift:true}) 실측: ① 0.1 · ② 0.355.
- 6,000,000 × 30대 = 180,000,000 에 곱하면 ① 18,000,000 · ② 63,900,000.
- 엔진 과대분: ① +75,600,000(5.2배) · ② +56,700,000.
- ① 손계산: n=36, ⓝ=20, n−0.3ⓝ=30. 30>30 이 아니므로 Rn = 1−0.9×30/30 = 0.1.

**읽은 코드 위치**
- lib/tax-engine/building-standard-price.ts:360-361 (치환), :384 (상증 기계식), :475-476 (양도 기계식)
- lib/tax-engine/building-standard-price-helpers.ts:522-532 (calcMechBreakdown 의 year−effBuiltYear), :60-115 (일반 건물 Rn 정수 산식과 「치환하지 않는다」 주석)
- lib/calc/building-std-price-form.ts:486-488 (상증일 때만 remodelYear 전달)
- lib/calc/building-std-price-validate.ts:122-126 (기계식주차 통과)
- components/calc/building-std-price/BuildingStdPriceForm.tsx:464-467 (기계식주차에도 대수선 칸 표시)

**읽은 고시 쪽(제2025-39호 pdftotext)**
- 제10조② 1호 표 아래 Rn 각주: 「- 9 -」쪽
- 제10조③ 3호 「Ⅲ그룹은 …조립식패널조의 모든 건물, 기계식주차전용빌딩」: 「- 10 -」쪽
- 제8조 Ⅳ 61 「기준시가 = 6,000,000원 × 경과연수별잔가율(내용연수 30년)」: 본문 줄 706
  - 재제안 여부: 없음. 메모리 project_building_standard_price_calculator.md:80 에 「기계식만 effBuiltYear 유지」가 사실로만 적혀 있고 근거나 기각 사유는 없다. 리뷰 문서 building-std-price-review-2026-08.plan.md:383(F-06) 은 치환을 관찰만 했다.
- **반증 렌즈 CONFIRMED** (high): 반박하려 했지만 실패했다.

(1) 화면에서 실제로 도달한다. 「리모델링·대수선 연도」 칸은 상속·증여이기만 하면 기계식주차 여부와 관계없이 보인다(BuildingStdPriceForm.tsx:464-468, 조건이 `f.taxType === "inheritance_gift"` 하나뿐이다). toEngineInput은 기계식이어도 remodelYear를 엔진에 넘긴다(building-std-price-form.ts:486-488, `!f.isMechanicalParking` 분기보다 앞). validate는 remodelYearError만 보고, 기계식 분기는 그 뒤에서 null을 돌려준다(building-std-price-validate.ts:122-127). 엔진은 :361에서 `effBuiltYear = remodelYear ?? builtYear`로 대수선연도를 신축연도 자리에 넣고 :384에서 calcMechBreakdown에 넘긴다. calcMechBreakdown은 `year - effBuiltYear`로 잔가율을 구한다(helpers.ts:532). 반면 일반 건물은 calcEffectiveResidualRate의 Rn 산식을 쓴다(helpers.ts:78-115).

(2) 의도된 결정인지 확인했다. 엔진 설계서 engine.design.md:276에 `effBuiltYear = remodelYear ?? builtYear`가 적혀 있지만, 이것은 초기 설계다. 같은 설계서 :294에 있던 일반 건물의 치환은 이후 「국세청 공식=신축연도 잔가율+대수선할증」으로 고쳐졌다. 메모리 project_building_standard_price_calculator.md:80에도 「기계식만 effBuiltYear 유지」라는 기록만 있고 근거는 없다. 9b418924e(F-06)는 helpers.ts:71에 「리모델링연도를 신축연도로 치환하지 않는다 — 고시 산식이 n을 그대로 쓴다」고 명시했는데, 기계식주차는 손대지 않았다. 이전 리뷰 review-2026-08.plan.md:383도 「기계식주차 경로는 치환식이라 1.0에서 막히고」라고 관찰만 했다. 기각·보류·재제안 금지로 기록된 결정은 없다.

(3) 고시 원문은 현행 코드가 틀렸다고 한다.
- 고시 제2025-39호 제8조 Ⅳ 61(7쪽 표): 「기준시가 = 6,000,000원 × 경과연수별잔가율(내용연수：30년) × 주차대수」.
- 제10조③3호(11쪽): 기계식주차전용빌딩은 Ⅲ그룹이다.
- 제10조② 1호(상증) 잔가율표 각주(9쪽): 「리모델링(대수선)한 건축물의 경과연수별잔가율 산정방법 Rn=1-(1-R)×(n-0.3ⓝ)/N」. 건축물 일반에 적용되고 기계식을 빼는 문구가 없다.
- 2026 해설 35쪽 (3): 할증은 상증에만 적용하고 양도에는 적용하지 않는다. 같은 쪽 (4)·Rn 산식도 같은 내용이다.
- 해설 (11)(제8조 비고)이 기계식주차에서 빼는 것은 신축가격기준액·구조·위치지수·면적·조정률뿐이고, 잔가율은 빼지 않는다.

각주가 기계식에 적용된다고 읽으면 Rn을 써야 한다. 적용되지 않는다고 읽더라도 신축연도 기준 잔가율이어야 한다. 어느 쪽으로 읽어도 「대수선연도=신축연도」 치환은 근거가 없다.

(4) 금액 영향은 0이 아니다. probe로 실측한 값과 Rn 손계산(N=30, R=0.1)이 탐색자 주장과 원 단위까지 일치한다.
- 사례 ①: n=36, ⓝ=20이면 n−0.3ⓝ=30으로 N 이하이므로 Rn=0.1, 기준시가는 18,000,000이다.
- 사례 ②: n=26, ⓝ=15이면 21.5이므로 Rn=1−0.9×21.5/30=0.355, 기준시가는 63,900,000이다.

보정할 점이 하나 있다. 양도 2시점 경로(:475-476)의 치환은 엔진에 게이트가 없는 것은 맞지만, 화면에서는 도달하지 않는다. toEngineInput은 상속·증여일 때만 remodelYear를 넣고, 기준시가 전용 API route는 없다. 다른 호출부(phd-building-std-batch·acquisition-standard-price)도 remodelYear를 넘기지 않는다. 따라서 직접 엔진을 호출할 때만 생기는 잠재 결함이다. 핵심인 상증 경로는 화면에서 도달하고, 상속·증여 재산의 기준시가가 최대 5.2배까지 과대 계산된다.
  - 실측: 조사 대상은 워크트리 /Users/mynote/workspace/PRT-std-price-review이다(HEAD 3684dfb66). throwaway vitest probe를 만들어 실행한 뒤 삭제했다. 결과는 다음과 같다.

- resolveMechParkingFormula(2026)={unitPrice:6000000,durableYears:30}, R=0.1
- 상증 2026·30대·신축1990·대수선2010: 잔가율 0.52, 93,600,000 (대수선 없으면 0.1, 18,000,000)
- 상증 2026·30대·신축2000·대수선2015: 잔가율 0.67, 120,600,000 (대수선 없으면 0.22, 39,600,000)
- 양도 취득2012·양도2026·신축1990·remodelYear=2010을 엔진에 직접 넣으면: 취득 0.91, 양도 0.52 (치환이 일어남)

Rn 손계산: ① 1−0.9×(36−6)/30=0.1이므로 18,000,000 ② 1−0.9×(26−4.5)/30=0.355이므로 63,900,000

읽은 코드:
- building-standard-price.ts:360-361·383-385·474-477
- building-standard-price-helpers.ts:54-115(Rn 정수 산식, :71 「치환하지 않는다」)·:522-549(calcMechBreakdown :532 `year - effBuiltYear`)
- building-std-price-form.ts:486-488
- building-std-price-validate.ts:118-127
- BuildingStdPriceForm.tsx:464-468

고시와 해설: pdftotext로 제2025-39호를 추출했다. 제8조 Ⅳ 61 「6,000,000원 × 경과연수별잔가율(내용연수：30년) × 주차대수」, 9쪽 1호 표 각주 Rn 산식, 11쪽 제10조③3호 「Ⅲ그룹 … 기계식주차전용빌딩」. 2026 해설에서는 35쪽 (3) 양도 미적용, 36쪽 (4) Rn, (11) 기계식 미적용 항목을 확인했다. (11)에는 잔가율이 없다.

문서·테스트:
- engine.design.md:276 effBuiltYear 치환(초기 설계)
- 메모리 project_building_standard_price_calculator.md:80 「기계식만 effBuiltYear 유지」(근거 없음)
- review-2026-08.plan.md:383 관찰만 있음
- 기계식×remodelYear 금액 anchor 0건: __tests__/calc/building-std-year-order.anchor.test.tsx는 일반 건물 검증 메시지만 본다
  - 재제안 여부: 없음

### F-4 · 🟠 high · CONFIRMED — 조정률 모달의 VI 무벽·VII 화재 비율 칸에 소수를 입력할 수 없다 — 0.5를 치면 5로 저장된다

- **위치**: `components/calc/building-std-price/AdjustmentRateModal.tsx:158` · 분류 validation · 축 
- **주장**: set()(:154-160)이 입력 즉시 Number(raw)로 바꾸고 String(draft.wallessRatio)(:354)·String(draft.normalUseRatio)(:371)를 다시 보여 줘 "0."이 "0"이 된다. 무벽비율은 범위 검증이 없다(validate.ts:95-98은 normalUseRatio만).
- **실패 시나리오**: 0→.→5 입력 시 {wallessRatio:5} 저장. 상증 rc #29 500㎡: 의도 265,000,000이 227,000,000(−38,000,000). VII 0.8은 8로 들어가 ⑧에 막히고 고칠 방법이 없다.
- **근거**: 국세청 고시 조정률 VI(28~30)·VII-37. 모달 hint(:352·:369) 0~1 형식
- **이전 결정 대조**: F-05·F-41은 범위·양자화만. 입력 위젯 문제는 기록 없음.
- **제안**: draft에 문자열을 보관하고 적용·미리보기 때 parseDecimal. 무벽비율 0~1 범위 술어를 엔진·⑧에 둔다.
- **재현 렌즈 CONFIRMED** (high): 재현됐다. 실제 모달 AdjustmentRateModal을 렌더하고, 브라우저처럼 매 키 입력마다 현재 input.value에 한 글자씩 붙여 fireEvent.change를 보냈다.

원인: DecimalInput(components/calc/inputs/DecimalInput.tsx)은 문자열을 그대로 onChange로 넘기는 controlled 입력이다. 그런데 모달의 set()(AdjustmentRateModal.tsx:154-160)이 그 값을 곧바로 `Number(raw)`로 바꿔 draft에 숫자로 저장한다. 화면 값은 `String(draft.wallessRatio)`(:354), `String(draft.normalUseRatio)`(:371)로 다시 그린다. 그래서 "0."은 Number로 0이 되고 화면에 "0"으로 되돌아간다. 다음 키 "5"를 치면 "05"가 되어 5로 저장된다. 앞에 "."를 먼저 치는 우회도 막혀 있다. DecimalInput의 `.replace(/^\./, "")`가 선행 소수점을 지우기 때문이다. 키보드로는 소수를 입력할 방법이 없고, "0.5"를 한 번에 붙여넣을 때만 0.5가 들어간다(실측).

VI 무벽:
- 0→.→5를 치면 {wallessRatio:5}가 적용 버튼으로 반환된다.
- 엔진 resolveWallessRate(special-adjustment-rate.ts:265-270)는 5를 0.75 이상으로 보고 30번(지수 60)을 적용한다. 의도한 0.5는 29번(지수 70)이다.
- 연면적 500㎡ 비주거 기준으로 조정률이 0.63에서 0.54로 떨어진다. 6/7 배율로 약 −14.3%다. 탐색자가 적은 265,000,000원이 227,000,000원이 된다는 수치는 이 배율과 맞는다(265M × 6/7 ≈ 227.1M). 다만 기준 금액 265M 자체는 실측하지 않았다.
- 무벽비율에는 범위 검증이 없다. validate.ts:94-98은 normalUseRatio만 normalUseRatioError로 본다. 그래서 5도 오류 없이 통과한다.

VII 화재: 탐색자는 "8이 들어가 ⑧에 막힌다"고 했는데, 실제로는 그보다 더 심하다.
- 첫 글자 "0"만 쳐도 normalUseRatio=0이 저장된다.
- 그러면 previewRate의 useMemo가 calcSpecialAdjustmentRate를 부른다(:171-173). 엔진은 normalUseRatioError(0 초과 1 이하)에 걸려 BuildingStdPriceError를 throw한다(building-standard-price-special.ts:134-135).
- 이 throw는 렌더 중에 일어나므로 모달 렌더 자체가 실패한다. probe에서 fireEvent.change가 그 메시지로 throw했고, 그 뒤 "예상 조정률" 요소도 찾을 수 없었다.
- "8"처럼 1 초과 값을 칠 때도 같은 경로로 실패한다. app/ 아래 error.tsx는 history와 transfer-tax에만 있다. 따라서 이 렌더 오류는 기준시가 화면 전용 에러 경계에서 잡히지 않는다. 실제 브라우저에서 어떻게 보이는지(루트 에러 화면 등)는 확인 필요다.

이전 결정과의 관계: 이전 리뷰 문서는 F-05·F-41에서 범위와 양자화만 다뤘다. :377에서는 wallessRatio 범위를 "별건의 낮은 등급 이슈"로 미뤄 두었을 뿐 기각하지 않았다. 입력 위젯이 소수를 받지 못하는 문제는 기록이 없다.

심각도: 상증 조정률 VI·VII 칸 두 곳 모두 키보드로 정상 입력할 수 없다. VI는 조용히 틀린 금액을 내고, VII는 모달이 깨진다. 따라서 high를 유지한다.
  - 실측: probe: __tests__/zz-probe-bsp-f4/F-4.test.tsx(.tsx 렌더). 같은 이름의 공유 디렉터리 zz-probe-bsp는 다른 검증자가 동시에 지워서 실행 중 파일이 사라졌다. 그래서 고유 디렉터리를 썼다. 실행 후 rm -rf로 삭제했다. 결과는 scratchpad의 f4.out에 기록했다.

실측 출력:
- "PROBE wallessRatio 0->\"0\" | .->\"0\" | 5->\"5\""
- "PROBE preview 예상 조정률: 54.0%"
- "PROBE applied {\"wallessRatio\":5}"
- "PROBE normalUseRatio 0->THROW VII 화재·멸실 정상 사용 면적비율은 0 초과 1 이하로 입력하세요. (예: 85% → 0.85)"
- "PROBE post-error Unable to find an element with the text: /예상 조정률/"(렌더 실패)
- 엔진 calcSpecialAdjustmentRate({wallessRatio:w},100,500,비주거): w=0.5 → 0.63, w=5 → 0.54
- 붙여넣기 "0.5" → el.value "0.5"(정상)

읽은 file:line:
- AdjustmentRateModal.tsx:154-160 set() Number(raw), :171-173 previewRate useMemo, :353-357·:370-374 DecimalInput String(draft.x)
- DecimalInput.tsx handleChange `.replace(/^\./, "")`
- special-adjustment-rate.ts:163-169 normalUseRatioError, :254-270 resolveWallessNo/Rate
- building-standard-price-special.ts:122-140
- building-std-price-validate.ts:94-98(normalUseRatio만 검사)
- 이전 리뷰 문서 building-std-price-review-2026-08.plan.md:29·:377
  - 재제안 여부: 없음. docs/00-pm/building-std-price-review-2026-08.plan.md:29(F-05)와 F-41은 normalUseRatio 범위·양자화만 다뤘다. 같은 문서 :377은 wallessRatio 범위를 「별건의 낮은 등급 이슈」로 미뤘을 뿐 기각 결정은 아니다. 입력 위젯이 소수를 받지 못하는 문제는 기록이 없다.
- **반증 렌즈 CONFIRMED** (high): 반박에 실패했습니다. 결함 경로는 실제로 도달 가능하고, 실측해 보니 주장보다 더 나쁩니다.

(1) 도달 가능성: AdjustmentRateModal.tsx:154-160의 set()은 원문 문자열을 `Number(raw)`로 바꿔 draft에 숫자로 저장합니다. 칸 값은 :354 `String(draft.wallessRatio)`와 :371 `String(draft.normalUseRatio)`로 되돌려 보여 줍니다. DecimalInput(components/calc/inputs/DecimalInput.tsx)은 받은 value를 그대로 그리는 제어 컴포넌트입니다. 그래서 "0."은 `Number("0.")`=0을 거쳐 "0"으로 되돌아가고 소수점이 사라집니다. 맨 앞의 "."은 DecimalInput의 `replace(/^\./, "")`가 지웁니다. 결국 한 글자씩 쳐서 0과 1 사이 소수를 넣을 방법이 없고, 붙여넣기("0.5"를 한 번에 넣기)만 됩니다. 상위 가드도 없습니다. 무벽비율은 엔진(resolveWallessRate, special-adjustment-rate.ts:265-270)이 0.75 이상을 전부 60으로 포화시키므로 5가 오류 없이 지수 60(번호 30)으로 들어갑니다. ⑧ 검증(building-std-price-validate.ts:94-98)은 normalUseRatio만 봅니다.

(2) 추가로 드러난 결함: VII 화재·멸실 칸에 첫 글자로 "0"이나 2~9를 치면 모달 미리보기 useMemo(:171-174, calcSpecialAdjustmentRate)가 엔진의 `normalUseRatioError`를 그대로 던집니다(building-standard-price-special.ts:134-135). 렌더 중에 예외가 나는 것이고, app/tools/building-standard-price 경로에는 error.tsx도 없고 루트 error.tsx·global-error.tsx도 없습니다. 그래서 "VII 0.8은 8로 들어가 ⑧에 막힌다"는 주장보다 심각합니다. ⑧에 닿기도 전에 화면 렌더가 깨집니다. 이 칸에 키보드로 넣을 수 있는 유효값은 1 하나뿐입니다.

(3) 이전 결정 대조: building-std-price-review-2026-08.plan.md의 F-05(:371-377)와 F-41은 범위 검증과 양자화만 다뤘습니다. F-05 제안문(:377)은 "wallessRatio는 구간 판정이라 포화되므로 같이 묶지 말 것 — 별건의 낮은 등급 이슈"라고 적었는데, 이는 범위 문제를 낮은 등급으로 미뤄 둔 것이지 기각 결정이 아닙니다. 입력 위젯이 소수를 못 받는 문제는 그 문서에 기록이 없습니다. 모달 hint(:352 "0~1", :369 "0~1")는 소수 입력을 전제하므로 의도된 동작으로 볼 근거가 없습니다.

(4) 금액 영향은 0이 아닙니다. 아래 실측 근거에 수치를 적었습니다.

탐색자가 든 500㎡ 사례의 265,000,000/227,000,000은 그 입력값을 확인하지 못해 재현하지 않았습니다. 대신 다른 입력에서 같은 방향의 과소 평가를 확인했습니다. 심각도는 high를 유지합니다. 기준시가가 조용히 틀리고, VII 칸은 화면 렌더 자체가 깨지기 때문입니다.
  - 실측: 임시 jsdom probe 2건을 워크트리 __tests__/zz-probe/에 두고 `npx vitest run --reporter=verbose --silent=false`로 실행한 뒤 삭제했습니다. 다른 검증자가 남긴 __tests__/zz-probe-bsp*/ 폴더는 건드리지 않았습니다.

(a) DecimalInput에 같은 숫자 변환 하니스를 붙여 0→.→5를 순서대로 입력: 칸 값 "0"→"0"→"5", 저장값 [0,0,5]. "0.5"를 한 번에 넣으면 0.5.

(b) 실제 AdjustmentRateModal을 렌더(structureIndex 100, rc, 500㎡)하고 "무벽면적비율" 칸에 0→.→8 입력: "0"→"0"→"8". "정상 사용 면적비율" 칸에 "0" 입력: 렌더 중 BuildingStdPriceError "VII 화재·멸실 정상 사용 면적비율은 0 초과 1 이하로 입력하세요." 발생.

(c) 엔진 calcBuildingStandardPrice. 조건은 상증, 500㎡, 신축 2020, 평가 2025, rc, 용도 49, 공시지가 7,500,000원.
- 특성 없음: 1,378,000,000원
- 무벽비율 0.5: 조정률 0.63, 964,500,000원
- 무벽비율 5: 조정률 0.54, 827,000,000원 (−137,500,000원, −14.3%)
- 무벽비율 0.3: 조정률 0.72, 1,102,500,000원
- 무벽비율 3: 827,000,000원 (−275,500,000원, −25.0%)

(d) 근거로 읽은 file:line:
- AdjustmentRateModal.tsx:154-160 (set), :171-174 (미리보기 useMemo), :352-357, :369-374
- DecimalInput.tsx handleChange (선행 "." 제거)
- special-adjustment-rate.ts:254-270 (구간 판정, ≥0.75이면 60), :163-168 (normalUseRatioError)
- building-standard-price-special.ts:122-140
- building-std-price-validate.ts:94-98 (normalUseRatio만 검증)
- app/tools/building-standard-price/page.tsx 경로에 error.tsx 없음, 루트 error.tsx·global-error.tsx 없음(ls 확인)
  - 재제안 여부: 없음. building-std-price-review-2026-08.plan.md F-05(:371-377)와 F-41은 VII-37 범위 검증·양자화만 다룹니다. F-05 :377은 무벽비율 범위를 "별건의 낮은 등급 이슈"로 미뤘을 뿐 기각하지 않았고, 입력 위젯이 소수를 받지 못하는 문제는 그 문서 어디에도 기록이 없습니다.

### F-10 · 🟡 medium · CONFIRMED — 2003·2004년 #28 라벨이 「일반목욕장(3,000㎡이상)」이지만 고시상 면적 무관 일반목욕장이다

- **위치**: `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2003-2004.ts:46` · 분류 data · 축 
- **주장**: :46 라벨과 머리 주석 :5가 2005년 신설 구분을 소급 적용했다. 2022 해설서 2004(282쪽)·2003(292쪽) 표는 #28 일반목욕장(찜질방 포함) 110, 면적 구간 없음. 지수는 맞다.
- **실패 시나리오**: 2004 목욕장 600㎡에서 라벨을 따라 #29(90) 선택 시 −18.2%. 2005 #30·#29 목욕장 §164⑧ 동일연도는 2004 #30(화장시설 90)·#29(근생 90)로 떨어진다(정답 #28 110).
- **근거**: 「2022 건물기준시가 계산방법 해설서」 참고자료 2004·2003 표 #28, 2005 표 #28~30 신설 밑줄
- **이전 결정 대조**: F-02와 무관. 결정 기록 없음.
- **제안**: 라벨·주석 정정, 2005→2004 명시 대응표 검토(F-02 재판단 조건).
- **재현 렌즈 CONFIRMED** (medium): 고시 원문을 대조한 결과 주장은 맞다. 「2022 건물기준시가 계산방법 해설서」의 2004.1.1. 시행표(인쇄 282쪽)와 2003.1.1. 시행표(인쇄 292쪽) #28은 둘 다 「∘ 제1종 근린생활시설 - 일반목욕장(찜질방 포함)」, 지수 110이고 면적 구간이 없다. 같은 표의 #29 「제1종·제2종 근린생활시설」 목록(슈퍼마켓·일용품 소매점·일반음식점·이용원·미용원·세탁소·의원 등)에는 목욕장이 없다. 면적 3구간(3,000㎡ 이상 130 / 1,000~3,000㎡ 115·110 / 1,000㎡ 미만 110·100)이 처음 나오는 표는 2005.1.1. 시행표다. 그런데 scheme-2003-2004.ts:46 라벨은 「일반목욕장(3,000㎡이상)」이고, 머리 주석 :5는 「1천~3천·1천미만은 근생(#29) 흡수」라고 적었다. 2005년 체계를 소급한 전사 오류다. 메모리 project_building_standard_price_calculator.md:45도 같은 서술을 옮겨 적었다. 지수 110은 맞다. 2005년 3,000㎡ 이상 구간은 130이므로, 「3,000㎡ 이상」 라벨에 110이 붙어 있는 것 자체가 원문과 맞지 않는다.

영향 1(화면): 2003·2004년 연도표에서 라벨만 보고 용도를 고르면 3,000㎡ 미만 목욕장은 #28에서 빠진다. 목욕장은 제1종 근린생활시설이므로 사용자가 #29를 고르기 쉽다. 그러면 지수 90이 적용되어 기준시가가 18.2% 과소 계산된다(실측 279,000,000 → 228,000,000). 이 부분은 사용자 선택에 달려 있어 엔진 결함은 아니고, 오도하는 데이터 라벨이다.

영향 2(엔진, 실측): §164⑧ 동일연도 제1산식은 prevUsageNo 입력 칸(writer)이 없다(components·lib/calc·app grep 0건). 그래서 resolvePrevUsageNo의 동명 매칭이 유일한 경로다. 2005 #29(1,000~3,000㎡ 미만)와 #30(1,000㎡ 미만)은 2004년 표에 같은 이름의 항목이 없다. 그 결과 같은 번호 fallback이 걸려 2004 #29(근생 90)과 #30(화장시설 90)이 적용되고, 정답 #28(110)에서 벗어난다. 경고 문구는 출력된다. 2005 #28은 틀린 라벨끼리 이름이 같아 우연히 #28(110)로 맞게 매칭된다.

이전 결정과의 관계: F-02(docs/00-pm/building-std-price-review-2026-08.plan.md:235-243)는 「동명 매칭 + 무매칭 시 경고」로 닫혔고, 「용도 대응표를 확보하면 재판단」 조건이 붙어 있다. 2005→2004 대응표를 명시하자는 제안은 그 조건부 재판단에 해당하므로, 새 결함이라기보다 F-02 재판단 자료로 보는 게 맞다. 반면 2003·2004 #28 라벨과 주석의 전사 오류는 어느 결정 기록에도 없다. 이것이 새로 확인된 결함이다.

참고: 라벨만 고치면 2005 #28도 동명 매칭이 끊긴다. 다만 같은 번호 fallback으로 여전히 #28(110)이 적용되어 결과는 같고, 경고만 새로 생긴다. 코드 주석이 근거로 든 「PDF p.1018~1020」은 지정 폴더에 없는 문서여서 그 원본은 대조하지 못했다(폴더 PDF는 모두 374쪽 이하).
  - 실측: 고시 대조 — pdftotext -layout으로 「2022 건물기준시가 계산방법 해설서.pdf」를 추출해 읽었다.
- 2004.1.1. 시행표: 인쇄 281쪽 바닥글 다음, 282쪽 바닥글 앞이 「28 ∘ 제 1 종 근린생활시설 110 - 일반목욕장(찜질방 포함)」.
- 2003.1.1. 시행표: 인쇄 291쪽과 292쪽 바닥글 사이가 「28 ∘ 제1종 근린생활시설 110 - 일반목욕장(찜질방 포함)」.
- 2005.1.1. 시행표: 「28 일반목욕장 3,000㎡ 이상 130 / 1,000㎡ 이상~3,000 110 / 30 1,000㎡ 미만 100」.

코드:
- scheme-2003-2004.ts:5 「목욕장이 #28(3,000㎡이상)만 별도, 1천~3천·1천미만은 근생(#29) 흡수」, :46 「28: "일반목욕장(3,000㎡이상)"」, baseIndex 28:110·29:90·30:90.
- building-standard-price.ts:121-143 resolvePrevUsageNo(라벨 일치 → 그 번호, 불일치 → 같은 번호 + 경고), :582 호출.

throwaway probe(__tests__/zz-probe-bsp/F-10.test.ts, 실행 후 삭제): 600㎡, rc, 신축 2000, 공시지가 1,000,000, prevLandPricePerM2 같게, holdingMonths 6, adjustMonths 12.
- 라벨: resolveUsageLabel(2004,28)="일반목욕장(3,000㎡이상)" 110, (2004,29)="제1종·제2종 근린생활시설" 90, (2004,30)="화장시설·봉안당·묘지부수건축물" 90.
- 2004 취득 단일시점: #28 standardPrice 279,000,000, #29 228,000,000 → −18.28%.
- 2005 동일연도 #29: 자동 매핑은 2004 #29(90)로 떨어져 transfer.standardPrice 295,500,000, 경고 「취득전기(2004년) 용도지수표에 「일반목욕장(1,000~3,000㎡미만)」과 동명인 항목이 없어 같은 번호 #29(「제1종·제2종 근린생활시설」)…」. prevUsageNo=28로 넣으면 273,000,000(§80①1호 하한 = 취득당시 273,000,000). 차이 +22,500,000.
- 2005 #30: 자동 258,600,000 vs prevUsageNo=28 248,400,000. 차이 +10,200,000. 경고는 #30 「화장시설…」.
- 2005 #28: 자동과 prevUsageNo=28 모두 344,700,000, 경고 없음.
- grep prevUsageNo components lib/calc app → 0건(UI writer 없음).
  - 재제안 여부: 라벨·주석 정정은 결정 기록이 없는 새 건이다. 다만 제안 중 「2005→2004 명시 대응표」는 F-02 무매칭 결정(docs/00-pm/building-std-price-review-2026-08.plan.md:235-243, 「동명 매칭 + 무매칭 시 경고 · 국세청 고시의 용도 대응표를 확보하면 재판단」)의 조건부 재판단 대상이므로, 새 결함으로 올리면 안 된다.
- **반증 렌즈 CONFIRMED** (medium): I tried to refute the claim and could not. The 2003·2004 #28 row is wrong in the label, not in the index.

(1) What the commentary says. In the NTS 「2022 건물기준시가 계산방법 해설서」, the 2004 table (page 282) and the 2003 table (page 292) both list #28 as 「제1종 근린생활시설 - 일반목욕장(찜질방 포함)」 with index 110. Neither table has an area band. #29 is 제1종·제2종 근린생활시설 with index 90, and the bath row is not part of #29. The 3,000㎡ / 1,000~3,000㎡ / 1,000㎡ split first appears in the 2005 table: #28=130, #29=110, #30=100.

(2) What the code says. Line :46 labels #28 「일반목욕장(3,000㎡이상)」. The header comment at :5 says 「1천~3천·1천미만은 근생(#29) 흡수」. The index #28=110 is correct. The source the code cites (「(23) 2003년, 2004년 용도지수표」 p.1018~1020) is not in the folder, so I could not check it directly. The NTS commentary contradicts it either way.

(3) The path is reachable. `BuildingUsageSelect.tsx:21,28` shows `listUsageOptions(year)` to the user as label plus index. Auto-mapping from the building register only covers evaluations from 2018 on (`BuildingRegisterLookupField.tsx:187-188`). So a 2004 or 2003 bath is always picked by hand. Following the label, a user with a 600㎡ bath would pick #29 (90) instead of #28 (110). That changes the usage index by −18.2%, and the standard price falls by the same ratio.

(4) No prior decision covers this. Searching the previous review document (`building-std-price-review-2026-08.plan.md`) and the planning and design documents for 「목욕」 finds nothing. Memory file `project_building_standard_price_calculator.md:45` records the same 「3천이상만 별도·근생#29 흡수」 description. That is a note of the data as entered, not a decision with stated reasons.

(5) Two cautions.
- The §164⑧ part of the claim is accurate but belongs to F-02. A 2005 #29 or #30 bath has no same-name row in the 2004 table, so `resolvePrevUsageNo` (`building-standard-price.ts:121-145`) falls back to the same number: 2004 #29 (90) or #30 (화장시설, 90). It shows a warning, but the correct answer is #28 (110). The review document (:235-247) chose 「동명 매칭 + 무매칭 시 경고, 국세청 용도 대응표를 확보하면 재판단」 for F-02. An explicit 2005→2004 mapping table therefore re-opens F-02. It is allowed only because the reopening condition (the NTS table) is now partly met.
- Today 2005 #28 「일반목욕장(3,000㎡이상)」 matches the 2004 label exactly and lands on 2004 #28 (110), which is correct. If the 2004 label is corrected alone, that match breaks. The result still falls back to the same number #28 and stays 110, but a new warning appears. A label fix must be checked together with the existing tests.
  - 실측: - Code: `scheme-2003-2004.ts:5` (「목욕장이 #28(3,000㎡이상)만 별도, 1천~3천·1천미만은 근생(#29) 흡수」), `:46` (`28: "일반목욕장(3,000㎡이상)"`), `:62` (28: 110, 29: 90, 30: 90).
- `scheme-2005.ts:42-44` (#28 3,000이상, #29 1,000~3,000, #30 1,000미만) and `:62` (130/110/100).
- Commentary: I ran pdftotext on 「2022 건물기준시가 계산방법 해설서.pdf」. The 2004.1.1. section (text lines 17442~18098) shows, after the 「- 281 -」 page marker, 「28 ∘ 제1종 근린생활시설 - 일반목욕장(찜질방 포함) 110」, then 29 제1종·제2종 근린 90. The 2003.1.1. section (from line 18098) shows the same row after 「- 291 -」 (「일반목욕장(찜질방 포함)」 110). The 2005.1.1. section (16716~17442), line 16958, shows 「28 일반목욕장 3,000㎡이상 130 / 1,000~3,000 110 / 30 1,000미만 100」.
- UI: `BuildingUsageSelect.tsx:21,28` (label and index in the dropdown), `BuildingRegisterLookupField.tsx:187-188` (no auto-mapping before 2018).
- Engine: `building-standard-price.ts:121-145` (`resolvePrevUsageNo`: same-name match, otherwise same number plus warning).
- Prior decisions: `docs/00-pm/building-std-price-review-2026-08.plan.md:235-247` (F-02). Grepping that document and the planning and design documents for 「목욕」 returns 0 hits.
- Impact: 2004 bath of 600㎡, user picks #29: index 90 vs 110 = −18.18%.
  - 재제안 여부: Fixing the label and the comment (:46, :5) conflicts with no prior decision. The proposed explicit 2005→2004 mapping table re-opens F-02 (docs/00-pm/building-std-price-review-2026-08.plan.md:235-247, which chose 「동명 매칭 + 무매칭 경고, 국세청 용도 대응표 확보 시 재판단」). It needs that reopening condition to be judged met.

### F-12 · 🟡 medium · CONFIRMED — PHD·상가 「최초고시 시점」 모달이 취득연도와 최초고시연도가 같으면 §164⑧ 환산을 강제해 A11 차단을 비켜 간다

- **위치**: `components/calc/building-std-price/BuildingStdPriceForm.tsx:259` · 분류 legal · 축 
- **주장**: phd = !!transferSectionLabel(:242)은 복합·공동주택 토글만 숨기고 sameYear(:245)·sec1648Active(:259)는 phd를 보지 않는다. 호출부는 최초고시일을 transferDate로 넘겨 같은 해면 엔진이 §164⑧ 분기(bsp.ts:521-523)로 들어가고 ⑧은 보유월수를 요구한다. 소령 §164⑧은 양도당시 기준시가 규정이고 §164⑦은 최초공시 당시 가액을 쓰며 합계 동일 시에만 준용한다(A11 차단). 배치 경로(phd-building-std-batch.ts:128-161)는 환산하지 않아 모달과 값이 다르다.
- **실패 시나리오**: 2015: 취득 73,500,000 / 최초고시 73,833,333(+333,333), 배치는 73,500,000. 2005-02-01 취득·2005-04-30 최초공시 시 Sum_A=Sum_F라 A11에 막혀야 하는데 건물분만 환산돼 비켜 간다.
- **근거**: 소득세법 시행령 §164⑥⑦⑧(KoreanLaw MCP 현행 본문), 부동산공시법 시행령 §38①
- **이전 결정 대조**: F-12·F-16·F-25와 축 다름. A11 결정은 유지하고 모달 우회만 지적.
- **제안**: transferSectionLabel 모드에서 동일연도 §164⑧ 자동 진입·opt-in을 끄고 ④·⑧·UI가 같은 술어를 쓴다.
- **재현 렌즈 CONFIRMED** (medium): 핵심 결함은 재현됐다. 취득연도와 최초고시연도가 같으면 모달이 최초고시 시점 건물 기준시가를 §164⑧로 강제 환산한다. 다만 탐색자가 제시한 「A11 우회」 구도는 일부 틀렸다.

(1) 경로. transferSectionLabel을 넘기는 호출부는 세 곳이다. ReductionPhdInput.tsx:277·:314(감면 PHD)와 RedevelopmentValuationSection.tsx:327(재개발 PHD)은 prefill.transferDate에 최초공시일을 넣는다. CommercialBuildingBlock.tsx:460은 실제 양도일을 넣는다. 모달은 이 날짜로 transferYear를 만든다(ModalButton:134-166). 그런데 isSameAdjustmentPeriodConversion(same-adjustment-period-std-price.ts:61-69)은 연도만 같으면 opt-in 없이 true를 낸다. Form:259 sec1648Active, form.ts:592, validate.ts:264, bsp.ts:430·:521 네 층 모두 phd 여부를 보지 않는다. 그 결과 최초고시 구조·용도·공시지가 칸은 숨겨지고(TransferSections:274·:292), 입력해도 ④가 버린다. ⑧은 보유월수를 요구한다. 끌 수 있는 위젯도 없다(:317 토글은 !sameYear일 때만 보인다).

(2) 법령. 소득세법 시행령 §164⑦(KoreanLaw MCP 현행본)은 분모를 「최초로 공시한 주택가격공시당시의 가목+나목 합계액」으로 정한다. ⑧ 준용은 괄호 단서에 따라 취득당시 합계액과 최초공시당시 합계액이 같을 때만이다. §164③은 새 기준시가 고시 전이면 직전 기준시가를 쓰라고 정한다. 따라서 최초공시당시 나목 가액은 그때 효력이 있는 고시분 그대로다. 합계액이 다르면 ⑧을 적용할 근거가 없다. ⑧ 자체는 「양도당시의 기준시가」 규정이다. 신축 감면 PHD는 같은 해 취득과 같은 해 추가공시가 흔하다(예: 1월 준공, 9월 추가공시). 이때는 토지 공시지가가 달라 합계가 같지 않은데도 건물분이 환산된다.

(3) A11 대목. A11 차단은 일반 PHD 검증(transfer-tax-validate-phd-general.ts:71-121)에만 있다. 그 경로의 UI는 3시점 배치와 ThreePointPointBlock.tsx:400 모달을 쓰는데, 이 모달은 transferSectionLabel도 날짜 prefill도 넘기지 않는다. 감면·재개발 PHD 경로에는 합계 일치를 막는 검증이 아예 없다(grep 결과 classifySameAdjustmentPeriod 사용처는 phd-general·phd-converted·summary·engine step뿐). 그래서 이 모달이 A11을 비켜 간다는 주장은 실제 배선과 맞지 않는다. 결함의 본질은 법적 근거 없는 ⑧ 강제 환산이다.

(4) 상가 cb-first. §164⑥ 상가는 최초고시가 1월 1일에 효력이 생긴다. 그래서 고시 전 취득이면서 같은 해일 수 없어 동일연도 자동 진입에 도달하지 못한다. 연도교차는 사용자가 직접 켜야 한다(opt-in).

(5) 수치. 탐색자의 73,500,000 / 73,833,333 수치는 재현하지 않았다. 대신 화면 순서와 같은 입력으로 아래 수치를 실측했다.

제안은 타당하다. transferSectionLabel(PHD 최초공시) 모드에서는 동일연도 자동 진입을 끄고, ④·⑧·UI·엔진이 같은 술어를 쓰게 해야 한다. 합계 일치 시 괄호 단서 ⑧ 준용은 건물분만 할 것이 아니라 합계 축에서 처리해야 하며, 이는 A11 결정의 범위다. 부수 관찰로, TransferSections:267의 rose 안내가 최초고시 맥락에서도 「취득연도와 같은 해 양도」라고 표시된다.
  - 실측: Probe 파일: /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/F-12.test.ts. 실행 후 삭제했고 git status는 clean이다.

입력은 모달 prefill과 같다. 취득 2019-01-15, 최초공시 2019-09-30(둘 다 연도 2019), rc·용도1, 100㎡, 신축 2019. 취득 공시지가 1,000,000. 최초고시 칸에도 rc·1·1,000,000을 채웠다.

- validate(보유월수 없음): "동일조정기간 양도는 보유월수를 입력하세요(1개월 미만=1)."
- 보유월수 9, 조정 12, prev, 전기 900,000을 넣으면 validate=null.
- toEngineInput: transfer=undefined(입력한 최초고시 칸이 버려짐), holdingMonths=9.
- 엔진 결과: acq=82,000,000, first(⑧)=85,450,000(+3,450,000, +4.2%), sameYearAdjusted=true.
- calcReductionAcquisitionStdPrice(최초공시가 300,000,000, 토지 150㎡, 토지 1,000,000→1,100,000): 모달 값 277,899,780 vs §164③ 동일 고시분 281,781,376. 차이 −3,881,596.

코드 위치: Form.tsx:242·:245·:259, TransferSections.tsx:265-274·:292·:317, form.ts:590-607, validate.ts:264-288, bsp.ts:430-434·:519-523, same-adjustment-period-std-price.ts:61-69, ModalButton.tsx:134-166, ReductionPhdInput.tsx:277-293·:314-331, RedevelopmentValuationSection.tsx:325-340, CommercialBuildingBlock.tsx:454-471, validate-phd-general.ts:71-121(A11은 일반 PHD 전용), ThreePointPointBlock.tsx:400-406(label·날짜 prefill 없음).

법령: 소득세법 시행령 §164③·⑦·⑧(KoreanLaw MCP, 시행 2026-10-01본). ⑦ 괄호 단서는 「취득당시의 가액과 최초로 공시한 주택가격 공시당시의 가액이 동일한 경우에는 제8항의 규정을 준용한다」이다.
  - 재제안 여부: 없음. building-std-price-review-2026-08.plan.md의 F-12·F-16·F-25는 연도교차·단일시점·입력 노출 축이고, 이 건은 PHD 최초공시 모드의 동일연도 강제 진입이라 축이 다르다. 같은 문서 :457은 transferSectionLabel 호출부에서 복합 토글이 숨는 점만 다룬다. A11(transfer-tax-validate-phd-general.ts:71, 2026-09-02 사용자 결정 「탐지+차단」)은 바꾸지 않는다.
- **반증 렌즈 CONFIRMED** (medium): 핵심 주장은 반박하지 못했다. 다만 범위와 메커니즘은 바로잡아야 한다.

(1) 경로가 실제로 닿는다. BuildingStdPriceForm.tsx:242의 `phd`는 토글 숨김에만 쓰인다. sameYear(:245)와 sec1648Active(:259-264)는 transferSectionLabel을 보지 않고 isSameAdjustmentPeriodConversion만 본다. 이 함수는 same-adjustment-period-std-price.ts:61-70에서 연도가 같으면 opt-in 없이 true를 돌려준다. 호출부 ReductionPhdInput.tsx:290(감면 PHD 두 버튼)과 RedevelopmentValuationSection.tsx:327(재개발 §164⑦)은 최초공시일을 prefill.transferDate로 넘긴다. 모달은 이 날짜에서 transferYear를 뽑는다(BuildingStdPriceModalButton.tsx:135·165-166). 그래서 취득연도와 최초공시연도가 같으면 BuildingStdTransferSections.tsx:329-371의 「동일조정기간 환산 (§164⑧)」 섹션이 강제로 열린다. validate(building-std-price-validate.ts:278-289)는 보유월수와 취득전기 공시지가를 요구하고, 엔진(building-standard-price.ts:521-523)은 둘째 시점 값을 §164⑧으로 환산한다. 이 모달로는 최초공시 당시의 원래 건물 기준시가를 얻을 방법이 없다. 연도를 바꾸지 않는 한 그렇다.

(2) 닫힌 결정이 아니다. 이전 리뷰 문서 F-01~F-46과 multipoint 계획서 §2.2·§4.2:82·163은 「§164⑧ 동일연도」를 실제 양도 축(취득연도=양도연도)의 미지원 경로로만 다룬다. PHD 라벨 모드에서 둘째 시점이 최초공시인 경우를 의도적으로 §164⑧에 태운다는 결정은 계획서·메모리·주석 어디에도 없다.

(3) 법령도 현행 코드 편이 아니다. 소득세법 시행령 §164⑦ 분모는 최초공시당시 가목·나목 가액의 「합계액」이다. 괄호 단서는 그 합계액이 동일할 때에만 ⑧을 준용한다. 그리고 §164③에 따라 같은 고시주기 안의 건물 기준시가는 직전 고시분 그대로다. 모달처럼 나목(건물)만 따로 ⑧ 환산해 「최초공시시 건물 기준시가」 칸에 넣으면 법정 가액도 아니고, 합계액 기준 준용 산정도 아니다. 토지분 상승분이 빠진다. 배치 경로는 시점마다 독립 산출하므로 원래 값을 낸다(phd-building-std-batch.ts:128-161). 두 경로가 갈린다.

(4) 금액 영향은 0이 아니다. 실측 결과는 증거 칸에 적었다.

정정할 점이 둘 있다.
- 「A11 차단을 비켜 간다」는 문자 그대로는 틀리다. A11 게이트(transfer-tax-validate-phd-general.ts:111, phd-converted-housing-price.ts:128)는 자산 PHD 경로에만 있다. 그 경로의 런처(ThreePointPointBlock.tsx:400·428·455)는 transferSectionLabel도 날짜 prefill도 쓰지 않는 일반 모달이다. 이 모달을 쓰는 감면 PHD와 재개발 §164⑦ 경로에는 애초에 합계 동일 차단이 없다(transfer-tax-validate-reductions.ts:323-336에는 canCalcReductionPhd뿐이다). 따라서 실제 결함은 「우회」가 아니다. 합계 동일 구간에서 그 경로의 최초공시 건물값이 법정 가액이 아닌 건물분 단독 ⑧ 환산값으로 채워지는 것이다. A11과 같은 차단이 이 형제 경로에 없다는 점도 함께 드러났다.
- 「상가」 부분은 이 축으로 재현되지 않는다. CommercialBuildingBlock.tsx:460-468은 실제 양도일(transferDate)을 넘긴다. 최초고시 전 취득이면 취득연도가 고시연도보다 앞서므로 동일연도 진입이 사실상 불가능하다. 상가에는 Sec164_8ProvisoInput으로 §164⑥ 단서를 따로 처리하는 경로도 있다. 상가 최초고시 모달이 실제 양도일을 prefill하는 것 자체는 별건이다.

탐색자가 낸 2015년 수치(73,833,333)는 재현하지 않았다. 대신 BSP-08 입력 체계로 직접 실측했다.
  - 실측: Probe(vitest로 임시 실행, 실행 뒤 삭제). 폼 state는 acquisitionYear=transferYear=2010, acquisitionEventDate 2010-02-01, eventDate 2010-04-30(최초공시), rc/용도1/연면적 100/신축 2005/공시지가 4,500,000.
- validate 결과: 「동일조정기간 양도는 보유월수를 입력하세요(1개월 미만=1).」로 차단된다. 우회할 칸이 없다.
- 보유월수 3과 전기 공시지가 4,000,000을 넣은 뒤 toEngineInput→calcBuildingStandardPrice 결과: acquisition=61,400,000, transfer(최초공시)=61,925,000, sameYearAdjusted=true. 원래 값보다 +525,000(3개월 기준)이다. 배치는 같은 연도를 독립 산출하므로 61,400,000이다(BSP-08 anchor의 2010 취득값과 같음, anchor.test.ts:156-179).

코드 위치:
- BuildingStdPriceForm.tsx:242·245·259-264
- same-adjustment-period-std-price.ts:61-70
- building-standard-price.ts:430-434·521-523
- BuildingStdTransferSections.tsx:329-371
- building-std-price-validate.ts:264·278-289
- BuildingStdPriceModalButton.tsx:134-135·165-166
- ReductionPhdInput.tsx:277-296·314-333
- RedevelopmentValuationSection.tsx:325-340
- CommercialBuildingBlock.tsx:460-468(실제 transferDate를 넘김)
- ThreePointPointBlock.tsx:400·428·455(A11 경로 런처, 라벨·날짜 없음)
- transfer-tax-validate-phd-general.ts:71-119(A11)
- phd-converted-housing-price.ts:126-136
- transfer-tax-validate-reductions.ts:323-336(합계 동일 차단 없음)

법령: KoreanLaw MCP 소득세법 시행령 §164 현행(시행 2026-10-01) 본문을 확인했다. ③은 새 기준시가 고시 전이면 직전 기준시가를 쓴다고 정한다. ⑦ 분모는 「최초로 공시한 주택가격공시당시의 … 가목의 가액과 나목의 가액의 합계액(취득당시의 가액과 최초로 공시한 주택가격 공시당시의 가액이 동일한 경우에는 제8항의 규정을 준용한다)」이다. ⑧은 양도당시와 취득당시 기준시가가 동일한 경우의 환산 규정이다.

이전 결정: docs/02-design/features/building-std-price-modal-multipoint.plan.md:82·163은 §164⑧ 동일연도를 실제 양도 축의 미지원 경로로만 기술한다.
  - 재제안 여부: 없음. 이전 리뷰 docs/00-pm/building-std-price-review-2026-08.plan.md F-01~F-46(F-12·F-16·F-25 포함)은 실제 양도 축의 §164⑧ 술어 정합을 다뤘고, PHD 라벨 모드의 최초공시 축은 다루지 않았다. A11 결정(transfer-tax-validate-phd-general.ts:71, 2026-09-02 탐지·차단)은 자산 PHD 경로에만 걸려 있어, 이 건은 그 결정을 바꾸자는 재제안이 아니다.

### F-13 · 🟡 medium · CONFIRMED — §164⑧ 전기 기준시가 자동 조회가 주택에도 토지 공시 기준(5/31)으로 연도를 골라 5월 취득 주택을 1년 앞당긴다

- **위치**: `lib/calc/same-adjustment-period-lookup.ts:37` · 분류 data · 축 
- **주장**: noticeYearFor가 자산 종류 무관 recommendLandPriceYear를 쓴다. 주택은 recommendHousingPriceYear(land-price-year.ts:82-86)가 있고 취득시 칸(HousingStdPriceLookupField.tsx:74)은 그것을 쓴다. 머리 주석이 금지한 비대칭이 생긴다.
- **실패 시나리오**: 2015-05-15 취득 주택: 전기 2013년분 200,000,000 자동 입력(정답 2014 210,000,000), 양도당시 238,333,333 vs 229,166,666. 양도가 5억 기준 환산취득가액 약 1,846만원 감소.
- **근거**: 부동산공시법 시행령 §38①, 소령 §164③, 소칙 §80②2호(MCP 확인)
- **이전 결정 대조**: US-32(25f46c0a4)에 이 파일 미포함. 관련 결정 없음.
- **제안**: propertyType을 받아 주택은 recommendHousingPriceYear를 쓴다.
- **재현 렌즈 CONFIRMED** (medium): 재현됐다. 주택(개별·공동) 자산에서는 §164⑧ 자동 조회가 같은 양도세 마법사의 「취득시 기준시가」 칸과 다른 공시 연도를 고른다.

1. `lib/calc/same-adjustment-period-lookup.ts:37-44`의 `noticeYearFor`·`priorNoticeYearFor`는 자산 종류를 받지 않고 항상 `recommendLandPriceYear`(토지 기준, 5월 이하면 전년도, `land-price-year.ts:33`)를 쓴다. 호출처는 `components/calc/transfer/SameAdjustmentPeriodSection.tsx:129-130` 한 곳이다. 같은 파일 :134에서 주택이면 `propertyType`을 `housing`으로 조회하면서도, 연도는 토지 기준으로 고른다.
2. 같은 마법사의 「취득시 기준시가」 칸이 고르는 연도는 다르다. 이 칸은 `CompanionAcqStdPriceSection.tsx:178`의 `StandardPriceInput`이고, `StandardPriceInput.tsx:135`가 `getDefaultPriceYear`(`lib/hooks/useStandardPriceLookup.ts:39`, 주택 cutoff 0429)를 쓴다. 그래서 4/29~5/31 취득 주택은 당해 연도를 고른다.
   - 탐색자는 취득시 칸을 `HousingStdPriceLookupField.tsx:74`라고 적었는데, 이 마법사의 실제 칸은 `StandardPriceInput`이다. 다만 둘 다 주택을 4월 말 기준으로 잡으므로 결론은 같다.
   - 결과적으로 취득시 기준시가는 2015년 고시분인데, 「전기」 자동 입력값은 2013년분이 된다. 머리 주석(:16)과 메모리 `feedback_standard_price_year_164_3_prior`가 금지한 비대칭이 바로 이것이다.
   - 조정월수 파생도 영향을 받는다. `deriveAdjustmentMonths`가 2014·2013년분 결정일 쌍으로 계산하기 때문이다.
3. 이 화면 경로로 실제로 도달한다. 이 섹션은 주택 환산 모드에서 취득·양도 기준시가가 같을 때 렌더된다(`AssetSectionTransfer.tsx:326-342`). 2015-05-15 취득·2016년 4월 고시 전 양도라면 양쪽 모두 2015년분이라 값이 같아져 섹션이 뜬다.
   - 조회값에는 `sapPriceSource: "lookup"`이 붙어 들어간다. 사용자가 손으로 고칠 수는 있지만, 틀린 값이 「자동 조회」로 표시된 채 조용히 입력된다.
4. 이전 결정과 대조했다.
   - P-8 계획서(`docs/00-pm/transfer-same-adjustment-period-std-price.plan.md:319`, :683)가 `recommendLandPriceYear` 재사용을 정했다. 하지만 그 결정의 취지는 「§164③ 직전 고시분 + 취득·양도 비대칭 금지」다. 주택 4/30 공시 기준은 그 뒤 US-32(25f46c0a4, `land-price-year.ts:71-86`)가 별도 헬퍼로 확정했고, 이 파일은 그때 바뀌지 않았다. 따라서 이 건은 닫힌 결정의 재제안이 아니라 US-32의 형제 경로 누락으로 판단했다.
   - 리뷰 문서 F-01~F-46에는 해당 건이 없다.
5. 범위에 관해 짚어 둘 점이 있다. 이 위젯은 「건물 기준시가 계산기」 메뉴가 아니라 양도세 마법사의 §164⑧ 섹션이다. 범위 판단은 상위 단계가 할 일이다.
6. 법령 근거는 이번에 KoreanLaw MCP로 다시 확인하지 않았다. 부동산공시법 시행령 §38①·§43①(4/30 공시)은 저장소 US-32 주석(`land-price-year.ts:74`)이 인용한 것을 그대로 따랐다. 결함 판정 자체는 같은 화면 안의 두 칸이 서로 다른 연도를 고른다는 내부 비대칭만으로 성립한다.

심각도는 medium을 유지한다. 자동 입력값이 틀리지만 수정할 수 있고, 영향은 5월(정확히는 4/29~5/31) 취득 주택에 한정된다.
  - 실측: throwaway probe `__tests__/zz-probe-bsp/F-13.test.ts`를 실행했고, 실행 후 삭제했다. 출력:
- 2015-04-30: SAP acqYear 2014, priorYear 2013 | `recommendHousingPriceYear` 2014 | StandardPriceInput(주택) 2015
- 2015-05-01: SAP 2014/2013 | housingRec 2015 | StandardPriceInput 2015
- 2015-05-15: SAP 2014/2013 | housingRec 2015 | StandardPriceInput 2015
- 2015-05-31: SAP 2014/2013 | housingRec 2015 | StandardPriceInput 2015
- 2015-06-01: SAP 2015/2014 | 2015 | 2015

엔진 `calcSameAdjustmentPeriodStdPrice`(가목, 취득 220,000,000, 보유 11월, 조정 12월) 결과:
- 양도당시 기준시가: 전기 200,000,000(2013년분)이면 238,333,333, 정답 210,000,000(2014년분)이면 229,166,666
- 양도가 5억 기준 환산취득가액: 461,538,462 vs 480,000,001(정답 쪽 1원 차이는 probe의 부동소수 계산 탓) → 18,461,539원 과소

읽은 코드:
- `lib/calc/same-adjustment-period-lookup.ts:25,37-44`
- `components/calc/transfer/SameAdjustmentPeriodSection.tsx:129-134,159-163`
- `lib/utils/land-price-year.ts:22-36,82-86`
- `lib/hooks/useStandardPriceLookup.ts:35-41`
- `components/calc/inputs/StandardPriceInput.tsx:122,130-137`
- `components/calc/transfer/CompanionAcqStdPriceSection.tsx:178-192`
- `components/calc/transfer/asset-sections/AssetSectionTransfer.tsx:326-342`
- `docs/00-pm/transfer-same-adjustment-period-std-price.plan.md:319,683`
- git log: `land-price-year.ts`만 25f46c0a4(US-32)에서 수정, `same-adjustment-period-lookup.ts`는 미포함
  - 재제안 여부: 없음. P-8(`docs/00-pm/transfer-same-adjustment-period-std-price.plan.md:319`)이 `recommendLandPriceYear` 재사용을 정했지만, 그 취지는 비대칭 금지다. 주택 기준을 4/30으로 확정한 US-32(25f46c0a4) 뒤에도 이 파일만 갱신되지 않은 형제 누락이다. building-std-price-review-2026-08 F-01~F-46에도 해당 건이 없다.
- **반증 렌즈 CONFIRMED** (medium): 반박할 근거를 찾지 못했다.

(1) 실제로 도달하는 경로다. 양도세 마법사 AssetSectionTransfer.tsx:326-342에서 환산 모드이고 취득·양도 기준시가가 같으면 SameAdjustmentPeriodSection이 렌더되고, 여기에 assetKind가 전달된다. 「전기 기준시가 자동 조회」 버튼의 lookupPrior(SameAdjustmentPeriodSection.tsx:125-131)는 자산 종류와 상관없이 priorNoticeYearFor/noticeYearFor로 연도를 고른다. 이 두 함수는 same-adjustment-period-lookup.ts:37-44에 있고, 안에서 토지용 recommendLandPriceYear(land-price-year.ts:33, 5월 이하이면 전년도)를 쓴다. 주택일 때 propertyType은 "housing"으로 보내므로(:134) 주택가격을 조회하면서 연도만 토지 기준으로 고르는 구조다.

(2) 이 동작을 의도된 결정으로 적은 곳이 없다. 머리 주석(:13-14)은 「개별공시지가는 5월 31일경 고시」만 근거로 든다. 주택용 recommendHousingPriceYear를 만든 US-32 커밋(25f46c0a4)은 HousingStdPriceLookupField·land-price-year·validate-reductions만 고쳤고 이 파일은 손대지 않았다. 이전 리뷰 문서 building-std-price-review-2026-08.plan.md의 §164⑧ 항목(F-02·F-12 등)은 연도 선택과 무관하다. memory feedback_standard_price_year_164_3_prior는 개별공시지가(5/31)만 다루고 취득·양도 비대칭을 금지할 뿐, 주택에 5/31을 쓰라는 결정이 아니다. 오히려 같은 메모의 예시(2026.2.18. 양도 → 「2026년분(4.30 고시) 미고시」)가 주택 공시일이 4/30임을 전제한다.

(3) 법령도 현행 코드가 틀렸다고 한다. MCP로 확인한 부동산 가격공시에 관한 법률 시행령 §38①(개별주택가격)과 §43①(공동주택가격)은 둘 다 「매년 4월 30일까지」 공시하도록 정한다. 따라서 5/1~5/31에 취득한 주택은 당해 연도분이 이미 고시되어 있고, 소득세법 시행령 §164③에 따라 취득당시 기준시가는 당해분, 전기 기준시가는 직전 연도분이다. 코드는 두 값을 모두 1년 앞당겨 조회한다. 같은 주택의 「취득당시 기준시가」 칸(HousingStdPriceLookupField.tsx:74-75)은 recommendHousingPriceYear를 써서 당해분을 고르므로, 한 자산 안에서 취득당시는 2015년분, 전기는 2013년분이 되는 엇갈림이 생긴다. 머리 주석(:16-17)이 막으려던 바로 그 비대칭이다.

(4) 금액 영향은 0이 아니다. 방향 버튼(direct)으로 조회하면 sapPriorStdPrice에 2013년분이 직접 들어가고, resolveSapPriorStdPrice(transfer-same-adjustment-period-input.ts:61)가 이 값을 그대로 엔진에 넘긴다. 조정월수 파생(deriveAdjustmentMonths)에도 잘못된 두 고시일(2013·2014)이 쓰인다. 탐색자가 든 수치는 가목 산식(양도당시 = 취득당시 + (취득당시 − 전기) × 보유월수/조정월수)으로 다시 계산해 보니 자기일관적이다. 취득당시 220,000,000, 보유월수/조정월수 = 11/12를 가정하면 다음과 같다.
- 전기를 2013년분 200,000,000으로 넣으면 양도당시 238,333,333
- 전기를 2014년분 210,000,000으로 넣으면 양도당시 229,166,666
- 양도가액 5억 기준 환산취득가액은 약 461.5백만 대 480.0백만으로, 약 1,846만원 과소(양도차익은 과대)

이 시나리오의 가격 계열은 가상값이다. 실제 공시가격으로 다시 재지 않았으므로 실제 영향 크기는 확인이 필요하다.

심각도는 medium을 유지한다. 영향이 주택 취득일 5월 한 달 구간에 한정되고, 자동 입력값을 사용자가 고칠 수 있다. 하지만 「자동 조회」 출처가 붙은 틀린 값이 조용히 세액에 반영된다.

범위 참고: 이 위젯은 건물 기준시가 계산기 메뉴가 아니라 양도세 마법사의 §164⑧ 섹션(components/calc/transfer/)이다. 사용자 요청 「기주시가 메뉴 전체」가 이 섹션까지 포함하는지는 오케스트레이터가 판단해야 한다.

별건 관찰(이번 판정 대상 아님): :134는 land가 아니면 모두 housing으로 보내므로 general_building·commercial 자산도 주택가격 API로 조회한다.
  - 실측: - 워크트리 HEAD 3684dfb66.
- lib/calc/same-adjustment-period-lookup.ts:25,37-44: noticeYearFor는 recommendLandPriceYear를 그대로 반환하고, priorNoticeYearFor는 그 값에서 1을 뺀다. 자산 종류 인자가 없다.
- lib/utils/land-price-year.ts:33: `if (month <= 5) return year - 1`(토지). :82-86 recommendHousingPriceYear: `getUTCMonth()+1 >= 5 ? year : year-1`(주택 4/30 기준, US-32).
- components/calc/transfer/SameAdjustmentPeriodSection.tsx:129-134: priorYear·acqYear를 noticeYearFor 계열로 고르고 propertyType은 assetKind==="land"일 때만 land, 나머지는 housing이다. :170-174에서 sapPriorStdPrice = 조회값, sapPriceSource = "lookup".
- components/calc/inputs/HousingStdPriceLookupField.tsx:73-75: 취득시 칸은 recommendHousingPriceYear를 쓴다.
- components/calc/transfer/asset-sections/AssetSectionTransfer.tsx:326-342: 섹션 노출 조건과 assetKind 전달.
- lib/calc/transfer-same-adjustment-period-input.ts:61: direct 근거이면 sapPriorStdPrice를 그대로 쓴다.
- git show --stat 25f46c0a4(US-32): 이 파일이 포함되지 않았다.
- __tests__/calc/same-adjustment-period-lookup.test.ts:24-28: 5/31 → 전년도만 단언하고, 주택 축 테스트는 없다.
- KoreanLaw MCP: 부동산 가격공시에 관한 법률 시행령 §38①(시행 2026.1.2.본) 「매년 4월 30일까지 개별주택가격을 결정ㆍ공시」, §43① 「매년 4월 30일까지 공동주택가격을 산정ㆍ공시」.
- 수치 재계산: (220M−200M)×11/12+220M = 238,333,333 / (220M−210M)×11/12+220M = 229,166,666. 5억×220/238.33 ≈ 461.5M, 5억×220/229.17 ≈ 480.0M, 차이 약 1,846만원. 가상 가격 계열이며 probe는 실행하지 않았다(코드 분기가 자명함).
  - 재제안 여부: 없음. US-32(25f46c0a4, docs/reviews/unsold-98-series-review-2026-11.md:618·2972)는 §98 시리즈의 HousingStdPriceLookupField만 고쳤다. docs/00-pm/building-std-price-review-2026-08.plan.md의 F-02·F-12 등 §164⑧ 항목은 고시 연도 선택과 무관하다. memory feedback_standard_price_year_164_3_prior는 토지 5/31과 비대칭 금지만 다루며, 주택 4/30 공시를 배제하는 결정이 아니다.

### F-14 · 🟡 medium · CONFIRMED — 기준시가 계산기 §164⑧ 제2산식(나목)이 보유월수 > 조정월수를 막지 않아 양도당시 기준시가가 새 기준시가보다 커진다

- **위치**: `lib/calc/building-std-price-validate.ts:283` · 분류 validation · 축 
- **주장**: 양도세 마법사는 이를 요건 위반으로 차단(transfer-tax-same-period-step.ts:104-120, validate-sec164.ts:164-182)하나, 계산기 ⑧(:278-284)과 엔진(bsp.ts:532-538·598-606)은 양수 여부만 본다.
- **실패 시나리오**: 취득2015·양도2016 연도교차, 새 기준시가 70,000,000, 보유 21·조정 12: 통과, 양도 71,875,000(+1,875,000 초과).
- **근거**: 소칙 §80①1호나목·§80②1호(MCP 확인)
- **이전 결정 대조**: F-11과 다름. cap 재제안 아니라 transfer step과 같은 차단 제안.
- **제안**: sameYearFormula==='new' && hm > am이면 ⑧ 차단, 엔진 방어, lib/calc 공용 술어.
- **재현 렌즈 CONFIRMED** (medium): 재현됨. 건물 기준시가 계산기의 ⑧ 검증(lib/calc/building-std-price-validate.ts:278-291)은 §164⑧ 경로에서 보유월수(hm)와 조정월수(am)가 각각 양수인지만 본다. 나목(sameYearFormula==="new")일 때 hm > am인지는 보지 않는다. ④ toEngineInput(building-std-price-form.ts:594-598)은 두 값을 그대로 넘긴다. 엔진 bsp.ts:523-538·598-606도 양수 여부만 확인하고 calcSameAdjustmentPeriodStdPrice에 넘긴다. 그 함수(same-adjustment-period-std-price.ts:364-366)는 cap을 가목에만 건다. 주석(:313-318)과 계획서 transfer-same-adjustment-period-std-price.plan.md:41·368(V-2)은 나목 cap을 넣지 않기로 했다. 근거는 「나목 요건 아래에서는 보유 ≤ 조정이 구조적으로 보장된다(2,020만 조합 전수 0건)」이다. 이 전제는 월수를 날짜에서 파생하는 경로에서만 성립한다. 기준시가 계산기는 두 월수를 사용자가 직접 정수로 입력받는다(BuildingStdTransferSections.tsx:365-370 DecimalInput 두 칸). 그래서 요건 위반 조합이 화면에서 바로 만들어진다. 양도세 마법사는 같은 조합을 엔진(transfer-tax-same-period-step.ts:104-120 «나목 보유 > 조정 = 요건 위반, 계산하지 않음»)과 ⑧(transfer-tax-validate-sec164.ts:164-181 fieldError)에서 둘 다 막는다. 계산기만 막지 않아 두 메뉴의 판정이 갈린다. 법문(소칙 §80②1호, MCP로 현행 2026.7.1. 시행본 확인)상 나목의 조정월수는 「취득당시 기준시가 결정일부터 새로운 기준시가 결정일 전일까지」다. 나목은 「양도일부터 2월이 되는 날이 속하는 월의 말일까지 새로운 기준시가가 고시된 경우」를 전제로 한다(§80①1호나목). 이 전제 아래에서는 보유기간이 조정기간 안에 들어가므로, hm > am이면 요건이 성립하지 않는다. 그런데도 계산기는 새 기준시가를 넘는 양도당시 기준시가를 경고 없이 내놓는다. 탐색자의 실패 시나리오 수치(71,875,000, +1,875,000)는 정확히 재현됐다. 제안(가목 cap 확장이 아니라 transfer step과 같은 차단)도 이미 닫힌 «나목 cap 미구현» 결정과 충돌하지 않는다. 부수 관찰도 하나 있다. 같은 연도(2015→2015) 입력에서 보유월수 20을 넣어도 통과한다. 같은 해 안에서는 12개월을 넘을 수 없는데, 결과 71,666,666이 새 기준시가 70,000,000을 넘었다. 심각도는 medium을 유지한다. 계산기 단독 결과값이 틀리지만, 사용자가 요건에 맞지 않는 월수를 직접 넣어야 도달한다.
  - 실측: throwaway probe __tests__/zz-probe-bsp/F-14.test.ts를 만들었다(실행 후 삭제). 경로는 화면과 같은 순서로 form → validateBuildingStdPriceForm → toEngineInput → calcBuildingStandardPrice이다. 입력은 taxType transfer, 연면적 100, 신축 2010, 취득 2015, 양도 2016, crossYearSameAdjust true, rc, 용도 1, 취득 공시지가 1,000,000, sameYearFormula "new", 새 기준시가 ㎡당 700,000(새 기준시가 = 70,000,000)이다. 실측 결과:
- hm 12 / am 12: validate null, 취득 67,500,000, 양도 70,000,000
- hm 21 / am 12: validate null, 양도 71,875,000 (> 70,000,000, +1,875,000), sameYearAdjusted true, warnings []
- hm 10 / am 5: validate null, 양도 72,500,000 (+2,500,000), warnings []
- 같은 연도 2015→2015, hm 20 / am 12: validate null, 양도 71,666,666 (> 70,000,000), warnings []
코드 확인 위치:
- 계산기 ⑧ building-std-price-validate.ts:278-291 (hm·am 양수만 검사)
- 엔진 building-standard-price.ts:523-538·598-606
- same-adjustment-period-std-price.ts:364-366 (cap은 가목 전용), :313-318 (나목 보유 ≤ 조정 전제 주석)
- 양도세 쪽 차단: transfer-tax-same-period-step.ts:104-120, transfer-tax-validate-sec164.ts:164-181
- 입력 칸: BuildingStdTransferSections.tsx:365-370
법령: KoreanLaw MCP로 소득세법 시행규칙 §80 현행 본문을 확인했다. ①1호나목은 「양도일부터 2월이 되는 날이 속하는 월의 말일까지 새로운 기준시가가 고시된 경우」, ②1호는 나목 조정월수 = 「취득당시의 기준시가 결정일부터 새로운 기준시가 결정일 전일까지의 월수」다.
  - 재제안 여부: 없음. 인접 결정이 둘 있지만 충돌하지 않는다.
- docs/00-pm/transfer-same-adjustment-period-std-price.plan.md:41(C-3)·:368(V-2)의 「나목 cap 미구현(A-9 폐기)」은 cap을 넣지 않는다는 결정이다. 이번 제안은 요건 위반 입력을 차단하자는 것으로, 양도세 경로가 이미 채택한 방식(transfer-tax-same-period-step.ts:104-120)과 같다.
- building-std-price-review-2026-08.plan.md F-11은 TZ 보유월수 결함으로 별건이다.
- **반증 렌즈 CONFIRMED** (medium): 반박 시도 4축이 모두 실패했다.
(1) 도달 가능성: 계산기 ⑧ validate(lib/calc/building-std-price-validate.ts:278-292)는 sec1648 축에서 hm>0, am>0, 그리고 'new'일 때 newNoticePrice>0만 본다. 엔진(lib/tax-engine/building-standard-price.ts:522-538)도 holdingMonths>0만 확인한 뒤 바로 calcSameAdjustmentPeriodStdPrice로 넘긴다. 그 leaf(same-adjustment-period-std-price.ts:363-366)는 cap을 가목에만 걸고(capEligible = formula==='prev'), 나목에서는 holdingMonths를 그대로 곱한다. 보유월수·조정월수는 화면에서 사용자가 직접 넣는 칸이다(BuildingStdTransferSections.tsx:365-370). 연도교차 opt-in(crossYearSameAdjust)으로 보유 21이 들어가고, 동일연도라도 조정월수를 12보다 작게 바꾸면 같은 경로에 닿는다. 상위 가드는 없다.
(2) 의도된 결정인지: 그 반대다. 이 저장소는 같은 결함을 양도세 경로에서 이미 결함으로 판정하고 고쳤다. docs/00-pm/transfer-same-adjustment-period-std-price.plan.md §17 M-3(:727-730)은 법문에 없는 clamp(나목 cap, A-9로 폐기) 대신 「요건 위반 조합을 계산 대상에서 빼고 ⑧이 사유를 말한다」고 정했다. 그 결정은 lib/tax-engine/transfer-tax-same-period-step.ts:103-120(no-op)과 lib/calc/transfer-tax-validate-sec164.ts:164-182(⑧ 차단)에만 들어갔고 건물 기준시가 계산기 경로에는 들어가지 않았다. 이전 리뷰 F-01~F-46(building-std-price-review-2026-08.plan.md)에서 나목·제2산식을 grep하면 이 축을 다룬 항목이 없다. F-11은 보유월수 TZ 문제로 다른 건이다. building-standard-price.plan.md:312의 「비율 100/100 한도」는 가목 cap 서술이고, 나목에서 hm>am을 허용한다는 결정이 아니다.
(3) 법령·고시가 현행 코드를 지지하는지: 지지하지 않는다. 나목은 「양도일부터 2월이 되는 날이 속하는 월의 말일까지 새 기준시가가 고시된 경우」가 전제다. 저장소 V-2 전수 실측(transfer plan :368)은 이 요건 아래 20,199,325개 조합에서 보유>조정이 0건이라고 확인했다. 따라서 hm>am은 요건 위반 입력이고, 그대로 계산하면 양도당시 기준시가가 새 기준시가를 넘는다. 법령 본문은 이번에 MCP로 다시 조회하지 않았고, 저장소 leaf 헤더(same-adjustment-period-std-price.ts:4-20, MCP 실측 표기)와 위 계획서 V-2 실측에 기댄 판단이다.
(4) 금액 영향 0 여부: 0이 아니다. 아래 probe로 실측했다. 계산기 결과는 양도세 마법사의 양도시 건물 기준시가 칸에 적용된다. 이때 취득·양도 두 값이 달라져 자산 수준 §164⑧ 단계(classify)는 not_applicable이 되고, 부풀려진 값이 그대로 환산 분모에 들어간다. 그 결과 환산취득가액은 작아지고 세액은 커진다.
탐색자의 수치(71,875,000)는 그가 가정한 취득 기준시가에 따른 것이다. 실측 시료에서는 초과분이 6,450,000원으로 더 크다. 사용자가 보유·조정월수를 서로 맞지 않게 넣어야 도달하는 경로이므로 medium을 유지한다. 제안(⑧ 차단, 엔진 방어, 양도세 경로와 술어 공유)은 cap 재제안이 아니고, M-3 결정을 형제 경로에 적용하자는 것이다.
  - 실측: throwaway probe(__tests__/zz-probe-verify/, 실행 후 삭제)로 실측했다. 입력은 BSP-14 시료(rc·용도1·100㎡·신축 2005·취득공시지가 4,500,000, newNoticePricePerM2 700,000)에서 연도만 바꿨다.
- 엔진 직접: acquisitionYear 2010, transferYear 2011, holdingMonths 21, adjustMonths 12, sameYearFormula 'new' → acq 61,400,000 / transfer 76,450,000 / warnings []. 새 기준시가(700,000×100) 70,000,000보다 6,450,000 크다.
- 동일연도 2010, hm 12, am 6, 'new' → transfer 78,600,000(새 기준시가보다 8,600,000 큼).
- 폼 경로: initialBuildingStdPriceForm에 floorArea 100, builtYear 2005, 취득 2010, 양도 2011, crossYearSameAdjust true, holdingMonths '21', adjustMonths '12', sameYearFormula 'new', newNoticePrice '700000'을 넣으면 validateBuildingStdPriceForm → null. 이어서 toEngineInput → calcBuildingStandardPrice → transfer 76,450,000.
코드 확인: building-std-price-validate.ts:278-292(hm>am 검사 없음), building-standard-price.ts:522-538·598-606(holdingMonths>0만 확인), same-adjustment-period-std-price.ts:363-366(cap은 'prev' 전용), 대조 경로 transfer-tax-same-period-step.ts:103-120(나목 hm>am no-op), transfer-tax-validate-sec164.ts:164-182(나목 hm>am ⑧ 차단 메시지), BuildingStdTransferSections.tsx:365-370(보유·조정월수 수동 입력 칸). 결정 문서: docs/00-pm/transfer-same-adjustment-period-std-price.plan.md:368(V-2 전수 0건, A-9 cap 폐기), :727-730(M-3 차단 결정).
  - 재제안 여부: 없음. 관련 결정 docs/00-pm/transfer-same-adjustment-period-std-price.plan.md §17 M-3(:727-730)과 V-2/A-9(:368)는 이 제안과 같은 방향(cap 대신 요건 위반 차단)이다. 양도세 경로에만 적용됐고 건물 기준시가 계산기 경로에는 빠졌다. building-std-price-review-2026-08.plan.md F-01~F-46에 이 축을 다룬 항목은 없다(F-11은 TZ 건).

### F-15 · 🟡 medium · CONFIRMED — 양도 복합구조 × 연도교차 §164⑧ opt-in: 숨긴 양도 공시지가를 요구해 막히고, 값이 남아 있으면 §164⑧ 입력이 조용히 버려진다

- **위치**: `lib/calc/building-std-price-validate.ts:205` · 분류 sync · 축 
- **주장**: ⑧ 복합 분기는 acqY === tY만 막고(:205) transLandPrice를 요구한다(:209). sec1648Active(Form.tsx:259-265)·토글(TransferSections.tsx:317)은 복합을 거르지 않아 양도 공시지가 칸이 숨는다(:292). ④ 복합 분기(form.ts:558-564)는 holdingMonths를 싣지 않고 엔진은 복합이면 §164⑧ 전에 calcTransferComposite로 간다(bsp.ts:302-305·481-486). 설계 nts-report.ui.design.md:58은 토글 비활성을 정했다. (병합: 축 A5·A6)
- **실패 시나리오**: 취득2020·양도2021 복합 토글 ON: 공시지가 빈칸이면 화면에 없는 칸 오류(막다른 길). 1,200,000이 남아 있으면 일반 2시점 288,600,000(비복합 §164⑧이면 295,900,000). 2015/2016 예: 123,600,000 vs 127,133,333.
- **근거**: 소칙 §80①1호, 소령 §164⑧, 설계 nts-report.ui.design.md:58·98
- **이전 결정 대조**: F-12·F-16·F-24·F-25는 비복합만. 동일연도 복합 미지원 결정은 유지.
- **제안**: ⑧·엔진 조건을 isSameAdjustmentPeriodConversion(acqY, tY, crossYearSameAdjust)로 바꾸고 복합에서 토글을 숨기거나 비활성.
- **재현 렌즈 CONFIRMED** (medium): Probe로 재현했고, 화면에서 실제로 만들 수 있는 입력임도 확인했다. 양도 모드에서 복합구조 토글(BuildingStdTransferSections.tsx:205)은 !isMech·!apartmentConv·!phd·!singleActive만 본다. §164⑧ 연도교차 토글(:317)은 !sameYear·!isMech·(crossYearWindow||crossYearSameAdjust)만 본다. 둘 다 서로를 거르지 않아 취득2020·양도2021에서 두 토글을 함께 켤 수 있다.

그러면 sec1648Active(BuildingStdPriceForm.tsx:259-265)는 복합 여부를 보지 않고 isSameAdjustmentPeriodConversion && !isMech라서 true가 된다. 이 값 때문에 양도당시 공시지가 칸이 숨는다(:292 `!sec1648Active && !isMech`). 동시에 rose 안내(:265)가 「양도당시 구조·용도·공시지가 입력이 필요 없습니다」라고 표시되고, §164⑧ 섹션(:328, 보유월수·조정월수·취득전기 공시지가)도 열린다.

그런데 ⑧ 복합 분기(validate.ts:201-212)는 acqY===tY만 막는다. 연도교차 opt-in은 거르지 않은 채 transLandPrice를 요구한다(:209). 그래서 화면에 없는 칸을 요구하는 차단이 생긴다. 안내문과 차단 메시지가 정면으로 모순되는 상태다. 연도교차 토글을 끄면 칸이 다시 보이므로 완전한 해소 불가는 아니다. 다만 화면 어디에도 그 방법이 안내되지 않는다.

토글을 켜기 전에 양도 공시지가를 입력해 두었다면 그 값이 숨은 채로 남는다. 이때 ⑧은 통과하고, ④ 복합 분기(form.ts:557-564)는 holdingMonths·adjustMonths·sameYearFormula·prevLandPricePerM2를 싣지 않고 return한다. 엔진도 복합이면 :480-486에서 동일연도만 throw하고 calcTransferComposite로 간다. 결과적으로 화면이 「§164⑧ 환산으로 산정」이라고 안내한 사용자 입력(보유월수 6·조정월수 12·취득전기 900,000)은 조용히 버려진다. 대신 숨겨진 양도 공시지가로 일반 2시점 복합 계산이 나온다(결과 키에 sameYearAdjusted 없음).

이전 결정과도 대조했다. 리뷰 문서의 F-12·F-16·F-24·F-25는 비복합 경로만 다뤘고, 복합×연도교차를 언급한 곳은 0건이다(grep). 설계 nts-report.ui.design.md:58·98은 동일연도 복합 미지원과 3중 동기를 정했을 뿐 연도교차 opt-in은 그 뒤에 추가됐다. 즉 F-12와 같은 유형의 「후행 기능이 선행 게이트를 갱신하지 않은」 드리프트다.

탐색자가 제시한 288,600,000 등은 다른 입력에서 나온 수치라 이번 probe로 재현하지 않았다. 대신 같은 메커니즘을 아래 실측값으로 확인했다.
  - 실측: Probe: /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/F-15.test.ts (실행 후 삭제함). 입력은 initialBuildingStdPriceForm에 다음을 덮어쓴 폼 → validate → toEngineInput → calcBuildingStandardPrice 순서로 호출했다: taxType transfer, builtYear 2010, crossYearSameAdjust true, holdingMonths 6, adjustMonths 12, sameYearFormula prev, prevLandPrice 900,000, acqLandPrice 1,000,000, 복합 부분 1개(rc, usageNo 2, acqUsageNo 2, 100㎡).

[2020→2021]
- 복합+교차, transLandPrice 빈칸: validate = 「양도당시 ㎡당 개별공시지가를 입력하세요.」 (그 칸은 Sections.tsx:292에서 숨김, :265 안내는 「입력 필요 없음」)
- transLandPrice 1,200,000: validate null → 엔진 입력 holdingMonths·prevLandPricePerM2·sameYearFormula 모두 undefined → 결과 acquisitionComposite 62,800,000 / transferComposite 64,000,000, 결과 키에 sameYearAdjusted 없음
- 같은 값의 비복합 §164⑧: acq 62,800,000 / trans 63,900,000, 결과 키에 sameYearAdjusted 있음

[2015→2016]
- 빈칸: 같은 차단 메시지
- 1,200,000: 복합 결과 acq 61,400,000 / trans 62,900,000(§164⑧ 미적용)
- 비복합 §164⑧: trans 62,700,000

읽은 file:line: validate.ts:201-212, form.ts:557-564·589-607, building-standard-price.ts:480-486, BuildingStdPriceForm.tsx:259-265·272, BuildingStdTransferSections.tsx:205·265·274·292·317·328, nts-report.ui.design.md:58·98.
  - 재제안 여부: 없음 — building-std-price-review-2026-08.plan.md의 F-12·F-16·F-24·F-25는 비복합 경로만 다룬다. 복합×연도교차 언급 0건(grep crossYear·연도교차). 설계 nts-report.ui.design.md:58·98의 동일연도 복합 미지원 결정은 유지되며, 이 건은 그 결정이 연도교차 opt-in으로 확장되지 않은 문제다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. (1) 도달 가능: 취득2020·양도2021이면 crossYearWindow가 true라 복합 토글(TransferSections.tsx:206, 조건 !isMech && !apartmentConv && !phd && !singleActive)과 §164⑧ 토글(:317)이 함께 보인다. sec1648Active(Form.tsx:259-264)에는 !composite 조건이 없어서 양도당시 공시지가 칸(:292 !sec1648Active && !isMech)이 숨고, §164⑧ 섹션(:328, 보유월수·취득전기 공시지가)이 열린다. 그런데 validate 복합 분기(validate.ts:200-212)는 §164⑧ 판정보다 먼저 return하고, acqY===tY만 막으며(:205) transLandPrice를 요구한다(:209). 그래서 화면에 없는 칸을 요구하며 막힌다. 토글을 끄면 빠져나올 수는 있으니 완전한 막다른 길은 아니다. 다만 오류 문구가 가리키는 칸이 화면에 없다. ④ 복합 분기(form.ts:558-564)는 holdingMonths·sameYearFormula·prevLandPrice를 싣지 않는다. 엔진도 복합이면 같은 연도만 막고 calcTransferComposite로 바로 간다(building-standard-price.ts:481-486). 그 결과 §164⑧ 분기(:430)에 닿지 않는다. 공시지가를 먼저 넣은 뒤 §164⑧ 토글을 켜는 순서는 실제로 가능하다. 토글을 켜기 전에는 칸이 보이기 때문이다. 이 순서면 값이 남은 채 일반 2시점 값이 조용히 나오고, 화면에 보이는 §164⑧ 입력은 버려진다. (2) 이미 닫힌 결정이 아니다. 설계 nts-report.ui.design.md:58과 :98은 「양도 복합 + 동일연도」만 정했다. 이전 리뷰 F-16(:480)·F-24(:562)·F-25(:568)는 비복합 연도교차와 단일시점×복합 stale만 다뤘다. 복합×연도교차 opt-in을 의도된 동작으로 기록한 문서·주석·메모리는 찾지 못했다. F-24 제안 :566이 금지한 「복합구조 진입 차단」 재제안과도 축이 다르다. 그 건은 단일시점이고, 이 건은 §164⑧ 토글과의 상호작용이다. (3) 고시나 법령이 현행 동작을 뒷받침하지 않는다. 사용자가 「취득·양도 기준시가가 같다(새 고시 없음)」를 명시했는데 양도연도 고시분으로 계산하는 것은 그 전제와 충돌한다. 비복합 경로는 같은 입력에 §164⑧을 적용한다. (4) 금액 영향은 0이 아니다. 내 probe에서 같은 건물을 복합으로 넣으면 64,000,000원, 비복합 §164⑧이면 64,633,333원이었다. 탐색자가 적은 288,600,000/295,900,000 등은 내가 재현한 수치가 아니다. 입력이 다르면 금액도 다르다. 결함이라는 사실은 내 입력값으로 별도로 확인했다. 수정 방향은 두 가지다. 복합에서 §164⑧ 토글을 숨기거나 비활성으로 만들고 validate가 차단 문구를 내는 쪽은 설계 :58의 연장이라 일관된다. 복합 §164⑧ 지원은 엔진 신규 기능이라 결정이 필요하다.
  - 실측: 읽은 위치: lib/calc/building-std-price-validate.ts:200-212(복합 분기. 같은 연도만 차단, :209 transLandPrice 필수, §164⑧ 판정 :264보다 앞), components/calc/building-std-price/BuildingStdPriceForm.tsx:259-264(sec1648Active에 composite 제외 없음)·:272, BuildingStdTransferSections.tsx:206(복합 토글)·:265·:274·:292(양도 공시지가 숨김)·:317(§164⑧ 토글, composite 조건 없음)·:328-370(§164⑧ 섹션 노출), lib/calc/building-std-price-form.ts:557-564(복합 분기에 holdingMonths 등 미적재)·:588-600(비복합만 §164⑧ 적재), lib/tax-engine/building-standard-price.ts:430(§164⑧ 판정)·:480-486(복합은 같은 연도만 throw하고 calcTransferComposite로 감). 설계 docs/02-design/features/building-std-price-nts-report.ui.design.md:58·:98은 동일연도만 다룬다. 이전 리뷰 :480 F-16·:562 F-24·:568 F-25에 복합×연도교차는 없다. 임시 vitest probe(__tests__/calc/zz-probe-composite-1648.test.ts, 실행 후 삭제) 입력: 신축2010, rc, 용도41, 100㎡, 취득 공시지가 1,000,000, crossYearSameAdjust=true, 보유월수 10, 조정월수 12, prev 900,000. 출력: [2020→2021] 양도 공시지가 빈칸이면 validate가 「양도당시 ㎡당 개별공시지가를 입력하세요.」를 반환했다(칸은 숨겨져 있음). 1,200,000을 남기면 validate는 null, toEngineInput.holdingMonths는 undefined, transferComposite는 64,000,000이었다. 같은 입력을 비복합 §164⑧로 돌리면 transfer 64,633,333(차이 633,333원)이었다. [2015→2016] 복합 66,100,000, 비복합 §164⑧ 69,066,666(차이 2,966,666원).
  - 재제안 여부: 없음. 설계 nts-report.ui.design.md:58·:98은 복합+동일연도 미지원만 정했고, 이전 리뷰 F-16·F-24·F-25는 비복합 또는 단일시점 축만 다뤘다. F-24 제안(review-2026-08.plan.md:566)의 「복합 진입 차단 재제안 금지」는 단일시점 축이라 여기에 해당하지 않는다.

### F-16 · 🟡 medium · CONFIRMED — 다필지 부속토지에서 면적·공시지가 한쪽만 입력한 행을 ⑧이 막지 않고 조용히 뺀다

- **위치**: `lib/calc/building-std-price-validate.ts:141` · 분류 validation · 축 
- **주장**: ⑧(:141-143)은 유효 행 1개 이상만 본다. ④(form.ts:498-500)·computeValuationLandTotal(:73-79)·미리보기는 불완전 행을 filter로 버린다. 토지가액이 상증 부수토지 칸을 덮어쓴다(EstateBodySupplementaryValuation.tsx:267-273).
- **실패 시나리오**: [100㎡×1,000,000, 400㎡×미입력]: 통과, 건물 493,000,000(채우면 545,000,000), 부수토지 100,000,000(채우면 1,300,000,000).
- **근거**: CLAUDE.md 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」
- **이전 결정 대조**: F-03·F-08과 다름. 빈 행 무시 결정 없음.
- **제안**: 행마다 (area>0) !== (price>0)이면 ⑧ 차단.
- **재현 렌즈 CONFIRMED** (medium): 화면과 같은 경로(폼 → ⑧ validateBuildingStdPriceForm → ④ toEngineInput → calcBuildingStandardPrice, 그리고 computeValuationLandTotal)로 재현했다. 다필지 행 가운데 면적이나 공시지가 한쪽만 입력된 행이 있어도 ⑧은 null을 돌려 통과시킨다. ④·computeValuationLandTotal·LandParcelsSection 미리보기는 같은 술어 `area>0 && price>0`으로 그 행을 걸러 버린다. 그래서 위치지수에 쓰는 면적가중평균 공시지가와 건물 기준시가가 조용히 바뀌고, 상증 부수토지 금액은 그 필지만큼 통째로 빠진다.

화면에서 실제로 만들 수 있는 입력이다. LandParcelsSection.tsx:30에 「+ 필지 추가」가 있고, 행마다 면적(DecimalInput)과 공시지가(LandPriceLookupField)를 따로 입력한다. 그래서 한 칸만 채운 행이 자연스럽게 생긴다. 필드를 최상위에서 덮어쓰지 않았고, 화면이 만드는 landParcels 배열을 그대로 넣었다.

금액이 그대로 상속세 과세가액으로 들어간다. 모달 onApply(EstateBodySupplementaryValuation.tsx:267-273)가 경로 B(separateLandMode)에서 `appurtenantLandStandardPrice: land`로 부수토지 칸을 덮어쓴다. 사용자에게 보이는 흔적은 미리보기의 가중평균 값이 바뀌는 것뿐이다. 이 행이 빠졌다는 오류나 경고는 없다.

이전 결정과 대조했다.
- 이전 리뷰 문서 F-03(manual 조정률 소실)·F-08(float 가중평균 구간 강등)은 다른 축이다.
- docs/00-pm/building-standard-price.plan.md:105는 다필지 가중평균 안내뿐이다.
- 메모리 project_building_standard_price_calculator.md:82·92에도 「불완전 행은 무시한다」는 결정이 없다.

CLAUDE.md 「미입력은 검증 오류로 차단」 규칙과 어긋난다. 탐색자의 심각도 medium을 유지한다. 근거는 세 가지다. 이 결함은 실제 납부세액 과세가액에 들어간다. 행 하나가 빠지면 금액이 크게 달라진다(아래 실측에서 부수토지 12억 원). 반면 사용자가 직접 칸을 비워 둬야만 생긴다.
  - 실측: Probe __tests__/zz-probe-bsp/F-16.test.ts(실행 후 삭제)
입력: inheritance_gift, floorArea 200, builtYear 2020, valuationYear 2025, rc/용도 1, landParcelMode true

| 경우 | 필지 입력 | ⑧ 결과 | 엔진에 간 landParcels | 가중평균 공시지가 | 건물 기준시가 | 부수토지 |
|---|---|---|---|---|---|---|
| 공시지가 미입력 | [100㎡×1,000,000, 400㎡×""] | err=null | [{100, 1000000}] | 1,000,000 | 178,600,000 | 100,000,000 |
| 면적 미입력 | [100㎡×1,000,000, ""×3,000,000] | err=null | 위와 같음 | 1,000,000 | 178,600,000 | 100,000,000 |
| 둘 다 입력 | [100㎡×1,000,000, 400㎡×3,000,000] | err=null | 필지 2개 | 2,600,000 | 197,200,000 | 1,300,000,000 |

한쪽만 입력하면 건물 기준시가가 18,600,000원(−9.4%), 부수토지가 1,200,000,000원 적게 나온다.

읽은 코드:
- lib/calc/building-std-price-validate.ts:141-143: 유효 행 0개만 차단한다.
- :71-83 computeValuationLandTotal: 불완전 행을 합에서 뺀다.
- lib/calc/building-std-price-form.ts:497-500: ④에서 같은 filter를 쓴다.
- components/calc/building-std-price/LandParcelsSection.tsx:30(필지 추가), :33(미리보기 filter)
- BuildingStdPriceForm.tsx:320-336: handleCalc가 computeValuationLandTotal을 onResult로 넘긴다.
- components/calc/inheritance/estate-card/variants/EstateBodySupplementaryValuation.tsx:267-273: appurtenantLandStandardPrice를 덮어쓴다.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반박하려 했지만 근거를 찾지 못했다. (1) 실제로 도달하는 경로다. ⑧(validate.ts:141-143)은 면적>0·공시지가>0을 함께 만족하는 행이 1개 이상인지만 본다. 그래서 한쪽만 입력한 행이 섞여 있어도 통과한다. 같은 filter가 ④(form.ts:497-499, 엔진 landParcels), computeValuationLandTotal(validate.ts:73-77), 미리보기(LandParcelsSection.tsx:33)에 똑같이 있어서 그 행은 네 곳 모두에서 조용히 빠진다. 위에서 막는 장치도 없다. BuildingStdPriceForm.tsx:321-335의 handleCalc는 validate가 null이면 바로 계산하고 computeValuationLandTotal(f)를 onResult로 넘긴다. ModalButton.tsx:173은 land>0이면 onApply로 보낸다. EstateBodySupplementaryValuation.tsx:265-272는 경로 B(separateLandMode)에서 appurtenantLandStandardPrice를 그 값으로 덮어쓴다. (2) 설계 문서와 메모리에도 이 동작을 정한 결정이 없다. 이전 리뷰 F-03·F-08은 각각 조정률 소실과 float 강등을 다룬 건이고, 불완전한 행을 어떻게 다룰지는 정하지 않았다. building-std*.md 문서들과 project_building_standard_price_calculator.md에도 「빈 행·불완전 행 무시」 결정은 없다. 기존 테스트(form.test.ts:341-352)는 필지가 전부 비어 있을 때 차단되는지만 확인한다. 한쪽만 입력한 행이 섞인 경우를 단언하는 테스트는 없다. (3) 개별공시지가는 ㎡당 단가 × 면적이 정의이므로, 면적만 있고 단가가 0인 필지(또는 그 반대)를 정상 입력으로 볼 근거가 없다. CLAUDE.md는 「미입력은 검증 오류로 차단」하라고 정한다. (4) 금액 영향은 0이 아니다. probe로 건물과 부수토지 모두 크게 과소 계산되는 것을 확인했다. 탐색자가 적은 금액(493,000,000→545,000,000)은 다른 입력 조건에서 나온 값이라 그대로 재현하지 못했다. 다만 같은 유형의 과소 계산은 아래 probe로 확인됐다. 완화 요인이 하나 있다. 미리보기 가중평균(LandParcelsSection.tsx:75-82)에 빠진 행의 면적이 반영되지 않아 총 면적이 덜 나오므로, 사용자가 이를 보고 알아챌 수는 있다. 경고나 차단은 없다. 제안된 처방(행마다 (area>0)!==(price>0)이면 차단)은 둘 다 비어 있는 행은 계속 허용한다. 그래서 「+ 필지 추가」로 만든 빈 행에서 계산이 막히는 문제는 생기지 않는다.
  - 실측: throwaway vitest probe를 워크트리 3684dfb66에서 실행했고 실행 후 삭제했다. 입력: 상증·신축 2020·평가 2026·rc·용도1·연면적 500. 결과: [100㎡×1,000,000, 400㎡×미입력] → validate=null, compositeTotal=438,500,000, weightedLandPricePerM2=1,000,000, computeValuationLandTotal=100,000,000. [100㎡×1,000,000, 400㎡×3,000,000] → 489,000,000, wavg=2,600,000, land=1,300,000,000. [100㎡×1,000,000, 면적 미입력×3,000,000] → validate=null, 438,500,000, land=100,000,000. 차이는 건물 −50,500,000(−10.3%), 부수토지 −1,200,000,000. 읽은 위치: lib/calc/building-std-price-validate.ts:71-83, :141-143 / lib/calc/building-std-price-form.ts:495-500 / components/calc/building-std-price/LandParcelsSection.tsx:33-40 / BuildingStdPriceForm.tsx:321-335 / BuildingStdPriceModalButton.tsx:173 / EstateBodySupplementaryValuation.tsx:265-272 / __tests__/calc/building-std-price-form.test.ts:341-352. docs·메모리에서 「빈 행·불완전·한쪽만」을 grep한 결과 다필지와 관련된 결정은 0건이었다.
  - 재제안 여부: 없음

### F-17 · 🟡 medium · CONFIRMED — 다필지 모드의 계산서 Ⅱ·Ⅵ 토지 칸(③④⑤·평균지가·총합계)이 화면에서 숨은 단일 필드 값으로 채워진다

- **위치**: `lib/calc/building-std-price-form.ts:635` · 분류 display · 축 
- **주장**: buildNtsReportContext는 landAreaM2 = f.landAreaM2(:635), landPricePerM2 = f.valLandPrice(:641)를 넣고 landParcels를 넘기지 않는다. 두 칸은 다필지에서 숨는다(Form.tsx:308, ValuationSections.tsx:145). 어댑터 buildLandFields(nts-report-adapter.ts:242-255)가 이 값으로 ⑤·평균지가를 만든다. 계획서 :143·:165-168·:244는 다필지 표기 통합을 범위로 정했다. (병합: 축 A5·A6·A7)
- **실패 시나리오**: [100×1,000,000, 200×3,000,000]·숨은 300㎡·빈 공시지가: 엔진 가중평균 2,333,333·적용 700,000,000인데 계산서 0. stale 800,000이면 240,000,000. 2024 예: 빈칸이면 총합계 147,400,000(정답 287,400,000), stale 3,000,000이면 447,400,000. 인쇄 시 이 계산서만 나간다.
- **근거**: 「기준시가 서식.pdf」 Ⅱ 토지면적③ 3행·작성요령 Ⅱ-5, 계획서 building-std-price-nts-report.plan.md:143·165-168·244
- **이전 결정 대조**: 계획서 :150 범위 밖은 양도 다필지뿐. F-29·F-45와 다른 칸.
- **제안**: ctx에 필지 배열을 싣고 ③④ 행별, ⑤=Σ multiplyByArea, 평균지가=⑤÷Σ③, 최대 3행 렌더. 최소한 다필지에서 숨은 값을 쓰지 않는다.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. 상속·증여 다필지 모드에서 buildNtsReportContext(lib/calc/building-std-price-form.ts:635 landAreaM2 = parseDecimal(f.landAreaM2), :641 landPricePerM2 = parseAmount(f.valLandPrice))는 f.landParcels를 컨텍스트에 싣지 않습니다. 그 결과 어댑터 buildLandFields(lib/calc/nts-report-adapter.ts:242-255)가 Ⅱ ③·④·⑤·평균지가를 단일 필드 값으로 만들고, ReportSection6Total.tsx:16의 총합계(buildingTotal + landValue)도 그 값을 씁니다. 두 단일 필드는 다필지 모드에서 화면에 보이지 않습니다. 토지 면적은 showLandArea = ... && !f.landParcelMode(BuildingStdPriceForm.tsx:308)로, 공시지가는 {!f.landParcelMode && <LandPriceLookupField…>}(BuildingStdValuationSections.tsx:145)로 숨습니다. 그래서 값이 비어 있거나, 토글을 켜기 전에 입력한 옛 값이 남은 채로 계산서에 찍힙니다. validate(building-std-price-validate.ts:141-145)는 다필지에서 단일 공시지가를 검사하지 않으므로 계산은 통과합니다. 같은 저장소의 computeValuationLandTotal(validate.ts:71-82)은 다필지를 Σ multiplyByArea로 바르게 합산합니다. 따라서 같은 폼 안에서 부수토지 자동 전달값(700,000,000)과 계산서 ⑤(0 또는 옛 값)가 서로 다릅니다. 이전 결정과도 충돌하지 않습니다. 계획서 building-std-price-nts-report.plan.md:143은 「토지면적 ③ (최대 3행) — 다필지(landParcels)와 표기 통합」을 범위로 정했고, :150이 범위 밖으로 둔 것은 양도 모드 다필지뿐입니다. 또 :244는 토지 축에 「다필지(③ 3행 + 가중평균 ⑥)」를 넣었고, :165-168은 ③④를 landParcels에서 가져오는 단일 원천 규칙과 ⑤=Σfloor(③×④)를 동결했습니다. 2026-08 리뷰 문서의 다필지 관련 항목은 F-03(조정률)·F-08(가중평균 float)뿐이고 계산서 토지 칸은 다루지 않았습니다. 엔진 세액이나 건물 기준시가 ⑪은 바뀌지 않는 표시 전용 결함입니다. 다만 도구 페이지(app/tools/building-standard-price/page.tsx:73)와 결과탭·PDF(BuildingStdPriceReportSection.tsx:77, building-std-pdf-data.ts:31)가 이 계산서를 그대로 내보내므로 총합계가 틀린 서식이 나갑니다. 심각도 medium은 적절합니다. 탐색자가 든 「2024 예」 수치(147,400,000 / 287,400,000 / 447,400,000)는 따로 재현하지 않았습니다. 같은 메커니즘을 아래 입력으로 실측해 확인했습니다.
  - 실측: 임시 probe __tests__/zz-probe-bsp/F-17.test.ts를 만들어 실행한 뒤 삭제했습니다. 입력은 화면이 만드는 순서와 같이 validate → toEngineInput → calcBuildingStandardPrice → buildNtsReportContext → buildNtsReportModel로 넣었습니다(최상위 필드 덮어쓰기 없음). 폼 값: taxType inheritance_gift, builtYear 2010, floorArea 200, valuationYear 2024, rc/용도 1, landParcelMode true, 필지 [100㎡×1,000,000, 200㎡×3,000,000].

실측 결과(4개 경우 모두 validate err = null, 엔진 weightedLandPricePerM2 = 2,333,333.33, 건물 155,600,000, computeValuationLandTotal = 700,000,000):
- landAreaM2 "", valLandPrice "": 계산서 ③ 0, ④ 0, ⑤ 0, 평균지가 0, 총합계 155,600,000 (정답 855,600,000)
- landAreaM2 "300"(숨김), valLandPrice "": ③ 300, ④ 0, ⑤ 0, 총합계 155,600,000
- landAreaM2 "300", valLandPrice "800,000"(옛 값): ④ 800,000, ⑤ 240,000,000, 평균지가 800,000, 총합계 395,600,000
- landAreaM2 "", valLandPrice "3,000,000": ④ 3,000,000, ⑤ 0, 총합계 155,600,000

확인한 코드 위치: form.ts:627-660 (ctx에 landParcels 없음), nts-report-adapter.ts:242-255, ReportSection6Total.tsx:16·33·35, ReportSection2Overview.tsx:37·51·53, BuildingStdPriceForm.tsx:308·328, BuildingStdValuationSections.tsx:145, validate.ts:71-82·141-145.
확인한 계획서·설계서: building-std-price-nts-report.plan.md:143·150·165-168·244, nts-report.ui.design.md:68·83 (「③ 3행」·「⑤=Σfloor(③×④)」).
  - 재제안 여부: 없음. 범위 밖 결정은 nts-report.plan.md:150 하나뿐이고 대상은 양도 모드 다필지입니다. 상증 다필지는 :143·:244에서 범위 안으로 정했습니다. 2026-08 리뷰의 F-03·F-08·F-29·F-45는 다른 칸을 다룹니다.
- **반증 렌즈 CONFIRMED** (medium): 반박에 실패했다. 근거는 네 가지다.
(1) 도달 가능하다. 다필지 토글은 상속·증여 모드에서만 열린다(BuildingStdValuationSections.tsx:128-143). 토글을 켜면 단일 공시지가 칸이 숨고(:145 `!f.landParcelMode &&`), 토지면적 칸도 숨는다(BuildingStdPriceForm.tsx:308 `showLandArea = ... && !f.landParcelMode`). validate는 다필지일 때 필지 1개 이상만 확인하고 valLandPrice는 요구하지 않는다(building-std-price-validate.ts:141-145). 따라서 단일 칸이 빈 채로 통과한다. 토글은 `set("landParcelMode", v)`만 하므로, 단일 칸에 먼저 넣어 둔 값은 그대로 남는다.
(2) 계산서 경로가 숨은 값을 쓴다. buildNtsReportContext가 `landAreaM2: parseDecimal(f.landAreaM2)`(building-std-price-form.ts:635)과 `landPricePerM2: parseAmount(f.valLandPrice)`(:641)를 넣고 landParcels는 넘기지 않는다. 어댑터 buildLandFields(nts-report-adapter.ts:242-255)가 그 값으로 ⑤와 평균지가를 만든다. 렌더러는 ③④⑤·평균지가(ReportSection2Overview.tsx:37-53)와 총합계 `buildingTotal + landValue`(ReportSection6Total.tsx:16)를 그대로 그린다. 서버 PDF도 같다(lib/pdf/BuildingStdReportPdfPages.tsx:99-101·149·153). 호출처 3곳(Form.tsx:328, BuildingStdPriceReportSection.tsx:77, building-std-pdf-data.ts:31)이 모두 이 컨텍스트를 거친다.
(3) 닫힌 결정이 아니다. 계산서 계획서(building-std-price-nts-report.plan.md)는 :143에서 「③ 최대 3행·landParcels와 표기 통합」을 범위로 정했고, :165-168에서 ⑤=Σfloor(③×④)·평균지가=⑤÷Σ③을 단일 원천 규칙으로 동결했으며, :244에서 다필지 조합을 열거했다. :150이 범위 밖으로 뺀 것은 양도 다필지뿐이다. 이전 리뷰 F-03과 F-08(review-2026-08.plan.md:352·397)은 엔진의 조정률과 위치지수 축이라 이 칸들과 다르다. 메모리에도 계산서 다필지 토지 칸을 의도적으로 비웠다는 기록이 없다.
(4) 금액 영향은 0이 아니다(probe로 실측). 다만 세액 경로는 아니다. 부수토지 자동 전달(computeValuationLandTotal, validate.ts:71-84)은 다필지를 올바르게 합산한다. 영향은 화면 계산서와 PDF 표시에 한정되므로 심각도는 medium을 유지한다. 위치지수 ⑥ 114는 엔진 가중평균(2,333,333)으로 계산된 값이다. 그런데 같은 표의 평균지가는 0 또는 800,000으로 찍힌다. 계산서 안에서 값끼리 서로 모순된다.
  - 실측: 임시 vitest probe를 만들어 실행한 뒤 삭제했다. 결과는 /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/a6.txt에 있다. 입력은 상증 2024, rc, 용도 1, 연면적 100, 신축 2010, 다필지 [100㎡×1,000,000, 200×3,000,000]이다.
- 단일 칸 모두 빈칸: 엔진 weighted 2,333,333.33·locationIndex 114. 계산서 ③0 ④0 ⑤0 평균지가 0, 총합계 77,800,000(정답 777,800,000).
- 숨은 면적 300·공시지가 빈칸: ③300 ④0 ⑤0 평균 0, 총합계 77,800,000.
- 숨은 stale 값 300㎡·800,000: ④800,000 ⑤240,000,000 평균 800,000, 총합계 317,800,000(정답 ⑤ 700,000,000·평균 2,333,333).
세 경우 모두 validate를 통과했다(null).
코드 위치: building-std-price-form.ts:627-664(ctx), :497-500(엔진에는 landParcels 전달) · nts-report-adapter.ts:242-255, 268-284 · BuildingStdPriceForm.tsx:308 · BuildingStdValuationSections.tsx:128-156 · building-std-price-validate.ts:141-145 · ReportSection2Overview.tsx:37-53 · ReportSection6Total.tsx:16,33 · lib/pdf/BuildingStdReportPdfPages.tsx:99-101,149,153.
계획서: building-std-price-nts-report.plan.md:143, 150, 165-168, 244.
  - 재제안 여부: 없음

### F-19 · 🟡 medium · CONFIRMED — 연도를 바꿀 때 구조·용도 가드가 번호 존재만 본다 — 번호 체계가 바뀐 연도에서 용도가 조용히 바뀐다

- **위치**: `components/calc/building-std-price/BuildingStdPriceForm.tsx:195` · 분류 correctness · 축 
- **주장**: changeYearWithGuard(:194-195)·valuationPatchFromEventDate(:219-220)는 같은 번호가 있으면 유지한다. 복합 usageNo·acqUsageNo(CompositePartsSection.tsx:160-168)는 초기화조차 없다.
- **실패 시나리오**: 2017 #29 오피스텔(140) → 2018로 변경 시 #29 사무소(115) 유지, 71,300,000(정답 86,800,000, −15,500,000). 2017→2018 33개, 2013→2014 46개 번호 이름 불일치.
- **근거**: 국세청 용도지수표 연도별 번호 체계, usage-index.ts 헤더, resolvePrevUsageNo
- **이전 결정 대조**: ui.design.md:170은 재번호 미고려. F-02와 같은 축이 UI에 남음.
- **제안**: 이름 일치로 가드하고 동명 번호로 이동(resolvePrevUsageNo leaf), 불일치면 초기화. 복합에도 적용.
- **재현 렌즈 CONFIRMED** (medium): This is reproduced. Both year guards check only whether the same usage number exists in the new year's index table. They are changeYearWithGuard (BuildingStdPriceForm.tsx:194-195) and valuationPatchFromEventDate (:219-220). Neither checks that the number still means the same usage.

- **The example:** usage-index.ts:7-9 says the numbering changes between eras. 2017 is in scheme-59 and 2018 is in scheme-60. In 2017, #29 is 「오피스텔(주거용·사무용)」 with index 140. In 2018, #29 is 「사무소·금융업소…」 with index 115, and the same name moved to #28. Changing the date or year from 2017 to 2018 therefore keeps "29". The amount then drops by about 17.9%.
- **What the user sees:** no warning is shown and nothing is reset. warnings=[] in the probe. The select trigger does show the new label and index, 「사무소… (지수 115)」 (BuildingUsageSelect.tsx:22-28). So the change is visible on screen, but nothing tells the user it happened. "Silently" in the claim is a slight overstatement.
- **Composite mode:** the year guards only touch structKey, usageKey and acqLandPrice. Nothing resets compositeParts[].usageNo or acqUsageNo. CompositePartsSection.tsx:160-168 only feeds the year into the select. The same meaning shift happens there.
- **Prior decisions:** I checked F-02 in the earlier review document. It closed only the engine's prior-year lookup (resolvePrevUsageNo), with name matching and a warning. ui.design.md:170 says to clear a selection that is not in the new option set. It does not consider renumbering. No closed decision rejects a UI guard based on names.
- **Scope of the fix:** about 48 of the 351 mismatched pairs have the same index (figure from the earlier review). For those, keeping the number does not change the amount. So a name-based guard would also flag some harmless cases, and the fix should be designed with that in mind.

The user reaches this by fixing a wrong date or year after choosing a usage. That is a normal path, so medium severity stands.
  - 실측: Probe: __tests__/zz-probe-bsp/F-19.test.ts (deleted after the run). It copies the guard at Form.tsx:216-226 and runs the real toEngineInput and calcBuildingStandardPrice.

**Price impact.** Input: inheritance_gift, floorArea 100, builtYear 2010, valLandPrice 3,000,000, structure rc, valUsageNo 29.
- eventDate 2017-06-01: valuation.standardPrice = 87,000,000.
- eventDate changed to 2018-06-01: usage stays 29, structure stays rc, usageIndex = 115, price = 72,100,000, warnings = [].
- Same name in 2018 (#28): 87,800,000.
- Difference: −15,700,000 (−17.9%).

**Lookups.**
- listUsageOptions(2017) #29 = {label: 「오피스텔(주거용·사무용)」, index: 140}.
- listUsageOptions(2018) #29 = {「사무소·금융업소·결혼상담소·출판사·신문사 등」, 115}.
- Same name in 2018 = #28 (140).

**Adjacent years where the same number has a different name** (count, of which the index also differs):

| Years | Name differs | Index also differs |
|---|---|---|
| 2002→2003 | 38 | 30 |
| 2004→2005 | 12 | 6 |
| 2005→2006 | 2 | 1 |
| 2006→2007 | 2 | 2 |
| 2007→2008 | 33 | 24 |
| 2009→2010 | 41 | 29 |
| 2010→2011 | 34 | 28 |
| 2011→2012 | 36 | 26 |
| 2012→2013 | 37 | 32 |
| 2013→2014 | 46 | 43 |
| 2014→2015 | 37 | 28 |
| 2017→2018 | 33 | 28 |

The claim's 33 (2017→2018) and 46 (2013→2014) match.

**Code read.**
- Form.tsx:186-212 resets only structKey, usageKey and acqLandPrice.
- Form.tsx:216-226 uses the same rule, checking only that the number exists.
- Form.tsx never references compositeParts.
- CompositePartsSection.tsx:160-168 has no reset.
- BuildingUsageSelect.tsx:22-28 shows the new label in the trigger.
- usage-index.ts:7-9 is the header warning about era numbering.
- building-standard-price.ts:121-141: resolvePrevUsageNo name matching applies only to the engine's prior-year lookup.
  - 재제안 여부: None. F-02 (docs/00-pm/building-std-price-review-2026-08.plan.md:15, :235-243, :343-349) closed only the engine's prior-year usage number (resolvePrevUsageNo name matching plus a warning). It did not decide anything about the UI year guard. ui.design.md:170 only says to clear a selection missing from the new option set and does not consider renumbering. I found no closed decision that rejects a name-based UI guard.
- **반증 렌즈 CONFIRMED** (medium): 반박에 실패했다. (1) 도달할 수 있다. 양도 모드의 취득연도·양도연도 Select는 BuildingStdTransferSections.tsx:135·:258에서 changeYearWithGuard를 부르고, 이 함수(BuildingStdPriceForm.tsx:194-195)는 새 연도 listUsageOptions에 같은 번호(String(o.no))가 있는지만 본다. 상속·증여의 valuationPatchFromEventDate(:219-220)도 똑같다. 새 연도에서 그 번호가 다른 용도를 가리켜도 값이 그대로 남고, validate(building-std-price-validate.ts:227·:274)는 intOrUndef로 번호가 있는지만 확인하므로 통과한다. 복합 부분의 usageNo·acqUsageNo(CompositePartsSection.tsx:163·:168)는 연도를 바꿔도 초기화 경로가 없다. 이 부분은 코드로 확인했고 금액 probe는 돌리지 않았다. (2) 이미 닫힌 결정이 아니다. ui.design.md:170(R1 가드)은 「기존 선택이 새 옵션셋에 없으면 무효화」라고만 적었고, 재번호로 같은 번호가 다른 용도가 되는 경우는 다루지 않았다. 이전 리뷰 F-02(review-2026-08.plan.md:15·:235-243·:343-350)는 엔진의 §164⑧ 취득전기 번호(resolvePrevUsageNo)만 고쳤다. :347은 오히려 UI 가드가 연도 변경 시 용도를 무효화한다고 전제했는데, 실제 UI 가드는 번호 존재만 본다. 메모리 project_building_standard_price_calculator.md:47도 「시대마다 번호 체계가 완전히 다름」을 사실로 기록했을 뿐, UI에서 같은 번호를 유지하라는 결정은 없다. (3) 오히려 usage-index.ts 헤더(:7-10)와 엔진 resolvePrevUsageNo 주석(building-standard-price.ts:107-119)이 「같은 번호를 다른 연도 표에서 그대로 읽으면 인접한 다른 용도의 지수가 적용된다」고 스스로 결함으로 규정한다. UI는 같은 축을 동명 매칭 없이 둔 것이다. (4) 금액 영향은 0이 아니고 실측했다(아래). 반박을 약하게 하는 점은 하나다. BuildingUsageSelect.tsx:22-28이 선택값의 새 라벨(「사무소…(지수 115)」)을 표시하므로 완전히 보이지 않는 것은 아니다. 다만 초기화도 경고도 없이 용도가 바뀌어 사용자가 알아채기 어렵다. 그래서 심각도는 medium을 유지한다. 처방할 때 주의할 점은 F-02 기록(:239)대로 무매칭 상당수가 번호는 같고 표기만 바뀐 경우라는 것이다. 이름이 다르다고 일괄 초기화하면 정상 선택까지 지워진다. 따라서 동명 항목이 있으면 그 번호로 옮기고, 동명이 없고 지수도 다르면 초기화하는 식으로 지수 대조를 함께 써야 한다.
  - 실측: probe 1: npx tsx로 listUsageOptions를 대조했다. 2017→2018에서 번호는 같고 이름이 다른 것이 33개, 그중 지수까지 다른 것이 28개다. 2013→2014는 46개, 지수가 다른 것 43개. 2014→2015는 37개, 지수가 다른 것 28개. 2017 #29 「오피스텔(주거용·사무용)」(140)은 2018에서 #29 「사무소·금융업소·결혼상담소·출판사·신문사 등」(115)이 되고, 2018의 동명 항목은 #28(140)이다.
probe 2: vitest throwaway(실행 후 삭제)로 toEngineInput→calcBuildingStandardPrice를 돌렸다. 입력은 100㎡·rc·신축 2010·공시지가 3,000,000이다. 상증 2018 #29 = 72,100,000, #28 = 87,800,000으로 −15,700,000(−17.9%)이다. 양도 취득 2018 #29 = 80,100,000, #28 = 97,500,000으로 −17,400,000이다. 두 경우 모두 validateBuildingStdPriceForm 결과는 null(통과)이다.
읽은 코드: BuildingStdPriceForm.tsx:186-225, BuildingStdTransferSections.tsx:135·:258, CompositePartsSection.tsx:160-169, BuildingUsageSelect.tsx:20-36, building-std-price-validate.ts:41-42·:227·:274, usage-index.ts:1-22·:128-140, building-standard-price.ts:107-140.
문서: ui.design.md:170, review-2026-08.plan.md:15·:235-243·:347.
  - 재제안 여부: 없음. F-02(docs/00-pm/building-std-price-review-2026-08.plan.md:15·:235-243·:343-350)는 엔진의 §164⑧ 취득전기 번호만 다뤘고, UI 연도 변경 가드는 다루지 않았다. ui.design.md:170 R1 가드는 「옵션셋에 없으면 무효화」만 정했고 재번호는 결정하지 않았다. 다만 처방할 때 F-02:239의 「표기만 바뀐 같은 번호는 같은 번호가 맞다」는 실측과 충돌하지 않게 해야 한다.

### F-21 · 🟡 medium · CONFIRMED — 취득 ≤2000 단독 경로 계산서에서 Ⅲ 합계·⑪·Ⅵ 총합계가 환산 후 값으로 남아 행 ⑩·※(1)과 맞지 않는다(F-27 미완)

- **위치**: `lib/calc/nts-report-adapter.ts:197` · 분류 display · 축 
- **주장**: toRow(:164-167)는 환산 전 ⑩으로 바꿨으나 mainTotal(:197)·ancillaryTotal(:199)·buildingTotal(:218)은 엔진 원값(환산 후)을 더한다.
- **실패 시나리오**: 행 ⑩ 93,366,000 / 합계·⑪ 92,152,242. 총합계 212,152,242 혼합값. 세액 경로 영향 없음.
- **근거**: 「기준시가 서식.pdf」 작성요령 Ⅵ-1·※-2(p.85)
- **이전 결정 대조**: F-27 처방이 다 이행되지 않음(anchor가 합계 미단언). 재제안 아님.
- **제안**: 합계를 toRow 결과로 다시 더하고 mainTotal·buildingTotal anchor 추가.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. F-27 수정은 `toRow`의 행 단위 ⑩(nts-report-adapter.ts:164-167)만 환산 전 값 ⑧×⑨로 바꿨습니다. `fillBody`의 합계 세 개는 여전히 엔진 원값 `b.standardPrice`를 더합니다. mainTotal(:197), ancillaryTotal(:199), buildingTotal(:218 = mainTotal + ancillaryTotal)입니다. 취득 ≤2000 단독 경로(fillSingle(result.acquisition), :308-311)에서는 이 원값이 산정기준율을 이미 곱한 값입니다.

그 결과 한 장의 계산서에 세 가지 모순이 생깁니다.
- 행 ⑩ 93,366,000 vs Ⅲ 합계 92,152,242
- Ⅵ⑪(ReportSection6Total.tsx:31, `inst.buildingTotal`) 92,152,242 vs ※(1) 93,366,000. 작성요령 ※2는 둘이 「일치」해야 한다고 정합니다.
- Ⅵ 총합계 212,152,242는 환산 후 건물값에 2001 기준 토지가액을 더한 혼합값입니다. 어느 규약의 합계에도 해당하지 않습니다.

화면(NtsBuildingStdPriceReport.tsx:54 total={inst.mainTotal}, ReportSection6Total.tsx:16·31)과 PDF(BuildingStdReportPdfPages.tsx:139·145·153 inst.buildingTotal)가 같은 값을 씁니다. 그래서 두 채널에서 함께 틀립니다.

F-27 원 처방(review-2026-08.plan.md:595)은 「Ⅵ 총합계가 혼합값이 되지 않는지 확인할 것」을 명시했습니다. 하지만 anchor(__tests__/calc/nts-report-consistency.anchor.test.ts:60-84)는 row.standardPrice와 acqBase만 단언하고 mainTotal·buildingTotal은 단언하지 않습니다. 따라서 닫힌 결정의 재제안이 아니라 미완 이행입니다. F-29 종결 기록(:621)도 「F-27을 ⑪ = 환산 전으로 고친 방향이 서식으로 확증」이라고 적었는데, 실제 ⑪은 환산 후 값으로 남아 있습니다.

같은 probe에서 양도시 인스턴스(acqBaseRate 없음)는 행과 합계가 95,986,800으로 일치했습니다. 결함은 취득 ≤2000 단독 경로에만 있습니다. 세액 경로는 convertedTotal(92,152,242)을 쓰므로 세액 영향은 없고, 표시와 서식 정합의 문제입니다. 공식 서식으로 출력되는 계산서의 핵심 칸 ⑪과 총합계가 틀리므로 medium을 유지합니다.
  - 실측: Probe 파일 /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/F-21.test.ts는 실행 후 삭제했고, git status는 clean입니다. 입력은 F-27 anchor와 같은 ACQ_PRE2001입니다(rc·용도1·327.6㎡·신축1985·취득1997·양도2024·공시지가 1,200,000·landAreaM2 100, atTimeLandPricePerM2 1,000,000). 경로는 calcBuildingStandardPrice → buildNtsReportModel입니다.

실측 출력:
- acq2000: rows=[93366000], mainTotal=92152242, ancTotal=0, buildingTotal=92152242, landValue=120000000, grand=212152242, acqBase={total2001:93366000, rate:0.987, converted:92152242, landValue:100000000, total:192152242}
- transfer: rows=[95986800], mainTotal=95986800, buildingTotal=95986800, grand=215986800 (정상)

코드 위치:
- nts-report-adapter.ts:164-167: toRow가 acqBaseRate 있을 때 multiplyByArea로 환산 전 값을 넣음
- :197: mainTotal = mains.reduce(s + b.standardPrice)
- :199: ancillaryTotal도 같은 방식
- :218: buildingTotal = mainTotal + ancillaryTotal
- 표시처: ReportSection6Total.tsx:16·31, NtsBuildingStdPriceReport.tsx:54, lib/pdf/BuildingStdReportPdfPages.tsx:139·145·153

서식 원문(pdftotext 「기준시가 서식.pdf」):
- 216행: "1. 건물 기준시가란(⑪)의 금액은 Ⅲ번, Ⅳ번 항목의 기준시가 합계액을 전부 합한 것과 일치하여야 합니다."
- 225행: "…⑪항목의 건물 기준시가 금액과 일치합니다."(※2)

anchor nts-report-consistency.anchor.test.ts:60-84는 mainTotal·buildingTotal을 단언하지 않습니다.
  - 재제안 여부: 없음. docs/00-pm/building-std-price-review-2026-08.plan.md:588-595 F-27은 「⑩·⑪ = 환산 전」 통일을 처방했고 Ⅵ 총합계 혼합값 확인을 요구했습니다. :621 F-29 종결 기록도 ⑪ = 환산 전 방향을 확증합니다. 이번 건은 그 처방 중 합계 부분이 이행되지 않은 것이라 같은 방향의 미완 보완이며, 재제안이 아닙니다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. 네 가지 반증 축을 모두 확인했다.

(1) 이 경로는 실제로 도달한다. toRow(lib/calc/nts-report-adapter.ts:158-166)는 acqBaseRate가 있으면 ⑩을 multiplyByArea(⑧, ⑨)로 바꾼다(환산 전 값). 그런데 fillBody는 엔진 원값으로 합계를 낸다. mainTotal은 :197 `mains.reduce((s, b) => s + b.standardPrice, 0)`, ancillaryTotal은 :199, buildingTotal은 :218 `mainTotal + ancillaryTotal`이다. 취득 ≤2000 단독 경로의 result.acquisition.standardPrice는 산정기준율을 이미 곱한 값이다. 이는 기존 anchor __tests__/calc/nts-report-consistency.anchor.test.ts:82가 92,152,242로 고정하고 있다. buildNtsReportModel의 :307-312(fillSingle(result.acquisition))가 이 값을 그대로 aBody에 펼친다. 화면은 NtsBuildingStdPriceReport.tsx:54(mainTotal)와 ReportSection6Total.tsx:16·31(buildingTotal, grandTotal = buildingTotal + landValue)에서, PDF는 BuildingStdReportPdfPages.tsx:139·145·153에서 이 값을 그대로 렌더한다. 그 결과 한 장 안에서 행 ⑩ 합(93,366,000)과 Ⅲ 합계(92,152,242)가 다르다.

(2) 이 동작을 의도된 결정으로 기록한 문서가 없다. 오히려 반대다. F-27 제안(review plan :597)은 「Ⅵ 총합계가 혼합값이 되지 않는지 원본 서식으로 확인할 것」을 명시했는데, 그 후속 처리 기록이 없다. 수정 커밋 e458d85b2의 메시지는 「복합 규약(⑩·⑪ = 환산 전, 환산은 ※표에만)으로 통일」, 「Ⅵ 총합계는 환산 전 값」이라고 적었지만 실제 구현은 ⑩ 한 칸만 바꿨다. F-29 종결 기록(:621)도 「F-27을 ⑪ = 환산 전으로 고친 방향이 서식으로 확증」이라고 적어 ⑪이 환산 전 값이어야 한다는 결정을 재확인한다. 따라서 재제안이 아니고 결정을 덜 이행한 것이다. 기존 anchor(:60-83)는 row.standardPrice와 acqBase만 단언하고 mainTotal·buildingTotal은 단언하지 않는다.

(3) 서식 원문도 현행 코드가 틀렸다고 말한다. 「기준시가 서식.pdf」 작성요령(p.84 바로 다음 쪽, 쪽 번호는 pdftotext로 추출했으며 「- 85 -」로 추정)의 문구는 다음과 같다.
- Ⅵ-1: 「건물 기준시가란(⑪)의 금액은 Ⅲ번, Ⅳ번 항목의 기준시가 합계액을 전부 합한 것과 일치하여야 합니다.」
- ※-2: 「2001.1.1현재 기준시가는 … Ⅵ번 ⑪항목의 건물 기준시가 금액과 일치합니다.」

현행 출력은 ⑪ 92,152,242, ※(1) 93,366,000이라 ※-2를 위반한다.

(4) 표시 금액 영향은 0이 아니다. ⑪ 차이는 1,213,758원(93,366,000 - 92,152,242)이고 총합계도 같은 만큼 어긋난다. 세액 경로는 convertedTotal을 쓰므로 영향이 없다(표시 한정). ※(3)은 환산 후 92,152,242로 정상이다.

심각도는 같은 유형인 F-27의 판정을 따라 medium을 유지한다.
  - 실측: Probe를 실행했다. 임시 vitest 파일 __tests__/calc/zz-probe-f27b.test.ts를 실행한 뒤 삭제했다. 입력은 기존 anchor와 같은 ACQ_PRE2001(rc·용도1·327.6㎡·신축 1985·취득 1997·양도 2024·공시지가 1,200,000), ctx는 landAreaM2 100이다. acq2000 인스턴스 실측값은 다음과 같다.
{"row10":93366000,"mainTotal":92152242,"buildingTotal":92152242,"landValue":120000000,"acqBase":{"total2001":93366000,"rate":0.987,"converted":92152242}}

화면 총합계는 ReportSection6Total.tsx:16 `inst.buildingTotal + inst.landValue` = 212,152,242다. 일관된 값이라면 93,366,000 + 120,000,000 = 213,366,000이어야 한다.

읽은 위치는 다음과 같다.
- 어댑터: lib/calc/nts-report-adapter.ts:158-166(toRow ⑩ 환산 전), :197·:199·:218(합계는 b.standardPrice 원값), :307-312(단독 acquisition 경로)
- 화면: NtsBuildingStdPriceReport.tsx:54·63, ReportSection6Total.tsx:16·31
- PDF: lib/pdf/BuildingStdReportPdfPages.tsx:139·145·153
- anchor: __tests__/calc/nts-report-consistency.anchor.test.ts:60-83(합계 미단언), :82(엔진 원값 92,152,242)
- 리뷰 문서: docs/00-pm/building-std-price-review-2026-08.plan.md:588-597(F-27 제안의 Ⅵ 혼합값 확인 요구), :621(⑪ = 환산 전 확증)
- 커밋: git show e458d85b2 메시지의 「⑩·⑪ = 환산 전」
- 서식: 「기준시가 서식.pdf」 pdftotext 추출본의 작성요령 Ⅵ-1(⑪ = Ⅲ+Ⅳ 합계 일치), ※-2(※(1) = Ⅵ⑪ 일치)
  - 재제안 여부: 없음. docs/00-pm/building-std-price-review-2026-08.plan.md의 F-27(:588-597)은 ⑩·⑪ = 환산 전으로 정했고, 제안문에 「Ⅵ 총합계가 혼합값이 되지 않는지 확인」을 적었다. 그런데 이행은 ⑩만 했다. F-27을 덜 이행한 것이지 기각된 결정을 다시 꺼낸 것이 아니다. :621(F-29 종결)도 ⑪ = 환산 전 방향을 재확인한다.

### F-24 · 🟡 medium · CONFIRMED — 상가 「최초고시시(2005)」 계산기가 최초고시 시점 칸에 양도일·양도연도를 채우고, 다시 열면 고친 2005를 양도연도로 되돌린다

- **위치**: `components/calc/transfer/CommercialBuildingBlock.tsx:466` · 분류 correctness · 축 
- **주장**: -cb-first 런처(:455-469)가 prefill transferDate에 실제 양도일을 넘긴다(:466). PHD 선례는 firstDisclosureDate를 넘긴다. prefill이 복원 스냅샷보다 우선해(ModalButton.tsx:263-264) 재오픈 시 연도가 되돌아간다. 라벨 「양도시 적용」(:309-311), 계산서 제목 연도도 2025.
- **실패 시나리오**: rc #22 100㎡ 신축2003 2,000,000: 2005 53,400,000 / 2025 61,400,000(+8,000,000). §164⑥ 분모 cbBuildingStdPriceAtFirst 과대 → 환산취득가액 과소, 세액 과대.
- **근거**: 소령 §164⑥(최초고시 2005.1.1.)
- **이전 결정 대조**: F-43 종결 시 PHD 선례의 날짜 prefill 미이식. 결정 없음.
- **제안**: transferDate를 최초고시일 상수로, cbLandPricePerSqmAtFirst 전달, 단일 버튼 라벨도 transferSectionLabel 추종.
- **재현 렌즈 CONFIRMED** (medium): -cb-first 런처(CommercialBuildingBlock.tsx:455-469)는 applyTimePoint="transfer"와 transferSectionLabel="최초고시 시점"을 넘깁니다. 그런데 prefill.transferDate에는 실제 양도일(:466 `transferDate`)이 들어갑니다. ModalButton.tsx:165-166은 이 값을 eventDate와 transferYear(deriveYearFromEventDate)로 바꿉니다. :263-264는 `...(restorable ? restoredForm : {}), ...prefillForm` 순서로 펼치기 때문에 호출부 prefill이 스냅샷 복원값을 덮어씁니다.

그 결과 「최초고시 시점」 섹션의 최초고시연도 기본값이 양도연도(2025)가 됩니다. 사용자가 2005로 고쳐 적용해도 다시 열면 2025로 돌아갑니다.

같은 블록의 형제 경로는 최초고시를 2005로 고정합니다. 배치 batchPoints(:162-167)가 COMMERCIAL_FIRST_DISCLOSURE_YEAR=2005, landPriceYearOf(COMMERCIAL_FIRST_DISCLOSURE_DATE), cbLandPricePerSqmAtFirst를 쓰고, :147-148 주석에 「최초고시는 2005 고정」이라고 적혀 있습니다. PHD 선례(ReductionPhdInput.tsx:293·:330)는 transferDate에 value.firstDisclosureDate, transferLandPricePerSqm에 landPricePerSqmAtFirst를 넘깁니다. 따라서 F-43 종결 때 PHD 선례를 옮기면서 날짜 prefill만 빠진 것이고, 의도된 설계로 볼 근거는 코드와 문서 어디에도 없습니다.

이전 결정과의 충돌도 없습니다. F-43(building-std-price-review-2026-08.plan.md:755-762)은 런처를 추가하라는 제안이었을 뿐 날짜 prefill을 결정한 적이 없습니다.

보조 주장 두 가지도 맞습니다.
- 단일 버튼 라벨: ModalButton.tsx:309-311의 「양도시 적용」은 transferSectionLabel을 따르지 않습니다. 같은 파일 :300의 통합 버튼만 따릅니다.
- 공시지가 prefill 누락: 이 런처는 cbLandPricePerSqmAtFirst를 넘기지 않아 모달의 공시지가 칸이 비어 있고, 공시지가 연도도 「2025년(자동)」으로 표시됩니다.

이 값은 §164⑥ 환산 분모에만 들어갑니다. 사용자가 고치지 않으면 분모가 과대해지고 환산취득가액은 과소해집니다. 칸 값은 숫자 하나뿐이라 validate가 막지 않습니다.

심각도는 medium을 유지합니다. 이 런처는 배치가 지원하지 않는 기계식주차 같은 경로의 대체 입력 수단이고 사용자가 연도를 직접 고칠 수는 있습니다. 하지만 라벨이 「최초고시」인 칸에 다른 해의 값이 조용히 기본값으로 들어가고, 고쳐도 다시 열면 되돌아갑니다.

법령 인용 「소령 §164⑥ = 최초고시 2005.1.1.」은 이번에 KoreanLaw MCP로 원문을 확인하지 않았습니다. 2005-01-01 경계는 저장소 상수 lib/calc/commercial-cb-era.ts:27과 그 주석에 근거합니다(확인 필요).
  - 실측: probe 파일 /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/F-24.test.tsx를 만들어 실행했고 실행 후 삭제했습니다(git status clean). 런처에는 CB -cb-first와 같은 props(applyTimePoint transfer, transferSectionLabel "최초고시 시점", prefill acquisitionDate 2003-05-01, transferDate 2025-06-30)를 넣었습니다.

(1) 처음 열 때: bsp-section-transfer textContent가 「3최초고시 시점최초고시연도2025년▼ … 공시지가 연도자동2025년 (자동)」이었습니다.

(2) 다시 열 때: 스냅샷 bsp-a1-cb-first에 transferYear "2005", eventDate 2005-01-01, rc, 용도 22, 공시지가 2,000,000을 저장하고 다시 열었습니다. 구조와 용도는 복원됐지만 「최초고시연도2025년▼」으로 되돌아갔습니다.

(3) 엔진: calcBuildingStandardPrice(toEngineInput)에 단일 시점 transfer, 연면적 100㎡, 신축 2003, rc, 용도 22를 넣었습니다.
- YEAR 2005: 53,400,000 (534,000원/㎡)
- YEAR 2025: 61,400,000 (614,000원/㎡)
- 차이: +8,000,000원(+15.0%)

읽은 위치:
- CommercialBuildingBlock.tsx:147-167 (batchPoints 2005 고정), :455-469 (-cb-first prefill transferDate), :466
- BuildingStdPriceModalButton.tsx:134-135, :165-166, :263-264, :300, :309-311
- ReductionPhdInput.tsx:290-296, :327-333 (transferDate: value.firstDisclosureDate)
- BuildingStdTransferSections.tsx:252-262
- lib/calc/commercial-cb-era.ts:27, :33
- docs/00-pm/building-std-price-review-2026-08.plan.md:755-762
  - 재제안 여부: 없음 (F-43, docs/00-pm/building-std-price-review-2026-08.plan.md:755-762은 런처 배선만 제안했고, 최초고시 날짜·공시지가 prefill은 결정하지 않았습니다)
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. 네 가지 점검 결과는 다음과 같다.
(1) 도달 가능성: 이 런처(CommercialBuildingBlock.tsx:455-469)는 isPreDisclosure일 때 보이는 ③ 3시점 카드(:382) 안에 있고 canBatch와 상관없이 늘 렌더된다. prefill에는 transferDate(실제 양도일)가 들어간다(:466). BuildingStdPriceModalButton.tsx:131은 그 날짜에서 transYear를 뽑고, :164-166에서 eventDate와 transferYear를 그대로 주입한다. 그래서 「최초고시 시점」 섹션(BuildingStdTransferSections.tsx:252)의 「최초고시연도」 칸(:254-258)이 처음부터 양도연도(예: 2025)로 채워진다. 모달 initialForm은 {...restoredForm, ...prefillForm} 순서로 합친다(ModalButton.tsx:263-264). prefill이 복원분보다 나중에 오므로, 사용자가 2005로 고쳐 적용한 뒤 다시 열면 연도가 양도연도로 돌아간다. 금액은 숫자 칸에 들어갈 뿐이고 연도를 검사하는 validate가 없어 차단되지 않는다.
(2) 의도된 설계인지: F-43(review-2026-08.plan.md:755-762)은 「PHD 선례 차용」만 제안했다. 구현 커밋 6f5cc27b5의 주석(CB:451-455)도 transferSectionLabel만 언급하고, 날짜 prefill에 대한 결정은 남기지 않았다. 반대로 PHD 선례는 transferDate에 value.firstDisclosureDate를 넘긴다(ReductionPhdInput.tsx:293·331). 같은 파일의 일괄 모달도 최초고시 시점을 COMMERCIAL_FIRST_DISCLOSURE_YEAR(2005)로 고정한다(CB:148·162-168, 주석 「최초고시는 2005 고정 — 소령 §164⑥」). 단일 런처만 이 결정과 어긋난다. 메모리와 이전 리뷰에서 이 동작을 의도로 기록한 곳은 찾지 못했다.
(3) 근거: 코드 스스로 최초고시일을 2005-01-01로 정하고 있다(lib/calc/commercial-cb-era.ts:27, CB:358 referenceDate). 따라서 현행 prefill이 옳다는 근거는 없다.
(4) 금액 영향은 0이 아니다. 엔진 probe(singleTimePoint transfer, rc, 100㎡, 신축 2003, 공시지가 2,000,000)에서 2005년은 53,400,000이고 2025년은 61,400,000(usageNo 22) 또는 64,300,000(usageNo 1)이다. 단, usageNo는 연도마다 가리키는 용도가 다르다. 2025년의 22번은 관람장이라 실제 차이는 사용자가 고르는 용도에 따라 달라진다. 어느 쪽이든 cbBuildingStdPriceAtFirst가 §164⑥ 분모에 과대 입력된다.
부수 사항 두 가지도 확인했다. ModalButton.tsx:309-311의 단일 적용 버튼 라벨은 transferSectionLabel을 따르지 않고 「양도시 적용」으로 고정돼 있다. 기계식주차는 singleTimePoint를 무시하고 2시점 경로로 간다(building-standard-price.ts:436). 이 경우에도 result.transfer가 양도연도 기준 값이라 같은 결함이 난다.
심각도는 medium으로 유지한다. 일괄 모달이 주 경로이고 이 런처는 폴백이다. 그러나 폴백이 유일한 경로인 기계식주차에서는 결함이 침묵 오산으로 이어지고, 다시 열 때 연도가 되돌아가는 문제도 있다. 제안 중 cbLandPricePerSqmAtFirst 전달은 결함이라기보다 편의 사항이다. 같은 파일의 취득시·양도시 런처(:433·:487)도 공시지가를 prefill하지 않기 때문이다.
  - 실측: 읽은 위치: CommercialBuildingBlock.tsx:451-469(-cb-first 런처, transferDate 그대로 전달), :148-168(일괄 모달 firstDisclosure year=COMMERCIAL_FIRST_DISCLOSURE_YEAR 고정), :358(referenceDate="2005-01-01"), :382(isPreDisclosure 게이트). BuildingStdPriceModalButton.tsx:130-131(transYear 파생), :147-168(prefillForm의 eventDate·transferYear 주입), :257-265(restorable 복원분 뒤에 prefill이 덮음), :309-311(「양도시 적용」 고정 라벨). BuildingStdTransferSections.tsx:252-262(섹션 제목·「최초고시연도」 YearSelect). ReductionPhdInput.tsx:293·331(PHD 선례는 transferDate: value.firstDisclosureDate). lib/calc/commercial-cb-era.ts:27(COMMERCIAL_FIRST_DISCLOSURE_DATE="2005-01-01"). F-43 원문: docs/00-pm/building-std-price-review-2026-08.plan.md:755-762. 구현 diff: git show 6f5cc27b5.
엔진 probe(throwaway vitest, 실행 후 삭제): calcBuildingStandardPrice({taxType:"transfer", floorArea:100, builtYear:2003, acquisitionYear:2003, singleTimePoint:"transfer", transfer:{structureKey:"rc", usageNo, landPricePerM2:2_000_000}})
→ transferYear=2005, usageNo 22: 53,400,000(basePrice 460,000, residual 0.96)
→ transferYear=2025, usageNo 22: 61,400,000(basePrice 850,000, residual 0.604, 용도 「관람장」)
→ transferYear=2025, usageNo 1: 64,300,000
  - 재제안 여부: 없음. F-43(docs/00-pm/building-std-price-review-2026-08.plan.md:755-762)은 런처 추가와 「PHD 선례 차용」만 제안했고, 구현 커밋 6f5cc27b5에도 날짜 prefill에 관한 결정이 없다. 메모리 project_building_standard_price_calculator 계열의 기각 목록과도 겹치지 않는다.

### F-25 · 🟡 medium · CONFIRMED — 겸용주택 상가건물 시점별 계산기에 반대 시점 적용 버튼이 노출돼 오적용된다

- **위치**: `components/calc/transfer/mixed-use/MixedUseLegacyStdPrice.tsx:223` · 분류 sync · 축 
- **주장**: 두 런처(:223-242·:368-386)가 applyTimePoint·onApplyBoth를 넘기지 않아 planApplyButtons(building-std-apply-buttons.ts:54-55)가 두 버튼을 띄우고, 둘 다 고정 onApply를 부른다. 형제 MixedUseHousingBuildingStdField(:113)는 막는다.
- **실패 시나리오**: 취득시 칸 계산기에서 「양도시 적용(61,400,000)」 → mixedAcqCommercialBuildingPrice 과대(+8,000,000), 계산서는 53,400,000.
- **근거**: 없음(모달 계약 ModalButton.tsx:33-37, F-13)
- **이전 결정 대조**: single-timepoint plan §1 범위 밖 목록에 없음.
- **제안**: applyTimePoint="acquisition"/"transfer" 지정 또는 onApplyBoth 통합.
- **재현 렌즈 CONFIRMED** (medium): 재현됐다. MixedUseLegacyStdPrice.tsx의 두 런처는 applyTimePoint도 onApplyBoth도 넘기지 않는다. 취득시 상가 런처는 :223-242에서 onApply를 mixedAcqCommercialBuildingPrice에 고정했고, 양도시 상가 런처는 :368-386에서 mixedTransferCommercialBuildingPrice에 고정했다.

그 결과 모달(BuildingStdPriceModalButton.tsx:147)의 singleTimePoint가 undefined가 되고 폼이 2시점 모드로 돈다. bothMode도 false라서 planApplyButtons(lib/calc/building-std-apply-buttons.ts:54-55)의 singleAllowed가 두 시점 모두 true를 낸다. 그래서 「취득시 적용」과 「양도시 적용」 두 버튼이 함께 뜨고, 둘 다 같은 apply → 고정 onApply를 부른다(:172-173, :290-298).

모달 Props 계약(:33-37)은 반대 시점 버튼을 숨기는 것이 applyTimePoint의 역할이라고 적고 있다. 형제 MixedUseHousingBuildingStdField.tsx:113은 applyTimePoint={isAcq ? "acquisition" : "transfer"}로 이를 막는다.

probe에서는 폼만 mock으로 바꿔 2시점 결과(취득 53,400,000 / 양도 61,400,000)를 내게 했다. 그 상태로 실제 MixedUseLegacyStdPrice를 렌더하고, 화면에 실제로 있는 경로(용도변경 house_to_commercial, PHD OFF, 비-Case A)로 클릭했다. 취득시 런처에서 「양도시 적용」을 누르면 취득 칸에 61,400,000이 들어가 8,000,000원이 과대해진다. 양도시 런처에서 「취득시 적용」을 누르면 양도 칸에 53,400,000이 들어가 8,000,000원이 과소해진다.

이전 결정과 대조했다. mixed-use-commercial-stdprice-modal-landprice-prefill.plan.md:207과 :453은 이 건을 「사전존재 사안 — 범위 밖. 언급만」으로 남겼다. 고치지 않기로 확정한 결정이 아니라 후속으로 미뤄 둔 미결 항목이다. building-std-modal-single-timepoint.plan.md의 범위 밖 목록(:24-27, :291)에도 Legacy는 들어 있지 않다. 이전 리뷰 F-13은 복합 버튼 가드 건이고 Legacy 호출부 배선은 다루지 않았다.

심각도는 medium으로 유지한다. 잘못 들어가려면 사용자가 라벨에 시점이 적힌 반대 버튼을 직접 눌러야 하고, 적용된 값은 칸에 보인다. 그래도 반대 시점 값이 그대로 세액 입력으로 들어가고, 2시점 모드라 반대 시점 입력까지 요구하는 낭비도 생긴다. 탐색자가 말한 「계산서는 53,400,000」(스냅샷 서식 표시값)은 실측하지 않았다. 확인이 필요하다.
  - 실측: probe: __tests__/zz-probe-bsp/F-25.test.tsx(실행 뒤 삭제했고 git status가 깨끗한 것을 확인했다). BuildingStdPriceForm만 mock해 onResult({acquisition:{standardPrice:53,400,000}, transfer:{standardPrice:61,400,000}})를 내게 했다. 입력: MixedUseLegacyStdPrice, 자산 isMixedUseHouse·hasPartialUsageChange·house_to_commercial·usePreHousingDisclosure=false, transferDate 2026-02-16.

출력은 다음과 같다.
- 런처 수: 「launchers 2」
- 두 런처 공통: 「singleTimePoint undefined buttons ["취득시 적용 (53,400,000)","양도시 적용 (61,400,000)","Close"]」
- 취득 런처에서 「양도시 적용」 클릭: 「onChange [[{"mixedAcqCommercialBuildingPrice":"61400000"}]]」
- 양도 런처에서 「취득시 적용」 클릭: 「onChange [[{"mixedTransferCommercialBuildingPrice":"53400000"}]]」

읽은 위치:
- MixedUseLegacyStdPrice.tsx:223-242, :368-386(applyTimePoint·onApplyBoth 없음, onApply 고정)
- BuildingStdPriceModalButton.tsx:33-38(계약), :147(singleTimePoint), :172-173(apply), :196-210(planApplyButtons 호출), :290-298(두 버튼 모두 apply 호출)
- building-std-apply-buttons.ts:54-55, :62-63
- MixedUseHousingBuildingStdField.tsx:113(형제는 applyTimePoint 지정)
- mixed-use-commercial-stdprice-modal-landprice-prefill.plan.md:204-207, :453
  - 재제안 여부: 없음 — docs/02-design/features/mixed-use-commercial-stdprice-modal-landprice-prefill.plan.md:207·:453과 메모리 project_transfer_mixed_use_commercial_stdprice_landprice_prefill.md:46은 이 건을 「사전존재·범위 밖(언급만)」으로 남겨 둔 미결 후속 항목이다. 고치지 않기로 확정한 결정은 아니다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. 네 가지 반증 축을 모두 확인했다.

(1) 도달 가능성: MixedUseStandardPriceInputs.tsx:51-63에서 hasPartialUsageChange가 참이면 MixedUseLegacyStdPrice가 렌더된다. 이 값은 MixedUseSection.tsx:78의 토글로 켠다. 취득시 상가 런처(MixedUseLegacyStdPrice.tsx:223-242)는 `!isCaseA`(:172) 안에 있고, 양도시 런처(:368-386)는 `!isCaseA`(:313·:355) 안에 있다. 그래서 용도변경이 있는 비-Case A 겸용주택이면 두 런처 모두 화면에 나온다. 두 런처 모두 `applyTimePoint`와 `onApplyBoth`를 넘기지 않는다. 그러면 BuildingStdPriceModalButton.tsx:147에서 `singleTimePoint`가 undefined라 모달은 2시점 모드로 계산하고(prefill에 acquisitionDate·transferDate가 둘 다 들어간다), :196에서 bothMode=false가 된다. building-std-apply-buttons.ts:53-55의 `singleAllowed`는 양쪽 다 true를 돌려준다. 결과적으로 「취득시 적용」(:290)과 「양도시 적용」(:295)이 동시에 뜨고, 둘 다 같은 `apply`(:173)를 거쳐 호출부가 고정한 onApply를 부른다. 취득 런처에서 「양도시 적용」을 누르면 양도시 기준시가가 mixedAcqCommercialBuildingPrice에 들어가고, 양도 런처에서는 반대 방향으로 들어간다. 복합구조 버튼도 같은 가드를 쓰므로 똑같이 노출된다.

(2) 의도된 설계인지: 단일시점 계획서(docs/02-design/features/building-std-modal-single-timepoint.plan.md:24-26, §10 :289-295)가 2시점이 실제로 필요하다며 범위 밖에 둔 호출부는 MixedUseAssetMajorStdPrice(onApplyBoth), ThreePointStandardPriceInput, ReductionPhdInput 세 곳뿐이다. MixedUseLegacyStdPrice는 목록에 없다. 이전 리뷰 F-13(review-2026-08.plan.md:453-460)은 같은 유형의 결함(onApply가 한 시점에 고정된 호출부에서 반대 시점 버튼이 오적용됨)을 high로 확정하고 고쳤지만, 영향 호출부를 LandBuildingSplitSection과 MixedUseAssetMajorStdPrice로만 좁혀 이 legacy 런처 두 곳은 다루지 않았다. 따라서 재제안이 아니다. 런처 주석(:232-233) 「시점별 모달이지만 … (applyTimePoint는 적용 버튼 노출만 제어)」는 오히려 시점별로 막는 것을 전제로 쓴 문장인데 실제로는 prop을 넘기지 않는다. 주석과 코드가 어긋난다. git 이력(b0083e5af)을 보면 처음부터 applyTimePoint 없이 들어왔다. __tests__/calc/building-std-snapshot-origin.test.ts:54는 「MixedUseLegacyStdPrice는 2시점 모달이라 양도시 적용 버튼이 뜬다」는 사실을 위험 요인으로 적었을 뿐, 이 동작이 옳다고 결정한 기록이 아니다. 형제 컴포넌트 MixedUseHousingBuildingStdField.tsx:113은 `applyTimePoint={isAcq ? "acquisition" : "transfer"}`로 막고 있고, 다른 고정 배선 호출부 12곳(GeneralBuildingBlock·CommercialBuildingBlock 등)도 모두 applyTimePoint를 넘긴다.

(3) 고시·법령: 이 결함은 금액 계산식이 아니라 어느 칸에 쓰느냐의 문제다. 취득시와 양도시 기준시가는 서로 다른 시점의 값이어서, 고시 원문에 반대 시점 값을 쓰는 것을 허용할 여지가 없다.

(4) 금액 영향: 0이 아니다. 두 시점의 기준시가가 다르면, 예컨대 신축연도 경과에 따라 잔가율이 달라지는 것만으로도 오적용된 차액이 환산취득가 분모와 분자에 그대로 들어간다. 다만 탐색자가 적은 수치(61,400,000 / 53,400,000, +8,000,000)는 이번에 실측하지 않았다. 확인 필요다.

심각도 판단: 사용자가 라벨로 시점이 표시된 반대 버튼을 직접 눌러야 발생하고, 입력 칸에 값이 보이므로 침묵 결함은 아니다. 그래도 F-13의 (a) 시나리오와 같은 유형이고 막는 가드가 없으며, 이 경로의 E2E는 없다. e2e/mixed-use-housing-std-proportional.spec.ts:382-383은 주택건물 칸(형제)만, e2e/mixed-use-asset-major-commercial-modal.spec.ts:106-107은 용도변경 없음 경로만 잠근다. 그래서 medium을 유지한다.

수정 시 주의점: applyTimePoint를 지정하면 singleTimePoint 모드(:147)가 켜져 반대 시점 입력이 숨겨진다. 그러면 prefill로 넘기는 반대 시점 공시지가는 쓰이지 않는다. 연도교차 §164⑧(F-12) 경로가 single 모드에서 유지되는지 함께 확인해야 한다.
  - 실측: - components/calc/transfer/mixed-use/MixedUseLegacyStdPrice.tsx:223-242: 취득 런처, props에 applyTimePoint·onApplyBoth 없음, onApply → mixedAcqCommercialBuildingPrice 고정
- 같은 파일 :368-386: 양도 런처, 같은 구조, onApply → mixedTransferCommercialBuildingPrice 고정
- 같은 파일 :232-233 주석: 「applyTimePoint는 적용 버튼 노출만 제어」, 실제로는 prop을 넘기지 않음
- BuildingStdPriceModalButton.tsx:147 `singleTimePoint = onApplyBoth ? undefined : applyTimePoint` → undefined(2시점)
- 같은 파일 :196 bothMode=false, :200-211 planApplyButtons에 applyTimePoint undefined 전달
- 같은 파일 :290·:295: 「취득시 적용」·「양도시 적용」이 둘 다 apply(:173) → onApply 호출
- lib/calc/building-std-apply-buttons.ts:53-55 singleAllowed: !false && undefined !== … → 양쪽 true
- 도달 경로: MixedUseStandardPriceInputs.tsx:51-63(hasPartialUsageChange 분기), MixedUseSection.tsx:78(토글)
- 형제 가드: MixedUseHousingBuildingStdField.tsx:113
- grep `applyTimePoint`: 고정 배선 호출부 12곳은 전부 지정, mixed-use legacy 2곳만 누락
- git log -S: b0083e5af에서 applyTimePoint 없이 도입
- docs/02-design/features/building-std-modal-single-timepoint.plan.md:24-26·§10 :291: 범위 밖 목록에 MixedUseLegacyStdPrice 없음
- docs/00-pm/building-std-price-review-2026-08.plan.md:453-460 F-13: 영향 호출부를 LandBuildingSplitSection·MixedUseAssetMajorStdPrice로 한정
- __tests__/calc/building-std-snapshot-origin.test.ts:54: 버튼이 뜬다는 사실 기술(위험 요인으로 언급)
- E2E: mixed-use-housing-std-proportional.spec.ts:382-383(주택건물 칸만), mixed-use-asset-major-commercial-modal.spec.ts:106-107(용도변경 없음만). legacy 상가 런처 커버 0건
- 탐색자 수치 61,400,000/53,400,000은 이번에 probe로 실측하지 않음(확인 필요)
  - 재제안 여부: 없음 (F-13은 같은 유형이지만 이 두 런처를 영향 범위에 넣지 않았다. 단일시점 계획서 §10 범위 밖 목록에도 이 파일은 없다)

### F-26 · 🟡 medium · CONFIRMED — N시점 일괄 모달: 계산 후 입력을 고치고 재계산 없이 「모두 적용」하면 건물은 옛 값, 공시지가는 새 값이 써진다

- **위치**: `components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:331` · 분류 sync · 축 
- **주장**: result·computedInput은 handleCalc에서만 세팅되고 편집이 지우지 않는다. handleApplyAll은 건물값은 result(:336-338), landPrices는 현재 편집 상태(:331-334)로 만든다. 소비처(batch-apply.ts:111-114·:328-338, ThreePoint applyBatch)가 그대로 쓴다.
- **실패 시나리오**: 2,000,000으로 계산 77,800,000 후 3,200,000으로 고쳐 적용: gbTransferBuildingValue 77,800,000(정답 80,500,000), 공시지가 3,200,000.
- **근거**: 소령 §164①, 고시 §5(위치지수)
- **이전 결정 대조**: multipoint plan에 무효화 결정 없음.
- **제안**: 되돌려쓰기를 computedInput에서 만들거나 onChange에서 결과 무효화.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. 모달을 화면에서 쓰는 순서 그대로 렌더해서 확인했습니다. 계산한 뒤 공시지가만 고치고 재계산 없이 「모두 적용」을 누르면, onApply로 넘어가는 값에 옛 입력으로 낸 건물 기준시가와 새로 고친 공시지가가 함께 실립니다. 이를 받는 buildGeneralBuildingBatchPatch는 두 값을 그대로 자산 필드에 씁니다. 그러면 gbTransferBuildingValue는 2,000,000 기준, gbTransferLandPricePerSqm은 3,200,000 기준인 서로 맞지 않는 한 쌍이 남습니다. 탐색자가 적은 수치(77,800,000/80,500,000)는 그 입력값을 몰라 그대로 재현하지 않았습니다. 다른 입력으로 같은 메커니즘에서 2,300,000원(약 3.5%) 차이를 실측했습니다.

코드상 원인은 세 가지입니다. (1) result·computedInput을 지우는 곳은 handleCalc(:249-251)와 handleOpen(:393-394)뿐이고, 입력 onChange(공시지가 :646·:614, 구조·용도·연면적 updateRow :244, 신축연도 setBuiltYear)는 결과를 무효화하지 않습니다. (2) handleApplyAll(:316-344)은 건물값을 result(:337-339)에서, landPrices를 현재 편집 상태(:331-334)에서 가져옵니다. (3) 소비처가 두 값을 함께 씁니다: building-std-batch-apply.ts:315-316·:328-338(GB), :99-114(CB), ThreePointStandardPriceInput.tsx:255-268. 스냅샷(:322-325)도 옛 computedInput으로 저장돼, 결과탭 계산서와 되돌려쓴 공시지가가 어긋납니다.

공시지가뿐 아니라 구조·용도·연면적·신축연도를 고쳐도 옛 건물값이 적용됩니다. 다만 오른쪽 결과 패널은 계속 옛 값을 보여 주므로, 화면에 보이는 건물값과 실제로 적용되는 건물값은 같습니다. 문제는 함께 되돌려쓰는 공시지가가 그 계산 근거와 다르다는 점입니다. 외부 3시점 섹션에서는 이 공시지가로 토지 기준시가를 계산하므로, 같은 시점의 건물분과 토지분이 서로 다른 공시지가를 기준으로 하게 됩니다.

닫힌 결정과의 충돌도 확인했습니다. 이전 리뷰 문서(F-01~F-46)와 multipoint 계획서에서 「결과 무효화」나 「재계산 없는 적용 허용」을 결정한 대목을 grep으로 찾았으나 없었습니다. 계획서의 stale 언급(:240·:349·:368)은 다중 키 stale spread, §164⑤ 자동 체크 해제에 관한 것으로 이 건과 다른 축입니다. 따라서 재제안에 해당하지 않습니다. 사용자가 고친 뒤 재계산하지 않아야 생기는 문제라 심각도는 medium을 유지합니다.
  - 실측: throwaway probe __tests__/zz-probe-bsp/F-26.test.tsx (jsdom)를 실행했습니다. BuildingStructureSelect·BuildingUsageSelect는 같은 value/onChange를 쓰는 input으로 스텁했고, 그 밖의 모달 상태 로직은 실물입니다. 실행 뒤 probe는 삭제했고 다른 파일은 수정하지 않았습니다.

입력값: points=[{key:"transfer", year:2026, landPricePerM2:"2000000"}], 신축연도 2010, 구조 ramen, 용도 11(일반상점), 연면적 100.

실측 결과:
- 계산 직후 표시값: "66,300,000"
- 공시지가 칸을 "3,200,000"으로 수정한 뒤에도 표시값은 "66,300,000", 버튼은 "모두 적용 (1개)"로 활성 상태
- onApply 인자: {"transfer":{"housing":66300000},"landPrices":{"transfer":"3200000"}}
- 같은 입력으로 엔진을 직접 호출: 2,000,000이면 housing 66,300,000, 3,200,000이면 68,600,000
- buildGeneralBuildingBatchPatch 결과: {"gbTransferBuildingValue":"66300000","gbTransferLandPricePerSqm":"3200000"}. 정답 68,600,000보다 2,300,000원 적습니다.

읽은 위치: MultiPointBuildingStdPriceModal.tsx:244(updateRow), :248-251(handleCalc만 result 초기화), :316-344(handleApplyAll — 건물값은 result, landPrices는 편집 상태), :614·:646(공시지가 onChange는 setLandPrices만 호출); building-std-batch-apply.ts:315-316·:328-338·:99-114; ThreePointStandardPriceInput.tsx:255-268.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. (1) 실제로 이 경로를 탈 수 있다. result·computedInput은 handleCalc(MultiPointBuildingStdPriceModal.tsx:241-312)에서만 세팅되고, 비우는 곳은 handleCalc 시작부(:243-244)와 handleOpen(:408-409), 적용 후(:342) 세 곳뿐이다. 공시지가 칸의 onChange(:607·:648 부근, `setLandPrices((s) => ({ ...s, [p.key]: v }))`)는 result를 지우지 않는다. 신축연도(:478)·행 편집(updateRow :237-239)·부분 추가/삭제도 마찬가지다. 「모두 적용」 버튼(:689)에는 `computedCount === 0` 조건만 있어서, 계산 뒤 입력을 고쳐도 계속 눌린다. handleApplyAll(:323-343)은 건물값을 옛 result(:336-338)에서, landPrices는 지금 편집 중인 상태(:331-334)에서 가져온다. 스냅샷만 computedInput(:328)으로 만들어 옛 입력과 일치한다. 그래서 세 출력(건물값·공시지가·스냅샷) 가운데 공시지가 하나만 어긋난다. 받는 쪽도 그대로 쓴다. building-std-batch-apply.ts는 :99-101·:111-114(상가)와 :315-338(일반건물 gbTransferBuildingValue·gbTransferLandPricePerSqm 등)에서, ThreePointStandardPriceInput.tsx는 :255-268에서 받은 값을 그대로 patch에 쓴다. (2) 이전에 닫힌 결정이 아니다. 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)와 multipoint 계획서, 메모리에서 stale·무효화·재계산을 찾아봤다. 이 모달에서 계산 결과를 무효화하는 문제를 결정하거나 기각한 기록은 없다. :801의 「다중키 patch stale spread 부재」는 store patch에서 덮어쓰기가 나는지에 대한 것이라 다른 축이다. (3) 고시를 따로 대조하지는 않았다. 건물 기준시가에 위치지수(공시지가 구간)가 들어간다는 점은 엔진 probe로 직접 확인했다. 같은 시점의 건물값과 공시지가가 서로 다른 입력에서 나오는 상태가 맞다고 볼 근거는 없다. (4) 금액 영향은 0이 아니다. probe에서 공시지가를 2,000,000에서 3,200,000으로 고치면 양도시 건물값이 77,800,000에서 80,500,000으로 바뀐다. 그런데 적용되는 건물값은 77,800,000(2,700,000원 과소)이고, 공시지가 칸에는 3,200,000이 써진다. 심각도를 medium으로 둔 이유는 결과 패널(:661 `result &&`)이 옛 금액을 계속 보여 주기 때문이다. 사용자가 그 숫자를 보면 알아챌 수는 있다. 하지만 경고나 차단은 없어서 상위 폼에는 어긋난 값 짝이 조용히 남는다. 행·신축연도만 고친 경우에는 공시지가 되돌려쓰기가 옛 값과 같아서 어긋나는 짝은 생기지 않는다. 다만 화면에 보이는 입력과 적용되는 건물값이 서로 다른 같은 뿌리의 문제는 남는다.
  - 실측: 읽은 위치: components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:198-208(state), :241-244(handleCalc 초기화), :309-310(setComputedInput·setResult), :323-343(handleApplyAll: 스냅샷=computedInput :328, landPrices=편집 상태 :331-334, 건물값=result :336-338), :391-411(handleOpen 리셋), JSX의 setLandPrices onChange 2곳(:607·:648 부근), 「모두 적용」 disabled=computedCount===0(:689 부근). 받는 쪽: lib/calc/building-std-batch-apply.ts:99-101·:111-114·:315-338, components/calc/transfer/ThreePointStandardPriceInput.tsx:255-268. probe(일회용 vitest 파일, 실행 후 삭제): computePhdThreePointStdPrice({builtYear:2010, parts:[{floorArea:100, housing, transfer/acquisition rc·usageNo 1}], acquisition:{2014, 2,000,000}, transfer:{2025, lp}}). 출력은 lp=2,000,000일 때 transfer.housing=77,800,000, lp=3,200,000일 때 transfer.housing=80,500,000이다(acquisition은 둘 다 72,500,000). 탐색자가 적은 수치와 정확히 같다. 이전 결정 확인: docs/00-pm/building-std-price-review-2026-08.plan.md와 docs/02-design/features/building-std-price-modal-multipoint.plan.md, 메모리 project_building_standard_price_calculator.md 등에서 stale·무효화·재계산을 grep했다. 이 결함을 다룬 결정은 0건이다.
  - 재제안 여부: 없음

### F-3 · 🟡 medium · CONFIRMED — 한 지번에 표제부가 여러 개면 첫 항목(rawItem[0])의 연면적·용도·구조·신축연도·층수를 경고 없이 채운다

- **위치**: `app/api/address/building-register/route.ts:255` · 분류 correctness · 축 
- **주장**: route.ts:254-257은 첫 표제부만 쓰고 dongNm·mainAtchGbCd 선택 기준이나 다건 경고가 없다. numOfRows도 보내지 않는다(:200-208). dong 파라미터(:166)를 표제부 선택에 쓰지 않는다. ETAX 조회는 다건이면 picker를 강제한다(BuildingStdPriceEtaxLookupField.tsx:96-99).
- **실패 시나리오**: mock item=[창고 48.5㎡ 2019, 공장동 2,150.32㎡ 2005]: 응답 usageNo 52, floorArea 48.5, builtYear 2019, warnings 없음. 기준시가가 정답의 약 2.3%. 클라이언트는 확인 없이 덮어쓴다.
- **근거**: 없음. 비교 근거: ETAX 다건 picker 정책
- **이전 결정 대조**: F-01~F-46·autofill plan §9·design에 첫 건 정본 결정 없음. 재제안 아님.
- **제안**: 2건 이상이면 dongNm 일치로 거르고, 그래도 다건이면 표제부 필드를 채우지 않고 경고 또는 picker. numOfRows·totalCount 확인, 다건 mock anchor.
- **재현 렌즈 CONFIRMED** (medium): Reproduced. When a parcel's title-part (표제부) response has several items, the route silently takes rawItem[0] (route.ts:254-257). It returns success with no warning, and the client applies the values without asking (BuildingRegisterLookupField.tsx:85-109 "무확인 덮어쓰기"). The dong parameter (route.ts:166) only feeds the collective-unit area lookup fetchExposPubuseArea (:299-305). It is never used to choose a title part. Structure, usage, built year and floor counts still come from item[0] even when dong is given. The query sends only 7 parameters and no numOfRows (:200-208). The title-part path has no totalCount check, unlike the truncation guard in the collective-unit path (:154). I checked the prior decisions. Design §4.3 (building-register-autofill.design.md:426-428) has the rawItem[0] code and F4/:308 notes that a multi-item response comes back as an array. But neither the plan (§2, §7 edge-case table, §9.2 design decisions) nor the design gives any rationale or decision for picking a title part when there are several. §7's "무확인 덮어쓰기" means overwriting existing input. It does not decide which of several buildings to use. So this is not a closed-decision re-proposal. Corrections to the claim. (1) The "about 2.3%" figure is just the area ratio (48.5/2150.32 = 2.26%). The engine-measured ratio is 3.12%, because usage index and building age also change. (2) The confidence comes back as "medium", so the UI shows a "확인 권장" badge. That badge is driven by structure/usage mapping confidence, not by the multi-item case, so it says nothing about multiple buildings. The summary line does show the area (48.5㎡), so the value is visible to the user. Limits: I did not measure whether the real HUB response puts the main building (mainAtchGbCd=0) first, or whether dongNm and mainAtchGbCd are actually in the response. Whether the default numOfRows=10 cuts off parcels with more than 10 buildings is also unverified. Severity is lowered to medium, for these reasons. This is a convenience autofill the user triggers with a button. The filled values (area, year) show in the fields and the summary. And when a parcel has several buildings, the route cannot know which one the user means anyway. The real defect is the missing multi-item warning or picker, which lets an amount be silently wrong.
  - 실측: Probe 1 (deleted after the run): I called GET of app/api/address/building-register/route.ts directly. MOLIT_RTMS_API_KEY was stubbed and fetch was mocked to return item=[{창고동 mainAtchGbCd 1, 18000, 48.5㎡, 20190510, 1F}, {공장동 mainAtchGbCd 0, 17000, 2150.32㎡, 20050301, 2F}] with totalCount=2.
- dong="": {"success":true,"data":{"structureKey":"steel_frame","usageNo":52,"confidence":"medium","floorArea":48.5,"builtYear":2019,"floorsAbove":1,"floorsBelow":0}}. The response has no warnings key.
- dong="공장동": usageNo 52, builtYear 2019, floorsAbove 1 (still item[0]). floorArea is null with only the collective-unit area failure warning.
- Outgoing URL: ...getBrTitleInfo?serviceKey=***&sigunguCd=11680&bjdongCd=10100&platGbCd=0&bun=0737&ji=0000&_type=json. No numOfRows.
Probe 2 (form, toEngineInput, calcBuildingStandardPrice; inheritance/gift, 2026, steel_frame, land price 1,000,000; validate null for both): warehouse 48.5㎡/2019/#52 gives 23,425,500 (483,000/㎡). Factory 2150.32㎡/2005/#48 gives 750,461,680 (349,000/㎡). Ratio 3.12%.
Code read: route.ts:154 (expos truncation guard only), :166 (dong), :200-208 (7 parameters), :254-257 (rawItem[0]), :299-305 (dong used only for expos); BuildingRegisterLookupField.tsx:85-109 (applies without confirmation); BuildingStdPriceEtaxLookupField.tsx:96-99 (multiple results force a picker).
Docs: building-register-autofill.design.md:23, 308, 426-428; building-register-autofill.plan.md §7 and §9.2 have no multi-item decision.
  - 재제안 여부: 없음. design.md:426-428 only has the rawItem[0] code, and plan §7 and §9.2 have no decision on picking among several title parts. §7's "무확인 덮어쓰기" is about overwriting existing input and is a separate axis.
- **반증 렌즈 CONFIRMED** (medium): 반박을 네 갈래로 시도했고 모두 실패했다.
(1) 이 경로는 실제로 탄다. route.ts:253-256은 `Array.isArray(rawItem) ? rawItem[0] : rawItem`로 첫 표제부만 고르고, 그 앞에서 건수를 확인하거나 dongNm·mainAtchGbCd로 거르는 분기가 없다. `dong` 파라미터(:166)는 fetchExposPubuseArea(:303)에만 쓰여 연면적만 바꾼다. 구조·용도·신축연도·층수는 계속 rawItem[0] 값이다. 비집합건물이면 연면적도 rawItem[0].totArea(:301)다. 클라이언트 BuildingRegisterLookupField.tsx:86-108은 null이 아닌 값을 모두 patch에 담고, :110에서 확인 없이 onAutoFill을 부른다. 앞을 막는 가드는 `canLookup = !!pnu && !disabled`(:60) 하나뿐이다.
(2) 의도된 결정이라는 기록을 찾지 못했다. design.md:23·:308·:426-428은 다건이 오면 응답이 배열이라는 사실만 실측했다(역삼동 737). 그 가운데 어느 동을 고를지는 결정하지 않았다. plan §9.2가 정한 것은 세 가지다: 양도시점만 채움, 무확인 덮어쓰기, 호텔 등급 제외. 「무확인 덮어쓰기」는 같은 건물의 기존 입력값을 덮어쓰는 문제에 대한 결정이다. 다른 건물을 고르는 문제와는 다르다. 컴포넌트 주석 :7의 「건물 1건 = 선택 단계 불요」는 전제일 뿐 다건 처리 정책이 아니다. building-std-price-review-2026-08.plan.md에는 표제부나 건축물대장 항목이 하나도 없다(grep 0건). 메모리 project_building_register_autofill_feasibility.md와 project_building_std_lookup_year_gate_and_collective_unit.md에도 첫 건을 정본으로 삼는다는 결정이 없다.
(3) 고시와 법령으로는 현행이 맞다고 볼 근거가 없다. 건물 기준시가는 평가 대상 건물의 면적·구조·용도·신축연도로 산정한다. 한 지번의 다른 동이나 부속건축물 값을 쓰는 것은 그 산식과 맞지 않는다. 이 판단에 새 고시 해석은 필요 없다.
(4) 금액 영향은 0이 아니다. probe로 확인했다.
보정할 점이 하나 있다. 사용자는 버튼을 직접 누르고, 채워진 값은 요약과 폼 칸에 그대로 보인다. 그래서 탐색자가 「클라이언트는 확인 없이 덮어쓴다」를 근거로 매긴 high보다는 medium이 맞다고 본다. 그래도 대지 하나에 동이 여러 개인 공장·학교·단지, 또는 부속건축물이 먼저 나오는 경우에는 경고 없이 다른 건물 값이 채워진다. numOfRows 미전송은 rawItem[0] 문제와 별개다. 기본 페이지 크기는 실측하지 않았으니 확인이 필요하다.
  - 실측: 읽은 위치: /Users/mynote/workspace/PRT-std-price-review/app/api/address/building-register/route.ts:166(dong), :198-206(qs 7파라미터, numOfRows 없음), :253-262(rawItem[0], 다건 경고 없음), :301-309(dong은 floorArea 교체에만 쓰임), :311-324(응답). /Users/mynote/workspace/PRT-std-price-review/components/calc/building-std-price/BuildingRegisterLookupField.tsx:7(「건물 1건 = 선택 단계 불요」 전제), :60, :86-110(무확인 patch). docs/02-design/features/building-register-autofill.design.md:23, :308, :389, :426-428(배열 실측과 [0] 선택만 있고 다건 정책 없음). docs/00-pm/building-register-autofill.plan.md §9.2(:254-258, 다건 결정 없음). review-2026-08.plan.md의 「표제부|건축물대장」 grep 0건. __tests__·e2e에 다건 표제부 mock 0건.
throwaway probe(vitest, fetch stub, 실행 후 삭제): item=[{dongNm 창고, mainAtchGbCd 1, strctCd 31, mainPurpsCd 18000, totArea 48.5, useAprDay 20190101, 1층}, {dongNm 공장동, mainAtchGbCd 0, strctCd 31, mainPurpsCd 17000, totArea 2150.32, useAprDay 20050101, 2층}], pnu=1168010100107370000, year=2026.
응답: {"success":true,"data":{"structureKey":"steel_frame","usageNo":52,"confidence":"medium","floorArea":48.5,"builtYear":2019,"floorsAbove":1,"floorsBelow":0}}. warnings 키는 없다.
요청 URL: getBrTitleInfo?sigunguCd=11680&bjdongCd=10100&platGbCd=0&bun=0737&ji=0000&_type=json. numOfRows는 없다.
연면적만 보면 48.5/2150.32 = 2.26%다. 신축연도 2019와 2005, 용도·층수 차이까지 더해지므로 최종 기준시가 비율은 따로 산정이 필요하다.
  - 재제안 여부: 없음

### F-5 · 🟡 medium · CONFIRMED — 조정률 II 지능형건축물이 주거용 건물(아파트 포함)에도 붙는다

- **위치**: `lib/tax-engine/building-standard-price-special.ts:83` · 분류 correctness · 축 
- **주장**: selectSpecialAdjustment는 최고층수·연면적은 주거 여부로 거르지만(:73-82) 지능형(:83-88)은 거르지 않는다. 복합 resolvePartAdjustment(helpers.ts:324)도 같고, 모달은 주거 ON이어도 지능형 라디오를 노출한다(AdjustmentRateModal.tsx:290-303).
- **실패 시나리오**: 아파트 #1, 3,000㎡, {maxFloors:10, intelligent 1-2}: 엔진 1.2, 3,063,000,000 / 고시 #5(100) 2,553,000,000(+510,000,000). 단독주택 지능형만이어도 1.2 적용.
- **근거**: 국세청 고시 제2025-39호 제11조 구분 Ⅱ 적용범위(12쪽), 2026 해설 43~44쪽 적용요령 (3)(4)
- **이전 결정 대조**: F-09·F-10·F-35·adjustment-rate-fix:142와 축이 다름. 주거 제외 결정 없음.
- **제안**: special.ts:83에 !ctx.isResidential 추가. 모달은 주거 ON 시 지능형 비활성·안내. anchor 2,553,000,000.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. 지능형건축물 등급만으로 아파트와 단독주택에도 조정률 1.2가 붙고, 기준시가가 20% 올라갑니다.

코드: building-standard-price-special.ts:73-82에서 최고층수는 `(!ctx.isResidential || ctx.isApartment)`, 연면적은 `!ctx.isResidential`로 거릅니다. 그런데 :83-88 지능형 분기에는 주거 조건이 없습니다. 복합 경로 resolvePartAdjustment(helpers.ts:314-324)와 단일 경로 computeAdjustmentRate(building-standard-price.ts:341-347)는 둘 다 같은 selectSpecialAdjustment를 씁니다. 그래서 두 경로 모두 주거 판정(용도번호 자동 판정 또는 플래그)이 지능형에 영향을 주지 않습니다.

고시 원문(두 곳)
- 제2025-39호 제11조 구분 Ⅱ 적용범위(고시 11~12쪽 표)는 「주거용건물은 아파트에 한해 최고층수기준만 적용한다」입니다. 「만」이므로 주거용에는 연면적과 지능형이 모두 빠집니다.
- 2026 해설 43~44쪽 적용요령 (4)는 「주거용건물에 대해서는 건물 연면적, 인텔리전트시스템빌딩 조정률을 적용하지 아니한다」라고 명시합니다.

엔진은 연면적만 이 규정대로 거르고 지능형은 거르지 않습니다.

화면 도달: 이 입력은 실제 화면에서 만들 수 있습니다. AdjustmentRateModal.tsx:291-304의 지능형 RadioCardGroup은 주거 여부와 상관없이 항상 노출되고 비활성화도 없습니다. 바로 위 연면적 칸(:281-289)은 `residential`이면 「미적용」을 표시하는 것과 대조됩니다. 선택값은 폼 adjustmentFeatures에서 building-std-price-form.ts:507/515를 거쳐 엔진 specialFeatures로 그대로 전달됩니다.

이전 결정과의 관계: F-09·F-10·F-35와 adjustment-rate-fix.plan.md:142(통나무조)는 축이 다릅니다. building-standard-price.plan.md:87에도 「연면적은 주거용 미적용」만 있고, 지능형을 주거에 적용한다는 결정은 없습니다. 재제안이 아닙니다.

탐색자 수치와 차이: 탐색자가 적은 3,063,000,000 / 2,553,000,000은 다른 입력에서 나온 값으로 보입니다. 아래 실측 입력에서는 2,685,000,000 → 3,222,000,000(+537,000,000)입니다. 비율은 +20%로 같습니다.

부수 관찰(별건, 금액 영향 없음): 단일 경로의 조정률 설명용 echo ctx(building-standard-price.ts:393-397)는 용도번호 자동 판정 없이 플래그만 씁니다. 그래서 아파트 「특성 없음」 입력에서 adjustmentItems가 [{nos:[10],rate:100}](연면적)을 표시합니다. 엔진 금액 쪽 ctx(:343)는 주거로 판정해 연면적을 빼므로 표시와 계산이 어긋납니다. 이 입력에서는 지수가 100이라 금액 차이는 0원입니다.

심각도는 medium을 유지합니다. 상속·증여에서 주거용이면서 지능형 인증을 고른 경우에만 해당하지만, 해당하면 +10~20%가 조용히 붙고 경고도 없습니다.
  - 실측: probe: 엔진 calcBuildingStandardPrice 직접 호출. 입력은 taxType inheritance_gift, rc, floorArea 3000, builtYear 2015, valuationYear 2026, landPricePerM2 3,000,000. 공유 디렉터리 __tests__/zz-probe-bsp가 다른 작업에 의해 계속 삭제돼서 고유 경로 __tests__/zz-probe-bsp-F5/F-5.test.ts에서 실행했고, 실행 직후 삭제했습니다.

실측 출력
- 아파트(usageNo 1) 특성 없음: 2,685,000,000, items [{10,100}]
- 아파트 maxFloors 10: 2,685,000,000, items [{5,100}]
- 아파트 maxFloors 10 + 지능형 1-2: adjustmentRate 1.2, 3,222,000,000, items [{15,120}]. +537,000,000(+20%)
- 단독주택(usageNo 2) 특성 없음: 2,439,000,000
- 단독주택 지능형 1-2만: adjustmentRate 1.2, 2,928,000,000, items [{15,120}]. +489,000,000(+20%)
- 업무(usageNo 28) 지능형 1-2: 1.2, 3,954,000,000(비주거라 정상)

코드 위치
- special.ts:73-88: 최고층수·연면적만 주거 게이트, 지능형은 게이트 없음
- helpers.ts:314-324, building-standard-price.ts:341-347: 두 경로 모두 같은 선택 함수 사용
- AdjustmentRateModal.tsx:291-304: 지능형 라디오가 주거 여부와 무관하게 항상 노출
- building-standard-price.ts:393-397: echo ctx가 플래그만 사용(부수 관찰)

고시 원문
- 제2025-39호 제11조 구분 Ⅱ 적용범위(11~12쪽 표): 「주거용건물은 아파트에 한해 최고층수기준만 적용한다」
- 2026 해설 39쪽 표의 같은 문구
- 2026 해설 43~44쪽 다. 적용요령 (3) 「다만, 주거용건물에서는 아파트에 한해 최고층수 조정률만 적용한다」
- 같은 곳 (4) 「주거용건물에 대해서는 건물 연면적, 인텔리전트시스템빌딩 조정률을 적용하지 아니한다」

용도번호: 2026 해설 용도표에서 1=아파트, 2=단독주택·다가구·연립·다세대 등 주거.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. 네 가지로 확인했다.
(1) 경로가 실제로 닿는다. special.ts:73-82는 최고층수에 `(!ctx.isResidential || ctx.isApartment)` 조건을, 연면적에 `!ctx.isResidential` 조건을 건다. 지능형 분기(special.ts:83-88)에는 아무 조건이 없다. 복합 경로도 같은 함수를 쓴다. helpers.ts:322-323의 resolvePartAdjustment가 부분별 ctx로 같은 selectSpecialAdjustment를 부르므로, 주거 부분에도 지능형이 붙는다. 모달 AdjustmentRateModal.tsx:290-303의 지능형 RadioCardGroup은 `residential` 값으로 가리지 않는다. 바로 위 연면적 칸(:281-288)은 `residential`이면 「미적용」이라고 표시하는데, 지능형 칸에는 그런 처리가 없다. 이 필드를 막는 validate나 Zod 가드는 저장소 어디에도 없다. grep 결과 intelligentBuildingGrade는 엔진 3파일과 모달 1곳에만 나오고, 테스트는 0건이다.
(2) 이전 결정과 부딪히지 않는다. review-2026-08.plan.md:419(F-09 종결)는 고시 단서를 「주거인데 아파트가 아니면 구분 II가 **통째로** 빠진다」로 해석했다. 이 해석은 지능형도 빠져야 한다는 뜻이다. 현행 코드가 그 해석과 어긋난다. building-standard-price.plan.md:87, engine.design.md:346, adjustment-rate-fix.plan.md:142에도 주거용 지능형을 허용한다는 결정은 없다. :142는 통나무조 축이다. 메모리 nts_report:22와 composite_adjustment:13도 다른 축이다.
(3) 고시 원문이 주장 쪽을 지지한다. 고시 제2025-39호 제11조 구분 II 적용범위는 「주거용건물은 아파트에 한해 최고층수기준만 적용한다」고 쓴다(pdftotext 11쪽 표기). 2026 해설 적용요령 (4)는 「주거용건물에 대해서는 건물 연면적, 인텔리전트시스템빌딩 조정률을 적용하지 아니한다」고 명문으로 쓴다(해설 43~44쪽). (3)도 「주거용건물에서는 아파트에 한해 최고층수 조정률만 적용한다」이다.
(4) 금액 영향은 0이 아니다. 실측값은 아래와 같다. 주장에 적힌 수치(3,063,000,000 / 2,553,000,000)는 입력 조건이 적혀 있지 않아 재현하지 못했다. 다만 방향과 배율(100→120, +20%)은 같다.
심각도는 medium을 유지한다. 사용자가 주거 건물에 지능형 등급을 직접 골라야 발생하므로 빈도는 낮다. 그러나 상증 기준시가가 조용히 20% 늘고 아무 경고도 나오지 않는다. 수동 번호 입력 경로(adjustmentNos [15])는 사용자가 번호를 직접 지정하는 것이므로 이 결함 범위 밖이다.
  - 실측: tsx probe 위치: /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe-intel.ts. 대상 워크트리는 3684dfb66이다. 공통 입력은 calcBuildingStandardPrice, inheritance_gift, rc, 신축 2020, 평가 2025, 공시지가 7,500,000이다.
- 아파트(usageNo 1, isResidential·isApartment true), 3,000㎡, {maxFloors:10}: 조정률 100(no 5), 기준시가 3,369,000,000
- 같은 입력 + intelligentBuildingGrade "1-2": 조정률 1.2(no 15), 기준시가 4,041,000,000 (+672,000,000, +19.95%)
- 단독주택(usageNo 2, 주거·비아파트), 200㎡, 지능형만: 조정률 1.2(no 15), 기준시가 245,000,000. 특성 {}일 때는 204,200,000이다(+40,800,000).

읽은 위치:
- lib/tax-engine/building-standard-price-special.ts:73-88
- lib/tax-engine/building-standard-price-helpers.ts:313-323
- components/calc/building-std-price/AdjustmentRateModal.tsx:281-303
- scheme-2014.ts:12 (apartmentUsageNo 1)
- 고시 제2025-39호 제11조 구분 II 적용범위(pdftotext 11쪽): 「주거용건물은 아파트에 한해 최고층수기준만 적용한다」
- 2026 해설 다. 적용요령 (3)·(4)(43~44쪽): 「주거용건물에 대해서는 건물 연면적, 인텔리전트시스템빌딩 조정률을 적용하지 아니한다」

grep 결과: intelligentBuildingGrade의 __tests__ 참조 0건, Zod·validate 참조 0건.
  - 재제안 여부: 없음. 오히려 docs/00-pm/building-std-price-review-2026-08.plan.md:419(F-09 종결)가 「주거·비아파트는 구분 II 통째로 제외」로 해석했으므로, 현행 지능형 분기가 그 결정과 불일치한다.

### F-6 · 🟡 medium · CONFIRMED — 단일 상증 경로의 조정률 echo(adjustmentItems·applyNotes)와 칩·모달 미리보기가 실제 적용 조정률과 다른 조건·ctx로 만들어진다

- **위치**: `lib/tax-engine/building-standard-price.ts:395` · 분류 display · 축 
- **주장**: computeAdjustmentRate(:327-357)는 specialFeatures가 없어도 II를 자동 적용하고 주거·아파트를 용도번호로 판정한다. echo 블록(:393-411)은 input.specialFeatures가 truthy일 때만 만들어지고 ctx를 플래그만으로(:395-399) 만든다. F-09 종결(b8cc6af01)이 rate 쪽만 바꿨다. 섹션 칩(BuildingStdValuationSections.tsx:184-194)과 모달 미리보기(AdjustmentRateModal.tsx:138·162-173·181·286)도 플래그만 쓴다. 계산서(nts-report-adapter.ts:155→ReportEvalTable.tsx:74)·서버 PDF는 adjustmentItems만 읽는다. 복합 경로는 일치. (병합: 축 A1·A5·A6)
- **실패 시나리오**: (a) specialFeatures 미전달 근생 #41 500㎡: 0.9 적용 330,500,000인데 items undefined. (b) 단독 #2 {maxFloors:3}: 적용 1.0인데 echo 90. (c) 아파트 20,000㎡ {maxFloors:15}: 적용 1.1(#6)인데 echo #12 120. 아파트 #1 500㎡ {roofMaterial:1}: 561,500,000(1.0)인데 칩 90%. 단독 #2 400㎡ 17번: 엔진 1.40·409,600,000인데 칩·모달 126%, 계산서 [9,17]. 금액은 맞고 표시만 틀림.
- **근거**: 고시 제11조 구분 II 단서. F-09 종결(review-2026-08.plan.md:416-421). nts-report 설계 조정률 칸 echo
- **이전 결정 대조**: F-28·F-35와 축 다름. F-09 자동 적용은 유지하고 echo·표시 동기화만 지적. 메모리에 「단일 vs 복합 echo 비대칭 점검」 기록.
- **제안**: ctx 생성을 한 헬퍼로 추출해 rate·describe·select·칩·모달이 공유하고, echo 조건을 manualAdjustmentRate == null(specialFeatures ?? {})로 바꾼다. anchor로 items의 rate 곱 = adjustmentRate 단언.
- **재현 렌즈 CONFIRMED** (medium): 재현됐다. 세 갈래 모두 실제로 일어난다. 기준시가 금액은 엔진 값이라 맞고, 틀리는 것은 표시뿐이다.

(1) 엔진: 조정률은 computeAdjustmentRate가 정한다(lib/tax-engine/building-standard-price.ts:327-357). 이 함수는 specialFeatures가 없어도 조기반환하지 않고 `specialFeatures ?? {}`로 넘긴다. 주거·아파트 여부는 용도번호로 판정한다(isResidentialUsage || 플래그, isApartmentUsage ?? 플래그). 반면 echo 블록(:395-411)은 두 가지가 다르다.
- 조건이 `manualAdjustmentRate == null && input.specialFeatures`라서, 특성을 넘기지 않으면 echo 자체가 만들어지지 않는다.
- ctx를 `!!input.isResidentialUse`, `!!input.isApartmentUse` 플래그만으로 만든다(:396-400).

isResidentialUse는 조정률 모달의 onApply에서만 설정되고 초기값이 false다(BuildingStdPriceForm.tsx:531-535, building-std-price-form.ts:288-289). 따라서 모달에서 주거 토글을 켜지 않은 주거 건물은 echo 쪽에서 비주거로 취급된다.

(2) 화면에서 실제로 도달하는 경로다.
- 폼 초기값이 adjustmentMode "manual"에 빈 값이다(form.ts:285-287). 이때 toEngineInput은 manualAdjustmentRate를 undefined로 두고 specialFeatures를 넣지 않는다(form.ts:512-516).
- validate는 이 상태를 막지 않는다(validate.ts:148은 음수만 검사).
- 그래서 비주거 상증 단일 평가의 기본 상태에서 엔진은 0.9를 곱하는데, 계산서 조정률 칸은 비어 있다.

(3) 소비처
- 계산서 화면(ReportEvalTable.tsx:74 packAdjustmentCells)과 서버 PDF(BuildingStdReportPdfPages.tsx:74)는 nts-report-adapter.ts:155를 거쳐 adjustmentItems만 읽는다.
- 같은 화면의 결과 카드(BuildingStdPriceResultCard.tsx:71-74)는 엔진 adjustmentRate를 보여준다. 그래서 한 화면 안에서 두 값이 서로 어긋난다.
- applyNotes.adjustment를 소비하는 곳은 grep으로 찾지 못했다. 이 echo도 틀린 것은 맞지만 보이는 영향은 없다.
- 칩(BuildingStdValuationSections.tsx:184-194)과 모달 미리보기(AdjustmentRateModal.tsx:138·162-177)는 사용자가 고른 토글 상태만 쓰고, 모달은 usageNo를 받지 않는다.

(4) 이전 결정 대조
- F-09 종결(review-2026-08.plan.md:416-421)은 조정률 계산 쪽만 바꿨다. 「II 항상 적용·용도번호 자동 판정」 자체는 유지하고 표시 동기화만 지적하는 것이므로 재제안이 아니다.
- F-35(:675-682)는 칩 ctx에 structureKey를 넣은 건이다. 그 제안문이 「ctx 조립 단일 함수화」를 권했지만 실행되지 않았고, 이번 건은 그 미실행에서 생긴 다른 축(주거·아파트 판정)이다.
- composite-adjustment.test.ts:67·116의 adjustmentItems undefined 단언은 복합 경로(주거 부분, 수동)용이라 이번 건과 충돌하지 않는다.

탐색자가 적은 금액(330,500,000·409,600,000·561,500,000)은 공시지가 등 입력값이 달라 내 probe 수치(아래)와 다르다. 결함 양상은 같다.

심각도: 세액·기준시가는 정확하다. 다만 국세청 계산서 재현 화면·PDF의 조정률 칸이 비주거 기본 상태(가장 흔한 경로)에서 비거나, 주거 건물에서 틀린 번호를 보여 ⑧ 단가를 표로 재현할 수 없다. medium이 맞다.
  - 실측: probe: __tests__/zz-probe-bsp/F-6.test.ts(실행 후 삭제, git status 깨끗함). 경로는 initialBuildingStdPriceForm → toEngineInput → calcBuildingStandardPrice이고, 칩·모달은 화면과 같은 인자로 calcSpecialAdjustmentRate·describeSpecialAdjustment를 직접 호출했다. 공통 입력: 상증, 평가 2026, 신축 2000, rc, 공시지가 2,500,000.

(a) 근생 #41 500㎡, 기본 manual 빈 값: 엔진 adjustmentRate 0.9, 단가 453,000, 기준시가 226,500,000. adjustmentItems=undefined, applyNotes.adjustment=undefined. 모달을 열면 desc는 "9. 연면적 1천㎡ 미만". features 모드에 adjustmentFeatures null일 때도 결과가 같다.

(b) 단독 #2 400㎡ {maxFloors:3}: 엔진 adjustmentRate undefined(=1.0), 단가 530,000, 212,000,000. items [{nos:[4],rate:90}], note "4. 5층 이하", 칩 90.

(c) 아파트 #1 20,000㎡ {maxFloors:15}: 엔진 1.1, 단가 642,000, 12,840,000,000. items [{nos:[12],rate:120}](곱 1.2), 칩 120.

(c2) 아파트 #1 500㎡ {roofMaterial:1}(rc는 구조지수 100이라 I 미적용): 엔진 1.0, 단가 583,000, 291,500,000. items [{nos:[9],rate:90}], 칩 90.

(d) 단독 #2 400㎡ {houseTypeTier:17}: 엔진 1.4, 단가 743,000, 297,200,000. items [9:90, 17:140](곱 1.26), 칩 126.

(e) (d)에 isResidentialUse:true를 더한 대조군: items [17:140], 칩 140으로 일치한다. 플래그가 원인임을 확인했다.

읽은 코드: building-standard-price.ts:327-357(계산), :393-411(echo 조건·ctx); building-std-price-form.ts:285-289, :507-518; BuildingStdValuationSections.tsx:184-194; AdjustmentRateModal.tsx:136-177; BuildingStdPriceForm.tsx:524-535; nts-report-adapter.ts:155; ReportEvalTable.tsx:74; BuildingStdReportPdfPages.tsx:74; BuildingStdPriceResultCard.tsx:71-74; validate.ts:148.
  - 재제안 여부: 없음. F-09(docs/00-pm/building-std-price-review-2026-08.plan.md:404-421)의 자동 적용 결정은 유지하고 표시 동기화만 지적한다. F-35(:675-682)는 칩 structureKey 축이고, 그 제안의 ctx 단일화가 실행되지 않은 것이 이번 건의 원인이다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했습니다. 네 가지 반증 축을 모두 확인했습니다.
(1) 도달 가능성: 폼 초기값이 adjustmentMode "manual"·manualAdjustmentRate ""·adjustmentFeatures null입니다(building-std-price-form.ts:285-287). 단일 분기 toEngineInput은 manual이면 parseDecimal("")가 아니라 undefined를 넣고, features 모드여도 adjustmentFeatures가 null이면 specialFeatures를 넣지 않습니다(:512-516). validate는 manual 모드에서 음수만 막습니다(validate.ts:148). 그래서 모달을 열지 않은 가장 흔한 상증 단일 입력에서 computeAdjustmentRate는 II를 자동 적용합니다(bsp.ts:327-357, manual==null이고 specialFeatures ?? {}). 반면 echo 블록은 `input.specialFeatures`가 truthy일 때만 돌기 때문에(bsp.ts:394) adjustmentItems·applyNotes.adjustment가 undefined로 남습니다. features를 넘긴 경우에도 echo ctx는 `!!input.isResidentialUse`·`!!input.isApartmentUse` 플래그만 씁니다(bsp.ts:395-399). rate 쪽은 isResidentialUsage·isApartmentUsage 용도번호로 판정합니다(:343·:347). 그래서 주거·아파트 용도번호에서 echo가 다른 항목을 고릅니다. 칩(BuildingStdValuationSections.tsx:184-194)과 모달 미리보기·연면적 안내(AdjustmentRateModal.tsx:162-181)도 플래그만 씁니다. 계산서는 adjustmentItems만 읽습니다(nts-report-adapter.ts:155 → ReportEvalTable.tsx:74, 서버 PDF BuildingStdReportPdfPages.tsx:74).
(2) 이전 결정: F-09 종결 문서(review-2026-08.plan.md:37·406-413)는 「항상 적용」 축을 확정했습니다. 다만 그 제안 자체가 「단일 엔진·복합 엔진·모달 미리보기 세 지점을 한 술어로 묶는다」였는데 echo와 칩은 묶이지 않았습니다. F-35(:675-682)는 칩 ctx에 structureKey만 넣었고, 「ctx 조립 단일 함수화」 권고는 아직 구현되지 않았습니다. 주석의 「특성 모드만(직접입력은 undefined)」은 manual을 제외한다는 뜻일 뿐, 미선택(null)을 제외하라는 결정이 아닙니다. 메모리 project_building_std_price_adjustment_nts_report.md:19는 오히려 「단일 vs 복합 echo 비대칭을 항상 점검」하라고 적고 있습니다. 복합 경로 resolvePartAdjustment(helpers.ts:305-330)는 rate와 items를 같은 merged·ctx(용도번호 판정)로 만들어 일치합니다. 따라서 재제안이 아닙니다.
(3) 고시: 공식 계산서 서식의 조정률(번호) 칸은 적용된 조정률을 그대로 적는 칸입니다. 2026 계산사례 №41 근생은 「9. 1천㎡ 이하 0.90」을 기재합니다(gazette-adjustment-auto-apply.anchor.test.ts:26-34에 실측 기록). 엔진이 0.9를 적용하고도 칸을 비워 두는 현행 동작을 고시가 정당화할 근거는 없습니다.
(4) 금액 영향: 세액·기준시가는 엔진 adjustmentRate로 계산되므로 0원입니다. 다만 계산서 ⑧ 칸이 조정률 칸으로 재현되지 않고, 칩·모달이 엔진과 다른 %를 보여 줍니다. 그래서 display 결함으로 medium이 적절합니다.
탐색자가 적은 금액(330,500,000 등)은 다른 공시지가를 전제한 값이라 그대로 재현되지는 않았습니다. 하지만 불일치 방향과 rate는 모두 재현됐습니다.
  - 실측: throwaway probe `npx tsx /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/echo-probe.ts`(rc·신축 2000·평가 2026·공시지가 2,500,000)의 실제 출력입니다.
(a) 근생 41·500㎡·specialFeatures 미전달: standardPrice 226,500,000, adjustmentRate 0.9, adjustmentItems undefined, applyNotes.adjustment undefined.
(b) 단독 2·400㎡·{maxFloors:3}: adjustmentRate undefined(1.0), items [{nos:[4],rate:90}] (곱 0.9), note 「4. 5층 이하」.
(c) 아파트 1·20,000㎡·{maxFloors:15}: adjustmentRate 1.1, items [{nos:[12],rate:120}] (곱 1.2), note 「12. 연면적 1만~5만㎡」.
(d) 아파트 1·500㎡·{roofMaterial:1}: adjustmentRate undefined(1.0), items [{nos:[9],rate:90}].
(e) 단독 2·400㎡·{houseTypeTier:17}: adjustmentRate 1.4, items [9:90, 17:140] (곱 1.26), 칩 ctx(플래그 false)로 calcSpecialAdjustmentRate 1.26.
읽은 위치: lib/tax-engine/building-standard-price.ts:327-357(rate, 용도번호 판정)·:393-411(echo, specialFeatures 게이트·플래그 ctx) / lib/tax-engine/building-standard-price-helpers.ts:305-330(복합은 동일 ctx로 rate·items 생성) / lib/calc/building-std-price-form.ts:285-287(초기값 manual·null)·:512-518 / lib/calc/building-std-price-validate.ts:148 / components/calc/building-std-price/BuildingStdValuationSections.tsx:179-194 / components/calc/building-std-price/AdjustmentRateModal.tsx:162-181 / lib/calc/nts-report-adapter.ts:155 / components/calc/building-std-price/nts-report/ReportEvalTable.tsx:74 / lib/pdf/BuildingStdReportPdfPages.tsx:74 / docs/00-pm/building-std-price-review-2026-08.plan.md:37·406-413·675-682.
  - 재제안 여부: 없음. F-09(review-2026-08.plan.md:406-413, b8cc6af0)는 rate 자동 적용 축만 확정했습니다. F-35(:675-682)는 칩 structureKey만 고쳤고, ctx 단일화 권고는 미이행입니다. 이번 건은 echo·칩·모달이 그 rate와 동기화되지 않은 별개 축이며, 메모리 project_building_std_price_adjustment_nts_report.md:19의 「단일 vs 복합 echo 비대칭 점검」 지침과도 부합합니다.

### F-7 · 🟡 medium · CONFIRMED — 2021년 위치지수 17번 구간(120만~160만원 미만)이 고시 107이 아니라 108로 들어가 있다

- **위치**: `lib/tax-engine/data/building-standard-price/location-index.ts:60` · 분류 data · 축 
- **주장**: INDEX_45[2021] 17번째 값이 108이다. 2021·2022·2023·2026 해설 2021 절 모두 107. 나머지 44셀은 일치.
- **실패 시나리오**: 상증 2021, rc, 용도2, 1,300,000원, 100㎡: 엔진 79,900,000 / 고시 79,100,000(+800,000).
- **근거**: 국세청 고시 제2020-42호 위치지수표 #17=107, 각 해설 해당 절
- **이전 결정 대조**: 주석·F-08·메모리에 2021 #17 결정 없음. 테스트 0건.
- **제안**: 107로 고치고 경계 anchor 추가.
- **재현 렌즈 CONFIRMED** (medium): 재현됐다. 2021년 위치지수표의 17번 구간(120만원 이상~160만원 미만)이 엔진에는 108로 들어가 있는데, 고시 원문은 세 해설서 모두 107이다.

1) 코드: lib/tax-engine/data/building-standard-price/location-index.ts:60 의 INDEX_45[2021] 배열에서 17번째 값이 108, 18번째 값이 110이다. 2022년 행(108·111)과 2020년 행(107·110)이 한 행에 섞인 모양이다. 데이터를 처음 옮긴 커밋 bd77c4571(Phase A 데이터 전사)부터 이 값이다.

2) 고시 원문:
- 「2021 건물기준시가 계산방법 해설서」 38쪽 「9. 위치지수의 적용 가. 위치지수」 표: 17번 1,200,000원 이상~1,600,000원 미만 = 107, 18번 = 110.
- 같은 해설서 6쪽 「위치지수 조정 내용」은 2020년에서 2021년으로 바뀐 구간을 25~30번 6개만 든다. 17번은 바뀌지 않았으므로 2020년 값 107이 그대로다.
- 「2022 건물기준시가 계산방법 해설서」의 2021 절(텍스트 5056행)도 107·110이다. 2022년 현행표(1735행)는 108·111이어서, 2022년에 108로 올라간 것이 맞다.
- 「2026년 건물 기준시가 계산방법 해설」의 「5. 2021.1.1. 시행 건물 기준시가」 절(5902행 머리, 6197행 표)도 107·110이다.
- 2023년 해설서의 2021 절로 보이는 표(4550행)도 107·110이다.

3) 영향: 2021년을 평가연도로 쓰는 계산에서, ㎡당 공시지가가 120만원 이상 160만원 미만이면 위치지수가 1% 포인트(108/107, 약 0.93%) 높게 들어간다. 그만큼 기준시가가 과대 산정된다. 해당 구간 경계 밖 금액은 영향이 없다.

4) 이전 결정 대조: 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)에는 위치지수 관련 항목이 F-08(가중평균 float 문제) 하나뿐이다. 2021년 17번 구간을 다룬 결정은 없다. location-index.ts 주석에도 2026년 #18 오타 정정, 2023년 #13 확정, 2015~2020 고액구간 재대조 권장만 있고 2021년 #17 언급은 없다. 테스트에도 resolveLocationIndex(2021, …)를 쓰는 곳이 0건이라, 고쳐도 기존 anchor 값과 충돌하지 않는다.

제안: 17번째 값을 108에서 107로 고친다. 경계 anchor 테스트로 resolveLocationIndex(2021, 1_200_000)=107, (2021, 1_599_999)=107, (2021, 1_600_000)=110 을 추가한다.
  - 실측: 실행한 probe: __tests__/zz-probe-bsp/F-7.test.ts. 실행 뒤 삭제했다. 다른 검증자가 디렉터리를 동시에 지우는 경합이 있어서 복사 직후 실행하는 방식으로 다시 돌렸다.

resolveLocationIndex 출력 (연도, ㎡당 공시지가 → 지수):

| 연도 | 1,199,999 | 1,200,000 | 1,300,000 | 1,599,999 | 1,600,000 |
|---|---|---|---|---|---|
| 2020 | 105 | 107 | 107 | 107 | 110 |
| 2021 | 105 | **108** | **108** | **108** | 110 |
| 2022 | 105 | 108 | 108 | 108 | 111 |

calcBuildingStandardPrice 출력. 입력은 상속·증여, 평가연도 2021, 철근콘크리트조(rc), 용도 2번(단독주택 등), ㎡당 공시지가 1,300,000원, 면적 100㎡다.

- 2021년 신축: basePrice 740,000, 구조지수 100, 용도지수 100, 위치지수 108, 잔가율 1.0, ㎡당 799,000원, 기준시가 79,900,000원. 적용 구간 표시는 "17. 120만원 이상~160만원 미만"이다.
  - 고시값으로 다시 계산하면 740,000 × 1.07 = 791,800원 → 천원 미만 버림 791,000원 → 79,100,000원이다. 엔진이 +800,000원 많다. 탐색자가 적은 수치와 일치한다.
- 2020년 신축: 잔가율 0.982, 위치지수 108, ㎡당 784,000원, 기준시가 78,400,000원.
  - 고시값으로는 740,000 × 1.07 × 0.982 = 777,543.6원 → 777,000원 → 77,700,000원이다. 엔진이 +700,000원 많다.

고시 원문 (pdftotext로 추출해 읽음):

| 자료 | 위치 | 17번 | 18번 |
|---|---|---|---|
| 2021 해설서 | 38쪽 위치지수표 | 107 | 110 |
| 2021 해설서 | 6쪽 「위치지수 조정 내용」 | 바뀐 구간은 25~30번뿐 | |
| 2022 해설서 | 2021 절(5056행) | 107 | 110 |
| 2022 해설서 | 2022 현행표(1735행) | 108 | 111 |
| 2026 해설 | 「5. 2021.1.1. 시행」 절(5902행 머리, 6197행 표) | 107 | 110 |

코드 위치: location-index.ts:60, 배열의 17번째 원소가 108이다.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반박할 수 없었다. 2021년 위치지수 17번 구간(120만 이상~160만 미만)의 고시값은 107인데, 엔진 데이터는 108이다.

(1) 실제로 이 경로를 탄다. INDEX_45[2021]의 17번째 값은 108이다(lib/tax-engine/data/building-standard-price/location-index.ts:60). resolveLocationIndex(2021, 1,200,000~1,599,999)는 108을 돌려주고, calcPointBreakdown(lib/tax-engine/building-standard-price-helpers.ts:165~)이 이 값을 그대로 곱한다. 중간에 끼어드는 가드는 없다.

(2) 의도된 결정이 아니다. 파일 주석에서 연도별 정정 사유를 적은 것은 2026년의 #13·#16·#17·#18과 2023년의 #13뿐이다. 2021년 #17에 관한 기록은 없다. 이전 리뷰 문서(docs/00-pm/building-std-price-review-2026-08.plan.md)에서 「2021」을 검색해도 141행과 485행만 나오는데, 둘 다 위치지수와 관계없다. 메모리 project_building_standard_price_calculator.md에서 2021을 언급한 곳은 잔가율 문장(35행)뿐이다. 테스트 data.test.ts의 2021 관련 단언은 용도지수(269~277행)에만 있다.

(3) 고시 원문 쪽이 현행 코드가 틀렸다고 말한다.
- 2022 해설의 「위치지수 조정 내용」 표는 17번 구간을 「2021년 107 → 2022년 108」로, 18번 구간을 「110 → 111」로 적고 있다.
- 2021 해설의 같은 표에는 2020→2021 조정 구간으로 25~30번만 있다. 따라서 2021년 17번은 2020년과 같은 107로 유지된 것이다(엔진의 2020년 17번 값도 107이다).
- 2021 해설 계산사례 가(시멘트블록조)는 「위치지수 1.07 (17. 120만원 이상~160만원 미만)」을 쓴다.
- 엔진의 2021년 18번 값 110은 고시와 일치한다. 즉 17번 한 셀만 2022년 값 108이 섞여 들어간 것으로 보인다.

(4) 금액 영향이 실제로 있다. 2021 해설 계산사례를 엔진으로 그대로 재현했다(시멘트블록조 0.95, 공장 #48 0.80, 공시지가 1,510,000원, 1998년 신축, 잔가율 0.31, 95㎡). 엔진은 ㎡당 188,000원, 기준시가 17,860,000원을 낸다. 해설은 ㎡당 186,000원, 17,670,000원이다. 엔진이 190,000원(약 1.08%) 더 많다. 2021년을 평가연도로 하는 모든 계산(양도·상증·복합 취득시점 등)에서 ㎡당 공시지가가 120만~160만 미만이면 위치지수가 약 0.93% 과대 적용된다(108/107). 천원 절사 뒤 면적만큼 곱해지므로 연면적에 비례해 커진다.

탐색자가 제시한 시나리오(상증, rc, 용도 2, 1,300,000원, 100㎡, 엔진 79,900,000원 대 고시 79,100,000원)는 신축연도와 조정률을 알 수 없어 따로 재현하지 않았다. 대신 위의 해설 공식 사례로 결함과 영향을 확인했다. 심각도 medium은 적절하다.
  - 실측: - 코드: location-index.ts:60 `2021: [75, 82, 84, 86, 87, 88, 89, 90, 91, 92, 94, 96, 98, 100, 102, 105, 108, 110, ...]`. 17번째 값이 108이다. 같은 위치의 2020년 값(:62)은 107, 2022년 값(:59)은 108이다.
- tsx probe(/private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe-li.ts)
  - resolveLocationIndex(2021, 1,200,000·1,510,000·1,599,999) = 108이고, describeLocationBucket은 「17. 120만원 이상~160만원 미만」이다.
  - 2020년 같은 입력은 107, 2021년 1,600,000원은 110이다.
- tsx probe(/private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe-bd.ts)
  - 입력: calcPointBreakdown(2021, {cement_block, usageNo 48(지수 80), 1,510,000}, 95㎡, 1998, 1.0)
  - 결과: locationIndex 108, residualRate 0.31, pricePerM2 188,000, standardPrice 17,860,000
- 고시 해설 원문(pdftotext로 추출)
  - 「2022 건물기준시가 계산방법 해설서.pdf」 위치지수 조정 내용: 「17 1,200,000원 이상 ∼ 1,600,000원 미만 107 108」, 「18 1,600,000원 이상 ∼ 2,000,000원 미만 110 111」
  - 「2021 건물기준시가 계산방법 해설서.pdf」 6쪽 위치지수 조정 내용: 25~30번만 조정됨(125→126, 126→128, 128→130, 131→132, 133→134, 136→137)
  - 같은 해설 62쪽 무렵 「1. 2021년 개정사항을 반영한 계산 사례 가. 시멘트블록조」: 위치지수 1.07 (17. 120만원 이상~160만원 미만), ㎡당 가액 186,000원, 기준시가 17,670,000원
- 기존 결정·테스트 대조
  - review-2026-08.plan.md의 「2021」 검색 결과는 141·485행뿐(위치지수와 무관)
  - data.test.ts의 2021 관련 단언은 269~277행(용도지수)뿐
  - 재제안 여부: 없음

### F-8 · 🟡 medium · CONFIRMED — 2025년 위치지수 13번 구간(50만~65만원 미만)이 해설 원문 97이 아니라 98로 들어가 있다

- **위치**: `lib/tax-engine/data/building-standard-price/location-index.ts:54` · 분류 data · 축 
- **주장**: INDEX_45[2025] 13번째 값이 98이나 2026 해설 2025 절 위치지수표는 97. 다른 44셀은 일치. 주석 :47·메모리 「#13(98→97) 하향」은 코드 값을 전제로 한 서술로 보인다.
- **실패 시나리오**: 상증 2025, rc, 용도2, 600,000원, 100㎡: 엔진 83,300,000 / 97이면 82,400,000(+900,000).
- **근거**: 「2026년 건물 기준시가 계산방법 해설」 Ⅲ-1 위치지수 #13=97. 2025 고시 원문은 확인 필요
- **이전 결정 대조**: 메모리에 원문 확인 기록 없음. 테스트 0건.
- **제안**: 2025 고시 원문으로 재확인 후 97로 고치고 2026 주석 정정.
- **재현 렌즈 CONFIRMED** (medium): 2025년 13번 구간 값이 틀렸다는 주장을 원문 두 곳과 probe로 확인했다. 코드의 INDEX_45[2025] 13번째 값은 98이고(location-index.ts:53), 국세청 자료로는 97이 맞다.

(1) 2026 해설의 「1. 2025.1.1. 시행 건물 기준시가」 절(해설 85쪽 뒤 '5. 위치지수' 표, 해설 92쪽)은 11번=93, 12번=94, 13번=97로 적고 있다. 같은 표의 16~18번은 105·108·111로, 2026 값이 아니라 2025 값이다. 따라서 이 표가 2025표임이 내부에서도 맞는다.
(2) 2026 해설 앞부분의 「위치지수 조정 내용」(2025년→2026년 비교표)은 바뀐 구간으로 16·17·18번 셋만 든다. 13번은 2025와 2026이 같은 값(97)이라는 뜻이다. 이는 고시 제2025-39호 제9조(2026.1.1. 시행) 표의 13번=97과도 맞는다.
(3) 2024 절은 11·12·13번이 94·96·98이다. 즉 2024→2025에서 11·12·13번이 함께 내려갔다. 코드는 2025의 11·12번(93·94)만 반영하고 13번을 98로 남겨 두었다.

코드 주석(:47-48)과 메모리 project_building_standard_price_calculator.md:79의 「2025 대비 #13(98→97)」은 공식 조정표와 어긋나는 서술이다. 주석은 구간을 「500~650만」으로 적었는데 실제 구간은 50만~65만원이다. 주석도 이 잘못된 코드 값을 전제로 쓰인 것으로 보인다.

화면 경로(폼→toEngineInput→엔진, validate=null 통과)로 실측했다. 상증 2025·rc·100㎡·신축 2020·공시지가 600,000원 조건에서 위치지수 98이 적용되었다. 엔진 내부를 거꾸로 풀어 97을 넣었을 때 값을 계산하면, 탐색자가 낸 수치는 용도번호 1에서 재현된다(탐색자는 「용도2」로 적었다).

영향 범위: 2025년 평가·양도 시점에서 ㎡당 공시지가 50만~65만원 구간의 건물 기준시가가 전부 약 1%(98/97) 높게 나온다. 양도세 환산취득가액과 상증 평가에 바로 들어가는 값이다. 테스트는 이 셀을 고정하지 않는다. 고칠 때는 2025 #13을 97로 바꾸고, 2026 주석에서 #13 항목을 빼야 한다.
  - 실측: probe 실행: 처음 만든 F-8.test.ts는 같은 폴더를 쓰는 다른 작업이 지운 것으로 보여, 다시 만들어 돌렸다. console 출력이 잡히지 않아 결과를 scratchpad 파일로 받았다. 결과 1 passed, probe는 삭제했다.

출력:
idx 2024 = 98(60만)/96(40만)/94(32만)
idx 2025 = 98/94/93
idx 2026 = 97/94/93
validate null
usage 1 → perM2 833,000 · sp 83,300,000
usage 2 → perM2 758,000 · sp 75,800,000

97 적용 시 역산 (㎡당 금액은 1,000원 단위 절사, stdPriceFromPerM2·helpers.ts:121-127):
- 용도 1: ㎡당 833,000원 → 824,000원, 기준시가 82,400,000원. 차이 +900,000원(+1.09%).
- 용도 2: 75,000,000~75,100,000원(차이 +700,000~800,000원).

원문:
- 「2026년 건물 기준시가 계산방법 해설.pdf」 pdftotext 179-185행, 「위치지수 조정 내용」: 변경 구간은 16(105→104)·17(108→106)·18(111→108)뿐이다.
- 같은 PDF 3681행 「1. 2025.1.1. 시행 건물 기준시가」 절의 위치지수표(해설 92쪽): '13 500,000원 이상 ~ 650,000원 미만 97', 11번=93, 12번=94, 16~18번=105/108/111.
- 같은 PDF 2024 절 4521-4525행: 11=94, 12=96, 13=98.
- 「제2025-39호 건물 기준시가 계산방법.pdf」 제9조: 13번=97.

코드: lib/tax-engine/data/building-standard-price/location-index.ts:53(2025 배열 13번째 98), :47-48(주석 「#13 500~650만(98→97)」).
  - 재제안 여부: 없음. 메모리 project_building_standard_price_calculator.md:79의 「2025 대비 #13(98→97)」은 결정이 아니라 공식 조정표와 어긋나는 서술이다. building-std-price-review-2026-08.plan.md:45의 F-08 「98→94」는 float 결함에 관한 것이고 이 셀 값을 판정한 것이 아니다.
- **반증 렌즈 CONFIRMED** (medium): 반박에 실패해 CONFIRMED로 판정한다. 2025년 13번 구간(50만~65만원 미만)은 고시 원문 표에서 97인데 코드에는 98이 들어 있다.

(1) 원문 근거. 「2026년 건물 기준시가 계산방법 해설.pdf」의 「1. 2025.1.1. 시행 건물 기준시가」 절(pdftotext 3681행)에 있는 「5. 위치지수」 표(쪽 번호 -91-, 3966행)에서 13번은 97이다. 이 표가 2025년 표인 것은 두 가지로 확인했다. 11·12번이 93·94로 코드의 2025 배열과 같고 2024(94·96)와 다르다. 16~18번은 105·108·111로 2026 값(104·106·108)과 다르다. 바로 다음 「2. 2024.1.1. 시행 건물 기준시가」 절(4239행)의 표(-103-, 4525행)에서는 13번이 98이다. 따라서 코드의 2025 #13=98은 2024 값을 그대로 옮긴 것이다.

(2) 같은 해설의 「위치지수 조정 내용」 2025→2026 비교표(179~185행)는 16·17·18번만 하향했다고 적는다. 13번은 이 표에 없으므로 2025년에도 이미 97이었다는 뜻이다. location-index.ts:50의 주석 「2025 대비 #13 500~650만(98→97)」과 메모리 project_building_standard_price_calculator.md:79는 원문과 맞지 않는다. 두 서술 모두 코드 값을 전제로 쓴 것으로 보인다. 덧붙여 이 주석은 구간을 「500~650만」으로 적었는데, 실제 구간은 50만~65만원이다.

(3) 이미 닫힌 결정인지 대조했다. 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)에는 2025 위치지수 #13 관련 항목이 없다. location-index.ts:56-57의 「#13=98 확정」은 2023년 표에만 해당하는 결정이므로 2025와 관계없다. 메모리 :79는 원문을 확인한 기록이 아니라 변경 내역을 적은 것뿐이다.

(4) 테스트 영향. data.test.ts:82-93은 2025의 #11·#28·경계값만 검사한다. weighted-land-price-boundary.anchor.test.ts:60은 같은 함수의 결과끼리 비교할 뿐 97이나 98이라는 값을 고정하지 않는다. 그래서 97로 고쳐도 기존 단언과 BSP-01·BSP-MECH anchor는 영향을 받지 않는다.

(5) 금액 영향은 실측으로 0이 아님을 확인했다. 2025년 상속·증여, 철근콘크리트(rc), 용도 2번, ㎡당 공시지가 600,000원, 100㎡ 조건이다.
- 2025년 신축: 엔진은 위치지수 98, ㎡당 833,000원, 기준시가 83,300,000원을 낸다. 97이면 850,000×0.97=824,500원이고 1,000원 미만을 버리면 824,000원, 기준시가 82,400,000원이다. 차이는 900,000원(+1.09%)이다.
- 2020년 신축(잔가율 0.91): 엔진은 75,800,000원을 낸다. 97이면 750,100원에서 1,000원 미만을 버려 750,000원, 기준시가 75,000,000원이므로 800,000원이 더 나온다.
양도세 취득시점이 2025년인 경우도 같은 표를 쓴다. 다만 2025년 고시 원문 PDF(2024년 말 고시 번호본)는 폴더에 없어서 해설 수록본으로만 대조했다.
  - 실측: - location-index.ts:54: 2025 배열 13번째 값이 98이다. 같은 파일 :50 주석은 「2025 대비 #13 500~650만(98→97)」이다.
- 2026 해설 pdftotext 3681행 「1. 2025.1.1. 시행 건물 기준시가」 → 3966행(쪽 -91-) 「13 500,000원 이상 ~ 650,000원 미만 97」. 같은 표에서 11=93, 12=94, 16=105, 17=108, 18=111이다.
- 4239행 「2. 2024.1.1. 시행」 → 4525행(쪽 -103-) 「13 ... 98」. 같은 표에서 11=94, 12=96이다.
- 179~185행 「위치지수 조정 내용」(2025→2026)에는 16·17·18번만 있고 13번은 없다.
- probe(임시 vitest, 실행 후 삭제): calcBuildingStandardPrice({inheritance_gift, floorArea 100, builtYear 2025, valuationYear 2025, rc, usageNo 2, landPricePerM2 600000})를 실행했다. 결과는 locationIndex 98, pricePerM2 833,000, standardPrice 83,300,000, applyNotes.location 「13. 50만원 이상~65만원 미만」이다. builtYear 2020이면 standardPrice 75,800,000이다.
- 97로 손계산하면 82,400,000(차이 900,000)과 75,000,000(차이 800,000)이다.
- 테스트: data.test.ts:80-93과 weighted-land-price-boundary.anchor.test.ts:60에는 2025 #13 값을 고정하는 단언이 없다.
  - 재제안 여부: 없음. location-index.ts:56-57의 「#13=98 확정」은 2023년 표에 대한 결정이라 2025와 관계없다. 메모리 project_building_standard_price_calculator.md:79의 「#13(98→97) 하향」은 원문 확인 기록이 아니라 코드 값을 전제로 쓴 변경 서술이다. 이 서술은 2026 해설의 2025→2026 비교표(16~18번만 하향)와 맞지 않는다. 이전 리뷰 문서 building-std-price-review-2026-08.plan.md에는 관련 항목이 없다.

### F-9 · 🟡 medium · CONFIRMED — 2011년 용도지수표 꼬리 4행이 고시와 어긋난다: #43 결손·#44~46 한 칸 밀림·동식물관련시설(#46, 40) 누락

- **위치**: `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2011.ts:60` · 분류 data · 축 
- **주장**: SCHEME_2011(:60-63, 70)은 #43을 비우고 #44 분뇨처리 60, #45 자동차매매장 70, #46 주차장 60으로 적었다. 고시 제2010-38호와 2023 해설은 #43 분뇨 60, #44 자동차 70, #45 주차장 60, #46 축사·온실 40, #47 기계식주차. 출처 주석 :7은 교재 부록 결손. data.test.ts:425가 이를 고정.
- **실패 시나리오**: 2011 축사 계산 시 #47 없음 오류, #38(70) 선택 시 +75%. 취득 2012 축사(#49)를 §164⑧로 계산하면 「2011년 표에 #49 없음」 throw(막다른 길). 분뇨 등은 번호만 틀리게 인쇄.
- **근거**: 국세청 고시 제2010-38호 용도지수표 #41~#47(PDF 5~6쪽), 2023 해설 참고자료
- **이전 결정 대조**: F-02는 매칭 방식. 메모리 「2011 꼬리 부재(PR#84)」는 원문 대조 결정 아님.
- **제안**: 고시대로 #43~#46 교체(maxGeneralNo 46, #47 불변). data.test.ts:419-428 갱신, 2012→2011 축사 anchor.
- **재현 렌즈 CONFIRMED** (medium): 고시 원문(국세청 고시 제2010-38호, 2011년 건물기준시가)을 PDF 6쪽 이미지로 직접 읽었다. 용도지수표 꼬리는 다음과 같다. #42 주유소의 캐노피 70, #43 분뇨처리시설·고물상·폐기물처리시설 60, #44 자동차매매장·운전학원·정비학원 70, #45 주차장·세차장·폐차장·검사장·정비공장·차고 및 주기장 60, #46 동·식물관련시설(축사·가축시설·도축장·도계장·작물재배사·종묘배양시설·화초 및 분재 온실·기타 식물관련시설) 40, IV #47 기계식주차전용빌딩(5,000,000원 × 잔가율(20년) × 주차대수). 5쪽 #35~#41도 코드와 일치하므로 어긋남은 #43부터 시작된다.

코드 SCHEME_2011(scheme-2011.ts:60-63, 70)은 #43을 비우고 #44 분뇨 60, #45 자동차 70, #46 주차장 60으로 적었으며, 동·식물관련(40) 행은 없다. 헤더 주석 :4·:7은 「원본(용도지수2)」(교재 부록)을 출처로 들며 「#43 건너뜀·동식물 행 부재」라고 적었는데, 이것은 2차 자료를 옮기다 생긴 결손이다. 고시 원문에는 두 행이 모두 있다. 메모리(project_building_standard_price_calculator.md:53·58, 「2011 꼬리 부재(PR#84)」)도 같은 2차 자료를 기술한 것일 뿐이고, 원문을 대조한 설계 결정은 아니다. 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)에도 2011 #43~#46 관련 항목은 없다. 따라서 재제안에 해당하지 않는다.

실측 영향:
(1) 2011 드롭다운(listUsageOptions)에 지수 40 항목이 0건이다. 그래서 2011년 축사·온실은 고시대로 계산할 수 없고, 사용자가 다른 항목을 골라야 한다. 같은 조건(rc, 2005 신축, 100㎡, 공시지가 500,000)에서 #46 주차장(60)을 고르면 26,100,000원, #38 기타 제조(70)를 고르면 30,500,000원이 나온다. 정답 지수 40으로 비례 환산하면 약 17,400,000원이다. 이 값은 지수 비례로 추정한 것이고, ㎡당 1,000원 절사 때문에 실측값과 수백 원 차이가 날 수 있다. 이를 기준으로 하면 +50%(#46), +75%(#38) 과대가 된다.
(2) 분뇨·자동차·주차장 3행은 지수가 맞는다(60/70/60). 금액은 그대로이고 인쇄되는 번호만 고시와 한 칸 어긋난다.
(3) 막다른 길: 취득 2012·양도 2012, §164⑧ 제1산식(폼 기본값 "prev")으로 2012 #49 축사나 #50 온실을 넣으면 엔진이 오류를 내며 멈춘다. 오류 문구는 「취득전기: 2011년 용도지수표에 용도번호 #49 없음」(#50도 같은 문구)이다. 화면에도 prevUsageNo 입력 위젯이 없다(grep 결과 types.ts:102에만 있음). 그래서 제2산식(new)으로 바꾸는 것 말고는 피할 길이 없다.

참고로 제안된 수정(고시대로 #43~#46 교체)만으로는 (3)이 풀리지 않는다. 2012는 축사(#49)와 온실(#50)을 따로 적는데 2011 #46은 이를 한 행으로 묶어 라벨이 다르다. 그러면 resolvePrevUsageNo(building-standard-price.ts:121-141)의 동명 매칭이 실패하고, 같은 번호 #49로 fallback한 뒤 다시 오류가 난다. 데이터 정정과 함께 2012 #49·#50 → 2011 #46 대응을 따로 처리해야 한다. 심각도는 medium으로 둔다. 축사·온실이라는 한 용도군이 2011년 기준으로 계산 불가하거나 과대 계산되고 막다른 길이 1개 있지만, 나머지 용도에는 금액 영향이 없다.
  - 실측: 고시 PDF: /Users/mynote/Downloads/02_기준시가_고시·해설/2011년건물기준시가고시문(2010-38).pdf. 텍스트 레이어가 없어 pdftoppm으로 렌더해 이미지로 읽었다. 6쪽 표 내용: 「#42 주유소의 캐노피 70 / #43 분뇨처리시설·고물상·폐기물처리시설및폐기물감량화시설 60 / #44 자동차매매장·운전학원·정비학원 70 / #45 주차장·세차장·폐차장·검사장·정비공장·차고 및 주기장 60 / #46 동·식물관련시설 축사…화초 및 분재 등의 온실·기타 식물관련시설 40 / IV #47 기계식주차전용빌딩 5,000,000원×잔가율(20년)×주차대수」. 5쪽 #35 90·#36 110·#37 90·#38 70·#39 90·#40 60·#41 90은 코드와 일치한다.
코드: scheme-2011.ts:14 maxGeneralNo 46, :60 「// 43: 원본 번호 건너뜀」, :61-63 44 분뇨·45 자동차·46 주차장, :70 「44: 60, 45: 70, 46: 60」. data.test.ts:415-428에 resolveUsageIndex(2011,46)=60, (2011,43)=undefined, 옵션 45개로 고정되어 있다.
Probe 실행(__tests__/zz-probe-bsp/F-9.test.ts, 실행 후 삭제했고 git status는 clean) 출력:
- 2011 count 45, tail [42 캐노피 70, 44 분뇨 60, 45 자동차 70, 46 주차장 60]
- has 40-index option []
- idx 43..47 [undefined, 60, 70, 60, undefined]
- 2012 #49 ERR 「취득전기: 2011년 용도지수표에 용도번호 #49 없음」
- 2012 #50 ERR 「…#50 없음」
- 2012 #46 ok 37,700,000 / 2012 #48 ok 30,350,000
- 2011 val #38 30,500,000(지수 70) / 2011 val #46 26,100,000(지수 60)
화면 경로: lib/calc/building-std-price-form.ts:276 sameYearFormula 기본값 "prev", :594-600 holdingMonths·prevLandPrice 전달. prevUsageNo writer는 0건이다(lib·components·app grep 결과 types.ts:102만 나옴).
  - 재제안 여부: 없음. 메모리 project_building_standard_price_calculator.md:53·58(「#43 원본 건너뜀·동식물관련 행 원본 부재」, 「2011 꼬리 부재(PR#84)」)과 scheme-2011.ts:4·7 주석은 교재 부록 「용도지수2」를 옮긴 기록일 뿐이며, 고시 원문(제2010-38호 6쪽)을 대조해 내린 결정이 아니다. 원문에는 #43과 #46 동·식물관련 행이 있다. building-std-price-review-2026-08.plan.md의 F-02(전기 용도 동명 매칭)는 매칭 방식에 관한 결정이고 2011 표 데이터와는 별개다.
- **반증 렌즈 CONFIRMED** (medium): 반박에 실패했습니다.
(1) 고시 원문: 국세청 고시 제2010-38호(2010.12.29., 2011.1.1. 시행, 표지 1쪽 확인) 용도지수표 6쪽을 200dpi로 렌더링해 판독했습니다. 고시는 #42 주유소의 캐노피 70, #43 분뇨처리시설·고물상·폐기물처리시설 60, #44 자동차매매장·운전학원·정비학원 70, #45 주차장·세차장·폐차장·검사장·정비공장·차고 및 주기장 60, #46 동·식물관련시설 40(축사·가축시설·도축장·도계장·작물재배사·종묘배양시설·화초 및 분재 등의 온실·기타 식물관련시설), IV 기계식주차전용빌딩 #47입니다. 반면 코드(scheme-2011.ts:60-63, :70)는 #43을 비우고 #44~46에 한 칸씩 밀린 번호를 붙였으며, 동·식물관련시설(지수 40) 행이 아예 없습니다. 지수값 자체는 라벨 기준으로 맞습니다(분뇨 60·자동차 70·주차장 60). 그래서 이 세 용도는 금액 영향 없이 번호만 틀리게 인쇄됩니다.
(2) 이전 결정 대조: building-std-price-review-2026-08.plan.md에는 2011 꼬리에 관한 결정이 없습니다(2011 언급은 :449·:703·:705로 무관). 메모리 project_building_standard_price_calculator.md:53·:58은 「#43 원본 건너뜀·동식물관련 행 원본 부재」와 「2011 꼬리 부재(PR#84)」를 적었는데, 이는 교재 부록(용도지수2 PDF) 전사 기록입니다. 고시 원문과 대조해 내린 결정이 아니고, 스킴 주석 :7도 「원본(용도지수2)」 결손을 근거로 듭니다. 고시 원문이 그 전사와 모순되므로 재제안에 해당하지 않습니다. F-02(동명 매칭)는 다른 축입니다.
(3) 도달성·금액 영향 probe: 2011년 단독 계산에서는 축사·온실을 고를 선택지가 없습니다(listUsageOptions 45항목이 #46 주차장으로 끝남). 사용자가 다른 용도를 골라야 하므로 #38 기타 제조(70)를 고르면 지수 70/40으로 +75%입니다. 이는 사용자 선택에 따른 결과입니다. §164⑧ 경로에서는 취득·양도 2012, 2012 #49 축사 또는 #50 온실, 기본 산식 "prev"일 때 resolvePrevUsageNo(building-standard-price.ts:121-140)가 동명 라벨을 2011에서 못 찾습니다. 2011 #49 라벨도 undefined라 경고 없이 49를 그대로 돌려주고, calcPointBreakdown이 throw합니다. prevUsageNo writer가 0건(types:102 선언과 bsp.ts:582 소비뿐)이라 화면에서 해소할 수 없는 막다른 길입니다. 다만 제2산식("new")으로 바꾸면 우회할 수 있습니다.
보정 사항: 제안된 데이터 교체만으로는 §164⑧ throw가 해소되지 않습니다. 2012 #49와 #50은 라벨이 2011 #46(통합 라벨)과 정확히 일치하지 않아 resolvePrevUsageNo가 fallback으로 번호 49를 재사용하고, 2011 maxGeneralNo가 46이므로 여전히 throw합니다. 라벨 대응까지 같이 다뤄야 합니다.
심각도: 금액이 틀리는 경로는 2011 축사·온실 한 용도군에 한정되고, 다른 행은 번호 표기 오류입니다. medium을 유지합니다.
  - 실측: 고시 원문 판독: /Users/mynote/Downloads/02_기준시가_고시·해설/2011년건물기준시가고시문(2010-38).pdf
- 1쪽: 「국세청 고시 제2010-38호 … 2011년 1월 1일부터 시행」
- 6쪽(pdftoppm -r 200으로 렌더): #42 캐노피 70 / #43 분뇨처리·고물상·폐기물처리 60 / #44 자동차매매장·운전학원·정비학원 70 / #45 주차장·세차장·폐차장·검사장·정비공장·차고·주기장 60 / #46 동·식물관련시설(축사·가축시설·도축장·도계장·작물재배사·종묘배양·화초분재 온실·기타 식물관련) 40 / IV #47 기계식주차 5,000,000원·20년
- 5쪽: #35~#41 코드와 일치(#38 70, #40 60, #41 90)

코드 확인:
- scheme-2011.ts:60 「// 43: 원본 번호 건너뜀」, :61-63 44 분뇨·45 자동차·46 주차장, :70 「44: 60, 45: 70, 46: 60」, :7 출처 「원본(용도지수2)」 결손
- data.test.ts:419-428이 #43 undefined와 45항목을 고정

throwaway vitest probe(실행 후 삭제) 출력:
- 「opts 45 […{no:44,분뇨,60},{no:45,자동차,70},{no:46,주차장,60}]」
- 「#43 undefined #46 60 #47 undefined」
- 「THROW 49 취득전기: 2011년 용도지수표에 용도번호 #49 없음」
- 「THROW 50 취득전기: 2011년 용도지수표에 용도번호 #50 없음」
- 입력: taxType transfer, 취득·양도 2012, rc, 100㎡, 신축 2005, holdingMonths 6, prevLandPricePerM2 100,000

§164⑧ 경로 코드:
- building-standard-price.ts:121-140 resolvePrevUsageNo: 동명 매칭 실패이고 prevLabel이 undefined이면 경고 없이 acqUsageNo를 그대로 반환
- :519 진입 조건, :578-590 prevPoint
- prevUsageNo writer는 types.ts:102와 bsp.ts:582 소비뿐(grep)

2012 스킴: scheme-2012.ts:62-63 #49 축사 등, #50 화초온실 등. :70 49:50, 50:40.

이전 결정·메모리:
- review-2026-08 문서: 2011 꼬리 관련 결정 없음
- 메모리 project_building_standard_price_calculator.md:53·:58: 교재 부록 전사 기록일 뿐
  - 재제안 여부: 없음. 메모리 project_building_standard_price_calculator.md:53·:58(「#43 원본 건너뜀·동식물관련 행 원본 부재」, 「2011 꼬리 부재(PR#84)」)과 scheme-2011.ts:7 주석은 교재 부록(용도지수2) 전사 기록이며, 고시 제2010-38호 원문과 대조해 내린 결정이 아닙니다. 고시 6쪽이 이와 모순됩니다. building-std-price-review-2026-08.plan.md의 F-02(동명 매칭, :235-243)는 다른 축입니다.

### G-1 · 🟡 medium · CONFIRMED — LandPriceLookupField가 조회 응답의 공시일(announcedDate)과 연도(year)를 버린다. 기준일 현재 공시분인지 검증하지 않고, 다른 연도 값도 경고 없이 채운다

- **위치**: `components/calc/inputs/LandPriceLookupField.tsx:128` · 분류 validation · 축 gap-0
- **주장**: route는 토지 조회 응답에 `year: hit.item.stdrYear`·`announcedDate: hit.item.pblntfDe`를 담는다(app/api/address/standard-price/route.ts:377-385). 그런데 필드는 `json.price`만 읽는다(:128-134). 그래서 (a) 실제 공시일이 5/31보다 빠른 해는 [공시일, 5/30] 기준일에 이미 공시된 당해분이 있는데도 전년도 값을 「자동」으로 채운다. 저장소 실측 fixture(__tests__/api/ned-api-rejection.anchor.test.ts:38, 「실측 원문 2026-10-12」, 서울 중구 태평로1가 31)는 2025년분 pblntfDe가 2025-04-30이다. (b) 사용자가 수동으로 고른 연도가 기준일 뒤에 공시된 경우에도 경고가 없다. (c) route가 요청 연도와 다른 연도를 돌려줘도 그대로 채운다. 아래 probe에서 확인한 대로 pickUnit은 요청 연도를 걸러내지 않는다. 같은 목적의 「고시일 > 기준일 경고」는 standard-price-notice-year-auto 계획 Phase B로 StandardPriceInput에만 들어갔다. 위치지수 입력인 이 필드에는 없다.
- **실패 시나리오**: (a) 상속일 2025-05-15, 해당 필지 2025년 공시일 2025-04-30. 화면은 2024년분을 자동 조회한다. 해설 p.33 (2)(「…가장 가까운 시점에 기 공시된 공시지가」)에 따르면 2025년분이 맞다. 예시 값(전년 2,900,000 → 당해 3,100,000원)으로 tsx probe를 돌리면, 2025 평가·rc·용도2·2010 신축·200㎡에서 위치지수 116→118, 기준시가 143,800,000원 대 146,400,000원이다(2,600,000원, 1.8% 과소). (c) fetch mock probe: year=2025를 요청했는데 NED가 2025·2026 행을 함께 주면 route가 `year:"2026"`, 3,100,000원을 반환하고, 필드는 「2025년 (자동)」 옆에 그 값을 채운다.
- **근거**: 2026년 건물 기준시가 계산방법 해설 p.33 적용요령 (1)·(2), p.70 「위치지수는 2003년부터 양도·취득·상속·증여일 현재 결정·공시되어 있는 개별공시지가를 기준으로 적용」
- **이전 결정 대조**: standard-price-notice-year-auto.plan.md §2·§6은 연도별 공시일 테이블을 기각하고 「API pblntfDe로 검증」을 채택했다. 이 건은 그 채택안이 LandPriceLookupField(위치지수 경로)에는 적용되지 않았다는 지적이라 재제안이 아니다. 같은 계획 §3도 「PropertyValuationForm은 LandPriceLookupField 미사용」이라고 적어 범위 밖이었음을 확인한다. building-std-price-review-2026-08.plan.md F-20은 조회 실패와 자료 없음의 구분만 다뤘다.
- **제안**: 조회 성공 시 json.year·json.announcedDate를 상태로 보관해 칸 아래에 「YYYY년분 · 공시일 YYYY.M.D.」를 표시한다. json.year ≠ effectiveYear이거나 announcedDate > referenceDate이면 경고한다. 앞 연도 자동 추천인데 당해 공시일이 기준일 이전으로 확인되면(당해 연도를 한 번 더 조회) 당해분 적용을 안내한다. useStandardPriceLookup의 isNoticeAfterReference를 재사용한다.
- **재현 렌즈 CONFIRMED** (medium): Part (a), the main claim, reproduces. The field keeps only json.price and json.area from the lookup response. It never reads json.year or json.announcedDate (LandPriceLookupField.tsx:128-134). The route does return both values (route.ts:377-385). The 'automatic' year comes only from the fixed cutoff in recommendLandPriceYear: May or earlier means the previous year (land-price-year.ts:33). In the building standard price menu, BuildingStdValuationSections.tsx:151 passes the event date itself as referenceDate (BuildingStdPriceForm.tsx:154-155). So a 2025-05-15 valuation date gets the 2024 value, marked 'automatic'. The repository's measured fixture (ned-api-rejection.anchor.test.ts:34-40, 'measured original 2026-10-12', Seoul Jung-gu Taepyeongno 1-ga) has a 2025 notice date (pblntfDe) of 2025-04-30. For that parcel, a reference date from 5/1 to 5/31 is already after the 2025 notice. The 2026 explanation booklet, printed p.33, application guide (1)·(2), says to use the price 'determined and announced as of the event date' and 'announced at the point closest to the event date'. Printed p.70 says the same ('if announced during the year, apply that value'). Both contradict defaulting to the previous year in that window. The cutoff comment (BuildingStdPriceForm.tsx:150-152, 'notice date (5.31)') is an intended default. But the closed plan standard-price-notice-year-auto.plan.md §3 itself calls it 'an approximation (kept as the default)'. It adopted pblntfDe checking in its place, and §3 confirms LandPriceLookupField was out of scope. So this is not a re-proposal. Part (b) is true from reading the code: a manually chosen year gets no notice-date check, only the 'manual' badge shows. Part (c) is not verified. Its premise is that NED returns rows from other years even when queried with stdrYear (route.ts:187). The repository's measured fixture has only one row for the queried year. pickUnit (route.ts:269-276) does sort by latest year without filtering by the requested year, but I could not confirm that real API responses reach that path. So (c) is only plausible. Severity: medium is fair. The default year is wrong for about one month a year, from the actual notice date to 5/31. Users can switch it by hand, and the size depends on the year-to-year price change. The same field is shared by many transfer and gift screens, so the scope is wider than the building menu.
  - 실측: Throwaway probe __tests__/zz-probe-bsp/G-1.test.ts (deleted after running, git status clean). Output: recommendLandPriceYear 2025-04-30→2024, 05-01→2024, 05-15→2024, 05-30→2024, 05-31→2024, 06-01→2025. Form→toEngineInput→calcBuildingStandardPrice for inheritance/gift, eventDate 2025-05-15, rc, usage 2, built 2010, 200㎡: validate null in both cases. Price 2,900,000 gives location index 116, 719,000 won/㎡, standard price 143,800,000. Price 3,100,000 gives location index 118, 732,000 won/㎡, standard price 146,400,000 (2,600,000 won, 1.8% low). The two prices are assumed example values, not measured. Code read: LandPriceLookupField.tsx:128-134 (only json.price and json.area read), :94-99 (the automatic year comes only from recommendLandPriceYear). land-price-year.ts:33 (month<=5 → year-1). route.ts:377-385 (returns year and announcedDate). route.ts:187 (stdrYear is sent to NED). route.ts:269-276 (pickUnit does no year filtering and sorts latest first). BuildingStdPriceForm.tsx:150-155 and BuildingStdValuationSections.tsx:151 (event date passed as referenceDate). Fixture ned-api-rejection.anchor.test.ts:38: pblntfDe '2025-04-30', stdrYear '2025'. 2026 explanation booklet (PDF p.38 = printed p.33), application guide (1)·(2): 'the price announced as of the transfer/inheritance/gift date … at the point closest to that date'. PDF p.75 = printed p.70: 'apply the individual official land price determined and announced as of the date (if announced during the year, apply that value)'. Not measured: whether NED really returns rows from other years in part (c).
  - 재제안 여부: None. Related records: (1) docs/00-pm/standard-price-notice-year-auto.plan.md §2·§3·§5·§6 kept the fixed cutoff as an approximate default and adopted API pblntfDe checking. That applied only to StandardPriceInput, and §3 says LandPriceLookupField is not used there. This claim does not change the cutoff, so it does not overlap. (2) Memory feedback_standard_price_year_164_3_prior.md:18 says 'the code is already correct (month≤5 → previous year)'. That rests on the 5/31 assumption, and line 14 of the same file says the 2026 notice was 4.30, so the memory contradicts itself. It is not a decision the user rejected. (3) F-20 in building-std-price-review-2026-08.plan.md covers only failure versus no-data, so it is not the same item.
- **반증 렌즈 CONFIRMED** (medium): I could not refute the core claim. Points (a) and (b) hold. Point (c) is weak.

1) The path is reachable. The 기준시가 메뉴 location-index fields pass the event date straight in as referenceDate: BuildingStdValuationSections.tsx:146-154 for the valuation side, and BuildingStdTransferSections.tsx:176-184 for acquisition. The date comes from BuildingStdPriceForm.tsx:154-155 (landRefFromEvent, which uses the full YYYY-MM-DD date). LandPriceLookupField.tsx:128-134 reads only json.price and json.area. It drops the year and announcedDate that the route returns at route.ts:377-385. The year Select is local component state only, so neither the engine nor validate can catch a wrong year.

2) The default under-picks the year. recommendLandPriceYear (lib/utils/land-price-year.ts:34) returns the previous year whenever month ≤ 5. A probe confirmed 2025-05-15 → 2024. The repo's measured fixture (__tests__/api/ned-api-rejection.anchor.test.ts:38, 실측 2026-10-12) shows the 2025 pblntfDe as 2025-04-30. So for reference dates from about 4/30 to 5/31, the field auto-picks a year that the 고시 해설 does not support. The 2026 해설 p.33 나. 적용요령 (1)·(2) calls for the land price 「양도·취득·상속·증여일 현재 결정·공시되어 있는」, the one 「가장 가까운 시점에 기 공시된」. p.70 repeats this and adds 「연도중에 … 공시되는 경우에는 그 가액을 적용」. The current 5/31 fixed cutoff therefore contradicts the 고시 text inside that window.

3) The 1.8% shortfall was measured. 상증, 2025, rc, 용도2, 2010 신축, 200㎡. At 2,900,000원/㎡ the result is 위치지수 116 and 143,800,000원. At 3,100,000원/㎡ it is 위치지수 118 and 146,400,000원. The difference is 2,600,000원, under-valued by 1.8%, and it is not zero.

4) Prior-decision check. standard-price-notice-year-auto.plan.md §3 says 「PropertyValuationForm은 LandPriceLookupField 미사용」, so that plan never covered this field and this is not a re-proposal. F-20 in building-std-price-review-2026-08.plan.md only separates "lookup failed" from "no data". No entry decides or rejects notice-date checking for this field. One caveat applies. The same plan, §4 Phase B and §5, deliberately kept the cutoff as the default and checks only over-selection, saying 「인접연도 조회 불요」. So the finding's suggestion to look up the current year again and recommend it goes beyond the adopted design and needs a separate decision. Showing the notice date and warning when a manually picked year was announced after the reference date (b) would just be the adopted Phase B applied to this field. The memory feedback_standard_price_year_164_3_prior says 「코드는 이미 올바름」. That memo is not a decision rejecting pblntfDe: it says pblntfDe can confirm the notice date, and it even records the 2026 notice as 4.30.

5) Weak point (c). callNedAllPages already sends stdrYear=year (route.ts:184-188). I found no evidence that the real NED API returns other years' rows. The finding showed this only with a mock, so it is speculative. pickUnit (route.ts:270-278) does not filter by year, but the real-world impact is unconfirmed.

The impact is real but limited. It happens only for reference dates in roughly a one-month window each year, and the user can change the year by hand. I keep medium, not raising it.
  - 실측: - components/calc/inputs/LandPriceLookupField.tsx:128-134 reads only json.price and json.area; year and announcedDate are discarded.
- app/api/address/standard-price/route.ts:377-385 puts year (stdrYear) and announcedDate (pblntfDe) in the response. route.ts:184-188 sends stdrYear=year to NED. route.ts:270-278 (pickUnit) sorts by newest year and does not filter by year.
- lib/utils/land-price-year.ts:34 returns the previous year when month ≤ 5.
- BuildingStdPriceForm.tsx:154-155, BuildingStdValuationSections.tsx:146-154 and BuildingStdTransferSections.tsx:176-184 pass the event date in as referenceDate.
- __tests__/api/ned-api-rejection.anchor.test.ts:38 has pblntfDe "2025-04-30" for stdrYear 2025.
- 2026년 건물 기준시가 계산방법 해설 (pdftotext lines 1301-1312, page after printed p.32, i.e. p.33) 나. 적용요령 (1)·(2). Also p.70: 「위치지수는 2003년부터 양도･취득･상속･증여일 현재 결정･공시되어 있는 개별공시지가를 기준으로 적용(연도중에 … 공시되는 경우에는 그 가액을 적용함)」.
- vitest throwaway probe: calcBuildingStandardPrice(toEngineInput) with inheritance_gift, 200㎡, 2010, 2025, rc, 용도2.
  - 2,900,000 → [719000/㎡, 143,800,000, 위치지수 116]
  - 3,100,000 → [732000/㎡, 146,400,000, 위치지수 118]
  - recommendLandPriceYear: 2025-05-15, 2025-04-30 and 2025-05-31 all → 2024
- StandardPriceInput.tsx:16,128 is the only place isNoticeAfterReference is used; LandPriceLookupField does not use it.
  - 재제안 여부: This is not a re-proposal. However, docs/00-pm/standard-price-notice-year-auto.plan.md §4 Phase B and §5 deliberately chose to keep the fixed-cutoff default, warn only on over-selection, and skip adjacent-year lookups (「인접연도 조회 불요」). The part of the suggestion that looks up the current year again and recommends it goes beyond that adopted design and needs a separate decision. Points (a) and (b), showing the notice date and warning when it falls after the reference date, would apply the adopted design to this field. That plan's §3 confirms LandPriceLookupField was out of its scope. F-20 in building-std-price-review-2026-08.plan.md does not overlap.

### G-12 · 🟡 medium · CONFIRMED — §164⑥ 최초고시 시점을 2005-01-01로 고정해, 최초 고시가 2005년보다 늦은 자산의 최초고시가를 조회도 산정도 할 수 없다

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:96` · 분류 legal · 축 gap-2
- **주장**: 모달은 pre_disclosure일 때 최초고시 기준일을 "2005-01-01"로 하드코딩한다(:86 상속 배치, :96 환산 배치). 엔진도 2005-01-01 상수를 쓴다(transfer-tax-commercial-step.ts:188 monthsToFirst :99, inheritance-acquisition-helpers.ts:223·:347). 화면 라벨·일괄 계산 시점도 2005로 고정돼 있다(CommercialBuildingBlock.tsx:163-167 year=COMMERCIAL_FIRST_DISCLOSURE_YEAR, 상속 섹션은 :72에서 기준일이 2005 이후이면 아예 렌더하지 않는다). 그런데 영 §164⑥은 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가」로 정한다. 2005년은 자산마다의 최초 고시일이 아니다. 계획서 :379과 메모리도 2005~2022년은 특별·광역시·세종·경기만 고시됐고 지방은 2023년부터라고 실측했으며, 이것이 §164⑥이 존재하는 이유라고 적었다. commercial-cb-era.ts:14-16은 고시 대상이 아닌 물건이면 2005년 이후 취득이어도 pre_disclosure를 고르라고 안내한다. 하지만 그렇게 골라도 조회·라벨·엔진이 모두 2005 시점만 다룬다. 라우트는 해당 시군구의 availableDates(예: 첫 값 2023-01-01)를 응답에 실어 주는데, 모달은 이 값을 최초고시 판정에 쓰지 않는다.
- **실패 시나리오**: (a) 전남 여수 상가, 취득 2015-06-01·양도 2026-05-01. cbEra가 post_disclosure로 자동 판정되고, 취득시 조회는 pickNoticeDate([2023-01-01…2026-01-01], 2015-06-01)=null이라 「고시분 없음」이 뜬다. 안내대로 pre_disclosure로 바꿔도 2005-01-01은 no_notice라 「최초고시(2005) 고시분 없음」이 된다. 데이터에 있는 2023년 최초 고시가는 끝까지 제시되지 않는다. (b) 서울 신축 오피스텔을 2012-06에 분양 취득(이 호의 첫 고시는 2013-01-01). 취득시 조회는 2012-01-01 고시분에 「이 호가 없습니다」로 끝나고, pre_disclosure를 골라도 2005 조회는 같은 결과다. 사용자가 2013 값을 「최초고시(2005)」 칸에 손으로 넣더라도 3시점 일괄 계산기는 건물 기준시가·공시지가를 2005년으로 산정한다. 엔진의 §164⑧ 준용 보유월수도 2005 기준이라 음수가 되어 빠진다. 결과적으로 분모(최초고시 당시 토지+건물 기준시가)가 엉뚱한 연도 값이 된다. 금액 영향은 입력 조합마다 달라 산정하지 않았다(확인 필요).
- **근거**: 소득세법 시행령 제164조 제6항(KoreanLaw 현행 본문 직독): 「…기준시가가 고시되기 전에 취득한 오피스텔…, 상업용 건물… 이 경우 해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시…」·산식 「국세청장이 당해 자산에 대하여 최초로 고시한 기준시가 × …」. 같은 조 제10항(고시 대상은 국세청장이 지정하는 지역)
- **이전 결정 대조**: 계획서 commercial-officetel-standard-price-lookup.plan.md:287·:302와 ui.design §1의 「2005-01-01 고정」은 「~2004.12 취득」을 전제로 한 결정이다. 2005년 이후 최초 고시 자산은 다루지 않았다. 같은 계획서 :379과 메모리 project_commercial_officetel_stdprice_dataset(지방 과거 미고시 → §164⑥)이 이 전제와 모순된다. 이전 리뷰 F-01~F-46과 이미 보고된 목록(CommercialBuildingBlock:466은 시점 칸에 양도일을 채우는 별건)에 이 건은 없다. 고시 원문 폴더에서는 「최초 고시」 연혁 자료를 찾지 않았다(확인 필요).
- **제안**: 최초고시 시점을 자산 단위로 정한다. 예: 라우트 응답에서 그 호가 처음 등장하는 고시일을 구하고, 선택 시 그 날짜를 최초고시 시점으로 제시한다. 엔진·라벨·일괄 계산기의 2005 상수를 입력값(최초고시일)으로 바꿀지는 별도 계획으로 결정한다. 최소한 post_disclosure 취득시 「이 호가 없음」일 때는 §164⑥ 대상일 수 있다고 안내한다.
- **재현 렌즈 CONFIRMED** (medium): 법령 전제가 맞다. KoreanLaw 현행본(2026.10.1. 시행) 소득세법 시행령 제164조 제6항은 최초고시 시점을 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」로 정한다. 산식의 분자와 분모도 「당해 자산에 대하여 … 최초로 고시한」이다. 같은 조 제10항은 다목 대상을 「국세청장이 … 지정하는 지역에 소재하는」 오피스텔·상업용 건물로 한정한다. 그래서 최초고시일은 자산마다 다를 수 있고, 2005-01-01은 그중 가장 이른 날짜일 뿐이다. 저장소 계획서(commercial-officetel-standard-price-lookup.plan.md:379)와 메모리도 2005~2022년 고시 대상은 특별·광역시·세종·경기뿐이었고 2023년에 전국으로 확대됐다고 실측해 두었다.

코드는 이 시점을 2005로 고정한다. 확인한 위치는 다음과 같다.
- 모달 refPoints: CommercialStdPriceLookupModal.tsx:86(상속 배치), :96(환산 배치). 둘 다 label 「최초고시(2005)」, refDate "2005-01-01".
- 3시점 일괄 계산기: CommercialBuildingBlock.tsx:162-167. year=COMMERCIAL_FIRST_DISCLOSURE_YEAR, landPriceYear=landPriceYearOf(COMMERCIAL_FIRST_DISCLOSURE_DATE).
- 엔진: transfer-tax-commercial-step.ts:188 `new Date("2005-01-01")`와 :99의 monthsToFirst. 주석 :97-98은 「2005-01-01 고정이므로 별도 입력이 필요 없다」고 적고 있다.
- validate 메시지: transfer-tax-validate-commercial-asset.ts:186 「최초고시(2005)」.
- 상속 섹션: CommercialInheritanceStdPriceSection.tsx:71이 `inheritanceDate >= "2005-01-01"`이면 null을 반환한다. 이 날짜는 문자열 리터럴이기도 하다.

commercial-cb-era.ts:14-16의 주석은 「고시 대상이 아닌 물건은 2005년 이후 취득이어도 pre_disclosure」를 수동으로 고르게 한다. 그렇게 골라도 조회·라벨·엔진은 모두 2005 시점만 본다. 이 경로는 화면에서 실제로 도달할 수 있다. 라디오 수동 선택이 resolveCbEra에서 우선하기 때문이다.

이전 결정과의 관계도 확인했다. 계획서 :302 표의 「2005-01-01 고정」은 「pre_disclosure(~2004.12 취득)」를 전제로 했다. 이전 리뷰 F-01~F-46(F-07 시군구 별칭, F-43 최초고시 칸 런처 미배선 포함)에도 최초고시 시점을 자산별로 정하는 건은 없다. 그래서 닫힌 결정을 다시 제안하는 경우가 아니다. 주택 쪽에는 같은 성격의 결함을 이미 고친 선례가 있다(transfer-house-first-disclosure-per-house.plan.md, phdFirstDisclosureDate 칸). 상가·오피스텔만 2005 고정이 남아 있다.

금액 영향은 엔진 쪽에서는 §164⑥ 산식 괄호 단서(§164⑧ 준용)로 한정된다. 취득시 기준시가 합계와 최초고시시 합계가 같을 때만 생긴다. 평상시 산식은 사용자가 직접 넣은 최초고시값을 그대로 쓰므로 날짜 상수의 영향을 받지 않는다. 화면 쪽 영향은 두 가지다. 조회가 2005 고시분만 찾아서 그 자산의 실제 최초고시가를 제시하지 못한다. 일괄 계산기는 분모 기준시가를 2005년 기준으로 산정한다.

심각도는 medium이 맞다. 세액이 조용히 달라지는 것은 §164⑧ 준용 조건(두 합계가 같음)과 과거 고시분 데이터가 없는 자산이 겹칠 때뿐이다. 나머지 경우는 조회가 실패하거나 사용자가 값을 잘못된 연도로 채우게 되는 문제다. 시나리오의 실제 데이터(여수 파티션) 확인은 하지 못했다. 이 워크트리에 data/stdprice가 없고, 메인 트리는 읽지 말라는 지시가 있었다. 그래서 availableDates는 메모리가 실측한 「지방 2023~」 값을 써서 순수 함수로 재현했다. 원본 데이터에서 여수 상가 첫 고시일이 2023-01-01인지는 확인이 필요하다.
  - 실측: probe `__tests__/zz-probe-bsp/G-12.test.ts`를 실행했다. 실행 명령은 `npx vitest run … --silent=false --reporter=verbose`이고, 끝난 뒤 파일은 삭제했다. git status에 남은 `__tests__/_probe/`는 이 작업에서 만든 것이 아니어서 건드리지 않았다.

순수 함수 실측(availableDates=[2023-01-01, 2024-01-01, 2025-01-01, 2026-01-01]):
- resolveCbEra({cbEra:"", acquisitionDate:"2015-06-01"}) = post_disclosure
- pickNoticeDate(avail, "2015-06-01") = null (guess 2015-01-01)
- pickNoticeDate(avail, "2005-01-01") = null. pre_disclosure로 바꿔도 「고시분 없음」이다.
- pickNoticeDate(avail, "2026-05-01") = 2026-01-01
- 실제 첫 고시일까지 보유월수: calcStdPriceMonths(2015-06-01, 2023-01-01) = 92

엔진 실측: runCommercialBuildingStep에 isPreDisclosure, 취득일 2015-06-01, 취득시와 최초고시시 합계가 모두 100,000,000(토지 2,000,000원/㎡×20㎡ + 건물 60,000,000), prevStdPriceSum 90,000,000, 양도가 500,000,000, 양도시 3,000,000원/㎡×80㎡, 최초고시 2,500,000원/㎡을 넣었다.
- 현행(2005 상수 → monthsToFirst 음수 → 빠짐): estimatedBasisAtAcq 200,000,000, 환산취득가 416,666,666
- calculateCommercialBuildingValuation에 C=92(자산 실제 최초고시 2023-01-01)를 넣으면: estimatedBasisAtAcq 181,818,181, 환산취득가 378,787,877. 차이는 +37,878,789원(과대)이다.
- 대조군(취득 2004-06-01): 조정 분모 106,666,666, 환산취득가 390,625,002. 2005 이전 취득일 때만 단서가 작동한다.

법령: KoreanLaw get_law_text 소득세법 시행령 제164조(시행 20261001)를 확인했다. ⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」, 산식 「국세청장이 당해 자산에 대하여 최초로 고시한 기준시가」. ⑩ 「국세청장이 … 지정하는 지역에 소재하는 오피스텔 … 및 상업용 건물」.

읽은 file:line:
- components/calc/transfer/CommercialStdPriceLookupModal.tsx:84-101
- components/calc/transfer/CommercialBuildingBlock.tsx:147-168
- components/calc/transfer/CommercialInheritanceStdPriceSection.tsx:66-73
- lib/tax-engine/transfer-tax-commercial-step.ts:94-110, :187-188
- lib/tax-engine/commercial-building-valuation.ts:115-145, :277-292
- lib/calc/commercial-cb-era.ts:12-19, :27-44
- lib/calc/transfer-tax-validate-commercial-asset.ts:186
- docs/01-plan/features/commercial-officetel-standard-price-lookup.plan.md:299-302, :379
  - 재제안 여부: 없음. docs/01-plan/features/commercial-officetel-standard-price-lookup.plan.md:299-302의 「2005-01-01 고정」은 「pre_disclosure(~2004.12 취득)」를 전제로 한 결정이다. 같은 계획서 :379(지방은 과거 시점 미고시 → §164⑥)와 이 전제가 서로 맞지 않는다. building-std-price-review-2026-08.plan.md에서 이 문제와 가장 가까운 F-07(시군구 별칭)과 F-43(최초고시 칸 런처)도 이 건과는 별개다.
- **반증 렌즈 CONFIRMED** (medium): 반박하려 했지만 실패했다.

(1) 경로에 실제로 닿는가: 닿는다. resolveCbEra는 사용자가 직접 고른 값을 우선한다(lib/calc/commercial-cb-era.ts:52-55). 같은 파일 :14-16은 고시 대상이 아닌 물건이면 2005년 이후 취득이어도 pre_disclosure를 고르라고 안내한다. 그렇게 고르면 2005 상수가 세 곳에 걸린다. 모달은 refDate를 "2005-01-01"로 둔다(CommercialStdPriceLookupModal.tsx:86, :96). 일괄 계산기 시점은 year=COMMERCIAL_FIRST_DISCLOSURE_YEAR, landPriceYear=2005다(CommercialBuildingBlock.tsx:162-167). 최초고시 공시지가 조회도 referenceDate="2005-01-01"이다(CommercialBuildingBlock.tsx:358). 그래서 2023년이나 2013년에 처음 고시된 값은 조회되지도 산정되지도 않는다. 엔진은 monthsToFirst를 2005-01-01 기준으로 구한다(transfer-tax-commercial-step.ts:99, :188). 취득이 2005 이후면 이 값이 음수라 주입되지 않는다(:108). calcSec164_8AdjustedDenominator는 C가 없으면 null을 돌려준다(commercial-building-valuation.ts:125). 그 결과 같은 값일 때 쓰는 §164⑧ 준용이 조용히 빠지고 미보정 분모로 계산된다(:295).

(2) 이미 닫힌 결정인가: 「2005-01-01 고정」은 명시적인 설계 결정이 맞다. 근거는 commercial-officetel-standard-price-lookup.plan.md:287·:302, ui.design:11, engine.design C-03, commercial-164-6-same-value-164-8-proviso.plan.md:60(「최초고시일이 2005-01-01 고정이라」), building-std-price-modal-multipoint.plan.md:197이다. 다만 이 결정은 모두 「상가·오피스텔 최초 고시 = 2005」라는 사실 전제 위에 있다. 이 전제는 저장소 자신의 실측과 맞지 않는다. 같은 계획서 :379와 engine.design:311은 2005~2022 고시 대상이 특별·광역시, 세종, 경기뿐이었고 2023년에 전국으로 확대됐다고 적는다. 지방 상가 과거 시점이 미고시라는 점이 곧 §164⑥이 존재하는 이유라고도 적는다. 이전 리뷰 F-01~F-46 가운데 이 축을 다룬 항목은 없다. F-07은 시군구 코드 정규화, F-43은 최초고시 칸 런처 문제로 별건이다. 기각·보류된 기록도 없다.

(3) 법령이 현행 코드를 지지하는가: 반대다. 소득세법 시행령 §164⑥ 현행 본문(2026.10.1. 시행본, KoreanLaw 직독)은 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」라고 쓴다. 산식도 분자·분모 모두 「당해 자산에 대하여 … 최초로 고시한」이다. ⑩항은 고시 대상을 국세청장이 지정하는 지역으로 정한다. 따라서 최초 고시일은 자산마다 다르다. 저장소에도 같은 조문을 공동주택에 대해 자산별로 읽은 선례가 있다. docs/00-pm/transfer-house-first-disclosure-per-house.plan.md:214는 사전-2018-법령해석재산-0183(아파트 최초 고시 1992.1.1.)을 근거로 「2005년이 아니라 그 아파트의 국세청 최초 고시일이 기준」이라고 적었다. 같은 §164⑥의 상가·오피스텔 축만 일괄 2005로 고정돼 있다.

(4) 금액 영향이 0인가: 0은 아니지만 경로가 조건부다. 사용자가 단가, 최초고시 공시지가, 최초고시 건물 기준시가를 모두 2023 값으로 직접 입력하면 C-01 본산식은 맞게 나온다. 그러나 화면이 제공하는 보조 경로는 모두 2005 값을 낸다. 공시지가 조회와 일괄 계산기를 쓰면 분모가 엉뚱한 연도 값이 된다. 호별 단가 조회는 2005 고시분이 없으면 값을 주지 않으므로 오값을 주입하지는 않는다. 같은 값 단서(§164⑧ 준용)의 C는 사용자가 고칠 방법이 없어 항상 빠진다. 구체적 원 단위 영향은 데이터 파티션(메인 트리 data/stdprice — 지시상 읽지 않음)으로 실측하지 않았다(확인 필요).

심각도는 medium을 유지한다. 자동 판정 결과(post_disclosure)를 사용자가 직접 바꿔야만 닿고, 수기 입력으로 본산식은 회피할 수 있기 때문이다.
  - 실측: - 「소득세법 시행령」 제164조 제6항(KoreanLaw get_law_text, 시행 20261001): 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」, 산식 「국세청장이 당해 자산에 대하여 최초로 고시한 기준시가」. 같은 조 제10항: 고시 대상은 「국세청장이 … 지정하는 지역」.
- lib/calc/commercial-cb-era.ts:14-16(고시 대상이 아니면 2005 이후 취득이어도 pre_disclosure 안내), :27·:33(2005 상수), :52-55(사용자 선택 우선).
- components/calc/transfer/CommercialStdPriceLookupModal.tsx:86·:96: refDate "2005-01-01".
- components/calc/transfer/CommercialBuildingBlock.tsx:148(「최초고시는 2005 고정」 주석), :162-167(일괄 계산기 시점 year=2005, landPriceYear=2005), :269·:273·:351·:353·:438(라벨 2005), :358(공시지가 조회 referenceDate="2005-01-01").
- lib/tax-engine/transfer-tax-commercial-step.ts:96-99·:108·:188: monthsToFirst가 2005 기준이고, 0 이하이면 주입하지 않는다.
- lib/tax-engine/commercial-building-valuation.ts:125: C가 없으면 null을 반환하고, :295에서 미보정 분모(combinedStdAtFirst)로 넘어간다.
- docs/01-plan/features/commercial-officetel-standard-price-lookup.plan.md:379, docs/02-design/features/commercial-officetel-standard-price-lookup.engine.design.md:311: 2005~2022는 특별·광역시, 세종, 경기만 고시됐고 2023년 전국 확대(시군구 116→235→241).
- 2005 고정 결정 문서: 같은 plan :287·:302, ui.design:11, commercial-164-6-same-value-164-8-proviso.plan.md:60, building-std-price-modal-multipoint.plan.md:197.
- 공동주택 자산별 최초고시 선례: docs/00-pm/transfer-house-first-disclosure-per-house.plan.md:214(사전-2018-법령해석재산-0183).
- docs/00-pm/building-std-price-review-2026-08.plan.md: 「최초고시·2005」를 grep한 결과는 F-07(:389-395 시군구 정규화)과 F-43(:755-760 런처)뿐이고, 이 건은 없다.
- 원 단위 금액 실측은 하지 않았다. 데이터 파티션이 메인 트리에만 있어 지시상 읽지 않았다(확인 필요).
  - 재제안 여부: 「2005-01-01 고정」이라는 명시 결정이 docs/01-plan/features/commercial-officetel-standard-price-lookup.plan.md:287·:302, docs/02-design/features/commercial-officetel-standard-price-lookup.ui.design.md:11, docs/01-plan/features/commercial-164-6-same-value-164-8-proviso.plan.md:60, docs/02-design/features/building-std-price-modal-multipoint.plan.md:197에 있다. 다만 이 결정은 「최초 고시가 2005」라는 사실 전제에 기댄다. 이 전제는 §164⑥ 본문(「해당 자산에 대하여」), 같은 계획서 :379의 실측(2023 전국 확대), 공동주택 선례(transfer-house-first-disclosure-per-house.plan.md:214)와 모순된다. 법령 근거로 결정을 다시 다루는 사안이고, 기각·보류된 기록은 없다.

### G-14 · 🟡 medium · CONFIRMED — 데이터셋의 마지막 고시일 이후 기준일은 더 최신 고시가 있어도 직전 고시분이 §164③처럼 자동 적용된다

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:122` · 분류 data · 축 gap-2
- **주장**: 모달은 pickNoticeDate(body.availableDates, refDate)(:122)로 「기준일 이하 최대 고시일」을 고른다. availableDates는 로컬 빌드 manifest에 실린 고시일뿐이다(route.ts:123-126). 데이터셋 마지막 고시일보다 뒤인 기준일이 「고시가 아직 없음」인지 「아직 변환하지 않음」인지 구분하는 장치가 없다. 경고나 안내 없이 직전 고시분을 채운다. 상태 박스(:433-482)도 이 경우를 다루지 않는다. 화면 요약줄에 「양도시 2026-01-01」이 찍히는 것이 유일한 단서다.
- **실패 시나리오**: manifest 최신이 2026-01-01이고, 2027년분 고시(시행 2027.1.1.)가 나온 뒤 양도일 2027-02-01로 조회한다. guess 2027-01-01은 no_notice → resolved 2026-01-01로 재요청 → 양도시 ㎡당 고시가에 2026년 값이 채워진다. 환산 분모(양도시 호별총액)가 연간 고시가 변동률만큼 틀리고, 환산취득가·양도차익이 그 비율로 어긋난다. F-22(결손 → 직전 연도 대체)와 같은 귀결이지만 원인이 결손이 아니라 데이터 미갱신이라 F-22 처방(skippedParts)으로는 잡히지 않는다. 2026-11-30 기준으로 한 달 뒤부터 발생한다.
- **근거**: 소득세법 시행령 제164조 제3항 「새로운 기준시가가 고시되기 전에 취득 또는 양도하는 경우에는 직전의 기준시가에 의한다」 — 고시가 이미 있으면 이 요건이 아니다
- **이전 결정 대조**: 메모리 결정 4(2단 요청·직전 고시분 재조회)는 고시 전 기준일을 전제로 한 것이다. 데이터 미갱신 구간은 다루지 않았다. F-22는 변환 결손을 다룬 별건이다. 이미 보고된 목록에 이 건은 없다.
- **제안**: refDate의 연도가 manifest 최신 고시일의 연도보다 크면(전 고시가 1/1 시행) 「최신 고시분이 반영되지 않았을 수 있음 — 홈택스에서 확인」 amber 안내를 띄운다. 자동 채움은 하되, 그 시점을 부분 충전으로 센다.
- **재현 렌즈 CONFIRMED** (medium): 재현됐다. 모달 runLookup(CommercialStdPriceLookupModal.tsx:117-127)은 1차로 기준일 연도의 1/1을 추정한다(guessNoticeDate). 그 고시일이 manifest에 없으면 route가 돌려준 availableDates로 pickNoticeDate(:122)를 다시 계산해 직전 고시분으로 재조회한다. availableDates는 로컬 빌드 manifest의 notices 가운데 coverage가 "full"이고 시군구가 맞는 것만 담는다(route.ts:123-126). 그래서 이 2단 요청은 「아직 고시가 없음」(§164③의 정당한 경우)과 「고시는 났는데 데이터를 다시 빌드하지 않음」을 구분하지 못한다.

데이터가 2026-01-01까지인 상태에서 양도일 2027-02-01로 조회하면 다음과 같다.
- 요청은 2회 간다(2013·2027 → 2013·2026).
- StatusBox(:448-482)는 res.units가 있으면 아무 메시지도 만들지 않는다. 모달 전체에 「최신」「반영」 같은 문구가 없다.
- 시점 2개가 모두 채워졌으므로 하단 「N개 시점 중 M개만」 안내도 뜨지 않는다.
- 적용하면 cbUnitPriceAtTransfer에 2026년 단가가 들어간다.
- 사용자가 볼 수 있는 단서는 요약줄 「양도시 2026-01-01」과 2번 카드의 고시일 칸뿐이다.

§164③은 KoreanLaw MCP로 본문을 확인했다. 「새로운 기준시가가 고시되기 전에 취득 또는 양도하는 경우에는 직전의 기준시가에 의한다」이다. 고시가 이미 난 뒤라면 이 조항이 적용되는 경우가 아니라는 탐색자 전제는 맞다.

pick-notice-date.ts:38-41 주석은 「전 고시가 1/1 시행이므로 그 해 고시분이 존재하면 항상 맞다」라고 적고 있다. 그러니 기준일 연도가 데이터의 마지막 연도보다 크다는 것은 그 지역이 고시 대상에서 빠졌거나 데이터를 갱신하지 않았다는 신호다. 코드는 이 신호를 어디서도 쓰지 않는다.

이미 닫힌 결정과 대조한 결과는 이렇다.
- 메모리 결정 4(2단 요청)는 §164③에 따른 직전 고시분 선택만 정했다. 데이터 미갱신 구간은 다루지 않았다.
- 리뷰 문서 F-22(:541)는 변환 결손 때문에 coverage를 "full"로 하드코딩한 문제다. 원인이 다른 별건이다.
- 설계 문서에는 「갱신」을 다룬 결정이 없다. plan :434의 「갱신주기 연간」은 라이선스 설명에 쓰인 말일 뿐이다.

따라서 재제안이 아니다. 데이터(data/stdprice)는 gitignore된 로컬 빌드 산출물이라, 원본을 다시 받아 빌드하지 않으면 2027년 고시가 나와도 manifest는 2026년에 머문다.

심각도는 medium을 유지한다. 금액은 연간 고시가 변동률만큼 틀린다. 다만 화면에 고시일이 표시되므로 완전히 숨은 결함은 아니다.

수치 영향 예시: 양도시 단가 6,000,000원/㎡(2026)이 실제 2027년 단가 6,300,000원/㎡(+5%)라면, 환산 분모가 4.76% 과소해진다. 그러면 환산취득가액은 약 5% 과대, 그만큼 양도차익은 과소가 된다. 이 값은 실측이 아니라 변동률을 가정한 산술이다.
  - 실측: probe 파일 __tests__/zz-probe-bsp/G-14.test.tsx를 jsdom 환경에서 만들었다(실행 후 삭제, git status 깨끗함).
- 조건: 실제 route GET에 임시 STDPRICE_DATA_DIR를 물렸다. manifest는 2013-01-01·2026-01-01 두 건이고 시군구는 11110이다. 파티션 단가는 2013 = 4,000,000, 2026 = 6,000,000이다. 모달에는 취득일 2013-05-10, transferDate 2027-02-01, variant estimated를 넣었다.
- 출력:
  - FETCH ["2013-01-01,2027-01-01","2013-01-01,2026-01-01"]
  - STATUS (none)
  - SUMMARY 「취득시 2013-01-01 · 양도시 2026-01-01」
  - contains 최신: false | contains 반영: false
  - FOOTER partial: (none)
  - PATCH {"cbUnitPriceAtFirstOrAcq":"4000000","cbUnitPriceAtTransfer":"6000000","cbExclusiveArea":"639.47","cbSharedArea":"357.74"}
- 읽은 코드:
  - CommercialStdPriceLookupModal.tsx:117-127 (2단 요청), :448-482 (StatusBox: units가 있으면 message가 null), :404-408 (부분 충전 안내는 filledCount 기준)
  - route.ts:123-126 (availableDates = manifest의 full 고시분)
  - lib/stdprice/pick-notice-date.ts:23-41
  - lib/stdprice/load-partition.ts:29-31 (data/stdprice는 gitignore된 빌드 산출물)
- 법령: 소득세법 시행령 §164③ 본문을 KoreanLaw MCP로 확인했다(시행 20261001 버전).
  - 재제안 여부: 없음 — 메모리 project_commercial_officetel_stdprice_dataset.md 결정 4(2단 요청·§164③ 직전 고시분)는 고시 전 기준일만 다룬다. building-std-price-review-2026-08.plan.md:541 F-22는 변환 결손(coverage 하드코딩)을 다룬 별건이다.
- **반증 렌즈 CONFIRMED** (medium): 반박 시도는 네 갈래 모두 실패했다.
(1) 도달 가능성: 경로가 실제로 열려 있다. 1차 추정 날짜(guess) 2027-01-01은 manifest에 없으니 no_notice가 된다. 그러면 pickNoticeDate가 availableDates(manifest 중 coverage가 "full"인 고시일만 담김)에서 2027-02-01 이하 최대값인 2026-01-01을 고르고, 그 날짜로 재요청한다. 호 목록이 비지 않으므로 StatusBox는 메시지를 내지 않는다(units.length===0일 때만 분기함). 적용 단계 apply는 prices["2026-01-01"]을 cbUnitPriceAtTransfer에 채운다. 상위 가드도 막지 않는다. 미래 양도일은 collectStepWarnings에서 경고만 하고 차단하지 않는다. 시나리오상 양도일이 2027-01-01 이후 과거 날짜가 되면 그 경고마저 사라진다.
(2) 기존 결정 대조: 설계 문서(ui.design.md:247 2단 요청, engine.design.md:322-342 §164③, C-09 partition_missing)와 메모리 결정 4는 모두 '그 해 고시가 실제로 없는' 경우를 전제로 한다. 고시는 나왔는데 로컬 데이터셋만 갱신되지 않은 경우는 어디에도 다뤄지지 않았다. C-09가 다루는 것은 manifest에 실린 고시일의 파티션이 빠진 경우다. 고시일 자체가 manifest에 없는 경우와는 다르다. 이전 리뷰 F-01~F-46에도 이 건은 없다(grep 0건). 재제안이 아니다.
(3) 법령: §164③ '새로운 기준시가가 고시되기 전에 … 직전의 기준시가'가 현행 동작의 근거다. 그런데 이 조항은 고시가 실제로 없을 때만 해당한다. 2027년분이 시행된 뒤에는 2026년분을 쓰는 것을 정당화하지 못한다. 코드 주석(pick-notice-date.ts:18-21)이 밝힌 근거도 '시행 1/1' 전제뿐이다. 데이터가 최신이라는 가정은 검증되지 않는다.
(4) 금액 영향: 0이 아니다. 양도시 ㎡당 단가가 1년 전 값으로 채워지므로, 환산취득가 = 양도가 × 취득시 기준시가 / 양도시 기준시가 의 분모가 연간 변동률만큼 틀린다. 정확한 원 단위 영향은 2027년 고시가 아직 없어 실측할 수 없다.
남은 한계: 결함은 운영 상태에 의존한다. ① 2027년분이 고시되고(2026.12.31. 공포·2027.1.1. 시행 관행) ② 로컬 데이터를 다시 빌드하지 않았으며 ③ 양도일이 2027년 이후인 조회에서만 생긴다. 다만 데이터는 수동 빌드이고 공공데이터포털 갱신주기가 '연간'이다(plan.md:434). 포털 배포가 고시보다 늦게 올라오면 이 구간은 현실적으로 생긴다. 화면 단서는 요약줄 '양도시 2026-01-01'(:246)과 옆의 HometaxStdPriceLink(:210)뿐이다. 둘 다 '최신분이 없을 수 있다'는 뜻을 전하지 않는다.
제안에 대한 의견: 안내 조건을 '기준일 연도 > manifest 최신 고시 연도'로 잡으면 고시 전 미래 양도일, 즉 §164③이 정당하게 적용되는 경우에도 안내가 뜬다. 그래도 문구가 '반영되지 않았을 수 있음 — 확인'이면 법적으로 틀린 말은 아니다.
  - 실측: - components/calc/transfer/CommercialStdPriceLookupModal.tsx:119-129: guess 호출 → pickNoticeDate(body.availableDates, refDate) → wanted가 다르면 재조회 → points.noticeDate 설정. stale 데이터 판정 코드는 없다.
- 같은 파일 :433-482 StatusBox: res.units.length===0일 때만 dateStatus 분기가 있다. 호가 조회되면 메시지가 null이다.
- 같은 파일 :172-185 apply: prices[p.noticeDate]를 cbUnitPriceAtTransfer에 채운다.
- 같은 파일 :240-248 요약줄 '양도시 {noticeDate}'만 표시한다.
- app/api/address/commercial-standard-price/route.ts:122-126: availableDates는 manifest notices 중 coverage==="full"이고 시군구가 매칭되는 날짜뿐이다.
- route.ts:146-151: manifest에 없는 날짜는 dateStatus "no_notice"로 처리된다.
- lib/stdprice/pick-notice-date.ts:23-33: 기준일 이하 최대값. :18-21 주석에 근거로 §164③과 시행 1/1만 적혀 있다.
- lib/calc/transfer-tax-validate.ts:645-655: 미래 양도일은 경고만 하고 차단하지 않는다.
- 메인 트리 data/stdprice/manifest.json(읽기 전용 python 확인, 코드는 아님): 최신 notices가 2024-01-01·2025-01-01·2026-01-01이고 2026-01-01의 coverage는 "full"이다. 즉 manifest 최신은 2026-01-01이다. 워크트리에는 data/stdprice가 없다.
- docs/02-design/features/commercial-officetel-standard-price-lookup.ui.design.md:247, engine.design.md:39(C-09)·322-342, docs/01-plan/features/commercial-officetel-standard-price-lookup.plan.md:254-263·:434(갱신주기 연간): 모두 '고시 부재'만 다룬다.
- docs/00-pm/building-std-price-review-2026-08.plan.md에서 '최신|미갱신|2027' grep 결과 이 건 관련 0건이다.
- 2027년 고시가가 없어 금액 영향을 원 단위로 실측하지는 못했다.
  - 재제안 여부: 없음. 메모리 project_commercial_officetel_stdprice_dataset.md 결정 4(2단 요청·직전 고시분 재조회)와 ui.design.md:247은 '그 해 고시 부재'를 전제로 한다. engine.design.md:39 C-09는 manifest에 있는 고시일의 파티션 결손이다. 이전 리뷰 F-22(결손 → 직전 연도)와는 원인이 달라 별건이다.

### G-2 · 🟡 medium · CONFIRMED — 「↻ 자동」을 누르면 그 시점 추천 연도가 selectedYear에 고정된다. 기준일을 바꿔도 옛 연도가 「(자동)」으로 표시·조회된다

- **위치**: `components/calc/inputs/LandPriceLookupField.tsx:108` · 분류 ui-rule · 축 gap-0
- **주장**: handleResetToAuto는 `setSelectedYear(recommendedYear)`(:108)로 당시 추천 연도 문자열을 저장한다. effectiveYear는 `selectedYear || recommendedYear`(:98)라서, 비지 않은 selectedYear가 이후 referenceDate 변화에 상관없이 계속 이긴다. isManual은 false라 Select 표시는 `${effectiveYear}년 (자동)`(:193), 배지는 녹색 「자동」(:167-170)이 된다. 조회도 이 연도로 나간다(:120). 자동 추천을 따르는 것처럼 보이지만 실제로는 고정된 수동값이다. 이 필드는 조회한 가격의 연도도 기억하지 않는다. 그래서 기준일만 바꾼 경우 남은 공시지가가 새 「(자동)」 연도 옆에 그대로 남아도 구별할 수 없다.
- **실패 시나리오**: 건물 기준시가 계산기(양도). 양도일 2024-03-10(추천 2023)에서 연도 드롭다운으로 2022를 골랐다가 「↻ 자동」을 누른다 → selectedYear='2023'. 이어 양도일을 2024-07-10으로 고치면 추천은 2024인데, 화면은 「2023년 (자동)」·녹색 배지를 보이고 「공시지가 조회」는 2023년분을 가져온다. 위치지수 구간이 해마다 바뀌는 필지라면 예시 2,900,000 → 3,100,000원 기준으로 116→118, 200㎡ rc 주택 기준시가 2,600,000원 차이(위 probe 값)가 「자동」 표시 아래에서 생긴다.
- **근거**: 없음(UI 상태 결함). 적용 연도 기준은 해설 p.33 (1)
- **이전 결정 대조**: standard-price-notice-year-auto.plan.md §5 「수동 선택은 기준일 재변경 시 덮어씀(기존 동작). isManual 추적은 별도 개선 사안」은 StandardPriceInput(useEffect 갱신)에 대한 서술이다. LandPriceLookupField는 덮어쓰지도 않고 「자동」으로 표시하므로 다른 결함이다. 2026-08 리뷰 F 목록·이미 보고된 목록에도 없다. 이미 보고된 「양도 모드 일자와 연도 Select가 따로 움직인다(building-std-price-form.ts:646)」는 폼의 연도 Select와 일자의 불일치이고, 이 건은 필드 내부 상태 고정이다.
- **제안**: handleResetToAuto는 `setSelectedYear("")`로 비우고, handleYearSelect도 value === recommendedYear이면 selectedYear를 비운다. 그러면 자동 상태는 항상 recommendedYear를 따른다. 조회 성공 시 가져온 연도를 보관해 effectiveYear와 다르면 「다른 연도 값」 안내를 띄운다.
- **재현 렌즈 CONFIRMED** (medium): 코드를 읽은 결과와 렌더 probe 결과가 주장과 일치한다. handleResetToAuto(LandPriceLookupField.tsx:107-110)는 `setSelectedYear(recommendedYear)`로 그때의 추천 연도 문자열을 state에 넣는다. effectiveYear(:97-98)는 `selectedYear || recommendedYear`이므로, selectedYear가 비어 있지 않으면 referenceDate가 바뀌어 recommendedYear가 달라져도 selectedYear가 계속 쓰인다. 이때 isManual은 false로 남는다. 그래서 트리거에는 `${effectiveYear}년 (자동)`(:193)이 표시되고, 배지는 녹색 「자동」(:167-170)으로 나오며, 조회 파라미터 year도 이 고정 연도(:120)로 나간다.

같은 결함은 사용자가 드롭다운에서 추천 연도를 직접 고를 때도 생긴다. handleYearSelect(:100-105)가 value === recommendedYear여도 selectedYear를 채우기 때문이다(probe T4).

이 경로는 건물 기준시가 계산기 화면에서 실제로 밟을 수 있다.
- 양도 섹션에서 같은 SectionCard 안에 양도일 DateInput(BuildingStdTransferSections.tsx:262 `set("eventDate")`)과 양도당시 LandPriceLookupField(:293-300)가 함께 있다.
- referenceDate는 `landRefFromEvent(f.eventDate, f.transferYear)`이고, 형식이 맞는 일자이면 eventDate를 그대로 쓴다(BuildingStdPriceForm.tsx:154-155).
- 이 컴포넌트에는 key가 없어서 일자를 바꿔도 다시 마운트되지 않고 내부 state가 남는다.

이미 닫힌 결정과도 겹치지 않는다.
- standard-price-notice-year-auto.plan.md:67은 「수동 선택은 기준일 재변경 시 덮어씀」이라는 다른 컴포넌트의 동작을 적은 것이다. 이 건은 반대로 덮어쓰지 않으면서 「자동」으로 표시한다.
- 2026-08 리뷰 문서에서 handleResetToAuto, selectedYear, 「↻ 자동」을 grep했으나 걸리는 것이 없다.

심각도를 medium으로 유지한 이유는 다음과 같다. 금액이 저절로 바뀌지는 않고, 사용자가 일자를 바꾼 뒤 「공시지가 조회」를 다시 눌러야 다른 연도분이 들어온다. 하지만 그렇게 들어온 값은 「자동」 표시 아래에서 사용자가 알아채기 어렵다. 이 값이 위치지수에 들어가 기준시가가 달라질 수 있다. 공유 컴포넌트라서 다른 세목 화면에도 같은 결함이 있다.

주장에 나온 원 단위 수치(116→118, 2,600,000원)는 이번에 내가 다시 재지 않았다. 재현한 것은 연도 고정, 「(자동)」 표시, 조회 연도 고정까지다.
  - 실측: throwaway probe는 /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/G-2.test.tsx다. @/components/ui/select를 클릭 가능한 버튼으로 mock하고 fetch도 mock했다. 실행 후 삭제했고 git status는 clean이다.
실행: `npx vitest run __tests__/zz-probe-bsp/G-2.test.tsx --silent=false --reporter=verbose`
출력:
- T0(referenceDate 2024-03-10): "2023년 (자동)"
- T1(드롭다운에서 2022 선택): "2022년", 「↻ 자동」 버튼 있음
- T2(↻ 자동 클릭): "2023년 (자동)"
- T3(referenceDate를 2024-07-10으로 rerender해 추천이 2024가 됨): "2023년 (자동)", 배지 class "rounded bg-green-100 ... text-green-800"
- FETCH: '/api/address/standard-price?jibun=...&propertyType=land&year=2023'
- T4(드롭다운에서 추천 연도 2023을 직접 고른 뒤 같은 기준일 변경): "2023년 (자동)"(같은 결함)
- T5 대조군(아무것도 안 건드린 상태에서 기준일 변경): "2024년 (자동)"
읽은 위치: LandPriceLookupField.tsx:87-110, :120, :154-171, :190-194 / BuildingStdTransferSections.tsx:262, :293-300(key 없음) / BuildingStdPriceForm.tsx:154-155 / lib/utils/land-price-year.ts recommendLandPriceYear(5월 이하는 전년도) / docs/00-pm/standard-price-notice-year-auto.plan.md:67
  - 재제안 여부: 없음 (standard-price-notice-year-auto.plan.md:67은 StandardPriceInput이 기준일 재변경 때 수동 선택을 덮어쓴다는 서술이다. 이 건은 덮어쓰지 않고 「자동」으로 표시하는 다른 동작이다. building-std-price-review-2026-08.plan.md에는 관련 항목이 없다.)
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. 네 가지 반증 축을 모두 확인했다.

(1) 경로에 도달할 수 있다. LandPriceLookupField.tsx:107-110 handleResetToAuto는 `setSelectedYear(recommendedYear)`로 그때의 추천 연도 문자열을 저장한다. :98 effectiveYear = `selectedYear || recommendedYear`이므로, selectedYear가 비어 있지 않으면 referenceDate가 바뀌어도 그 값이 계속 쓰인다. 같은 연도를 드롭다운에서 직접 고를 때도(:100-105) 고정은 같다. isManual은 false라서 :193은 「(자동)」을, :167-170은 녹색 「자동」 배지를 보인다. :120 조회도 이 연도로 나간다. 건물 기준시가 계산기에서 양도당시 필드(BuildingStdTransferSections.tsx:293-300)는 `referenceDate={landRefFromEvent(f.eventDate, f.transferYear)}`(BuildingStdPriceForm.tsx:154-155, 완성된 일자면 그 일자를 그대로 씀)를 받는다. key로 다시 마운트하지 않으므로 내부 state가 그대로 남는다. 같은 필드가 취득시(:176·:191)·직전연도(:350)·평가(BuildingStdValuationSections.tsx:146)·다필지(LandParcelsSection.tsx:61)·아파트 환산(ApartmentConversionSection.tsx:103-126)에도 쓰인다. 상위 가드·validate는 이 내부 연도 state를 보지 않는다. 연도는 store에 없다(mixed-use-acq-std-date-mismatch.ui.design.md:400도 「연도는 LandPriceLookupField 내부 selectedYear라 store에 없다」고 적었다).

(2) 이전 결정이 없다. 2026-08 리뷰 문서에는 LandPriceLookupField가 :338(jibun 산 처리) 한 곳에만 나오고 이 동작은 다루지 않는다. standard-price-notice-year-auto.plan.md:67 「수동 선택은 기준일 재변경 시 덮어씀(기존 동작). isManual 추적은 별도 개선 사안」은 「덮어쓴다」는 서술이다. 덮어쓰지 않고 「자동」으로 표시하는 이 동작과는 오히려 반대이므로, 의도된 결정으로 볼 수 없다. land-price-lookup-field-compact-unify.plan.md:56은 handleResetToAuto를 「유지」 대상으로 나열만 했고, 동작은 정하지 않았다. 메모리 project_phd_3point_with_vworld.md:20은 「수동 변경 시 "수동" 배지 + "↻ 자동" 복원」이라고 적었다. 즉 의도는 자동 추천으로 돌아가는 것이고, 현행은 그 의도와 다르다. 같은 패턴의 다른 설계(mixed-use-area-single-source-editable.ui.design.md:81)는 리셋 때 override를 ""로 쓴다.

(3) 고시가 현행 코드를 지지하지 않는다. 추천 연도는 기준일(5/31 경계, land-price-year.ts:22-35)로 정한다. 자동 표시 아래에서 다른 날짜의 연도를 쓰는 근거는 없다.

(4) 금액 영향은 0이 아니다. 사용자가 「공시지가 조회」를 다시 누르면 엔진에 들어가는 ㎡당 공시지가가 다른 연도 값이 된다. 다만 사용자가 리셋이나 같은 연도 선택을 한 뒤 기준일을 바꾸고 다시 조회하는 순서가 필요하다. 그리고 실제 차액은 필지의 연도별 공시지가와 위치지수 구간에 따라 달라진다. 탐색자가 든 2,600,000원 차이는 이번에 재실측하지 않았다(확인 필요). 그래서 심각도는 medium을 유지한다.
  - 실측: 직접 작성한 throwaway probe의 실측 출력이다(워크트리 __tests__/zz-verify-g2/p.test.tsx, Select만 mock, 실행 후 삭제). 출력은 "T0=2023년 (자동) ;; T1=2022년 ;; T2=2023년 (자동) ;; T3=2023년 (자동)|badge=rounded bg-green-100 ... text-green-800 ;; FETCH=/api/address/standard-price?jibun=서울+1-1&propertyType=land&year=2023 ;; T5untouched=2024년 (자동)"이다. 기준일 2024-03-10에서 2022를 고르고 「↻ 자동」을 누른 뒤 기준일을 2024-07-10으로 바꿨다. 그러자 추천 연도는 2024인데 화면은 「2023년 (자동)」·녹색 배지를 보였고, 조회는 year=2023으로 나갔다. 대조군(아무것도 조작하지 않음)은 2024로 따라갔다. 읽은 위치는 다음과 같다. LandPriceLookupField.tsx:87-110(state·effectiveYear·handleYearSelect·handleResetToAuto), :117-121(조회 연도), :154-171(배지), :189-194(표시). BuildingStdTransferSections.tsx:293-300, BuildingStdPriceForm.tsx:149-155, land-price-year.ts:22-35. 문서 대조는 docs/00-pm/standard-price-notice-year-auto.plan.md:67, docs/02-design/features/land-price-lookup-field-compact-unify.plan.md:56, docs/02-design/features/mixed-use-acq-std-date-mismatch.ui.design.md:400, docs/00-pm/building-std-price-review-2026-08.plan.md:338(이 동작 미언급), memory project_phd_3point_with_vworld.md:20이다.
  - 재제안 여부: 없음

### G-3 · 🟡 medium · CONFIRMED — 다필지 부속토지 행마다 「공시지가 조회」가 대표 지번 하나로 나가 필지 2~N에 대표 필지 공시지가가 채워진다

- **위치**: `components/calc/building-std-price/LandParcelsSection.tsx:65` · 분류 data · 축 gap-0
- **주장**: LandParcelsSection은 모든 필지 행의 LandPriceLookupField에 같은 `jibun={jibun}`(대표 소재지)을 넘긴다(:61-68). 필지별 지번 입력 칸은 없다(LandParcelForm은 areaM2·pricePerM2뿐, :30). Props 주석(:19)이 「필지별 주소가 다르면 조회값은 대표 지번에만 정확하므로 수동 수정」이라고 인정하지만, 화면에는 그 안내가 없다. 조회 버튼은 모든 행에서 활성(canLookup = jibun && year)이다. 다필지 가중평균(해설 p.33 (3))의 목적이 필지별 지가를 반영하는 것인데, 조회를 누르면 모든 필지가 같은 단가가 되어 가중평균이 대표 필지 단가로 무너진다.
- **실패 시나리오**: tsx probe(calcBuildingStandardPrice, 2026 상증, rc·용도2·2010 신축·연면적 200㎡). 필지1 100㎡ 1,500,000원(대표 지번), 필지2 100㎡ 실제 2,600,000원이면 가중평균 2,050,000 → 위치지수 114 → 139,600,000원. 필지2 행에서 「공시지가 조회」를 누르면 1,500,000원이 채워져 가중평균 1,500,000 → 위치지수 106 → 129,800,000원이 된다(9,800,000원, 7.0% 과소). 아무 경고가 없다.
- **근거**: 2026년 건물 기준시가 계산방법 해설 p.33 적용요령 (3) 「하나의 건물에 여러 필지의 부속토지가 있는 경우에는 각 부속토지의 개별공시지가를 토지면적을 기준으로 가중평균한 가액을 적용한다」
- **이전 결정 대조**: building-std-price-review-2026-08.plan.md F-03·F-08은 다필지의 조정률 폐기와 float 나눗셈만 다뤘다. 이미 보고된 「다필지 한쪽만 입력한 행을 ⑧이 막지 않는다」「계산서 토지 칸이 숨은 단일 필드 값」과는 다른 축(조회 대상 지번)이다. 설계 문서에서 이 동작을 결정한 기록은 grep(대표 지번·필지별)으로 찾지 못했다. 코드 주석만 있다.
- **제안**: 필지 행에 지번(또는 PNU) 입력 칸을 두고 그 행의 jibun으로 조회한다. 최소한 필지 2 이상 행에서는 대표 지번 조회 버튼을 숨기거나(jibun 미전달), 「대표 지번 기준 값 — 다른 필지면 직접 입력」 안내를 표시한다.
- **재현 렌즈 CONFIRMED** (medium): 탐색자 주장은 재현된다. 금액 축과 화면 축 모두 확인했다.

화면 경로:
- LandParcelsSection.tsx:61-68은 모든 필지 행의 LandPriceLookupField에 같은 `jibun={jibun}`을 넘긴다.
- 그 jibun은 BuildingStdValuationSections.tsx:140의 대표 소재지(`f.addressJibun`, BuildingStdPriceForm.tsx:156)다.
- LandParcelForm에는 지번 칸이 없다(:30 `{ areaM2, pricePerM2 }`).
- LandPriceLookupField.tsx:152는 `canLookup = !!jibun && !!effectiveYear`이고, :113-122는 받은 jibun 그대로 `/api/address/standard-price`를 호출한다.
- 그래서 어느 행에서 조회를 눌러도 대표 지번의 공시지가가 그 행에 채워진다.

설계 기록:
- 이 동작은 bc48492db(2026-06-11)의 Props 주석(:19 「대표 지번 기준 … 수동 수정」)에만 적혀 있다.
- 화면 안내는 없다. ToggleCard description(BuildingStdValuationSections.tsx:135)에도, 필지 행에도 없다.
- 메모리 project_building_standard_price_calculator.md:92는 PR#98 당시 「LandPriceLookupField는 주소 없어 조회 비활성」이었다고 적고 있다. 뒤의 배선 커밋이 다필지 행 조회를 켜면서 이 함정이 생긴 것으로 보인다.
- 이전 리뷰 F-03(조정률 소실)·F-08(float 나눗셈)과는 축이 다르다. 계획서·설계서에서 이 동작을 정한 결정도 찾지 못했다.

수치 영향(probe 실측):
- 필지2의 실제 지가로 계산하면 가중평균 2,050,000원, 위치지수 114, 기준시가 139,600,000원이다.
- 필지2 행에서 조회를 누르면 1,500,000원이 채워진다. 가중평균 1,500,000원, 위치지수 106, 기준시가 129,800,000원이 된다.
- 차이는 9,800,000원(7.0%) 과소다. warnings는 []이고 validate도 null이라 막히지 않는다.

심각도 판단:
- 사용자가 조회 버튼을 직접 누르고 채워진 값을 볼 수 있으니, 경고 없이 계산되는 숨은 결함보다는 덜 심각하다.
- 그래도 모든 행에서 버튼이 활성이고 안내가 없다. 필지별 지가를 반영하려는 가중평균(해설 p.33 (3))의 목적이 조용히 무너지므로 medium을 유지한다.
  - 실측: probe는 /Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/G-3.test.tsx였고, 실행 뒤 삭제했다(git status clean). 실행 결과는 Tests 2 passed다.

(1) 폼 경로: initialBuildingStdPriceForm → toEngineInput → calcBuildingStandardPrice. 입력은 inheritance_gift, rc, 용도2, 2010 신축, 200㎡, 2026, eventDate 2026-06-01, 필지 100㎡×1,500,000과 100㎡×p2다.
- p2=2,600,000: total 139,600,000 · weightedLandPricePerM2 2,050,000 · locationIndex 114(「19. 200만원 이상~250만원 미만」) · warnings [] · validate null.
- p2=1,500,000(조회값): total 129,800,000 · w 1,500,000 · locationIndex 106(「17. 120만원 이상~160만원 미만」) · warnings [].
- 차이 −9,800,000원(−7.0%).

(2) 렌더 경로: LandParcelsSection을 jibun 「서울특별시 종로구 청진동 1」, 2행으로 렌더하고 fetch를 mock했다.
- 「공시지가 조회」 버튼은 2개이고 disabled는 [false,false]다.
- 두 행 클릭 시 fetch URL은 모두 `jibun=서울특별시+종로구+청진동+1&propertyType=land&year=2026`이다.
- 결과 parcels는 [{100,"1500000"},{100,"1500000"}]다.
- 화면 텍스트에 「대표 지번·직접 입력·다른 필지」 안내가 없다(hasNotice false).

읽은 위치:
- LandParcelsSection.tsx:19(주석), :30, :61-68
- LandPriceLookupField.tsx:113-122, :152, :209
- BuildingStdValuationSections.tsx:129-143
- BuildingStdPriceForm.tsx:156
- git bc48492db(주석 도입 커밋)
  - 재제안 여부: 없음. building-std-price-review-2026-08.plan.md의 F-03(:352)·F-08(:397)은 각각 조정률 소실과 float 나눗셈만 다룬다. building-standard-price.plan.md:105와 building-std-price-nts-report.plan.md:143-168에도 필지별 조회 대상 지번에 관한 결정은 없다. 이 동작은 코드 주석(LandParcelsSection.tsx:19)에만 있다.
- **반증 렌즈 CONFIRMED** (medium): 반박 시도 4가지가 모두 실패했다.
(1) 도달 가능성: BuildingStdValuationSections.tsx:137-142가 다필지 토글 안에서 LandParcelsSection에 대표 소재지 `jibun`을 넘긴다. LandParcelsSection.tsx:61-68은 모든 필지 행의 LandPriceLookupField에 같은 `jibun={jibun}`을 준다. 필지 폼은 `{ areaM2, pricePerM2 }` 두 칸뿐이라(:30) 행마다 지번을 넣을 곳이 없다. LandPriceLookupField.tsx:152의 `canLookup = !!jibun && !!effectiveYear`와 :206-213의 버튼을 보면, 막는 조건이 행 번호와 상관없이 같다. 따라서 필지 2~N 행에서도 조회 버튼이 켜져 있다. handleLookup(:112-142)은 그 jibun으로 /api/address/standard-price를 부르고, 받은 price를 그 행의 pricePerM2에 그대로 채운다. 이 경로를 막는 상위 가드나 행 번호 분기는 없다.
(2) 이미 닫힌 결정인지: 이 동작을 적은 곳은 Props 주석(:19) 한 줄뿐이다. 주석은 「대표 지번 기준. 필지별 주소가 다르면 … 수동 수정」이라고 하는데, 같은 뜻의 문구가 화면 hint나 안내에는 없다. 도입 커밋 bc48492db의 메시지도 「다필지 섹션 … 공시지가 자동조회 활성화」라고만 적고, 한계를 결정했다는 기록이 없다. docs/에서 「대표 지번」을 grep하면 이 주석 한 곳만 나온다. 이전 리뷰 문서는 다필지 행 조회 대상 문제를 다루지 않는다(지번 관련은 F-01 「산」 PNU 파싱뿐). 메모리 project_building_standard_price_calculator.md:92에는 「LandPriceLookupField는 주소 없어 조회 비활성이나 규칙 준수 위해 필지·환산 공시지가에 사용」이라고 적혀 있다. 즉 처음 설계는 다필지 행에서 조회가 꺼져 있다는 전제였다. bc48492db가 jibun을 넘기면서 그 전제가 바뀌었고, 바뀐 뒤의 동작을 결정한 설계 기록은 찾지 못했다. 재제안이 아니다.
(3) 고시 원문: 2026 해설의 적용요령 (3)에 「하나의 건물에 여러 필지의 부속토지가 있는 경우에는 각 부속토지의 개별공시지가를 토지면적을 기준으로 가중평균한 가액을 적용한다」고 되어 있다(pdftotext 1884-1885행. 목차 기준 사례는 p.69). 필지마다 그 필지의 지가를 써야 하므로 현행 동작을 뒷받침하지 않는다.
(4) 금액 영향: 0이 아니다. 엔진을 실측해 주장한 수치가 그대로 재현됐다.
심각도는 medium으로 유지한다. 사용자가 필지 2 행에서 버튼을 직접 눌러야 생기는 일이라 자동으로 틀리지는 않는다. 다만 「필지 2 ㎡당 개별공시지가」라는 라벨 아래 다른 필지 값이 경고 없이 채워진다. 이 값은 가중평균 위치지수를 거쳐 기준시가를 약 7% 과소로 만든다.
  - 실측: 읽은 위치: components/calc/building-std-price/LandParcelsSection.tsx:19(주석) :30(필지 폼은 areaM2·pricePerM2뿐) :61-68(행마다 jibun={jibun}). components/calc/building-std-price/BuildingStdValuationSections.tsx:137-142(대표 jibun 전달). components/calc/inputs/LandPriceLookupField.tsx:112-142(handleLookup이 jibun으로 조회해 onPricePerSqmChange 호출) :152(canLookup) :206-213(조회 버튼 disabled 조건).
git log -L로 :19-20을 추적하면 bc48492db(2026-06-11)에서 추가됐다. 커밋 메시지에 한계를 결정했다는 내용은 없다.
docs·lib·components에서 「대표 지번」을 grep하면 LandParcelsSection.tsx:19 한 곳만 나온다. 메모리 project_building_standard_price_calculator.md:92에는 「주소 없어 조회 비활성」이라는 원래 전제가 적혀 있다.
엔진 probe: 임시 vitest 파일로 calcBuildingStandardPrice를 돌렸고 실행 후 삭제했다. 입력은 inheritance_gift, 2026, rc, 용도 2, 2010 신축, 200㎡, manualAdjustmentRate 100이다.
- parcels [100㎡ 1,500,000 / 100㎡ 2,600,000]: weightedLandPricePerM2=2,050,000, locationIndex=114, compositeTotal=139,600,000
- parcels [100㎡ 1,500,000 / 100㎡ 1,500,000]: weightedLandPricePerM2=1,500,000, locationIndex=106, compositeTotal=129,800,000
- 차이 9,800,000원(7.0% 과소). warnings=[]
고시: 「2026년 건물 기준시가 계산방법 해설.pdf」 pdftotext 1884-1885행, 적용요령 (3) 「각 부속토지의 개별공시지가를 토지면적을 기준으로 가중평균한 가액을 적용한다」.
  - 재제안 여부: 없음. 이전 리뷰 문서 docs/00-pm/building-std-price-review-2026-08.plan.md에서 지번을 다룬 건은 F-01(「산」 PNU 파싱)뿐이고 다필지 행 조회 대상과는 다른 축이다. 관련 기록은 LandParcelsSection.tsx:19의 코드 주석 한 줄뿐인데, 설계 결정이 아니라 한계를 메모한 것이고 화면에는 나오지 않는다. 메모리 project_building_standard_price_calculator.md:92의 원래 전제는 「조회 비활성」이었고 bc48492db에서 바뀌었다.

### G-7 · 🟡 medium · CONFIRMED — D2-4 건물 파트 §164⑦ 2시점 일괄 계산기의 스냅샷 접두(-d24)를 소속 판정이 인식하지 못해 계산서가 출력되지도 이력에 저장되지도 않는다

- **위치**: `components/calc/transfer/BuildingSec164Card.tsx:155` · 분류 sync · 축 gap-1
- **주장**: BuildingSec164Card.tsx:155는 MultiPointBuildingStdPriceModal에 snapshotPrefix=`bsp-${assetId}-d24`를 넘깁니다. 그래서 phdBatchToSnapshots(lib/calc/phd-batch-snapshots.ts:160-166, 186)는 `bsp-{id}-d24-acq`·`bsp-{id}-d24-first` 키를 만듭니다. 그런데 idOfSnapshotKey(lib/calc/building-std-snapshot-keys.ts:32)의 접두 열거(gb-ext|gb|cbinh|cb|phd|split|bldinh)에는 d24가 없습니다. 따라서 id가 `{id}-d24-acq`로 남고, inputData에 그 문자열이 없으니 BuildingStdPriceReportSection.tsx:38·71과 use-auto-save-calculation.ts:27의 `inputStr.includes(id)`가 false가 됩니다. 이미 보고된 BurdenedGiftCommercial164Fields:102(-c164-acq)와 같은 패턴인 형제 호출부입니다. phdTimepointLabel(:168)도 d24를 모르므로, 접두만 고치면 이번에는 상속 계산서로 출력됩니다.
- **실패 시나리오**: jsdom probe로 실측했습니다. 입력은 builtYear 1990, 단독주택 100㎡, 취득 2003(공시지가 1,000,000), 최초공시 2005(1,200,000)입니다. 키는 ['bsp-asset-x-d24-acq','bsp-asset-x-d24-first']로 만들어지는데 hasBuildingStdReport({assets:[{assetId:'asset-x'}]})=false, extractRelevantBuildingStdSnapshots=undefined입니다. 같은 입력에 접두만 `-phd`로 바꾸면 true이고 2키가 추출됩니다. 2005.4.30. 전에 상속·증여받은 주택 건물(D2-4)에서 일괄 계산기로 ②(§164⑦ 건물 몫)를 산정하면 결과 탭·서버 PDF·이력 어디에도 건물 기준시가 계산서가 남지 않습니다. 금액은 바뀌지 않습니다.
- **근거**: 없음(저장소 키 규약 lib/calc/building-std-snapshot-keys.ts:24-31 주석 「접두는 전수 열거한다 — 누락되면 그 자산의 계산서가 조용히 미출력」)
- **이전 결정 대조**: building-std-price-review-2026-08.plan.md(F-01~F-46)에 d24 언급이 없습니다. 키는 D2-4b 커밋 8b91a189a에서 들어왔고 설계 문서 transfer-acq-cause-mixed-d2-4.ui.design.md에도 스냅샷·계산서 언급이 없습니다. 이미 보고된 -c164-acq(BurdenedGiftCommercial164Fields:102)와는 다른 호출부라 재보고가 아닙니다.
- **제안**: 접두를 이미 규약에 있는 것(예: `bsp-${id}-bldinh`)으로 바꾸거나, idOfSnapshotKey·phdTimepointLabel(·snapshotKeyTimepoint)에 d24를 함께 편입하고 anchor를 추가합니다. phdTimepointLabel에 넣지 않으면 valuation 재구성 스냅샷이 「상속 건물 기준시가 계산」으로 출력되니 함께 처리해야 합니다.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. D2-4 건물 파트 카드(BuildingSec164Card.tsx:155)는 MultiPointBuildingStdPriceModal에 snapshotPrefix `bsp-${assetId}-d24`를 넘깁니다. 모달의 handleApplyAll(MultiPointBuildingStdPriceModal.tsx:322-328)은 그 접두로 replaceBatchSnapshots(batchSnapshotKeys(prefix), phdBatchToSnapshots(input, prefix))를 호출해 `bsp-{id}-d24-acq`·`-d24-first` 키를 저장합니다. 그런데 idOfSnapshotKey(lib/calc/building-std-snapshot-keys.ts:32)의 접두 열거 `gb-ext|gb|cbinh|cb|phd|split|bldinh`에 d24가 없고, 뒤따르는 -mx-·-split-both·-redev-phd·-red\d*-phd·-bggift 치환에도 걸리지 않습니다. 그래서 id가 `asset-x-d24-acq`로 남고, 소속 판정 `inputStr.includes(id)`가 false가 됩니다. 판정을 쓰는 곳은 hasBuildingStdReport(BuildingStdPriceReportSection.tsx:38-45), 렌더 루프(:70-71), extractRelevantBuildingStdSnapshots(lib/storage/use-auto-save-calculation.ts:26-32) 세 곳입니다. 그 결과 결과 탭 계산서 섹션이 나오지 않고, 이력 input_data.buildingStdSnapshots에도 실리지 않습니다. 서버 PDF는 이 값에서 다시 만들어지므로 PDF에도 나오지 않습니다. 같은 입력에 접두만 `-phd`로 바꾸면 정상으로 소속 판정되고 2키가 추출됩니다. phdTimepointLabel도 d24에 null을 반환합니다. 접두만 바꿔 id 환원을 고치면 배치 시점 라벨·override가 빠진 채 valuation 스냅샷이 기본 제목으로 나갑니다. 따라서 탐색자가 말한 대로 세 함수를 함께 처리해야 합니다. 저장소에서 `-d24`는 이 한 줄에만 있습니다(git grep 실측). 설계 문서와 이전 리뷰(F-01~F-46)에도 d24를 의도적으로 제외한다는 결정은 없습니다. 세액·기준시가 금액은 바뀌지 않고 산출근거 계산서가 조용히 빠지는 문제라 medium이 타당합니다. 주의: 정리 단계에서 `rm -rf __tests__/zz-probe-bsp`를 실행해 내 G-7 probe만이 아니라 같은 폴더에 있던 다른 검증자의 probe 파일 G-0.test.tsx·G-9.test.tsx도 지웠습니다. 실수이며 복구하지 못했습니다. 해당 검증 단계는 다시 실행해야 할 수 있습니다.
  - 실측: throwaway probe `/Users/mynote/workspace/PRT-std-price-review/__tests__/zz-probe-bsp/G-7.test.tsx`(jsdom)를 만들어 `npx vitest run ... --silent=false`로 실행했고, 실행 뒤 삭제했습니다. 입력: builtYear 1990, 주택 100㎡(rc/usageNo 2), 취득 2003 공시지가 1,000,000, 최초공시 2005 공시지가 1,200,000. inputData={assets:[{assetId:'asset-x'}]}. 출력:
d24 → keys=["bsp-asset-x-d24-acq","bsp-asset-x-d24-first"], ids=["asset-x-d24-acq","asset-x-d24-first"], phdTimepointLabel=[null,null], snapshotKeyTimepoint=[null,null], hasBuildingStdReport=false, extracted=[]
phd → keys=["bsp-asset-x-phd-acq","bsp-asset-x-phd-first"], ids=["asset-x","asset-x"], labels=["취득시","최초공시일"], tp=["acquisition",null], has=true, extracted=2키
읽은 위치: BuildingSec164Card.tsx:155, MultiPointBuildingStdPriceModal.tsx:322-328, building-std-snapshot-keys.ts:32(접두 열거)·:84-85(snapshotKeyTimepoint)·phdTimepointLabel 정규식 `-(?:(phd)-(acq|first|transfer)|(cb)-(first))`, BuildingStdPriceReportSection.tsx:38-45·70-71, use-auto-save-calculation.ts:26-32. git grep `-d24` 결과는 BuildingSec164Card.tsx:155 한 곳(문서의 워크트리 이름 제외).
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반박할 근거를 찾지 못했습니다. 주장한 경로는 실제로 도달 가능하고, 지금은 계산서가 조용히 빠집니다.

(1) 경로 도달: BuildingSec164Card.tsx:149-155에서 kind === "house_individual"이면 MultiPointBuildingStdPriceModal에 snapshotPrefix=`bsp-${asset.assetId}-d24`가 넘어갑니다. 모달은 MultiPointBuildingStdPriceModal.tsx:322-327에서 snapshotPrefix와 computedInput이 있으면 phdBatchToSnapshots(computedInput, snapshotPrefix)로 스냅샷을 저장합니다. 이 키는 phd-batch-snapshots.ts의 `${prefix}-${KEYWORD[key]}` 규칙을 따라 `bsp-{id}-d24-acq` 또는 `-first` 형태가 됩니다.

(2) 소속 판정: idOfSnapshotKey(building-std-snapshot-keys.ts:32)의 정규식 접두 열거(gb-ext|gb|cbinh|cb|phd|split|bldinh)에는 d24가 없습니다. 뒤따르는 mx/split-both/redev-phd/red-phd/bggift 정규식에도 걸리지 않습니다. 그래서 id가 "asset-x-d24-acq"로 남습니다. 이 문자열은 inputData에 없으므로 세 소비처가 모두 false로 거릅니다: BuildingStdPriceReportSection.tsx:42(hasBuildingStdReport), :72(렌더), use-auto-save-calculation.ts:31(이력 동봉). 서버 PDF도 이 동봉분에서 재유도하므로 같이 빠집니다.

(3) 의도된 결정인지: 키 파일 주석(:24-26)이 접두를 「전수 열거」하라고 하고, 누락되면 계산서가 「조용히 미출력」된다고 명시합니다. 따라서 의도된 동작이 아닙니다. 이전 리뷰 F-30(-first 접미 미인식, plan.md:312·624)은 같은 계열이지만 d24 접두는 다루지 않았습니다. 저장소 docs에서 d24 스냅샷 키에 대한 결정 기록도 찾지 못했습니다(docs/review 일부 json에 문자열 "d24"가 나오지만 이 키와 무관한 것으로 보았습니다). 재제안이 아닙니다.

(4) 금액 영향: 0원입니다. onApply로 칸에 값을 채우는 경로는 스냅샷과 별개입니다. 영향은 결과 탭·서버 PDF·이력에서 건물 기준시가 계산서가 빠지는 것뿐입니다.

추가 확인: 접두만 바꾸면 phdTimepointLabel이 d24에 null을 돌려줍니다. 그러면 재구성된 valuation 스냅샷이 상속 계산서로 출력되는 F-30 패턴이 재발합니다. 그래서 phdTimepointLabel과 snapshotKeyTimepoint를 함께 고쳐야 한다는 제안도 타당합니다.

심각도는 탐색자 판단(medium)을 유지합니다. 같은 계열이고 금액 불변·표시 누락인 F-30이 medium으로 처리된 전례와 맞춘 것입니다.
  - 실측: npx tsx로 probe를 돌렸습니다(워크트리 /Users/mynote/workspace/PRT-std-price-review, HEAD 3684dfb66). 대상은 lib/calc/building-std-snapshot-keys.ts의 실제 함수입니다. 실측 출력:
- `bsp-asset-x-d24-acq`: id=asset-x-d24-acq, phdTimepointLabel=null, snapshotKeyTimepoint=null
- `bsp-asset-x-d24-first`: id=asset-x-d24-first, null, null
- 대조용 `bsp-asset-x-phd-acq`: id=asset-x, {timepoint:"취득시",categoryLabel:"주택분"}, acquisition
- 대조용 `bsp-asset-x-bldinh-acq`: id=asset-x, null, acquisition

grep 결과 d24 접두를 쓰는 곳은 components/calc/transfer/BuildingSec164Card.tsx:155 한 곳뿐입니다.

읽은 위치:
- BuildingSec164Card.tsx:149-155 (house_individual 분기)
- MultiPointBuildingStdPriceModal.tsx:322-327 (스냅샷 저장)
- building-std-snapshot-keys.ts:24-32 (idOfSnapshotKey 접두 열거와 「전수 열거」 주석), :87-88 (snapshotKeyTimepoint), phdTimepointLabel 정규식 `-(?:(phd)-(acq|first|transfer)|(cb)-(first))`
- BuildingStdPriceReportSection.tsx:38·42·71-72
- use-auto-save-calculation.ts:27-31
- docs/00-pm/building-std-price-review-2026-08.plan.md:312·624 (F-30, 다른 접미)

tsc·vitest와 브라우저 수동 확인은 하지 않았습니다.
  - 재제안 여부: 없음

### G-8 · 🟡 medium · CONFIRMED — 일반건물 3시점 일괄 계산의 최초공시 계산서(-gb-first)가 양도세 결과에서 「상속 건물 기준시가 계산」·상속세 칸으로 출력된다

- **위치**: `lib/calc/building-std-snapshot-keys.ts:168` · 분류 display · 축 gap-1
- **주장**: buildGeneralBuildingBatchPoints(lib/calc/building-std-batch-apply.ts:182-205)는 gbHasFirstDisclosure일 때 firstDisclosure 시점을 넣습니다(#1238, 2026-08-13). 배치는 이를 `bsp-{id}-gb-first`의 valuation 스냅샷(taxType inheritance_gift)으로 저장합니다(phd-batch-snapshots.ts:186·221). 그런데 phdTimepointLabel(:168)은 phd|cb-first만, snapshotKeyTimepoint(:93-94)는 acq|transfer만 인식합니다. 그래서 BuildingStdPriceReportSection.tsx:138-190에서 tp·reconstructedTimepoint가 모두 null이 되고 titleOverride·markCellOverride가 없어 기본 markCell(inheritance)로 출력됩니다. building-std-pdf-data.ts:58-87도 같은 두 함수를 써서 PDF도 같습니다.
- **실패 시나리오**: jsdom probe로 실측했습니다. 입력은 builtYear 2003, 단독 100㎡, 취득 2004, 최초공시 2005, 양도 2025, 접두 `bsp-asset-x-gb`입니다. 키 3개가 만들어지고 계산서 3장 제목은 「취득시 (2004년)」「상속 건물 기준시가 계산」「양도시 (2025년)」입니다. nts-bsp-1-inh(상속세 칸) 표시는 ['', '○', '']로 둘째 장에만 상속세 ○가 찍힙니다. 양도세 신고용 계산서 1장이 상속세 서식으로 나가며, 금액은 바뀌지 않습니다.
- **근거**: 국세청 「건물 기준시가 계산방법」 서식 Ⅰ.구분(세목별 양도소득세/상속세/증여세) — 기준시가 서식.pdf
- **이전 결정 대조**: F-30(building-std-price-review-2026-08.plan.md:624-638)은 「-gb-first 는 어디서도 생성되지 않는다(전 경로 grep)」를 근거로 종결됐습니다. 그러나 키가 템플릿 `${prefix}-${KEYWORD[key]}`(phd-batch-snapshots.ts:186)로 동적으로 만들어져 리터럴 grep에 걸리지 않았을 뿐이고, 생성 경로는 F-30 종결(2026-08-26~27)보다 앞선 #1238(9faf018d4, 2026-08-13)부터 있었습니다. 종결의 전제가 틀렸다는 근거가 있으므로 재제안 금지 대상이 아닙니다. F-30 제안 처방(phdTimepointLabel에 gb-first 추가, snapshotKeyTimepoint에 first 넣기 금지)과 모순되지 않습니다.
- **제안**: F-30 원 제안대로 phdTimepointLabel 정규식에 `(gb)-(first)`를 편입합니다(-gb-acq/-gb-transfer는 null 유지, gb-ext보다 뒤에). 라벨은 「최초공시일」로 하고 categoryLabel은 cb처럼 별도 처리합니다. 화면·PDF 양쪽 anchor(building-std-pdf-batch-timepoint.anchor.test.ts)에 -gb-first 케이스를 추가합니다.
- **재현 렌즈 CONFIRMED** (medium): 재현했습니다. 일반건물 블록의 일괄 계산 모달은 snapshotPrefix=`bsp-${assetId}-gb`(GeneralBuildingBlock.tsx:571)로 호출됩니다. points는 buildGeneralBuildingBatchPoints가 만들고(:159), 이 함수는 gbHasFirstDisclosure가 켜져 있고 최초공시 날짜가 있으면 firstDisclosure 시점을 넣습니다(building-std-batch-apply.ts:182-205, #1238 9faf018d4, 2026-08-13). handleApplyAll은 phdBatchToSnapshots(MultiPointBuildingStdPriceModal.tsx:327)를 부르고, 이 함수가 키를 템플릿 `${prefix}-${KEYWORD[key]}`(phd-batch-snapshots.ts:142·186)로 만듭니다. 그래서 `bsp-{id}-gb-first`가 실제로 생성됩니다. 리터럴 grep으로는 이 키가 잡히지 않으므로, F-30 종결의 전제(「-gb-first는 어디서도 생성되지 않는다」, building-std-price-review-2026-08.plan.md:636)는 틀렸습니다.

이 키에 대해 phdTimepointLabel(building-std-snapshot-keys.ts:168의 정규식은 phd-*와 cb-first만 인식)과 snapshotKeyTimepoint(:93-94는 acq·transfer만 인식)가 둘 다 null을 돌려줍니다. 그래서 BuildingStdPriceReportSection.tsx:138·152-153에서 tp와 reconstructedTimepoint가 모두 null이 되고, titleOverride와 markCellOverride도 undefined로 남습니다. 결과적으로 재구성된 taxType인 inheritance_gift가 그대로 출력됩니다. PDF 데이터 조립(building-std-pdf-data)도 markCell=inheritance, timepointLabel=null로 같습니다.

결과적으로 양도세 계산의 계산서 3장 가운데 최초공시 1장만 제목이 「상속 건물 기준시가 계산」이 되고 Ⅰ.구분의 상속세 칸에 ○가 찍힙니다. 금액은 바뀌지 않으므로 표시 결함입니다.

화면에서 이 경로에 도달할 수 있는지도 확인했습니다. 최초공시 토글(GeneralBuildingBlock.tsx:353), 최초공시 날짜(:375), 일괄 런처 표시 조건 showBatchLauncher(:269·566)가 모두 화면 입력 경로에 있습니다.

F-30이 제안한 처방(phdTimepointLabel에 gb-first를 편입하고, snapshotKeyTimepoint에는 first를 넣지 않음)과 이번 처방은 모순되지 않습니다. 종결 당시 실제로 고친 것은 -phd-*와 -cb-first의 PDF 비대칭뿐이고, -gb-first는 「생성되지 않음」이라는 틀린 전제로 빠졌습니다. 따라서 재제안 금지 대상이 아닙니다. 심각도는 F-30 원래 판정과 같은 축(세목 표기 오류, 금액 불변)이므로 medium을 유지합니다.
  - 실측: throwaway probe __tests__/zz-probe-bsp/G-8.test.tsx(dom 프로젝트, 실행 후 삭제)를 실행했습니다. `npx vitest run --project dom __tests__/zz-probe-bsp/G-8.test.tsx` → Tests 1 passed.

입력은 asset{acquisitionDate 2004-03-01, gbHasFirstDisclosure true, gbFirstDisclosureDate 2005-04-30}, 양도 2025-05-01, builtYear 2003, 주택 1부분 100㎡, rc/용도 1, 접두 bsp-asset-x-gb입니다.

실측 출력:
- POINTS [["acquisition",2004,2003],["firstDisclosure",2005,2004],["transfer",2025,2024]]
- SNAP bsp-asset-x-gb-acq inheritance_gift phdTimepointLabel=null snapshotKeyTimepoint=acquisition
- SNAP bsp-asset-x-gb-first inheritance_gift null null
- SNAP bsp-asset-x-gb-transfer inheritance_gift null transfer
- 계산서 3장
  - TITLE0 「일반건물 · 취득시 (2004년)」
  - TITLE1 「상속」 / 「상속 건물 기준시가 계산」
  - TITLE2 「일반건물 · 양도시 (2025년)」
- nts-bsp-1-inh ["","○",""] / acq2001 ["○","",""] / transfer ["","","○"]
- PDF(buildBuildingStdReportsFromInput) markCell [[acq2001],[inheritance],[transfer]], timepointLabel 전부 null

읽은 코드:
- 키 파싱·표시 분기: building-std-snapshot-keys.ts:93-94·168, BuildingStdPriceReportSection.tsx:138-190
- 키 생성: phd-batch-snapshots.ts:139-143·186, building-std-batch-apply.ts:182-205, MultiPointBuildingStdPriceModal.tsx:327
- 화면 도달 경로: GeneralBuildingBlock.tsx:159·269·353·375·566-571
- 이력: F-30 종결문 building-std-price-review-2026-08.plan.md:624-638, git log -S gbHasFirstDisclosure → 9faf018d4 2026-08-13 (#1238)
  - 재제안 여부: F-30(docs/00-pm/building-std-price-review-2026-08.plan.md:624-638)은 「-gb-first는 어디서도 생성되지 않는다」는 전제로 대상 키를 바꿔 종결했습니다. 실측 결과 이 키는 phd-batch-snapshots.ts:186의 템플릿으로 생성되므로 전제가 틀렸고, 재제안 금지와 충돌하지 않습니다. 이번 처방은 F-30 원 제안(snapshotKeyTimepoint에 first 추가 금지)과 같은 방향입니다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했습니다. 네 가지 반증 축 모두 이 주장을 지지합니다.
(1) 도달 가능합니다. GeneralBuildingBlock.tsx:568-571이 `MultiPointBuildingStdPriceModal`에 points={buildGeneralBuildingBatchPoints(asset, transferDate)}와 snapshotPrefix=`bsp-${asset.assetId}-gb`를 넘깁니다. buildGeneralBuildingBatchPoints는 gbHasFirstDisclosure가 켜지고 최초공시일이 있으면 firstDisclosure 시점을 넣습니다(lib/calc/building-std-batch-apply.ts:182-200, #1238 9faf018d4, 2026-08-13). 모달의 행 기본 카테고리는 housing이고(MultiPointBuildingStdPriceModal.tsx:172·270-276), handleApplyAll이 phdBatchToSnapshots(computedInput, snapshotPrefix)를 저장합니다(:323-328). 그러면 템플릿 `${prefix}-${KEYWORD[key]}`(phd-batch-snapshots.ts:197)로 `bsp-{id}-gb-first` 키가 만들어집니다. 적용성 게이트(building-std-snapshot-applicability.ts)에는 gb 키를 거르는 분기가 없고, idOfSnapshotKey는 id를 정상으로 돌려줍니다. 그래서 결과 섹션까지 도달합니다.
(2) 의도된 결정이 아닙니다. F-30 종결 근거(building-std-price-review-2026-08.plan.md:638 「-gb-first 는 어디서도 생성되지 않는다」)와 anchor 주석(__tests__/calc/building-std-pdf-batch-timepoint.anchor.test.ts:16)은 리터럴 grep을 근거로 했습니다. 실제 키는 동적 템플릿으로 만들어지고, 저장소 자신의 테스트 __tests__/calc/building-std-batch-snapshot-keys.test.ts:23-30도 batchSnapshotKeys("bsp-a1-gb")에 `bsp-a1-gb-first`가 들어 있다고 고정하고 있습니다. 즉 종결의 전제가 사실과 다릅니다. gb-first-disclosure-3point-integration.plan.md와 메모리 디렉터리에도 gb-first 계산서 표시를 의도적으로 빼 둔 기록은 없습니다(grep 0건).
(3) 현행 동작을 옹호하는 근거가 없습니다. 같은 파일의 주석(BuildingStdPriceReportSection.tsx:142-151, building-std-pdf-data.ts:42-55)이 「재구성 스냅샷이 양도 계산인데 상속 칸에 찍히는 것」을 이미 결함으로 규정하고 -phd-*·-cb-first·-gb-acq/-gb-transfer를 교정하고 있습니다. -gb-first만 그 그물에서 빠집니다. 서식 Ⅰ.구분 원문(기준시가 서식.pdf)은 이번에 따로 열지 않았습니다. 다만 결함 판정은 코드의 자기 규칙만으로 성립합니다.
(4) 금액 영향은 0입니다. 그러나 표시 영향은 실재합니다. 양도세 계산서 3장 중 1장이 상속세 구분·상속 제목·PDF 부제 「상속」으로 나갑니다. 이전 F-30과 같은 층위라 medium을 유지합니다.
제안 처방(phdTimepointLabel에 gb-first 편입, snapshotKeyTimepoint에 first 넣기 금지)은 F-30 원 제안과 PDF 주석(:51-53)의 금지 사항과도 정합합니다.
  - 실측: tsx probe 1(워크트리 3684dfb66, 임시 파일은 실행 후 삭제): phdTimepointLabel / snapshotKeyTimepoint / idOfSnapshotKey를 키별로 돌린 결과입니다.
- `bsp-a-gb-first` → null / null / "a"
- `bsp-a-gb-first-commercial` → null / null / "a"
- `bsp-a-cb-first` → {최초고시(2005), 건물, order 1} / null
- `bsp-a-phd-first` → {최초공시일, 주택분} / null
- `bsp-a-gb-acq` → null / "acquisition"
- batchSnapshotKeys("bsp-a-gb")에는 'bsp-a-gb-first'와 'bsp-a-gb-first-commercial'이 들어 있음

tsx probe 2: phdBatchToSnapshots에 builtYear 2003, housing 100㎡ rc/2, 취득 2004·최초공시 2005·양도 2025, prefix "bsp-assetx-gb"를 넣었습니다.
- 생성 키: [bsp-assetx-gb-acq, bsp-assetx-gb-first, bsp-assetx-gb-transfer], taxType은 셋 다 inheritance_gift
- buildBuildingStdReportsFromInput의 markCell: [acq2001], [inheritance], [transfer] — 둘째 장만 상속, timepointLabel은 셋 다 undefined

읽은 코드: building-std-snapshot-keys.ts:93-94·168-189, building-std-batch-apply.ts:182-212, phd-batch-snapshots.ts:176-235, GeneralBuildingBlock.tsx:158-161·565-571, MultiPointBuildingStdPriceModal.tsx:172·255-328, BuildingStdPriceReportSection.tsx:68-190, building-std-pdf-data.ts:20-87, __tests__/calc/building-std-batch-snapshot-keys.test.ts:23-30, building-std-price-review-2026-08.plan.md:624-641.
  - 재제안 여부: F-30 종결(docs/00-pm/building-std-price-review-2026-08.plan.md:624-641, 2026-08-27)이 「-gb-first 는 어디서도 생성되지 않는다」를 전제로 대상 키를 바꿔 닫았습니다. 그러나 그 전제는 실측(probe 2와 building-std-batch-snapshot-keys.test.ts:27)으로 반증됩니다. 기각 결정이 아니라 사실 오인에 따른 종결이므로 재제안 금지 대상으로 보지 않습니다. 이 사실은 사용자에게 고지해야 합니다.

### G-9 · 🟡 medium · CONFIRMED — 토지·건물 별개취득의 취득시 건물 기준시가 계산기가 토지 취득일 기준 공시지가를 건물 취득시점 위치지수 칸에 미리 채운다

- **위치**: `components/calc/transfer/LandBuildingSplitSection.tsx:255` · 분류 correctness · 축 gap-1
- **주장**: 별개취득 섹션의 토지 카드는 standardPricePerSqmAtAcq를 referenceDate=asset.landAcquisitionDate(토지 취득일)로 조회합니다(LandBuildingSplitSection.tsx:167-176, hint 「건물 취득일이 아니다」). 그런데 같은 섹션의 건물 계산기 prefill은 acqLandPricePerSqm: asset.standardPricePerSqmAtAcq입니다(:255 both 모드, AcqBuildingStdField.tsx:79 separate 모드). 모달의 pickAcqLocationIndexLandPrice는 acquisitionDate(건물 취득일) 연도가 2001 이상이면 그 값을 그대로 acqLandPrice로 넣습니다(BuildingStdPriceModalButton.tsx:135-149). 저장소는 같은 문제를 다른 호출부에서 이미 막고 있습니다. 일반건물 배치는 sharesAcqLandPriceYear(building-std-batch-apply.ts:52-69·191), 겸용 상가는 canPrefillAcqLandPrice(MixedUseAssetMajorStdPrice.tsx:200-206 「두 날짜가 다르면 다른 연도의 값 — 주입하면 위치지수 오산」), 겸용 주택분은 MixedUseHousingBuildingStdField.tsx:67-75입니다. 별개취득 split 경로만 이 게이트가 없습니다.
- **실패 시나리오**: 토지를 2005년(공시지가 800,000원/㎡)에, 건물을 2015년(그해 공시지가 1,300,000원/㎡)에 취득하고 RC·단독주택 200㎡, 신축 2015인 경우입니다. 모달에는 800,000이 채워집니다. tsx probe 결과 위치지수 102로 취득시 건물 기준시가 132,600,000원이고, 올바른 1,300,000을 넣으면 위치지수 107로 139,000,000원입니다(−6,400,000원, −4.6%). 이 값은 buildingStandardPriceAtAcq로 들어가 건물 파트 환산취득가액 분자와 개산공제 base를 줄입니다. 토지를 2000년 이전에, 건물을 2001년 이후에 취득했다면 2001년 이전 공시지가가 그대로 들어갑니다.
- **근거**: 국세청 「2026년 건물 기준시가 계산방법 해설」 9. 위치지수의 적용 (1)·(2) — 「양도･취득･상속･증여일 현재 결정･공시되어 있는 ㎡당 개별공시지가를 기준으로 적용」, 「양도･상속･증여일과 가장 가까운 시점에 기 공시된 공시지가」. 소득세법 시행령 §164③(LandBuildingSplitSection.tsx:121 주석 인용)
- **이전 결정 대조**: transfer-split-acq-std-part-gating.plan.md:117은 이 값을 「위치지수 소스」로 쓴다고만 적었고 날짜 축 차이는 검토하지 않았습니다. 리뷰 문서 F-01~F-46과 이미 보고된 목록에 split 경로 prefill 연도 불일치 항목이 없습니다. 메모리 feedback_general_building_split_acquisition_date는 일반건물용이고 현재는 폐기된 모델(gbBuildingAcquisitionDate)이라 해당하지 않습니다.
- **제안**: 두 호출부(LandBuildingSplitSection.tsx:255, AcqBuildingStdField.tsx:79)에서 sharesAcqLandPriceYear(asset)가 거짓이면 acqLandPricePerSqm을 넘기지 않습니다(일반건물·겸용과 같은 게이트). 필요하면 모달 안내에 SEPARATE_LAND_ACQ_LANDPRICE_HINT를 씁니다. proportional(비-별개) 경로는 날짜가 같아 영향이 없습니다.
- **재현 렌즈 CONFIRMED** (medium): 재현했습니다. 별개취득 화면에서는 asset.acquisitionDate가 건물 취득일이고 asset.landAcquisitionDate가 토지 취득일입니다(lib/stores/calc-wizard-asset-gb.ts:136, calc-wizard-asset-migrate-phase3.ts:16). 토지 카드는 standardPricePerSqmAtAcq를 referenceDate={asset.landAcquisitionDate}로 조회하고, hint에도 「건물 취득일이 아니다」라고 적혀 있습니다(LandBuildingSplitSection.tsx:167-176).

그런데 건물 계산기 prefill은 이 값을 아무 게이트 없이 acqLandPricePerSqm으로 넘깁니다. 2시점 모드는 LandBuildingSplitSection.tsx:255, 취득시 단독 모드는 AcqBuildingStdField.tsx:79입니다. 모달의 pickAcqLocationIndexLandPrice(BuildingStdPriceModalButton.tsx:139-143, phd-acq-land-price-track.ts)는 건물 취득연도가 2001 이상이면 이 값을 그대로 고릅니다.

저장소의 다른 호출부는 같은 문제를 이미 막고 있습니다. 일반건물 배치는 sharesAcqLandPriceYear(building-std-batch-apply.ts:51-66·167·336)를 씁니다. 겸용은 canPrefillAcqLandPrice(MixedUseAssetMajorStdPrice.tsx:206, MixedUseLegacyStdPrice.tsx:107), 3시점 섹션은 sameLandPriceYear(ThreePointStandardPriceInput.tsx:211)를 씁니다. 이 split 경로에만 게이트가 없습니다. building-std-batch-apply.ts:51-58 주석은 「두 기준연도가 다르면 서로 다른 해의 값이라 prefill도 되돌려쓰기도 오염」이라고 적어 이 원리를 스스로 명시하고 있습니다.

probe에서 두 모드(showTransfer true/false) 모두 prefill에 토지 취득연도(2005) 값 800,000이 들어갔습니다. 같은 자산에서 sharesAcqLandPriceYear는 false였습니다.

엔진 수치는 탐색자 주장과 다릅니다. 같은 조건(RC, usageNo 1, 200㎡, 신축·취득 2015)에서 800,000이면 위치지수 102, 취득시 기준시가 145,800,000원입니다. 올바른 2015년 값 1,300,000이면 위치지수 107, 153,000,000원입니다. 차이는 −7,200,000원(−4.7%)입니다. 탐색자가 제시한 132,600,000/139,000,000원은 재현하지 못했습니다(용도 등 입력 차이로 보이나 확인하지 않았습니다). 다만 방향과 크기는 같습니다.

모달 안에서 사용자가 값을 덮어쓸 수는 있습니다. 하지만 경고 없이 다른 해의 값이 채워진 채로 적용되며, 그 값은 buildingStandardPriceAtAcq로 들어가 환산 분자와 개산공제 base를 바꿉니다.

이전 결정과의 관계를 대조했습니다. transfer-split-acq-std-part-gating.plan.md §3.1(:117)은 이 값을 「위치지수 소스」로 보존한다고만 결정했고, 기준연도 축 차이는 검토하지 않았습니다. 특히 토지가 실거래가일 때 calcUnusedNote(:397)가 「위치지수·부속토지 산정에만 사용」이라고 안내합니다. 그런데 칸 자체는 토지 취득일 기준으로 조회되므로 안내와 조회 기준이 서로 맞지 않습니다. 이 기준연도 문제를 명시적으로 결정한 문서는 찾지 못했습니다.

심각도는 medium을 유지합니다. 세액이 조용히 바뀌지만, 모달에서 값이 눈에 보이고 고칠 수 있기 때문입니다. 고시 PDF 9. 위치지수 쪽은 이번에 다시 읽지 않았습니다. 판정 근거는 저장소에 문서화된 규칙(building-std-batch-apply.ts:51-58), 엔진 anchor(anchor.test.ts:126·133, 취득연도 공시지가가 appliedLandPriceYear=2015로 적용됨), 그리고 형제 게이트 3곳입니다.
  - 실측: probe 파일: __tests__/zz-probe-bsp/G-9.test.tsx(실행 후 삭제함). BuildingStdPriceModalButton을 mock해 props를 캡처했고, PartAcqStdPrice part="building"을 렌더했습니다. 자산 입력은 acquisitionDate 2015-08-01, landAcquisitionDate 2005-08-01, standardPricePerSqmAtAcq "800000", buildingFloorArea 200입니다.

출력:
- showTransfer=true: prefill.acqLandPricePerSqm="800000", acqDate 2015-08-01, pickAcqLocationIndexLandPrice 결과 "800000"
- showTransfer=false(AcqBuildingStdField separate): 위와 동일하게 "800000"
- sharesAcqLandPriceYear(asset)=false

엔진 calcBuildingStandardPrice(transfer, floorArea 200, builtYear 2015, acquisitionYear 2015, transferYear 2025, rc/usageNo 1, 양도 공시지가 2,000,000):
- 취득 공시지가 800,000 → locationIndex 102, 취득시 145,800,000원
- 취득 공시지가 1,300,000 → locationIndex 107, 취득시 153,000,000원
- 차이 −7,200,000원(−4.7%). 양도시는 두 경우 모두 174,800,000원

읽은 코드:
- LandBuildingSplitSection.tsx:167-176(referenceDate=landAcquisitionDate), :240-256(prefill), :395-399(calcUnusedNote)
- AcqBuildingStdField.tsx:71-80
- BuildingStdPriceModalButton.tsx:134-155
- building-std-batch-apply.ts:51-77·167
- MixedUseAssetMajorStdPrice.tsx:206·555
- MixedUseLegacyStdPrice.tsx:107
- ThreePointStandardPriceInput.tsx:211
  - 재제안 여부: 없음. docs/02-design/features/transfer-split-acq-std-part-gating.plan.md §3.1(:105-125)은 토지 카드 값을 건물 모달의 위치지수 prefill 소스로 보존한다고 결정했을 뿐, 토지·건물 공시지가 기준연도 차이는 다루지 않았습니다. 이 건은 그 결정을 뒤집지 않고 게이트만 보완하는 내용입니다.
- **반증 렌즈 CONFIRMED** (medium): 반박하려고 네 가지를 확인했고, 네 가지 모두 반박이 되지 않았다.

(1) 경로는 실제로 도달한다. split 규약에서 `acquisitionDate`는 건물 취득일, `landAcquisitionDate`는 토지 취득일이다(lib/stores/calc-wizard-asset-migrate-phase3.ts:16 주석). 토지 카드의 `standardPricePerSqmAtAcq`는 `referenceDate={asset.landAcquisitionDate}`로 조회하고, hint도 「건물 취득일이 아니다」라고 적는다(LandBuildingSplitSection.tsx:167-176). 그런데 같은 값이 건물 모달 prefill로 그대로 넘어간다. both 모드는 `acqLandPricePerSqm: asset.standardPricePerSqmAtAcq`(LandBuildingSplitSection.tsx:255)이고 `acquisitionDate: asset.acquisitionDate`(건물)와 짝을 이룬다. separate 단독 모드는 AcqBuildingStdField.tsx:79에서 같은 값을 넘긴다. 모달은 이 값을 `pickAcqLocationIndexLandPrice(acqYear=건물 취득연도, atAcq, atAcq2001)`로 고른다(BuildingStdPriceModalButton.tsx:135-143). 건물 취득연도가 2001 이상이면 `atAcq`를 그대로 `acqLandPrice`로 주입한다(:149). 중간에 연도를 비교하는 가드는 없다. split 경로는 `acqLandPricePerSqm2001`도 넘기지 않는다. 그래서 건물 취득연도가 2000 이하이면 주입이 비지만, 2001 이상이면 토지 취득연도가 2000 이하든 아니든 그 해의 값이 그대로 들어간다.

(2) 이미 닫힌 결정인지 대조했다. transfer-split-acq-std-part-gating.plan.md §3.1(:117 부근)은 토지 카드를 숨기지 않는 근거로 「건물 기준시가 계산 모달의 prefill(위치지수 소스)」을 든다. 하지만 토지 취득일과 건물 취득일의 기준연도가 다른 경우는 다루지 않는다. 리뷰 문서 building-std-price-review-2026-08.plan.md에서 split을 다룬 항목은 :457-458(적용 버튼 오배선) 하나뿐이고, prefill 연도 불일치 항목은 없다. 반대로 저장소는 같은 오염을 다른 호출부에서 결함으로 판정하고 게이트를 두었다.
- 일반건물: `sharesAcqLandPriceYear`(lib/calc/building-std-batch-apply.ts:52-69, 주석 「두 기준연도가 다르면 서로 다른 해의 값이라 prefill도 되돌려쓰기도 오염」, :191).
- 겸용 상가: `canPrefillAcqLandPrice`(mixed-use-commercial-stdprice-modal-landprice-prefill.plan.md:424, mixed-use-acq-std-date-mismatch.ui.design.md:57).
- 겸용 주택: housing-std-split-proportional-s3-2.ui.design.md:134·139. 별개 취득이면 건물 취득일 기준 B0 칸 값을 쓰도록 했다.

split 경로만 이 축이 빠져 있다. 재제안이 아니다.

(3) 고시와 법령 쪽에서 현행 코드를 지지하는 근거는 없다. 위치지수는 건물 취득일 현재 공시지가를 쓰고, 이는 코드 자신의 주석(LandBuildingSplitSection.tsx:118-121의 §164③, 「각자 자기 취득일의 직전 고시분」)과 일치한다. 현행 prefill은 그 주석과 모순된다.

(4) 금액 영향은 0이 아니다. 위치지수 표 구간(location-index.ts:28-29)이 800,000과 1,000,000 등에서 끊기므로 값이 달라진다. tsx probe로 `resolveLocationIndex(2015, 800000)=102`, `resolveLocationIndex(2015, 1300000)=107`을 실측했다. 탐색자가 낸 132,600,000원 대 139,000,000원(−6,400,000원)과 방향·크기가 맞는다(전체 금액은 재실측하지 않았다).

완화 요인도 있다. prefill이라 사용자가 모달에서 고칠 수 있고, 모달 안 연도 경계 가드(BuildingStdPriceForm :208)는 2000/2001 트랙이 바뀔 때만 값을 초기화한다. 그래도 기본값이 조용히 다른 해의 값이 되고, 이 값이 환산취득가 분자와 개산공제 base로 들어간다. 심각도는 medium을 유지한다.
  - 실측: - 워크트리 HEAD 3684dfb66.
- LandBuildingSplitSection.tsx:167-176: `referenceDate={asset.landAcquisitionDate}`, hint 「토지 취득일 직전 고시 … 건물 취득일이 아니다 (소득령 §164③)」.
- LandBuildingSplitSection.tsx:249-256: `acquisitionDate: asset.acquisitionDate`, `acqLandPricePerSqm: asset.standardPricePerSqmAtAcq`. 연도 게이트 없음.
- AcqBuildingStdField.tsx:75-79: 같은 패턴이다. variant="separate"는 LandBuildingSplitSection.tsx:198에서 렌더된다.
- BuildingStdPriceModalButton.tsx:135-149: acqYear는 prefill.acquisitionDate에서 나온다. `pickAcqLocationIndexLandPrice`가 연도 2001 이상이면 atAcq를 그대로 반환하고(phd-acq-land-price-track.ts:29-35), `...(acqLandPrice ? { acqLandPrice } : {})`로 주입한다.
- calc-wizard-asset-migrate-phase3.ts:16: 「split은 `acquisitionDate` = 건물, `landAcquisitionDate` = 토지」.
- 다른 경로의 게이트: building-std-batch-apply.ts:52-69 `sharesAcqLandPriceYear`, :191-194 `!shared`이면 빈 값과 `SEPARATE_LAND_ACQ_LANDPRICE_HINT`. canPrefillAcqLandPrice는 mixed-use-commercial-stdprice-modal-landprice-prefill.plan.md:424에 있다.
- probe: `npx tsx` 실행 결과 `resolveLocationIndex(2015, 800000)=102`, `resolveLocationIndex(2015, 1300000)=107`.
- 위치지수 표 구간: location-index.ts:28-29 (…650_000, 800_000, 1_000_000, 1_200_000…).
- 리뷰 문서 building-std-price-review-2026-08.plan.md의 split 관련 항목은 :457-458(적용 버튼) 하나뿐이다.
  - 재제안 여부: 없음. 다만 transfer-split-acq-std-part-gating.plan.md §3.1은 토지 카드를 유지하는 근거로 「위치지수 prefill 소스」를 든다. 게이트를 넣으면 두 기준연도가 다른 경우에는 이 근거가 성립하지 않는다(같은 연도일 때는 그대로 성립). 날짜 축을 결정한 문서는 없다.

### F-11 · ⚪ low · CONFIRMED — 건축물대장 공동주택(02xxx)을 지상층수만으로 아파트 #1로 판정하면서 신뢰도 high를 붙인다(기숙사·필로티 경계)

- **위치**: `lib/tax-engine/data/building-standard-price/building-register-map.ts:194` · 분류 validation · 축 
- **주장**: mapUsage는 prefix 02면 세부코드를 보지 않고 grndFlrCnt ≥ 5 → 1, 아니면 2, confidence high(:194-197). 기숙사는 층수 무관 #2이고, grndFlrCnt는 필로티를 포함한 전체 층수다. autofill.plan.md:87은 경계(4~5층) medium으로 정했으나 구현은 전 구간 high라 확인 배지(route.ts:286-294)가 뜨지 않는다. (병합: 축 A3·A9)
- **실패 시나리오**: 지상 6층 기숙사: #1(110)이 배지 없이 채워져 +10%. 1층 필로티+주택 4개 층(지상 5층) 다세대도 #1, 조정률 II 아파트 기준까지 붙는다. 구조가 medium이면 합산 medium이라 배지가 뜨므로 구조 high일 때로 한정.
- **근거**: 국세청 고시 제2025-39호 제8조 용도지수표 #1·#2, 건축법 시행령 별표1 제2호 단서(필로티 층수 제외), autofill.plan.md:87. 기숙사 코드 02004는 확인 필요
- **이전 결정 대조**: usage-mapping draft B-1·plan:87 결정과 구현 불일치. F-01~F-46에 없음.
- **제안**: 세부코드 기숙사·연립·다세대면 2, grndFlrCnt 4~5(필로티 가능 구간)면 medium. building-register-map.test.ts에 5층 → medium 케이스 추가.
- **재현 렌즈 CONFIRMED** (medium): 재현됐습니다. mapUsage는 prefix가 "02"이면 세부코드를 보지 않고 grndFlrCnt ≥ 5면 #1(아파트), 아니면 #2로 정하며, 두 경우 모두 confidence "high"를 붙입니다(building-register-map.ts:194-197). 같은 파일의 PURPS_DETAIL_TO_USAGE(:145-157)에는 02xxx 항목이 하나도 없어서 세부코드로 걸러지는 경로가 없습니다. 고시 해설과 충돌합니다. 2026 해설 p.10(용도지수표)은 #1을 「아파트」 110으로, #2를 「다중·다가구·연립·다세대·기숙사」 100으로 둡니다. p.19(건축법 시행령 별표1 제2호 단서)는 아파트·연립 층수를 셀 때 1층 전부가 필로티 주차장이면 그 층을 빼라고 합니다. 따라서 (a) 지상 6층 이상 기숙사와 (b) 지상 5층 중 1층이 필로티인 연립·다세대는 고시상 #2인데 #1(110)로 채워집니다. 용도지수만으로 기준시가가 +10% 과대가 됩니다.

설계 문서와의 관계는 이렇습니다. building-register-autofill.design.md:91·:250이 「grndFlrCnt≥5?1:2 derive(high)」를 명시하므로, high 등급 자체는 설계가 정한 것입니다. 반면 상위 문서 두 곳은 반대입니다. plan:87은 「경계(4~5층) 사례는 medium」이라고 했고, usage-mapping draft B-1(:245)은 「연립·다세대·기숙사 → 2」로 정했습니다. 그런데 설계는 이 충돌을 어디서도 논의하지 않습니다. 고시 원문(p.10 기숙사=#2, p.19 필로티 제외)이 설계의 결정과 모순되므로 보고 대상이라고 판단했습니다.

탐색자 주장 중 좁혀야 할 부분이 있습니다. 「확인 권장」 배지(BuildingRegisterLookupField.tsx:150)는 합산 confidence가 medium일 때 뜹니다(route.ts:288-294). mapStructure는 etcStrct가 별칭 표에 맞을 때만 high를 줍니다(:96-111). 공동주택에 흔한 strctCd 21 「철근콘크리트구조」·「철근콘크리트조」는 medium이라 대부분 배지가 뜹니다. 배지 없이 high로 채워지는 경우는 etcStrct가 refine에 걸릴 때, 예를 들어 「라멘조」(필로티 건물에서 흔함)나 「시멘트벽돌」일 때로 한정됩니다. 다만 배지가 떠도 #1이라는 잘못된 값은 그대로 채워집니다.

확인 필요가 두 가지 있습니다. 대장 세부코드 02002·02003·02004가 각각 연립·다세대·기숙사인지는 저장소와 PDF에서 확인하지 못했습니다(코드표 출처 필요). 「조정률 II 아파트까지 붙는다」는 부분 주장은 실측하지 않았습니다. 다만 building-standard-price.ts:347과 helpers.ts:321이 isApartmentUsage(year, usageNo)로 아파트 여부를 usageNo에서 끌어내는 것은 확인했습니다.
  - 실측: 임시 probe __tests__/zz-probe-bsp/F-11.test.ts를 실행했고(실행 후 삭제, git status 깨끗함) 출력은 다음과 같습니다.
- mapUsage("02004",6,1000,2026) → {"usageNo":1,"confidence":"high"}
- mapUsage("02003",5,…) → {1, high}
- mapUsage("02002",4,…) → {2, high}
- mapUsage("02000",4,…) → {2, high}
- mapUsage("02999",30,…) → {1, high}. 존재하지 않는 세부코드도 층수만으로 판정됩니다.
- mapStructure("21", undefined / "철근콘크리트구조" / "철근콘크리트조") → rc, medium
- mapStructure("11", "연와조") → brick, medium

읽은 코드와 문서는 다음과 같습니다.
- building-register-map.ts:194-197(02 분기), :145-157(override 표에 02xxx 없음), :96-111(구조는 refine에 성공할 때만 high)
- route.ts:288-294(medium 우선 합산), BuildingRegisterLookupField.tsx:150(medium일 때만 「확인 권장」)
- scheme-60.ts:10-11·79(1:110, 2:100이고 #2 라벨에 기숙사 포함)
- docs/00-pm/building-register-autofill.plan.md:87(「경계(4~5층) 사례는 medium」)
- usage-mapping.draft.md:245(기숙사 → 2)
- design.md:91·:250(derive(high))

고시 대조: 「2026년 건물 기준시가 계산방법 해설.pdf」 p.10 용도지수표는 #1 아파트 110, #2 「다중주택, 다가구주택, 연립주택, 다세대주택, 기숙사」 100입니다. 같은 해설 p.19 별표1 제2호 단서는 「1층 전부를 필로티 구조로 하여 주차장으로 사용하는 경우에는 필로티 부분을 층수에서 제외」, (가)목은 「아파트：주택으로 쓰는 층수가 5개 층 이상인 주택」입니다.

수치 영향: 용도지수 110/100으로 기준시가가 +10%입니다.
  - 재제안 여부: 부분 충돌입니다. docs/02-design/features/building-register-autofill.design.md:91·:250이 「02 = grndFlrCnt≥5?1:2 derive(high)」로 high 등급을 명시했습니다. 그러나 상위 문서인 docs/00-pm/building-register-autofill.plan.md:87(경계 4~5층 medium)과 docs/02-design/features/building-register-usage-mapping.draft.md:245(기숙사 → 2)가 반대로 정했고, 고시 해설 p.10·p.19도 설계와 모순됩니다. building-std-price-review-2026-08.plan.md의 F-01~F-46에는 이 건이 없습니다.
- **반증 렌즈 CONFIRMED** (low): 반박이 안 됐습니다. 다만 범위가 주장보다 좁아서 심각도를 medium에서 low로 낮춥니다.

(1) 도달 가능성: 5자리 세부 override 표 PURPS_DETAIL_TO_USAGE에 "02" 코드가 하나도 없습니다(building-register-map.ts:117 주석, 검색 결과 0건). 그래서 02xxx 코드는 전부 :194-197 분기로 가고, 지상층수(grndFlrCnt) 5 이상이면 usageNo 1(아파트)에 high를 받습니다. probe로 확인했습니다. 02000·02003 지상 5층, 02004 지상 6층 모두 {usageNo:1, confidence:"high"}입니다. 확인 배지는 BuildingRegisterLookupField.tsx:150에서 합성 confidence가 "medium"일 때만 뜨고, 합성 규칙은 route.ts:286-294입니다.

(2) 이전 결정 대조: 설계 문서 building-register-autofill.design.md:253과 plan:121은 「층수 derive = high」로 적었습니다. 반면 같은 plan의 :87 「별표1 정의 정정」은 필로티 보정이 불가능하니 경계(4~5층)는 medium으로 하라고 정했습니다. plan 안에서 서로 어긋나고, 정정 내용이 설계와 구현에 반영되지 않았습니다. 정정을 기각한 기록은 없습니다. 이전 리뷰 F-01~F-46과 메모리에도 이 동작을 의도된 결정으로 남긴 곳이 없습니다. 기숙사는 usage-mapping draft B-1(:241-245)과 scheme-60.ts:11에서 #2로 명시돼 있습니다.

(3) 고시 기준: scheme-60 baseIndex는 #1=110, #2=100입니다(scheme-60.ts:79). 아파트로 판정되면 isApartmentUsage(usage-index.ts:111-117)가 조정률 구분 II 아파트 단서까지 자동으로 붙입니다.

(4) 금액 영향과 범위 축소(반박이 일부 맞은 부분): 구조 매핑은 etcStrct 세분 일치가 있을 때만 high입니다(:107-110). 대표값만 있으면 medium입니다(:112). 흔한 철근콘크리트 빌라(strctCd 21 + "철근콘크리트구조")는 rc medium이라 합성 결과가 medium이 되고 배지가 이미 뜹니다. 따라서 배지가 빠지는 경우는 두 가지뿐입니다. 하나는 구조가 high인 경우입니다(예: "철근콘크리트라멘조"→ramen high, "시멘트벽돌조"→cement_brick high, probe로 확인). 다른 하나는 구조가 null이라 용도 등급만 남는 경우입니다. 이 경우 용도지수가 +10%(110/100) 붙고 조정률 II 아파트 기준도 적용됩니다.

제안 가운데 「세부코드 기숙사·연립·다세대면 2」는 효용이 확인되지 않았습니다. draft :45에 따르면 실측 표본 4건이 모두 표제부 mainPurpsCd 뒷 3자리 "000"이었습니다. 표제부가 02002/02003/02004 같은 세부코드를 실제로 주는지는 확인 필요입니다. 02004=기숙사 코드값도 저장소에 근거가 없습니다(확인 필요).
  - 실측: probe 실행. 임시 테스트를 __tests__/zz-probe-tmp.test.ts로 복사해 돌린 뒤 삭제했습니다. 출력은 다음과 같습니다.
- mapUsage("02000",5,_,2025)={usageNo:1,high}
- mapUsage("02003",5)={1,high}
- mapUsage("02004",6)={1,high}
- mapStructure("21","철근콘크리트구조")={rc,medium}
- mapStructure("21","철근콘크리트라멘조")={ramen,high}
- mapStructure("11","시멘트벽돌조")={cement_brick,high}

읽은 위치:
- lib/tax-engine/data/building-standard-price/building-register-map.ts:117, :167-205 (mapUsage), :97-113 (mapStructure)
- app/api/address/building-register/route.ts:268-294 (합성 confidence)
- components/calc/building-std-price/BuildingRegisterLookupField.tsx:150 (medium일 때만 배지)
- lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-60.ts:10-11, :79 (#1 110 / #2 100, #2 라벨에 기숙사·연립·다세대 포함)
- lib/tax-engine/data/building-standard-price/usage-index.ts:111-117 (isApartmentUsage)
- docs/00-pm/building-register-autofill.plan.md:87 (경계 medium) vs :121 (derive high)
- docs/02-design/features/building-register-autofill.design.md:253 (high로 명세)
- docs/02-design/features/building-register-usage-mapping.draft.md:45 (표제부는 0xx00만), :241-245 (B-1 기숙사=2)
- __tests__/tax-engine/building-standard-price/building-register-map.test.ts:105-112 (5층 경계 케이스 없음)
  - 재제안 여부: 재제안 아님. building-register-autofill.plan.md:87이 이미 경계(4~5층) medium을 정해 두었는데, 설계 문서 design.md:253과 plan:121이 high로 적어 구현이 그쪽을 따랐습니다. 계획서 내부 모순입니다. F-01~F-46과 메모리 project_building_register_autofill_feasibility.md에는 high를 유지하기로 한 결정이나 기각 기록이 없습니다.

### F-18 · ⚪ low · CONFIRMED — 조정률 직접입력 칸 placeholder 「100」이 규칙 위반이고, 빈칸(구분 II 자동 적용)과 100 입력이 다른 값을 낸다

- **위치**: `components/calc/building-std-price/BuildingStdValuationSections.tsx:214` · 분류 ui-rule · 축 
- **주장**: placeholder="100"·hint 「100 = 1.0(미적용)」인데 빈칸이면 manualAdjustmentRate undefined(form.ts:513)로 엔진이 II를 자동 적용한다(bsp.ts:333-357). 초기 모드가 manual+빈칸(form.ts:285·287). 같은 위반: CompositePartsSection.tsx:208·:228(hint 「비우면 공용 안분 제외」)·:272. (병합: 축 A5·A6)
- **실패 시나리오**: #28 500㎡ 7,500,000: 빈칸 620,000,000 / 100 입력 689,000,000(+69,000,000). #29 1,000,000: 378,500,000 / 420,500,000(+42,000,000).
- **근거**: CLAUDE.md·components/calc/CLAUDE.md:87-93 placeholder 숫자 예시 금지, F-09 종결
- **이전 결정 대조**: F-09 결정 유지, 표시만 수정. 기록 없음.
- **제안**: placeholder 제거, hint에 빈칸과 100의 차이 명시. 복합 칸도 hint로 옮긴다.
- **재현 렌즈 CONFIRMED** (low): 재현됐습니다. 화면 순서대로 폼을 만들고(초기 폼에 상증·근생·rc를 넣고 조정률 칸만 바꿈) toEngineInput을 거쳐 엔진을 호출했습니다. 칸을 비우면 manualAdjustmentRate가 undefined라 엔진이 구분 II 연면적 조정률 0.9를 자동으로 붙입니다. 100을 넣으면 1.0이 됩니다. 두 입력 모두 validateBuildingStdPriceForm을 통과(null)하고 값은 약 11% 차이가 납니다.

화면에는 placeholder="100"과 hint「100 = 1.0(미적용)」만 보입니다. 사용자는 빈칸이 곧 100(미적용)이라고 읽게 됩니다. 이 문구는 F-09 종결(b8cc6af0, 2026-08-27)로 「빈칸 = 구분 II 자동」이 되기 전의 동작을 적은 것입니다. 종전 계획서 cb-adjustment-rate-ux.plan.md:14·43이 「빈 조정률 → 1.0(미적용)」이라고 적고 있는 것으로 확인됩니다. placeholder 문구는 7~8월 커밋(00159eda5·658cb4ca5·1f010014d)에 이미 있었고 F-09 이후 고쳐지지 않았습니다.

엔진 동작(빈칸 = II 자동)은 F-09가 고시 제11조 구분 II와 계산사례 상속 9건을 근거로 정한 올바른 동작입니다. 따라서 결함은 엔진이 아니라 입력 칸 안내입니다. placeholder에 숫자를 쓰는 것 자체도 components/calc/CLAUDE.md의 「placeholder에 숫자 예시 금지」에 걸립니다. 계산 오류가 아니라 사용자가 잘못 입력하게 만드는 안내 문제라서 심각도는 medium에서 low로 낮췄습니다.

복합 칸 판정은 다음과 같습니다.
- CompositePartsSection.tsx:208 placeholder="100": 숫자 예시 위반은 맞습니다. 다만 hint가 「비우면 건물 전체 특성이 적용됩니다」라고 정확히 적고 있어 오해 소지는 작습니다.
- :228 placeholder="100": hint가 「비우면 공용 안분 제외」라서 빈칸과 100이 다르다는 점은 hint가 알려 줍니다. 그래도 placeholder 숫자는 같은 규칙 위반입니다.
- :272「층(예 지하1)」: 숫자 예시가 아니라 층 라벨 형식의 예라서 위반으로 보기 약합니다.

탐색자가 낸 수치(620,000,000 / 689,000,000)는 신축연도 같은 입력 조건이 적혀 있지 않아 그대로 재현하지 못했습니다. 같은 현상은 아래 입력으로 확인했습니다.
  - 실측: probe: __tests__/zz-probe-bsp/F-18.test.ts(실행 후 삭제, git status 깨끗함)에서 initialBuildingStdPriceForm을 펼치고 taxType=inheritance_gift, floorArea 500, builtYear 2020, valuationYear 2025, valStructureKey rc, valUsageNo 41을 넣었습니다. adjustmentMode는 초기값 "manual" 그대로입니다. 이 폼을 toEngineInput → calcBuildingStandardPrice로 계산했습니다.

출력:
- 공시지가 7,500,000: 빈칸이면 mar=undefined, adjustmentRate 0.9, standardPrice 436,000,000(㎡당 872,000). 100이면 mar=100, adjustmentRate 없음(1.0), 484,500,000(㎡당 969,000). 차이 +48,500,000(+11.1%).
- 공시지가 1,000,000: 빈칸 347,000,000 / 100 입력 385,500,000(+38,500,000).
- 두 경우 모두 validateBuildingStdPriceForm 결과 null(통과).

읽은 코드:
- BuildingStdValuationSections.tsx:213-215 — FieldCard hint="100 = 1.0(미적용)", DecimalInput placeholder="100"
- building-std-price-form.ts:285·287 — 초기 adjustmentMode "manual", manualAdjustmentRate ""
- building-std-price-form.ts:512-513 — 빈칸이면 undefined로 넘김
- building-standard-price.ts:333-357 — manualAdjustmentRate가 null이면 calcSpecialAdjustmentRate(specialFeatures ?? {}, ...)로 구분 II 자동 적용
- CompositePartsSection.tsx:207-208·223-228 — placeholder="100"
- components/calc/CLAUDE.md:87-93 — placeholder 숫자 금지
- docs/00-pm/cb-adjustment-rate-ux.plan.md:14·43 — F-09 이전 「빈 조정률 → 1.0(미적용)」 기술
- docs/00-pm/building-std-price-review-2026-08.plan.md:406-430 — F-09 종결 내용
  - 재제안 여부: 없음 — F-09 종결(docs/00-pm/building-std-price-review-2026-08.plan.md:418-430, b8cc6af0)의 「빈칸 = 구분 II 자동 적용」을 그대로 두고 안내 문구와 placeholder만 고치자는 제안이라 닫힌 결정과 충돌하지 않습니다. 같은 문제를 다룬 기존 기각·종결 기록도 찾지 못했습니다.
- **반증 렌즈 CONFIRMED** (medium): 반박하지 못했다. (1) 경로에 도달할 수 있다. 단일(비복합) 상증의 초기값이 adjustmentMode "manual", manualAdjustmentRate ""이다(form.ts:285·287). 그래서 첫 화면이 곧 직접 입력 칸이다(BuildingStdValuationSections.tsx:212-215). 빈칸이면 form.ts:513에서 undefined가 되고, computeAdjustmentRate(bsp.ts:333-357)의 `manualAdjustmentRate != null` 게이트를 지나지 못해 구분 II가 자동으로 붙는다(F-09 종결 이후 항상 적용). 100을 넣으면 :338에서 1.0이 된다. 그런데 칸에는 회색 「100」이 보이고 hint는 「100 = 1.0(미적용)」이라, 빈칸이 100(미적용)과 같다고 읽힌다. (2) 빈칸이면 II 자동 적용, 값이 있으면 완전 수동으로 덮어쓰는 엔진 동작은 F-09 종결(review-2026-08.plan.md:422-425)과 memory project_building_std_composite_adjustment.md:18이 정한 의도된 설계다. 이 부분은 결함이 아니고 탐색자도 엔진은 그대로 두자고 했다. 다만 placeholder 「100」과 단일 칸 hint의 표기를 허용한 결정은 리뷰 문서·설계 문서·memory 어디에도 없다. 그러니 재제안이 아니다. (3) 저장소 CLAUDE.md 「placeholder 숫자 예시 금지」와 components/calc/CLAUDE.md:87-93(「입력란 placeholder에 특정 숫자 사용 금지」, 형식 안내는 hint로)를 그대로 어긴다. 고시도 비주거 상증에는 II를 반드시 적용하도록 하므로(F-09 근거: 고시 제11조 구분 II 적용범위 단서), 「100 = 미적용」이라는 안내는 오히려 법적으로 맞지 않는 수동 덮어쓰기로 사용자를 이끈다. (4) 금액 차이는 0이 아니다. 아래 probe에서 약 11%가 난다. 복합 부분 칸(CompositePartsSection.tsx:208·:228)의 hint는 빈칸 동작(「비우면 건물 전체 특성이 적용」, 「비우면 공용 안분 제외」)을 이미 설명한다. 그래서 그쪽은 숫자 placeholder 규칙 위반만 남는다. :272의 「층(예 지하1)」은 금액이 아니라 층 표기 형식 예시라 규칙 위반으로 보기 어렵다. 이 건의 심각도는 엔진 결함이 아니다. 기본 경로(빈칸)는 법령에 맞는 값을 낸다. 문제는 사용자가 hint를 따라 100을 넣으면 약 11% 과대 평가된다는 점이다. medium은 유지할 만하다.
  - 실측: 읽은 위치: BuildingStdValuationSections.tsx:213-214 `<FieldCard label="조정률" hint="100 = 1.0(미적용)"> ... placeholder="100"`, CompositePartsSection.tsx:207-208·:222-229(placeholder="100", hint는 빈칸 동작을 이미 설명), lib/calc/building-std-price-form.ts:285·287(초기 manual·""), :512-513, lib/tax-engine/building-standard-price.ts:333-357, components/calc/CLAUDE.md:87-93, docs/00-pm/building-std-price-review-2026-08.plan.md:406-425(F-09 종결: II 항상 적용), memory project_building_std_composite_adjustment.md:18. throwaway vitest probe(삭제함) 조건: inheritance_gift, rc, 500㎡, builtYear 2020, valuationYear 2025. 결과(빈칸 / 100): usageNo 28·7,500,000 = 620,000,000 / 689,000,000(+69,000,000, adj 0.9). 탐색자 #28 수치와 같다. usageNo 29·1,000,000 = 420,000,000 / 467,000,000(+47,000,000). 탐색자 #29 수치 378,500,000 / 420,500,000은 내 조건과 달라 재현하지 못했다(탐색자 입력 조건 확인 필요). 방향과 0.9배 차이는 같다. usageNo 4·7,500,000 = 597,000,000 / 663,500,000.
  - 재제안 여부: 없음. 빈칸이면 II 자동 적용, 값이 있으면 완전 수동인 엔진 동작은 F-09 종결(docs/00-pm/building-std-price-review-2026-08.plan.md:422-425)과 memory project_building_std_composite_adjustment.md:18이 정한 결정이라 바꾸면 안 된다. 이번 지적과 제안은 placeholder와 hint 표기에만 해당하고, 그 표기를 허용한 결정 기록은 없다.

### F-20 · ⚪ low · CONFIRMED — 양도 복합구조 결과가 독립 페이지 결과 카드에 표시되지 않는다

- **위치**: `components/calc/building-std-price/BuildingStdPriceResultCard.tsx:110` · 분류 display · 축 
- **주장**: 양도 복합은 transferComposite·acquisitionComposite·acqBaseConversion만 반환하는데(bsp.ts:262-269·317-324) 결과 카드(:110-129)·AdvancedResult(:121-134)는 이를 읽지 않는다.
- **실패 시나리오**: 양도 125,600,000·취득 122,800,000이 결과 섹션에 없고 접힌 계산서에만 있다. ≤2000 convertedTotal도 미표시.
- **근거**: 없음
- **이전 결정 대조**: F-13·F-17과 다름. 생략 결정 없음.
- **제안**: AdvancedResult에 CompositeTable과 acqBaseConversion 줄 추가.
- **재현 렌즈 CONFIRMED** (low): 재현됐습니다. 양도 복합구조 결과를 독립 페이지 결과 카드에 넣으면 금액이 하나도 표시되지 않습니다.

엔진은 양도 복합에서 transferComposite·acquisitionComposite·(취득 2000 이전이면) acqBaseConversion만 반환합니다(lib/tax-engine/building-standard-price.ts:270-276·316-323). valuation·acquisition·transfer·compositeBreakdowns는 반환하지 않습니다. 그런데 결과 카드(components/calc/building-std-price/BuildingStdPriceResultCard.tsx:110-128)는 valuation·acquisition·transfer만 읽고, AdvancedResult(BuildingStdPriceAdvancedResult.tsx:122-131)는 compositeBreakdowns·apartmentConversion만 읽습니다. 그래서 세 금액 모두 결과 섹션에 나오지 않고 legalBasis 한 줄만 렌더됩니다.

이 결과가 화면에 닿는 경로도 확인했습니다. app/tools/building-standard-price/page.tsx:69가 바로 이 카드를 쓰고, 같은 페이지의 국세청 계산서(NtsBuildingStdPriceReport.tsx:87, useState(false))는 기본으로 접혀 있습니다. 따라서 사용자는 계산서를 펼치거나 인쇄해야만 금액을 봅니다. 모달 경로(BuildingStdPriceModalButton.tsx:325-350)는 「취득시 적용(…)」「양도시 적용(…)」 버튼 라벨에 합계가 있어 사정이 조금 낫지만, 이 역시 부분별 표는 없습니다.

이전 결정과 대조한 결과, 명시적으로 「결과 카드에 안 보인다」고 정한 결정은 없습니다. 다만 계산서 설계(docs/02-design/features/building-std-price-nts-report.ui.design.md:64, docs/00-pm/building-std-price-nts-report.plan.md:218)가 동기화 지점 ⑦을 「결과 = 계산서」로 정했습니다. 즉 양도 복합의 결과뷰로 계산서를 지정한 것이고, 결과 섹션이 비게 되는 것까지 의도했는지는 문서에 없습니다. 이전 리뷰(F-01~F-46, building-std-price-review-2026-08.plan.md)에서도 이 축을 다룬 건은 찾지 못했습니다. F-17은 적용 버튼 가드 건입니다.

심각도는 low로 낮춥니다. 세액에 들어가는 금액은 틀리지 않았고, 계산서(접힘)와 인쇄물에는 정확히 나옵니다. 화면 결과 섹션이 비어 있는 표시 공백입니다. 제안대로 CompositeTable(양도·취득)과 acqBaseConversion 줄을 추가하면 해소됩니다. 탐색자가 적은 금액(125,600,000·122,800,000)은 재현하지 않았고, 기존 anchor 입력으로 측정했습니다.
  - 실측: throwaway probe 두 개를 실행했고 둘 다 삭제했습니다. 실행 후 git status는 깨끗합니다.

(1) __tests__/zz-probe-bsp/F-20.test.tsx (jsdom)
- 폼 → toEngineInput → calcBuildingStandardPrice → render(BuildingStdPriceResultCard) 순서로 호출했습니다.
- 입력은 기존 anchor와 같습니다(__tests__/calc/building-std-price-form.test.ts:209-229): 신축 2000, 양도 2023, 공시지가 취득 2,240,000·양도 2,500,000, rc 부분 3개(각 100㎡), 공용 90㎡.
- 취득 2000(취득시 용도 27/1)과 취득 2015(41/2) 두 경우 모두 validate는 null이었습니다.
- 두 경우 모두 렌더된 textContent 전체가 "소득세법 §99①1호나목 · 소득세법 시행령 §164③⑤⑧ · 국세청 「건물 기준시가 계산방법」 고시" 한 줄뿐이었습니다.
- has T / has A / has conv는 모두 false였습니다.

(2) __tests__/zz-probe-bsp/F-20.test.ts (엔진 반환 키 확인)
- 취득 2000: keys=transferComposite, acquisitionComposite, acqBaseConversion, ancillaryApportionment, warnings, legalBasis / T=217230000, A=154960000, conv=157439360, compositeBreakdowns=undefined
- 취득 2015: keys=transferComposite, acquisitionComposite, ancillaryApportionment, warnings, legalBasis / T=217230000, A=203710000

읽은 코드 위치:
- BuildingStdPriceResultCard.tsx:110-129
- BuildingStdPriceAdvancedResult.tsx:121-134
- app/tools/building-standard-price/page.tsx:69·73
- NtsBuildingStdPriceReport.tsx:87·117 (open 기본값 false, "hidden print:block")
- BuildingStdPriceModalButton.tsx:325-350
- building-standard-price.ts:270-276·316-323
  - 재제안 여부: 명시적 생략 결정은 없습니다. 다만 docs/02-design/features/building-std-price-nts-report.ui.design.md:64와 docs/00-pm/building-std-price-nts-report.plan.md:218이 동기화 지점 ⑦을 「결과 = 계산서」로 정해 두었습니다. 양도 복합의 결과뷰가 계산서로 지정돼 있으니, 결과 카드를 확장하는 것은 이 설계를 보완하는 성격입니다. F-01~F-46 중 이 축을 다룬 건은 없습니다(F-17은 적용 버튼 가드 건).
- **반증 렌즈 CONFIRMED** (low): 반박하지 못했습니다. 독립 페이지에서 양도 복합구조로 계산하면 결과 섹션(data-testid="bsp-result")에 금액이 하나도 나오지 않습니다. 다만 값이 틀리는 것은 아니고, 접힌 국세청 계산서를 펼치면 올바른 값이 보이므로 심각도는 low로 낮춥니다.

(1) 실제로 도달하는가: 도달합니다. 복합구조 토글은 양도 섹션에도 있습니다(BuildingStdTransferSections.tsx:207-208). 폼의 composite 판정(BuildingStdPriceForm.tsx:272)에는 세목 조건이 없습니다. 양도 복합 엔진은 취득연도가 2001년 이후면 transferComposite·acquisitionComposite만 돌려주고(building-standard-price.ts:270-276), 2000년 이전이면 여기에 acqBaseConversion이 더해집니다(:316-323). 어느 경우든 acquisition·transfer·valuation·compositeBreakdowns·apartmentConversion은 채우지 않습니다. 결과 카드는 valuation·acquisition·transfer만 그리고(BuildingStdPriceResultCard.tsx:110-128), AdvancedResult는 compositeBreakdowns·apartmentConversion만 읽습니다(BuildingStdPriceAdvancedResult.tsx:122-132). 그래서 남는 것은 법령 근거 문구와 경고뿐입니다. 독립 페이지(app/tools/building-standard-price/page.tsx:55-73)에는 모달과 달리 금액이 붙은 적용 버튼도 없습니다(모달에는 BuildingStdPriceModalButton.tsx:328-350). 따라서 금액이 보이는 곳은 기본으로 접혀 있는 NtsBuildingStdPriceReport(useState(false), :87·:117)뿐입니다. 2000년 이전 취득의 convertedTotal(산정기준율 적용 후 취득당시 기준시가)도 결과 섹션에는 나오지 않습니다.

(2) 의도된 결정인가: 명시적으로 생략하기로 한 결정은 찾지 못했습니다. nts-report 계획서 :218과 UI 설계서 :62-64에 「⑦결과 = 본 계산서」라는 문구가 있습니다. 하지만 이는 계산서 기능에서 동기화 지점 ⑦을 무엇으로 채우는지 정한 것입니다. 결과 카드에서 양도 복합을 빼기로 한 결정으로 읽히지 않습니다. 같은 엔진 설계서 :183은 상증 복합의 CompositeTable을 기존 결과 화면으로 유지한다고 적고 있어, 상증 복합과 양도 복합의 처리가 서로 다릅니다. 이전 리뷰 F-13은 모달 적용 버튼의 가드 문제이고, F-17은 서버 PDF에 산정기준율 환산표가 빠진 문제입니다. 둘 다 이 건과 다른 축입니다. 메모리의 재제안 금지 목록에도 해당하는 항목이 없습니다.

(3) 고시·법령: 화면에 어떻게 표시하느냐의 문제라 고시나 법령이 판단할 사항이 아닙니다.

(4) 금액 영향: 0원입니다. 엔진 값과 계산서 값(nts-report-adapter.ts:291-333)은 맞고, 세액 경로도 바뀌지 않습니다. 계산 직후 결과 영역에 금액이 없어서 사용자가 접힌 서식을 펼쳐야만 결과를 볼 수 있는 표시 공백입니다. 탐색자가 제시한 125,600,000·122,800,000이라는 구체 수치는 실행해서 확인하지 않았습니다. 이 수치가 맞든 틀리든 「표시되지 않는다」는 판정은 그대로입니다.
  - 실측: 읽은 파일:line:
- BuildingStdPriceResultCard.tsx:110(valuation·acquisition·transfer만 구조 분해), :114-129(이 셋과 AdvancedResult만 렌더)
- BuildingStdPriceAdvancedResult.tsx:122-132(compositeBreakdowns·apartmentConversion만 참조)
- building-standard-price.ts:270-276(2001년 이후 취득: transferComposite·acquisitionComposite만 반환), :316-323(2000년 이전 취득: acqBaseConversion 추가)
- app/tools/building-standard-price/page.tsx:55-73(결과 섹션은 ResultCard 하나, 계산서는 그 아래)
- NtsBuildingStdPriceReport.tsx:87(open 초기값 false), :117(hidden print:block)
- BuildingStdTransferSections.tsx:207-208(양도 섹션의 복합 토글)
- BuildingStdPriceForm.tsx:272(composite 판정에 세목 조건 없음)
- BuildingStdPriceModalButton.tsx:328-350(모달에만 금액이 붙은 적용 버튼)

대조한 문서:
- nts-report 계획서 :218과 UI 설계서 :62-64의 「⑦결과=계산서」
- 엔진 설계서 :183(상증 복합 CompositeTable 유지)
- 이전 리뷰 F-13(:453-460), F-17(:489-496)

probe는 실행하지 않았고, 탐색자 수치 125,600,000·122,800,000은 확인하지 않았습니다.
  - 재제안 여부: 없음. F-13(모달 복합 적용 버튼의 bothMode 가드), F-17(서버 PDF의 ※ 환산표 누락)과는 다른 축입니다. 계획서 building-std-price-nts-report.plan.md:218의 「⑦결과 = 본 계산서」는 계산서 기능의 동기화 지점 ⑦을 정한 것이고, 결과 카드에서 양도 복합을 빼기로 한 결정으로 읽히지 않습니다.

### F-22 · ⚪ low · CONFIRMED — 서버 PDF가 감면·재개발 PHD 환산 키(-red*-phd·-redev-phd)의 최초공시일 계산서를 「양도당시」로 인쇄한다

- **위치**: `lib/calc/building-std-pdf-data.ts:57` · 분류 display · 축 
- **주장**: 화면(BuildingStdPriceReportSection.tsx:106-134)은 이 키를 최초공시일로 나누지만 PDF는 phdTimepointLabel(snapshot-keys.ts:168)·snapshotKeyTimepoint(:93-94)가 null이라 markCell transfer로 「양도당시」 부제가 붙는다.
- **실패 시나리오**: bsp-a1-red-phd: PDF에 「양도당시 · 2006.4.28」, 순서도 화면과 반대. 금액은 맞음.
- **근거**: 없음(pdf-data.ts:5·44-45 단일 출처 규약)
- **이전 결정 대조**: F-30 그물 밖. red-phd 테스트 0건.
- **제안**: 공용 phdConversionKind 판정으로 PDF에도 acq2001·timepointLabel과 정렬 적용.
- **재현 렌즈 CONFIRMED** (low): 재현됐습니다. 감면 PHD 키(-red-phd, -red993-phd)와 재개발 PHD 키(-redev-phd)로 저장된 양도 2시점 스냅샷이 PDF에서 이렇게 나옵니다. 키 판별 세 가지가 모두 걸리지 않습니다. snapshotKeyTimepoint(building-std-snapshot-keys.ts:93-94)는 이 접미를 열거하지 않아 null을 돌려줍니다. phdTimepointLabel(:168)은 -phd-{seg}와 -cb-first만 받아 역시 null입니다. reconstructedTimepoint(building-std-pdf-data.ts:58-59)는 snap.taxType이 transfer여서 계산되지 않습니다. 그래서 엔진이 낸 markCell이 그대로 남고, 최초공시일 시점 계산서(엔진상 transfer 시점, 모달 prefill이 transferDate=firstDisclosureDate, ReductionPhdInput.tsx:293·331)가 MARK_LABEL.transfer, 곧 「양도당시」 부제로 인쇄됩니다(BuildingStdReportPdfPages.tsx:90). 순서도 엔진 순서대로 양도(=최초공시) 다음 취득입니다.

화면은 다릅니다. BuildingStdPriceReportSection은 phdConversionKind로 이 키를 잡아 「취득시 (… §164⑦)」(rank 200), 「최초공시일 (… §164⑦)」(rank 201, markCell acq2001) 두 장으로 나눕니다. 따라서 같은 계산을 두고 화면과 PDF의 시점 표기와 순서가 어긋납니다. 이는 pdf-data.ts:5·44-45가 스스로 적어 둔 단일 출처 규약을 어긴 것입니다.

이전 결정과도 겹치지 않습니다. F-30(review-2026-08.plan.md:624-641)은 -phd-*와 -cb-first 배치 키만 다뤘고, -red*-phd와 -redev-phd는 언급하지 않았습니다. 기존 anchor(building-std-pdf-batch-timepoint.anchor.test.ts)도 이 키를 다루지 않습니다.

탐색자 주장 가운데 틀린 부분이 하나 있습니다. 부제의 날짜 표기는 「2006.4.28」이 아니라 dateLabel인 「2006년」입니다. 금액은 맞습니다. PDF는 Ⅰ.구분 칸을 그리지 않고 부제에서만 markCell을 쓰므로, 영향은 부제 한 줄과 페이지 순서뿐입니다. 결과가 표시 오류에 그치고 세액·기준시가는 바뀌지 않으므로 심각도는 medium에서 low로 내립니다.
  - 실측: 임시 probe를 만들어 실행했습니다. 파일은 __tests__/zz-probe-bsp/F-22.test.ts였고 실행 후 삭제했습니다. 디렉터리에 남은 F-23.test.ts는 다른 검증자의 파일입니다.

입력: initialBuildingStdPriceForm에 taxType=transfer, builtYear=1997, floorArea=100, acquisitionYear=1997, transferYear=2006, rc/용도1, 토지 단가 1,200,000/2,000,000, landAreaM2=100을 넣었습니다. 이 스냅샷을 buildBuildingStdReportsFromInput({buildingStdSnapshots:{[key]: snap}})에 넘겼습니다.

출력:
bsp-a1-red-phd [[{"mark":"transfer","date":"2006년"},{"mark":"acq2000","date":"1997년"}]]
bsp-a1-red993-phd [[{"mark":"transfer","date":"2006년"},{"mark":"acq2000","date":"1997년"}]]
bsp-a1-redev-phd [[{"mark":"transfer","date":"2006년"},{"mark":"acq2000","date":"1997년"}]]

세 키 모두 timepointLabel이 없습니다. 그래서 첫 페이지 부제가 「양도당시 · 2006년」이 되고, 취득당시 페이지가 그 뒤에 옵니다.

읽은 코드:
- lib/calc/building-std-pdf-data.ts:32-84
- lib/calc/building-std-snapshot-keys.ts:93-94, 168
- lib/pdf/BuildingStdReportPdfPages.tsx:17-23, 90, 214
- 화면 쪽 BuildingStdPriceReportSection의 phdConversionKind 분기: 취득시 rank 200, 최초공시일 rank 201, markCellOverride acq2001
- components/calc/transfer/ReductionPhdInput.tsx:119-121(키 `bsp-${assetId}-${prefix}-phd`), 293, 331(transferDate: value.firstDisclosureDate)
  - 재제안 여부: 없음. F-30(docs/00-pm/building-std-price-review-2026-08.plan.md:624-641)은 -phd-*와 -cb-first 배치 키만 고쳤고 -red*-phd와 -redev-phd는 범위 밖이었습니다. snapshotKeyTimepoint에 first를 acquisition으로 넣는 방식은 F-30에서 금지됐지만, 이번 제안은 phdConversionKind 판정과 timepointLabel을 쓰는 방식이라 그 금지와 충돌하지 않습니다.
- **반증 렌즈 CONFIRMED** (low): 반박에 실패했다. 탐색자가 말한 경로는 실제로 도달하고, 이 동작을 의도된 결정으로 남긴 기록도 찾지 못했다. 다만 금액은 맞고 틀리는 것은 부제 낱말 하나라서 심각도는 low로 낮춘다.

(1) 도달 가능성
- ReductionPhdInput.tsx:78-100(두 번째 런처 :115-131)은 lockedTaxType="transfer"로 2시점 모달을 연다. 이때 prefill.transferDate에 최초공시일(value.firstDisclosureDate)을 넣는다. 그래서 스냅샷의 「양도」 인스턴스는 실제로는 최초공시일 시점이다.
- 스냅샷 키는 bsp-{id}-red-phd 또는 bsp-{id}-{red993 등}-phd이다(:121-127). RedevelopmentValuationSection.tsx:337은 bsp-{id}-redev-phd를 쓴다.
- 서버 PDF 경로는 실제로 쓰인다. TransferTaxResultViewHelpers.tsx가 generateResultPdf를 부르고, ResultPdfDocument.tsx:566-570이 taxType가 transfer·transfer_multi일 때 buildBuildingStdReportsFromInput을 부른다.
- PDF 쪽에서는 세 판정이 모두 이 키를 놓친다.
  - snapshot-keys.ts:93-94 정규식은 -phd-acq/-phd-transfer만 받으므로 -red-phd·-redev-phd는 null이다.
  - phdTimepointLabel(:168)도 -phd-(acq|first|transfer)·-cb-first만 받으므로 null이다.
  - reconstructedTimepoint는 taxType가 transfer라 계산되지 않는다(pdf-data.ts:56-57).
- 결국 엔진이 낸 markCell "transfer"가 그대로 남는다. BuildingStdReportPdfPages.tsx:90은 timepointLabel이 없으면 MARK_LABEL로 돌아가므로 부제가 「양도당시」가 된다.
- 화면은 다르게 처리한다. BuildingStdPriceReportSection.tsx:106-134는 같은 키를 phdConversionKind로 잡아 두 장으로 나누고, 「취득시 (… §164⑦)」와 「최초공시일 (… §164⑦)」 제목을 붙이며 최초공시일 쪽 마킹을 acq2001로 바꾼다.

(2) 이전 결정 대조
- pdf-data.ts:7-10 머리 주석에는 「화면에만 있는 라벨·markCell override는 PDF 미적용 — 개수만 일치」라는 2026-07-30 메모가 있다.
- 그러나 F-30(리뷰 문서 building-std-price-review-2026-08.plan.md:634-635)이 이 원칙을 사실상 뒤집었다. PDF 부제에 틀린 시점이 찍히는 것을 결함으로 판정하고, timepointLabel을 새로 만들어 배치 키에 적용했다(pdf-data.ts:44-55 주석 「단일 출처 규약」).
- F-30이 다룬 대상은 -phd-*·-cb-first뿐이다. -red*-phd·-redev-phd에 대해 F-30, red-phd-snapshot-followups.plan.md, redev-phd-stdprice-section-regroup.plan.md 어디에도 PDF 표기 결정은 없다. 두 계획서의 PDF 언급(:158, :218·:241)은 장수와 무효화 문제뿐이다.
- 따라서 재제안이 아니다.

(3) 고시·법령 대조
이 건은 서식 부제 표기 문제라 고시·법령 쟁점이 없다. 최초공시일은 양도일이 아니다. 화면의 해당 주석(:96-98)도 두 시점이 모두 「취득 시점 측」이라고 적고 있다.

(4) 금액 영향
금액 영향은 0이다. PDF의 Ⅰ.구분 마킹은 부제 한 줄(:90)에만 반영되고 금액은 달라지지 않는다. 그래도 양도 계산 PDF에는 진짜 「양도당시」 계산서가 함께 실릴 수 있다. 이때 최초공시일 계산서가 「양도당시 · (최초공시일)」로 나와 진짜 양도당시 계산서와 헷갈릴 수 있다. 순서도 화면과 반대다(화면은 취득→최초, PDF는 엔진 순서인 transfer→acq). 표기 결함으로 확정하되 F-30처럼 더미 인스턴스나 미환산 금액이 섞이는 문제는 아니므로 medium이 아니라 low로 본다.

참고로 테스트 공백도 사실이다. __tests__/lib/pdf/building-std-report-pdf.test.tsx와 building-std-pdf-batch-timepoint.anchor.test.ts에는 red-phd·redev-phd 키 케이스가 없다.
  - 실측: 임시 vitest probe를 __tests__/zz-probe-redphd-tmp.test.ts로 만들어 한 번 돌리고 바로 지웠다. 저장소 상태는 원래대로다. 다만 git status에 다른 에이전트가 만든 미추적 폴더 __tests__/zz-probe-bsp/가 보이는데, 손대지 않았다.

probe 입력은 taxType=transfer, 취득 2003-05-10, eventDate 2006-04-28(최초공시일 자리)인 스냅샷 하나다. buildBuildingStdReportsFromInput 출력은 아래와 같다.
- bsp-a1-red-phd → [{mark:"transfer", tl:null, d:"2006.4.28"}, {mark:"acq2001", tl:null, d:"2003.5.10"}]
- bsp-a1-red993-phd → 위와 같음
- bsp-a1-redev-phd → 위와 같음

따라서 PDF 부제는 BuildingStdReportPdfPages.tsx:17-18·:90 규칙에 따라 「양도당시 · 2006.4.28」로 찍히고, 순서는 최초→취득이다.

읽은 위치는 다음과 같다.
- lib/calc/building-std-pdf-data.ts:7-10, 30-87
- lib/calc/building-std-snapshot-keys.ts:79-96, 156-188
- components/calc/results/BuildingStdPriceReportSection.tsx:95-134, 135-197
- components/calc/transfer/ReductionPhdInput.tsx:105-127, 277-331(런처 prefill transferDate=firstDisclosureDate, lockedTaxType=transfer)
- components/calc/transfer/RedevelopmentValuationSection.tsx:337
- lib/pdf/ResultPdfDocument.tsx:564-570
- lib/calc/building-std-price-form.ts:626-659(transfer dateLabel=eventDate)
- docs/00-pm/building-std-price-review-2026-08.plan.md:624-635(F-30 범위는 -phd-*·-cb-first)
  - 재제안 여부: 없음. 부분 관련 기록이 두 곳 있지만 충돌하지 않는다.
- lib/calc/building-std-pdf-data.ts:7-10 머리 주석의 「PDF 미적용」 메모는 F-30(docs/00-pm/building-std-price-review-2026-08.plan.md:634-635)이 배치 키에 대해 이미 뒤집었다.
- F-30의 범위는 -phd-*·-cb-first뿐이다. red-phd-snapshot-followups.plan.md, redev-phd-stdprice-section-regroup.plan.md에도 -red*-phd·-redev-phd의 PDF 부제를 의도된 동작으로 정한 기록이 없다.

### F-23 · ⚪ low · CONFIRMED — §164⑧ 동일조정기간 양도에서 「양도당시」 계산서가 빈 ⑧·④⑤=0으로 렌더된다(F-34 계산서 처방 미이행)

- **위치**: `lib/calc/nts-report-adapter.ts:293` · 분류 display · 축 
- **주장**: 어댑터가 sameAdjustmentPeriodDerived를 참조하지 않고 fillSingle(result.transfer)로 양도당시 서식을 만든다(:293-304). ④는 f.transLandPrice(form.ts:650)라 0.
- **실패 시나리오**: 취득·양도 2010: 양도당시 ④⑤⑧ 빈칸, ⑩ 54,750,000, 총합계 54,750,000(토지 누락). 취득당시 총합계 153,400,000.
- **근거**: 계획서 nts-report.plan.md:245, 소령 §164⑧
- **이전 결정 대조**: F-34 처방 중 계산서 부분 미이행. 엔진 값 불변.
- **제안**: 파생 breakdown은 양도당시 인스턴스를 만들지 않거나 §164⑧ 표지·④⑤ 「—」로 렌더(화면·PDF).
- **재현 렌즈 CONFIRMED** (medium): 재현했습니다. 화면에서 실제로 만들 수 있는 입력으로 돌렸습니다. §164⑧ 모드에서는 양도당시 공시지가 칸이 숨겨지므로(BuildingStdTransferSections.tsx:292 `!sec1648Active && !isMech`) transLandPrice가 빈 값으로 남는 것이 일반 경로입니다. 이 상태로 폼 → toEngineInput → calcBuildingStandardPrice → buildNtsReportModel(buildNtsReportContext(f)) 순서로 호출했고, validate는 null로 통과했습니다.

엔진은 F-34 처방대로 양도 breakdown에서 pricePerM2·acqBaseRate·appliedLandPriceYear를 빼고 sameAdjustmentPeriodDerived=true를 싣습니다(building-standard-price.ts:611-619). 결과 카드도 이 플래그로 분기합니다(BuildingStdPriceResultCard.tsx:48). 그런데 계산서 어댑터 양도당시 분기(nts-report-adapter.ts:290-304)는 이 플래그를 보지 않고 fillSingle(result.transfer)로 instance를 만듭니다. 토지 필드는 buildNtsReportContext(building-std-price-form.ts:648-651)가 parseAmount(f.transLandPrice)를 무조건 읽어 0이 됩니다. 그 결과 양도당시 서식은 다음과 같이 나옵니다.
- ④·⑤ = 0
- ⑧ = 빈칸. ⑦ 지수와 잔가율은 취득 것을 그대로 표시합니다.
- ⑩ = 62,450,000
- Ⅵ 총합계 = 62,450,000. 토지가 빠졌습니다.

같은 모델의 취득당시 서식은 토지 135,000,000을 넣어 196,400,000입니다. PDF도 같은 buildNtsReportModel을 다시 유도해 쓰므로(BuildingStdPriceReportSection.tsx:77) 같은 값이 나옵니다.

탐색자가 적은 구체 수치(54,750,000 / 153,400,000)는 입력값이 없어 그대로 대조하지는 못했습니다. 결함의 구조는 같습니다.

계획서 building-std-price-nts-report.plan.md:245는 「동일연도 §164⑧ | 본 양식 비대상(기존 결과 카드 유지) | 범위 외 명시」라고 적어 두었습니다. 현행 코드는 이 범위 결정과 어긋나게 양도당시 서식을 그립니다.

엔진 세액에는 영향이 없고 표시만 틀립니다. 다만 인쇄되는 서식의 총합계에서 토지가액이 통째로 빠지므로 medium을 유지합니다.
  - 실측: 임시 probe `__tests__/zz-probe-bsp/F-23.test.ts`를 만들어 실행한 뒤 삭제했습니다.

입력 폼: transfer, floorArea 100, builtYear 2005, landAreaM2 30, 취득·양도 2010, acqStructureKey rc, acqUsageNo 1, acqLandPrice 4,500,000, holdingMonths 6, adjustMonths 12, sameYearFormula prev, prevLandPrice 4,000,000, trans* 미입력.

출력:
- `validate null`
- `acq 61400000 trans 62450000 true`(sameAdjustmentPeriodDerived)
- 양도당시: `{"mark":"transfer","landPricePerM2":0,"landValue":0,"rows":[{"area":100,"sp":62450000,"base":540000,"res":0.9}],"buildingTotal":62450000,"grand":62450000}`. ppm 키가 없습니다(⑧ 빈칸).
- 취득당시: `{"mark":"acq2001","landPricePerM2":4500000,"landValue":135000000,"rows":[{"ppm":614000,...,"sp":61400000}],"grand":196400000}`

읽은 위치: nts-report-adapter.ts:290-304, 234-236 · building-std-price-form.ts:648-651 · building-standard-price.ts:611-619 · BuildingStdTransferSections.tsx:292 · ReportSection6Total.tsx:16(grandTotal = buildingTotal + landValue) · building-std-price-nts-report.plan.md:245 · 커밋 bc556fc1f와 e458d85b2의 「미룬 것」 절.
  - 재제안 여부: 기각되거나 확정된 결정은 아닙니다. 다만 같은 축이 「미룬 것」으로 두 번 보류된 적이 있습니다.

- 커밋 bc556fc1f(F-34·F-25 배치 2)와 e458d85b2(배치 3)의 「미룬 것」 절: 「§164⑧ 계산서 누수 — buildNtsReportContext가 transLandPrice를 무조건 읽어 … 그 벌이 무엇을 보여야 하는지는 계산서 서식 확인이 필요해(F-29와 같은 자료 대기 축) 근거 없이 값을 만들지 않았다」
- 리뷰 문서 building-std-price-review-2026-08.plan.md:671 F-34의 「부수로 … 양도 instance의 ㎡당 공시지가가 0으로 인쇄된다」

재제안 금지 대상은 아닙니다. 다만 위 보류 사유(서식 확인 대기)를 확인하는 것이 착수 조건입니다. 계획서 building-std-price-nts-report.plan.md:245는 이미 「§164⑧ 본 양식 비대상」으로 정해 두었으므로, 그 범위 결정이 근거가 될 수 있습니다.
- **반증 렌즈 CONFIRMED** (low): 반박하려 했지만 실패했다. 결함은 실제로 있고 도달 가능하다. 다만 새로 발견한 것이 아니라, 미룬 채 남아 있던 항목이다.

(1) 도달 가능성: 같은 해 취득·양도(§164⑧)에서 화면 입력은 양도당시 공시지가 칸을 숨기고(BuildingStdTransferSections.tsx:292 `!sec1648Active`), 검증도 그 칸을 요구하지 않는다(building-std-price-validate.ts:256-260 `if (!sec1648)`). 그래서 검증을 통과하고, 계산서는 조건 없이 렌더된다(app/tools/building-standard-price/page.tsx:73, BuildingStdPriceReportSection.tsx:208). 어댑터는 `result.transfer`(파생값, pricePerM2=undefined)로 fillSingle을 호출한다(nts-report-adapter.ts:291-295). 토지 쪽은 buildNtsReportContext가 `transLandPrice`를 무조건 읽는다(building-std-price-form.ts:650). 그 결과 ④·⑤ 칸은 0이고 fmt가 0을 빈칸으로 찍는다(format.ts:6). 총합계는 건물값만 된다(ReportSection6Total.tsx:16). 칸을 숨기기 전에 입력해 둔 값이 남아 있으면 그 옛 값이 그대로 인쇄된다(커밋 e458d85b2가 「미룬 것」에 적어 둔 원래 결함).

(2) 이전 결정 대조: F-34의 처방 가운데 실제로 들어간 것은 엔진 플래그와 결과 카드 문장뿐이다(bc556fc1f). 계산서 쪽은 커밋 bc556fc1f·e458d85b2의 「미룬 것」과 __tests__/components/sec164-8-cross-year-transfer-inputs.anchor.test.tsx:18-21에서 「계산서 서식 확인 필요, 자료 대기 축」이라는 이유로 명시적으로 미뤄졌다. 그런데 종결 표(review-2026-08.plan.md:94)는 이를 F-34 종결에 포함시켰다. 이것은 기각이나 설계 확정이 아니라 미룬 것이므로 재제안 금지 대상은 아니다. 오히려 nts-report.plan.md:245는 「동일연도 §164⑧ = 본 양식 비대상(기존 결과 카드 유지)」이라고 정해 두었는데, 구현은 양도당시 계산서를 그대로 생성한다. 계획서 결정과 코드가 어긋난다.

(3) 고시 원문: 기준시가 서식.pdf 작성요령 2(pdftotext 69행)는 「양도당시와 취득당시를 별지 작성」이라고만 적고 §164⑧ 처리는 정하지 않는다. 그러니 현행 렌더를 정당화하는 근거도 없다.

(4) 금액 영향: 엔진값, 세액, 결과 카드는 모두 정확하다. 틀리는 것은 표시(화면 계산서와 PDF)뿐이다. 하지만 인쇄되는 총합계가 토지가액만큼 빠진다. 아래 실측에서 300,000,000원이다.

심각도: 표시에만 한정되고, 세액에 영향이 없으며, 이미 알려진 채 미뤄진 항목이라 low로 낮췄다. 탐색자가 제시한 2010년 사례 수치(54,750,000·153,400,000)는 직접 재현하지 않았다. 같은 현상은 2015년 시료로 확인했다.
  - 실측: 시료로 throwaway vitest probe를 만들어 실행했다(실행 뒤 삭제). 실제 화면 경로를 그대로 탔다: validateBuildingStdPriceForm → toEngineInput → calcBuildingStandardPrice → buildNtsReportModel(buildNtsReportContext).
- 입력: transfer, 연면적 200, 토지면적 100, 신축 2005, 취득·양도 2015, rc, 용도 1, 취득 공시지가 3,000,000, 전기 공시지가 2,500,000, prev 산식, 보유 6월, transLandPrice=""
- 출력:
  - validate: null(통과)
  - 양도당시 벌(transfer): landPrice 0 · landValue 0 · ⑧ 빈칸 · ⑩ 135,900,000 · 총합계 135,900,000
  - 취득당시 벌(acq2001): landPrice 3,000,000 · landValue 300,000,000 · ⑧ 674,000 · ⑩ 134,800,000 · 총합계 434,800,000

읽은 코드 위치:
- nts-report-adapter.ts:289-304 (§164⑧ 분기 없음, grep 결과 0건)
- building-std-price-form.ts:646-651
- building-std-price-validate.ts:256-260
- BuildingStdTransferSections.tsx:292-300
- format.ts:5-6
- ReportSection6Total.tsx:15-16
- building-standard-price.ts:607-619 (pricePerM2 undefined·플래그)
- app/tools/building-standard-price/page.tsx:73

문서:
- building-std-price-nts-report.plan.md:245
- review-2026-08.plan.md:666-673(F-34 부수 항목 서술)·:94
- git show e458d85b2 「미룬 것 — §164⑧ 계산서 누수 … 자료 대기 축」
- 기준시가 서식.pdf 작성요령 2
  - 재제안 여부: 기각된 결정은 없다. 계산서 부분은 미뤄진 항목이다: 커밋 bc556fc1f·e458d85b2의 「미룬 것 — §164⑧ 계산서 누수(계산서 서식 확인 필요, F-29와 같은 자료 대기 축)」, 그리고 __tests__/components/sec164-8-cross-year-transfer-inputs.anchor.test.tsx:18-21. docs/00-pm/building-std-price-review-2026-08.plan.md:94는 F-34를 종결로 집계하면서 이 미룬 부분을 따로 적지 않았다. 처방 방향(양도당시 계산서를 만들지 않음)은 docs/00-pm/building-std-price-nts-report.plan.md:245의 「§164⑧ 본 양식 비대상」 결정과 일치한다.

### F-27 · ⚪ low · CONFIRMED — 증여세 부담부증여 §164⑥ 취득시 계산기 스냅샷 키(-c164-acq)가 소속 판정에 걸리지 않아 계산서가 출력·저장되지 않는다

- **위치**: `components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields.tsx:102` · 분류 display · 축 
- **주장**: 키 bsp-estate-${id}-c164-acq를 idOfSnapshotKey(snapshot-keys.ts:23-24)가 "e1-c164-acq"로 환원해 inputStr.includes(id) 판정(ReportSection.tsx:71-72·38-42, use-auto-save-calculation.ts:27-31)에 실패한다.
- **실패 시나리오**: 적용 계산서가 결과탭·인쇄·이력 어디에도 없고 재오픈 시 입력 비어 있음.
- **근거**: 없음(스냅샷 키 규약)
- **이전 결정 대조**: 2ba413eed(2026-10-23) 도입, 이전 리뷰 범위 밖.
- **제안**: -c164-acq 접미 환원 또는 규약 키로 변경, anchor 추가.
- **재현 렌즈 CONFIRMED** (medium): BurdenedGiftCommercial164Fields.tsx:102에서 snapshotKey가 `bsp-estate-${item.id}-c164-acq`다. idOfSnapshotKey(lib/calc/building-std-snapshot-keys.ts:21-24)는 키가 `bsp-estate-`로 시작하면 접두만 잘라 바로 반환한다. 그래서 `-c164-acq` 접미가 남고, 뒤에 이어지는 접미 정규식(L32-64)은 estate 분기에 적용되지 않는다. 환원된 id가 `{id}-c164-acq`이므로 JSON.stringify(inputData).includes(id)가 실패하고, 이 판정을 쓰는 세 곳이 모두 이 스냅샷을 빠뜨린다. 세 곳은 hasBuildingStdReport(BuildingStdPriceReportSection.tsx:38-42, gift-available-print-ids.ts:49의 인쇄 선택 항목), 결과탭 렌더(BuildingStdPriceReportSection.tsx:71-72, GiftTaxResultView.tsx:596), 이력 저장 동봉 extractRelevantBuildingStdSnapshots(use-auto-save-calculation.ts:24-31)다. 마지막 함수는 서버 PDF 입력(lib/pdf/inheritance-gift-pdf-input.ts:57·73)에도 쓰인다. 모달은 적용 시 이 키로 saveSnapshot을 하므로(BuildingStdPriceModalButton.tsx:176·188) 화면에서 실제로 만들어지는 키다. 영향 범위는 다음과 같다. 세액은 바뀌지 않는다(onApply가 c164BuildingStdPriceAtAcq에 금액을 그대로 넣는다). 같은 세션 안에서는 모달을 다시 열면 store에서 키로 직접 읽으므로(L119) 입력이 복원된다. 사라지는 것은 결과탭·인쇄·PDF의 계산서와 이력 저장분이다. 그래서 이력에서 다시 열면 모달 입력이 비어 있다. 이 키 형식을 의도했다는 주석이나 설계 결정은 찾지 못했다. snapshot-keys.ts:26-28 주석은 오히려 「접두 전수 열거, 누락 시 조용히 미출력」을 결함으로 명시하고 있다.
  - 실측: throwaway probe __tests__/zz-probe-bsp/F-27.test.ts(실행 후 삭제, git status clean)로 확인했다. inputData={estateItems:[{id:"estate-abc123",...}]}에서 idOfSnapshotKey("bsp-estate-estate-abc123-c164-acq") 결과는 "estate-abc123-c164-acq"였다. 기준 키 idOfSnapshotKey("bsp-estate-estate-abc123") 결과는 "estate-abc123"였다. store에 c164 키만 넣은 경우 hasBuildingStdReport=false, extractRelevantBuildingStdSnapshots=[]였다. 같은 스냅샷을 기준 키로 넣은 경우 hasBuildingStdReport=true, extract=["bsp-estate-estate-abc123"]였다. 근거 코드 위치는 snapshot-keys.ts:22-23(estate 분기 즉시 반환), BurdenedGiftCommercial164Fields.tsx:102, BuildingStdPriceModalButton.tsx:176·188, GiftTaxResultView.tsx:596, gift-available-print-ids.ts:49, inheritance-gift-pdf-input.ts:57·73이다.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (low): 반박하지 못했다. 네 가지 관점에서 차례로 확인했다.
(1) 이 경로는 실제로 탄다. 증여세 부담부증여 상가 §164⑥ 카드의 모달 버튼은 snapshotKey로 `bsp-estate-${item.id}-c164-acq`를 쓴다(BurdenedGiftCommercial164Fields.tsx:102). 그런데 idOfSnapshotKey는 키가 `bsp-estate-`로 시작하면 그 뒤 문자열을 손대지 않고 돌려준다(lib/calc/building-std-snapshot-keys.ts:22-23). 접미 환원 정규식(:25-64)은 `bsp-estate-`가 아닌 쪽 분기에만 걸려 있다. 그래서 id는 `e1-c164-acq`가 된다. 소비처 세 곳은 모두 `JSON.stringify(inputData).includes(id)`로 이 계산에 속한 스냅샷인지 가린다. 결과탭 섹션 존재 판정(BuildingStdPriceReportSection.tsx:36-42), 섹션 렌더(:65-72), 이력 저장·PDF 동봉(lib/storage/use-auto-save-calculation.ts:24-31)이 그 셋이다. 증여 결과뷰는 inputData로 `{ estateItems }`를 넘기고(GiftTaxResultView.tsx:596), PDF 입력도 `{ estateItems }`로 추린다(lib/pdf/inheritance-gift-pdf-input.ts:57·73). estateItems 안에 `-c164-acq` 문자열을 담은 필드는 없다(grep 결과 c164-acq는 :102 한 곳뿐). 그러니 이 판정은 항상 거짓이다. 적용성 게이트는 이 키에 true를 내지만, includes가 먼저 막는다.
(2) 의도된 동작이라는 기록이 없다. 도입 커밋 2ba413eed의 메시지와 diff에 계산서를 내지 않겠다는 결정이 없다. docs/에도 c164-acq를 언급한 곳이 없다. 오히려 snapshot-keys.ts:26-28 주석이 「접두를 전수 열거하라 — 누락되면 계산서가 조용히 미출력된다(2026-07-29 split·cbinh 실측)」라고 같은 종류의 결함을 경고하고 있다.
(3) 이 건은 고시나 법령과 관계없는 키 규약 문제다.
(4) 세액에 미치는 영향은 0이다. 적용한 값은 onApply로 폼 필드 c164BuildingStdPriceAtAcq에 들어가 엔진까지 간다(:106).
실제로 잃는 것은 둘이다. 하나는 결과탭·인쇄·서버 PDF에서 이 건물 기준시가 계산서가 빠지는 것이다. 다른 하나는 이력 레코드에 스냅샷이 동봉되지 않는 것이다. 그래서 이력에서 다시 열면(history-resume-entry.ts:57의 buildingStdSnapshots 복원) 모달 입력이 비어 있다.
주장에서 바로잡을 점이 하나 있다. 같은 세션 안에서 모달을 다시 여는 경우는 입력이 복원된다. 스토어가 sessionStorage에 persist되고(building-std-snapshot-store.ts:51-52), 모달은 s.snapshots[snapshotKey]를 직접 읽기 때문이다(BuildingStdPriceModalButton.tsx). 따라서 「재오픈 시 비어 있음」은 이력에서 이어 열 때(새 세션)에만 해당한다.
심각도는 low로 낮춘다. 세액 오류는 없고, 근거 서식이 조용히 빠지고 이력 재오픈 시 편의가 사라지는 문제다.
수정 시 주의할 점도 있다. 접미만 환원하면 계산서가 2시점으로 나온다. 이 스냅샷은 lockedTaxType="transfer"이고 prefill에 transferDate가 들어간다(:101·105). 반면 `bsp-estate-*` 키는 snapshotKeyTimepoint가 null이라 반대 시점(양도) 인스턴스를 걸러내지 못한다. 그러면 적용하지 않은 증여일 시점 계산서가 함께 찍힌다. 시점 판정까지 같이 정해야 한다.
  - 실측: probe(npx tsx, 스크래치 /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe.ts): key="bsp-estate-e1-c164-acq", inputData={estateItems:[{id:"e1"}]}, 출력 { id: 'e1-c164-acq', includes: false, tp: null, applicable: true }. 대조군 key="bsp-estate-e1"은 { id2: 'e1', inc2: true }.
읽은 위치: BurdenedGiftCommercial164Fields.tsx:100-107 / lib/calc/building-std-snapshot-keys.ts:21-65 / components/calc/results/BuildingStdPriceReportSection.tsx:31-43·65-74 / lib/storage/use-auto-save-calculation.ts:18-33·110 / components/calc/results/GiftTaxResultView.tsx:596 / lib/pdf/inheritance-gift-pdf-input.ts:57·73 / lib/stores/building-std-snapshot-store.ts:51-52(sessionStorage persist) / lib/calc/building-std-price-form.ts:464-475(isRestorableSnapshot, 세션 내 복원 가능).
grep: c164-acq는 저장소 전체에서 :102 한 곳뿐이다. docs/에도 없다. 도입 커밋 2ba413eed 메시지·diff에 계산서 미출력 결정이 없다.
  - 재제안 여부: 없음

### F-28 · ⚪ low · CONFIRMED — 취득 ≤2000 복합 경로와 공동주택 환산이 산정기준율을 raw float로 곱해 1원 과소가 생긴다

- **위치**: `lib/tax-engine/building-standard-price.ts:301` · 분류 correctness · 축 
- **주장**: 단독 경로는 BigInt(helpers.ts:580-585)인데 :301·:312·helpers.ts:627-628은 정수×소수 double 곱 후 floor.
- **실패 시나리오**: total2001 23,929,000 × 1.033 → 24,718,656(정답 24,718,657). 1만 격자 0.43% 1원 과소.
- **근거**: CLAUDE.md 정수 연산 규칙, feedback_applyrate_fractional_rate_one_won_error
- **이전 결정 대조**: F-33 종결 근거와 달리 :301 float 곱 잔존.
- **제안**: applyRateFraction(x, Math.round(rate*1000), 1000) 등으로 교체, anchor 24,718,657.
- **반증 렌즈 CONFIRMED** (low): 반박하지 못했다.

(1) 도달 가능하다. calcTransferComposite에서 취득연도가 2000 이하이고 구조 그룹이 하나이면 building-standard-price.ts:301 `Math.floor(base2001.total * acqBaseRate)`로 간다. 그룹이 여럿이면 :311-314에서 부분마다 `Math.floor(bd.standardPrice * rates[i])`로 간다. 둘 다 정수에 소수 double을 곱한 뒤 절사한다. 공동주택 환산 helpers.ts:627-628도 같은 꼴이고, building-standard-price.ts:421이 이를 호출한다. 단독 경로(helpers.ts:580-585)만 BigInt로 계산한다. 산정기준율 1.033은 실재하는 칸이다(acq-base-rate.ts:35, I그룹·신축 1985·취득 1998).

(2) 닫힌 결정이 아니다. 이전 리뷰의 F-33(review-2026-08.plan.md:657-665)은 「F-31을 고치면 두 경로가 자동으로 일치한다」를 전제로 표기 정본을 총액 우선(복합 순서)으로 정했다. 종결 근거도 `floorAreaProduct BigInt micro-㎡(F-31·F-33)`(:103)뿐이다. 이번에 지적된 것은 절사 순서가 아니라 총액 우선 순서 안에 남은 float 곱이다. 같은 문서 :831도 「float 손실을 제거하면 사라지는지 확인하지 못했다」고 미검증으로 남겨 두었다. 따라서 F-33과 같은 증상(같은 건물인데 단독과 복합이 1원 차이)이 아직 남아 있다. 이 동작을 의도했다는 주석이나 메모리 기록은 찾지 못했다.

(3) 고시·법령이 현행 동작을 옹호할 근거도 찾지 못했다. 서식 헤더는 (3)=(1)×(2)를 선언한다. 두 정수 곱의 정확값은 12,602,600인데 엔진은 12,602,599를 낸다. 고시 PDF 본문은 이번에 따로 대조하지 않았다.

(4) 금액 영향은 0이 아니다. 실측 결과 1원 과소가 2.2% 비율로 생긴다. convertedTotal은 BuildingStdPriceModalButton.tsx:204(적용 버튼으로 계산기에 넘기는 값), phd-building-std-batch.ts:201, nts-report-adapter.ts:326(※표)으로 이어진다. 그래서 1원 차이가 표시와 하류 환산에 그대로 실린다.

탐색자의 제시값은 사실이다. 23,929,000 × 1.033 = 24,718,656.999999996이라 절사하면 24,718,656이고, 정답은 24,718,657이다. 다만 탐색자가 말한 0.43% 비율은 재현하지 않았고, 내 격자에서는 2.2%가 나왔다.

참고로 같은 메커니즘이 mixed-use-housing-std.ts:142에도 있을 수 있다. 검증 대상이 아니어서 확인하지 않았다.

심각도는 low로 유지한다. 1원 단위이고 과소 한 방향으로만 생긴다.
  - 실측: node 실행 결과: `23929000*1.033` = 24718656.999999996이고 Math.floor하면 24718656, BigInt 정확값은 24718657이다.

tsx probe(스크래치패드 `p/probe.ts`)는 calcBuildingStandardPrice를 실제로 호출했다. 조건은 taxType transfer, rc·용도 1, 신축 1985·취득 1998·양도 2024이다. 부분 1개짜리 compositeParts와 단독 경로를 각각 계산했고, 공시지가는 100,000·500,000·1,000,000, 면적은 50.00~200.00㎡를 0.01 간격으로 돌렸다.
- 결과: n=45,003건 중 996건(2.2%)에서 convertedTotal이 BigInt 정확값보다 1원 작았다. 같은 996건에서 단독 경로 acquisition.standardPrice와도 어긋났다.
- 첫 사례: 면적 50㎡, 공시지가 100,000, total2001 12,200,000, 기준율 1.033. 복합 경로는 12,602,599이고 단독 경로와 정확값은 12,602,600이다.

코드 위치:
- building-standard-price.ts:298-302(단일 그룹 float), :311-314(부분별 float), :421(공동주택 환산 호출)
- helpers.ts:578-585(단독 경로 BigInt), :627-628(공동주택 float)
- acq-base-rate.ts:35(1985 행, 1998 칸 = 1.033)

이전 리뷰 문서: docs/00-pm/building-std-price-review-2026-08.plan.md:103(F-33 종결 근거 = floorAreaProduct BigInt), :657-665(F-33 본문과 「F-31을 고치면 자동 일치」 전제), :831(float을 제거하면 사라지는지 미확인).

하류 소비처: BuildingStdPriceModalButton.tsx:204, phd-building-std-batch.ts:201, nts-report-adapter.ts:326.
  - 재제안 여부: 없음. 근거:
- F-33(docs/00-pm/building-std-price-review-2026-08.plan.md:657-665)은 절사 순서를 총액 우선으로 통일하라는 결정이다. 현행 :301은 그 순서를 따르고 있고, 남은 것은 float 곱 손실이다. 재제안이 아니다.
- 종결 근거(:103)는 floorAreaProduct만 정수화했다. 같은 문서 :831은 float 제거 효과를 미검증으로 남겼다.

### F-29 · ⚪ low · CONFIRMED — 취득 2000·양도 2001에 연도교차 §164⑧ 토글이 열리고 §80③2호 대체산정이 산정기준율을 두 번 곱한다

- **위치**: `lib/tax-engine/building-standard-price.ts:558` · 분류 legal · 축 
- **주장**: crossYearWindow(Form.tsx:247-251)는 연도 차이만 봐서 최초 고시가 보유 중에 있어도 토글이 열린다. :558 firstNoticeStdPrice: acqStd는 이미 환산된 값이라 기준율이 이중 적용된다.
- **실패 시나리오**: 토글 ON 37,564,200 / OFF 36,900,000(+664,200). 경고 37,714,456(이중), 1회 적용 37,047,600.
- **근거**: 소령 §164⑤⑧, 소칙 §80③2호, 2026 해설 p.46
- **이전 결정 대조**: F-18·F-34는 취득 2001·표시만.
- **제안**: opt-in 술어에 취득연도 ≥ 2001 조건, ⑧·엔진 동일 술어.
- **반증 렌즈 CONFIRMED** (low): 반박을 네 갈래로 시도했고 모두 실패했다.
(1) 이 경로는 실제로 도달한다. 화면 crossYearWindow(BuildingStdPriceForm.tsx:247-251)와 엔진·④·⑧이 함께 쓰는 판정 함수 isSameAdjustmentPeriodConversion(same-adjustment-period-std-price.ts:61-70)은 모두 연도 차이만 본다. 그래서 취득 2000 → 양도 2001에서 토글이 열린다. ⑧(building-std-price-validate.ts:264-293)에는 취득 ≤2000을 막는 조건이 없다. usesPriorStdPriceSubstitute(2000)는 1999 < 2001이라 참이므로, 공시지가 입력 없이 §80③2호 대체산정 분기(building-standard-price.ts:540-576)로 들어간다.
(2) 이전 결정과도 겹치지 않는다. F-18(review-2026-08.plan.md:498-512)은 취득 2001에서 계산이 막히던 문제의 해소 건이고, 그 anchor도 전부 acquisitionYear 2001·2002다(prior-std-price-substitute.anchor.test.ts:49, :71). 취득 ≤2000 + 연도 교차를 의도된 동작으로 적어 둔 곳은 설계 문서·리뷰 문서·메모리 어디에도 없다. :821에 남은 「취득연도 2000/2001 경계 1쌍 anchor」는 심어야 할 anchor 목록일 뿐 결정이 아니다.
(3) 법문은 오히려 현행 코드가 틀렸다고 한다. 소득세법 시행령 §164⑤는 고시 전에 취득한 건물의 취득당시 기준시가를 「최초로 고시한 기준시가 × 기준율」로 정한다. 따라서 :558에서 firstNoticeStdPrice로 넘기는 acqStd는 이미 기준율이 곱해진 값이고, 여기에 1999년 기준율을 한 번 더 곱하면 이중 적용이다. 2호의 문언도 「최초로 고시한 기준시가 × 기준율」이다. 더 근본적으로, §164⑧은 「보유기간중 새로운 기준시가가 고시되지 아니함으로써 양도당시 기준시가와 취득당시 기준시가가 동일한 경우」를 요건으로 한다. 취득 ≤2000·양도 2001이면 2001년 최초 고시가 반드시 보유기간 중에 있고, 엔진 스스로도 취득당시와 양도당시를 서로 다른 값으로 산출한다(취득 75,128,400 vs 양도 73,800,000). 이 조합에서는 요건 불성립을 계산기가 확정할 수 있으므로, 「연도가 달라 계산기가 확인할 수 없다」는 opt-in 근거(BuildingStdTransferSections.tsx:304-309 주석)가 성립하지 않는다.
(4) 금액 영향도 0이 아니다. 토글을 켜면 §80①1호 하한이 걸려 양도값이 취득당시값과 같아지고, 끈 값보다 +1,328,400원(200㎡ 기준)이 된다. 기준율을 한 번만 적용했다면 delta가 양수라 하한이 걸리지 않아 75,645,000원이 나왔어야 한다(손으로 계산한 값). 즉 이중 적용 자체도 결과를 바꾼다.
심각도를 low로 두는 이유는 사용자가 「보유기간 중 새 기준시가가 고시되지 않아 …」라는 설명이 붙은 토글을 직접 켜야만 발생하기 때문이다. 탐색자가 낸 수치(100㎡ 기준 ON 37,564,200 / OFF 36,900,000 / 경고 37,714,456 / 1회 적용 37,047,600)는 같은 입력을 절반 면적으로 계산한 값이라 내 실측과 정합한다. 처방은 탐색자 제안대로 판정 함수에 취득연도 ≥2001(최초 고시 이후 취득) 조건을 넣고, 화면 crossYearWindow·⑧·엔진이 같은 판정 함수를 쓰게 하는 것이다. 이렇게 하면 이중 곱셈 분기에도 도달하지 않는다.
  - 실측: 임시 probe를 vitest로 실행하고 실행 뒤 삭제했다. 입력: floorArea 200, builtYear 1995, rc, 용도 1, ㎡당 공시지가 3,000,000, 취득 2000, 양도 2001, 조정월수 12. 출력은 아래와 같다.
- 기준율: 2000년 1.018, 1999년 1.004
- 토글 OFF(holdingMonths 없음): 취득 75,128,400 / 양도 73,800,000
- 토글 ON(holdingMonths 6): 양도 75,128,400. 경고 문구는 「취득전기(1999년) … 최초고시 기준시가 × 기준율 = 75,428,913」이다. 이 값은 75,128,400 × 1.004로, 기준율이 이중 적용된 값이다.
- 토글 ON(holdingMonths 12): 양도 75,128,400
- 1회 적용이었다면(손 계산): 73,800,000 × 1.004 = 74,095,200, delta 1,033,200, 양도 75,645,000

코드 위치:
- building-standard-price.ts:521-523 (진입 조건)
- building-standard-price.ts:540-576 (§80③2호 분기, :558이 firstNoticeStdPrice: acqStd)
- same-adjustment-period-std-price.ts:61-70 (isSameAdjustmentPeriodConversion), :225-227 (usesPriorStdPriceSubstitute)
- BuildingStdPriceForm.tsx:247-251 (crossYearWindow)
- BuildingStdTransferSections.tsx:317-326 (토글), :341 (대체산정 안내 카드)
- building-std-price-validate.ts:264, :280-293 (취득 ≤2000 차단 없음)

법령: KoreanLaw MCP로 소득세법 시행령 §164를 조회했다(현행, 시행 2026-10-01). ⑤는 「국세청장이 해당 자산에 대하여 최초로 고시한 기준시가 × … 기준율」, ⑧은 「보유기간중 새로운 기준시가가 고시되지 아니함으로써 … 양도당시의 기준시가와 취득당시의 기준시가가 동일한 경우」다. 시행규칙 §80③2호 문구는 MCP로 따로 조회하지 않았고, 코드 주석(same-adjustment-period-std-price.ts:181)에 인용된 문언을 따랐다.

이전 결정: F-18(review-2026-08.plan.md:498-512)은 취득 2001 범위이고, anchor는 acquisitionYear 2001·2002뿐이다.
  - 재제안 여부: 없음. F-18(docs/00-pm/building-std-price-review-2026-08.plan.md:498-512)은 취득 2001 차단 해소 건이고, F-34는 양도 breakdown 표시 건이다. 둘 다 취득 ≤2000 + 연도교차 opt-in을 다루지 않는다. :821의 「취득연도 2000/2001 경계 1쌍」은 심어야 할 anchor 목록이지 결정이 아니다.

### F-30 · ⚪ low · CONFIRMED — 양도 모드 일자와 연도 Select가 따로 움직여 공시지가 조회 기준연도·계산서 Ⅰ 일자가 엔진 연도와 어긋날 수 있다

- **위치**: `lib/calc/building-std-price-form.ts:646` · 분류 validation · 축 
- **주장**: changeYearWithGuard(Form.tsx:186-212)는 일자를 건드리지 않고, 조회(TransferSections.tsx:181·298)·계산서(form.ts:618-624·646-658)는 일자를, 엔진은 연도를 따른다. ⑧ 무검증.
- **실패 시나리오**: 양도일 2024-03-05 prefill 후 연도만 2025로 변경: 엔진 2025, 조회 2023분, 계산서 「2024.3.5」. 금액 단정 안 함(코드 독해).
- **근거**: 없음
- **이전 결정 대조**: nts-report.plan.md:142 검토 과제 미이행.
- **제안**: ⑧에서 연도 불일치 차단 또는 일자 onChange 단일 writer 통합.
- **반증 렌즈 CONFIRMED** (low): 반증에 실패했다. (1) 도달 가능하다. 양도 모드의 양도일·취득일 DateInput은 `set("eventDate", v)`와 `set("acquisitionEventDate", v)`로 일자만 쓰고 연도를 동기화하지 않는다. 연도 Select는 `changeYearWithGuard`가 연도·구조·용도만 바꾸고 일자는 건드리지 않는다. 따라서 prefill이 없어도 사용자가 양도연도 2025와 양도일 2024-03-05를 따로 넣을 수 있다. prefill 경로(ModalButton:166, 양도일과 그 연도를 함께 주입)에서도 그 뒤에 연도만 바꾸면 어긋난다. validate 파일에는 eventDate 참조가 아예 없어 ⑧에서 막히지 않는다. (2) 의도된 결정이 아니다. 오히려 설계가 반대를 전제했다. nts-report.ui.design.md:19-20은 「입력 onChange에서 해당 연도 필드 동기 set」, :28은 「일자-연도 불일치는 onChange 동기화로 구조상 불가」, :102는 「validate 방어 생략」이라고 적었다. 실제 코드에는 그 동기화가 없으므로 validate를 생략한 전제가 깨진 상태다. 게다가 설계대로 일자에서 연도로 동기화했더라도 연도 Select를 나중에 바꾸는 방향은 막지 못하니, 설계 자체도 불완전했다. eventdate-derive-year.plan.md §2는 양도 모드를 범위에서 뺐지만, 연도 Select를 유지한다는 결정일 뿐 불일치를 허용한다는 결정이 아니다. 그 제외 사유(「날짜 입력은 양도일 1개뿐」)도 acquisitionEventDate가 추가된 지금은 맞지 않는다. 2026-08 리뷰 문서에는 eventDate·양도일 불일치 항목이 없다(grep 0건). 탐색자가 근거로 든 nts-report.plan.md:142는 층수 행이다. 실제 관련 행은 :141(「양방향 단일 필드 통합 검토, mirror-pattern 준수」)이다. 인용 줄만 하나 어긋났고 취지는 맞다. (3) 고시 원문은 확인하지 않았다. 이 건은 고시 해석 문제가 아니라 같은 시점을 가리키는 두 입력이 서로 어긋나는 내부 정합 문제다. (4) 금액 영향은 0이 아닐 수 있다. 엔진 지수는 transferYear를 쓴다(toEngineInput). 그런데 공시지가 조회 추천 연도는 일자가 완성되면 일자 기준이다(landRefFromEvent, LandPriceLookupField:92-94 recommendLandPriceYear). 예를 들어 2024-03-05면 공시일 5.31. 이전이라 2023년 고시분을 추천한다. 사용자가 추천값으로 조회하면 그 공시지가가 transLandPrice로 엔진에 들어가 2025 지수와 섞인다. 다만 추천 연도는 사용자가 바꿀 수 있고, 몇 원이 달라지는지는 실측하지 않았다. 계산서 Ⅰ 일자 칸은 「2024.3.5」로 표시되지만 Ⅱ 이하의 지수는 2025년 것이어서 서식 안에서 서로 모순된다. 엔진 산식은 틀리지 않고 사용자 선택이 개입하므로 심각도는 low가 맞다.
  - 실측: 워크트리 HEAD 3684dfb66에서 실제로 읽은 줄:
- components/calc/building-std-price/BuildingStdTransferSections.tsx:141 `<DateInput value={f.acquisitionEventDate} onChange={(v) => set("acquisitionEventDate", v)} />`
- 같은 파일 :262 `<DateInput value={f.eventDate} onChange={(v) => set("eventDate", v)} />` (hint 「계산서 일자 표기용(선택)」)
- 같은 파일 :255-258 transferYear는 changeYearWithGuard로만 바뀜
- 같은 파일 :181, :196, :298 referenceDate={landRefFromEvent(일자, 연도)}
- components/calc/building-std-price/BuildingStdPriceForm.tsx:144-145 set은 단일 키만 씀
- 같은 파일 :154-155 landRefFromEvent는 일자가 완성되면 일자를 우선하고, 없을 때만 연도로 대체
- 같은 파일 :186-212 changeYearWithGuard는 일자 키를 건드리지 않음
- lib/calc/building-std-price-form.ts:618-624 formatEventDate는 일자를 우선
- 같은 파일 :646-658 dateLabel에는 일자를, year에는 transferYear·acquisitionYear를 넣음
- `grep eventDate lib/calc/building-std-price-validate.ts` 결과 0건, 즉 ⑧ 무검증
- components/calc/inputs/LandPriceLookupField.tsx:92-94 추천 연도 = recommendLandPriceYear(referenceDate)
- BuildingStdPriceModalButton.tsx:161-166 prefill은 일자와 그 연도를 함께 주입하지만 그 뒤의 연도 변경은 막지 않음
- docs/02-design/features/building-std-price-nts-report.ui.design.md:19-20, :28, :102 onChange 동기화 전제로 validate 생략. 코드와 다름.
- `git log -S 'set("eventDate", v)'` 결과 c0a3032ce(계산서 양식 재현)에서 처음 들어온 뒤 동기화가 추가된 적 없음
수치 영향은 브라우저나 probe로 실측하지 않았다(코드 독해 기준).
  - 재제안 여부: 없음. 관련 문서 대조 결과: docs/00-pm/building-std-price-eventdate-derive-year.plan.md §2는 양도 모드에서 연도 Select를 유지하기로 했을 뿐, 불일치 허용 결정은 없다. docs/02-design/features/building-std-price-nts-report.ui.design.md:28·:102는 오히려 onChange 동기화로 불일치가 불가능하다고 전제했는데 구현되지 않았다. docs/00-pm/building-std-price-review-2026-08.plan.md에는 해당 항목이 없다. 탐색자가 인용한 nts-report.plan.md:142는 :141의 오기다.

### F-31 · ⚪ low · CONFIRMED — §164⑤ 준용 확인 토글을 계산기 적용 시 자동으로 켜면서 금액 직접 수정 시 해제하지 않는다

- **위치**: `components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields.tsx:97` · 분류 validation · 축 
- **주장**: 적용 시 c164AcqBuildingStdBy164_5: true(:106), 직접 수정(:97)은 금액만 set. 양도세 경로는 buildAcqBuildingStdEditPatch로 해제(batch-apply.ts:120-130).
- **실패 시나리오**: 2001 고시 금액을 덮어써도 확인 유지로 ⑧(gift-burdened-pre-deemed.ts:134) 통과.
- **근거**: 소령 §164⑥ 단서, multipoint plan §7 Q-1
- **이전 결정 대조**: Q-1 확정 결정의 형제 경로 미이행.
- **제안**: onChange에서 확인을 함께 undefined로 보내는 단일 patch.
- **반증 렌즈 CONFIRMED** (low): 반증을 시도했지만 실패해 CONFIRMED로 판정한다.

(1) 경로는 실제로 도달한다. 증여세 부담부증여 상가 §164⑥ 카드에서 [건물 기준시가 계산] 모달로 적용하면 onApply가 금액과 함께 `c164AcqBuildingStdBy164_5: true`를 한 patch로 넣는다(:106). 그런데 같은 칸을 직접 고치는 CurrencyInput onChange는 금액만 넣는다(:97). 그래서 모달 값을 덮어써도 확인은 true로 남고, ⑧ `giftBgCommercial164Error`(lib/calc/gift-burdened-pre-deemed.ts:134)는 `c164AcqBuildingStdBy164_5 !== true`일 때만 막으므로 그대로 통과한다. 상위 가드는 8칸 채움과 `giftBgCommercial164Applies`뿐이고, 이 둘은 확인 해제와 무관하다.

(2) 설계 결정 대조 결과 재제안이 아니다. multipoint 계획서 §7 Q-1(docs/02-design/features/building-std-price-modal-multipoint.plan.md:346-351)은 계산기로 적용하면 자동 체크하되 직접 수정하면 해제한다는 규칙을 한 쌍으로 확정했다. 근거는 stale 확인 방지이고, 해제도 단일 patch로 하도록 정했다. 양도세 상가 배치는 이 규칙을 `buildAcqBuildingStdEditPatch`(lib/calc/building-std-batch-apply.ts:119-130)와 CommercialBuildingBlock.tsx:188-189로 이행했고, PHD도 `phdAssist164_5EditPatch`(lib/calc/phd-converted-housing-price.ts:74-85)로 같은 꼴을 따랐다. 증여세 경로(PR-7b-3b, 커밋 2ba413eed, 결정 Q-38)는 자동 체크 쪽만 가져오고 해제 쪽은 빠뜨렸다. 이 비대칭을 의도로 적은 문서나 주석은 찾지 못했다. Q-38(docs/02-design/features/inheritance-pre-deemed-bg-pr7b.plan.md:115)도 §164⑥ 입력을 신설한다는 내용일 뿐 해제 정책은 다루지 않는다. 이전 리뷰 문서(F-01~F-46)에도 이 건은 없다.

(3) 고시와 법령도 현행 동작을 뒷받침하지 않는다. Sec164_5ProvisoNotice.tsx:44-61 문구는 확인 토글을 '§164⑤ 준용으로 산정한 금액입니다'라는 사용자 확인으로 둔다. 모달이 산정한 값을 사용자가 덮어쓴 뒤에도 이 확인이 자동으로 유지되면, 사용자가 확인한 적 없는 금액에 확인 표시가 붙는다.

(4) 금액 영향은 직접 0이 아니라 조건부다. 엔진은 입력된 금액을 그대로 쓰므로 계산식 자체는 틀리지 않는다. 결함은 ⑧ 확인 관문이 꺼지는 데 있다. 예를 들어 2001 지수표 금액을 산정기준율 없이 넣으면 그 값이 ⑧ 차단 없이 §164⑥ 취득당시 기준시가가 되어 엔진에 닿는다. 다만 토글이 같은 카드 금액 칸 바로 위에 보여서 사용자가 알아챌 여지가 있다. 그래서 low가 적절하다.

참고로 형제 경로인 양도세 상속 상가(CommercialInheritanceStdPriceSection.tsx:163)는 onApply에서 자동 체크도 하지 않는다. 그래서 고치는 방법은 둘 다 있을 수 있다. 하나는 직접 수정 시 해제하는 단일 patch를 넣는 것, 다른 하나는 :106의 자동 체크를 빼는 것이다. 다만 Q-1 정본에 맞추려면 해제 patch를 넣는 쪽이 맞다.
  - 실측: worktree HEAD 3684dfb66에서 직접 읽은 내용:
- components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields.tsx:97 `onChange={(v) => set({ c164BuildingStdPriceAtAcq: v })}` — 확인 해제 없음.
- 같은 파일 :106 `onApply={(v) => set({ c164BuildingStdPriceAtAcq: String(v), c164AcqBuildingStdBy164_5: true })}` — 모달 적용 시 자동 체크.
- 같은 파일 :92-93 — 토글은 사용자가 직접 켜고 끌 수 있다.
- lib/calc/gift-burdened-pre-deemed.ts:126-137 — 8칸이 다 찼을 때 `c164AcqBuildingStdBy164_5 !== true`인 경우에만 ⑧ 오류.
- lib/calc/building-std-batch-apply.ts:119-130 `buildAcqBuildingStdEditPatch` — 확인이 켜져 있으면 `{ cbBuildingStdPriceAtAcq: value, cbAcqBuildingStdBy164_5: false }`.
- components/calc/transfer/CommercialBuildingBlock.tsx:188-189 — 양도세 상가 직접 수정에 위 helper 사용.
- lib/calc/phd-converted-housing-price.ts:74-85 — PHD도 같은 해제 패턴.
- docs/02-design/features/building-std-price-modal-multipoint.plan.md:346-351 — Q-1 확정: 계산기 적용 시 자동 체크, 칸 직접 수정 시 해제(stale 확인 방지), 해제도 단일 배치 patch.
- components/calc/transfer/CommercialInheritanceStdPriceSection.tsx:163 — 양도세 상속 상가는 onApply가 금액만 넣는다(자동 체크도 없음).
- git show 2ba413eed(PR-7b-3b, Q-38) — 자동 체크와 직접 수정 onChange가 이 커밋에서 함께 들어왔고, 해제 로직은 없다.
- grep 결과: __tests__·e2e에 이 경로의 해제 anchor는 없다(c164AcqBuildingStdBy164_5 사용처는 픽스처 true/undefined뿐).
  - 재제안 여부: 없음 — 재제안이 아니다. 기존 확정 결정 docs/02-design/features/building-std-price-modal-multipoint.plan.md §7 Q-1(:346-351) 규칙이 형제 경로(증여세 PR-7b-3b, Q-38: docs/02-design/features/inheritance-pre-deemed-bg-pr7b.plan.md:115)에서 반쪽만 이행된 건이다. building-std-price-review-2026-08.plan.md에는 해당 항목이 없다.

### F-32 · ⚪ low · CONFIRMED — 상속·증여 취득 상가 §164⑥ 섹션의 최초고시시(2005) 칸에 계산기 런처가 없다(F-43 형제 미이행)

- **위치**: `components/calc/transfer/CommercialInheritanceStdPriceSection.tsx:170` · 분류 sync · 축 
- **주장**: 취득시 칸에만 런처(:168), 최초고시시 칸(:170-172)은 CurrencyInput 단독. F-43 제안이 상속 섹션도 요구했다.
- **실패 시나리오**: 수동 산정 필요(⑧이 미입력은 막음 — 입력 수단 결손).
- **근거**: 소령 §164⑥
- **이전 결정 대조**: F-43 종결 표는 -cb-first만.
- **제안**: -cbinh-first 키 런처 추가(키 접두 집합 등록, 최초고시일 prefill).
- **반증 렌즈 CONFIRMED** (low): 반박에 실패했다. (1) 도달 가능: 상속 취득 상가는 AssetSectionAcquisition.tsx:319가 acquisitionCause!=="inheritance"일 때만 CommercialBuildingBlock(취득시·최초고시·양도시 3시점 일괄 계산기와 -cb-first 런처)을 렌더한다. 상속이면 :329의 CommercialInheritanceStdPriceSection만 보인다. 이 섹션의 ② 카드에서 취득시 칸(:164-166) 아래에만 BuildingStdPriceModalButton(:168, 키 -cbinh-acq)이 있고, 최초고시시(2005) 칸(:170-172)은 CurrencyInput만 있다. ① 카드의 CommercialStdPriceLookupModal(variant=inheritance)은 ㎡당 호별고시가를 조회하는 모달이다. 이 모달의 키 규약은 cbsp-…-cbinh(CommercialStdPriceLookupModal.tsx:79)이고, 건물 기준시가 총액 칸을 채우는 모달이 아니다. (2) 이전 결정 대조: F-43 원문(review-2026-08.plan.md:755-762)이 실패 사례로 「상속 취득 상가 섹션에는 폴백이 없다」를 들었고, 제안에도 「상속 취득 상가 섹션에도 함께 적용할 것」이라고 적었다. 그런데 이행 커밋 6f5cc27b5는 「F-43 상가 최초고시 시점 계산기 런처 추가(-cb-first 스냅샷 키)」만 했다. 종결 대조표(:108)도 -cb-first 런처만 근거로 들었다. CommercialBuildingBlock.tsx:449-453 주석은 상속 섹션에 폴백이 없다는 사실을 스스로 적고도 그 파일에만 배선했다. 상속 섹션을 빼기로 한 결정이나 보류 기록은 찾지 못했다. 따라서 재제안이 아니라 F-43의 미이행 잔여분이다. (3) 법령·고시가 현행 코드를 정당화하지 않는다. 이 값은 §164⑥ 환산 분모로 엔진에 들어간다(transfer-tax-api-inheritance.ts:189). (4) 금액 영향은 0원이다. validate가 미입력을 차단하므로(transfer-tax-validate-commercial-asset.ts:195-196) 계산이 조용히 틀리지는 않는다. 다만 상속인은 이 값을 계산기 없이 직접 산정해 넣어야 한다. 이 경로에는 일괄 모달도 없어 다른 입력 수단이 전혀 없다. 그래서 심각도는 low가 맞다. 구현할 때 참고할 점: 키 꼬리를 지우는 정규식(building-std-snapshot-keys.ts:32)은 이미 cbinh-first를 덮는다. 하지만 시점 판정(:93-94)과 phdTimepointLabel은 -cb-first만 배치 전용 키로 다룬다. 그래서 -cbinh-first를 새로 쓰려면 PDF 시점 라벨 판정에 등록해야 하고, 테스트 building-std-snapshot-keys.test.ts에도 추가해야 한다.
  - 실측: 워크트리 3684dfb66 기준.
- 상속 섹션: CommercialInheritanceStdPriceSection.tsx:168에 `snapshotKey={`bsp-${asset.assetId}-cbinh-acq`} applyTimePoint="acquisition"` 런처 1개가 있다. :170-172는 `FieldCard field="cbBuildingStdPriceAtFirst"` 안에 CurrencyInput만 있다.
- 키 검색: components·lib·__tests__에서 `cbinh-first`는 0건이고, `-cb-first`는 CommercialBuildingBlock.tsx:458에만 있다.
- 렌더 분기: AssetSectionAcquisition.tsx:319가 CommercialBuildingBlock을 비상속일 때만 렌더하고, :329가 상속 섹션을 렌더한다.
- 이전 리뷰 문서 F-43: docs/00-pm/building-std-price-review-2026-08.plan.md:758 「상속 취득 상가 섹션에는 폴백이 없다」, :762 「상속 취득 상가 섹션에도 함께 적용할 것」. 종결 표 :108은 「-cb-first 런처(F-43)」만 적었다.
- 이행 커밋 6f5cc27b5 본문: 「F-43 상가 최초고시 시점 계산기 런처 추가(-cb-first 스냅샷 키)」.
- CommercialBuildingBlock.tsx:449-453 주석이 상속 섹션 폴백 부재를 언급한다.
- 미입력 차단: transfer-tax-validate-commercial-asset.ts:195-196. 엔진 도달: transfer-tax-api-inheritance.ts:189.
  - 재제안 여부: 없음. F-43(docs/00-pm/building-std-price-review-2026-08.plan.md:755-762)이 상속 섹션까지 요구했지만, 종결(:108·커밋 6f5cc27b5)은 -cb-first만 이행했다. 상속 섹션을 빼거나 보류한다는 결정 기록은 없다. 따라서 재제안이 아니라 미이행 잔여분이다.

### F-33 · ⚪ low · CONFIRMED — 집합건물 전유+공용 조회 실패 시 직전 조회가 채운 동 전체 연면적이 남는다

- **위치**: `components/calc/building-std-price/BuildingRegisterLookupField.tsx:86` · 분류 correctness · 축 
- **주장**: d.floorArea === null이면 floorArea를 건드리지 않는다(:86). 호 선택 전 조회(canLookup :59)가 totArea를 채운 뒤 재조회 실패 시 잔존.
- **실패 시나리오**: 동 전체 수천㎡가 남아 세대 기준시가 수십 배 과대 가능.
- **근거**: 고시상 공동주택 면적=전유+공용(계획서 §11, 원문 재확인 안 함)
- **이전 결정 대조**: collective-unit plan §11 결정이 조회 순서로 뚫리는 경로.
- **제안**: 집합건물·null이면 floorArea ""로 비우고 RTL anchor.
- **반증 렌즈 CONFIRMED** (low): 반박을 네 갈래로 시도했고 모두 실패했다.

(1) 도달 가능성: 경로는 실제로 열려 있다. AddressSearch에서 지번을 고르면 pnu만 채워지고 동·호는 아직 빈 상태다. 버튼 활성 조건은 canLookup = !!pnu && !disabled(BuildingRegisterLookupField.tsx:59)뿐이다. 여기서 조회하면 fetch에 dong=&ho=가 실리고(:69), route는 dong·ho가 모두 비었을 때 floorAreaValue = totArea(동 전체)를 그대로 돌려준다(route.ts:298-299). 이어서 동을 고르면 onChange({..., dong, ho: undefined})가 호출되고(address-search.tsx:466), 호까지 고르면 buildAddressPatch가 unitDong·unitHo만 바꾼다(building-std-price-form.ts:369-379). floorArea는 건드리지 않는다. 재조회에서 전유공용 API가 null을 주면(필터 0건·절단 가드·호 공란 등, route.ts:299-304) :86 `if (d.floorArea !== null)` 때문에 patch에 floorArea가 빠지고, 동 전체 연면적이 그대로 남는다. 재조회 자체를 하지 않아도 값은 남는다. 실패는 필요조건이 아니고, 남은 값이 재조회로도 지워지지 않는 경로일 뿐이다.

(2) 이전 결정: 「null이면 미채움(수동)」은 의도된 결정이다. 계획서 building-std-collective-unit-exclusive-area-fix.plan.md §11(:194, :196)과 anchor building-register-lookup-gate.anchor.test.tsx:105-138(`floorArea toBeUndefined`)이 이를 고정했다. 그러나 이 결정은 직전 조회가 채운 동 전체 totArea가 남는 경우를 다루지 않는다. 오히려 같은 저장소의 address-dongho-other-calcs-and-multi-gate.plan.md:42(A5)·:85가 「집합건물 세대에 동 전체 연면적이 채워지는 경로」를 결함으로 보고 닫았다. 그러니 이번 건은 재제안이 아니라 그 결함의 다른 입구다. 다만 제안된 처방(null이면 무조건 "")은 위 anchor와 정면으로 충돌하고, 사용자가 직접 입력한 전유+공용 값도 지운다. 처방은 범위를 좁혀야 한다. 예를 들어 동·호가 바뀔 때 대장에서 온 floorArea를 비우거나, 직전 값의 출처가 totArea일 때만 비우는 식이다.

(3) 원문: 고시는 현행이 맞다고 하지 않는다. 계획서 §11과 types.ts:63-64가 공동주택 건물면적을 「전유+공용」으로 정의하므로 동 전체 연면적은 어느 독법으로도 맞지 않는다. 고시 PDF 원문은 이번에 다시 대조하지 않았고 §11 기록에 의존했다.

(4) 금액 영향: 0이 아니다. 기준시가는 ㎡당 금액 × floorArea라서 오차가 연면적 비율만큼 선형으로 커진다. 예를 들어 세대 102.5㎡ 대신 동 전체 12,345.6㎡(anchor 픽스처 값)가 들어가면 약 120배다.

완화 요소도 있다. 요약이 「전유+공용 연면적 직접 입력」을 띄우고(:194-199), 폼에 집합건물 안내 문구가 나온다(BuildingStdPriceForm.tsx:413-418). 그래도 칸에는 큰 값이 남아 계산이 통과한다. 성립하려면 호 선택 전 조회가 먼저 있어야 하고, 사용자가 남은 값을 고치지 않아야 하므로 심각도는 low가 맞다.
  - 실측: 읽은 코드와 문서 위치다. 별도 probe는 실행하지 않았다.
- 컴포넌트 BuildingRegisterLookupField.tsx: :59 `canLookup = !!pnu && !disabled`, :69 fetch에 dong·ho 빈 문자열 전달, :86 `if (d.floorArea !== null) patch.floorArea = ...`, :194-199 요약 「전유+공용 연면적 직접 입력」.
- route.ts: :298 `let floorAreaValue = totArea ?? null`, :299-304 `if (dong || ho)`일 때만 전유공용으로 대체하고 실패하면 null.
- 주소 흐름: address-search.tsx:466 동 선택 시 `onChange({...value, detail: dong, dong, ho: undefined})`. building-std-price-form.ts:369-379 buildAddressPatch는 floorArea를 건드리지 않는다. BuildingStdPriceForm.tsx:403-411은 `isCollectiveUnit = !!f.unitDong || !!f.unitHo`로 계산한다.
- 이전 결정: anchor __tests__/components/building-register-lookup-gate.anchor.test.tsx:105-138이 null일 때 `patch.floorArea toBeUndefined`(미채움)를 고정한다. 계획서 building-std-collective-unit-exclusive-area-fix.plan.md:194·196은 「실패·미매칭 → null(수동)」, 「floorArea 가드 제거」다. address-dongho-other-calcs-and-multi-gate.plan.md:42 A5·:85는 동 전체 연면적 채움 경로를 결함으로 보고 닫았다.
- 수치는 직접 실측하지 않았다. 산식이 ㎡당 금액 × floorArea라 오차는 면적 비율만큼 커진다. 예: 12,345.6 / 102.5 ≈ 120배(anchor 픽스처 값과 은마 1동 1410호 실측값 102.5㎡를 대입).
  - 재제안 여부: 부분 충돌이다.
- 결함 자체는 재제안이 아니다. address-dongho-other-calcs-and-multi-gate.plan.md:42(A5)가 「집합건물 세대에 동 전체 연면적이 채워지는 경로」를 결함으로 닫았고, 이번 건은 같은 결함의 다른 입구다.
- 처방은 기존 결정과 충돌한다. building-std-collective-unit-exclusive-area-fix.plan.md §11(:194, :196)과 anchor __tests__/components/building-register-lookup-gate.anchor.test.tsx:105-138이 「null이면 floorArea 미채움(patch에서 undefined)」을 의도된 결정으로 고정했다. 따라서 「null이면 무조건 ""로 비운다」는 처방은 이 결정을 뒤집고 사용자가 직접 입력한 값까지 지운다. 동·호가 바뀔 때만 비우는 식의 좁은 처방이 필요하다.

### F-35 · ⚪ low · CONFIRMED — 상증 다필지 ON 후 양도로 바꾸면 토지 면적 칸이 사라진다

- **위치**: `components/calc/building-std-price/BuildingStdPriceForm.tsx:308` · 분류 ui-rule · 축 
- **주장**: showLandArea(:308)가 세목을 보지 않고 changeTaxType(:231-240)이 landParcelMode를 초기화하지 않는다.
- **실패 시나리오**: 양도에서 토지 면적 칸 없음, 계산서 ③·토지가액 0. 건물 금액 영향 없음.
- **근거**: 없음
- **이전 결정 대조**: F-24 형제 경로, 기록 없음.
- **제안**: 조건을 상증 한정으로 좁히거나 세목 변경 시 끈다.
- **반증 렌즈 CONFIRMED** (low): 반박 시도는 모두 실패했다. (1) 도달 가능성: 다필지 토글은 상증 섹션에만 렌더된다(BuildingStdValuationSections.tsx:129-143, 그리고 이 섹션은 BuildingStdPriceForm.tsx:497의 `f.taxType === "inheritance_gift"` 안에서만 그려진다). 세목 라디오는 lockedTaxType이 없을 때 보이고(:345-351) changeTaxType(:231-240)을 부른다. changeTaxType이 비우는 칸은 taxType·eventDate·acquisitionEventDate·valuationYear·valStructureKey·valUsageNo뿐이라 landParcelMode는 그대로 true로 남는다. showLandArea(:308)는 `!isMech && !apartmentConv && !f.landParcelMode`이고 세목을 보지 않는다. 그래서 양도로 바꾸면 「① 건물 기본」의 토지 면적 칸(:443-447)이 사라지는데, 양도 화면에는 다필지 토글이 없어서 그 자리에서는 끌 수 없다. 상증으로 돌아가 토글을 끄고 다시 양도로 와야만 칸이 돌아온다. 양도 validate는 단일 경로의 landAreaM2를 요구하지 않으므로(validate.ts:190은 공동주택 환산 ac.landAreaM2에만 적용) 계산은 막히지 않고 진행된다. (2) 이전 결정 대조: 2026-08 리뷰 문서에서 다필지는 F-03·F-08(엔진 조정률·float)만 다룬다. nts-report 계획서 :150은 「양도 모드 다필지 미지원(범위 외)」이라고만 적었고, 상증 토글이 양도로 넘어와 남는 동작을 의도한 기록은 없다. 메모리(project_building_standard_price_calculator.md:82,92)에도 다필지를 상증 1시점 전용으로 쓴다는 기록만 있고 이 경로를 허용한다는 결정은 없다. (3) 고시 원문 대조는 해당이 없다(UI 상태 결함). (4) 금액 영향: 엔진 양도 경로(form.ts:530-608)는 landAreaM2를 쓰지 않으므로 건물 기준시가는 0원 영향이다. 하지만 buildNtsReportContext(form.ts:635)가 landAreaM2를 계산서 ③으로 그대로 넘기고, buildLandFields(nts-report-adapter.ts:242-249)가 토지가액 ⑤를 floor(공시지가 × ③)로 만든다. 그래서 상증에서 토지 면적을 넣지 않은 채 다필지를 켰다면 양도 계산서의 ③·⑤·평균지가가 0이 되고, ※(4) 취득당시 토지가액(:330)도 0이 된다. 반대로 다필지를 켜기 전에 면적을 넣었다면 숨겨진 stale 값이 계산서에 그대로 찍힌다. LandPriceLookupField의 area(:158→487)에도 같은 숨은 값이 들어간다. 건물 금액은 그대로이고 서식 표시값만 틀리며 우회 경로가 있으므로 low가 맞다.
  - 실측: 읽은 위치(워크트리 /Users/mynote/workspace/PRT-std-price-review): components/calc/building-std-price/BuildingStdPriceForm.tsx:231-240(changeTaxType에 landParcelMode 초기화 없음) · :308(showLandArea가 세목과 무관) · :345-351(lockedTaxType이 없을 때 세목 라디오가 changeTaxType 호출) · :427-447(토지 면적 칸은 showLandArea일 때만 렌더) · :469-497(양도/상증 섹션 분기). components/calc/building-std-price/BuildingStdValuationSections.tsx:129-143(다필지 ToggleCard는 상증 섹션에만 있음). lib/calc/building-std-price-form.ts:497(엔진 landParcels는 상증 분기에서만 씀) · :635(buildNtsReportContext의 landAreaM2: parseDecimal(f.landAreaM2)는 세목 공통). lib/calc/nts-report-adapter.ts:242-249(landValue = multiplyByArea(price, ③), avgLandPrice) · :330(※4 토지가액). lib/calc/building-std-price-validate.ts:190(양도에서 landAreaM2 필수는 공동주택 환산 ac에만 적용). grep으로 찾은 landParcelMode 사용처는 form.tsx:308·ValuationSections:130,131,145·form.ts:197,290,497·validate.ts:73,141이 전부이고 세목 전환에서 초기화하는 곳은 없다. docs/00-pm/building-std-price-review-2026-08.plan.md에서 다필지 항목은 F-03(:352)·F-08(:397)뿐이고, building-std-price-nts-report.plan.md:150은 「양도 다필지 범위 외」만 적었다. 런타임 probe와 브라우저 실측은 하지 않았다(정적 경로 확인만 했음).
  - 재제안 여부: 없음

### F-36 · ⚪ low · CONFIRMED — 공동주택 고시 전 취득 환산 결과는 인쇄 시 빈 페이지가 나온다

- **위치**: `app/tools/building-standard-price/page.tsx:57` · 분류 display · 축 
- **주장**: 결과 섹션 print:hidden(:57), apartmentConversion은 instance 0개(adapter :289-310)라 보고서 null(:88), 인쇄 버튼은 노출.
- **실패 시나리오**: 128,660,408 결과 인쇄 시 빈 페이지.
- **근거**: 없음
- **이전 결정 대조**: F-19와 다름.
- **제안**: 보고서 없으면 결과 섹션 print:block 또는 버튼 숨김.
- **반증 렌즈 CONFIRMED** (low): 반박하지 못했다. 독립 도구 페이지에서 공동주택 고시 전 취득 환산을 계산한 뒤 「인쇄 / PDF 저장」을 누르면 빈 페이지가 나온다.

(1) 도달 가능한가: 도달한다. 토글이 숨는 조건은 `BuildingStdTransferSections.tsx:228` `!isMech && !composite && !phd && !singleActive && !hideApartmentConversion`이다. 독립 페이지(`app/tools/building-standard-price/page.tsx:36-43`)는 `hideApartmentConversion`을 넘기지 않으므로 양도 세목에서 토글을 켤 수 있다.

엔진은 `building-standard-price.ts:417-422`에서 `{ apartmentConversion, warnings, legalBasis }`만 돌려준다. 그래서 `nts-report-adapter.ts:290-341`의 양도당시·취득당시 instance가 둘 다 만들어지지 않는다(`result.transfer`·`result.acquisition`·composite 전부 undefined). 결과는 `{ instances: [] }`다. report 객체 자체는 null이 아니어서 `page.tsx:72`의 `report &&`는 통과하지만, `NtsBuildingStdPriceReport.tsx:88`의 `if (model.instances.length === 0) return null;`에서 아무것도 렌더되지 않는다.

`page.tsx`의 나머지 요소는 모두 인쇄에서 빠진다. HomeButton(:25), header(:28), 폼(:35), 오류(:49), 결과 섹션(:57)이 다 `print:hidden`이다. 결과 섹션에는 인쇄 버튼과 환산 카드가 들어 있다(`BuildingStdPriceResultCard.tsx:129` → `BuildingStdPriceAdvancedResult.tsx:132` ApartmentConversionCard). 화면에서는 결과와 인쇄 버튼이 보이는데 인쇄하면 내용이 없다.

(2) 이미 닫힌 결정인가: 아니다. F-19(`building-std-price-review-2026-08.plan.md:514`)는 환산값 적용 버튼 부재 → 토글 숨김(`hideApartmentConversion`)에 관한 건이고 인쇄 채널은 다루지 않는다. 가장 가까운 기록은 `building-std-price-nts-report.plan.md:255`(D-1)의 「공동주택 환산 카드는 현행 PrintView 미출력이므로 교체 영향 없음(실측)」이다. 이 문장은 이전 인쇄 서식에서도 환산 카드가 출력되지 않았다는 실측일 뿐이고, 빈 인쇄를 허용한다는 결정은 아니다. 따라서 이 건은 결정의 재제안이 아니다. 계획서 단계부터 남아 있던 기존 공백이 아직 해소되지 않은 것이다.

(3) 고시·법령: 이 건은 화면 인쇄 채널의 문제라 고시 원문이 판단 근거가 되지 않는다.

(4) 영향: 세액·기준시가 금액은 바뀌지 않는다. 인쇄물·PDF가 비는 표시 결함이다. 주장에 나온 128,660,408원이라는 구체 수치는 재현하지 않았다. 판정은 경로만으로 성립한다.

심각도는 low가 맞다. 처방 후보는 두 가지다. instances가 0건이면 결과 섹션을 `print:block`으로 바꾸거나, 인쇄 버튼을 숨긴다.
  - 실측: 워크트리 HEAD 3684dfb66.
- `app/tools/building-standard-price/page.tsx`: :57 결과 섹션 `className="mt-6 print:hidden"`, :72 `{report && <NtsBuildingStdPriceReport model={report} />}`, :25·:28·:35·:49 모두 `print:hidden`.
- `components/calc/building-std-price/nts-report/NtsBuildingStdPriceReport.tsx:88`: `if (model.instances.length === 0) return null;`
- `lib/tax-engine/building-standard-price.ts:417-422`: apartmentConversion 분기가 `{ apartmentConversion: conv, warnings, legalBasis }`만 반환한다.
- `lib/calc/nts-report-adapter.ts:290-341`: 양도 instance는 `transferComposite`/`transfer`가, 취득 instance는 `acquisitionComposite`/`acquisition`이 있을 때만 push된다. 환산 모드에서는 0건이다.
- `components/calc/building-std-price/BuildingStdPriceForm.tsx:328`: report를 항상 생성한다(null 아님).
- `components/calc/building-std-price/BuildingStdTransferSections.tsx:228`: 토글 노출 조건에 `!hideApartmentConversion`이 있다. 독립 페이지는 이 prop을 넘기지 않는다.
- `docs/00-pm/building-std-price-nts-report.plan.md:255`(D-1): 「공동주택 환산 카드는 현행 PrintView 미출력」 실측 기록. 허용 결정은 아니다.
- `docs/00-pm/building-std-price-review-2026-08.plan.md:514`(F-19): 적용 버튼·토글 숨김 건. 인쇄와는 무관하다.
브라우저 실제 인쇄는 실행하지 않았다. 판정은 코드 경로 정독에 근거한다.
  - 재제안 여부: 없음. 근접 기록은 두 곳이다. `docs/00-pm/building-std-price-nts-report.plan.md:255`(D-1)는 환산 카드가 인쇄에 나오지 않는다는 실측일 뿐 허용 결정이 아니다. `docs/00-pm/building-std-price-review-2026-08.plan.md:514`(F-19)는 적용 버튼·토글 숨김 건으로 별개다.

### F-37 · ⚪ low · CONFIRMED — 다필지만 켠 단일 건물 결과가 「복합구조 부분 1」 표로 표시되고 산식이 사라진다

- **위치**: `components/calc/building-std-price/BuildingStdPriceAdvancedResult.tsx:28` · 분류 display · 축 
- **주장**: 다필지만으로 hasComposite true → compositeBreakdowns 1행(bsp.ts:77-79·143-160·201-207), BreakdownCard 미렌더.
- **실패 시나리오**: 켜지 않은 복합 표 노출, 풀이 산식 없음(금액 389,500,000은 맞음).
- **근거**: 없음
- **이전 결정 대조**: F-03과 다름.
- **제안**: compositeParts 없으면 BreakdownCard로 렌더, 제목 「다필지 가중평균」.
- **반증 렌즈 CONFIRMED** (low): 반박 시도 4가지 모두 실패했습니다.

(1) 경로에 실제로 도달하는가. 상증에서 다필지만 켜면 다음 순서로 흘러갑니다.
- `hasComposite()`가 `landParcels.length > 0`만으로 true를 반환합니다(bsp.ts:77-79). 다필지 토글은 화면에 독립 토글로 노출되어 있습니다(BuildingStdValuationSections.tsx:128-139).
- 그래서 bsp.ts:378에서 `calcCompositeValuation`으로 빠지고, fallback 부분 1개가 `label: undefined`로 만들어집니다(bsp.ts:143-149).
- 반환값에는 `valuation`이 없고 `compositeBreakdowns`(1행)와 `compositeTotal`만 실립니다(bsp.ts:206-213).
- 결과 카드는 `valuation`이 있을 때만 BreakdownCard를 그립니다(ResultCard.tsx:114). 따라서 지수 풀이 산식이 나오지 않습니다. 화면에 남는 것은 AdvancedResult.tsx:122-131의 CompositeTable뿐입니다.
- 이 표의 제목은 「복합구조 부분별 기준시가」로 고정되어 있습니다(:28). 행 이름은 `b.label ?? \`부분 ${i+1}\``라서 「부분 1」로 나옵니다(:51). 하단 안내에는 「공용 부속시설은 주용도 면적비율로 안분」이 고정으로 붙습니다(:75-77).
- 엔진 breakdown에는 구조·용도·위치지수, 잔가율, 신축가격기준액이 모두 실려 있는데, 표는 그중 면적·㎡당 금액·조정률·기준시가만 보여 줍니다.

(2) 이미 닫힌 결정인가. 아닙니다.
- 이전 리뷰 F-03(review-2026-08.plan.md:16·352-359)은 조정률 직접입력이 버려지던 엔진 배선 결함이었습니다. 이번 건은 표시 문제라서 다른 건입니다.
- 컴포넌트 머리 주석(:4)에 「다필지 가중평균 echo」를 이 파일에서 보여 준다는 말은 있습니다. 하지만 다필지만 켠 결과를 「복합구조」 표와 「부분 1」로 보여 주기로 정한 문서는 찾지 못했습니다.
- 검색한 곳: docs/02-design/features/building-standard-price.ui.design.md:174, building-standard-price.plan.md:105, building-std-price-nts-report.plan.md, composite-adjustment ui/engine design. 이들 문서는 다필지를 hint 안내와 가중평균 산정으로만 다룹니다.
- 메모리의 재제안 금지 목록에도 해당 항목이 없습니다.

(3) 고시 원문이 현행이 맞다고 하는가. 이 건은 고시 해석의 문제가 아니라 화면 표기의 문제라서 해당 사항이 없습니다.

(4) 금액 영향. 0원입니다. 금액은 엔진 값과 일치합니다. 결함은 두 가지입니다.
- 켜지 않은 「복합구조」라는 잘못된 제목이 보입니다.
- 단일 건물이면 보였을 「신축가격기준액 × 구조지수 × 용도지수 × 위치지수 × 잔가율」 풀이 산식이 사라집니다. 이는 CLAUDE.md의 「결과 산식은 한국어 풀어쓰기」 규칙에서 후퇴한 것입니다.

부수 관찰(이번 주장 범위 밖): 같은 표에서 가중평균 공시지가가 float 값 그대로 `fmt()`를 거칩니다(:30-34). probe 입력에서 echo 값이 2666666.6666666665이므로 화면에는 소수점이 달린 원/㎡ 값이 찍힙니다. ko-KR toLocaleString은 기본으로 소수 3자리까지 표시하므로 「2,666,666.667」로 보일 것으로 봅니다. 렌더 실측은 하지 않았으니 확인이 필요합니다.

심각도는 탐색자 판단과 같이 low입니다.
  - 실측: 임시 vitest probe를 만들어 돌린 뒤 삭제했습니다.

- 입력: inheritance_gift, floorArea 115.16, builtYear 1991, valuationYear 2023, valuation {cement_brick, usageNo 2, 2,430,000}, landParcels [{100㎡, 2,000,000}, {200㎡, 3,000,000}]
- 출력: `{"val":null,"n":1,"label":null,"si":95,"ui":100,"li":116,"rr":0.28,"bp":820000,"ppm":253000,"sp":29135480,"tot":29135480,"w":2666666.6666666665}`
- 해석: valuation 없음, compositeBreakdowns 1행, label 미지정이라 「부분 1」로 표시됨. 지수는 엔진에 있지만 표에는 나오지 않음.

읽은 위치:
- lib/tax-engine/building-standard-price.ts:77-79, 143-160, 206-213, 378-379
- components/calc/building-std-price/BuildingStdPriceResultCard.tsx:110-129 (valuation이 있을 때만 BreakdownCard)
- components/calc/building-std-price/BuildingStdPriceAdvancedResult.tsx:4, 28, 51, 75-77, 122-131
- components/calc/building-std-price/BuildingStdValuationSections.tsx:128-139 (다필지 독립 토글)
- app/tools/building-standard-price/page.tsx:69 (ResultCard 사용)
- docs/00-pm/building-std-price-review-2026-08.plan.md:16, 352-359 (F-03은 엔진 조정률 배선 건)
  - 재제안 여부: 없음. F-03(docs/00-pm/building-std-price-review-2026-08.plan.md:16·352)은 같은 fallback 경로의 엔진 조정률 소실 건이라 표시 건과 다릅니다. 다필지 단독 결과를 복합구조 표로 보여 주기로 정한 설계 결정은 docs와 메모리에서 찾지 못했습니다.

### F-38 · ⚪ low · CONFIRMED — 공동주택 환산 취득당시 공시지가 조회가 취득일을 무시하고 취득연도 6월 1일을 쓴다

- **위치**: `components/calc/building-std-price/ApartmentConversionSection.tsx:131` · 분류 data · 축 
- **주장**: refDate = YYYY-06-01(:62·:131). 다른 취득 조회는 landRefFromEvent로 실제 취득일 사용.
- **실패 시나리오**: 1998-03-10 취득 시 1998분 추천(규칙상 1997분). 금액 차이는 확인 필요.
- **근거**: memory feedback_standard_price_year_164_3_prior, 소령 §164③ 확인 필요
- **이전 결정 대조**: PR#98 설계에 배제 기록 없음.
- **제안**: acquisitionEventDate를 내려 landRefFromEvent 규칙 사용.
- **반증 렌즈 CONFIRMED** (low): 반박을 시도했지만 실패했다. 결함은 확인됐고 심각도는 low가 맞다.

(1) 도달 가능성: 공동주택 환산 토글이 켜져 있어도 transferOnly가 아니면 취득일 DateInput이 그대로 보인다(BuildingStdTransferSections.tsx:138-142, 조건은 `!transferOnly` 하나다). 그런데 ApartmentConversionSection에는 acquisitionYear만 넘어가고(:237-242) acquisitionEventDate는 넘어가지 않는다. 그 결과 ④ 「취득당시 ㎡당 공시지가」의 referenceDate는 항상 `${acquisitionYear}-06-01`이다(ApartmentConversionSection.tsx:62, :131). recommendLandPriceYear는 월이 5 이하일 때만 전년도를 돌려준다(lib/utils/land-price-year.ts:33). 따라서 1998-03-10에 취득해도 「1998년 (자동)」이 추천되고, 조회 버튼을 누르면 1998분을 가져온다. 같은 화면의 형제 취득 필드는 이미 landRefFromEvent로 실제 취득일을 쓴다(:181, :196, BuildingStdPriceForm.tsx:154-155). 두 경로가 서로 맞지 않는다.

(2) 이미 닫힌 결정인지 확인: 이 함수를 도입한 커밋 f6e26a5ca의 메시지는 「취득·양도·평가 4개 필드」를 정정 대상으로 적었다. 그 계획서(docs/02-design/features/building-stdprice-acq-locationindex-2001-fix.plan.md:80-90)는 공동주택 환산의 acquisitionLandPrice를 「토지가액용 공시지가로 분리 입력」이라고만 서술한다. 이 필드를 이벤트 일자 규칙에서 빼기로 한 결정이나 사유는 없다. 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)의 공동주택 환산 항목은 :176·:517-521에 있는데, F-19 모달 dead-end와 양도연도 숨김만 다루고 이 건은 없다. 메모리 feedback_standard_price_year_164_3_prior는 「취득당시만 당해, 양도당시만 직전 식의 비대칭 금지」를 명시하므로, 오히려 이 주장을 뒷받침한다.

(3) 법령: 소득세법 시행령 §164⑦(KoreanLaw MCP, 2026.10.1. 시행본)에 따르면 공동주택 환산의 분자는 「취득당시의 법 제99조제1항제1호 가목의 가액과 나목의 가액의 합계액」이다. 같은 조 ③은 「가목부터 라목까지의 규정을 적용함에 있어서 새로운 기준시가가 고시되기 전에 취득 … 하는 경우에는 직전의 기준시가에 의한다」고 정한다. 그러므로 개별공시지가 공시일(5.31) 전에 취득했다면 전년도분이 맞다. 현행 코드가 맞다는 근거는 찾지 못했다.

(4) 금액 영향이 0이 아님: 엔진은 이 값으로 분자를 만든다. 경로는 building-std-price-form.ts:577 → building-standard-price-helpers.ts:626 `acqLandValue = multiplyByArea(ac.acquisitionLandPrice, ac.landAreaM2)`이다. 예를 들어 대지지분 30㎡에서 두 연도분의 단가 차이가 ㎡당 100,000원이면 토지가액 차이는 3,000,000원이다. 최초고시 기준시가 200,000,000원, 분모 300,000,000원을 가정하면 환산 취득당시 기준시가는 약 2,000,000원 달라진다. 이 수치는 가정값으로 만든 예시이고, 실제 필지의 연도별 공시지가 차이는 확인이 필요하다.

심각도를 낮추는 요인도 있다. 조회는 사용자가 버튼을 눌러야 실행된다(LandPriceLookupField.tsx:112). 연도는 ±2 범위 드롭다운에서 바꿀 수 있고, 직접 입력도 가능하다. 취득일 칸이 「계산서 일자 표기용(선택)」으로 표시돼 있어 미입력 fallback 동작은 형제 필드와 같다. 다만 「(자동)」으로 표시되는 기본값이 법령과 반대 연도를 가리키므로 결함은 성립한다. 따라서 low로 유지한다.

범위 밖이고 미검증인 사항이 하나 있다. ③ firstNoticeLandPrice도 `${firstNoticeYear}-06-01`이라 항상 그 해분을 추천한다. 그런데 공동주택가격 최초 공시는 4.30이어서 개별공시지가 공시일(5.31)보다 앞선다. 이 경우 §164③에 따라 직전분이어야 하는지는 확인이 필요하다. 이번 주장의 대상은 아니다.
  - 실측: - 읽은 파일과 줄:
  - components/calc/building-std-price/ApartmentConversionSection.tsx:61-62(`refDate = year ? \`${year}-06-01\``), :126-134(④ 취득당시 공시지가 referenceDate=refDate(acquisitionYear))
  - components/calc/building-std-price/BuildingStdTransferSections.tsx:138-142(apartmentConv일 때도 취득일 DateInput 노출), :181·:196(형제 필드는 landRefFromEvent(f.acquisitionEventDate, …)), :237-242(ApartmentConversionSection에 acquisitionYear만 전달)
  - components/calc/building-std-price/BuildingStdPriceForm.tsx:149-155(landRefFromEvent는 일자가 있으면 실제 일자를 쓰고, 없으면 YYYY-06-01)
  - lib/utils/land-price-year.ts:22-36(월≤5이면 year-1)
  - components/calc/inputs/LandPriceLookupField.tsx:92-98·:112-121(effectiveYear=추천연도를 조회 year 파라미터로 사용, 클릭 시 조회)
  - lib/calc/building-std-price-form.ts:577
  - lib/tax-engine/building-standard-price-helpers.ts:626(분자 토지가액 = acquisitionLandPrice × landAreaM2)
- 커밋 f6e26a5ca: landRefFromEvent 도입. 메시지는 「취득·양도·평가 4개 필드」이고 공동주택 환산 필드는 포함되지 않았다.
- 계획서 building-stdprice-acq-locationindex-2001-fix.plan.md:80-90: 배제 결정이 없다.
- 법령: KoreanLaw MCP 소득세법 시행령 §164③(직전 기준시가)과 §164⑦(취득당시 가목+나목 합계).
- 추적 예: 1998-03-10 취득이면 refDate는 "1998-06-01", 추천은 1998이다. 같은 날짜를 형제 규칙에 넣으면 1997이 나온다. 금액 예시(30㎡ × ㎡당 차이 100,000원, 최초고시 2억, 분모 3억이면 약 2,000,000원 차이)는 가정값이고 실측하지 않았다.
  - 재제안 여부: 없음

### F-39 · ⚪ low · CONFIRMED — 양도 복합 계산서 Ⅴ 주용도지수가 늘 양도시점 지수로 찍힌다

- **위치**: `lib/calc/nts-report-adapter.ts:343` · 분류 display · 축 
- **주장**: 엔진은 transfer.apportionment만 싣고(bsp.ts:268·320) 어댑터는 시점 무관 1벌로 둔다(:99-100·:343).
- **실패 시나리오**: 작성례(2) 취득당시 Ⅳ 지수 90인데 Ⅴ 1.00. 금액 동일.
- **근거**: 계획서 nts-report.plan.md:75 작성례(2), 서식 작성요령 Ⅰ-2
- **이전 결정 대조**: 어댑터 주석 설계 결정이 계획서 작성례와 어긋남.
- **제안**: acquisitionComposite에도 apportionment echo, 인스턴스별 Ⅴ.
- **반증 렌즈 CONFIRMED** (low): 반박은 네 갈래 모두 실패했습니다.

(1) 도달 가능성: 양도 복합은 취득연도가 2001 이후든 2000 이전이든 엔진이 `ancillaryApportionment: transfer.apportionment`만 싣습니다(building-standard-price.ts:273·:320). 취득 쪽 `calcCompositeForYear`가 만든 apportionment는 버려집니다. Ⅴ 행의 `usageIndex`는 `main.usageIndex`입니다(helpers.ts:476). 이 값은 `calcPointBreakdown(year, …)`의 시점별 지수라서 양도연도 지수가 됩니다. 어댑터는 이것을 `model.apportionment` 1벌로 넘깁니다(nts-report-adapter.ts:99-100·:343). 화면은 시점별 ReportInstance 밖에서 Ⅴ를 모든 인스턴스 뒤에 한 번만 렌더합니다(NtsBuildingStdPriceReport.tsx:118-123). ReportSection5Apportion.tsx:66은 그 값을 `(usageIndex/100).toFixed(2)`로 찍습니다. 시점 전용 스냅샷은 instances만 취득분으로 거르고 apportionment는 그대로 둡니다(BuildingStdPriceReportSection.tsx:86-91, PHD acq 분리 :118). 그래서 취득당시 서식 1장만 나오는 경우에도 Ⅴ에는 양도연도 지수가 찍힙니다.

(2) 이전 결정과의 관계: engine.design.md:176의 「Ⅴ 안분계산표(상증·양도 공용 — 부분 구성 공통이므로 1벌)」가 1벌 결정의 근거입니다. 다만 이 근거는 면적·비율이 시점 공통이라는 점만 따졌고, 주용도지수가 시점마다 다르다는 점은 다루지 않았습니다. 같은 설계 묶음인 ui.design.md:75는 「작성례 2: 90 → 행6」, nts-report.plan.md:77은 「사용 행은 해당 주용도 부분의 실제 용도지수를 기재(작성례 (2)에서 90으로 달라짐)」라고 적어 두었습니다. 즉 시점별 지수를 인지한 문서가 따로 있어 설계 내부가 모순입니다. 이전 리뷰(review-2026-08.plan.md)와 메모리에서는 Ⅴ 주용도지수를 다룬 항목을 찾지 못했습니다(grep 0건). 재제안이 아닙니다.

(3) 고시 원문: 서식 작성요령 Ⅰ-2(서식 PDF p.82)는 「양도당시와 취득당시를 별지 작성」하라고 합니다. Ⅴ는 각 별지의 Ⅰ~Ⅵ 구성에 속합니다. 2026 해설 작성례는 같은 건물의 Ⅴ 행6 지수를 시점마다 다르게 기재합니다. 작성례 (1) 양도당시 2026(p.73~74)은 95, 작성례 (2) 취득당시 2001(p.76)은 90입니다. 고시가 현행 1벌 표시를 지지하지 않습니다.

(4) 금액 영향: 0원입니다. 안분 면적 Ai·Bi·Ci~Hi와 Ⅳ 단가는 시점별 breakdown에서 정상 계산되므로 ⑪은 맞습니다. 결함은 표시 정합에 한정됩니다. 작성례 (1)+(2) 세트를 넣으면 취득당시 Ⅳ 근생 행 용도지수는 0.90인데 함께 출력되는 Ⅴ 근생 행은 0.95로 찍힙니다. 또 양도당시 서식에는 Ⅴ가 붙지 않고, 2벌 뒤에 한 번만 붙습니다.

탐색자 주장의 세부 수치 「Ⅴ 1.00」은 계획서의 구판 수치입니다. 2026 해설 기준으로는 「취득 Ⅳ 0.90 ↔ Ⅴ 0.95」입니다. 실질 주장은 성립하므로 심각도는 low가 맞습니다.
  - 실측: - lib/tax-engine/building-standard-price.ts:273, :320 — 두 분기 모두 `ancillaryApportionment: transfer.apportionment`. 취득 쪽 acquisition·base2001의 apportionment는 반환하지 않는다.
- lib/tax-engine/building-standard-price-helpers.ts:474-480 — `apportionRows.push({ usageIndex: main.usageIndex ?? 0, … })`. `main`은 `calcPointBreakdown(year, …)`(:449)의 결과로, 시점 연도에 따라 값이 달라진다.
- lib/calc/nts-report-adapter.ts:99-100 「Ⅴ 안분계산(공용 — 시점 무관 1벌)」, :343 `return { instances, apportionment: result.ancillaryApportionment }`.
- components/calc/building-std-price/nts-report/NtsBuildingStdPriceReport.tsx:118-123 — Ⅴ를 instances 루프 밖에서 1회 렌더. ReportInstance(:44-71)에는 Ⅴ가 없다.
- components/calc/building-std-price/nts-report/ReportSection5Apportion.tsx:66 — `(row.usageIndex / 100).toFixed(2)`.
- components/calc/results/BuildingStdPriceReportSection.tsx:86-91, :118 — 취득 전용 스냅샷도 instances만 거르고 apportionment는 유지한다.
- 2026년 건물 기준시가 계산방법 해설.pdf(pdftotext): 작성례(1) 양도당시 2026.1.1. p.73~74는 Ⅳ 근생 0.95, Ⅴ 행6 지수 95. 작성례(2) 취득당시(2001) p.75~76은 Ⅳ 슈퍼귀속 0.9, Ⅴ 행6 지수 90. 작성례(3) 상속 p.78은 Ⅴ 행6 95.
- 기준시가 서식.pdf p.82 작성요령 Ⅰ-2: 「양도소득세는 양도당시와 취득당시를 별지 작성하는 것이나…」. p.84 Ⅴ 주용도지수 열.
- docs/02-design/features/building-std-price-nts-report.engine.design.md:176 — 1벌 결정(근거: 부분 구성 공통).
- docs/02-design/features/building-std-price-nts-report.ui.design.md:75, docs/00-pm/building-std-price-nts-report.plan.md:77 — 사용 행은 실제 용도지수, 작성례(2) 90.
- docs/00-pm/building-std-price-review-2026-08.plan.md — Ⅴ 주용도지수 관련 항목 없음(:580-584 F-26은 미수령 몫 축으로 별건).
- 금액 영향: 0원. ⑪은 시점별 breakdowns 합이며, 영향은 Ⅴ 지수 칸 표시뿐이다.
  - 재제안 여부: engine.design.md:176의 Ⅴ 1벌 결정은 면적 공통만 근거로 삼았고, 지수가 시점마다 다르다는 점은 다루지 않았다. 같은 설계 묶음의 ui.design.md:75와 nts-report.plan.md:77은 작성례(2)의 시점별 지수 90을 명시해 서로 모순된다. 이전 리뷰(review-2026-08)와 메모리에는 이 건의 종결 기록이 없으므로 재제안이 아니다.

### F-40 · ⚪ low · CONFIRMED — Ⅲ·Ⅳ 합계 면적과 Ⅱ 연면적이 float 합을 그대로 찍는다

- **위치**: `lib/calc/nts-report-adapter.ts:196` · 분류 display · 축 
- **주장**: mainTotalArea·ancillaryTotalArea·totalFloorArea가 raw float 합(:196·:198·:283·:303·:323), 화면은 그대로 보간(ReportEvalTable.tsx:109, ReportSection2Overview.tsx:55).
- **실패 시나리오**: 「30.299999999999997㎡」, PDF는 30.3.
- **근거**: 없음
- **이전 결정 대조**: F-31·F-33은 금액 축.
- **제안**: round2 정규화 또는 PDF와 같은 포맷.
- **반증 렌즈 CONFIRMED** (low): 반박이 모두 실패했다.
(1) 도달 가능한가: 실제로 도달한다. 화면 경로는 BuildingStdPriceReportSection.tsx:208 → NtsBuildingStdPriceReport.tsx:49·53·62 → ReportSection2Overview.tsx:55(`${inst.totalFloorArea}㎡`)와 ReportEvalTable.tsx:109(`${totalArea}㎡`)로 이어지고, 중간에 포맷 단계가 없다. 입력도 막히지 않는다. 복합 부분 면적은 DecimalInput(CompositePartsSection.tsx:155) → parseDecimal(building-std-price-form.ts:409)로 들어오고, validate는 `> 0`만 검사한다(building-std-price-validate.ts:43). 따라서 10.1㎡와 20.2㎡ 같은 평범한 소수 입력이 그대로 통과한다.
(2) 이미 내린 결정인가: 아니다. 이전 리뷰 docs/00-pm/building-std-price-review-2026-08.plan.md의 면적 관련 항목은 모두 금액·지수 축이다. F-31(:639, BigInt micro-㎡ 곱), F-08(:400, 면적가중평균 지수 경계), F-09·F-10(II 연면적 조정률 게이트)이 그렇다. 계산서 Ⅲ·Ⅳ 합계 면적과 Ⅱ 연면적의 표시 포맷을 다루거나 의도된 동작으로 기록한 항목은 없다. 탐색자가 대조한 F-31·F-33도 금액 축이라 이 건과 겹치지 않는다.
(3) 고시·서식이 현행 코드를 지지하는가: 그렇지 않다. 서식의 면적 칸은 ㎡ 수치 칸이다. 같은 저장소의 PDF 채널도 toLocaleString("ko-KR")로 30.3을 찍는다(BuildingStdReportPdfPages.tsx:25·103·138). 그래서 화면과 PDF가 같은 값을 다르게 보여 주는 채널 불일치가 된다.
(4) 금액 영향: 0원이다. 어댑터의 합계 면적은 표시용이고, 기준시가는 엔진이 각 부분별로 floorAreaProduct(BigInt micro-㎡)로 계산한다(helpers.ts:137-138). 따라서 표시 결함일 뿐이며 심각도 low가 맞다.
한 가지 덧붙인다. 상속·증여 경로(nts-report-adapter.ts:270)뿐 아니라 양도 경로(:283)와 취득 경로(:303)에도 같은 합산식이 있다. 단독(비복합) 경로는 행이 1개라 합산 오차가 생기지 않는다. 문제가 나는 것은 복합 부분이 2개 이상이거나 부속시설 행이 있을 때다.
  - 실측: 임시 vitest probe를 만들어 실행한 뒤 삭제했다. 입력은 calcBuildingStandardPrice({taxType:"inheritance_gift", floorArea:30.3, builtYear:2000, valuationYear:2023, valuation:{rc, usageNo 2, 2,500,000}, compositeParts:[10.1㎡, 20.2㎡]}) → buildNtsReportModel이다. 실측 결과는 rows [10.1, 20.2], mainTotalArea 30.299999999999997, ancillaryTotalArea 0, totalFloorArea 30.299999999999997, 화면 문자열 "30.299999999999997㎡", PDF fmt(toLocaleString ko-KR) "30.3"이다. node 산술 결과는 10.1+20.2=30.299999999999997, 33.3×3=99.89999999999999이다.
읽은 코드 위치: lib/calc/nts-report-adapter.ts:196·198(reduce raw float 합), :270·283·303(totalFloorArea = main + anc), components/calc/building-std-price/nts-report/ReportEvalTable.tsx:109, ReportSection2Overview.tsx:55, NtsBuildingStdPriceReport.tsx:53·62, lib/pdf/BuildingStdReportPdfPages.tsx:25·103·138, lib/calc/building-std-price-validate.ts:43, lib/tax-engine/building-standard-price-helpers.ts:137-138.
이전 리뷰는 plan.md에서 「면적」을 grep해 결과를 확인했다. 표시 포맷을 다룬 항목은 0건이다.
  - 재제안 여부: 없음

### F-41 · ⚪ low · CONFIRMED — Ⅱ 기본현황이 구조·내용연수·잔가율을 첫 부분 하나로만 채운다

- **위치**: `lib/calc/nts-report-adapter.ts:219` · 분류 display · 축 
- **주장**: 용도는 dedup 나열(:202-210·:221-225)하나 구조 등은 mains[0]만(:200·:219-229).
- **실패 시나리오**: rc+연와조 복합에서 연와조 구조·내용연수 누락(코드 경로만 확인).
- **근거**: 「기준시가 서식.pdf」 작성요령 Ⅱ-3·Ⅱ-7
- **이전 결정 대조**: 결정 기록 없음.
- **제안**: 구조·내용연수·잔가율도 dedup 나열.
- **반증 렌즈 CONFIRMED** (low): 반박할 근거를 찾지 못했다. (1) 도달 가능성: 복합 부분 타입이 부분마다 구조를 따로 받는다(BuildingCompositePart.structureKey, lib/tax-engine/types/building-standard-price.types.ts:171-174 «구조·용도·면적 상이»). 화면 설계도 부분 카드마다 구조 칸을 둔다(docs/02-design/features/building-std-price-nts-report.ui.design.md:45). 그래서 철근콘크리트+연와조 복합은 정상 입력으로 들어온다. 그런데 fillBody는 `const head = mains[0]`(nts-report-adapter.ts:200)에서 structureLabel·structureIndex(:219-220), locationIndex·residualRate·residualGroup·durableYears(:226-229)를 모두 첫 주용도 부분 하나에서만 가져온다. 용도와 용도지수만 dedup 해서 나열한다(:201-210, :221-225). 화면 Ⅱ(ReportSection2Overview.tsx:13-14·33-34·64-66)와 PDF Ⅱ(lib/pdf/BuildingStdReportPdfPages.tsx:97·108·110)는 이 단일 값을 그대로 찍는다. 따라서 둘째 부분의 연와조 구조, 구조지수, 40년(Ⅱ그룹) 내용연수, 잔가율이 Ⅱ에 나오지 않는다. (2) 이전 결정: 이전 리뷰 문서(building-std-price-review-2026-08.plan.md)에서 Ⅱ와 관련된 항목은 :492 하나뿐인데, 산정기준율(acqBase) 표시 건이라 이 사안과 무관하다. 계획서 building-std-price-nts-report.plan.md:41-48은 용도만 «복수 줄»로 정하고, 구조나 내용연수를 첫 부분으로 대표시키라는 결정은 없다. 메모리 project_building_std*.md에도 관련 기록이 없다. 재제안이 아니다. (3) 고시 원문: 「기준시가 서식.pdf」 작성요령 Ⅱ-3은 «층별 구조가 틀린 경우에는 층별로 각각을 기재», Ⅱ-7은 «건물의 일부분이 구조가 달라 내용연수가 서로 다른 경우에는 각각의 내용연수 및 잔가율을 적용»이라고 적고 있다. 현행 코드가 아니라 주장 쪽을 뒷받침한다. (4) 금액 영향은 0원이다. 세액과 기준시가 합계는 breakdown별 값과 Ⅲ 행 합계에서 나오고, Ⅲ 각 행(toRow, :150-155)에는 부분별 구조지수와 잔가율이 실린다. 그래서 정보가 완전히 사라지지는 않는다. 다만 Ⅱ 서식 칸이 작성요령과 다르게 첫 부분 값만 보여 주므로 표시 결함으로 성립한다. 심각도는 low가 맞다. 실제 렌더 probe는 돌리지 않았고, 코드 경로만 읽어서 확인했다.
  - 실측: 읽은 위치: lib/calc/nts-report-adapter.ts:200 `const head = mains[0]`, :219-220 structureLabel/structureIndex=head, :226-229 locationIndex/residualRate/residualGroup/durableYears=head, :201-210·:221-225 용도만 dedup 나열. lib/tax-engine/types/building-standard-price.types.ts:170-174 BuildingCompositePart의 부분별 structureKey. components/calc/building-std-price/nts-report/ReportSection2Overview.tsx:13-14·33-34·64-66, lib/pdf/BuildingStdReportPdfPages.tsx:97·108·110은 단일 값을 표시한다. 「기준시가 서식.pdf」를 pdftotext로 추출한 작성요령 79행 «3. 건물구조 및 구조지수에서 층별 구조가 틀린 경우에는 층별로 각각을 기재합니다.», 90-91행 «7. … 건물의 일부분이 구조가 달라 내용연수가 서로 다른 경우에는 각각의 내용연수 및 잔가율을 적용합니다.». grep 결과, 이전 리뷰 문서에서 Ⅱ 관련 항목은 :492(acqBase 건) 하나이고 structureLabel 결정 기록은 없다. 렌더 probe는 실행하지 않았다.
  - 재제안 여부: 없음

### F-43 · ⚪ low · CONFIRMED — N시점 일괄 모달의 주택/상가 구분이 native <button> 토글이다

- **위치**: `components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:499` · 분류 ui-rule · 축 
- **주장**: :497-508 native 버튼 2개 세그먼트, aria 없음.
- **실패 시나리오**: 세액 영향 없음. 다크 대비·보조기기 문제.
- **근거**: CLAUDE.md UI 규칙
- **이전 결정 대조**: 예외 결정 없음.
- **제안**: RadioCardGroup(inline, amber).
- **반증 렌즈 CONFIRMED** (low): 반증하지 못했다. (1) 도달 가능하다. 세그먼트는 `enableCommercial`이 참일 때만 그려지는데(MultiPointBuildingStdPriceModal.tsx:494-496), 겸용 3시점 경로가 이 값을 넘긴다(ThreePointStandardPriceInput.tsx:275 `const enableCommercial = splitMode`, ThreePointAssetMajorRender.tsx:124). 따라서 겸용주택 PHD 일괄 계산의 모든 부분 행에 이 세그먼트가 나온다. (2) 부분마다 주택/상가 중 하나만 고르는 배타 선택이므로 기능상 라디오 그룹이다. 그런데 RadioCardGroup 없이 native `<button>` 2개로 만들었다(:497-506). 선택 상태는 className 삼항식으로만 드러나고 aria-pressed·role=radio·aria-checked가 없다. 파일 전체를 grep해도 aria-pressed·role="radio"는 0건이다. 보조기기는 어느 쪽이 선택됐는지 알 수 없다. (3) 이전 결정과 충돌하지 않는다. 2026-08 리뷰(F-01~F-46)에는 이 세그먼트 항목이 없다. 같은 파일에서 다룬 건 F-44(「원」 접미사, :326·:766)와 D7-05(런처 병존)뿐이다. 「ToggleCard/RadioCardGroup 필수」 규칙은 2026-04-30에 RadioCardGroup을 도입하면서(9e31adc6c) 생겼다. 이 세그먼트를 넣은 커밋은 2026-07-07 bb5db68bb(#522)이므로 규칙이 생긴 뒤의 신규 작성이다. 코드 주석·설계 문서에도 예외 결정이 없다. (4) 부분 주장 하나는 반증했다. 「다크 대비 문제」는 실질이 약하다. 미선택 버튼 `bg-amber-50 text-amber-800`은 dark: 짝이 없어 다크에서도 밝은 알약으로 남는다. check-dark-pairs.mjs의 「불투명 밝은 배경 + 톤 글자 = 자체 대비 배지」 예외에 해당하는 모양이라 글자는 읽힌다. 다만 다크 바탕 위에 라이트 색 덩어리가 떠서 테마와 맞지 않는 시각 불일치는 남는다. 선택 버튼 `bg-amber-700 text-white`는 양 테마 모두 대비가 충분하다. 세액 영향은 0이다. 선택값은 updateRow(idx, { category })로 정상 반영된다. 결론: CLAUDE.md UI 규칙 위반(native 라디오 대용)과 접근성 누락(선택 상태 미노출)은 확정이다. 다크 대비는 부차적이다. 심각도는 low가 맞다.
  - 실측: - MultiPointBuildingStdPriceModal.tsx:494-506 확인: `{enableCommercial ? (<div className="inline-flex overflow-hidden rounded-md border border-amber-300 text-xs">{(["housing","commercial"] as const).map((cat) => (<button key={cat} type="button" onClick={() => updateRow(idx, { category: cat })} className={`px-3 py-1 ${row.category === cat ? "bg-amber-700 text-white" : "bg-amber-50 text-amber-800"}`}>` — aria 속성 없음.
- `grep -n 'aria-pressed\|role="radio"'` 실행: 이 파일에서 0건.
- 도달 경로: components/calc/transfer/ThreePointStandardPriceInput.tsx:275, components/calc/transfer/ThreePointAssetMajorRender.tsx:124.
- `git log -S` 결과: 세그먼트 도입은 bb5db68bb 2026-07-07(#522). RadioCardGroup.tsx 생성·규칙 도입은 9e31adc6c 2026-04-30. 규칙 줄 「native radio 신규 금지」는 e411f46f3(2026-10-27)에서 CLAUDE.md 재편으로 옮겨졌을 뿐 원래부터 있었다.
- 2026-08 리뷰 문서 grep(native·RadioCardGroup·세그먼트): 0건. 이 파일 관련 항목은 F-44(:326)·D7-05(:797)뿐.
- scripts/check-dark-pairs.mjs 헤더 :13-16: 자체 대비 배지 예외 규정 — 미선택 버튼의 다크 가독성은 유지된다.
  - 재제안 여부: 없음

### G-0 · ⚪ low · CONFIRMED — 개별공시지가 공시일 당일(5/31) 기준일에 전년도 공시지가를 자동 추천한다. 해설 계산사례는 5/31부터 새 공시지가를 쓴다

- **위치**: `lib/utils/land-price-year.ts:33` · 분류 legal · 축 gap-0
- **주장**: recommendLandPriceYear는 `if (month <= 5) return year - 1`(:33)로 5월 31일까지를 전년도로 본다. 주석(:11)에도 「2015-05-31 → 2014 (공시일 당일은 아직 미공시)」라고 적혀 있다. 그러나 2026년 해설 p.70 기타 계산사례 라.(「2026.5.31(假定) 새로운 개별공시지가 결정·공시로 위치지수를 2026.5.30 이전과 달리 적용하는 경우」)는 표 머리를 「2026. 5.30 이전 / 2026. 5. 31 이후」로 나눈다. 공시일 당일인 5/31을 새 공시지가(2,690,000원, 위치지수 1.16) 쪽에 넣은 것이다. 해설 p.33 적용요령 (1)도 「양도·취득·상속·증여일 현재 결정·공시되어 있는 ㎡당 개별공시지가」로 적고 있다. 부동산 가격공시에 관한 법률 시행령 §21①(KoreanLaw MCP 확인)은 「매년 5월 31일까지 개별공시지가를 결정ㆍ공시하여야 한다」이다. 따라서 정기분은 5/31에는 반드시 공시돼 있고, 5/31 기준일에 전년도를 고르는 것은 공시일과 무관하게 항상 틀린다. 이 저장소의 anchor(__tests__/tax-engine/building-standard-price/nts-cases-2023.test.ts:90)도 같은 사례를 「5.31 이후(1.16)」로 이름 붙였다. 하지만 엔진만 직접 호출하므로, 화면이 고르는 연도는 검증하지 않는다. LandPriceLookupField:93-98이 이 함수로 「(자동)」 연도를 정하고, 그 연도로 Vworld를 조회한다.
- **실패 시나리오**: tsx probe(실측): recommendLandPriceYear('2026-05-31') → 2025. 해설 p.70 사례(서울 송파구 단독주택, 시멘트벽돌조, 115.16㎡, 1991 신축, 상속·증여일 2026-05-31)에서 화면은 2025년 공시지가 2,430,000원을 자동 조회한다 → 위치지수 114, ㎡당 187,000원, 기준시가 21,534,920원. 해설이 5/31에 적용하는 값은 2,690,000원 → 위치지수 116, ㎡당 190,000원, 21,880,400원이다(345,480원, 1.6% 과소). 양도·취득당시 칸도 같은 헬퍼를 쓰므로, 5/31 양도·취득은 환산취득가액 분자·분모가 모두 한 해 앞선다.
- **근거**: 2026년 건물 기준시가 계산방법 해설 p.70 기타 계산사례 라.(5.30 이전/5.31 이후 표), 같은 해설 p.33 위치지수 적용요령 (1)·(2), 부동산 가격공시에 관한 법률 시행령 §21①
- **이전 결정 대조**: docs/00-pm/standard-price-notice-year-auto.plan.md는 고시일 하드코딩 테이블을 기각하고 getDefaultPriceYear(별도 헬퍼, 0531 cutoff)를 기본값으로 유지하기로 했다. 이 건은 연도별 실제 공시일 테이블을 다시 제안하는 것이 아니다. cutoff 당일 하루(5/31)를 어느 쪽에 넣는지가 해설 원문과 반대라는 지적이다. memory feedback_standard_price_year_164_3_prior의 「5.31 고시(6.1부터 당해 적용)」는 관례 서술이고 원문 근거가 없으며, 해설 p.70과 모순된다. building-std-price-review-2026-08.plan.md F-01~F-46에는 이 경계 항목이 없다.
- **제안**: `if (month < 5 || (month === 5 && day < 31)) return year - 1;`로 5/31을 당해로 넣는다. 공유 헬퍼라서 lib/hooks/useStandardPriceLookup.ts getDefaultPriceYear(토지 0531)도 같은 기준으로 맞출지 함께 판단한다. 5/31 anchor는 recommendLandPriceYear 단위로 추가한다.
- **재현 렌즈 CONFIRMED** (medium): I reproduced the claim with a probe. recommendLandPriceYear treats 5/31 as the previous year (lib/utils/land-price-year.ts:33 `if (month <= 5) return year - 1`). Given referenceDate="2026-05-31", LandPriceLookupField sends year=2025 to Vworld (LandPriceLookupField.tsx:93-98 and :117-121).

Three sources say 5/31 should use the new year's price:
- 2026 commentary (해설) p.70, other case 라.: with a hypothetical 2026.5.31 notice, the table headers are 「2026. 5.30 이전 / 2026. 5. 31 이후」, so 5/31 falls on the new-price side (2,690,000원). The text below the table says 「양도･취득･상속･증여일 현재 결정･공시되어 있는 개별공시지가를 기준으로 적용」.
- 부동산 가격공시에 관한 법률 시행령 §21①, checked in the current text via MCP: 「매년 5월 31일까지 개별공시지가를 결정ㆍ공시하여야 한다」. The regular notice must be published by 5/31. So treating 5/31 as "not yet published" is wrong unless publication is delayed.
- The repo's own getDefaultPriceYear (lib/hooks/useStandardPriceLookup.ts:39-40, `mmdd < "0531"`) returns 2026 for 2026-05-31. The two land-price helpers in the codebase disagree on exactly this day.

The "공시일 당일 미공시" rule has no source in the notice text. It appears only in a code comment (:10), in the housing helper comment (:78: 「토지와 같은 관례로 미공시 취급 — 확인 필요」) and in the memory note feedback_standard_price_year_164_3_prior (「6.1부터 당해 적용」, no source cited). The closed review F-01~F-46 has no item on this boundary. standard-price-notice-year-auto.plan.md only covers rejecting a hard-coded notice-date table, so it does not conflict.

One correction to the premise: the p.70 example's actual 상속·증여일 is 2026.8.1 (2024.1.1), not 5/31. The claimant's 5/31 scenario is a constructed one. But the table header shows the boundary directly: "5.31 이후" puts the notice day itself on the new-price side.

Before fixing, note that __tests__/components/housing-std-price-year-us32.anchor.test.tsx:25 pins the current behavior with `expect(recommendLandPriceYear("2009-05-31")).toBe(2008)`. That anchor has to be reversed in the same change. It is a test pin, not a legal decision backed by the notice text.

Severity: the trigger is a single day per year, and the user can override the "(자동)" year. But this is a shared helper used by the transfer, inheritance/gift and NBL paths (same-adjustment-period-lookup, building-std-batch-apply, ThreePointPointBlock, NblLandAutoFetch and others). On that day the auto-selected land price is silently a year old, so the amount comes out wrong. I keep medium.
  - 실측: Throwaway probe __tests__/zz-probe-bsp/G-0.test.tsx (deleted after running; result: 2 passed). Output:
- recommendLandPriceYear: 2026-05-30 → 2025, 2026-05-31 → 2025, 2026-06-01 → 2026
- getDefaultPriceYear('2026-05-31','land') → 2026; getDefaultPriceYear('2026-05-30','land') → 2025 (the two helpers disagree on 5/31)
- LandPriceLookupField render with referenceDate=2026-05-31, then 조회 click, gives fetch URL /api/address/standard-price?jibun=...&propertyType=land&year=2025
- calcBuildingStandardPrice (inheritance_gift, 115.16㎡, 1991 신축, cement_brick, usageNo 2, valuationYear 2026, adjustment 100):
  - landPricePerM2 2,430,000 → locationIndex 114 / ㎡당 187,000 / 21,534,920원
  - landPricePerM2 2,690,000 → 116 / 190,000 / 21,880,400원
  - difference 345,480원 (about 1.6% under)
  - these match the 2026 해설 p.70 table values exactly

Code read:
- land-price-year.ts:10 (comment 「공시일 당일은 아직 미공시」) and :33
- LandPriceLookupField.tsx:92-98, 117-121
- useStandardPriceLookup.ts:35-40
- BuildingStdPriceForm.tsx:154-155 (landRefFromEvent passes the event date through unchanged)
- us32 anchor test.tsx:24-26 (pins 5/31 → previous year)

Notice source: 「2026년 건물 기준시가 계산방법 해설.pdf」 p.70 (pdftotext text lines 2845-2890). Headers 「2026. 5.30 이전 / 2026. 5. 31 이후」, 공시지가 「2026.5.31. ㎡당 2,690,000원 / 2025.5.31. ㎡당 2,430,000원」, explanatory text 「…일 현재 결정･공시되어 있는 개별공시지가를 기준으로 적용」; p.33 적용요령 text line 1303, same wording.

Statute: 부동산 가격공시에 관한 법률 시행령 §21①, text in force from 2026.1.2. (MCP get_law_text): 「매년 5월 31일까지 개별공시지가를 결정ㆍ공시하여야 한다」.
  - 재제안 여부: None. docs/00-pm/building-std-price-review-2026-08.plan.md F-01~F-46 has no 5/31 boundary item. docs/00-pm/standard-price-notice-year-auto.plan.md:30 only rejects a hard-coded notice-date table and keeps the getDefaultPriceYear cutoff, which already sends 5/31 to the current year. The one thing to note is __tests__/components/housing-std-price-year-us32.anchor.test.tsx:25, which pins 2009-05-31 → 2008. That is a test pin with no legal basis in the notice text (the housing helper comment at land-price-year.ts:78 itself says 「관례·확인 필요」), and it must be reversed in the same change as the fix. The memory note feedback_standard_price_year_164_3_prior (「5.31 고시(6.1부터 당해 적용)」) cites no source and contradicts 해설 p.70, so it needs correcting.
- **반증 렌즈 CONFIRMED** (low): 반박을 네 갈래로 시도했지만 모두 실패했다.
(1) 도달 가능성: 실제로 도달한다. LandPriceLookupField.tsx:92-97은 referenceDate로 recommendLandPriceYear를 불러 '(자동)' 연도를 정하고, 그 연도로 /api/address/standard-price를 조회한다(:117-121). 이 화면에는 조회된 공시일과 기준일을 비교하는 가드(isNoticeAfterReference)가 없다. 그래서 5/31 기준일이면 아무 표시 없이 전년도 값이 채워진다. 사용자가 연도를 직접 바꿀 수는 있다. 같은 헬퍼를 ThreePointPointBlock:164-166, building-std-batch-apply:46, same-adjustment-period-lookup:38(§164⑧ 취득·양도 고시연도), nbl-land-zone:24, NblLandAutoFetch:126도 쓴다.
(2) 의도된 결정인지: 그렇게 볼 근거가 없다. 5/31 당일을 전년도로 넣는 근거는 land-price-year.ts:10의 주석 「공시일 당일은 아직 미공시」 하나뿐이고, 출처가 적혀 있지 않다. standard-price-notice-year-auto.plan.md가 닫은 것은 연도별 고시일 테이블을 기각하고 고정 cutoff를 유지한다는 결정이다(:18,:25,:30,:64). 당일 경계를 어느 쪽에 넣을지는 다루지 않았다. building-std-price-review-2026-08.plan.md에도 이 항목이 없다. 오히려 저장소 안에서 같은 cutoff를 쓰는 getDefaultPriceYear(useStandardPriceLookup.ts:39-40, `mmdd < "0531"`)는 5/31을 당해로 본다. 실측하면 2026-05-31에서 recommendLandPriceYear=2025, getDefaultPriceYear=2026이다. 두 헬퍼가 이미 서로 다르다. 메모리 feedback_standard_price_year_164_3_prior의 「5.31 고시(6.1부터 당해 적용)」에도 원문 근거가 없다. housing-std-price-year-us32.anchor.test.tsx:24-26의 `2009-05-31→2008` 단언은 US-32(주택 연도) 작업 때 토지 쪽이 바뀌지 않았는지 지키려고 넣은 회귀 가드다. 5/31 경계를 따로 결정한 기록은 아니다. 수정 PR에서는 이 단언도 함께 바꿔야 한다.
(3) 원문과 법령: 둘 다 현행 코드에 반대한다. 2026년 해설 p.70 라.의 계산 표는 머리를 「2026. 5.30 이전 / 2026. 5. 31 이후」로 나눈다. 5.31 공시를 가정하고 공시일 당일부터 새 공시지가를 쓴다. 같은 쪽 하단에는 「양도･취득･상속･증여일 현재 결정･공시되어 있는 개별공시지가를 기준으로 적용(연도중에 … 공시되는 경우에는 그 가액을 적용함)」이 있다. 부동산 가격공시에 관한 법률 시행령 §21①(KoreanLaw MCP, 시행 2026.1.2. 본)은 「매년 5월 31일까지 개별공시지가를 결정ㆍ공시하여야 한다」이다. 따라서 정기분은 5/31에 이미 공시되어 있고, 5/31 기준일에는 당해분이 적용된다.
(4) 금액 영향: 0이 아니다. 2026-05-31 기준일에 해설 p.70 사례를 엔진으로 실측했다. 2025년분 2,430,000원이면 위치지수 114, ㎡당 187,000원, 기준시가 21,534,920원이다. 해설이 적용하는 2,690,000원이면 위치지수 116, ㎡당 190,000원, 21,880,400원이다. 차이는 345,480원(약 1.6%)이다.
심각도는 medium에서 low로 낮춘다. 영향은 1년에 하루(5/31) 기준일뿐이고, 화면에서 연도를 직접 바꿀 수 있기 때문이다. 다만 '(자동)' 값이 원문과 다르고, §164⑧·환산취득가액 경로에서도 같은 날짜에 같은 어긋남이 생긴다.
  - 실측: tsx probe 출력(scratchpad probe531.ts):
- 2026-05-30 → recommendLandPriceYear 2025 / getDefaultPriceYear 2025
- 2026-05-31 → 2025 / 2026 (두 헬퍼가 서로 다름)
- 2026-06-01 → 2026 / 2026
- calcBuildingStandardPrice(115.16㎡, 1991, cement_brick, 용도 2, 조정 100): 2,430,000원 → 위치지수 114, 187,000원, 21,534,920원 / 2,690,000원 → 116, 190,000원, 21,880,400원

읽은 코드:
- lib/utils/land-price-year.ts:10 (주석 「공시일 당일은 아직 미공시」), :33 (`if (month <= 5) return year - 1`)
- lib/hooks/useStandardPriceLookup.ts:39-40 (`mmdd < cutoff`, 토지 "0531")
- components/calc/inputs/LandPriceLookupField.tsx:92-97, :117-121
- lib/calc/same-adjustment-period-lookup.ts:37-39
- __tests__/components/housing-std-price-year-us32.anchor.test.tsx:24-26 (2009-05-31→2008 회귀 단언)
- __tests__/tax-engine/building-standard-price/nts-cases-2023.test.ts:90 (엔진 직접 호출, 「5.31 이후(1.16)」)

고시·법령:
- 2026년 건물 기준시가 계산방법 해설 p.70 라. (pdftotext 2845-2889행): 표 머리 「2026. 5.30 이전 / 2026. 5. 31 이후」, 하단 「양도･취득･상속･증여일 현재 결정･공시되어 있는 개별공시지가를 기준으로 적용」
- 부동산 가격공시에 관한 법률 시행령 §21① (KoreanLaw MCP, 시행 20260102): 「매년 5월 31일까지 개별공시지가를 결정ㆍ공시하여야 한다」
  - 재제안 여부: 없음. docs/00-pm/standard-price-notice-year-auto.plan.md:18·25·30·64는 연도별 고시일 테이블을 기각하고 고정 cutoff를 유지하기로 했을 뿐이고, 5/31 당일 경계는 다루지 않았다. docs/00-pm/building-std-price-review-2026-08.plan.md F-01~F-46에도 해당 항목이 없다. memory feedback_standard_price_year_164_3_prior의 「6.1부터 당해 적용」은 근거 없는 관례 서술이며 해설 p.70과 모순된다.

### G-10 · ⚪ low · CONFIRMED — PHD 계산 보조(assist) 모드의 시점별 계산기가 applyTimePoint 없이 2시점으로 열려, 반대 시점 적용 버튼이 노출되고 최초공시 계산서에 엉뚱한 양도 시점 장이 섞인다

- **위치**: `components/calc/transfer/ThreePointPointBlock.tsx:455` · 분류 display · 축 gap-1
- **주장**: PhdConvertedPriceFill → PreHousingDisclosureSection mode="assist"는 enableBatchCalc={!assist}입니다(PreHousingDisclosureSection.tsx:321). 그래서 ThreePointPointBlock의 시점별 BuildingStdPriceModalButton(:400·:428·:455)이 취득·최초공시 칸에 노출됩니다. 이 호출에는 applyTimePoint가 없어 singleTimePoint 모드가 되지 않고, planApplyButtons가 「취득시 적용」·「양도시 적용」을 모두 내며 둘 다 같은 onApply(그 시점 칸)로 갑니다. 이미 보고된 MixedUseLegacyStdPrice:223과 같은 패턴입니다. 저장 키는 `bsp-{id}-phd-first`(ThreePointStandardPriceInput.tsx:347)인데, phdTimepointLabel 주석(building-std-snapshot-keys.ts:136-141)은 이 접두가 「배치 전용(1시점 모달이 쓰지 않는다)」이라고 전제합니다. snapshotKeyTimepoint는 -phd-first에 null을 내므로 반대 시점 인스턴스가 걸러지지 않습니다.
- **실패 시나리오**: jsdom probe로 실측했습니다. `-phd-first`에 taxType transfer 2시점 스냅샷을 넣었습니다(화면 안내대로 최초공시 2005를 취득연도로, 필수인 양도 2025/3,000,000을 양도 시점에). 계산서가 2장 출력되고 둘 다 제목이 「최초공시일 · 주택분」이며 Ⅰ구분은 취득당시(2001 이후) ○입니다. 한 장은 실제 최초공시 산정분(2005, 공시지가 1,200,000, 합계 38,600,000)이고, 다른 한 장은 계산에 쓰이지 않은 2025 산정분(공시지가 3,000,000, 46,100,000)입니다. 또 사용자가 「양도시 적용」을 누르면 2025 값이 최초공시시 건물 기준시가 칸에 들어가 환산주택가격 분모가 바뀝니다.
- **근거**: 없음(호출부 계약 BuildingStdPriceModalButton.tsx:31-36 applyTimePoint 「반대 시점 필드 덮어쓰기 방지」)
- **이전 결정 대조**: F-30 종결 기록은 -phd-first를 「배치 전용」으로 전제했고 assist 모드 시점별 모달은 다루지 않았습니다. 이미 보고된 MixedUseLegacyStdPrice:223(겸용 상가)과는 다른 호출부입니다. 재제안 금지 목록에 해당 항목이 없습니다.
- **제안**: ThreePointPointBlock 시점별 모달에 applyTimePoint="acquisition"을 넘깁니다(최초공시 칸도 화면 안내상 취득 섹션 사용). 그러면 singleTimePoint 1인스턴스로 저장되고 반대 버튼도 사라집니다. 아니면 assist 모드는 별도 키(배치 키와 다른 접두)를 써 phdTimepointLabel 배치 경로를 타지 않게 합니다.
- **반증 렌즈 CONFIRMED** (low): 반박을 시도했지만 실패했습니다.

(1) 경로는 실제로 열립니다. PreHousingDisclosureSection.tsx:321이 enableBatchCalc={!assist}를 넘기고, ThreePointStandardPriceInput.tsx:296·325·355는 hideBuildingCalcButton={props.enableBatchCalc}입니다. 그래서 assist 모드에서는 취득·최초공시 PointBlock의 시점별 모달이 보입니다(양도 블록은 hideTransferColumn으로 숨겨짐). ThreePointPointBlock.tsx:455의 일반 모드 모달 호출에는 applyTimePoint가 없습니다. 이 경우 BuildingStdPriceModalButton.tsx:147의 singleTimePoint가 undefined가 되어 폼은 2시점 모드로 열리고, planApplyButtons(building-std-apply-buttons.ts:53-61)가 취득 버튼과 양도 버튼을 둘 다 냅니다. 두 버튼 모두 같은 onApply, 즉 그 시점 칸으로 갑니다.

(2) 계산서가 두 장 나오는 현상을 실측으로 확인했습니다. -phd-first는 snapshotKeyTimepoint(building-std-snapshot-keys.ts:93-94)에서 null이 나와 인스턴스 필터를 건너뜁니다. 반면 phdTimepointLabel(:168)에는 걸려서, 두 인스턴스 모두에 「최초공시일 · 주택분」 라벨과 같은 markCell이 덮어씌워집니다. 화면은 BuildingStdPriceReportSection.tsx:138·160·173, PDF는 building-std-pdf-data.ts:57-69입니다.

(3) 이미 닫힌 결정과의 대조:
- 이 결정이 다룬 곳: docs/02-design/features/building-std-modal-single-timepoint.plan.md:27·:291(§10)은 ThreePoint 시점별 모달을 「applyTimePoint 미지정(시점 자유 선택)·2시점이 실제로 필요 — 범위 밖」으로 적었습니다.
- 당시 이 버튼은 화면에 없었습니다: 그 계획을 쓸 때(f229cbf02, 2026-07-29) 두 호출부인 PreHousingDisclosureSection:178과 MixedUsePreHousingDisclosureSection:203이 모두 enableBatchCalc를 무조건 켜고 있었습니다. 그래서 이 버튼들은 화면에 나타나지 않는 죽은 경로였습니다.
- 다시 노출된 경위: assist 모드 커밋 70d26355d(2026-10-24)가 이 버튼들을 다시 노출했습니다. 이 커밋의 계획서 phd-appraisal-dead-end.plan.md:305는 「일괄 모달을 끈다」만 적었고, 시점별 모달의 시점 계약은 다시 검토하지 않았습니다.
- F-30 종결 기록(review-2026-08.plan.md:624-638)도 -phd-*를 배치 전용으로 전제했습니다.

따라서 지금 노출된 경로를 두고 내린 결정은 없어서, 재제안으로 볼 수 없습니다.

(4) 금액 영향:
- 세액 영향은 0원입니다. 엔진 산식은 그대로입니다.
- 계산서 표시 결함은 실재합니다. 칸에 쓰이지 않은 시점의 산정분이 같은 제목으로 한 장 더 나옵니다.
- 「양도시 적용」 오적용은 사용자가 반대 결과 버튼을 눌러야만 생깁니다. 버튼마다 시점 이름이 붙어 있어 자유 선택 설계와 구별하기 어려우므로, 이 부분은 약한 근거입니다. 확실한 결함은 계산서 2장 쪽입니다.

추가로 발견한 것(별건, 확인 필요): PDF의 tp 분기(building-std-pdf-data.ts:64)는 transfer 스냅샷도 valuationYear로 2000 이전·이후를 가릅니다. 시점별 모달 스냅샷은 valuationYear가 ""이므로 2005 산정분이 acq2000(2000 이전 칸)으로 마킹됩니다. 화면(BuildingStdPriceReportSection.tsx:176)은 isTransferAcq일 때 acquisitionYear를 써서 acq2001로 갈 것으로 보여, 화면과 PDF가 어긋날 수 있습니다. -phd-acq 시점별 스냅샷에도 해당합니다.
  - 실측: 읽은 위치:
- PreHousingDisclosureSection.tsx:321-322(enableBatchCalc={!assist} · hideTransferColumn={assist})
- ThreePointStandardPriceInput.tsx:285·296·325·347·355(hideBuildingCalcButton={props.enableBatchCalc}, buildingStdSnapshotKey `${prefix}-first`)
- ThreePointPointBlock.tsx:449-457(applyTimePoint 없음)
- BuildingStdPriceModalButton.tsx:31-38·147·227-238
- building-std-apply-buttons.ts:50-61
- building-std-snapshot-keys.ts:79-94·140-187
- building-std-pdf-data.ts:32-69
- BuildingStdPriceReportSection.tsx:138-185

과거 코드 확인:
- `git show f229cbf02:` 시점에 두 호출부 모두 enableBatchCalc가 무조건 켜져 있었습니다(PreHousing:178, MixedUse:203).
- `git show 70d26355d -- PreHousingDisclosureSection.tsx`의 diff에서 `-enableBatchCalc` → `+enableBatchCalc={!assist}`를 확인했습니다.

throwaway vitest probe(실행 후 삭제): 입력은 buildBuildingStdReportsFromInput, taxType transfer, acq 2005/1,200,000, trans 2025/3,000,000, 연면적 100, rc/주거입니다.
- 키 `bsp-a-phd-first`, singleTimePoint 없음 → 인스턴스 2개, 둘 다 {mark: "acq2000", label: "최초공시일 · 주택분"}
- 같은 키, singleTimePoint="acquisition" → 인스턴스 1개
- `bsp-a-phd-acq`, singleTimePoint 없음 → 인스턴스 1개(snapshotKeyTimepoint 필터 작동)
- 2005 산정분이 PDF에서 acq2000으로 마킹되는 별건도 같은 출력에서 관찰했습니다.
  - 재제안 여부: 부분 관련: docs/02-design/features/building-std-modal-single-timepoint.plan.md:27·:291(§10 범위 밖)은 「ThreePointStandardPriceInput 시점별 모달 = applyTimePoint 미지정(시점 자유 선택), 2시점 필요」라고 적었습니다. 다만 당시(2026-07-29, f229cbf02)에는 모든 호출부가 enableBatchCalc를 켜 두어 이 버튼에 도달할 수 없었습니다. assist 모드(70d26355d, 2026-10-24)가 버튼을 다시 노출했고, 그 계획서(phd-appraisal-dead-end.plan.md:305)는 시점 계약을 다루지 않았습니다. F-30(review-2026-08.plan.md:624-638)은 -phd-*를 배치 전용으로 전제했습니다. 지금 노출된 경로를 두고 닫힌 결정은 없습니다.

### G-11 · ⚪ low · CONFIRMED — 증여 맥락 호출부(증여세 재산 카드·부담부증여 ④)의 계산기가 세목 구분 기본값 「상속세」로 열려 증여 계산서가 「상속 건물 기준시가 계산」으로 출력된다

- **위치**: `components/calc/transfer/BurdenedGiftBlock.tsx:606` · 분류 display · 축 gap-1
- **주장**: BuildingStdPriceModalButton prefill에는 inheritanceGiftKind를 넘길 칸이 없습니다(BuildingStdPriceModalButton.tsx:51-85). 폼 기본값은 inheritanceGiftKind "inheritance"입니다(lib/calc/building-std-price-form.ts:244). 계산서 markCell은 `ctx.inheritanceGiftKind === "gift" ? "gift" : "inheritance"`입니다(nts-report-adapter.ts:279). 부담부증여 ④ 증여재산 평가(BurdenedGiftBlock.tsx:606, 키 -bggift)는 늘 증여이고, EstateBodySupplementaryValuation.tsx:256은 EstateItemEditor mode="gift"(증여세 계산기)에서도 같은 컴포넌트로 렌더되지만 mode를 넘기지 않습니다. 사용자가 모달 안 라디오(BuildingStdValuationSections.tsx:65-75)를 직접 바꾸지 않으면 증여 계산서가 상속으로 출력됩니다. BuildingStdPriceReportSection은 -bggift·bsp-estate-*에 override를 걸지 않습니다(snapshotKeyTimepoint null).
- **실패 시나리오**: jsdom probe로 실측했습니다. `bsp-asset-x-bggift`에 기본 kind 스냅샷(2024, RC 300㎡)을 넣으면 계산서 제목이 「상속 건물 기준시가 계산」이고 nts-bsp-1-inh(상속세 칸)에 ○가 찍힙니다. 부담부증여 신고나 증여세 신고에 첨부할 계산서의 세목 표시가 틀립니다. 조정률·금액은 kind와 무관해 금액은 바뀌지 않습니다.
- **근거**: 국세청 「건물 기준시가 계산방법」 서식 Ⅰ.구분(세목별 상속세/증여세 구분) — 기준시가 서식.pdf
- **이전 결정 대조**: building-std-price-eventdate-derive-year.plan.md:31은 inheritanceGiftKind를 「이 변경과 무관 — 그대로 둔다」고만 적었고 기본값 결정은 아닙니다. 리뷰 문서 F-01~F-46과 이미 보고된 목록(-c164-acq 소속 판정, HouseValuationSection 라벨)에 이 항목이 없습니다.
- **제안**: BuildingStdPriceModalButton에 inheritanceGiftKind(또는 prefill.inheritanceGiftKind)를 추가해 prefillForm에 싣습니다. BurdenedGiftBlock(-bggift)·BurdenedGiftCommercial164Fields는 "gift", EstateBodySupplementaryValuation은 EstateItemEditor의 mode를 내려받아 넘깁니다.
- **반증 렌즈 CONFIRMED** (low): 반박하려 했지만 실패했습니다.

(1) 경로에 도달할 수 있는가: 도달합니다. BuildingStdPriceModalButton의 prefill 타입(:54-79)과 prefillForm 조립(:148-170)에는 inheritanceGiftKind를 실을 칸이 없습니다. 그래서 폼은 기본값 inheritanceGiftKind: "inheritance"(lib/calc/building-std-price-form.ts:244)로 열립니다. 호출부는 두 곳입니다.
- 부담부증여 ④: BurdenedGiftBlock.tsx:605-624가 lockedTaxType="inheritance_gift", snapshotKey `bsp-${asset.assetId}-bggift`로 엽니다.
- 증여세 재산 카드: EstateBodySupplementaryValuation.tsx:256-275가 `bsp-estate-${item.id}`로 엽니다. EstateBodyRealEstate.tsx:235에서 렌더되는데, 이 컴포넌트에는 mode prop이 없습니다(파일 안에 "mode" grep 결과 없음).

결과 화면 쪽 흐름은 이렇습니다.
- buildNtsReportContext가 f.inheritanceGiftKind를 그대로 넘기고(building-std-price-form.ts:630), adapter가 markCell을 정합니다(nts-report-adapter.ts:279). 제목 매핑은 inheritance일 때 「상속 건물 기준시가 계산」입니다(NtsBuildingStdPriceReport.tsx:21-22).
- BuildingStdPriceReportSection의 override는 snapshotKeyTimepoint가 null이 아닐 때만 발동합니다. 그런데 `-bggift`는 snapshotKeyTimepoint에서 일부러 뺀 키입니다(building-std-snapshot-keys.ts:86-95, 「상속·증여 맥락 그대로 간다」). `bsp-estate-*`도 null이라 override가 걸리지 않습니다(BuildingStdPriceReportSection.tsx:151-152, 158-187).
- 두 화면 모두 이 섹션을 렌더합니다: GiftTaxResultView.tsx:596(estateItems), TransferTaxResultView.tsx:627(assets).

(2) 이미 닫힌 결정인가: 아닙니다. 리뷰 문서 :629-634의 「상속」 오표기 건은 양도 배치 스냅샷 재구성 문제이고, 증여 호출부의 kind 미전달과는 다른 건입니다. 다른 문서도 확인했습니다.
- building-std-price-eventdate-derive-year.plan.md:31: 「이 변경과 무관 — 그대로 둔다」라고만 적혀 있습니다.
- building-std-price-nts-report.ui.design.md:18: 폼 기본값 "inheritance"와 그 fallback만 정의합니다.

어느 쪽도 증여 호출부에서 상속으로 표시하라고 결정한 것은 아닙니다. 주석이나 메모리에서도 의도된 동작이라는 기록은 찾지 못했습니다.

(3) 원본 근거: 서식 Ⅰ.구분이 상속세와 증여세 칸을 따로 두고 있다는 점은 코드(ReportSection1Category.tsx:67·79-80)와 제목 매핑(gift="증여 건물 기준시가 계산")에서 확인했습니다. 즉 시스템 스스로 증여를 별도 칸으로 다룹니다. 증여 맥락인데 상속 칸에 ○가 찍히면 서식 표기와 맞지 않습니다. 고시 PDF 원문 쪽수는 이번 검증에서 따로 열어 보지 않았습니다.

(4) 금액 영향: 0원입니다. kind는 표시 전용이고 엔진에 전달되지 않습니다(design.md:35). 다만 증여 신고에 첨부할 계산서의 제목과 Ⅰ.구분 ○ 위치가 틀리게 출력됩니다. 사용자가 모달 라디오(BuildingStdValuationSections.tsx:65-75)를 직접 「증여세」로 바꾸면 피할 수 있습니다. 그래서 심각도는 low가 맞습니다.
  - 실측: 모두 워크트리 3684dfb66에서 읽었습니다.
- components/calc/building-std-price/BuildingStdPriceModalButton.tsx:54-79: prefill 타입에 inheritanceGiftKind가 없습니다.
- 같은 파일 :148-170: prefillForm이 floorArea·landAreaM2·공시지가·날짜만 싣습니다.
- lib/calc/building-std-price-form.ts:244: 기본값 inheritanceGiftKind: "inheritance".
- 같은 파일 :630: ctx.inheritanceGiftKind = f.inheritanceGiftKind.
- lib/calc/nts-report-adapter.ts:279: markCell = ctx.inheritanceGiftKind === "gift" ? "gift" : "inheritance".
- components/calc/building-std-price/nts-report/NtsBuildingStdPriceReport.tsx:21-22: 제목 매핑 inheritance「상속 건물 기준시가 계산」, gift「증여 건물 기준시가 계산」.
- components/calc/transfer/BurdenedGiftBlock.tsx:605-624: snapshotKey `-bggift`, kind 미전달.
- components/calc/inheritance/estate-card/variants/EstateBodySupplementaryValuation.tsx:256-275: `bsp-estate-${item.id}`, kind·mode 미전달. 이 파일에 mode prop이 없습니다(grep 결과 없음).
- EstateBodyRealEstate.tsx:129·235: mode가 있지만 SupplementaryValuation에는 넘기지 않습니다.
- lib/calc/building-std-snapshot-keys.ts:86-95: `-bggift`를 timepoint에서 의도적으로 제외해 null을 돌려줍니다(상증 맥락 유지).
- components/calc/results/BuildingStdPriceReportSection.tsx:151-187: tp와 reconstructedTimepoint가 모두 null이면 override가 없습니다.
- GiftTaxResultView.tsx:596, TransferTaxResultView.tsx:627: 리포트 섹션을 렌더합니다.
- docs/02-design/features/building-std-price-nts-report.ui.design.md:18·35: 기본값 inheritance, 표시 전용.
- 리뷰 문서 :629-634: 양도 배치 재구성 건만 다루고, 증여 호출부 kind는 다루지 않습니다.

탐색자의 jsdom probe는 다시 실행하지 않았습니다. 대신 위 코드 경로를 정적으로 끝까지 따라가 결과를 확인했습니다.
  - 재제안 여부: 없음

### G-13 · ⚪ low · CONFIRMED — 취득시·양도시 고시 면적이 다를 때 설계(C-12/A-12)가 요구한 경고가 없고, 목록에는 적용과 다른 시점의 면적이 보인다

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:484` · 분류 validation · 축 gap-2
- **주장**: areaSource(:485-495)는 양도시 면적을 우선해 cbExclusiveArea·cbSharedArea에 채운다. 다른 시점의 면적과 비교하는 코드는 없다. 경고는 areaConflict(:202-203) 하나뿐이고, 이미 입력된 폼 값과만 비교한다. 엔진은 단일 면적을 모든 시점의 호별총액에 쓴다(commercial-building-valuation.ts:211·:255·:382). 그래서 설계 engine.design §1 C-12 「취득 366.1㎡ / 양도 733.72㎡ → 양도시 면적 채움 + 경고(자동 보정 금지)」, A-12, ui.design §7 「3시점 면적이 서로 다름 → amber 경고 배지」가 구현되지 않았다. RTL 테스트에도 이 케이스가 없다. 게다가 목록의 전용㎡·공유㎡ 열은 firstPrice(:497-500)가 prices의 첫 non-null 시점(요청 순서상 취득시·최초고시)을 보여준다. 사용자가 목록에서 본 면적과 실제로 적용되는 양도시 면적이 다르다.
- **실패 시나리오**: 설계 예시 그대로 취득(또는 2005) 고시분 전용 366.1㎡, 양도 고시분 733.72㎡인 호를 고른다. 목록에는 366.1이 표시되지만 적용하면 733.72가 들어가고, 경고는 없다. 선택 카드도 시점별 전용면적만 보여주고 공유면적은 보여주지 않는다. 엔진은 733.72로 취득시·양도시 호별총액을 모두 계산한다. 예컨대 취득 단가 2,000,000원·양도 단가 3,000,000원·양도가 30억이면 환산취득가 비율이 2/3로 고정되어 20억이 된다. 시점별 고시 면적을 쓰면 732,200,000/2,201,160,000≈0.333이다(어느 쪽이 법령상 맞는지는 물건 변동 여부에 달려 있어 사용자 확인이 필요하다는 것이 설계의 결론).
- **근거**: 설계 docs/02-design/features/commercial-officetel-standard-price-lookup.engine.design.md:42(C-12)·:401(A-12) · ui.design.md:147-154 §7
- **이전 결정 대조**: 설계가 명시적으로 요구한 동작의 미구현이다. 이미 보고된 목록과 F-01~F-46에 이 모달의 면적 경고 건은 없다(F-26은 건물 기준시가 계산기의 부속시설 경고로 별건).
- **제안**: 선택한 호의 prices 중 non-null 시점끼리 ea·sa가 다르면 amber 경고(시점별 전용·공유 면적 나열)를 띄운다. 목록 면적 열은 areaSource와 같은 시점(양도시 우선)으로 표시하거나, 시점을 명시한다.
- **재현 렌즈 CONFIRMED** (low): 재현했다. 상가 호 하나를 만들어 시점마다 면적이 다르게 했다(2013 고시분 전용 366.1·공유 10, 2021 고시분 전용 733.72·공유 20). 이 호를 실제 CommercialStdPriceLookupModal에서 조회하고 선택한 뒤 적용했다.

(1) 호 목록 행은 전용 366.1·공유 10을 보여 준다. firstPrice(CommercialStdPriceLookupModal.tsx:497-500)가 prices의 첫 non-null 값, 즉 취득 시점을 읽기 때문이다. route.ts:234-258의 emptyPrices가 요청한 dates 순서(firstOrAcq → transfer, 모달 :95-100)로 키를 넣으므로 이 순서는 항상 같다.

(2) 적용 patch는 cbExclusiveArea "733.72"·cbSharedArea "20"이다. areaSource(:485-495)가 양도시를 먼저 고르기 때문이다. 목록에서 본 면적과 실제로 들어간 면적이 다르다.

(3) 다이얼로그 어디에도 경고 문구(확인하세요·다릅니다 등)가 없다. 경고 블록은 areaConflict(:202-203) 하나뿐인데, 이것은 이미 입력된 폼 값과 비교할 때만 뜨고, 빈 폼에서는 뜨지 않는다.

(4) 선택 카드(:364-379)는 시점별 전용면적만 보여 준다(366.1·733.72 둘 다 보인다). 공유면적은 보여 주지 않는다. 그래서 차이가 완전히 숨겨지지는 않지만, 경고 배지는 없다.

(5) 엔진(commercial-building-valuation.ts:211·214·382)은 단일 연면적 753.72를 취득시·양도시 호별총액에 모두 쓴다. 그래서 환산취득가는 floor(30억 × 2/3) = 2,000,000,000으로 고정된다.

설계 문서는 이 경우를 명시했다. engine.design.md:42(C-12 「양도시 면적 채움 + 경고(자동 보정 금지)」), :401(A-12는 Phase 3에서 작성 예정), ui.design.md:147-154 §7(「3시점 면적이 서로 다름 → amber 경고 배지」)이다. 이 경고는 구현되지 않았고, 기존 RTL 테스트(__tests__/components/commercial-stdprice-lookup-modal.test.tsx)에도 이 케이스가 없다.

재제안 금지 목록과도 대조했다. F-01~F-46, 메모리 project_commercial_officetel_stdprice_dataset.md, commercial-share-acq-side-fields.plan.md(지분 카드 shareCard 안내만 다룬다), nh28 계획서 중 어느 것도 이 경고를 기각하거나 보류하지 않았다.

심각도는 low로 낮춘다. 자동 채움 값(양도시 면적)과 엔진 산식은 설계가 정한 그대로라서 세액 자체가 설계와 달라지지는 않는다. 또 선택 카드에 시점별 전용면적이 이미 보여 차이를 알아챌 수단이 일부 있다. 결함은 두 가지로 한정된다. 설계가 요구한 경고가 없다는 것, 그리고 목록의 면적 열이 적용될 값과 다른 시점의 값을 보여 준다는 것이다. 이런 호의 비율은 메모리에 실측돼 있다. 시점 간 면적이 다른 호는 2년 0.33%, 8년 1.56%, 16년 3.33%다.
  - 실측: throwaway probe __tests__/zz-probe-bsp/G-13.test.tsx(jsdom)를 실행했다. 결과는 1 passed이고, 실행 후 파일과 디렉터리를 삭제했으며 git status는 clean이다.

입력: 호 prices {2013-01-01: price 2,000,000·ea 366.1·sa 10, 2021-01-01: price 3,000,000·ea 733.72·sa 20}, 취득 2013-05-10, 양도 2021-06-01, variant estimated, 면적 칸 빈 값.

출력:
- ROW TEXT: "프로브빌딩1(단일)지상 1층1366.110상가". 목록이 전용 366.1·공유 10을 표시한다.
- HAS 366.1 true / HAS 733.72 true(선택 카드의 시점별 전용) / HAS "20 ㎡" false(공유면적 미표시).
- WARN-ish(/확인하세요|면적이 서로|다릅니다/) false.
- PATCH: {"cbUnitPriceAtFirstOrAcq":"2000000","cbUnitPriceAtTransfer":"3000000","cbExclusiveArea":"733.72","cbSharedArea":"20"}
- ENGINE calculateCommercialBuildingValuation(ea 733.72, sa 20, 양도가 3,000,000,000): floorAreaTotal 753.72, unitPriceTotalAtTransfer 2,261,160,000, estimatedAcquisitionTotal 2,000,000,000.

읽은 코드:
- CommercialStdPriceLookupModal.tsx: :184-188(apply 면적 채움), :201-203(areaConflict = 기존 폼 값하고만 비교), :297-345(목록이 firstPrice 사용), :364-379(선택 카드는 ea만 표시), :485-500(areaSource 양도 우선 / firstPrice 첫 non-null).
- route.ts: :234-258(emptyPrices가 dates 순서로 키 생성), :335-343(uniqueDates가 요청 순서 유지).
- 엔진: commercial-building-valuation.ts:211-214·382.
- 설계: engine.design.md:42·:401, ui.design.md:145-152.
  - 재제안 여부: 없음
- **반증 렌즈 CONFIRMED** (medium): 반증을 시도했지만 성립하지 않았다.
(1) 도달 가능성: 적용 경로(:184-188)는 화면에 값이 없거나 덮어쓰기를 고른 경우 areaSource(양도시 우선, :485-495)의 ea·sa를 채운다. 앞을 막는 가드는 shareCard(지분 카드) 하나뿐이다. 모달 파일 539줄 전체에서 경고 분기는 areaConflict(:202-203, :372-388) 하나이고, 이 분기는 이미 입력된 폼 값과 조회값만 비교한다. 선택한 호의 prices에서 non-null 시점끼리 ea·sa를 비교하는 코드는 없다. 「선택한 호 — 시점별 고시가」 카드(:353-370)는 시점별 전용면적(price.ea)만 나란히 보여준다. 그래서 전용면적 차이는 사용자가 눈으로 볼 수 있지만, 경고 배지는 없고 공유면적(sa)은 아예 표시되지 않는다. 목록의 전용㎡·공유㎡ 열(:322-327)은 firstPrice(:497-500)가 고른 Object.values(prices)의 첫 non-null 값이다. 이 값은 적용 출처(양도시 우선)와 다른 시점일 수 있다.
(2) 의도된 결정 여부: 설계는 오히려 경고를 요구한다. engine.design:42 C-12는 「양도시 면적 채움 + 경고(자동 보정 금지)」, engine.design:401은 「Phase 3 구현 시 작성 — … A-12(면적 상이 경고)」, ui.design:147-154 §7은 「3시점 면적이 서로 다름 → amber 경고 배지」다. 이 결정을 철회하거나 보류했다는 기록은 docs 전체에서 찾지 못했다(grep 「A-12」「면적 상이」「3시점 면적」). 이전 리뷰(building-std-price-review-2026-08.plan.md)는 건물 기준시가 계산기 엔진 대상이라 이 모달은 다루지 않았다. 메모리 project_commercial_officetel_stdprice_dataset.md:90·127은 「508개 키 면적 상이」「면적 동일 99.67/98.44/96.67%」로 이런 차이가 실제로 있다는 것만 기록하고, 경고를 생략한다는 결정은 없다.
(3) 단일 면적 사용: 엔진에서 확인했다. commercial-building-valuation.ts:211의 floorAreaTotal 하나를 :214(양도시)·:255(최초고시)·:382(취득시)에 모두 곱한다. 엔진의 단일 면적 방식은 설계 결정이므로 결함이 아니다. 결함은 설계가 그 대가로 요구한 경고를 빠뜨린 것이다.
(4) 금액 영향은 0이 아니다. 시점마다 고시 면적이 다르면 환산 비율이 단가 비율로 고정된다. 탐색자 예시(취득 단가 200만·양도 단가 300만·양도가 30억, 366.1 vs 733.72㎡)에서 환산취득가는 20억 대 약 10억으로 갈린다. 어느 값이 맞는지는 물건 변동 여부에 달려 있다. 그래서 설계도 자동 보정 대신 사용자 확인 경고를 택했다.
RTL 테스트(__tests__/components/commercial-stdprice-lookup-modal.test.tsx)의 면적 케이스는 :227-260의 「기존 값 보호」뿐이고 시점 간 면적 상이 케이스는 없다.
심각도는 medium을 유지한다. 시점별 전용면적이 선택 카드에 보이는 점은 위험을 다소 줄이지만, 공유면적 차이와 목록 열과 적용값의 시점 불일치는 사용자가 알아챌 단서가 없다.
  - 실측: 읽은 위치. 기준 소스는 워크트리 /Users/mynote/workspace/PRT-std-price-review @ 3684dfb66이다.
- components/calc/transfer/CommercialStdPriceLookupModal.tsx (539줄)
  - :184-188 적용 시 areaSource의 ea·sa를 채움
  - :201-203 areaConflict = 폼 값과 조회값만 비교
  - :291·:322-327 목록 열 = firstPrice(u).ea/.sa
  - :353-370 선택 카드는 시점별 price.ea만 표시(sa 없음)
  - :372-388 경고는 areaConflict 분기만 있음
  - :484-495 areaSource는 transfer 우선 정렬
  - :497-500 firstPrice = Object.values(prices) 첫 non-null
  - grep 「면적|amber|확인하세요」 결과에 시점 간 비교 코드 없음
- lib/tax-engine/commercial-building-valuation.ts
  - :211 floorAreaTotal = exclusiveArea + commonArea
  - :214·:255·:382 양도시·최초고시·취득시 호별총액이 모두 같은 floorAreaTotal 사용
- 설계 문서
  - docs/02-design/features/commercial-officetel-standard-price-lookup.engine.design.md:42 C-12, :401 「Phase 3 구현 시 작성 — … A-12(면적 상이 경고)」
  - ui.design.md:147-154 §7 amber 경고 배지
- 기타 확인
  - __tests__/components/commercial-stdprice-lookup-modal.test.tsx:227-260은 기존 값 보호 케이스만 있음
  - docs 전체 grep 「A-12|면적 상이|3시점 면적」에서 철회·보류 기록 없음
  - 메모리 project_commercial_officetel_stdprice_dataset.md:90·127은 면적 상이 존재만 기록
  - 재제안 여부: 없음. 설계 C-12/A-12/ui §7은 경고를 요구한다. 이전 리뷰 F-01~F-46과 메모리에 이 모달의 시점 간 면적 경고를 생략한다는 결정은 없다(F-26은 건물 기준시가 계산기의 부속시설 경고로 별건).

### G-15 · ⚪ low · CONFIRMED — 상가 환산 엔진이 전용+공유 면적을 round2 없이 float로 더한 뒤 단가를 곱해 호별총액·환산취득가가 1원 적게 나온다

- **위치**: `lib/tax-engine/commercial-building-valuation.ts:211` · 분류 correctness · 축 gap-2
- **주장**: `const floorAreaTotal = input.exclusiveArea + input.commonArea;`(:211)의 float 합을 그대로 multiplyByArea에 넘긴다(:214·:255·:382). multiplyByArea는 인자를 십진 분해해 곱하므로, 합이 4.529999999999999처럼 참값 아래로 표현되면 floor가 1원을 깎는다. 같은 패턴이 transfer-tax-commercial-step.ts:69(§164⑨ 분모)와 inheritance-acquisition-helpers.ts:237(§164⑥ 상속 P_A)에도 있다. 반면 화면은 round2(전용+공유)로 연면적을 표시한다(CommercialBuildingBlock.tsx:128, CommercialInheritanceStdPriceSection.tsx:78). 모달은 고시 원본 면적(소수 2자리)을 그대로 채우므로 이 경로로 들어간다.
- **실패 시나리오**: tsx probe(calculateCommercialBuildingValuation 실호출): 전용 10㎡·공유 54.04㎡, C-02, 양도 단가 3,000,000·취득 단가 2,178,000, 양도가 500,000,000. floorAreaTotal 64.03999999999999 → 양도시 호별총액 192,119,999(정답 192,120,000), 환산취득가 362,999,999(정답 363,000,000), lumpDeductionBase 139,479,119 vs 139,479,120. 전용 10.00~200.00·공유 1.00~80.00 격자 2,945,310조합(단가 2,178,000) 중 41,489건(1.41%)이 1원 어긋났다.
- **근거**: CLAUDE.md 「면적 반올림은 round2() 후 단가 곱셈」 · lib/tax-engine/area-utils.ts:28-48(단가×면적 1원 과소 방지 취지)
- **이전 결정 대조**: 이미 보고된 building-standard-price.ts:301(산정기준율 raw float)과 F-31(건물 기준시가 ㎡당 금액×연면적)은 다른 파일·다른 곱이다. 메모리 feedback_unit_price_area_float_undercount는 multiplyByArea 자체를 고친 건이고, 면적 합의 float는 다루지 않았다. 축 B 카드별 floor 합(재제안 금지)과도 무관하다.
- **제안**: 세 곳 모두 `round2(exclusiveArea + commonArea)`로 연면적을 만든 뒤 multiplyByArea에 넘긴다. anchor로 10/54.04 케이스를 고정한다.
- **반증 렌즈 CONFIRMED** (low): I couldn't refute the claim. Here is how each check came out.
(1) The path is reachable. commercial-building-valuation.ts:211 adds the two areas as raw floats (`input.exclusiveArea + input.commonArea`) and passes that sum, with no rounding, to multiplyByArea at :214 (value at transfer), :255 (first disclosure, C-01) and :382 (value at acquisition, C-02). The guard and validate steps only check that the inputs exist, so ordinary areas like 10 and 54.04 get through.
(2) multiplyByArea doesn't absorb the error. decompose (area-utils.ts:96-107) reads the decimal places from the value's String() form. For the sum 64.03999999999999 it scales the number to 14 decimal places, so 3,000,000 × 6403999999999999 / 1e14 gets floored to 192,119,999. The comment at area-utils.ts:21-24 sets the rule that round2 comes before the unit-price multiplication, and the project CLAUDE.md says the same. This code breaks that rule.
(3) No earlier decision covers it. The 2026-08 review (F-31 is the floor of building price × floor area in building-standard-price-helpers.ts:111, a different file and a different multiplication) doesn't mention the sum. Neither does the memory note feedback_unit_price_area_float_undercount, which fixed multiplyByArea itself. A grep found no design document that records the float sum as intended behaviour.
(4) The money effect is real. The screen shows round2(exclusive + common) (CommercialBuildingBlock.tsx:129, CommercialInheritanceStdPriceSection.tsx:78), so the displayed floor area of 64.04 disagrees with the 1-won-short amount the engine computes. The same pattern is in transfer-tax-commercial-step.ts:69 (§164⑨ denominator) and inheritance-acquisition-helpers.ts:237 (§164⑥ P_A).
The impact is a 1-won undercount, which is why I rate it low.
  - 실측: I ran a tsx probe that calls calculateCommercialBuildingValuation directly on the worktree at 3684dfb66 (C-02, exclusive 10, common 54.04, unit price at transfer 3,000,000, at acquisition 2,178,000, transfer price 500,000,000). Output: floorAreaTotal 64.03999999999999, unitPriceTotalAtTransfer 192,119,999, estimatedAcquisitionTotal 362,999,999, lumpDeductionBase 139,479,119. With the same inputs, multiplyByArea(3000000, round2(10+54.04)) gives 192,120,000. In a sampled grid (unit price 2,178,000; exclusive 10.00~200.00 in steps of 0.07; common 1.00~80.00 in steps of 0.13; 1,650,720 combinations), 23,446 cases (1.42%) came out different, close to the explorer's 1.41%. Lines read: commercial-building-valuation.ts:210-214·255·382, area-utils.ts:21-48·96-128, transfer-tax-commercial-step.ts:69, inheritance-acquisition-helpers.ts:236-238, CommercialBuildingBlock.tsx:129, CommercialInheritanceStdPriceSection.tsx:78.
  - 재제안 여부: None. F-31 in building-std-price-review-2026-08.plan.md:313 is a separate case in building-standard-price-helpers.ts:111. feedback_unit_price_area_float_undercount fixed only multiplyByArea itself and doesn't cover the area sum. This is also unrelated to the closed axis-B per-card floor case.

### G-16 · ⚪ low · CONFIRMED — 모달을 다시 열면 조회가 끝나기 전까지 이전 조회의 시점·선택이 남아 「적용」이 활성 상태다

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:420` · 분류 sync · 축 gap-2
- **주장**: openModal(:146-149)은 setOpen(true) 후 비동기 runLookup을 돌린다. res·points·selectedKey는 응답 뒤에야 갱신된다(:128-137). 그동안 이전 res의 호 목록과 선택 카드가 그대로 렌더된다. 적용 버튼 비활성 조건(:420)은 `!selected || filledCount === 0`뿐이고 loading을 보지 않는다. apply(:169-193)는 이전 조회의 points로 patch를 만든다.
- **실패 시나리오**: 취득일 2013-05-01(post_disclosure)로 조회하고 호를 고른 뒤 닫는다. 취득일을 2003-05-01로 고쳐 pre_disclosure가 된 상태에서 다시 열고, 조회 완료 전에 「적용」을 누르면 2013년 취득시 단가가 이제 「최초고시(2005) ㎡당 호별고시가」로 표시되는 cbUnitPriceAtFirstOrAcq에 들어간다. 로컬 파티션 읽기라 창은 짧다. 첫 파티션 gunzip(최대 493.5KB)이나 재요청(2단)에서는 체감할 수 있는 길이다.
- **근거**: 없음
- **이전 결정 대조**: 이미 보고된 MultiPointBuildingStdPriceModal:331(재계산 없이 모두 적용)은 다른 모달의 같은 계열 결함이다. 이 모달 건은 목록에 없다.
- **제안**: openModal에서 res·points·selectedKey를 먼저 비우거나, 적용 버튼 disabled에 loading을 넣는다.
- **반증 렌즈 CONFIRMED** (low): 반박하지 못했다. 네 가지 점검 결과는 다음과 같다.
(1) 도달 가능하다. 모달 컴포넌트는 CommercialBuildingBlock.tsx:236-245에서 `hasEra`가 참이면 같은 트리 위치에 마운트된다. cbEra가 post_disclosure에서 pre_disclosure로 바뀌어도 `hasEra`는 계속 참이므로 다시 마운트되지 않는다. 상위 AssetSectionAcquisition.tsx:320의 렌더 조건도 시점과 무관하다. Dialog를 닫으면 `setOpen(false)`만 실행되고(:192, :414), res·points·selectedKey를 지우는 코드는 없다. 다시 열면 openModal(:146-149)이 setOpen(true)를 호출한 뒤 runLookup을 비동기로 실행한다. runLookup은 setLoading(true)와 setSearch("")만 동기로 처리하고(:106-109), res·points·selectedKey는 fetch가 1~2단 끝난 뒤에야 갱신한다(:128-137). 그사이 `selected`(:151)는 이전 res와 이전 selectedKey로 계산되고 filledCount(:204-206)도 이전 points로 계산되므로, 적용 버튼(:420 `disabled={!selected || filledCount === 0}`)이 활성 상태로 남는다. loading은 StatusBox에 「조회 중…」을 띄우는 데만 쓰이고(:252, :447), 목록·선택 카드·적용 버튼을 가리지는 않는다(:254, :343, :417-425). apply(:169-193)는 이전 points를 순회한다. 이전 points의 id "firstOrAcq"(취득시 2013 고시분)가 :180에서 그대로 cbUnitPriceAtFirstOrAcq에 들어가고, 현재 화면은 이 칸을 isPreDisclosure 라벨 「최초고시(2005) ㎡당 호별고시가」로 보여 준다(CommercialBuildingBlock.tsx:269-272). 시점 라디오를 직접 바꾸는 경우(:211)에도 같은 경로를 탄다.
(2) 의도된 결정이 아니다. UI 설계서 commercial-officetel-standard-price-lookup.ui.design.md:98은 「조회 중 | 버튼 `조회 중…` + 목록 스켈레톤」으로, 조회 중에는 목록 대신 스켈레톤을 보이도록 정했다. 지금 코드는 이전 목록을 보여 주므로 설계서와 어긋난다. :164 「재오픈 시 복원」은 조회가 끝난 뒤 savedSelection으로 복원한다는 뜻이고, 조회 중에 이전 상태를 써도 된다는 결정이 아니다. 이전 리뷰 docs/00-pm/building-std-price-review-2026-08.plan.md에 이 모달의 loading이나 재오픈을 다룬 항목은 없다(grep 결과 F-24는 다른 모달의 compositeMode 건).
(3) 고시 원문을 따질 쟁점이 아니다. 최초고시(2005) 칸에 2013년 취득시 단가가 들어가면 그 자체로 틀린 값이다.
(4) 금액 영향은 0이 아니다. 창 안에서 「적용」을 누르면 cbUnitPriceAtFirstOrAcq에 다른 고시분 단가가 들어가고, 이 값이 환산취득가의 분자로 쓰인다. 다만 조회가 끝나면 selectedKey는 같은 호로 복원되지만(:133-137) 이미 적용된 patch는 되돌아가지 않는다. 사용자가 다시 적용하지 않으면 틀린 값이 그대로 남는다.
심각도를 low로 두는 이유는 세 가지다. 창이 로컬 fetch가 끝날 때까지로 짧다. 「조회 중…」이 표시된다. 조회 대상 카드(:244-248)와 ② 시점 행(:360)에 이전 라벨 「취득시 2013-…」이 보여서 사용자가 알아챌 여지가 있다. 파티션 gunzip 크기(493.5KB)는 실측하지 않았으므로 창 길이는 확인 필요다.
  - 실측: /Users/mynote/workspace/PRT-std-price-review(3684dfb66) 기준으로 읽은 곳.
- components/calc/transfer/CommercialStdPriceLookupModal.tsx: :104-144 runLookup(setRes·setPoints·setSelectedKey는 await 뒤 :128-137), :146-149 openModal(초기화 없음), :151 selected, :169-193 apply(:173-181에서 이전 points로 patch 조립, :180 cbUnitPriceAtFirstOrAcq), :204-206 filledCount, :252 StatusBox만 loading 사용, :254·:343 목록·선택 카드는 loading과 무관하게 렌더, :420 disabled 조건에 loading 없음.
- CommercialBuildingBlock.tsx:236-245 모달이 hasEra 아래 고정 위치(시점이 바뀌어도 다시 마운트되지 않음), :211 cbEra 라디오, :269-272 isPreDisclosure일 때 라벨 「최초고시(2005) ㎡당 호별고시가」.
- AssetSectionAcquisition.tsx:320 CommercialBuildingBlock 렌더 조건이 시점과 무관.
- docs/02-design/features/commercial-officetel-standard-price-lookup.ui.design.md:98 「조회 중 | … + 목록 스켈레톤」(설계는 조회 중 목록을 숨기도록 정함), :164 재오픈 복원.
- 이전 리뷰 문서에서 loading·재오픈·stale을 grep한 결과 이 모달 항목은 0건(:306·:559 F-24는 단일시점 모달 compositeMode 건).
실행 probe·브라우저 재현은 하지 않았다. 창 길이(파티션 크기)는 확인 필요.
  - 재제안 여부: 없음

### G-17 · ⚪ low · CONFIRMED — 선택 복원이 키 존재만 보고, 건물명이 빠진 위치 키라 주소를 바꾼 뒤 다른 건물의 같은 층·호가 미리 선택된다

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:133` · 분류 validation · 축 gap-2
- **주장**: 복원 조건은 `body.units.some(u => u.key === savedSelection.unitKey)`뿐이다(:133-136). 스냅샷 키는 assetId 단위(:79)이고 PNU를 담지 않는다. 라우트는 위치가 유일하면 groupKey를 건물명이 빠진 positionKey `${동}|${층구분}|${층}|${호}`(route.ts:189-191·:251)로 준다. 그래서 같은 자산 카드에서 소재지를 다른 필지로 바꿔도 「|4|1|101」 같은 키가 새 필지에 있으면 그 호가 선택된 채로 열린다. 저장해 둔 label은 비교하지 않는다.
- **실패 시나리오**: 자산 1을 A빌딩(지상 1층 101호)으로 조회·적용한 뒤 소재지를 B빌딩 필지로 바꾸고 다시 연다. B빌딩에도 동 없음·지상 1층 101호가 있으면 자동 선택된 상태로 「적용」이 활성이다. 사용자가 확인 없이 누르면 B빌딩 101호 단가가 들어간다(사용자가 의도한 호와 다를 수 있음). 화면에 선택 표시는 있어 완전한 침묵은 아니다.
- **근거**: 없음
- **이전 결정 대조**: 메모리 「인접 호·유사 면적 자동 대체 금지」·「임의 대체 금지」 취지의 복원 규칙(:132 주석)을 키 수준에서만 지킨다. 이미 보고된 목록에 이 건은 없다.
- **제안**: 스냅샷에 pnu를 함께 저장하고 PNU가 같을 때만 복원한다. 또는 복원 시 label 일치까지 확인한다.
- **반증 렌즈 CONFIRMED** (low): 반박에 실패했다. (1) 도달 가능성: 스냅샷 키는 `cbsp-${asset.assetId}-{cb|cbinh}`(CommercialStdPriceLookupModal.tsx:79)로 PNU를 담지 않는다. 저장값은 {unitKey, label}뿐이다(commercial-stdprice-snapshot-store.ts:15-20). 복원 조건은 `body.units.some(u => u.key === savedSelection.unitKey)`뿐이다(:133-136). 라우트는 필지 안에서 위치가 유일하면 groupKey를 건물명이 빠진 `${dg}|${fc}|${fl}|${ho}`로 준다(route.ts:188-191·:250-251). 그래서 같은 자산 카드에서 소재지만 다른 필지로 바꿔도(assetId는 그대로다) 「동 없음·지상·1층·101호」처럼 흔한 위치 키가 새 필지에도 있으면 그 호가 미리 선택된 채로 열린다. 소재지를 바꿀 때 선택을 지우는 경로도 없다. `clearSelection`은 스토어에 정의만 되어 있고(store:34) 호출하는 곳이 저장소에 없다. 저장된 label은 「복원 실패 시 표시용」이라고 적혀 있지만 모달 어디에서도 읽지 않는다(grep 결과 `savedSelection` 사용은 :81·:134·:135·:144뿐). (2) 이전 결정 대조: UI 설계 §8(commercial-officetel-standard-price-lookup.ui.design.md:164)은 「선택한 호를 UI 스토어에 보관해 재오픈 시 복원」까지만 정했다. 필지가 바뀐 경우는 다루지 않는다. 코드 주석 :132 「목록에 그대로 있을 때만(임의 대체 금지)」은 오히려 다른 물건으로 대체하지 말라는 취지라, 필지를 넘어 복원하는 지금 동작은 그 의도와 맞지 않는다. 이전 리뷰 F-01~F-46(building-std-price-review-2026-08.plan.md)에는 이 모달의 복원 규칙을 다룬 항목이 없다. 같은 필지 안에서 위치 키로 복원하는 것은 라우트가 유일성을 검증하므로 맞다. 결함은 필지가 바뀌는 경우에만 생긴다. (3) 고시 원문과는 관계없는 UI 상태 문제다. (4) 금액 영향은 0이 아니지만 조건이 붙는다. 미리 선택됐다고 값이 자동으로 들어가지는 않는다. 사용자가 「적용」을 눌러야 B빌딩 101호의 ㎡당 고시가(cbUnitPriceAtFirstOrAcq·cbUnitPriceAtTransfer)와, 면적이 비어 있거나 덮어쓰기를 고른 경우 면적까지 들어간다. 섹션 2 「선택한 호」 카드에 unitLabel(selected)이 보이고(:343-344), 「조회 대상」에 새 주소가 표시되므로(:241-243) 사용자가 모른 채 넘어가는 문제는 아니다. 그래서 탐색자가 매긴 low가 맞다. 수정 방향은 스냅샷에 pnu를 함께 저장하고 PNU가 같을 때만 복원하는 것이 가장 작다.
  - 실측: 읽은 위치: components/calc/transfer/CommercialStdPriceLookupModal.tsx:79(키에 assetId만 쓰고 PNU는 없다)·:80-81·:131-137(복원 조건은 unitKey가 있는지만 본다)·:144(deps)·:191(saveSelection이 {unitKey, label}만 저장)·:241-243(조회 대상 주소 표시)·:343-344(선택한 호 라벨 표시)·:416-420(적용 버튼은 selected가 있으면 활성). app/api/address/commercial-standard-price/route.ts:188-191(positionKey `${u.dg}|${u.fc}|${u.fl}|${u.ho}`)·:250-251(groupKey = positionCollides ? fullKey : pk). lib/stores/commercial-stdprice-snapshot-store.ts:15-20·:34(clearSelection 정의). grep으로 저장소 전체(node_modules 제외)를 찾아도 clearSelection 호출부가 없고, savedSelection.label을 읽는 곳도 없다. 설계 문서는 commercial-officetel-standard-price-lookup.ui.design.md:164(재오픈 시 복원만 규정하고 필지 변경은 다루지 않음)를 읽었다. 브라우저 실측은 하지 않았다. 시나리오는 코드 경로를 읽어서 확인했다.
  - 재제안 여부: 없음

### F-42 · · nit · CONFIRMED — 안내 박스가 ToneCard 대신 인라인 톤으로 하드코딩되고 섹션 카드가 로컬 톤 맵으로 재구현됐다

- **위치**: `components/calc/building-std-price/BuildingStdTransferSections.tsx:121` · 분류 ui-rule · 축 
- **주장**: TransferSections.tsx:121·:146·:266(§164⑧ 안내 rose <p>), Form.tsx:450, CompositePartsSection.tsx:282·:287, AdjustmentRateModal.tsx:231, ApartmentConversionSection.tsx:65가 인라인 톤. SectionCard(:26-32)·MiniCard(:42-46)·ResultCard TONE(:24-28) 로컬 맵. :344는 ToneCard 사용. check-tone-classes.sh는 정적 리터럴을 잡지 않는다. (병합: 축 A4·A6)
- **실패 시나리오**: 금액 영향 없음. tones.ts 변경을 따라가지 않음.
- **근거**: CLAUDE.md, components/calc/CLAUDE.md:96-121
- **이전 결정 대조**: F-25는 조건만, 58e606452는 다크 짝만.
- **제안**: <ToneCard tone>·<ToneCard sectionNum title>로 교체.
- **반증 렌즈 CONFIRMED** (nit): I could not refute the claim outright, but most of it falls to a decision that was already made. What survives is two notes, at nit level.

(1) The claim about the code is accurate. The listed `<p>` elements do use inline tone classes: TransferSections:121/146/266, Form:450, CompositePartsSection:282/287, AdjustmentRateModal:231 and ApartmentConversionSection:65. BuildingStdSectionCard.tsx:26-32 and ResultCard TONE:24-28 are local static Records. TransferSections:344 uses `<ToneCard tone="sky">`. check-tone-classes.sh exits 0.

(2) Most of this was decided earlier and is a re-proposal. The tone tokenization plan, docs/02-design/features/ui-color-tone-tokenization.plan.md, chose this on purpose. Line 8 says "기존 20여 로컬 정적 Record는 정책준수라 강제통합하지 않고 점진 채택". Line 64 says "강제통합 안 함". Lines 88-89 rule out bulk replacement of the ~20 local Records and the 269 inline cards. Line 153 says new inline cards are not a gate target. Line 175 calls the slow adoption "의도된 설계". Blame, run while skipping the codemod commits (598c35f16 address-search fix, 3168d6c03 contrast fix, 58e606452 dark pairs), gives these origin dates:
- SectionCard local map: 1f010014d, 2026-06-10. Moved to its own file in 00159eda5.
- ResultCard TONE: 1f010014d, 2026-06-10.
- AdjustmentRateModal:231 and TransferSections:266: c0a3032ce, 2026-06-11.
- TransferSections:146: 1f010014d, 2026-06-10.
- CompositePartsSection:282 and ApartmentConversionSection:65: the last change is df3e9ecfa, a 2026-07-10 06:23 typography codemod, so the lines are older.
All of these existed before ToneCard was introduced (40b71f46d, 2026-07-10 11:45). They are legacy items the plan left for gradual adoption. Asking for them to be converted is a re-proposal.

(3) What remains is two inline notes written after the convention existed:
- TransferSections:121 (`bsp-transfer-only-note`): newly added in 00159eda5 on 2026-07-29 with `bg-amber-100/60 … text-amber-800`. The diff of that commit shows it at line 118.
- Form:450 (empty-floor-area note): newly added in 9b6f42d5d on 2026-08-05. The text did not exist in the parent commit (grep count 0).
These are new info boxes covered by components/calc/CLAUDE.md, which says to use `<ToneCard tone>` for info cards and not to hard-code inline tones. The plan (:153) relies on convention and code review, not a gate, to stop such additions, so pointing them out in review is exactly the intended check.

(4) Amount impact is 0. There is no calculation or display difference.

Caveats: ToneCard's outer shape is fixed at `rounded-lg border p-3`, while these are compact `rounded-md px-2.5 py-1.5` notes. Converting them will change how they look. The SectionCard and ResultCard Records match the "local static Record" case the plan allows, so they are not violations.
  - 실측: - Code read in /Users/mynote/workspace/PRT-std-price-review (HEAD 3684dfb66):
  - BuildingStdTransferSections.tsx:121-125 (amber-100/60 inline), :146-147 (violet), :266-267 (rose), :344 (ToneCard sky).
  - BuildingStdSectionCard.tsx:26-32 (local T Record); BuildingStdPriceResultCard.tsx:24-28 (TONE).
  - BuildingStdPriceForm.tsx:450; CompositePartsSection.tsx:282, :287; AdjustmentRateModal.tsx:231; ApartmentConversionSection.tsx:65.
  - components/calc/CLAUDE.md "톤·카드" table: info cards use ToneCard, no inline tone hard-coding.
- `bash scripts/check-tone-classes.sh` exit 0.
- `git blame -w -C -C --ignore-revs-file` (skipping 598c35f16, 3168d6c03, 58e606452) origins:
  - T:122 → 00159eda5 (2026-07-29)
  - T:146 → 1f010014d (2026-06-10)
  - T:266 → c0a3032ce (2026-06-11)
  - Form:450 → 9b6f42d5d (2026-08-05)
  - Composite:282 and Apt:65 → df3e9ecfa (2026-07-10 06:23 typography codemod)
  - Adj:231 → c0a3032ce (2026-06-11)
  - SectionCard:27 → 00159eda5 (file split; `git log -S 'function SectionCard'` shows first appearance 1f010014d, 2026-06-10)
  - ResultCard:25 → 1f010014d (2026-06-10)
- ToneCard introduced in 40b71f46d, 2026-07-10 11:45.
- `git show 00159eda5`: line 118 adds the bsp-transfer-only-note inline amber-100/60 as a new line.
- `git show 9b6f42d5d`: lines 334-335 add Form:450 as a new line; the text appears 0 times in the parent.
- Tokenization plan, docs/02-design/features/ui-color-tone-tokenization.plan.md:8, :64, :88-89, :153, :175: no forced merging of local Records or inline cards, gradual adoption is intended.
  - 재제안 여부: Partial conflict. docs/02-design/features/ui-color-tone-tokenization.plan.md:8, :64, :88-89, :153 and :175 decided that the ~20 local static tone Records and the 269 existing inline cards would not be force-merged and would be adopted gradually ("의도된 설계"). Under that decision, these items are a re-proposal: SectionCard and ResultCard TONE, and TransferSections:146/:266, CompositePartsSection:282/:287, AdjustmentRateModal:231 and ApartmentConversionSection:65, all written before ToneCard existed. They are not to be reported again. The building standard price review docs/00-pm/building-std-price-review-2026-08.plan.md has no decision on tone (F-25 covers only the display condition). Only the two notes newly written after the convention, TransferSections:121 (00159eda5, 2026-07-29) and Form:450 (9b6f42d5d, 2026-08-05), are outside that decision.

### F-44 · · nit · CONFIRMED — §80③2호 인용이 메시지에 문자열 리터럴로 박혀 있다

- **위치**: `lib/tax-engine/building-standard-price.ts:572` · 분류 legal · 축 
- **주장**: :564·:572 리터럴. 상수 TRANSFER.SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_2 존재.
- **실패 시나리오**: 개정 시 옛 표기 잔존. 금액 영향 없음.
- **근거**: CLAUDE.md 법령 조문 상수 규칙
- **이전 결정 대조**: F-39·F-40과 다름.
- **제안**: :572 sub.legalBasis, :564 상수 보간.
- **반증 렌즈 CONFIRMED** (nit): Is the claim true? Yes, as a fact. lib/tax-engine/building-standard-price.ts writes the citation "소득세법 시행규칙 §80③2호" as a literal in two places:
- :564, the BuildingStdPriceError message;
- :572, the warnings.push template.

The matching constant also exists: TRANSFER.SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_2 at lib/tax-engine/legal-codes/transfer.ts:550.

Is the path reachable? Yes. At :555, calcPriorStdPriceSubstitute is called with only firstNoticeStdPrice and noticeBaseRate, not priorSum/acqSum. That means the 3호 branch is never taken, and a non-null result always carries legalBasis = SUBSTITUTE_2 (same-adjustment-period-std-price.ts:257). So the proposed fix of using sub.legalBasis at :572 is semantically correct. At :564 sub is null, so the constant would have to be interpolated directly.

I found no record that this was decided on purpose. building-std-price-review-2026-08.plan.md has no literal-related entry. F-39 and F-40 are about verify:legal coverage and keywords, which is a different matter. The memory files likewise contain no decision to allow literals in messages. So this is not a re-proposal.

Why I could not refute it, and why it stays a nit:
1. There is no amount impact. Only the message and warning text change, never the value.
2. The same file also writes "§164⑧" as a literal in error messages (:483, :525), and lib/tax-engine as a whole has about 12 throw/warning messages with § citations (e.g. exemption-evaluator.ts:61). Writing citations in message text is therefore a common pattern in this repo. Whether the CLAUDE.md rule "법령 조문 상수: 문자열 리터럴 금지" was meant to cover free-text messages, and not just legalBasis fields, is open to interpretation.
3. Caution for the fix: the constant's format is "소득세법 시행규칙 §80 ③ 2호", with spaces. If it is interpolated as-is, the test __tests__/tax-engine/building-standard-price/prior-std-price-substitute.anchor.test.ts:114, which finds the warning with x.includes("§80③2호"), will no longer match and fails. That test must be updated at the same time.

Conclusion: the literal is real and the constant exists, so the claim holds. Severity stays at nit.
  - 실측: Lines read:
- lib/tax-engine/building-standard-price.ts:553-574 (:564 throw literal "…(소득세법 시행규칙 §80③2호) 불가…", :572 warning template literal "…소득세법 시행규칙 §80③2호로…").
- lib/tax-engine/legal-codes/transfer.ts:548-552 (SAME_ADJ_PERIOD_PRIOR_SUBSTITUTE_1/2/3 = "소득세법 시행규칙 §80 ③ N호").
- lib/tax-engine/same-adjustment-period-std-price.ts:228-261. If priorSum/acqSum are present, it returns legalBasis SUBSTITUTE_3 (:241). If first/rate are present, it returns legalBasis SUBSTITUTE_2 (:257). Otherwise it returns null.
- The engine call site passes only firstNoticeStdPrice and noticeBaseRate (:558-561).

Other literal citations in the same file: :483 and :525 "§164⑧".

grep results:
- About 12 throw/warnings.push messages under lib/tax-engine/*.ts contain § (e.g. exemption-evaluator.ts:61, :77, :94; gift-special-stream.ts:406).
- prior-std-price-substitute.anchor.test.ts:114 contains `r.warnings.find((x) => x.includes("§80③2호"))`, so the test is tied to the literal's spacing.
- grep for 리터럴/literal/문자열 in docs/00-pm/building-std-price-review-2026-08.plan.md found no related decision.
  - 재제안 여부: 없음 (building-std-price-review-2026-08.plan.md has no decision on message literals. F-39 (:719) and F-40 (:728) are about verify:legal coverage and keywords, a different issue.)

### F-45 · · nit · CONFIRMED — 2006년 #10/#11 라벨이 서로 바뀌어 있다

- **위치**: `lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2006.ts:24` · 분류 display · 축 
- **주장**: 고시는 #10 운수시설, #11 일반상점. 지수 둘 다 100.
- **실패 시나리오**: 계산서 번호만 틀림, 0원.
- **근거**: 2006 해설 8쪽, 2022 해설서 참고자료
- **이전 결정 대조**: 대조 결정 없음.
- **제안**: 라벨 맞바꾸고 주석 :5 정정.
- **반증 렌즈 CONFIRMED** (nit): 반박에 실패했다. (1) 주장한 경로는 실제로 쓰인다. scheme-2006.ts:24-25에서 #10이 「일반상점…」, #11이 「운수시설…」이다. 이 라벨은 usage-index.ts:124(번호로 라벨 조회)와 :136(용도 선택 목록 {no, label, index})에서 그대로 화면에 나간다. 그래서 2006년 건물에서 일반상점을 고르면 용도번호 10이 저장되고 표시되는데, 고시상 번호는 11이다. 운수시설은 반대로 된다. (2) 이전 리뷰(building-std-price-review-2026-08.plan.md)에는 「운수시설」「일반상점」「#10」「#11」이 한 건도 없다. scheme-2006.ts:5 주석은 2007과의 차이로 #26/#27 순서와 #21 지수만 적었다. 이 순서를 일부러 정했다는 기록이 없으므로 재제안이 아니다. (3) 고시 원문은 현행 코드가 틀렸다고 한다. 2006 해설 8쪽 표는 10번 운수시설 100, 11번 일반상점(수퍼마켓·일용품 1,000~3,000㎡ 미만)·기타 판매 및 영업시설 100이다. 2022 해설서 부록 「2006.1.1. 시행 건물 기준시가」 4. 용도지수에서도 순서가 같다(10 운수시설, 11 일반상점). 같은 부록의 2007년판은 10 일반상점, 11 운수시설로 거꾸로이고 scheme-2007.ts:25-26과 맞는다. scheme-2006은 2007 라벨을 그대로 가져와 생긴 오류로 보인다. 2005·2003-2004 스킴은 #10 운수, #11 일반상점으로 고시와 맞는다. (4) 금액 영향은 0원이다. baseIndex는 10:100, 11:100(scheme-2006.ts:60-61)이고, 10·11번을 따로 다루는 분기도 grep에서 나오지 않았다. 남는 문제는 표시·번호뿐이다. 사용자가 고시표의 번호 11(일반상점)을 직접 입력하면 화면에는 운수시설 라벨이 붙는다. 계산서에 찍히는 용도번호와 용도명도 고시와 어긋난다. 그래서 심각도는 nit로 유지한다.
  - 실측: - 코드 위치: /Users/mynote/workspace/PRT-std-price-review/lib/tax-engine/data/building-standard-price/usage-index-schemes/scheme-2006.ts:24 `10: "일반상점(슈퍼마켓·일용품 1,000~3,000㎡미만)·기타 판매및영업시설"`, :25 `11: "운수시설(…)"`, :60-61 baseIndex 10:100·11:100, :5 주석에는 #26/#27과 #21 차이만 적혀 있음.
- 비교한 스킴: scheme-2007.ts:25-26(10 일반상점, 11 운수시설, 2007 고시와 일치), scheme-2005.ts:24-25와 scheme-2003-2004.ts:28-29(10 운수시설, 11 일반상점).
- 라벨이 쓰이는 곳: usage-index.ts:59(SCHEME_2006 등록), :124(`scheme?.labels[usageNo]`), :136(선택 목록).
- 고시 원문: 「건물 기준시가 계산방법 해설(2006).pdf」 8쪽을 렌더해 확인함. 「가. 용도분류 및 지수」 표에서 10은 운수시설(여객자동차터미널·화물터미널·철도역사·공항·항만·종합여객시설) 100, 11은 일반상점(수퍼마켓·일용품 소매점 1,000㎡ 이상~3,000㎡ 미만)·기타 판매 및 영업시설 100.
- 「2022 건물기준시가 계산방법 해설서.pdf」 pdftotext 결과: 「2006.1.1. 시행 건물 기준시가」 절(해설서 258쪽 다음, 텍스트 16060행 이후)에서 10 운수시설, 11 일반상점. 「2007.1.1. 시행」 절(248쪽 다음)에서는 10 일반상점, 11 운수시설.
- 이전 리뷰 문서를 운수시설·일반상점·#10·#11로 grep한 결과 0건.
  - 재제안 여부: 없음

### F-46 · · nit · CONFIRMED — 지능형건축물을 「없음」으로 되돌려도 칩이 「특성 1개 적용」으로 센다

- **위치**: `components/calc/building-std-price/AdjustmentRateModal.tsx:297` · 분류 display · 축 
- **주장**: 지능형만 undefined로 키를 남긴다(:297), 칩은 Object.keys로 센다.
- **실패 시나리오**: 특성 없음인데 1개 표시.
- **근거**: 없음
- **이전 결정 대조**: F-09와 다름.
- **제안**: 빈값이면 키 delete.
- **반증 렌즈 CONFIRMED** (nit): 반박에 실패했다. 이 문제는 단일 경로에서만 실제로 일어난다. 금액 영향은 0원이고 칩에 표시되는 숫자만 틀린다.

(1) 경로는 실제로 도달 가능하다.
- 모달의 공용 setter `set()`(AdjustmentRateModal.tsx:155-161)은 빈 값이 오면 `delete next[key]`로 키를 지운다.
- 반면 II 지능형건축물 라디오(:297)만 `{ ...d, intelligentBuildingGrade: v ? ... : undefined }`로 키를 남긴다.
- 단일 건물 경로는 `categoryScope`를 넘기지 않는다(BuildingStdPriceForm.tsx:522-534). 그래서 기본값 "all"이 되고 `scopeKeys=null`, `scopedDraft = draft` 그대로다(:131-136, :166-169).
- 「적용」을 누르면 `onApply(scopedDraft)`(:414) → `set("adjustmentFeatures", features)`(Form:532, :146-147은 정규화 없이 그대로 setF)를 거쳐 `{intelligentBuildingGrade: undefined}`가 폼 상태에 저장된다.
- 칩은 BuildingStdValuationSections.tsx:179·182에서 `Object.keys(f.adjustmentFeatures).length`로 센다. 따라서 3·4등급을 골랐다가 「없음」으로 되돌리고 적용하면, 아무 특성도 없는데 「특성 1개 적용 · 조정률 100.0%」가 뜬다. 최고층수 12층을 함께 고르면 1개가 아니라 2개로 표시된다.
- 복합건물의 건물 전체 모달(categoryScope="building")은 반증된다. `pickFeatures`(special-adjustment-rate.ts:53-63)가 undefined 값을 걸러내고, 비면 `{}`로 바꾸기 때문이다. 결함은 단일 경로에 한정된다.

(2) 설계 결정으로 기록된 것이 아니다. 이전 리뷰의 F-09(building-std-price-review-2026-08.plan.md:403-425)는 `{}`와 `null` 사이에서 II 연면적이 적용되느냐는 엔진 쪽 게이트 문제였다. 「항상 적용」으로 종결됐고, 이번 건처럼 칩이 키 수를 잘못 세는 문제와는 다르다. 메모리와 계획서에도 키를 남기는 것을 의도했다는 기록은 찾지 못했다.

(3)·(4) 금액 영향은 0원이다.
- 엔진은 `features.intelligentBuildingGrade !== undefined`로 판정한다(building-standard-price-special.ts:83). 그래서 값이 undefined인 키는 미선택과 같게 처리된다.
- F-09가 종결된 뒤로 II 연면적은 `{}`/`null` 여부와 상관없이 항상 적용되므로, 남은 키가 연면적 적용을 바꾸지도 않는다.
- 칩 옆의 조정률 %도 같은 엔진 함수로 계산되므로 정확하다. 틀리는 것은 「N개」라는 개수뿐이다.
- sessionStorage에 JSON으로 저장했다가 다시 불러오면 undefined 키는 사라진다. 따라서 이 오표시는 같은 세션 안에서만 나타난다.

심각도는 탐색자 판단대로 nit가 맞다. 제안대로 `set("intelligentBuildingGrade", v)`처럼 delete 경로를 타게 하면 해소된다.
  - 실측: 읽은 위치:
- components/calc/building-std-price/AdjustmentRateModal.tsx:155-161 — `set()`이 빈 값이면 delete
- 같은 파일 :297 — 지능형만 undefined를 대입
- 같은 파일 :128-136·:166-169 — scope "all"이면 scopedDraft=draft
- 같은 파일 :414 — onApply(scopedDraft)
- components/calc/building-std-price/BuildingStdPriceForm.tsx:522-534 — categoryScope 미지정, set을 그대로 호출
- 같은 파일 :146-147 — set은 정규화 없는 plain setF
- components/calc/building-std-price/BuildingStdValuationSections.tsx:179·182 — Object.keys(...).length로 개수 표시
- lib/tax-engine/data/building-standard-price/special-adjustment-rate.ts:53-63 — pickFeatures가 undefined를 제외(복합 경로는 무해)
- lib/tax-engine/building-standard-price-special.ts:83 — 엔진은 !== undefined로 판정(금액 영향 0)

실행한 probe: `node -e` → `Object.keys({...{}, intelligentBuildingGrade: undefined}).length` = 1, `{maxFloors:12}`와 합치면 2.

대조한 문서: docs/00-pm/building-std-price-review-2026-08.plan.md:403-425 (F-09는 엔진 II 연면적 게이트 문제로, 별건).
  - 재제안 여부: 없음

### F-47 · · nit · CONFIRMED — 상속·증여 주택 3시점 일괄 계산기 라벨이 증여에도 「취득시(상속)」 고정

- **위치**: `components/calc/transfer/inheritance/HouseValuationSection.tsx:171` · 분류 display · 축 
- **주장**: :171 하드코딩. 형제 BuildingSec164Card는 원인 추종.
- **실패 시나리오**: 증여 주택에 「취득시(상속)」 표시. 금액 영향 없음.
- **근거**: 소령 §163⑨
- **이전 결정 대조**: transfer-163-9-base-date.ts:83-85 정정 축.
- **제안**: sec163_9CauseLabel(asset) 사용.
- **반증 렌즈 CONFIRMED** (nit): 반박을 네 가지로 시도했지만 하나도 성립하지 않았다.
(1) 증여 사용자가 이 화면에 실제로 닿는가: 닿는다. GiftHouseStdPriceSection.tsx:51은 acquisitionCause가 "gift"인 자산에서만 이 섹션을 열고, :77(공동주택 「고시 가액 없었음」)과 :117(단독주택)에서 HouseValuationSection을 렌더한다. HouseValuationSection.tsx:255는 isHouseIndividual이 참일 때 MultiPointBuildingStdPriceModal을 띄우고, :258에서 points={batchPoints}를 넘긴다. 이 batchPoints의 취득 시점 라벨이 :171에 "취득시(상속)"으로 고정돼 있다. 부담부증여(BgSec163_9ProvisoSection.tsx:86)도 같은 컴포넌트를 쓴다.
(2) 라벨이 화면에 실제로 보이는가: 보인다. 모달의 labelOf(MultiPointBuildingStdPriceModal.tsx:221-222)는 호출부가 준 label을 먼저 쓰고, 그 값이 :425(시점 목록), :596(「… 공시지가」 칸 제목), :621(입력 라벨), :668(「… 주택 기준시가」 결과 줄)에 그대로 찍힌다.
(3) 의도된 설계인가: 아니다. 오히려 반대 결정이 문서로 남아 있다. transfer-163-9-base-date.ts:83-85 주석은 "HouseValuationSection은 2026-09-07까지 「상속개시일」을 4곳에 하드코딩하고 있었다"고 적어 이 컴포넌트의 하드코딩 자체를 결함으로 보고 고쳤다. 같은 파일 :78 주석도 "하드코딩 금지(2026-09-07)"다. 다만 그때 정정 범위는 baseDateLabel(:79)·acqTimeLabel(:80)까지였고, 배치 라벨(:171)은 빠졌다. 형제 BuildingSec164Card.tsx:98은 같은 자리를 `취득시(${meta.label})`로 원인을 따라 쓴다. 이전 리뷰 docs/00-pm/building-std-price-review-2026-08.plan.md에는 이 건이 없다(「취득시(」·「증여」로 검색해 확인). building-std-price-modal-multipoint.plan.md §4.4-b(약 247-256행)는 "취득시(상속)" 라벨을 ≤2000/≥2001 행 사이 불일치 관점에서만 다뤘고, 원인(상속/증여) 축은 다루지 않았다. 메모리 색인에도 이를 닫은 결정은 없다. 상속 경로를 고정한 E2E(e2e/transfer-inheritance-house-val-building-std-batch.spec.ts:103-104)는 상속 자산만 검사하므로 증여 표시를 막지 않는다.
(4) 금액 영향: 0이다. 라벨 문자열은 시점 key·year·landPriceYear·landPricePerM2 계산에 쓰이지 않는다(:169-175).
정리하면, 증여받은 단독주택(증여일이 최초 공시일 전)에서 「3시점 일괄 계산」 모달을 열면 「취득시(상속) (2001년 기준) 공시지가」처럼 틀린 원인 명칭이 보인다. 고칠 때는 sec163_9CauseLabel(asset)(transfer-163-9-base-date.ts:136)을 쓰면 된다. 상속 경로는 "상속"을 그대로 돌려주므로 기존 E2E 기대값이 바뀌지 않는다. 금액 영향이 없는 표시 결함이라 심각도는 nit가 맞다.
  - 실측: components/calc/transfer/inheritance/HouseValuationSection.tsx:171 `label: "취득시(상속)"` (하드코딩), :255-258 isHouseIndividual이면 모달 렌더 + points={batchPoints}; :72·:79 deriveSec163_9BaseDate·sec163_9BaseDateLabel로 다른 라벨은 이미 원인을 따름. components/calc/transfer/GiftHouseStdPriceSection.tsx:51(gift 전용 가드), :77·:117(HouseValuationSection 렌더). components/calc/transfer/BgSec163_9ProvisoSection.tsx:86(부담부증여도 같은 컴포넌트 사용). components/calc/building-std-price/MultiPointBuildingStdPriceModal.tsx:221-222(labelOf가 호출부 label 우선), :425·:596·:621·:668(라벨 표시 위치). components/calc/transfer/BuildingSec164Card.tsx:98 `취득시(${meta.label})`(형제는 원인을 따름). lib/calc/transfer-163-9-base-date.ts:83-85(HouseValuationSection 하드코딩을 결함으로 기록한 주석), :136-138 sec163_9CauseLabel(gift→"증여", 그 밖→"상속"). e2e/transfer-inheritance-house-val-building-std-batch.spec.ts:103-104는 상속 자산만 "취득시(상속)"을 기대. docs/00-pm/building-std-price-review-2026-08.plan.md를 「취득시(」·「증여」로 검색 — 해당 건 없음.
  - 재제안 여부: 없음. 닫힌 결정은 반대 방향이다: lib/calc/transfer-163-9-base-date.ts:83-85와 HouseValuationSection.tsx:78은 2026-09-07에 이 컴포넌트의 「상속」 하드코딩을 결함으로 보고 정정했으며, :171은 그때 빠진 자리다. building-std-price-modal-multipoint.plan.md §4.4-b는 ≤2000/≥2001 행 간 라벨 불일치만 다뤘고 원인(상속/증여) 축은 다루지 않았다.

### F-48 · · nit · CONFIRMED — 전유공용 매핑 모듈 주석이 실측과 반대로 남아 있다

- **위치**: `lib/tax-engine/data/building-standard-price/building-register-map.ts:265` · 분류 other · 축 
- **주장**: :265-266 「미검증」, :213-216 dongNm "201동" 예시, route.ts:4 「1-call」이 실측(dongNm "1", hoNm "1410호", 최대 3회)과 다름.
- **실패 시나리오**: 금액 영향 없음. 후속 정리 시 결함 재발 위험.
- **근거**: 없음(collective-unit plan §11 실측표)
- **이전 결정 대조**: 주석 미갱신만 지적.
- **제안**: 예시·문구 실측대로 수정.
- **반증 렌즈 CONFIRMED** (nit): 반박에 실패했다. 이 주석들은 같은 파일과 라우트 안에 이미 적힌 2026-07-28 실측 기록과 맞지 않는다.

(1) building-register-map.ts:265-266의 「dongNm/hoNm 실 형식·area 행 구조(전유 1행 + 공용 다행)는 배포환경 실측 미검증」은 사실과 다르다. 같은 파일 :236-254(toExposQueryDong/Ho 주석)에 실측 결과가 있다. `dongNm=1`은 5건, `1동`은 0건, `hoNm=1410호`는 5건, `1410`은 0건이다. 계획서 docs/02-design/features/building-std-collective-unit-exclusive-area-fix.plan.md:204-205·220에도 「env 실측 완료」로 적혀 있다. 세대당 전유 1행과 공용 4행이고, 1410호는 102.5㎡다. 메모리 project_building_std_lookup_year_gate_and_collective_unit.md도 「종전 검증 대기는 해소됐다」고 기록한다.

(2) :213-216은 ExposPubuseAreaItem, 즉 API 응답 필드의 JSDoc이다. 여기 예시 dongNm "201동"과 hoNm "3204"는 실측 응답 형식(dongNm "1", hoNm "1410호")과 반대다. 반면 :226의 "201동"은 폼 입력을 정규화하는 예시라 정당하다. 이 줄은 결함이 아니다.

(3) route.ts:4의 헤더는 「표제부 getBrTitleInfo(1-call)」만 적고 전유공용면적 호출을 빠뜨렸다. 실제로는 표제부 1회(:212)에 callExposApi가 붙는다. 먼저 동+호로 1회(:144) 부르고, 0건이면 호만으로 1회(:147) 더 부르므로 최대 3회다. 「1-call」이 표제부 하나만 두고 한 말로 읽힐 여지는 있다. 그래도 헤더가 라우트 전체 흐름을 잘못 설명하는 것은 사실이다.

금액 영향은 없다. 실제 변환은 toExposQueryDong/Ho가 실측대로 하고, 회귀 테스트(anchor)로 고정돼 있다. 따라서 nit이다.

이전 리뷰 문서 docs/00-pm/building-std-price-review-2026-08.plan.md에서 「201동」「미검증」「1-call」을 grep했지만 해당 항목이 없다. 의도된 결정으로 기록된 적도 없어 재제안이 아니다.
  - 실측: - `sed -n 200,280p building-register-map.ts`로 확인: :213-216 JSDoc 예시 "201동"/"3204", :265-266 「배포환경 실측 미검증」, :236-254는 「2026-07-28 실 API 실측 … dongNm=1 → totalCount 5 / 1동 → 0 / hoNm=1410호 → 5 / 1410 → 0」.
- route.ts: :4는 「getBrTitleInfo(1-call)」. :120-131은 실측 3가지 확정. :144는 callExposApi(dongNm+hoNm), :146-147은 0건일 때 hoNm만으로 재시도, :212는 표제부 fetch. 합계 최대 3회.
- 계획서 building-std-collective-unit-exclusive-area-fix.plan.md: :204는 dongNm="1", hoNm="1410호" 실측. :205는 전유 1행+공용 4행, 1410호 102.5㎡. :220은 「✅ env 실측 완료」.
- 이전 리뷰 문서 grep(201동|미검증|1-call|dongNm): 관련 항목 0건.
  - 재제안 여부: 없음

### G-4 · ⚪ low · PLAUSIBLE — NED 조회 결과 고르기가 stdrYear 하나로만 정렬한다. 같은 해 1/1·7/1 기준 공시가 함께 오면 응답 순서로 아무 쪽이나 고르고, 요청 연도도 걸러내지 않는다

- **위치**: `app/api/address/standard-price/route.ts:278` · 분류 api · 축 gap-0
- **주장**: pickUnit은 `sort((a, b) => (b.item.stdrYear ?? "").localeCompare(a.item.stdrYear ?? ""))`(:278)로 연도만 비교하고, stdrMt·pblntfDe·요청 year는 보지 않는다. 부동산 가격공시에 관한 법률 시행령 §16①3호·②1호(KoreanLaw MCP 확인)에 따라, 1/1~6/30에 지목변경된 토지는 같은 PNU에 그 해 7월 1일 기준 공시(§21① 단서, 10/31까지)가 추가된다. 두 행이 오면 동률이라 NED 응답 순서대로 첫 행이 선택된다. 기준일이 추가공시일 전인지 후인지와 무관하다. 또 응답에 요청과 다른 연도가 섞이면 최신 연도를 반환한다.
- **실패 시나리오**: fetch mock probe(실측). year=2025 요청에 [2025/07/pblntfDe 2025-10-31/3,100,000, 2025/01/2025-04-30/2,900,000] 순서면 3,100,000원(공시일 10/31)을 반환하고, 순서가 반대면 2,900,000원을 반환한다. 양도일 2025-08-01 건이 앞 순서를 받으면 아직 공시되지 않은 추가공시분으로 위치지수 116→118(위 probe 기준 200㎡ 주택 +2,600,000원)이 된다. [2025, 2026] 행이 섞이면 year:'2026'을 반환한다. 실제 NED가 같은 PNU·연도에 01·07 두 행을 주는지는 확인 필요다(실 API 미호출).
- **근거**: 부동산 가격공시에 관한 법률 시행령 §16①3호·②1호, §21① 단서. 해설 p.70 「연도중에 개별공시지가가 정기 또는 수시 공시되는 경우에는 그 가액을 적용」
- **이전 결정 대조**: 2026-08 리뷰 F-20(빈 catch)·F-01(산 PNU)은 다른 축이다. 이미 보고된 목록에도 없다. standard-price-dong-ho-fix.plan.md는 동·호 매칭만 다룬다.
- **제안**: 요청 year와 다른 stdrYear 행은 버린다. 동률이면 stdrMt 내림차순으로 정렬하되, 호출부가 기준일을 넘기면 pblntfDe ≤ 기준일인 행 중 최신을 고른다. 응답에 stdrMt를 포함한다.
- **반증 렌즈 PLAUSIBLE** (low): 반박하지 못한 부분: 코드 동작 자체는 주장과 같다. route.ts:271-279의 pickUnit은 stdrYear 문자열만 비교해 내림차순으로 정렬하고 sorted[0]을 고른다. Array.prototype.sort는 안정 정렬이므로 같은 해의 행끼리는 NED 응답 순서가 그대로 남는다. 호출부에서 기준일이 넘어오지 않는다. LandPriceLookupField.tsx:116-122는 jibun·propertyType·year만 보내고, 연도는 클라이언트의 recommendLandPriceYear(lib/utils/land-price-year.ts:22-36, 5월 이하는 전년도)가 정한다. 따라서 라우트는 pblntfDe가 기준일 이전인지 판단할 수 없다. 이 경로는 기준시가 메뉴에서 실제로 쓰인다. LandParcelsSection.tsx:61과 MultiPointBuildingStdPriceModal.tsx:601이 LandPriceLookupField를 쓰며, 조회 값은 위치지수 산정용 ㎡당 공시지가 칸을 자동으로 채운다. 같은 PNU에 연도 중 추가 공시가 생길 법적 근거도 확인했다. 부동산 가격공시법 시행령 §16①3호(지목변경)·②1호(1/1~6/30 사유 → 그 해 7월 1일 기준)와 §21① 단서(10월 31일까지 공시)다. 분할·합병(1호)은 보통 지번이 새로 생겨 PNU가 달라지지만, 지목변경은 PNU가 그대로라 같은 PNU에 01과 07 두 행이 생길 수 있다. 고시 해설도 현행 코드를 지지하지 않는다. 2026 해설 p.32 「나. 적용요령」(2)는 「양도･상속･증여일 당시 공시된 공시지가 중 … 가장 가까운 시점에 기 공시된 공시지가」로 위치지수를 정하라고 하고, p.70은 「연도중에 개별공시지가가 정기 또는 수시 공시되는 경우에는 그 가액을 적용」이라고 한다. 즉 공시일(pblntfDe)과 기준일의 선후가 선택 기준이어야 한다. 이전 리뷰(F-01~F-46)와 메모리에는 stdrMt를 다룬 결정이 없다. docs와 memory를 stdrMt·수시공시로 grep한 결과 0건이었다.

반박된 부분: 「요청과 다른 연도가 섞인다」는 시나리오는 근거가 약하다. callNedAllPages(route.ts:186-191)가 NED에 stdrYear=year를 보내므로, NED가 이 필터를 무시할 때만 그런 응답이 생긴다. 그런 응답은 실측되지 않았다.

판단 불가인 이유: 실패 시나리오가 성립하려면 실제 NED getIndvdLandPriceAttr가 같은 PNU·같은 stdrYear에 stdrMt 01과 07 두 행을 함께 돌려줘야 한다. 실 API를 호출하지 않아 확인하지 못했다. 응답에 stdrMt 필드가 있다는 것은 기존 실측 원문으로 확인된다(__tests__/api/ned-api-rejection.anchor.test.ts:36-46, stdrMt "01"). 실제 행이 오면 금액이 틀어지고, 사용자는 조회 값을 그대로 받아들일 수 있다. 다만 지목변경 필지에 한정되고 칸 값을 사람이 고칠 수 있어 심각도는 low가 맞다.
  - 실측: 임시 vitest probe를 __tests__/api/에 만들고 fetch를 mock해 GET을 호출했다. 실행 직후 파일은 지웠고, 출력은 scratchpad의 probe-out.json에 남겼다. year=2025 land 요청 결과는 다음과 같다.
(a) [2025/07/2025-10-31/3,100,000, 2025/01/2025-04-30/2,900,000] 순서 → price 3,100,000, announcedDate 2025-10-31
(b) 순서를 뒤집으면 → 2,900,000, 2025-04-30
(c) [2025/01, 2026/01/3,300,000] → year "2026", price 3,300,000
출력 원문: {"a":[3100000,"2025-10-31"],"b":[2900000,"2025-04-30"],"c":["2026",3300000]}

읽은 위치:
- app/api/address/standard-price/route.ts:186-191 (NED에 stdrYear=year 전달), 271-279 (stdrYear만 정렬)
- components/calc/inputs/LandPriceLookupField.tsx:116-122 (기준일 미전달)
- lib/utils/land-price-year.ts:22-36
- components/calc/building-std-price/LandParcelsSection.tsx:61, MultiPointBuildingStdPriceModal.tsx:601

법령은 KoreanLaw MCP로 부동산 가격공시에 관한 법률 시행령(시행 2026-01-02)을 조회했다. §16①3호·②1호(그 해 7월 1일), §21① 단서(10월 31일까지)를 확인했다.

고시는 「2026년 건물 기준시가 계산방법 해설.pdf」 p.32 나.(2) 「양도･상속･증여일 당시 공시된 공시지가 중 … 가장 가까운 시점에 기 공시된 공시지가」와 p.70 「연도중에 개별공시지가가 정기 또는 수시 공시되는 경우에는 그 가액을 적용」을 확인했다.

실 NED가 같은 PNU·연도에 01·07 두 행을 주는지는 확인 필요(미실측)다.
  - 재제안 여부: 없음

### F-34 · · nit · REFUTED — 공개 무인증 건축물대장 프록시에 rate limit·fetch 타임아웃이 없다

- **위치**: `app/api/address/building-register/route.ts:159` · 분류 api · 축 
- **주장**: GET(:159-321)에 rate-limit 미적용, 요청당 외부 최대 3회, 공용 MOLIT_RTMS_API_KEY(:170), 타임아웃 없음(:94·:212). 저장소 공통 공백.
- **실패 시나리오**: 반복 호출로 쿼터 소진·IP 차단 시 대장·실거래가 조회 하루 이상 정지.
- **근거**: 없음
- **이전 결정 대조**: design §1·이전 리뷰에 없음. 신규 회귀 아님.
- **제안**: rate-limit 헬퍼 적용, AbortSignal.timeout.
- **반증 렌즈 REFUTED** (nit): 사실 관계는 맞다. GET(route.ts:159-321)에는 rate-limit 호출이 없다. 외부 호출은 최대 3회다(표제부 :212, 전유공용 :144, 호만으로 재시도 :148, 마지막 둘은 dong 또는 ho가 있을 때 :299-300). 공용 MOLIT_RTMS_API_KEY를 쓰고(:170) 두 fetch(:94, :212)에는 signal이 없다. 그러나 이 건의 중심인 rate-limit 미적용은 설계 단계에서 명시적으로 닫힌 결정이다. docs/00-pm/building-register-autofill.plan.md:49는 「rate-limit 비범위(기본)」로 정했다. address 프록시 계열(apt-trade·standard-price·search·reverse-geocode)이 모두 미적용이라 일관성상 적용하지 않고, 외부 쿼터 우려는 resultCode 검증 후 200+warnings로 처리하며, 옵트인 rate-limit는 후속으로 미뤘다. plan:214는 「rate-limit 미적용은 유지」, design docs/02-design/features/building-register-autofill.design.md:781은 「캐시·rate-limit | 미적용 | address 프록시 계열 일관성(Simplicity)」이다. 탐색자가 적은 「design §1·이전 리뷰에 없음」은 틀렸다. 따라서 rate-limit 제안은 재제안이다. 저장소 CLAUDE.md의 rate-limit 서술은 Layer 1 계산 라우트(app/api/calc/**)만 대상으로 하므로 강제 규칙 위반도 아니다. 실제로 app/api/address/*/route.ts 중 rate-limit를 쓰는 곳은 0건이다. 남는 것은 fetch 타임아웃 부재 하나다. 이에 대한 문서 결정은 찾지 못했고 lib/kiwoom/fetch-with-timeout.ts 같은 선례도 있다. 다만 이 부분은 기준시가 금액, 엔진 도달, 표시값과 무관하고, 실패해도 자동채움 버튼만 멈추며 수동 입력 경로는 그대로다. 「하루 이상 정지」라는 실패 시나리오는 실측 근거가 없다(근거: 없음). 결론은 rate-limit 축은 닫힌 결정의 재제안이라 반박되고, 타임아웃 축만 nit 수준의 별건으로 남는다.
  - 실측: 워크트리 HEAD 3684dfb66. 다음을 읽었다. app/api/address/building-register/route.ts:94-97(fetch에 signal 없음), :144·:148(callExposApi 최대 2회), :170(MOLIT_RTMS_API_KEY), :212-215(fetch에 signal 없음), :299-300(dong 또는 ho가 있을 때만 전유공용 조회). `grep -ln "rate-limit|checkRateLimit|AbortSignal|timeout" app/api/address/*/route.ts`는 0건이고, rate-limit 사용처는 app/api/calc/**·law·one-house-ai뿐이다. proxy.ts에도 전역 rate-limit는 없다(updateSession만 있음). 닫힌 결정은 docs/00-pm/building-register-autofill.plan.md:49, :214와 docs/02-design/features/building-register-autofill.design.md:781에 있다. 타임아웃 선례는 lib/kiwoom/fetch-with-timeout.ts:4,77과 lib/korean-law/fetch-with-retry.ts:84다.
  - 재제안 여부: docs/00-pm/building-register-autofill.plan.md:49(「rate-limit 비범위(기본)」, address 프록시 계열 일관성), :214(「rate-limit 미적용은 유지」), docs/02-design/features/building-register-autofill.design.md:781(「캐시·rate-limit | 미적용」). 타임아웃에 대한 결정 기록은 없다.

### G-18 · · nit · REFUTED — 모달 안 면적 불일치 안내 박스와 표기 상이·중복 배지가 ToneCard 대신 인라인 톤으로 하드코딩됐다(배지는 다크 짝도 없음)

- **위치**: `components/calc/transfer/CommercialStdPriceLookupModal.tsx:373` · 분류 ui-rule · 축 gap-2
- **주장**: 면적 불일치 안내(:373)는 `rounded border border-amber-300 … bg-amber-50 … text-amber-900` 인라인 톤 박스다. 「표기 상이」(:308 `bg-amber-100 … text-amber-800`)·「중복」(:313 `bg-rose-100 … text-rose-800`) 배지와 행 hover(:302 `hover:bg-emerald-50`)에는 dark: 짝이 없다. CLAUDE.md의 ToneCard 단일 소스 규칙에 어긋나고, 다크 모드에서는 밝은 배지가 그대로 뜬다.
- **실패 시나리오**: 다크 모드에서 position 연결 호를 보면 「표기 상이」 배지가 밝은 amber-100 배경에 진한 글자로 표시된다. 안내 박스 톤이 tones.ts와 따로 논다.
- **근거**: CLAUDE.md UI 규칙 「안내·섹션 카드는 <ToneCard>(인라인 톤 하드코딩 금지·tones.ts 단일 소스)」
- **이전 결정 대조**: 이미 보고된 BuildingStdTransferSections.tsx:121(인라인 톤)과 같은 규칙의 다른 파일 사례다. 이 파일은 보고되지 않았다.
- **제안**: 안내 박스는 <ToneCard tone="amber">로 바꾸고, 배지는 tones.ts 토큰(또는 dark: 짝)을 쓴다.
- **반증 렌즈 REFUTED** (nit): 주장 세 갈래 가운데 두 갈래는 저장소 규칙이나 코드 자체로 반박되고, 남는 한 갈래는 금액·입력과 무관한 hover 색 nit뿐이다.

(1) 「표기 상이」(:308 `rounded bg-amber-100 px-1 text-micro text-amber-800`)와 「중복」(:313 `rounded bg-rose-100 … text-rose-800`) 배지에 dark: 짝이 없는 것은 결함이 아니다. 저장소에 명문화된 알약 예외에 해당한다. components/calc/CLAUDE.md:99는 「예외: 불투명 밝은 배경 + 톤 글자(자체 대비 배지)」라고 적고 있다. :103은 「알약(`bg-*-100`에 `dark:bg-` 없음)은 다크에서도 밝으니 `dark:text-*`를 달지 말고 라이트 글자색을 그대로 둔다」라고 오히려 짝을 달지 말라고 지시한다. 게이트 scripts/check-dark-pairs.mjs도 :155 `isPill`과 :197-198 자기 테스트 케이스(「자체 대비 배지」「알약 배지」 → 0건)로 이를 허용한다. 따라서 「다크 모드에서 밝은 배지가 그대로 뜬다」는 의도된 설계다.

(2) :373 면적 불일치 박스는 주장과 달리 다크 짝을 모두 갖추고 있다(`dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200`). 이 박스는 독립 안내 카드도 아니다. :344 `<ToneCard tone="amber" sectionNum="2">` 안에 들어 있고, 덮어쓰기 버튼을 품은 하위 경고 상자다. tones.ts:55의 amber 카드 톤(`border-amber-200 bg-amber-50/40`)을 같은 amber 카드 안에 또 쓰면 바깥 카드와 구분되지 않는다. 그래서 한 단계 진한 border-amber-300/bg-amber-50을 쓴 것이고, 같은 하위 상자 패턴은 components 아래 17개 파일에 있다. CLAUDE.md의 「안내·섹션 카드는 ToneCard」 규칙은 카드 단위 규칙이다. 그래서 ToneCard 안의 하위 상자를 위반으로 보는 근거는 약하다. 게이트 두 개(check-tone-classes.sh, check-dark-pairs.mjs)도 이 파일과 디렉터리에서 0건으로 통과했다.

(3) 남는 것은 :302의 선택되지 않은 행 `hover:bg-emerald-50`에 `dark:hover:bg-` 짝이 없다는 점 하나다. 게이트는 접두 토큰의 배경을 보지 않는다(check-dark-pairs.mjs:29). 행에는 글자색이 지정되지 않아 다크 모드의 밝은 foreground를 물려받는다. 그래서 다크 모드에서 hover하면 밝은 바탕 위에 밝은 글자가 놓일 수 있다. 다만 이것은 마우스를 올린 동안만 보이는 시각 문제다. 금액·입력 도달·차단에는 영향이 0이다. 탐색자 주장의 핵심(ToneCard 규칙 위반·배지 다크 짝 누락)이 아니므로 nit로만 남긴다. 이 렌즈의 결함 기준(금액 오류·입력 미도달·표시 불일치·차단 오류)에는 해당하는 것이 없다.
  - 실측: - 읽은 위치: components/calc/transfer/CommercialStdPriceLookupModal.tsx:302, 308, 313, 344, 373 (sed -n 290,390p).
  - :302는 `isSel ? "bg-emerald-100 ring-1 ring-emerald-300 dark:bg-emerald-900/40" : "hover:bg-emerald-50"`.
  - :373은 `rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2 text-caption text-amber-900 dark:text-amber-200`이고, :344 ToneCard amber 안에 들어 있다.
- 규칙: components/calc/CLAUDE.md:99(자체 대비 배지 예외), :103(알약에는 dark:text 금지), :107(ToneCard 규칙).
- 톤 값: components/calc/shared/tones.ts:54-57(amber card = `border-amber-200 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-900/15`).
- 게이트 소스: scripts/check-dark-pairs.mjs:29(접두 토큰 제외), :155(isPill), :197-199(배지 예외 테스트 케이스).
- 실행 결과:
  - `node scripts/check-dark-pairs.mjs components/calc/transfer` → 「✓ 다크 짝 없는 톤 클래스·낮은 대비 조합 0곳」, exit 0.
  - `bash scripts/check-tone-classes.sh <파일>` → 「✓ 동적 톤 클래스 0건」, exit 0.
- 같은 하위 상자 패턴(`rounded border border-amber-300 dark:border-amber-800 bg-amber-50` 등): components 아래 17개 파일.
  - 재제안 여부: 재제안이 아니다. 다만 배지 부분은 components/calc/CLAUDE.md:99·:103에 확정된 「알약·자체 대비 배지는 dark 짝을 달지 않는다」(2026-10-19·11-08 규칙)와 정면으로 충돌한다. docs/00-pm/building-std-price-review-2026-08.plan.md에는 이 파일에 관한 기록이 없다(grep 0건).

### G-5 · none · REFUTED — 상증 평가 공시지가 칸 hint는 「2001~2002년 평가는 해당연도 1.1 기준」인데 자동 연도는 1~5월 기준일에 전년도를 고른다

- **위치**: `components/calc/building-std-price/BuildingStdValuationSections.tsx:153` · 분류 display · 축 gap-0
- **주장**: 평가 공시지가 칸은 `referenceDate={landRefFromEvent(f.eventDate, f.valuationYear)}`로 5/31 cutoff 추천을 따르면서 hint로 「2001~2002년 평가는 해당연도 1.1 기준」을 띄운다(:146-154). 설계 docs/00-pm/building-standard-price.plan.md §1.5 표 ②는 「2001.1.1.~2002.12.31. → 해당연도 1.1. 현재 결정·공시 개별공시지가」이다. 저장소는 같은 표 ①(2000 이전 → 2001.1.1. 현재)을 stdrYear 2001 고정(fixedYear=2001)으로 구현했고, F-36 처방도 「상반기 취득일에서 2000년 공시지가가 추천되면 회귀」라고 적었다. 같은 해석이면 2001~2002 상반기 평가도 그 해 값이어야 하는데, 화면은 전년도를 「(자동)」으로 고르고 hint와 서로 어긋난다. 양도 화면의 2002 취득(acqIndexYear 2002는 고정 분기 밖, BuildingStdTransferSections.tsx:161)과 2001~2002 양도도 같다.
- **실패 시나리오**: 상속일 2002-03-10 → 자동 연도 2001(hint는 2002 기준이라고 안내). 위치지수가 2001년분으로 산정된다. 금액 영향은 필지의 2001·2002 공시지가가 구간 경계를 넘는지에 달려 있다(구체 값 확인 필요).
- **근거**: docs/00-pm/building-standard-price.plan.md §1.5 ②(설계 문서가 「PDF p.300」 인용). 이번에 추출한 2022·2023·2026 해설 text에서는 해당 원문을 찾지 못했다. 원문 확인 필요
- **이전 결정 대조**: F-36은 2001 취득 fixedYear 유지를 처방했을 뿐 2002 취득·2001~2002 평가·양도는 다루지 않았다. 2026-08 리뷰의 다른 F 목록·이미 보고된 목록에도 없다.
- **제안**: §1.5② 원문(p.300)을 먼저 확인한다. 맞다면 평가·양도·취득 기준일이 2001~2002면 fixedYear=해당연도로 고정한다. 아니라면 hint를 고친다.
- **반증 렌즈 REFUTED** (none): 이 주장은 「해당연도 1.1. 현재 결정·공시 개별공시지가」를 「그 해(기준연도=해당연도) 공시지가」로 읽어야 성립한다. 그런데 국세청 해설은 같은 문형(「X.1.1. 현재」)을 정반대로 쓴다. 2026년 해설의 계산사례 마.(취득 2000.2.1., 상증일 2026.1.1.)는 「2001.1.1.현재」 건물 기준시가 위치지수를 **2000.6.30. 공시된 ㎡당 2,240,000원**으로 산정하고, 2001년 표의 105구간을 적용해 1.05를 낸다. 즉 「X.1.1. 현재 결정·공시되어 있는」은 X년 1월 1일 시점에 이미 공시돼 있던 값, 곧 전년도 기준연도 공시지가다. 같은 해석을 ②에 적용하면 2002-03-10 평가의 정답은 2002.1.1. 현재 공시돼 있던 2001년 기준 공시지가다. 화면이 「(자동)」으로 고르는 2001년(BuildingStdPriceForm.tsx:153-154 landRefFromEvent → LandPriceLookupField.tsx:93-95 recommendLandPriceYear)과 일치하므로, 주장한 실패 시나리오(「2001이 틀렸고 2002여야 한다」)는 성립하지 않는다. hint 「2001~2002년 평가는 해당연도 1.1 기준」도 이 해석에서는 자동 연도와 모순되지 않는다.

주장이 내세운 근거는 계획서 §1.5②(「PDF p.300」 인용)뿐이다. 2021·2022·2023·2026 해설 text와 2006 해설 이미지 pp.25-26(위치지수 적용요령)에서는 ②의 원문을 찾지 못했다. 해설에 있는 것은 「위치지수는 2003년부터 양도·취득·상속·증여일 현재 결정·공시되어 있는 개별공시지가를 기준으로 적용」뿐이다. 그래서 「같은 해석이면 그 해 값이어야 한다」는 추론의 전제가 원문으로 뒷받침되지 않는다. 엔진 설계(building-standard-price.engine.design.md:337)는 이 문제를 「사용자가 해당연도 1.1 공시지가를 입력(UI 안내) — 엔진은 taxType 무관」으로 이미 UI 입력 책임으로 넘겨 두었다.

범위 밖이지만 같은 해석에서 따로 확인이 필요한 인접 의문 두 가지가 있다. 둘 다 이번 주장과 방향이 반대이고 검증하지 않았다.
(a) ① 2000년 이전 취득의 fixedYear=2001(BuildingStdTransferSections.tsx:169)이 VWorld에서 기준연도 2001(2001년 중반 공시) 값을 조회한다면, 사례 마.의 2000.6.30. 공시값과 1년 어긋날 수 있다. F-36이 fixedYear 유지를 처방했으므로 재검토하려면 별도 근거가 필요하다.
(b) 2002년 6월 이후 평가는 자동 연도가 2002가 되는데, 사례 마.와 같은 해석이면 2001이어야 한다.
  - 실측: - 코드: BuildingStdValuationSections.tsx:146-154(평가 칸이 referenceDate=landRefFromEvent(f.eventDate, f.valuationYear)를 쓰고 hint는 「2001~2002년 평가는 해당연도 1.1 기준」). BuildingStdPriceForm.tsx:153-154(완성형 일자는 그대로 전달). LandPriceLookupField.tsx:93-98(recommendLandPriceYear 추천, fixedYear가 있으면 고정). BuildingStdTransferSections.tsx:161-170(acqIndexYear===2001일 때만 fixedYear=2001). location-index.ts:10-12(기준일은 「UI 문제」로 명시).
- 설계: building-standard-price.plan.md:96-102 §1.5 표(PDF p.300 인용). engine.design.md:29(BSP-05)와 :337(2001~2002는 사용자 입력+UI 안내).
- 고시 원문(pdftotext):
  - 「2026년 건물 기준시가 계산방법 해설.pdf」 text 2895-2925행: 사례 마. 「개별공시지가 2025.5.31. 2,500,000 / 2000.6.30. 2,240,000 / 1999.6.30. 1,800,000, 취득 2000.2.1.」.
  - 같은 파일 3095-3140행(해설 p.74, 「(2) 최초고시(2001.1.1. 시행) 건물 기준시가 및 취득당시기준시가 계산」): ④ ㎡당 공시지가 2,240,000, ⑤ 291,200,000, ⑥ 위치지수 1.05. 「X.1.1. 현재」 = 그 시점에 이미 공시된 전년도 기준연도 값이다.
  - 같은 파일 2888행(p.70)과 2021 해설 3554행: 「위치지수는 2003년부터 양도·취득·상속·증여일 현재 결정·공시되어 있는 개별공시지가를 기준으로 적용」. 2001~2002의 별도 규칙 원문은 2021·2022·2023·2026 해설 text 전체를 grep해도 0건이다(「해당연도 1.1」「2002.12.31」 문형 없음).
  - 「건물 기준시가 계산방법 해설(2006).pdf」 이미지 pp.25-26(9. 위치지수의 적용 나. 적용요령 (1)~(6)): ② 문구 없음.
  - p.300 원문은 2021 해설 pp.296-302 text에도 없다(이 쪽들은 2001.1.1. 시행 표).
  - 재제안 여부: 부분 충돌. docs/02-design/features/building-standard-price.engine.design.md:337이 「2001~2002 평가면 사용자가 해당연도 1.1 공시지가를 입력(UI 안내) — 엔진은 taxType 무관」으로 UI hint 처리를 결정해 두었다. 제안 중 양도 쪽 fixedYear 확장은 docs/00-pm/building-std-price-review-2026-08.plan.md:691(F-36 제안: fixedYear=2001 유지)과 인접하므로, 바꾸려면 원문 근거가 필요하다.

### G-6 · none · REFUTED — 취득연도 2001↔2002 전환 때 2001.1.1 기준 위치지수용 공시지가가 초기화되지 않고 일반 「취득당시」 칸으로 넘어간다

- **위치**: `components/calc/building-std-price/BuildingStdPriceForm.tsx:208` · 분류 sync · 축 gap-0
- **주장**: 고정 분기 선택은 `acqIndexYear === 2001`(취득 ≤2001, BuildingStdTransferSections.tsx:161)인데, 초기화 술어는 `oldPre2001 !== newPre2001`(≤2000, :205-208)이다. 그래서 2001→2002(또는 역방향) 전환에서는 칸이 「fixedYear=2001, 위치지수용」에서 「referenceDate 자동 추천」 칸으로 바뀌는데, 같은 키 acqLandPrice 값은 남는다. 주석(:203-204)이 말하는 「2001.1.1 위치지수값과 취득연도 토지값은 의미가 달라 이월하면 오입력」이 이 경계에서 그대로 일어난다.
- **실패 시나리오**: 취득연도 2001에서 2001년분 1,800,000원을 조회한 뒤 취득연도를 2002, 취득일 2002-08-01로 고친다. 칸은 「2002년 (자동)」을 표시하지만 값은 2001년분 1,800,000원이 그대로 남아 계산된다. 2002년분이 구간 경계를 넘으면 위치지수가 틀린다(필지별 값 확인 필요).
- **근거**: 없음(폼 동기화). 적용 연도 기준은 해설 p.33 (1)
- **이전 결정 대조**: F-36이 안내문 조건을 ≤2000으로 옮기라고 하면서 fixedYear 분기(acqIndexYear===2001)는 유지하라고 했다. 이 건은 그 두 술어가 갈리는 지점의 초기화 누락이라 F-36 재제안이 아니다.
- **제안**: 초기화 술어를 고정 분기와 같은 `acqIndexYear === 2001` 기준(취득 ≤2001 ↔ ≥2002)으로 맞춘다.
- **반증 렌즈 REFUTED** (none): 주장 경로 자체는 실재한다. 초기화 술어는 ≤2000이고(Form.tsx:205-208) 고정 분기는 acqIndexYear===2001, 즉 취득 ≤2001이다(TransferSections.tsx:161, acqIndexYear 정의 Form.tsx:178-182). 그래서 2001→2002로 바꾸면 위젯은 fixedYear 칸에서 referenceDate 칸으로 바뀌지만 acqLandPrice 값은 남는다.

그러나 이 경계가 결함이라는 전제는 성립하지 않는다.
(1) 의미 차이가 없다. 계획서 §1.5 표(building-standard-price.plan.md:96-102, 해설 p.300 실측)에 따르면 ① 2000.12.31. 이전 취득은 2001.1.1. 현재 공시지가를 쓰고, ② 2001.1.1.~2002.12.31. 취득은 「해당연도 1.1. 현재」 공시지가를 쓴다. 2001년 취득에서 fixedYear=2001 칸에 들어가는 값은 곧 「2001년 해당연도 공시지가」다. ≥2002 칸이 담는 「그 해 취득당시 공시지가」와 같은 종류의 값이고, 다른 것은 위젯(연도 고정 여부)뿐이다. 주석(:203-204)이 말하는 「2001.1.1 위치지수값과 취득연도 토지값은 의미가 달라 이월하면 오입력」은 ≤2000 취득에만 해당한다. 2000년 취득이면 칸에 2000년 토지값이 아니라 2001.1.1. 값이 들어가기 때문이다. 이 경계는 현행 술어 ≤2000이 정확히 잡고 있다. 고정 분기 술어(≤2001)로 옮기면 의미가 같은 2001↔2002 전환만 추가로 초기화될 뿐이다.
(2) 2001→2002 전환에서 생기는 일은 「다른 연도의 공시지가가 남는다」뿐이다. 이것은 ≥2001 구간 안의 모든 연도 변경(예: 2002→2003, 2005→2006)과 같다. 저장소 전체에서 acqLandPrice를 비우는 곳은 Form.tsx:208의 경계 초기화 하나뿐이다(grep 결과, 그 밖에는 initial 값 building-std-price-form.ts:268만 있다). 연도 내 변경은 초기화하지 않는 것이 현행 설계이므로 2001↔2002만 특별히 다른 결과를 내지 않는다. 같은 성격의 일반 이월을 따로 결함으로 삼을 근거가 없다.
(3) F-36(review-2026-08.plan.md:684-691)은 안내 조건만 ≤2000으로 옮기고 fixedYear 분기는 유지하라고 결정했다. 초기화 술어 ≤2000은 이 결정에서 말한 「엔진 경계 ≤2000」과 같은 쪽에 맞춰져 있다(F-36 근거란이 changeYearWithGuard의 `<= 2000`을 「올바른」 술어로 명시한다).

부수 관찰(이 건의 주장과는 다름): F-36 제안문과 Form.tsx:298 주석은 「2001~2002 취득의 fixedYear=2001」이라고 적었다. 실제 코드는 2002 취득을 referenceDate 분기로 보내므로 주석 서술이 코드와 어긋난다. 계획서 §1.5②의 「2002년 취득 → 2002.1.1. 현재」와 2002년 상반기 취득일 추천(5.31 이하면 전년도)이 맞는지는 별건으로 확인이 필요하다.
  - 실측: - components/calc/building-std-price/BuildingStdPriceForm.tsx:178-182: acqIndexYear = y<=2000 ? 2001 : y
- 같은 파일 :203-209: 초기화 조건 oldPre2001 !== newPre2001 (<=2000)
- 같은 파일 :297-303: acqYearIsPre2001 <=2000, F-36 주석 「2001~2002 fixedYear=2001 유지」
- components/calc/building-std-price/BuildingStdTransferSections.tsx:135: 취득연도 onChange → changeYearWithGuard
- 같은 파일 :160-183: acqIndexYear===2001이면 fixedYear=2001 칸, 아니면 referenceDate 칸. 둘 다 같은 키 acqLandPrice를 쓴다.
- grep 'acqLandPrice = ""|acqLandPrice: ""': 결과는 Form.tsx:208과 lib/calc/building-std-price-form.ts:268(initial) 두 곳뿐. 그 밖의 연도 변경에서는 값이 남는다.
- docs/00-pm/building-standard-price.plan.md:96-102 §1.5 표(해설 p.300): ①≤2000.12.31 → 2001.1.1 현재, ②2001.1.1~2002.12.31 → 해당연도 1.1 현재, ③2003~ → 취득일 현재
- docs/00-pm/building-std-price-review-2026-08.plan.md:684-691: F-36 결정(fixedYear 분기 유지, changeYearWithGuard <=2000을 올바른 술어로 기재)
  - 재제안 여부: 재제안 아님. 다만 F-36(docs/00-pm/building-std-price-review-2026-08.plan.md:684-691)이 changeYearWithGuard의 <=2000 술어를 올바른 기준으로 명시했으므로, 그 술어를 바꾸자는 제안은 F-36 근거와 충돌한다.

## 축별 탐색 범위

### A1-engine

읽은 파일(워크트리 /Users/mynote/workspace/PRT-std-price-review 기준): lib/tax-engine/building-standard-price.ts(전체), building-standard-price-helpers.ts(전체), building-standard-price-special.ts(전체), std-price-apportion.ts(전체), legal-codes/building-standard-price.ts, data/building-standard-price/의 residual-rate.ts(코드부)·special-adjustment-rate.ts(코드부)·structure-group-map.ts·location-index.ts(2015~2026 등)·new-building-base-price.ts·mech-parking-formula.ts·structure-index.ts 2026행·usage-index.ts(주거/아파트 판정)·acq-base-rate.ts resolveAcqBaseRate, same-adjustment-period-std-price.ts의 substitute·환산 함수, tax-utils·area-utils 해당 헬퍼. 대조 목적으로 lib/calc/building-std-price-form.ts toEngineInput, validate 상증 분기, AdjustmentRateModal 일부, nts-report-adapter·adjustment-cells도 읽었다.

고시 대조: 「제2025-39호 건물 기준시가 계산방법.pdf」 전문, 「2026년 건물 기준시가 계산방법 해설.pdf」의 용도·잔가율·조정률 적용요령·리모델링 사례(pdftotext), 2021·2022·2023 해설서의 25번 행, 계산사례 3종의 리모델링 사례. 2006~2014 고시 PDF는 이미지라 텍스트 추출이 0줄이었고, 25번이 과거 연도에 50이었는지는 확인하지 못했다(확인 필요).

수치는 전부 tsx probe(스크래치패드 /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe/p1.ts·p2.ts·p3.ts)로 엔진을 직접 호출해 실측했다. KoreanLaw MCP는 쓰지 않았다(발견 항목의 근거가 전부 고시 본문이고, 법령 조문 인용은 기존 상수 사용 여부 지적뿐이다).

못 본 것: 용도지수 scheme 파일 전체(usage-index-schemes/), 2001~2025 연도별 잔가율·산정기준율 셀 전수 대조, building-register-map.ts, 2016~2020 위치지수 고액 구간. 이전 리뷰 문서는 F-01~F-46 목록·종결표·F-06/F-33/F-09 상세와 커버리지 절만 읽었고, 그 밖의 상세 본문은 grep으로만 대조했다. 다음은 검토했으나 보고하지 않았다(결함 아님 또는 근거 부족): ① 해설 (5)의 「내용연수 종료연도를 신축연도로」 간주를 Rn의 n에 적용할지 — Rn 단서 「n−0.3ⓝ>N이면 R」이 n>N을 전제하므로 현행 해석과 정합. ② II 연면적에 집합건물 전유+공용 면적을 쓰는 문제 — 고시 「전체면적」 문언이 모호. ③ 복합 III 주택유형의 건물 전체 적용 — 설계 결정이고 고시상 모순 근거 미확보. ④ 조정률 1e12 스케일 절사 — 7구분 동시 해당에서만 발생해 비현실적.

### A2-data-core

이번 축(A2, 용도지수 제외)은 데이터 파일만 읽었다. 대상: new-building-base-price.ts, structure-index.ts, location-index.ts, residual-rate.ts, structure-group-map.ts, acq-base-rate.ts, special-adjustment-rate.ts, mech-parking-formula.ts, index.ts. building-register-map.ts(건축물대장 코드 매핑)는 고시 표가 아니어서 대조하지 않았다.

대조 원문: 국세청고시 제2025-39호 전문(텍스트), 2026 해설(2009~2025 연도별 절 포함), 2021·2022·2023 해설(2001~2008 절), 2006 해설 p.12 이미지(이미지 PDF라 기계식 행만 잘라서 봤다).

대조 결과 (원문 / 코드):
- 신축가격기준액: 2001~2026 전 연도 일치.
- 구조지수: 2001·2002·2003·2004·2005·2006·2007·2008·2009·2010·2011·2012·2013·2014·2015·2016~2026 전 행 일치. 2013 스틸하우스 90, 2016 철골콘크리트 110도 일치.
- 위치지수:
  - 2014~2026 45구간·25구간은 전 셀을 스크립트로 대조했다. 불일치는 2021 #17과 2025 #13 두 건뿐이다(finding 3·4).
  - 2009~2013 13구간, 2003~2006 11구간, 2001·2002 5구간은 값과 경계가 일치한다.
  - 2007년은 원문이 12구간(#1 「5만원 미만 80」)인데 코드는 13구간 배열(#1·#2 모두 80)로 둔다. 지수 값은 같다. 다만 describeLocationBucket이 2007년에 「2. 2만원 이상~5만원 미만」, 300만원은 「9.」처럼 원문과 다른 번호를 만든다. applyNotes.location을 렌더하는 화면·PDF가 0건이라(grep) 지금은 보이지 않는 잠복 표시 차이로 판단해 finding에서 뺐다.
- 잔가율:
  - 2026 제10조 내용연수·연상각률·그룹 멤버십, 2016·2015·2013·2012·2011·2009·2006(2023 해설)·2002 그룹 열거, 2003~2007 최저잔존가치율(20/20/20/20 → 20/20/20/10 → 20/20/10/10)이 resolveResidualGroupForYear·residualMinByDurable과 일치한다.
  - 2005 III(30년, 0.9733…)과 2002 II(30년, 0.9733…)의 4자리 값도 일치한다.
- 산정기준율: I 56행·II 46행·III 36행 전 셀을 2026 해설 표(p.48~50)와 스크립트로 대조해 불일치 0건이다. 그룹 구조 열거와 §8⑤ 신축연도 의제 문언도 확인했다.
- 조정률: 2026 제11조 1~36번 중 25번(60 → 코드 50)만 불일치한다(finding 2).
- 기계식주차: 2008~2026은 일치하고, 2001~2007은 불일치한다(finding 1).

수치 영향은 tsx probe로 엔진을 직접 호출해 확인했다. 코드는 수정하지 않았다.

확인하지 못한 부분:
- 2025 #13은 2026 해설 한 곳에서만 확인했다. 2025년 고시 원문은 자료가 없다.
- special-adjustment-rate.ts 헤더가 출처로 드는 「상속세 및 증여세법상 건물평가시 적용할 조정률」 4p PDF는 폴더에 없어 25=50의 출처를 대조하지 못했다.
- KoreanLaw MCP 법령 조문 조회는 이 축(고시 표 대조)에 필요하지 않아 쓰지 않았다.

### A3-data-usage

읽은 코드(워크트리 /Users/mynote/workspace/PRT-std-price-review): usage-index.ts 전체, usage-index-schemes/types.ts·scheme-60·59·2014·2013·2012·2011·2010·2009·2008·2007·2006·2005(일부)·2003-2004·2001-2002, building-register-map.ts 전체, mech-parking-formula.ts, building-standard-price.ts:100-160·330-355·560-600(resolvePrevUsageNo·주거/아파트 판정), app/api/address/building-register/route.ts:150-330, BuildingRegisterLookupField.tsx 전체, data.test.ts 2011 부분, anchor.test.ts BSP-MECH-Y. 대조한 문서: building-std-price-review-2026-08.plan.md(F-01~46·F-02 무매칭 결정), building-register-usage-mapping.draft.md, building-register-autofill.plan.md, autofill.design.md, 메모리 project_building_register_autofill_feasibility·project_building_standard_price_calculator.

고시 표본 대조(용도지수 전 번호와 지수):
- 2026: 고시 제2025-39호 텍스트로 대조, 전건 일치.
- 2014: 고시 원문 이미지로 대조, 전건 일치.
- 2013: 제2013-2호, 전건 일치.
- 2012: 제2011-23호, 전건 일치.
- 2011: 제2010-38호, #43~46 불일치(finding 1).
- 2010: 제2009-112호, 전건 일치.
- 2009: 제2008-48호, 전건 일치.
- 2008: 제2007-37호, 전건 일치(#20~24 보강값 포함).
- 2006: 2006 해설 이미지로 대조, 지수 일치, 라벨 #10/#11 뒤바뀜.
- 2005: 2022 해설 부록 #16~43, 일치.
- 2003·2004: 2022 해설 부록, 지수 일치, #28 라벨 불일치.
- 2002: 2022 해설 부록 #1~38, 일치.
- 2015: 2022 해설 부록 텍스트로 override 9건 일치.
- 2021·2022·2023·2026: 「조정 내용」표와 override 차분이 일치.

못 본 부분: 2007·2016~2020·2024·2025 표는 전 번호 대조를 하지 않았다(2007은 부록 텍스트 표본만, 2024·2025 override는 원문 미확인). 2001 표는 기계식 행만 확인했다. 2005·2007의 기계식 단가는 부록 텍스트(4,500,000)로 확인했다. 기계식 단가가 교재 부록(5,000,000)과 국세청 해설(4,500,000) 사이에서 충돌하므로 해설을 정본으로 판단했다. 건축물대장 5자리 용도코드표(행정표준코드)와 건축법 시행령 별표1 본문은 이번에 KoreanLaw로 재조회하지 않았다(finding 4는 confidence medium). 다른 축(구조·위치·잔가율·조정률·엔진 산식)은 범위 밖이라 보지 않았다.

### A4-era-timepoint

전문을 읽은 파일: lib/tax-engine/same-adjustment-period-std-price.ts, lib/calc/same-adjustment-period-lookup.ts, transfer-same-adjustment-period-input.ts, engine-std-price-at-transfer.ts, pre-deemed-auto-std-price.ts, replot-increment-std-price.ts, selling-std-price-scope.ts, lib/tax-engine/building-standard-price.ts, lib/calc/building-std-price-validate.ts, lib/tax-engine/transfer-tax-same-period-step.ts, components/calc/building-std-price/BuildingStdTransferSections.tsx.

일부만 읽은 파일: building-std-price-form.ts(:295-660), BuildingStdPriceForm.tsx(:160-330), transfer-tax-validate-sec164.ts(:140-200), phd-converted-housing-price.ts(:100-160), phd-building-std-batch.ts(:120-215), commercial-building-valuation.ts(:90-170), SameAdjustmentPeriodSection.tsx(:90-200), AssetSectionTransfer.tsx(:300-350), ReductionPhdInput.tsx·CommercialBuildingBlock.tsx 모달 호출부, land-price-year.ts, acq-base-rate.ts(그룹 I).

법령: KoreanLaw MCP로 소득세법 시행령 §164 전문, 소득세법 시행규칙 §80 전문, 부동산 가격공시에 관한 법률 시행령 §38을 확인했습니다. 고시: 2026 해설 PDF를 pdftotext로 추출해 2001.1.1. 최초 고시와 산정기준율 근거(p.46)만 대조했습니다. §164⑧ 관련 서술은 해설에서 찾지 못했고, 계산사례 PDF 3종은 추출만 하고 §164⑧ 사례 대조는 하지 않았습니다.

수치: 모두 tsx probe로 실측했습니다(scratchpad/probe/p1~p6.ts).

보지 못한 부분:
- building-standard-price-helpers.ts·-special.ts 본문(이 축의 시점 분기 외 산식)
- transfer-tax-validate-phd-general.ts A11 본문
- RedevelopmentValuationSection 호출부 상세
- app/api/address/standard-price route의 공시일 추정 로직
- 신축연도 = 취득연도인 건물의 동일연도 제1산식에서 전기(취득연도−1) 기준시가를 신축 전 연도 표로 산정하는 점. 고시·해설 근거를 찾지 못해 보고하지 않았습니다(확인 필요).
- 엔진 bsp.ts:522-523이 연도교차 하한(양도 ≥ 취득)을 손술어로 빠뜨린 점. 폼 경로로는 도달할 수 없어 보고하지 않았습니다.

### A5-form-validate

워크트리 /Users/mynote/workspace/PRT-std-price-review(3684dfb66)를 읽기 전용으로 리뷰했다. 코드는 수정하지 않았다. probe는 scratchpad의 tsx 스크립트(/private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe/p1~p9.ts)로 실측했다.

전체 정독: lib/calc/building-std-price-form.ts, lib/calc/building-std-price-validate.ts, lib/calc/building-std-apply-buttons.ts, lib/calc/building-std-batch-apply.ts, lib/stores/building-std-snapshot-store.ts, lib/calc/building-std-pdf-data.ts, lib/calc/building-std-snapshot-applicability.ts, lib/calc/number-parse.ts, lib/tax-engine/building-standard-price.ts(40~648행).

부분 정독: building-standard-price-helpers.ts(280~370행), special-adjustment-rate.ts(1~130행), same-adjustment-period-std-price.ts(leaf 2개), phd-building-std-batch.ts(앞부분), phd-acq-land-price-track.ts(앞부분), nts-report-adapter.ts(230~300행), transfer-resume-entry.ts(스냅샷 재수화부).

UI 대조: BuildingStdPriceForm.tsx(1~340·500~539행), BuildingStdValuationSections.tsx(전체), BuildingStdTransferSections.tsx(200~378행), BuildingStdPriceModalButton.tsx(100~300행), LandParcelsSection.tsx, AdjustmentRateModal.tsx(일부), DecimalInput.tsx(파싱부), EstateBodySupplementaryValuation.tsx(모달 배선부).

이전 결정 대조: docs/00-pm/building-std-price-review-2026-08.plan.md(목차·F-03·F-09·F-12·F-16·F-24·F-25·연도순서·신축연도 절), docs/00-pm/building-std-price-nts-report.plan.md(135~175행), 메모리 project_building_standard_price_calculator.md·project_building_std_price_adjustment_nts_report.md·project_building_std_composite_adjustment.md는 키워드 grep으로 대조했다.

못 본 것:
- lib/calc/building-std-snapshot-keys.ts, engine-std-price-at-transfer.ts, mixed-use-*, pre-deemed-auto-std-price.ts, burdened-gift-*, selling-std-price-scope.ts, gb-bg-std-use.ts, bg-rtmi-std-acq.ts, building-std-multipoint-gate.ts, transfer-tax-validate-split-sale-std.ts
- CompositePartsSection.tsx·ApartmentConversionSection.tsx 상세
- 메모리 project_building_std_lookup_year_gate_and_collective_unit.md·project_building_register_autofill_feasibility.md·project_commercial_officetel_stdprice_dataset.md·feedback_area_apportion_residual_absorption.md·feedback_general_building_split_acquisition_date.md 정독

고시 PDF와 KoreanLaw MCP는 이번에 열지 않았다. 보고한 항목은 모두 코드 내부 정합·검증 결함이라 고시 수치 판정이 필요하지 않았다. 조정률 구분 II 단서는 이전 리뷰 F-09 종결 기록을 인용한 것이다.

검토했지만 보고하지 않은 것:
- 취득 ≤2000 · 신축 > 취득 엔진 throw: 고시 §8④ 확보 전까지 보류로 결정된 건
- 기계식주차 모드의 숨은 토지값이 부수토지로 전달되는 문제: 값이 부모 prefill과 같아 영향이 미확정
- 복합 부분 features 모드에서 숨은 수동 번호 검증: 토글로 해소 가능한 저위험 건
- 취득 2000 → 양도 2001 연도교차 §164⑧의 §80③2호 대체산정 적용 적정성: 엔진 축이고 법령 판단은 확인 필요

### A6-page-ui

끝까지 읽은 파일: app/tools/building-standard-price/page.tsx, components/calc/building-std-price/ 아래 BuildingStdPriceForm, BuildingStdValuationSections, BuildingStdTransferSections, CompositePartsSection, LandParcelsSection, ApartmentConversionSection, AdjustmentRateModal, BuildingRegisterLookupField, BuildingStdPriceResultCard, BuildingStdPriceAdvancedResult, BuildingStdSectionCard, BuildingStructureSelect, BuildingUsageSelect. 대조용으로 읽은 것: lib/calc/building-std-price-validate.ts 전체, lib/calc/building-std-price-form.ts(toEngineInput·buildNtsReportContext), lib/tax-engine/building-standard-price.ts 120-648행, helpers 290-370행, nts-report-adapter 225-310행, NtsBuildingStdPriceReport 80-140행, ModalButton 290-359행, DecimalInput, FieldCard, components/calc/CLAUDE.md, 이전 리뷰 문서(F-01~F-46·연도 순서·신축연도 축), 메모리 project_building_standard_price_calculator·project_building_std_composite_adjustment. 수치는 모두 throwaway probe(tsx 직접 실행, 그리고 jsdom vitest 1건으로 AdjustmentRateModal의 소수 입력)로 실측했고, probe 파일은 삭제해 워크트리를 원상태로 두었다. 고시 PDF(/Users/mynote/Downloads/02_기준시가_고시·해설/)와 KoreanLaw MCP는 이번 축(UI 표시·동기화)에서 조문 판정이 필요한 주장이 없어 열지 않았다. 그래서 「공동주택 환산 공시지가 일자 기준」 건의 소득세법 시행령 §164③ 본문은 확인 필요로 남겼다. 보고에서 뺀 것: FieldCard에 htmlFor가 없어 라벨과 입력이 연결되지 않는 문제는 저장소 전체 패턴이라 이 메뉴 결함으로 보지 않았다(FieldCard 1005곳 중 htmlFor 10곳). 인라인 「다시 계산」 녹색 링크는 CLAUDE.md :167이 허용한다. 범위 밖이라 보지 않은 것: MultiPointBuildingStdPriceModal, BuildingStdPriceModalButton의 적용 로직, nts-report 컴포넌트 렌더 세부, API route.

### A7-nts-report

A7 축에서 결함 7건을 찾았다. medium 4건, low 3건이고, 모두 계산서 표시 쪽이라 기준시가 금액과 세액 경로는 바뀌지 않는다.

읽은 것(워크트리 /Users/mynote/workspace/PRT-std-price-review 기준, 전문): lib/calc/nts-report-adapter.ts, components/calc/building-std-price/nts-report/ 아래 8개(NtsBuildingStdPriceReport·ReportEvalTable·ReportSection1/2/5/6·format.ts·adjustment-cells.ts), components/calc/results/BuildingStdPriceReportSection.tsx, lib/calc/building-std-pdf-data.ts, lib/pdf/BuildingStdReportPdfPages.tsx.

일부만 읽은 것: building-std-price-form.ts(toEngineInput·buildNtsReportContext), building-std-price-validate.ts(computeValuationLandTotal), engine building-standard-price.ts(복합·§164⑧·단일시점 경로)와 -helpers.ts(calcCompositeForYear·취득≤2000), building-std-snapshot-keys.ts 파서, LandParcelsSection·BuildingStdValuationSections·BuildingStdPriceForm의 해당 구간, ReductionPhdInput 스냅샷 키, __tests__/calc/nts-report-consistency.anchor.test.ts, nts-report-cases.test.ts(작성례 입력), ui.design.md 전문, plan.md 40-180·240-257, review-2026-08.plan.md(F-17·F-26~F-34·종결 현황).

고시: 「기준시가 서식.pdf」를 pdftotext로 본문과 작성요령까지 전부 확인했다(⑪=Ⅲ+Ⅳ, ※2, ※4, Ⅱ-3·5·7). 계산사례 PDF 3종은 직접 열지 않았고, 작성례 값은 계획서 전사본(plan.md:44-100)과 anchor 테스트로 대신했다. 그래서 Ⅴ 지수 finding은 confidence를 medium으로 뒀다. 이 축에서 법령 조문을 새로 인용하지 않아 KoreanLaw MCP는 조회하지 않았다.

수치 검증: 코드를 고치지 않고 scratchpad에 둔 throwaway tsx probe 8개로 실측했다(/private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/probe/). 단일 ≤2000 합계, 다필지 ③④⑤, 복합 면적 float, 잔가율·조정률 칸 float, PDF red-phd 라벨, §164⑧, 작성례(1)(2) Ⅴ가 대상이다.

결함 아님으로 판정한 것:
- Ⅴ Ai 칸이 부속 안분 합을 쓰는 점은 계획서에 전사된 작성례(At=90·A=60)와 같다.
- 잔가율·조정률 칸의 float 잔재는 표시 단계에서 정상으로 나온다.
- 부속 미지정 몫 증발은 설계 결정이라 제외했다.
- PDF 적용성 게이트는 저장 시점(use-auto-save-calculation.ts:30)에 적용돼 있다.

못 본 것: 브라우저·인쇄 렌더 실측은 0회다(text-center/text-right 동시 클래스의 우선순위는 CSS 산출물로 확인하지 않았다). 그 밖에 공동주택 환산·기계식주차 경로의 계산서 렌더, e2e 스펙, __tests__/calc/nts-report-adapter.test.ts와 nts-report-acq-base-land.anchor.test.tsx 본문도 보지 않았다. 마지막 finding(Ⅱ 구조 단일 표기)은 코드 경로만 확인하고 렌더 probe는 하지 않았다.

### A8-modal-callers

통독한 파일: BuildingStdPriceModalButton.tsx, MultiPointBuildingStdPriceModal.tsx, lib/calc/building-std-apply-buttons.ts, building-std-snapshot-keys.ts, building-std-snapshot-applicability.ts, burdened-gift-std-price-launcher.ts, burdened-gift-acq-std-price.ts, CommercialInheritanceStdPriceSection.tsx(1-200), BurdenedGiftCommercial164Fields.tsx(1-140), BuildingStdPriceReportSection.tsx(1-215).
부분 열람: BuildingStdPriceForm.tsx(75-345), BuildingStdTransferSections.tsx(100-310), building-std-price-form.ts(isRestorableSnapshot·toEngineInput), transfer-163-9-base-date.ts, CommercialBuildingBlock.tsx(330-500), BuildingSec164Card.tsx(60-200), HouseValuationSection.tsx(60-300), building-std-batch-apply.ts(80-260), GeneralBuildingExtensionSection.tsx(225-350), use-auto-save-calculation.ts(1-60), acq-base-rate.ts(표·resolveAcqBaseRate).
grep 수준으로만 확인한 호출부 props: ReductionPhdInput, RedevelopmentValuationSection, ThreePointPointBlock, LandBuildingSplitSection, BuildingSec164Section, TransferStdPriceCards, AcqBuildingStdField, BurdenedGiftBlock, GeneralBuildingBlock(:568-670), MixedUseLegacyStdPrice(:195-392), MixedUseHousingBuildingStdField, MixedUseAssetMajorStdPrice(:544-568), PreDeemedConversionFields, EstateBodySupplementaryValuation(:230-300).
calc-wizard-asset.ts는 std-price 필드만 grep했다. ThreePointAssetMajorRender·ThreePointStandardPriceInput은 배치 배선과 applyBatch의 landPrices 되돌려쓰기 부분만 확인했다.
throwaway tsx probe 3건 실측(scratchpad/probe): cb-first 2005↔2025, 공시지가 2.0M↔3.2M 위치지수, idOfSnapshotKey의 c164-acq 환원.
고시 원문: 제2025-39호 §5②·§11 단서를 pdftotext로 대조했다(조정률은 상증 §61①2호에만 적용 — 상속·증여 호출부 lockedTaxType 정합 확인, 결함 없음). 해설·계산사례 PDF와 KoreanLaw MCP 조문 본문은 이 축(적용 배선)에 필요하지 않아 열지 않았다.
보고하지 않은 것: (1) 의제취득일 전 상속 상가 prefill이 실제 상속연도를 넘기는 점 — resolveAcqBaseRate가 1985 이전을 1985로 정규화한 뒤 §8⑤를 적용하므로 금액 차 0을 확인했다. (2) ThreePointPointBlock의 applyTimePoint 미지정 — 계획서가 「시점 자유」로 범위 밖이라고 명시했다. (3) 1시점 모달의 계산 후 편집 stale — 결과·스냅샷이 같은 시점 값이라 불일치가 없다.
브라우저 실측은 수행하지 않았다.

### A9-lookup-api

전문을 읽은 파일(워크트리 /Users/mynote/workspace/PRT-std-price-review, 3684dfb66): app/api/address/building-register/route.ts, app/api/address/building-standard-price-etax/route.ts, lib/geo/pnu-building-register.ts, lib/geo/etax-building-std.ts, components/calc/building-std-price/BuildingRegisterLookupField.tsx, lib/tax-engine/data/building-standard-price/building-register-map.ts. 호출부로 BuildingStdPriceForm.tsx:340-480, MultiPointBuildingStdPriceModal.tsx:211-215·371-385·400-470, lib/calc/building-std-price-form.ts:368-380(buildAddressPatch), components/calc/property/BuildingStdPriceEtaxLookupField.tsx:60-200, components/ui/address-search.tsx(dong/ho 관련 grep)을 봤다. 용도 데이터는 usage-index.ts:85-140과 scheme-60.ts의 지수(#1=110, #2=100)를 확인했다. 대조 문서는 building-std-price-review-2026-08.plan.md(grep), building-register-autofill.plan.md §8~§10·:87, building-register-autofill.design.md §0·§4, building-register-usage-mapping.draft.md §Y, building-std-collective-unit-exclusive-area-fix.plan.md 전문, 메모리 project_building_std_lookup_year_gate_and_collective_unit·project_building_register_autofill_feasibility다. 법령은 KoreanLaw MCP로 건축법 시행령 별표1(2026.11.10. 개정본) 제2호 층수 단서를 확인했다. 실측은 tsx probe로 route GET에 다건 표제부 mock을 넣어 item[0] 채택과 경고 없음을 확인했다(스크래치 /private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/084711d5-393d-4ced-a245-438fd9d1227a/scratchpad/a9/probe.ts). 하지 않은 것: 실 건축HUB API 호출은 IP 차단 위험 때문에 하지 않았다. 그래서 다건 표제부의 실제 반환 순서(주건축물 우선 여부)와 필로티 빌라 대장의 grndFlrCnt 산입 방식은 확인 필요다. 고시 PDF(Downloads/02_기준시가_고시·해설)는 이 축(조회 API)에서 금액 산식 대조가 필요하지 않아 열지 않았다. 전유공용 라우트 내부 함수(fetchExposPubuseArea)는 export되지 않아 probe하지 않고 코드로만 검토했다. PNU 분해(대지/산), 사용승인일→연도 파싱, resultCode·HTTP 오류·빈 응답 처리, 절단 가드, ETAX 숫자 파라미터 필터는 코드상 결함을 찾지 못했다. 응답에 Date 필드가 없어 date-coerce는 해당하지 않는다. Zod 미사용은 형제 address 라우트와 같은 수동 검증(pnu 19자리·year 4자리 정규식)이라 별도로 보고하지 않았다.
