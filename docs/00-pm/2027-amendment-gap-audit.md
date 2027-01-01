# 2027년 이후 개정 세법 미반영 전수 감사 (2027-01-01)

기준: origin/master `fae33e611`. 코드 수정 없음. 에이전트 8개 영역 감사 → 영역별 반박 검증 → 완결성 비평.

- 직접 재확인한 것: 지방세법 §103의3⑩~⑫, 지특법 법률 제22178호의 제12955호 부칙 §2 연장. 나머지는 에이전트 판정이며 수정 착수 전에 원문·코드를 다시 확인한다.
- 영역이 겹치는 항목은 중복 행으로 남아 있다(행 수 ≠ 결함 수).
- 판정 `missed`는 검증 단계에서 새로 찾은 항목, `critic`은 비평 단계 항목이다.
- 「반영」, 영향 없는 「계산기범위밖」 항목은 싣지 않았다.

## 세액오류 — 고지 없음 (26행)

### income-stock-5 · 조세특례제한법 §91의26 국내시장복귀계좌
- 미반영 · 시행/적용 2026.1.1.~12.31. 양도분(2026.12.31. 종료, 2027.5 확정신고에 적용) · 확인
- 개정: 2025.12.23. 이전 보유 국외상장주식을 복귀계좌로 2026년에 양도하면 양도소득금액의 100/80/50%에 조정비율을 곱해 공제하며, 1년 내 인출하면 추징한다.
- 근거: 법령: MST 292935 §91의26 본문 조회. grep '91의26\|91조의26\|국내시장복귀' lib/components/app/hooks 0건(docs/00-pm/transfer-2027-amendment.impact.md:1163에만 언급)
- 검증: §91의26 원문: 2026.12.31까지 양도분만, 100/80/50% 소득공제. grep 0건. 법률 21549(2026.4.21) 규정이라 2027 개정은 아니고, 2026년 양도분(2027년 5월 확정신고)에만 해당하는 누락이다.
### income-stock-6 · 조세특례제한법 §91의27 환율변동위험회피(환헤지) 공제
- 미반영 · 시행/적용 2026년분(2026.12.31. 종료) · 확인
- 개정: 환헤지 상품 투자 시 국외주식 양도소득에서 공제(최대 500만원)하는 2026년 한정 특례.
- 근거: grep '91의27\|91조의27\|환율변동위험' lib/components/app/hooks 0건; docs/00-pm/transfer-2027-amendment.plan.md:75(연장 없이 종료)
- 검증: §91의27 원문: 2026.12.31까지 투자, 2026년 국외주식 양도소득에서 투자액의 5%(한도 500만원) 공제. grep 0건. 법률 21549 규정이라 2027 개정은 아니고 2026년 귀속분에만 해당한다.
### local-decrees-procedure-4 · 지방세법 시행령 §28의2 8호 가목·나목7)·라목
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: 8호 가목에서 주택건설사업이 빠지고 사후 요건이 3년 내 멸실만 남았으며(부칙으로 소급), 나목7) 공공기관 공익사업 주택건설과 라목 개발사업 사업시행자 조성·공급 주택이 신설됐다.
- 근거: 법령: MST 294127 §28의2 8호 및 부칙 §5. 코드: lib/tax-engine/acquisition-surcharge/acquired-house-exclusion.ts:22(선택지 8_ga, 8_na_1to4~6, 8_da만), :61-77·154(8_ga 사후요건에 7년 신축 포함)
- 검증: 영 §28의2 8호(가목 주택건설사업 제외, 나목7, 라목 신설)와 부칙 37060 §5①2호의 소급적용을 확인했다. acquired-house-exclusion.ts에 해당 선택지가 없다. 같은 8호의 신축주택 판매기한 5년에서 7년으로의 변경은 빠져 있어 missed에 추가했다.
### local-decrees-procedure-5 · 지방세법 시행령 §28의2 19호
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 공항소음 대책에 따른 매수청구로 취득하는 주택을 중과 제외에 신설했다.
- 근거: 법령: MST 294127 §28의2. 코드: acquired-house-exclusion.ts:22-23 선택지 목록에 19호 없음(종부세 쪽 comprehensive-exclusion-checklist.ts:244에는 공항 항목 있음)
- 검증: 영 §28의2 19호 신설과 부칙 §5②(2027년부터 적용)를 확인했다. 코드에 19호가 없다.
### local-decrees-procedure-7 · 지방세법 시행령 §101①2호 다목
- 미반영 · 시행/적용 2027-01-01 (부칙 §7) · 확인
- 개정: 건축물 시가표준액이 부속토지의 2% 이상 5% 미만이고 법인 소유·사업장 미사용인 경우 바닥면적을 제외한 부속토지를 별도합산에서 제외한다.
- 근거: 법령: MST 294127 §101 및 부칙 §7. 코드: lib/tax-engine/separate-aggregate-land.ts:207-240(허가·사용승인과 용도지역 배율만 판정, 2%·5% 시가표준액 비율 판정 없음), components/calc/property/Step2SeparateAggregate.tsx에 해당 안내 없음(grep)
- 검증: 영 §101①2호 다목 신설과 부칙 §7을 확인했다. separate-aggregate-land.ts에 시가표준액 비율 판정이 없고, property 엔진·UI grep에서도 나오지 않는다. 나목의 2% 판정이 없는 것은 개정 전부터의 공백이다.
### inh-gift-20 · 조세특례제한법 §30의8 (기업승계 주식 양도 특례), §19의2 (테스트베드 증여세 비과세), §121의28 (사업재편 증여 기한 연장)
- §30의8은 미반영(양도 영역), §19의2·§121의28은 계산기범위밖 · 시행/적용 2027-01-01 / 2028-01-01 · 정정
- 개정: 중소·중견 기업승계 양도 특례 신설(2028), 테스트베드운영법인 증여세 비과세(2027~2031), 사업재편 자산증여 특례 기한 2029년 연장입니다.
- 근거: 상속·증여 엔진에서 '30의8\|19의2\|재무구조' grep에 해당 구현이 없습니다. 법령: 조특법 MST 292935 §19의2·§121의28, 법률 제22152호 부칙 §1 2호.
- 검증: §19의2(증여세 비과세, 2027~2031)와 §121의28(2029.12.31. 연장)은 원문을 확인했고 법인 특례라 범위 밖이 맞습니다. 그러나 §30의8은 개인의 양도소득세 20% 감면(2028.1.1. 이후 양도)이고 앱에는 양도소득세 계산기가 있습니다. lib, components, app에 '30의8'·'기업승계' 구현이나 고지가 없으므로 계산기범위밖이 아니라 기능 미반영입니다(docs/00-pm/transfer-2027-amendment.impact.md:685도 저장소 0건). 양도 담당 항목으로 옮겨야 하며, 미적용이면 요건을 갖춘 납세자의 세액이 감면 없이 계산됩니다.
### cre-property-2 · 지방세법 시행령 (제37060호) §101①2호 다목
- 미반영 · 시행/적용 2027-01-01 이후 납세의무 성립분 (부칙 §7) · 확인
- 개정: 법인 소유이고 사업장으로 쓰지 않는 건축물의 시가표준액이 부속토지의 2% 이상 5% 미만이면, 바닥면적을 뺀 부속토지는 별도합산에서 제외(종합합산).
- 근거: 시행령 MST 294127 §101①2다 조회. lib/tax-engine/separate-aggregate-land.ts:207-520 판정에 건축물/토지 시가표준액 비율·법인 소유·사업장 사용 여부 입력이 없음. separate*·property 타입·Step2SeparateAggregate.tsx grep에서 해당 비율 로직 0건.
- 검증: 시행령 §101①2 다목(2~5%, 법인, 사업장 미사용)은 2027에 신설되었다. 2026.6.1 시행본에는 가·나목만 있었다. 재산세 코드에 법인·시가표준액 비율 판정이 없다(나목도 원래 없다).
### inh-gift-1 · 조세특례제한법 §30의6 (가업승계 증여세 과세특례)
- 미반영 · 시행/적용 2027-07-01 · 확인
- 개정: 2027.7.1. 이후 증여분부터 가업 요건이 상증법 §18의2①1호(부모 20년 이상 경영, 업종·전문기술 심사)로 바뀌고, 한도가 경영연수×20억(50년 이상 1,000억)이 됩니다. 사후관리는 10년으로 늘고 업종별 안분이 신설됩니다.
- 근거: lib/tax-engine/special-treatment-eras.ts FAMILY_BUSINESS_ERAS의 마지막 구간이 2024-01-01(10/20/30년 = 300/400/600억, 120억 초과 20%)이고 2027-07-01 구간이 없습니다. lib/tax-engine/gift-special-stream-by-type.ts:358-374는 영위 10년 이상이면 특례를 적용합니다. 실행 확인: familyBusinessLimit(familyBusinessEraAt('2027-07-15'), 15/25/35) = 300/400/600억. 증여 쪽에는 2027.7.1 차단·고지가 grep에서 나오지 않습니다(2027-07 매치는 상속 가업상속공제만). 법령: 조특법 MST 292831 §30의6, 법률 제22152호 부칙 §1 1호·§49.
- 검증: 조특법 MST 292831 efYd 20270701 §30의6 원문에서 20년 이상, 경영연수×20억(50년 이상 1,000억), 사후관리 10년(③), 업종 안분(⑦)을 확인했고 부칙 §1 1호·§49의 시행일도 같습니다. calcGiftTax probe(부 증여, 350억)에서 증여일 2027-07-15, 영위 15년이 특례 적용(한도 300억, 총세액 6,554,550,000)으로 2027-06-30과 같게 나옵니다. 25년도 특례가 적용됩니다. lib/tax-engine/special-treatment-eras.ts FAMILY_BUSINESS_ERAS에 2027-07-01 구간이 없고, gift 경로의 ⑧·⑫·화면에서 2027.7 게이트나 고지를 찾지 못했습니다. 같은 연혁표를 쓰는 상속 사전증여 특례 행의 영위기간별 한도 검사(lib/calc/special-treatment-era-rule.ts:210-216)도 종전 300/400/600억입니다.
### inh-gift-4 · 상속세 및 증여세법 §72의2③ (가업상속 납부유예 추징)
- 미반영 · 시행/적용 2027-07-01 · 확인
- 개정: 지분 감소 시 전액 징수 기간이 상속개시일부터 5년에서 10년(피상속인 경영 20년 이상 30년 미만이면 30에서 경영연수를 뺀 기간을 더함)으로 바뀝니다.
- 근거: lib/tax-engine/deductions/family-business-deferral-recapture.ts의 ratioOf가 코드 '03'에서 addYears(inheritanceStartDate, 5)를 넘으면 지분 감소 비율만 추징하며 시기 분기가 없습니다. 화면 components/calc/inheritance/besshi-buppyo-7/BesshiBuppyo7Calculator.tsx:51-59는 2027.7.1 게이트가 없고, app/calc/family-business-postmgmt/page.tsx:715-716에서 공제 차단과 무관하게 항상 렌더합니다. 법령: 상증법 efYd 20270701 §72의2③3호와 efYd 없는 현행(20270101) 본문 대조, 부칙 §17.
- 검증: efYd 20270701 §72의2③3호(10년, 경영 20~30년 가산)와 부칙 §17을 확인했습니다. probe에서 상속개시 2027-07-02, 위반 2034-01-01, 코드 03이 1000/5000 비율 추징으로 나옵니다(개정 규정은 10년 이내면 전액). lib/tax-engine/deductions/family-business-deferral-recapture.ts의 ratioOf는 5년 고정이고, BesshiBuppyo7Calculator에는 날짜 게이트가 없으며 page.tsx:715에서 항상 렌더됩니다. 실제로 문제가 되는 위반일은 2032년 7월 이후입니다.
### acquisition-m1 · 지방세특례제한법 §92의4 (및 §180 단서)
- 미반영 · 시행/적용 2027-07-01 · missed
- 개정: 성실신고확인서를 제출한 취득자에게 취득세 산출세액의 5%를 120만원(법인 150만원) 범위에서 공제하고, §180 중복배제의 예외에 포함한다. 2027.7.1. 이후 취득분부터다.
- 근거: 지특 MST 294285 §92의4·§180, 부칙 §1 2호·§14. grep '92의4\|성실신고확인' lib/components/app 취득세 경로 0건.
### national-decrees-19 · 조세특례제한법 시행령 (위임 대기) 법 §30의6·§30의7 가업승계 증여특례 개정 관련 시행령 (부칙 제22152호 §1 1호, §49)
- 미반영 · 시행/적용 2027-07-01 · 확인
- 개정: 2027.7.1. 이후 증여분부터 개정 특례가 적용되며, 후속 시행령은 아직 없다.
- 근거: lib/tax-engine/credits/special-tax-treatment.ts:196-205 (10·20·30년 → 300·400·600억 고정, 증여일 게이트 없음). 2027.7.1. 차단은 상속에만 있음(lib/calc/inheritance-required-inputs.ts:397-408). 조특법 부칙 MST 292935
- 검증: 조특법 §30의6(2027.7.1. 시행) 본문: 20년 이상 요건, 20~50년 경영연수×20억, 50년 이상 1,000억, 업종 안분(⑦). 부칙상 7.1. 전 증여는 종전. probe 실측(calcSpecialTreatmentStream, 부모 증여, 700억): 2027-06-30과 2027-07-01 결과가 동일하고, 영위 12년도 2027-07-01에 적격으로 300억 특례·46억원을 계산했다. 경고는 과세가액 한도 초과뿐이다. 60년은 600억 한도(개정 1,000억)이다. 증여 화면·검증에 2027.7.1. 안내나 차단이 없다(grep은 상속 쪽만 검색됨).
### nd-missed-3 · 조세특례제한법(법률 제22152호) 및 그 시행령 §30의6⑦ 가업승계 증여특례의 업종별 안분
- 미반영 · 시행/적용 2027-07-01 · missed
- 개정: 2개 이상 업종을 영위하면 업종별 매출액 비율 등으로 안분한 금액에만 특례를 적용한다. 안분 방법은 대통령령 대기다.
- 근거: MST 292831 §30의6⑦ 본문. lib/tax-engine/gift-special-stream-by-type.ts:372-414는 영위연수 한도만 적용하고 업종 입력이 없다
### joteuk-transfer-1 · 조세특례제한법(법률 제22152호) §30의6 (가업승계 증여세 과세특례)
- 미반영 · 시행/적용 2027-07-01 이후 증여 (부칙 §49 종전규정) · 확인
- 개정: 가업 경영기간 요건이 10년에서 20년 이상으로, 한도가 300·400·600억에서 '경영연수×20억(50년 이상 1,000억)'으로 바뀌었습니다. 업종 안분(⑦)이 신설되고 사후관리는 5년에서 10년이 됐습니다.
- 근거: lib/tax-engine/special-treatment-eras.ts:78-92(마지막 구간 2024-01-01, 2027.7.1. 구간 없음). lib/tax-engine/gift-special-stream-by-type.ts:372-380(영위 10년 미만만 배제). lib/calc/inheritance-required-inputs.ts:394-406의 2027.7.1. 차단은 상속 가업상속공제에만 있고 증여에는 없음. 법령: MST 292935 §30의6 ↔ MST 280409(efYd 20260101) 대조.
- 검증: MST 292935 §30의6(20년 이상, 경영연수×20억, 50년 이상 1천억, 10년 사후관리, ⑦ 업종 안분)과 부칙 §1 1호·§49를 확인했습니다. probe에서 2027-07-15 증여는 2024-01-01 구간이 잡혔고 한도는 12년 300억, 25년 400억이었습니다. gift-special-stream-by-type.ts는 영위기간 10년 미만만 배제합니다. 따라서 10~19년은 과소 과세이고, 25년은 새 한도(500억)보다 적게 적용됩니다. 2027.7.1. 차단은 상속에만 있습니다. 경영기간 힌트(special-treatment-era-rule.ts:482)도 10년 기준입니다.
### acquisition-2 · 지방세특례제한법 §36의3① 본문·1호 라목·②
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 생애최초 감면 대상이 '주택등'(준주택 중 오피스텔 포함)으로 확대됐고 60㎡·3억(수도권 6억) 이하 오피스텔은 300만원 한도다(산출세액은 §11①7호나목 세율).
- 근거: MST 294285 제36조의3① 본문·1호 라. 코드: acquisition-surcharge/first-home-reduction.ts:21-22 propertyType!=='housing' 이면 undefined(사유 안내 없음), Step5.tsx 생애최초 카드는 주택·개인만
- 검증: acquisition-surcharge/first-home-reduction.ts가 propertyType!=='housing'이면 undefined 반환. probe(2027, building, isFirstHome) 감면 0, warnings 빈 배열.
### acquisition-16 · 지방세법 §9⑦2호
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 사용할 수 없는 상속차량 말소등록 9개월 기한이 상속인뿐 아니라 피상속인이 외국에 주소를 둔 경우에도 적용된다.
- 근거: compare_old_new MST 294261 §9⑦. 코드: InheritedVehicleExemptField.tsx:48,55-56 '외국에 주소를 둔 상속인'만 묻고 acquisition-inherited-vehicle-exempt.ts:35,69 overseasHeir 기준
- 검증: InheritedVehicleExemptField.tsx와 inheritance-vehicle 판정이 '상속인' 외국주소만 받음. 지방세법 부칙 22177 §5에 §9⑦2호가 포함되어 2027 전 상속이라도 기한 미도래분에 적용됨(원 note의 미확인 해소).
### critic-2 · 2027년 휴장일 자료(2026년 공휴일 개정으로 노동절·제헌절 추가분 포함) — 상증법 §63①1가 평가  평가기준일이 매매 없는 날이면 그 전일 기준
- 미반영 · 시행/적용 2027.1.1 · critic
- 개정: 2027년 평일 휴장일(설 2.8·2.9, 5.3, 7.19 대체휴일 등)에는 평가기준일 앵커를 직전 거래일로 옮겨야 하는데 휴장일 자료가 2026년까지만 있다. 세법 조문 개정이 아니라 연도 자료 공백이다.
- 근거: lib/kiwoom/data/krx-holidays-2020-2026.ts:58 endYear 2026. lib/kiwoom/calendar.ts:90-112 resolveValuationAnchor는 이 자료+주말+연말만 본다. app/api/kiwoom/valuation-2month/route.ts:108 은 market-calendar 폴백 없이 호출한다(폴백 needsMarketCalendar는 app/api/kiwoom/transfer-1month/route.ts:149에만 있음). components/calc/stock-transfer/PostListingClosingPriceTable.tsx:67, app/api/kiwoom/daily-close/route.ts:54 도 같은 자료에 의존.
### acquisition-14 · 지방세법 시행령 §28의2 8호 라목·19호
- 미반영 · 시행/적용 2027.1.1 이후 납세의무 성립분 · 확인
- 개정: 개발사업 시행자의 멸실 목적 취득(8호 라목)과 공항소음 매수청구 주택 취득(19호)이 중과 배제에 신설됐다.
- 근거: MST 294127 제28조의2 8라·19 (MST 292159 2026.12.31 시행본에는 없음). 코드: acquired-house-exclusion.ts 선택지에 8호 라·19호 코드 없음
- 검증: ACQUIRED_HOUSE_EXCLUSION_CODES(22행 이하)에 8호 라목·19호 선택지가 없음.
### acquisition-1 · 지방세특례제한법 §36의3①1호 바목·②
- 미반영 · 시행/적용 2027.1.1 이후 납세의무 성립분(2028.12.31까지) · 확인
- 개정: 생애최초 감면 300만원 한도에 '40세 미만인 사람이 취득하는 주택등'(면적·가액 추가요건 없음, 12억 이하)이 추가됐다.
- 근거: 법령: MST 294285 제36조의3①1호 바. 코드: acquisition-first-home-era.ts:235 는 소형주택(가~다)·인구감소지역(라)만 300만원(smallHouseMet\|\|depopMet), 나이 입력 없음(grep '40세' 0건)
- 검증: 지특 §36의3(MST 294285)의 40세 미만 300만원은 원문과 일치. acquisition-first-home-era.ts의 한도 결정은 소형주택·인구감소만 보고 나이 입력이 없음. probe(2027-03-02, 비수도권 59㎡ 아파트 2.8억) 감면 2,000,000원, 나이 안내 없음.
### acquisition-11 · 지방세법 시행령 §28④
- 미반영 · 시행/적용 2027.1.1 이후 납세의무 성립분(수도권 공동주택은 부칙 §8 경과조치) · 확인
- 개정: 고급주택 기준: 시가표준액 9억→12억 초과, 수도권 외 단독 연면적 497㎡·대지 993㎡·공동주택 368㎡(복층 411㎡), 공용면적 산입 상한 신설, 엘리베이터·에스컬레이터·수영장 요건(2의2·3호) 삭제.
- 근거: MST 294127 제28조④·부칙 제37060호 §4·§8. 코드: components/calc/acquisition/Step1.tsx:222-234 가 331/662/245㎡·9억·엘리베이터·수영장 기준을 안내하고 '시행령은 아직 그대로'라고 표시. 엔진은 사용자 선택(isLuxuryProperty)을 그대로 믿음(acquisition-surcharge/luxury.ts)
- 검증: 지방령 §28④ 원문과 부칙 제37060호 §4·§8 확인. Step1.tsx 222~234는 9억·245㎡를 안내. 엔진은 사용자가 고른 luxury 플래그를 그대로 씀(probe: 10억 주택 + 플래그 → 11%).
### acquisition-19 · 지방세특례제한법 §74⑥(신설)
- 미반영 · 시행/적용 2027.1.1(부칙 §12) · 확인
- 개정: 재개발 시행자가 협의·수용·매도청구로 취득하는 부동산 감면 신설(2027년 100%, 2028년 75%, 2029년 50%; 2026.8.13 이후 관리처분 인가, 2년 내 미착공 추징).
- 근거: compare_old_new MST 294285 §74⑥. 코드: Step5UrbanRedevelopment.tsx:27-33·acquisition-urban-redev-reduction.ts 는 ④⑤ 호만(협의·수용 취득 경로 grep 0건)
- 검증: §74⑥ 원문 확인(2027 100%, 2028 75%, 2029 50%, 2년 착공 추징). acquisition-urban-redev-reduction.ts와 Step5UrbanRedevelopment.tsx에는 ④⑤만 있음. 협의·수용 취득을 developer_site로 계산하면 50%만 감면.
### acquisition-26 · 지방세법·지특법·농특세법 §6 문언·§8①5·§12③·§15①3·§20②·§20의2·§22③·§151·지특 §4②·§73 문언·§180·§92의4·농특세법 §4
- 미반영 · 시행/적용 2027.1.1~2027.7.1 · 정정
- 개정: 문언 정비, 장기대여차 세율(2029.7.1 적용), 합병 특례 사후관리 완화, 성실신고 확인·세액공제, 중복배제 예외 추가 등. 현행 취득세 계산값을 바꾸지 않는다.
- 근거: compare_old_new MST 294261/292823: §151①1(취득세분 지방교육세)·농특세의 취득세 연동 문언 변동 없음. 앱은 합병 특례 추징·장기대여차 세율을 계산하지 않음
- 검증: 묶음 전체를 '계산값 불변'으로 본 것은 틀림. 지특 §92의4(2027.7.1.)는 성실신고확인 시 취득세 5% 세액공제(120만, 법인 150만 범위)를 신설했고 앱에 없음. 지방세법 §15①3호 단서에는 적격 아닌 합병(§44②)의 3년 내 §44의3③ 사유 배제가 신설되었는데 corp_merger 경로에 추징·배제 안내가 없음. 나머지 문언 정비 조문은 영향없음.
### inh-gift-9 · 상속세 및 증여세법 §63③~⑥ (저평가 상장주식 PBR 80% 보충평가·최대주주 할증)
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 최대주주등의 상장주식 시가평가액이 순자산가치의 80%보다 낮으면 일정한 예외를 빼고 비상장 방식(§63①1호나목)으로 평가합니다. 최대주주 20% 할증은 이 평가액에도 적용합니다.
- 근거: lib/tax-engine/property-valuation/listed-stock.ts(:2, :275)는 전후 2개월 평균에 §63②3호·§63③만 적용합니다. 'grep 주가 ?누르기\|주가순자산'에 구현·고지가 없습니다. 법령: 상증법 efYd 20280101 §63④~⑥, 부칙 §9.
- 검증: §63④~⑥, §63③의 할증 대상 확대, 부칙 §9(2028.1.1.)를 compare_old_new로 확인했습니다. lib, components, app에 '주가순자산', '주가 누르기', '63조제4항' 구현이나 고지가 없습니다.
### inh-gift-10 · 상속세 및 증여세법 §35③ 단서 2호 (저평가 상장주식 특수관계인 거래)
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 법인세법상 시가로 거래했어도, 특수관계인 간에 §63④ 평가가 적용되는 상장주식을 양수·양도하면 저가양수·고가양도 증여 과세를 배제하지 않습니다.
- 근거: lib/tax-engine/bargain-transfer.ts:44·84의 '§35③ 과세제외' 플래그와 components/calc/deemed-gift/shared.tsx:380('법인세법 §52② 시가 해당·거래소 상장 시가거래 등')에 예외 분기·고지가 없습니다. 법령: 상증법 efYd 20280101 §35③, 부칙 §3.
- 검증: §35③ 단서 2호와 부칙 §3을 확인했습니다. components/calc/deemed-gift/shared.tsx의 '과세제외 거래 (§35③)' 토글에는 예외 안내가 없습니다.
### joteuk-transfer-2 · 조세특례제한법 §30의8 (기업승계 양도소득세 감면, 신설)
- 미반영 · 시행/적용 2028-01-01~2030-12-31 양도 · 확인
- 개정: 요건을 갖춘 승계 목적의 주식·사업용 자산 양도에 양도소득세 20%를 감면합니다(한도 경영연수×5천만원).
- 근거: lib·components·app 전체 grep에서 '30의8'·'기업승계' 감면 로직과 고지 없음. lib/tax-engine/data/amendment-2027-notice.ts의 고지 목록에도 없음. 법령: MST 292935 §30의8 ①②.
- 검증: §30의8①②(2028.1.1.~2030.12.31. 양도, 20% 감면, 경영연수×5천만원)와 부칙 §13을 확인했습니다. lib·components·app에 30의8 로직과 고지가 없고, probe(2028 사업용 자산)에서도 고지가 0건이었습니다. 영향 방향은 감면 누락에 따른 세액 과다입니다.
### income-stock-4 · 조세특례제한법(법률 제22152호, 2026.12.22) §30의8 (신설, §127·§128·§132·§133 연동)
- 미반영 · 시행/적용 2028.1.1.~2030.12.31. 양도분 · 정정
- 개정: 20년 이상 경영한 60세 이상 최대주주가 기업승계 목적으로 주식 또는 사업용 자산을 양도하면 양도소득세의 20%를 감면한다(한도 경영연수×5천만원).
- 근거: 법령: get_law_text MST 292831 efYd=20280101 §30의8 본문. grep '30의8\|30조의8' lib/components/app/hooks(legal-verification 제외) 0건
- 검증: §30의8 본문(20% 감면, 2028.1.1~2030.12.31, MST 292831)과 부칙 §13, lib/app/components/hooks grep 0건은 맞다. 그러나 '§133 연동'은 틀렸다. efYd 20280101 §133 원문에 30의8이 없고, 부칙 22152의 연동 조문은 §127④⑤·§128②~④·§132①4·②4뿐이다. 2027.1.1 현재 미시행이며 2028년 이후 양도일을 넣을 때만 영향이 있다.
### joteuk-transfer-6 · 조세특례제한법 §97의4① 후단 (비거주자 배제)
- 미반영 · 시행/적용 2029-01-01 이후 양도 (2028-12-31까지 비거주자는 종전, 부칙 §58) · 확인
- 개정: 장기임대 추가공제율 대상이 '거주자 또는 비거주자'에서 '거주자'로 좁아집니다.
- 근거: lib/tax-engine/transfer-reductions/rental-97-4.ts:16('비거주자 포함'), evaluateRental974에 거주자 여부·2029 분기 없음(nonResident·resident grep 0건). 법령: 법률 제22152호 부칙 §1·§58.
- 검증: §97의4① 현행 문언은 '거주자'이고 부칙 §1 3호(2029.1.1.)·§58을 확인했습니다. rental-97-4.ts:16은 '비거주자 포함'이며 transfer-reductions에 거주자 여부 게이트가 없습니다. probe의 2029년 97_4 고지에도 비거주자 배제는 언급되지 않습니다.

## 세액오류 — 고지는 있음 (44행)

### income-realestate-1 · 지방세특례제한법 (법률 제22178호, 2026.12.31) 법률 제12955호 부칙 §2 (§167의2① 개인지방소득세 감면 효력)
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 국세 감면액의 10%를 개인지방소득세에서 감면하는 §167의2의 효력이 2026.12.31에서 2029.12.31로 연장됐다.
- 근거: lib/tax-engine/transfer-local-income-tax.ts:58-66 localReducibleAmount가 2027년 이후 양도분은 OWN_LOCAL_RELIEF_TYPES만 남기고 §167의2 감면을 제거함. 고지 lib/tax-engine/data/amendment-2027-notice.ts:255-265와 transfer-local-income-tax.ts:125-126 산식 문구가 '2026.12.31 양도분까지'라고 안내. lib/tax-engine/legal-codes/transfer-amendment-2027.ts:49 주석도 유효기간 2026.12.31. 법령: law.go.kr 개정문(lsRvsDocInfoR lsiSeq=294285) '제2조 중 2026년 12월 31일을 2029년 12월 31일로 한다', get_law_text(mst=294285, 제167조의2) 본문 존치
- 검증: 법령: 지특법 법률 22178(2027.1.1. 시행)이 법률 12955호 부칙 §2의 2026.12.31.을 2029.12.31.로 바꾼다. 확인 경로는 law.go.kr 개정문 WebFetch 2회이며 옛 부칙 본문을 get_law_text로 대조하지는 않았다. 코드: transfer-local-income-tax.ts의 localReducibleAmount가 2027년 이후 양도에서 OWN_LOCAL_RELIEF_TYPES 밖의 감면을 지방소득세에서 빼지 않는다. 단건·다건·겸용·다필지·재개발 경로가 같은 함수를 호출한다. local-income-tax-relief-sunset anchor(수용 감면 2027.1.1.)가 통과해 현행 동작이 고정돼 있다. local_tax_reduction 고지 문구도 틀린 상태다.
### income-realestate-2 · 지방세법 (법률 제22177호, 2026.12.31) §103의3⑩⑪
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 다주택 중과 완화가 개인지방소득세에도 신설됐다(2027년 양도 +0.5%p/+1.0%p, 2028년 +1.0%p/+1.5%p).
- 근거: lib/tax-engine/data/local-surcharge-rate-history.ts:14-17 가산율이 2021-06-01(+2%/+3%)과 2018-04-01 두 단계뿐, 머리 주석은 '지방세법에 없다'. 사용처 lib/tax-engine/transfer-tax-rate-calc.ts:91, transfer-tax-mixed-use-rate-parts.ts:169. 고지 data/amendment-2027-notice.ts:115 '개인지방소득세에는 이 완화가 없어 종전 중과세율'. 법령: 지방세법 MST 294261
- 검증: 지방세법 MST 294261 §103의3⑪이 2027년 +0.5/+1.0%p, 2028년 +1.0/+1.5%p다. local-surcharge-rate-history.ts에는 완화 행이 없고 겸용 경로도 완화 없는 지방 가산율을 쓴다. probe 2027.6.1. 2주택 완화 대상, 과표 497,500,000에서 국세 197,935,000, 지방 27,256,000이 나왔다. 법대로면 19,793,500이다. 고지는 '지방소득세에는 완화가 없다'고 틀리게 말한다.
### income-realestate-3 · 지방세법 (법률 제22177호) 부칙 §10②
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 2026.5.10~12.31 양도분도 2027.1.1 이후 예정·확정신고하면 지방 가산율을 +0.5%p/+1%p로 적용한다.
- 근거: lib/tax-engine/data/local-surcharge-rate-history.ts:14-31에 2026-05-10 구간과 신고시점 분기가 없음. 국세 쪽은 lib/tax-engine/data/multi-house-surcharge-rate-history.ts:52-81에서 filedFrom2027로 반영. 법령: 지방세법 MST 294261 부칙
- 검증: 지방세법 부칙 §10②를 확인했다. probe 2026.6.1. 양도, filedFrom2027=yes에서 지방 27,256,000(법상 19,793,500)이 나왔다.
### income-realestate-5 · 소득세법 §103④
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 배우자 외의 사람과 공동소유하거나 분할 양도하는 장기거주주택은 초과 공제를 지분·분할 비율로 안분한다(방법은 대통령령).
- 근거: lib/tax-engine/long-residence-basic-deduction.ts:182-184 co_owner 사유로 250만원 적용, :179 청산금 수령분(settlement_part) 동일. get_law_text(mst=292829, 제103조)④
- 검증: §103④ 원문상 배우자 공동소유는 제외되고 안분 방법은 대통령령에 위임돼 있다. 코드는 co_owner와 co_owner_unknown 사유로 초과분을 적용하지 않고 고지한다.
### inh-gift-3 · 상속세 및 증여세법 §18의2⑩ (가업상속 사후관리 소득세 상당액 공제)
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 소득세법 §17⑤2호의 소득세도 상속세에서 공제하는 소득세 상당액에 포함합니다. 2027.1.1. 이후 상속세를 부과하는 경우부터이며 상속개시일과 관계없습니다.
- 근거: lib/calc/inheritance-required-inputs.ts:410-412 고지, app/calc/family-business-postmgmt/page.tsx:427-431 표시. 공제 칸은 종전 문언(양도소득세)만 받습니다. 법률 제22150호 부칙 §2①.
- 검증: 개정 ⑩(§17⑤2호 소득세 추가)과 부칙 §2①을 확인했습니다. 고지는 app/calc/family-business-postmgmt/page.tsx:427-431에 상시 표시되고, 공제 칸 라벨은 '양도소득세'입니다.
### cre-property-1 · 지방세법 (법률 제22177호) · 법률 제17769호 부칙 제2조 개정 §111의2 (§112·§113 1세대1주택 특례 관련), 부칙
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 1세대 1주택(공시 9억 이하) 재산세 특례세율의 적용기한이 2026년 성립분에서 2029.12.31까지로 연장됨.
- 근거: lib/tax-engine/legal-codes/property.ts:272 ONE_HOUSE_SPECIAL_LAST_YEAR=2026; lib/tax-engine/property-tax.ts:286-308(특례 실효 판정·'이후 연장 여부 확인 필요' 경고), 465-473(연도 밖이면 표준세율); lib/tax-engine/comprehensive-property-tax-lines.ts:76, lib/calc/comprehensive-prior-special-rate.ts 도 같은 술어 사용. 법령: 지방세법 MST 294261. 실측 probe(공시 5억, 1세대1주택, 도시지역): 2027-06-01 본세 570,000·총 1,104,000(2026은 본세 260,000·총 620,000).
- 검증: 지방세법 2027 §111의2, 부칙 17769 제2조(2029.12.31까지 성립분, 2026.12.31 개정)를 본문으로 확인했다. 코드는 ONE_HOUSE_SPECIAL_LAST_YEAR=2026이다. 실측: 5억 1세대1주택(도시지역분 포함) 2027 합계 1,104,000원, 2026은 620,000원. 감사 측 정답은 420,000원이며 경고문의 '연장 여부 확인 필요'는 이제 사실과 다르다. 2027 당해 종부세 영향은 12억~14억 기준 때문에 사실상 없고, 2028 직전연도(2027) 상당액과 세부담상한에는 영향이 남을 수 있다.
### cre-property-14 · 종합부동산세법 §8②·⑥, §9⑩
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 부득이한 사유의 비거주를 거주로 보는 특례(총 4회)와 거주기간 산입(합산 4년)이 신설됨. 지방 저가주택 의제는 신청 대상에서 빠짐.
- 근거: comprehensive-residence-outcomes.ts:10-50(비거주로 계산하고 거주 인정 시 세액을 함께 표시), comprehensive-period-credit.ts:52-70(산입 기간 미반영 고지). 종부세 시행령 최신 제36878호(2026.12.1 공포)에 위임 규정 없음.
- 검증: §8②(총 4회)와 §9⑩(합산 4년)을 본문으로 확인했다. 코드는 고지만 한다.
### national-decrees-14 · 소득세법 시행령 (위임 대기) 법 §103① 단서·④·⑤ 장기거주주택 기본공제 2,500만원
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: 1세대1주택·특수관계인 범위와 보유·거주기간 계산을 시행령에 위임했다.
- 근거: lib/tax-engine/long-residence-basic-deduction.ts:7,21 (요건을 모두 확인한 때만 적용), data/amendment-2027-notice.ts:152-190
- 검증: long-residence-basic-deduction.ts가 요건을 모두 확인한 경우에만 초과분을 빼고, 확인하지 못하면 사유를 고지한다(longResidenceNotices). 시행령 미공포에 따른 부분 반영이 맞다.
### national-decrees-15 · 소득세법 시행령 (위임 대기) 법 §104⑧ 다주택 중과 한시 완화 대상주택
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: 2027~2028년 완화 세율을 적용할 주택을 시행령에 위임했다(2026.5.10. 이후 양도분 소급 포함).
- 근거: lib/tax-engine/transfer-surcharge-relief.ts:2-4,109-113, components/calc/transfer/SurchargeReliefQuestion.tsx:123, amendment-2027-notice.ts:215-280. 대상 여부는 사용자가 답하고, 모르면 원칙 세율
- 검증: transfer-surcharge-relief.ts와 transfer-amendment-2027.ts에서 완화 답이 단건·겸용·다건·부수토지·2026 소급 경로에 전달된다. 시행령 대상은 사용자 답에 의존한다.
### national-decrees-17 · 조세특례제한법 시행령 (위임 대기) 수도권 밖 이주 수도권주택 양도세 감면 (조특법 22152호 신설)
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 대상 주택·지역을 시행령에 위임한 감면이 신설됐다.
- 근거: data/amendment-2027-notice.ts capital_area_relocation 블록('이 계산은 감면을 반영하지 않습니다'). 조특령 2026.12 개정은 타법개정뿐(MST 293949)
- 검증: capital_area_relocation 고지만 있고 감면 계산은 없다(2027~2028, 거주 요건 조건부).
### national-decrees-18 · 조세특례제한법 시행령 (위임 대기) 조정대상지역 매입임대아파트 특례 변경·신설 (조특법 §97의3 등)
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 대상 주택과 적용기간 예외를 시행령에 위임했다.
- 근거: data/amendment-2027-notice.ts purchased_rental_apartment 블록('이 계산은 종전 특례로 계산합니다'/'반영하지 않습니다')
- 검증: purchased_rental_apartment 고지만 있다. 고지는 f.longTermRentalRelief가 있을 때만 뜨고, 97_3은 종전 특례로 계산한다.
### national-decrees-21 · 상속세 및 증여세법 시행령 (위임 대기) 법 §18의2⑩ + 영 §15㉑ (소득세법 §17⑤2 의제배당 소득세 공제)
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 2027.1.1. 이후 부과분은 의제배당 소득세도 공제하며, 계산방법을 정하는 시행령 개정이 필요하다.
- 근거: lib/calc/inheritance-required-inputs.ts:412 (확인 필요: 공제 칸은 종전 문언 기준). 상증법 신구대조 MST 292827
- 검증: 상증법 부칙 22150호 §2①(2027.1.1. 이후 부과분) 확인. FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_NOTICE가 app/calc/family-business-postmgmt/page.tsx:430에 표시된다.
### nd-missed-1 · 조세특례제한법(법률 제22152호) 및 그 시행령 §97의12 공공주택 현물보상분양권
- 고지만 · 시행/적용 2027-01-01 · missed
- 개정: 현물보상으로 받은 공공주택 분양권을 일정한 1세대 요건을 갖추면 조합원입주권으로 보아 비과세·공제를 적용한다. 세부 요건은 하위법령 대기다.
- 근거: lib/tax-engine/legal-codes/transfer-amendment-2027.ts:47-48, lib/tax-engine/data/amendment-2027-notice.ts compensation_presale_right 고지(「일반 분양권으로 계산」). 조특령은 MST 293949(타법개정)까지 후속 개정 없음
### nd-missed-2 · 소득세법(법률 제22151호) 및 소득세법 시행령 §94①3호 후단·§17 발행법인의 자기주식 취득(의제배당)
- 고지만 · 시행/적용 2027-01-01 · missed
- 개정: 발행법인에 양도하는 주식은 원칙적으로 의제배당이며, 제외되는 거래만 양도소득이다. 제외 거래의 범위는 하위법령 대기다.
- 근거: lib/tax-engine/data/amendment-2027-notice.ts stockAmendment2027Notices의 treasury_stock(「양수인이 발행법인인지 묻지 않고 양도소득으로 계산」), legal-codes/transfer-amendment-2027.ts:37-38
### local-decrees-procedure-2 · 지방세법 법률 제17769호 부칙 §2(§111의2 유효기간, 2026.12.31. 개정)
- 고지만 · 시행/적용 2027-01-01 · 확인
- 개정: 1세대 1주택 재산세 특례세율의 유효기간이 2029.12.31.까지 납세의무 성립분으로 연장됐다.
- 근거: 법령: 지방세법 MST 294261 부칙 조회(제17769호 부칙 §2 <개정 2023.12.29, 2026.12.31>). 코드: lib/tax-engine/legal-codes/property.ts:272 ONE_HOUSE_SPECIAL_LAST_YEAR: 2026, lib/tax-engine/property-tax.ts:284-312(2027년분은 표준세율 적용과 「연장 여부 확인 필요」 경고)
- 검증: 부칙 제17769호 §2의 개정(2026.12.31)으로 적용기한이 2029.12.31인 것을 확인했다. 코드는 legal-codes/property.ts:272 ONE_HOUSE_SPECIAL_LAST_YEAR=2026이고, 소비처(property-tax.ts:468, comprehensive-prior-year.ts:147, comprehensive-prior-special-rate.ts:13)가 모두 이 상수를 쓴다.
### local-decrees-procedure-3 · 지방세법 시행령 §28의2 16호·18호
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: CR리츠 미분양 아파트(16호)와 인구감소지역 임대 등록용 주택(18호)의 중과 제외 취득기한이 2026.12.31.에서 2027.12.31.로 연장됐다.
- 근거: 법령: 지방세법 시행령 MST 294127(대통령령 37060) §28의2 본문·신구대조. 코드: lib/tax-engine/acquisition-surcharge/acquired-house-exclusion.ts:241-262(until 2026-12-31), :301(「2026.12.31.까지 취득분만 해당해 적용하지 않았습니다」)
- 검증: 영 §28의2 16호·18호가 2027.12.31까지인 것을 확인했다. acquired-house-exclusion.ts:241-257은 2026-12-31까지로 막고, legal-codes/acquisition-28-2-exclusion.ts의 기간 표도 2026.12.31이다. 적용 제외 경고는 표시된다.
### local-decrees-procedure-1 · 지방세법 §103의3⑪·⑫, 부칙 §10①②
- 고지만 · 시행/적용 2027-01-01 (2026.5.10. 이후 양도·2027년 신고분 포함) · 확인
- 개정: 다주택 중과 지방소득세 가산율을 2027년 양도 0.5%p(3주택 이상 1.0%p), 2028년 1.0%p(1.5%p)로 완화하고 2년 미만 비교과세를 신설했다. 2026.5.10.~12.31. 양도분을 2027.1.1. 이후 신고하는 경우에도 0.5%p(1.0%p)를 적용한다.
- 근거: 법령: 지방세법 MST 294261(법률 22177) §103의3⑩~⑫ 본문 조회(efYd 20270101), 부칙 §10. 코드: lib/tax-engine/data/local-surcharge-rate-history.ts:14-30(2021.6.1. 이후 0.2/0.3만 있음), lib/tax-engine/transfer-tax-rate-calc.ts:264-268(완화는 !isLocal에만), lib/tax-engine/data/amendment-2027-notice.ts:115-116,240(「개인지방소득세에는 이 완화가 없어 종전 중과세율로 계산」), lib/tax-engine/transfer-local-income-tax.ts:127(「개정은 소득세 세율만 바꿨다」)
- 검증: 지방세법 MST 294261 §103의3⑩~⑫와 부칙 제22177호 §10①②를 원문으로 확인했다. 완화 가산은 2027년 +0.5%p(3주택 1.0), 2028년 +1.0(1.5)이고, 2026.5.10~12.31 양도분을 2027.1.1. 이후 신고해도 0.5/1.0이 적용된다. 코드에는 지방세 완화가 없다: transfer-tax-rate-calc.ts:264-268의 `!isLocal && reliefHouse` 조건, local-surcharge-rate-history.ts:14-30, 겸용(mixed-use-rate-parts.ts:149-165)과 다건(aggregate-group-tax.ts:478)도 같다. amendment-2027-notice.ts:116은 '지방소득세에는 완화가 없다'고 사실과 반대로 안내한다. 대상 주택의 시행령 위임 여부는 별도 확인 대상이다.
### joteuk-transfer-5 · 조세특례제한법 §97의12 (공공주택 현물보상분양권, 신설)
- 고지만 · 시행/적용 2027-01-01 이후 양도 · 확인
- 개정: 현물보상 공공주택 분양권을 조합원입주권으로 보아 비과세, 대체주택 비과세, 표2 공제를 적용합니다.
- 근거: lib/tax-engine/data/amendment-2027-notice.ts:299-306(compensation_presale_right, '일반 분양권으로 계산합니다'). 계산 로직 없음. 법령: MST 292935 §97의12.
- 검증: §97의12①~③을 확인했습니다. 고지는 assetClass=presale_right일 때만 뜹니다. ② 대체주택 양도는 probe에서 고지가 0건입니다.
### joteuk-transfer-11 · 조세특례제한법 §71의2① 3호 (비수도권 그 외 지역 추가)
- 고지만 · 시행/적용 2027-01-01 이후 취득분 (부칙 §16) · 확인
- 개정: 수도권 밖의 인구감소(관심)지역이 아닌 지역 주택도 주택 수 제외 특례 대상에 추가됐습니다.
- 근거: lib/tax-engine/transfer-reductions/population-decline-71-2.ts:27,127-140(불성립 + 확인 필요 안내). 조특령 MST 293949에 3호 위임 규정 미개정.
- 검증: §71의2① 3호와 부칙 §16을 확인했습니다. 조특령 MST 293949(2026.12.31. 타법개정) §68의2에는 1·2호만 있습니다. population-decline-71-2.ts의 POP_DECLINE_OTHER_REGION_PENDING은 불성립+확인 필요로 처리합니다.
### joteuk-transfer-3 · 조세특례제한법 §71의3 (수도권 밖 이주자 수도권주택 감면, 신설)
- 고지만 · 시행/적용 2027-01-01~2028-12-31 양도 · 확인
- 개정: 60세 이상 1세대1주택 장기거주자의 지방 이주는 50%(2028년 30%), 지방주택 취득·이주는 25%(15%)를 한도 안에서 감면합니다.
- 근거: lib/tax-engine/data/amendment-2027-notice.ts:273-285(capital_area_relocation, '감면을 반영하지 않습니다'). 감면 유형(lib/tax-engine/transfer-reductions/metadata.ts)에 항목 없음. 법령: MST 292935 §71의3.
- 검증: §71의3 원문의 율·한도(5억·3억, 2억·1억)·5년 추징을 확인했고 계산은 없습니다. 고지 조건은 amendment-2027-notice.ts:268-281입니다. 추가 공백이 하나 있습니다. 이주용 주택을 먼저 취득해 isOneHouse=false가 되는 ②3호·①2호 단서 사안은 probe에서 고지가 0건이었습니다. 일시적 2주택으로 부분 비과세가 서면 고지는 뜹니다.
### acquisition-5 · 지방세특례제한법 §6①
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 자경농민 농지 취득세 경감이 2029.12.31까지 연장됐다.
- 근거: compare_old_new MST 294285. 코드: legal-codes/acquisition.ts:653 '2026-12-31', acquisition-self-cultivation-reduction.ts:279-281 '감면 기한 경과'; ReductionPossibilityPanel.tsx:95 는 이 경우 가능성 안내도 숨김
- 검증: acquisition-self-cultivation-reduction.ts의 일몰 분기가 2026-12-31 이후를 '감면 기한 경과'로 배제. 개정문상 2029.12.31.
### acquisition-6 · 지방세특례제한법 §6②
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 자경농민 농업용 시설 취득세 경감이 2029.12.31까지 연장됐다.
- 근거: compare_old_new. 코드: legal-codes/acquisition-agri.ts:43 AGRI_FACILITY_UNTIL='2026-12-31', acquisition-agri-reduction.ts:95 불성립 사유, Step5Farm.tsx:67-68,110
- 검증: acquisition-agri-reduction.ts의 outOfRange==='sunset' 분기가 2026년 12월 31일까지라고 안내. 개정문상 2029.
### acquisition-8 · 지방세특례제한법 §29①
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 국가유공자 등 대부금 취득 부동산 감면이 2029.12.31까지 연장됐다.
- 근거: compare_old_new. 코드: legal-codes/acquisition-veteran-calamity.ts:31 '2026-12-31', acquisition-veteran-calamity-era.ts:40 sunset, Step5VeteranLoan.tsx:46,71,81
- 검증: VETERAN_UNTIL 2026-12-31(legal-codes/acquisition-veteran-calamity.ts:31) 유지. 개정문상 2029.
### acquisition-9 · 지방세특례제한법 §33의3④⑥
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 지방 준공 후 미분양 아파트 25% 경감이 2027.12.31까지 연장되고 3년 내 매각·증여 추징(⑥)이 신설됐다.
- 근거: compare_old_new·부칙 §6. 코드: legal-codes/acquisition-regional-housing.ts:61 UNSOLD_UNTIL='2026-12-31', acquisition-regional-housing-era.ts:41, Step5UnsoldApt.tsx:23,36
- 검증: acquisition-regional-housing-era.ts resolveUnsoldAptRange가 UNSOLD_UNTIL(2026-12-31) 초과를 sunset 처리. 개정문상 2027.12.31 연장.
### acquisition-12 · 지방세법 시행령 §28의2 16호
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: CR리츠 지방 준공 후 미분양 아파트 중과 배제 취득기한이 2027.12.31로 연장됐다.
- 근거: MST 294127 제28조의2 16호. 코드: acquisition-surcharge/acquired-house-exclusion.ts:244 until '2026-12-31', :300-301 배제 미적용 경고
- 검증: acquired-house-exclusion.ts '16' until 2026-12-31. 초과 시 '까지 취득분만' 경고 후 중과 배제 미적용.
### acquisition-13 · 지방세법 시행령 §28의2 18호
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 인구감소지역 임대등록용 주택 중과 배제 취득기한이 2027.12.31로 연장됐다.
- 근거: MST 294127 제28조의2 18호. 코드: acquired-house-exclusion.ts:253-255 until '2026-12-31', 라벨 '(2026년)'
- 검증: acquired-house-exclusion.ts '18' until 2026-12-31, 라벨 '(2026년)'.
### acquisition-10 · 지방세특례제한법 §58의3①②⑦
- 미반영 · 시행/적용 2027.1.1(부칙 §9② 시행 전 창업은 종전) · 확인
- 개정: 창업(벤처)중소기업 감면: 창업 기한 2029.12.31, ①의 지역이 '과밀억제권역 외'에서 '수도권 외(수도권 인구감소지역 포함)'로 바뀌고 취득지도 같으며, 75% 경감에 인구감소지역 면제가 추가됐다.
- 근거: compare_old_new. 코드: legal-codes/acquisition-business.ts:61 SU_FOUNDED_UNTIL='2026-12-31', acquisition-startup-reduction.ts:58-59,68-72 과밀억제권역 기준, SU_RATE 0.75 단일
- 검증: acquisition-startup-reduction.ts의 founded==='sunset' 분기(2026.12.31.)와 과밀억제권역 밖 지역 질문이 그대로임.
### acquisition-4 · 지방세특례제한법 §36의4①②
- 미반영 · 시행/적용 2027.1.1(추징은 부칙 §7) · 확인
- 개정: 전세사기피해자 감면이 2029.12.31까지 연장되고 추징 규정이 신설됐다.
- 근거: compare_old_new MST 294285. 코드: legal-codes/acquisition.ts:601 JEONSE_FRAUD_UNTIL='2026-12-31', acquisition-fixed-deduction-reductions.ts:209 일몰 사유로 불성립, Step5BirthJeonse.tsx:90,96
- 검증: acquisition-fixed-deduction-reductions.ts 약 209행이 JEONSE_FRAUD_UNTIL(2026-12-31, legal-codes/acquisition.ts:601) 이후를 '일몰'로 미적용 안내. 개정법은 2029 연장이므로 안내 자체가 사실과 다름.
### income-stock-1 · 소득세법(법률 제22151호, 2026.12.22) §94①3 후단, §17②1의2
- 고지만 · 시행/적용 2027.1.1. 이후 자기주식 취득분 · 확인
- 개정: 법인의 자기주식 취득에 응한 주식 양도는 원칙적으로 의제배당이 되고, 증권시장 등에서의 취득처럼 의제배당에서 제외되는 거래만 양도소득이다.
- 근거: 법령: MST 292829 §17②1의2·§94①3 후단 본문 조회. lib/tax-engine/data/amendment-2027-notice.ts:364-368(treasury_stock 고지: 양수인이 발행법인인지 묻지 않고 양도소득 계산), lib/tax-engine/stock-transfer/stock-amendment-2027.ts:18-26
- 검증: 법률 22151 §17②1의2(가·나목 예외)·§94①3 후단 원문 확인. 부칙 §4①②는 '시행(2027.1.1) 이후 자기주식을 취득하는 경우'부터 적용한다. 국내 7개 taxCategory에만 treasury_stock 고지를 싣고 세액은 종전 계산(stock-amendment-2027.ts:18-40, amendment-2027-notice.ts:364-368). 2026-12-31/2027-01-01 route probe(__tests__/calc/amendment-2027-stock-transfer.anchor.test.tsx, 통과)에서 산출세액 79,500,000 동일, 고지만 추가됨. 단건·다종목·K-OTC·부담부 화면 확인. 양수인이 발행법인인지 묻는 입력은 없다.
### income-realestate-10 · 소득세법 §95② 표1·표2
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 주택·주택분 입주권의 장기보유특별공제가 거주기간 중심 장기거주 소득공제로 바뀐다(2028년 경과표, 2029년부터 거주기간만: 1주택 연 8% 최대 80%, 그 외 연 2% 최대 30%).
- 근거: lib/tax-engine/data/amendment-2027-notice.ts:309-323 '이 계산은 아직 종전 공제율'. lthd-table1-era.ts/lthd-table2-era.ts 및 lib/tax-engine 전체 grep에 2028·2029 표 없음. get_law_text(mst=292829, 제95조, efYd=20280101)
- 검증: §95② 2028·2029 표를 원문으로 확인했다. probe 2028·2029.6.1. 1주택의 공제액이 2027과 같은 384,000,000이고 long_residence_deduction 고지만 붙었다. 이 사례는 보유·거주가 모두 10년 이상이라 액수 차이는 없다. 거주기간이 짧으면 달라진다.
### income-realestate-11 · 소득세법 §95⑤
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 장기거주 소득공제액에 납세자별 연간·주택별 한도(2028년 각 20억원, 2029년부터 10억원, 공동·분할은 비율 안분)가 생긴다.
- 근거: data/amendment-2027-notice.ts:316-320 고지에 한도 문구만 있고 엔진에 한도 계산 없음(lib/tax-engine grep). get_law_text 제95조⑤
- 검증: §95⑤의 연간·주택별 한도(2028년 20억, 2029년부터 10억)를 확인했다. 엔진에 한도 로직이 없고 고지 문구만 있다.
### income-realestate-12 · 소득세법 §95⑥⑦⑧
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 부득이한 비거주기간·인구감소지역주택 동시보유기간의 거주 산입, 등록임대·어린이집 추가율, 재건축·리모델링 공사기간 50% 추가율이 신설됐다.
- 근거: lib/tax-engine·lib/calc에 해당 입력·산식 없음(grep). data/amendment-2027-notice.ts:309-323은 개편 총론만 고지하고 ⑥~⑧은 언급하지 않음. get_law_text 제95조⑥~⑧
- 검증: §95⑥⑦⑧ 원문을 확인했다. 계산 구현이 없고 고지는 표와 한도만 설명한다. 거주기간 가산 사유는 고지에 없다.
### income-realestate-13 · 소득세법 §104①8호·9호 (부칙 §23)
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 비사업용 토지의 가산율이 10%p에서 20%p로 오른다.
- 근거: lib/tax-engine/data/transfer-rate-seed.ts:126 non_business_land additionalRate 0.10 단일값(연도 분기 없음). 고지 data/amendment-2027-notice.ts:325-333
- 검증: transfer-rate-seed.ts의 non_business_land 가산율은 0.10이고 연도 분기가 없다. probe 2028.6.1. 비사업용 토지는 2027과 같은 세액 141,060,000에 고지가 붙었다. 지방세 비사업용 가산은 이번 개정에서 바뀌지 않았다.
### income-realestate-14 · 소득세법 §95④3호
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 비사업용 토지는 장기보유특별공제(소득공제) 대상에서 제외한다.
- 근거: data/amendment-2027-notice.ts:325-333 '이 계산은 아직 종전 공제'. lib/tax-engine/data/lthd-non-business-land-era.ts에 2028 배제 구간 없음(grep). get_law_text 제95조④
- 검증: §95④3호를 확인했다. probe 2028 비사업용 토지에 장특 180,000,000이 그대로 적용되고 고지가 붙었다.
### income-realestate-15 · 소득세법 §95⑪⑫ (부칙 §12)
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 2027.1.1 이후 주거 사용을 중단하거나 용도변경한 주택을 2028년 이후 양도하면 장기보유 공제의 보유기간 계산이 달라진다.
- 근거: data/amendment-2027-notice.ts:336-345 '아직 종전 방식'. get_law_text 제95조⑪⑫
- 검증: §95⑪⑫ 원문을 확인했다. usage_conversion 고지(2028년 이후, 용도변경 사실이 있을 때)가 '종전 방식으로 계산'한다고 밝힌다.
### income-realestate-16 · 소득세법 종전 §95⑤⑥ 폐지 (부칙 §11)
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 비주택에서 주택으로 전환한 1주택의 표1·표2 혼합 공제는 2027.12.31 양도분까지만 적용된다.
- 근거: data/amendment-2027-notice.ts:336-345 non_house_to_house 고지. 계산은 종전 방식 유지(transfer-amendment-2027.ts:144-149)
- 검증: 개정 §95에 종전 혼합 공제율 항이 없고 usage_conversion 고지가 2027.12.31.까지만 적용됨을 알린다. 계산은 종전 방식 그대로다.
### income-realestate-missed-1 · 지방세특례제한법(법률 22178) §167의7①
- 미반영 · 시행/적용 2028-01-01 · missed
- 개정: 조특법 §97의11 매입임대아파트를 2028년부터 양도하는 거주자의 개인지방소득세 가산율을 +1.0%p(3주택 등 +1.5%p)로 낮추는 특례가 신설됐다.
- 근거: get_law_text MST 294285 제167조의7(efYd 20280101). lib/app/components에서 '167의7' 검색 결과는 소득세법 시행령 §167의7(주식)뿐이고 지특법 조문은 없다. amendment-2027-notice.ts의 purchased_rental_apartment 고지는 조특법 특례만 말하고 지방소득세는 언급하지 않는다.
### national-decrees-16 · 소득세법 시행령 (위임 대기) 법 §95②~⑬ 장기거주 소득공제 (2028·2029)
- 고지만 · 시행/적용 2028-01-01 · 확인
- 개정: 거주기간 인정 사유, 임대·어린이집·공사기간 가산, 고가주택 계산을 시행령에 위임했다.
- 근거: 법 신구대조 MST 292829 §95. data/amendment-2027-notice.ts:314-322 ('이 계산은 아직 종전 공제율로 계산합니다')
- 검증: amendment-2027-notice.ts의 long_residence_deduction 고지가 2028 이후 양도에 「종전 공제율로 계산」이라고 안내한다. 2028 이후 날짜 입력 시 세액은 종전 규정이다.
### verify-local-missed-2 · 지방세특례제한법 §167의7 (신설)
- 미반영 · 시행/적용 2028-01-01 · missed
- 개정: 조특법 §97의11에 따른 조정대상지역 매입임대아파트 양도의 개인지방소득세 중과 가산율을 1%p(3주택 등은 1.5%p)로 완화한다.
- 근거: 법령: 지특법 MST 294285 §167의7(efYd=20280101). 코드: grep '167의7'에 지특법 조문 구현 없음. data/amendment-2027-notice.ts:285-300은 국세 §97의11 특례 미반영만 고지하고 지방세는 언급하지 않음
### joteuk-transfer-7 · 조세특례제한법 §97의4① (장기거주 소득공제 연동)
- 고지만 · 시행/적용 2028-01-01 이후 양도 · 확인
- 개정: 추가공제율을 개편된 §95② 장기거주 소득공제율에 더하도록 바뀝니다.
- 근거: lib/tax-engine/data/amendment-2027-notice.ts:309-322 부근(long_residence_deduction, '아직 종전 공제율로 계산합니다'). rental-97-4.ts에 2028 분기 없음. 법령: MST 292935 §97의4①.
- 검증: §97의4① 개정 문언(장기거주 소득공제액)과 부칙 §57을 확인했습니다. probe에서 long_residence_deduction 고지가 뜹니다.
### joteuk-transfer-8 · 조세특례제한법 §98의2① (지방 미분양주택)
- 고지만 · 시행/적용 2028-01-01 이후 양도 (부칙 §57) · 확인
- 개정: 장기보유특별공제 특칙이 개편 §95② 표2 공제율에 따른 장기거주 소득공제액으로 바뀝니다.
- 근거: lib/tax-engine/transfer-tax-lthd-982-step.ts:121(종전 표2 보유기간별 공제율 강제). amendment-2027-notice.ts의 long_residence_deduction 일반 고지만 있고 §98의2 전용 문구는 없음. 법령: MST 292935 §98의2①.
- 검증: §98의2① '장기거주 소득공제액 = 양도차익×§95② 표2'를 확인했습니다. 98의2 전용 계산 분기는 없고 일반 long_residence_deduction 고지에만 의존합니다(amendment-2027-notice.ts:309-323, 비중과·3년 이상 조건).
### joteuk-transfer-9 · 조세특례제한법 §98의3④·§98의5③·§98의6③
- 고지만 · 시행/적용 2028-01-01 이후 양도 (부칙 §57) · 확인
- 개정: 표1(§95② 단서면 표2) 특칙이 개편 장기거주 소득공제 기준으로 바뀝니다.
- 근거: lib/tax-engine/transfer-reductions/unsold-98-3.ts:12, unsold-98-5.ts:11, unsold-98-6.ts:13(종전 표1·표2, 2028 분기 없음). amendment-2027-notice.ts long_residence_deduction 일반 고지. 법령: MST 292935 §98의3④, 부칙.
- 검증: 부칙 §1 2호·§57에 §98의3·§98의5·§98의6이 2028 시행으로 열거돼 있습니다. 조문별 2028 분기는 없고 일반 고지만 있습니다. §98의3·5·6 본문 자체는 이번에 다시 조회하지 않았습니다.
### income-stock-3 · 소득세법 §104①9 (비사업용 토지 과다보유 법인 주식)
- 고지만 · 시행/적용 2028.1.1. 이후 양도분 · 확인
- 개정: 비사업용 토지 과다보유 법인 주식의 가산율이 10%p에서 20%p로 오른다.
- 근거: amendment-2027-notice.ts:381-385(종전 가산율로 계산한다는 고지), lib/tax-engine/stock-transfer/stock-rate-tables.ts:290-306(기본+10%p, NBL_HEAVY_CORP_CATEGORIES :301), stock-basic-progressive-era.ts에 2028 구간 없음. 법령: MST 292829
- 검증: efYd 20280101 §104①9는 §104①8 표(26~65%, 기본+20%p)를 따른다. 부칙 §1 1호·§23 확인. stock-rate-tables.ts:306-310은 날짜 구분 없이 +10%p. 2028-01-01 probe에서 non_business_land 고지만 나오고 세액 불변. 참고: 현행 지방세법(22177) §103의3① 9호 표는 여전히 1.6~5.5%이므로, 국세를 고칠 때 지방소득세를 '국세의 10%'로 두면 어긋날 수 있다.
### joteuk-transfer-4 · 조세특례제한법 §97의11 (조정대상지역 매입임대아파트, 신설)
- 고지만 · 시행/적용 감면(⑥) 2027-01-01~, 특례(①~⑤) 2028-01-01~ · 확인
- 개정: 2028년 중 양도는 중과 가산율 10·15%p와 §95② 공제를 적용하고 종전 §97의3 대상은 공제율 30%가 됩니다. 공공지원·공공매입 사업자에게 양도하면 2027년 25%, 2028년 15%를 감면합니다(한도 2억·1억).
- 근거: lib/tax-engine/data/amendment-2027-notice.ts:287-298(purchased_rental_apartment, '종전 특례로 계산합니다'). 조건이 f.longTermRentalRelief라 §97의3·§97의4를 고른 경우에만 뜸. lib/tax-engine/transfer-reductions/rental-97-3.ts에 30% 분기 없음. 법령: MST 292935 §97의11.
- 검증: §97의11①~⑩을 확인했습니다. 고지는 longTermRentalRelief(97_3·97_4)를 골랐을 때만 뜹니다(amendment-2027-notice.ts:283). 특례를 고르지 않은 2027년 주택 양도는 probe에서 고지가 0건이라 ⑥ 25% 감면이 조용히 빠집니다.

## 계산 불가·차단 (14행)

### joteuk-transfer-20 · 조세특례제한법 §69① 단서 (경영이양직불 3년 자경)
- 계산기범위밖 · 시행/적용 2027-01-01 · 확인
- 개정: 경영이양 직접지불 대상 3년 이상 자경 농지 양도 특례의 기한이 2027.12.31.까지 연장됐습니다.
- 근거: lib·components·app '경영이양' grep 0건. lib/tax-engine/self-farming-reduction.ts에 해당 경로 없음. 법령: MST 292935 §69.
- 검증: §69① 괄호의 2027.12.31. 3년 경영이양 특례를 확인했고, 해당 경로는 구현돼 있지 않습니다. 종전부터 없던 경로입니다.
### inh-gift-5 · 상속세 및 증여세법 §39③④ (자기주식 처분 이익)
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 법인이 자기주식을 처분해 얻는 이익에 증자에 따른 이익 규정을 준용합니다. 조 제목이 '증자 등'으로 바뀝니다.
- 근거: lib/tax-engine/gift-deemed/capital-increase*.ts와 components/calc/deemed-gift, lib/calc/gift-deemed*에서 '자기주식\|treasury' grep 결과는 발행주식총수 분모 설명뿐이며 자기주식 처분 유형·고지가 없습니다(lib/calc/gift-deemed-type-meta.ts). 법률 제22150호 부칙 §4(2027.1.1. 이후 처분분).
- 검증: §39③ 신설과 부칙 §4(2027.1.1. 이후 처분)를 확인했습니다. lib/tax-engine/gift-deemed, lib/calc/gift-deemed*, components/calc/deemed-gift의 '자기주식' 매치는 분모 설명뿐이며 처분 유형이나 고지가 없습니다. 오늘부터 시행 중인 항목입니다.
### inh-gift-6 · 상속세 및 증여세법 §39의2②③ (자기주식 취득 이익)
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 법인의 자기주식 취득으로 얻는 이익에 감자에 따른 이익 규정을 준용합니다.
- 근거: lib/tax-engine/gift-deemed/capital-decrease*.ts와 감자 입력 화면에 자기주식 취득 유형·고지가 없습니다(grep '자기주식\|treasury'). 법률 제22150호 부칙 §5(2027.1.1. 이후 취득분).
- 검증: §39의2② 신설과 부칙 §5를 확인했습니다. 감자 쪽에 자기주식 취득 유형이나 고지가 없습니다. 오늘부터 시행 중인 항목입니다.
### national-decrees-22 · 상속세 및 증여세법 시행령 (위임 대기) 법 §39③·④, §39의2②·③ 자기주식 처분·취득 증여이익
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 법인의 자기주식 처분·취득에도 증자·감자 이익 증여 규정을 준용하며, 계산방법은 시행령에 위임했다.
- 근거: lib/tax-engine/gift-deemed/capital-increase.ts·capital-decrease.ts에 자기주식 처리 없음(grep 'treasury\|자기주식' 0건). 상증법 신구대조 MST 292827
- 검증: §39③·§39의2②(자기주식 처분·취득, 2027.1.1. 이후, 부칙 §4·§5) 본문 확인. gift-deemed·lib/calc/gift-deemed*·components에서 자기주식/treasury 검색 0건이다. amendment-2027-notice의 treasury_stock은 양도소득(의제배당) 고지라 증여와 무관하다. §39③④의 계산방법은 시행령 위임이고 아직 개정이 없다(waitingOnDecree).
### local-decrees-procedure-11 · 지방세법 시행령 §11의5·§18의4·§20⑦·§11의6·§28의6②3
- 계산기범위밖 · 시행/적용 2027-01-01 · 미검증
- 개정: 재개발 체비지·보류지와 사업시행자 취득의 과세표준·취득시기, 신탁(유언대용·수익자연속) 취득 및 조정지역 증여중과 제외 규정이 신설·정비됐다.
- 근거: 법령: MST 294127 신구대조. 코드: lib/tax-engine/acquisition*.ts에 유언대용신탁·사업시행자 과세표준 산식 grep 결과 없음(§74 감면 경로만 있음)
- 검증: 코드 쪽은 grep에서 유언대용·수익자연속 신탁과 사업시행자 과세표준 산식이 없음을 확인했다. 영 §11의5·§18의4·§20⑦·§28의6 원문은 다시 읽지 않았다.
### joteuk-transfer-21 · 조세특례제한법 §69의2·§69의3·§69의4·§70·§70의2
- 계산기범위밖 · 시행/적용 2027-01-01 (§70의2② 문언은 2028-01-01) · 정정
- 개정: 축사·어업용 토지 등 감면 문언과 기한이 정비됐고, §70의2는 2029.12.31.까지 연장됐습니다.
- 근거: lib/tax-engine/aggregate-reduction-limits.ts:93-111(과거 감면 이력 유형만 있고 당해 감면 계산기는 없음). metadata.ts에 항목 없음. 법령: MST 292935 §69의3.
- 검증: §70과 §69의4는 2026.12.22. 개정 표시가 없어 이번 개정 대상이 아닙니다. 개정된 것은 §69의2·§69의3의 문언과 §70의2(2029.12.31., ②는 2028 시행)입니다. 감면 계산기가 없다는 판정은 유지됩니다.
### inh-gift-2 · 상속세 및 증여세법 §18의2, 별표 (가업상속공제)
- 차단 · 시행/적용 2027-07-01 · 확인
- 개정: 2027.7.1. 이후 상속분부터 가업 정의(20년 이상, 업종·전문기술 심사), 한도(경영연수×20억, 50년 이상 1,000억), 업종별 안분, 사후관리 10년, 고용 90% 등이 바뀝니다.
- 근거: lib/calc/inheritance-required-inputs.ts:394-409(FAMILY_BUSINESS_AMENDED_FROM='2027-07-01'), lib/calc/inheritance-validate.ts:158-159, lib/validators/inheritance-gift-required-refines.ts:231-233, components/calc/inheritance/Step4Deductions.tsx:139·444-449, app/calc/family-business-postmgmt/page.tsx:364·374·446-449. 법령: 상증법 MST 292827, 부칙 §1 1호·§2.
- 검증: 부칙 §1 1호·§2②와 compare_old_new의 §18의2 내용이 맞습니다. familyBusinessAmendedClaim이 직접입력액, 재산가액, 상세 객체를 모두 잡고, lib/calc/inheritance-validate.ts:157-159와 lib/validators/inheritance-gift-required-refines.ts:231-233에서 차단합니다. 연부연납의 상증령 §68③ 요건은 5년 기준의 별도 요건이라 이번 개정과 무관합니다. 별표 본문과 후속 시행령은 확인하지 못했습니다.
### national-decrees-20 · 상속세 및 증여세법 시행령 (위임 대기) 법 §18의2(①·⑤·⑪~⑯)·§72의2·§87 위임
- 차단 · 시행/적용 2027-07-01 · 확인
- 개정: 가업 업종·심사위원회·안분·사후관리·공시·과태료를 위임했으며 후속 시행령은 아직 없다.
- 근거: 상증령 MST 290845(2026.10.1)이 최신이고 2026.12 개정·시행예정본 없음. lib/calc/inheritance-required-inputs.ts:397-408, components/calc/inheritance/Step4Deductions.tsx:139
- 검증: FAMILY_BUSINESS_AMENDED_FROM=2027-07-01 차단이 inheritance-required-inputs.ts, inheritance-validate.ts:157, ⑫ refines:231, Step4Deductions:141, 사후관리 화면에 있다. §18의2 개정 본문도 대조했다(20년, 경영연수×20억, 50년 1,000억, 10년 사후관리).
### acquisition-23 · 지방세특례제한법 §7·§9·§11·§12·§14·§14의3·§19의2·§20①·§21·§29②③·§40의3·§41⑧·§42③·§44③·§45의2·§60③
- 계산기범위밖 · 시행/적용 2027.1.1 · 확인
- 개정: 농기계·어업·농업법인·복지·교육·의료·창업보육 등 다수 감면의 일몰이 2029년 등으로 연장됐다(일부 추징 신설).
- 근거: compare_old_new MST 294285. 코드: acquisition-reduction-names.ts 에 해당 감면 유형 없음
- 검증: 감면 유형 목록에 해당 조문 감면이 없음. 개별 연장 연도는 신구대조 표시분만 확인.
### acquisition-24 · 지방세법·시행령 §7⑧삭제·§7⑯·§10의5③3·시행령 §11의5·§18의4·§20⑦
- 계산기범위밖 · 시행/적용 2027.1.1 · 확인
- 개정: 개발사업·주택조합의 납세의무자 간주, 체비지·보류지 과표, 사업시행자 토지 취득시기가 재편됐다.
- 근거: MST 294261·294127. 코드: 개발사업 과표·취득시기 분기 없음(grep '체비지'는 §74 감면 파일에만)
- 검증: 감면·취득 유형 목록에 개발사업 관련 입력이 없음. 각 조문 원문은 재조회하지 않음.
### critic-1 · 국세청 건물 기준시가 계산방법 고시(연도별 행정규칙, 2027 적용분) 건물신축가격기준액·용도지수·구조지수·위치지수
- 차단 · 시행/적용 2027.1.1 · critic
- 개정: 2027.1.1 이후 적용분 고시의 연도별 값이 필요하다. 2027 고시의 발령 여부와 내용은 확인하지 못했다(MCP 행정규칙 검색에는 2026.1.1 발령분만 나옴).
- 근거: lib/calc/building-std-price-form.ts:322 MAX_YEAR=2026, :329-337 연도 선택 목록 2001~2026. lib/calc/building-std-price-validate.ts:108 builtYear>MAX_YEAR 거부, :149 및 :241/:267/:300 '지수 자료가 없습니다'. lib/tax-engine/data/building-standard-price/new-building-base-price.ts:36,41(2026: 860,000, 상한 2026)·usage-index.ts:66·location-index.ts:53,119·structure-index.ts:210·building-register-map.ts:35. 행정규칙 검색 id 2100000271502(발령 20260101).
### acquisition-25 · 지방세법·시행령 §7⑰·§9③ 단서·시행령 §11의6·§28의6②3
- 계산기범위밖 · 시행/적용 2027.1.1 이후 납세의무 성립분 · 확인
- 개정: 유언대용·수익자연속신탁 수익자 취득간주 신설(상속인이면 상속 취급, 증여중과 예외)과 개발사업 시행자의 신탁 취득 비과세 제외.
- 근거: MST 294261 §7⑰, 부칙 §4. 코드: 신탁 수익자 취득원인 없음; acquisition-object.ts:95-102 는 위탁자 반환(§9③2)만
- 검증: acquisition-object.ts의 비과세는 §9③2호 신탁종료 반환만 처리하며 유언대용신탁 분기 없음.
### acquisition-22 · 지방세특례제한법 §31의5·§31의6·§47의2·§47의5·§52의2·§53②·§57의2⑪⑫·§57의3·§57의4·§58·§62의3·§79의2·§80의2·§87
- 계산기범위밖 · 시행/적용 2027.1.1(§62의3⑤ 2027.3.16) · 확인
- 개정: 매도약정 70/50/15%, 대수선 용도변경 면제, ZEB·친환경주택 감면율, 국민신탁·농협 합병·협동조합 조직변경, 벤처집적시설 감면율, 사회적기업 등 신설, 국내복귀 50%, 신협·새마을금고 등 연장.
- 근거: compare_old_new MST 294285. 코드: acquisition-reduction-names.ts 감면 19종에 해당 없음, legal-codes/acquisition*.ts 에 해당 조문 상수 없음(§58은 §58의2·3만)
- 검증: ACQUISITION_REDUCTION_NAMES/타입 목록에 해당 감면 유형이 없음. 조문별 전수 코드 검색은 하지 않음.
### acquisition-21 · 지방세특례제한법 §66④·§64④⑤
- 계산기범위밖 · 시행/적용 2027.1.1(§64⑤ 2027.7.1) · 확인
- 개정: 전기자동차 취득세 공제 140만→2027년 90만, 2028~29년 70만; 친환경선박 세율경감→감면율(100/75/50%), 해상풍력선박 신설.
- 근거: compare_old_new. 코드: 차량·선박 감면 유형 없음(acquisition-reduction-names.ts 목록, grep '전기자동차' 0건)
- 검증: 취득세 코드에 전기차·수소차 감면 없음(grep 0건). 앱은 차량 취득세는 계산하므로 전기차는 감면 전 세액이 나오지만, 감면 부재는 개정 전부터임.

## 표시·문구 / 미상 (28행)

### income-realestate-22 · 소득세법 시행규칙 (재정경제부령 제22호, 2026.3.20) 별지 제84호서식·부표2 등
- 확인불가 · 시행/적용 2027-01-01 · 미검증
- 개정: 양도소득 과세표준 신고 및 납부계산서 계열 서식 개정분이 2027.1.1부터 시행된다.
- 근거: get_law_text(mst=284987, 부칙) 제1조1호. 별지 본문의 변경 내용은 대조하지 않음
- 검증: 시행규칙 MST 284987 부칙 제22호에서 별지 제84호서식의 2027.1.1. 시행은 확인했다. 서식 내용과 앱의 부동산 신고서 표는 대조하지 않았다. 국외전출세 표(ExitTaxBucketFilingTable.tsx)는 이미 2027 서식을 표방한다.
### inh-gift-8 · 상속세 및 증여세법 §63②4호 (해외시장 상장신청 법인 주식 평가)
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 비상장주식 중 해외의 증권시장 유사 시장에 상장신청을 한 법인의 주식은 대통령령 방법으로 평가합니다.
- 근거: lib/tax-engine/property-valuation/pre-ipo-listing-section-63-2.ts:6-7·40-42의 준비 유형이 1호(exchange_listing)와 2호(association_registration)뿐입니다. 해외상장 입력·고지는 grep('해외 ?상장')에서 상속·증여 평가 쪽에 없습니다. 법률 제22150호 부칙 §8.
- 검증: §63②4호와 부칙 §8을 확인했습니다. pre-ipo-listing-section-63-2.ts의 preparationType은 exchange_listing과 association_registration 두 가지뿐이고, 평가·입력 쪽에 해외상장 분기나 고지가 없습니다.
### inh-gift-13 · 상속세 및 증여세법 §45의3~§45의5, §5①6호 (주식등 보유비율·주주등 용어)
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: '주식보유비율'이 '주식등 보유비율'로, '주주'가 '주주등'으로 바뀌고 §5의 주식등 정의에 §45의3~§45의5가 추가됩니다.
- 근거: 화면·서식은 '주식보유비율'을 씁니다(components/calc/deemed-gift/specific-corp-form.tsx:329-397, lib/pdf/GiftBusinessOpportunityBesshiPdf.tsx:73-77, lib/pdf/GiftRelatedCorpBesshiPdf.tsx:148). 검증 manifest 일부는 새 문언(lib/legal-verification/manifest/additions-inheritance.ts:519·545)입니다.
- 검증: §5①6호와 §45의3~5의 '주식등 보유비율', '주주등' 개정을 compare_old_new로 확인했습니다. components와 lib/pdf에 '주식보유비율' 계열 표기가 남아 있고 계산에는 영향이 없습니다.
### inh-gift-14 · 상속세 및 증여세법 §46 5호 (비과세 생활비·교육비)
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: '피부양자의 생활비, 교육비'가 '피부양자의 생활비(교육비를 포함한다)'로 바뀌어 교육비가 피부양자 생활비 범위 안에 명시됩니다.
- 근거: lib/tax-engine/exemption-rules.ts:274-292의 '생활비·교육비·치료비' 항목은 요건에 피부양자를 적지 않습니다. 같은 파일의 이재구호 항목 설명은 '피부양자 생활비·교육비'이며, 검증 manifest additions-inheritance.ts:153은 새 문언입니다.
- 검증: §46 5호의 '피부양자의 생활비(교육비를 포함한다)'를 확인했습니다. exemption-rules.ts의 gift_living_cost 항목에는 피부양자 요건 문구가 없습니다. 계산은 입력액 그대로입니다.
### cre-property-3 · 지방세법 §7⑰, §107②5호 다목
- 미반영 · 시행/적용 2027-01-01 · 확인
- 개정: 유언대용신탁·수익자연속신탁의 수익자는 재산세 납세의무자로 보는 규정이 신설됨.
- 근거: lib/tax-engine/property-taxpayer.ts:12,136-150 신탁재산은 위탁자만 판정; components/calc/property/Step0.tsx:290 '위탁자가 납세의무자' 문구. 수익자 분기 grep 0건. 법령: 지방세법 MST 294261.
- 검증: 법 §7⑰, §107②5 다목과 부칙 §4를 확인했다. property-taxpayer.ts는 신탁 재산을 위탁자로만 판정한다.
### cre-property-4 · 지방세특례제한법 (법률 제22178호) §36의4③ (종전 ②)
- 부분 · 시행/적용 2027-01-01 · 확인
- 개정: 취득세 추징(②) 신설로 전세사기피해주택 재산세 경감이 ③항으로 이동함(경감률 50%·25%, 3년은 동일).
- 근거: 법령 MST 294285 §36의4 조회. 계산은 lib/tax-engine/property-jeonse-fraud-reduction.ts·property-tax.ts:620 에 반영. 인용은 여전히 §36의4②: lib/tax-engine/legal-codes/property.ts:26, components/calc/property/Step0JeonseFraud.tsx:25,30,32, components/calc/results/PropertyJeonseFraudRows.tsx:27, components/calc/property/request-body.ts:193-195, lib/validators/property-input.ts:406, lib/legal-verification/manifest/additions-local.ts:691-693.
- 검증: 2027 지특법 §36의4③이 재산세 경감이고 ②는 취득세 추징 신설이다. 코드 상수는 §36의4②다. 2026 귀속분은 ②가 맞으므로 인용은 연도별로 갈라야 한다.
### refute-cp-m1 · 지방세법 시행령 §101①1, §102①1
- 미반영 · 시행/적용 2027-01-01 · missed
- 개정: 통합특별시 설치에 맞춰 공장용 건축물 부속토지의 지역 구분 문언이 '읍·면 지역 외' 방식으로 바뀌었다.
- 근거: components/calc/property/Step2Separated.tsx:46 선택지가 '그 밖의 특별시·광역시·특별자치시·특별자치도·시지역'으로 열거한다(통합특별시 없음). 지방세법 2027 신구대조의 공장 문언 변경.
### acquisition-m2 · 지방세법 §15①3호 단서
- 미반영 · 시행/적용 2027-01-01 · missed
- 개정: 법인세법 §44② 합병(적격 간주 제외)을 한 법인에 합병등기일부터 3년 이내 §44의3③ 각 호 사유가 생기면 합병 세율특례를 배제하는 단서를 신설했다.
- 근거: 지방세법 MST 294261 §15①3호 원문, 부칙 22177 §7. grep '합병등기\|44조의3' 취득세 코드 0건. acquisition-tax-rate-special.ts corp_merger는 적격합병만 안내.
### national-decrees-11 · 종합부동산세법 시행령 (위임 대기) 법 §8②·⑦, §9⑩, §10의2 위임 (거주 판정, 부득이한 사유, 거주 간주 4회, 거주기간 산입)
- 부분 · 시행/적용 2027-01-01 · 정정
- 개정: 거주 기준 공제로 바뀌었으나 판정 기준과 사유를 정하는 시행령이 아직 없다.
- 근거: 법 신구대조 MST 292835. lib/tax-engine/comprehensive-residence-outcomes.ts:10-20,44-55 (부득이한 사유는 비거주로 계산하고 인정 시 세액 병기), comprehensive-period-credit.ts:66, comprehensive-amendment-2027-notice.ts:28-30
- 검증: comprehensive-amendment-2027-notice.ts의 문구는 「입력한 거주 여부와 공시가격으로 계산했습니다 — 확인 필요」이다. 개정 전 계산에 안내만 붙인 것이 아니라 개정 법률 구조로 계산하고 시행령 기준만 미정이다.
### national-decrees-23 · 상속세 및 증여세법 시행령 (위임 대기) 법 §63②4 해외시장 상장신청 법인 주식 평가
- 미반영(시행령 대기) · 시행/적용 2027-01-01 · 정정
- 개정: 대상 해외시장과 기간을 시행령에 위임했다.
- 근거: lib·components에서 '해외상장\|상장신청' grep 결과는 국내 기업공개 준비 평가(PreIpoListingToggle.tsx)뿐
- 검증: §63②4호는 확인되고 unlisted-orchestrator는 국내 상장신청(§63②2호)만 계산한다. 다만 대상 해외시장과 기간을 대통령령에 위임했고 상증령(MST 290845)에 후속 개정이 없으므로 시행령 대기 항목이다.
### local-decrees-procedure-12 · 지방세특례제한법 시행령 §3①3호·⑨
- 부분 · 시행/적용 2027-01-01 (납세의무 성립분) · 확인
- 개정: 자경농민·귀농인의 농업 외 소득 기준이 직불법 시행령 준용(3,700만 원)에서 농림축산식품부장관 고시 금액으로 바뀌었다.
- 근거: 법령: MST 294289(대통령령 37058) 신구대조·부칙. 코드: lib/tax-engine/acquisition-self-cultivation-reduction.ts:143-146(「삭제되어 확인 필요」), acquisition-agri-reduction.ts:272(「영 §3⑧⑨ 3,700만원」), Step5Farm.tsx:262 사용자 선언
- 검증: 지특령 §3①3호·⑨의 장관 고시금액 전환을 확인했다. acquisition-self-cultivation-reduction.ts:148의 경고(3,700만원 조항 삭제, 기준 확인 필요)와 acquisition-agri-reduction.ts:272의 '3,700만원' 문구는 2027년 기준으로 낡았다. 판정은 사용자 선언이라 산식은 영향이 없다.
### local-decrees-procedure-6 · 지방세법 시행령 §28④ (+ 시행규칙 §6의2)
- 미반영 · 시행/적용 2027-01-01 (납세의무 성립분, 종전 허가·계약 경과조치 부칙 §8) · 확인
- 개정: 고급주택 기준이 수도권·비수도권으로 나뉘고(단독 331/497㎡, 대지 662/993㎡, 공동 245·274/368·411㎡) 시가표준액 기준이 9억 원에서 12억 원으로 올랐으며 엘리베이터·에스컬레이터·수영장 요건이 삭제됐다.
- 근거: 법령: MST 294127 §28④ 본문·부칙 §4·§8, 시행규칙 MST 294295. 코드: components/calc/acquisition/Step1.tsx:222-234(331/662/245㎡, 9억 원, 「시행령 §28④는 아직 그대로」)
- 검증: 영 §28④의 고급주택 기준 개정(수도권·비수도권 면적 구분, 1·2·4호 시가표준액 12억, 2의2·3호 삭제)과 부칙 §4·§8을 확인했다. Step1.tsx:222-234 도움말은 9억·331/662/245㎡의 종전 기준이고 '§28④는 아직 그대로'라고 적는다. 중과 여부는 사용자 토글이므로 이 문구를 따르면 잘못 체크해 과다 중과될 수 있다. 시행규칙 §6의2는 확인하지 않았다.
### verify-local-missed-1 · 지방세법 시행령 §28의2 8호 단서(신축주택 판매기한)
- 미반영 · 시행/적용 2027-01-01 (소급 적용) · missed
- 개정: 주택 멸실 목적 취득의 중과 제외에서 신축주택 판매기한이 5년에서 7년으로 늘었다. 부칙 37060 §5①1호에 따라 2021.4.27.~2026.12.31. 취득분에도 소급 적용된다.
- 근거: 법령: efYd=20261001 MST 290815는 '5년', MST 294127(대통령령 37060)은 '7년', 부칙 §5①1호. 코드: lib/tax-engine/acquisition-surcharge/acquired-house-exclusion.ts:63,69의 추징 안내가 여전히 '5년'
### inh-gift-18 · 상속세 및 증여세법 §4의2⑨, §60①, §65②, §19③(법률 제22164호)
- 미반영(2028.3.1. 문구, 계산 무관) · 시행/적용 2027-01-01 / 2028-01-01 / 2028-03-01 · 정정
- 개정: 가산금 문구 삭제(2027), 시가 원칙의 §63④ 제외(2028), 가상자산 평가 조문 문구 정비(2027), 배우자 분할 부득이사유의 '심판청구'를 '결정청구'로 변경(2028.3.1)합니다.
- 근거: 계산식에 영향이 없는 문구 개정입니다. 가상자산 평가 로직은 lib/tax-engine/property-valuation-financial.ts:129 이하에 있습니다. §60①의 §63④ 제외는 inh-gift-9 구현에 포함할 사항입니다.
- 검증: 계산식 영향이 없다는 점은 맞습니다. 다만 법률 제22164호(2028.3.1.)가 §19③의 '심판청구'를 '결정청구'로 바꾸는데, components/calc/results/inheritance/InheritancePostMgmtNotices.tsx:68-69는 '소송·심판청구'라고 표시하므로 '반영'으로 둘 수 없습니다. 2028.3.1. 전까지는 현재 문구가 맞습니다.
### income-realestate-21 · 소득세법 (법률 제21901호 타법개정) §88 9호·§89①4·②·§95②
- 미반영 · 시행/적용 2027-09-09 · 확인
- 개정: 「빈집 및 소규모주택 정비에 관한 특례법」 제명이 「소규모주택정비에 관한 특례법」으로 바뀐다.
- 근거: lib/legal-verification/manifest/additions-common.ts:532,555, lib/legal-verification/citation-parser.ts:94에 구 제명. 지특법 타법개정도 같은 날(부칙 제21901호)
- 검증: 법률 21901은 공포 1년 뒤(2027.9) 시행이라 오늘(2027.1.1.) 기준으로는 아직 시행 전이다. 옛 법령명은 증거에 든 2곳 외에도 AptDeadlineExtensionFields.tsx, RedevelopmentBlockOptions.ts, SeparateAggregateDemolishedFacts.tsx, Step5VacantHouse.tsx, OtherLandDemolishedFactsField.tsx, nbl-confirm-notices.ts, acquisition-rural-vacant-reduction.ts, legal-codes 등에 있다. 세액 영향은 없다.
### acquisition-3 · 지방세특례제한법 §36의3③1·2·7·8호
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: 무주택 간주 사유가 바뀌었다. 상속지분·농어촌주택 처분 기한 6개월, 2027년 전 취득 오피스텔 보유·처분, 전용 40㎡·시가표준 2억(수도권 4억) 이하 비아파트 처분(6개월 이내)이 추가됐다.
- 근거: MST 294285 제36조의3③. 코드: components/calc/acquisition/Step5.tsx:130-137 도움말이 '3개월 이내' 처분 등 종전 문언(7·8호 없음)
- 검증: Step5.tsx 125~140 도움말이 '취득일부터 3개월 이내 처분'으로 표기(개정 6개월). 2027 전 취득 오피스텔·40㎡ 비아파트 간주 항목도 없음.
### acquisition-7 · 지방세특례제한법 시행령 §3①3호·⑨
- 고지만 · 시행/적용 2027.1.1 · 확인
- 개정: 자경농민의 농업 외 종합소득 기준이 직불법 §9③1호에 따라 농식품부장관이 고시하는 금액으로 바뀌었다.
- 근거: MST 294289 제3조①3. 코드: acquisition-self-cultivation-reduction.ts:144-145 는 3,700만원 참조 조항 삭제 후 '확인 필요' 경고만
- 검증: 지특령 MST 294289 §3①3호·⑨ 신구대조로 '농식품부장관 고시 금액' 확인. 코드 경고는 '삭제되어 기준 확인 필요'로 남아 있음. 고시 금액 자체는 미조회.
### acquisition-18 · 지방세특례제한법 §31②·§31의3②
- 미반영 · 시행/적용 2027.1.1 · 확인
- 개정: '실제 입주한 사실 없음' 요건에서 대통령령 임대주택의 건축주 임차인 입주는 제외한다(일몰 2027.12.31은 유지).
- 근거: MST 294285 제31조의3②. 코드: Step5RentalBusiness.tsx:193, acquisition-private-rental-reduction.ts:147 은 예외 없이 '실제 입주한 사실이 없는'
- 검증: 지특 §31② 원문의 '임대차계약 임차인 입주 제외' 괄호 확인. Step5RentalBusiness.tsx 안내는 '실제 입주한 사실이 없는 물건'만 표기. 예외 대상은 대통령령 임대주택의 건축주로 한정.
### acquisition-20 · 지방세특례제한법 §177②(신설)
- 미반영 · 시행/적용 2027.1.1(부칙 §15) · 확인
- 개정: 감면받은 부동산이 5년 내 골프장·고급주택 등이 되면 감면 취득세를 추징한다.
- 근거: 지특법 MST 294285 제177조②. 코드: 5년 추징 문구는 acquisition-urban-redev-reduction.ts:90-91 (§74)에만 있고 다른 감면 결과에는 없음(grep '177②' 0건)
- 검증: §177② 신설(부칙 §15). 코드의 5년 추징 문구는 urban-redev(§74 단서)에만 있음.
### acquisition-17 · 지방세법 §20①·§13⑤3·4호 단서
- 미반영 · 시행/적용 2027.1.1(부칙 §5 기한 미경과분 적용) · 확인
- 개정: 상속 신고기한(및 사치성 용도변경 기한) 9개월 특칙이 외국에 주소를 둔 피상속인에게도 적용된다.
- 근거: compare_old_new·부칙 22177. 코드: acquisition-timing.ts:205-216 상속 6개월만 표시(9개월 분기 없음), Step1.tsx:232 '외국 주소 9개월'
- 검증: acquisition-timing.ts 상속 분기는 6개월 상수만 씀. Step1.tsx의 §13⑤ 도움말은 '외국 주소 9개월'을 이미 표기하므로 미반영은 신고기한 표시 쪽임. 상속인 외국주소 9개월 누락은 개정 전부터의 공백이기도 함.
### acquisition-15 · 지방세법 시행령 §28의2 8호 단서·가목·나목7)
- 미반영 · 시행/적용 2027.1.1(일부 소급, 부칙 §5①) · 확인
- 개정: 8호 추징 요건 변경: 나목6) 판매기한 5년→7년(2021.4.27 이후 취득분 소급), 가목·라목은 3년 내 멸실만. 가목은 주택건설사업 제외, 해당 사업은 나목7)로 이동.
- 근거: MST 294127 제28조의2 8호·부칙 제37060호 §5. 코드: acquired-house-exclusion.ts demolitionClawback na6 '5년', 8_ga 는 general(7년 신축) 문구·나목7) 선택지 없음
- 검증: demolitionClawback na6 문구가 '5년 판매'. 부칙 제37060호 §5①1호로 7년이 2021.4.27.~2026.12.31. 취득분에도 소급.
### income-stock-2 · 소득세법(법률 제22151호) §94①3 후단, §17②1의2 (국외주식·기타자산 주식 범위)
- 미반영 · 시행/적용 2027.1.1. 이후 · 확인
- 개정: 후단은 §94①3 가~다목 주식 전부에 붙는데, 앱의 자기주식 고지는 국내주식 분류에만 붙는다.
- 근거: stock-amendment-2027.ts:18-26(DOMESTIC_STOCK_CATEGORIES에 foreign_stock·other_asset 없음), :32. 법령: MST 292829 §94①3 다목·후단, §94②
- 검증: 후단은 §94①3 전체(다목 국외주식 포함)에 붙는다. 국외주식 결과에는 고지가 없음을 같은 anchor(route '국외주식에는 없다')로 실측. 단 기타자산(4호)은 후단이 3호에만 있고 §94②가 4호를 우선하므로 법문상 적용 여부가 불명확하다. 국외는 미반영·무고지, 기타자산은 확인 필요로 나눠 적는 것이 맞다. 외국법인 자기주식에 §17②1의2가 적용되는지도 확인 필요.
### income-stock-8 · 소득세법(법률 제22151호) §17④ (자본준비금 감액배당, 대주주·비상장주주 장부가액 한도)
- 확인불가 · 시행/적용 2027.1.1. 이후 · 확인
- 개정: 상장 대주주와 비상장주주의 감액배당은 주식 장부가액을 한도로만 배당소득에서 제외한다.
- 근거: 법령: MST 292829 §17④ 신설 2026.12.22; §97 본문에 감액배당 취득가액 조정 문언 없음. lib/components의 '감액배당\|자본준비금.*감액' 관련 주식 취득가액 처리 0건
- 검증: 법률 22151 §17④ 후문의 '장부가액 한도' 원문 확인. 시행령 293911 최신 부칙에 후속 개정이 없고 lib/app/components에 감액배당 입력이 없다(grep 0건). 이후 주식 취득가액에 미치는 효과는 시행령이 정해야 하므로 확인불가가 맞다.
### income-realestate-17 · 소득세법 §92②2·§95 명칭
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 장기보유특별공제 명칭이 장기거주 소득공제·장기보유 소득공제로 바뀐다.
- 근거: components/calc/results/TransferTaxResultView.tsx 등 화면은 '장기보유특별공제' 표기. 일부 2028 분기 문구만 새 명칭(lib/tax-engine/appurtenant-card-surcharge.ts:21-22, transfer-tax-rental-housing-step-notices.ts:45). compare_old_new §92
- 검증: 2028.1.1. 시행 §95①~③이 '장기거주 소득공제', '장기보유 소득공제'로 명칭을 바꾼다. 결과 표시는 종전 명칭이다. 일부 고지 문구(transfer-tax-lthd-982-step.ts)만 새 명칭을 쓴다. 세액 영향은 없다.
### inh-gift-11 · 상속세 및 증여세법 §73② (저평가 상장주식 물납)
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 상속재산 또는 증여재산에 §63④ 평가가 적용되는 상장주식이 있으면 대통령령 요건에 따라 물납을 허가할 수 있습니다.
- 근거: components/calc/results/InheritanceTaxResultView.tsx:612-632의 PaymentInKindCard는 상속세 §73 기존 요건만 안내합니다. 증여세 쪽 물납 안내는 grep('물납')에서 없습니다. 법령: 상증법 efYd 20280101 §73②.
- 검증: §73② 신설과 부칙 §13을 확인했습니다. 증여 쪽에는 물납 안내가 없고, 세액에는 영향이 없습니다.
### inh-gift-12 · 상속세 및 증여세법 §63⑦ (예금 평가 항 번호 이동)
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: §63④~⑥이 신설되어 예금·적금 평가 조항이 ④에서 ⑦로 옮겨집니다. 평가 내용은 같습니다.
- 근거: lib/calc/inheritance-validate-items.ts:154-187(화면 오류 문구 '§63④'), lib/tax-engine/property-valuation-financial.ts:53·87. 법령: 상증법 efYd 20280101 §63⑦.
- 검증: 예금 평가가 §63④에서 §63⑦로 옮겨지는 것은 2028.1.1.부터입니다(부칙 §1 2호). 코드의 '§63④' 표기(lib/calc/inheritance-validate-items.ts:154-187)는 2027년 중에는 맞습니다.
### national-decrees-24 · 상속세 및 증여세법 시행령 (위임 대기) 법 §35③2, §60①1, §63④~⑥, §67⑥, §68③, §69, §73② (저PBR 상장주식 평가)
- 미반영 · 시행/적용 2028-01-01 · 확인
- 개정: 최대주주 상장주식의 순자산 기반 평가, 재신고, 물납의 세부 기준을 시행령에 위임했다.
- 근거: lib/tax-engine의 평가·상속·증여 파일과 lib/calc에서 '63④\|주가순자산\|PBR' grep 0건. 상증법 신구대조 MST 292827
- 검증: 부칙상 §35③·§60①1·§63③~⑦·§67~§69·§73은 2028.1.1. 시행이다. 2027 날짜 계산에는 영향이 없다.
### national-decrees-13 · 종합부동산세법 시행규칙 (위임·서식 대기) 별지 제31호·제35호서식
- 부분 · 시행/적용 미정(2027 신고분) · 확인
- 개정: 2027년 개정(거주 공제, 공제한도 800만원 등)을 반영한 신고 서식이 아직 공포되지 않았다.
- 근거: 종부칙 MST 285003(2026.3.20)이 최신. components/calc/results/comprehensive-filing/ComprehensiveFilingFormMain.tsx:5, Buppyo5.tsx:5 (개정 2025.3.21. 서식)
- 검증: 종부칙 최신본 MST 285003(2026.3.20)이고 서식 컴포넌트는 2025.3.21 개정본이다. 2027 귀속용 새 별지는 공포되지 않았다.

## 확인하지 못한 것 (128건)

- [income-realestate] 법률 제12955호 부칙 §2 연장 문언은 law.go.kr 개정문을 WebFetch 요약으로만 확인했고 MCP 부칙 원문은 50,000자 절단으로 직접 보지 못함
- [income-realestate] 테스트·probe·브라우저 실행을 하지 않음: 모든 판정은 코드 열람과 grep 근거이며 예시 세액은 누진표 수기 계산
- [income-realestate] 주식 관련 개정(§94①3, §17⑤2, §118의17⑤, §104①9 2028 가산율, 국외전출세), 가상자산(§37·§46의3·§70), 사업소득은 범위 밖
- [income-realestate] 조특법 개정(감면 일몰, §97의3·97의4·97의5, §71의3 등), 지방세특례제한법 §141·§167의7 지방 과세특례는 이 감사에서 코드 대조하지 않음
- [income-realestate] 소득세법 시행규칙 별지 84호 계열 2027 개정 서식의 변경 내용
- [income-realestate] 국세청 2027년 건물 기준시가·상업용건물/오피스텔 기준시가 고시 반영 여부
- [income-realestate] 소득세법 §105~§116 예정·확정신고 조문은 compare_old_new 개정 목록에 없어 별도 코드 점검 안 함
- [income-realestate] 2028·2029 양도일의 각 실행 경로(다건·겸용·부담부증여·§104⑤ 비교·판정 메뉴)별 고지 표시 여부는 부착 지점 grep만 확인
- [income-realestate] §104④3호 지정지역 +10%p 미반영은 2027 개정이 아닌 기존 공백(multi-house-surcharge-rate-history.ts:92)
- [income-realestate] 지특법 12955호 부칙 §2의 2029.12.31. 연장은 law.go.kr 개정문 WebFetch 요약으로만 확인했고 개정 후 부칙 본문을 KoreanLaw MCP로 직접 읽지 않았다.
- [income-realestate] 소득세법 시행령은 MST 293911(2026.12.31. 타법개정)의 신구대조만 확인했다(§153·§168의8 법령명 변경, 앱에 해당 옛 명칭 없음). 그 밖의 2027년 이후 시행 예정 시행령 개정은 전수 조회하지 않았다.
- [income-realestate] 별지 제84호서식 등 개정 서식의 내용과 앱의 부동산 신고서 표·PDF는 대조하지 않았다.
- [income-realestate] 브라우저(화면·API 요청 본문) 확인은 하지 않았다. probe는 단건 엔진 직접 호출이고, 다건·겸용·판정 메뉴는 코드 검색과 기존 anchor에 의존했다.
- [income-realestate] 2028·2029 고지가 모든 화면·PDF 경로에 표시되는지는 전수 확인하지 않았다.
- [income-realestate] §97의2④ 개정 문언은 compare_old_new 대조에만 근거했다.
- [income-realestate] 2027년 적용 기준시가·공시가격 값은 확인하지 않았다.
- [income-realestate] 주식·파생·가상자산·사업소득 관련 개정과 조특법 감면 항목은 담당 범위 밖이라 보지 않았다.
- [income-stock] 소득세법 시행규칙 개정분(주식·국외전출세 서식 포함)
- [income-stock] 시행령 §178의10·§178의11 원문 대조
- [income-stock] 2027.1.1. 개정을 뒤따를 소득세법·조특법 시행령 개정(2027년 초 예상, 미공포) — 자기주식 의제배당 제외 거래, 조특 §30의8 요건 등
- [income-stock] 조특법 §16의2~4(주식매수선택권), §38, §117(증권거래세 면제)의 2027 개정 세부 — 앱의 증권거래세는 참고 표시
- [income-stock] 조특법 §91의27 본문 요건 전체
- [income-stock] 조특법 시행예정본 중 타법·과거 개정분(MST 257993·280409·247473·289553·286937)의 주식 관련 조문 diff
- [income-stock] 화면 동작은 브라우저·테스트로 실행 확인하지 않고 코드 읽기로만 판정
- [income-stock] 소득세 시행규칙(284987 및 후속)의 2027 개정 여부와 국외전출세 서식
- [income-stock] 자기주식 의제배당 제외 거래·감액배당 장부가액 등 후속 시행령(293911 최신 부칙에서 보이지 않음)
- [income-stock] 법 §118의14~16·18(비거주자 공제, 신고·납부, 납부유예)의 법률 21221 개정분과 코드의 조문별 대조
- [income-stock] 조특 §16의2~4·§38·§46의7·§117 등 주식 관련 조문의 2026.12.31 일몰 영향(부칙 22152 목록에는 §16의4⑤ 경과조치만 확인)
- [income-stock] 2027년 이후 시행예정 다른 공포본(MST 257993, 280409, 247473, 289553, 286937)
- [income-stock] 증권거래세법 시행령의 2027 변경 여부는 현행본(280901) 검색까지만 확인
- [income-stock] 브라우저 수동 확인과 PDF 출력의 고지 표시
- [joteuk-transfer] 조세특례제한법 2026.12.22. 개정 조문 가운데 법인·구조조정 계열(§31·§32·§38의2·§40·§60~§68·§85의7·§85의9·§121의x 등)의 개별 본문과 신구 대조
- [joteuk-transfer] §46의8·§91의26·§91의27의 2026.12.31. 종료 여부(주식 계산기에 로직 없음만 grep 확인)
- [joteuk-transfer] 개정 조문 목록은 조회 도구가 139개 중 100개까지만 표시해, 뒤 39개(§108 이후)는 §127·§129·§133 외에 전수 확인하지 못함
- [joteuk-transfer] §69의2·§70·§70의2·§69의4의 개정 전후 문언 대조
- [joteuk-transfer] 지방세특례제한법 §167의2(감면의 지방소득세)는 지방세 담당 영역으로 보고 제외
- [joteuk-transfer] §71의2②·§98의9② 종합부동산세 부분은 종부세 담당 영역으로 보고 제외
- [joteuk-transfer] 테스트 실행·화면 확인은 하지 않음(정적 코드 대조만)
- [joteuk-transfer] 조특법 개정 조문 가운데 법인·구조조정 계열(§31·§38의2·§40·§60~§68·§85의7·§85의9·§121의x 등)의 개별 본문·신구 대조. compare_old_new 결과가 50,000자에서 잘려 §29의8 이후의 신구 대조를 보지 못함
- [joteuk-transfer] §98의3·§98의5·§98의6 본문 재조회(부칙 시행일 열거만 확인)
- [joteuk-transfer] 조특법 부칙 22152 이후 앞부분 밖의 타법개정(§116·§121의26 등 2027.3·6·9 시행분)의 본문
- [joteuk-transfer] 농어촌특별세법 시행령(MST 293867) §4 재조회
- [joteuk-transfer] 단건·다건·겸용 API를 통한 end-to-end 실행 probe와 화면 확인. probe는 amendment2027Notices와 familyBusiness 연혁 함수 직접 호출만 수행
- [joteuk-transfer] §91의26·§91의27의 2026.12.31. 종료 여부
- [inh-gift] 상증령·상증칙·조특령·조특칙의 2027년 후속 개정: 조회 시점에 상증법 22150호에 대응하는 시행령 개정본을 확인하지 못했습니다
- [inh-gift] 상증법 별표(가업상속공제 업종) 본문
- [inh-gift] 개정 별지 서식(별지9호·10호 및 부표)의 2027년 개정 여부
- [inh-gift] §78⑫⑬, §82⑧, §83, §84, §87의 조문 본문은 신구대조 요약 수준으로만 확인했습니다
- [inh-gift] 조특법 §40, §45, §70의2, §76, §87의2, §104의26, §121의27, §141의 상속·증여 관련 문구와 2026.12.31. 일몰 여부는 조문별로 확인하지 않았습니다(법인·금융상품 특례로 보이나 미확인)
- [inh-gift] 국세기본법 등 가산세 개정은 담당 영역 밖이라 검토하지 않았습니다
- [inh-gift] 브라우저 화면 확인과 전체 세액 계산 probe는 하지 않았습니다(한도 함수만 실행 확인)
- [inh-gift] 2028년 이후 날짜 입력이 ⑧·⑫에서 실제로 통과하는지는 실행으로 확인하지 않았습니다
- [inh-gift] 상증령·상증칙의 2027년 후속 개정: 검색 결과상 현행 MST 290845 외에 시행예정본이 안내되지 않았고, 법률 제22150호의 위임사항 개정본은 확인하지 못했습니다
- [inh-gift] 조특령 MST 293949(2026.12.31. 공포)는 신구대조상 한국농어촌공사법 명칭 정비만 보였습니다. §30의6 개정에 따른 조특령 §27의6 개정본은 확인하지 못했습니다
- [inh-gift] 상증법 별표(가업상속공제 업종) 본문
- [inh-gift] 개정 별지 서식(별지9호·10호 및 부표)
- [inh-gift] 조특법 부칙은 응답이 50,000자에서 잘려 제22152호 부칙 전체와 그 이후 일부만 읽었습니다
- [inh-gift] 조특법의 상속·증여 관련 2026.12.31. 일몰 조문은 전 조문을 전수 대조하지 않았습니다(§71의 2028.12.31. 기한과 §133④만 확인)
- [inh-gift] 브라우저 화면, API 라우트 호출, Zod 통과 여부는 실행하지 않았습니다(probe는 엔진 함수 직접 호출)
- [inh-gift] 상증법 missed 항목은 제22150호 신구대조의 조 목록과 제22164호 부칙 §17을 기준으로 대조해 새로 빠진 조를 찾지 못했습니다. 제22164호의 §19③ 외 상증법 개정은 부칙 §17 <16>에 없습니다
- [cre-property] 지방세특례제한법의 재산세 감면 조문 전수(§6~§92)의 개별 본문·일몰 대조는 하지 않음: 개정이유와 일부 조문만 확인. 앱에 해당 감면 계산이 없다는 코드 확인에 의존
- [cre-property] 지방세법 §142·§146의 개정 후 항·호 번호를 코드 인용 문자열과 본문 단위로 대조하지 않음
- [cre-property] 지방세법 시행령 §102의 그 밖의 문언 개정(통합특별시 명칭 등)과 시행규칙(별표6 등)의 2027 개정
- [cre-property] 종합부동산세법·지방세법·지방세특례제한법의 시행규칙 및 2026.12.31 공포 하위 행정규칙·고시
- [cre-property] 종부세 2027 계산 경로를 실행해 보지 않음: 반영 판정은 코드 정적 대조(기존 테스트도 이번에 실행하지 않음)
- [cre-property] 2027.9.9 타법개정 시행분(빈 건축물 특별법에 따른 명칭 변경)의 코드 영향
- [cre-property] 조례에 따른 재산세 감면·탄력세율의 2027 변동
- [cre-property] 앱 화면의 실제 브라우저 확인
- [cre-property] 지특법 재산세 감면 조문은 개정이유 위주로만 확인했고, 조문별 본문·일몰을 전수 대조하지 않았다
- [cre-property] 지방세법 시행규칙(MST 294295)과 지특법 시행령(MST 294289)의 2027 개정 미확인
- [cre-property] 종부세 시행령 §2의4 본문 재조회 안 함
- [cre-property] 지방세법 시행령 §102 개정 본문 직접 대조 안 함
- [cre-property] 지특법 §180 개정 본문 재조회 안 함
- [cre-property] 농어촌특별세법 2027 개정 여부 미확인
- [cre-property] 종부세 검증 오류 문구의 2027 항 번호는 일시적 2주택 문구 1건만 실측했다(§8⑤2호로 정상 치환). 나머지 문구는 확인하지 않았다
- [cre-property] 조례 변동, 브라우저 확인, 기존 테스트 실행 안 함
- [acquisition] 지방세법 시행규칙(MST 294295)·지특법 시행규칙(MST 294129)은 읽지 않았다(고급주택 필수공용면적 등).
- [acquisition] 지특법 compare_old_new 는 분량 제한으로 잘려 일부를 조문별 조회로 보완했다. 잘림에 가려진 추가 변경이 남았을 수 있다.
- [acquisition] 앱의 감면 중 2026.12.31 일몰 상수가 있는 조문(§6①②·§29①·§33의3④·§36의4·§58의3) 외에, 지특법 전 조문의 '2026년 12월 31일' 잔존(연장 없이 종료된 감면) 일괄 스캔은 하지 않았다.
- [acquisition] §28의4 주택 수 산정의 유효기간(2028.12.31, 대통령령 34353 부칙 §2)이 보유 주택 제외 로직에 반영됐는지는 확인하지 않았다.
- [acquisition] 지특법 §75의5 인구감소지역 지역 목록의 통합특별시 관련 영향, 지특법 시행령 §13의4 등 세부 위임 규정은 확인하지 않았다.
- [acquisition] 자경농민 소득 기준 농식품부 고시 금액은 조회하지 않았다.
- [acquisition] 코드 대조는 grep·파일 열람 기준이며 테스트 실행이나 화면 확인은 하지 않았다.
- [acquisition] 지방세법 시행규칙(294295)·지특 시행규칙(294129) 개정 내용
- [acquisition] 농림축산식품부장관 고시(농업 외 소득 기준 금액)
- [acquisition] 지방령 §28의4 주택 수 산정 개정(부칙 유효기간 2028.12.31. 개정 표시만 확인)
- [acquisition] 지특령 §35의6④의 통합특별시 제외 문언이 인구감소 감면의 지역 코드 판정(acquisition-pop-decline-reduction.ts)에 미치는 영향
- [acquisition] 구 지특법의 2026.12.31. 일몰 조문 중 개정본에서 삭제되어 대조표에 안 보이는 것이 있는지 전수 역검색(개정본 검색에서는 §47의2①만 남음)
- [acquisition] 농특세법 본법 개정(시행령 §4 신구대조는 기관명 변경뿐임을 확인)
- [acquisition] acquisition-22~25의 조문별 원문·코드 전수 재확인
- [acquisition] 브라우저 화면 확인. probe는 생애최초(아파트·건축물)와 고급주택 3건만 실행, 다건·판정메뉴 경로는 별도 실행 안 함
- [national-decrees] 조특법 22152호 신구대조가 §29의8 부근에서 잘려 §30 이후 부동산·양도 조문(§69~§99의14, §133 등)의 시행령 위임 문구를 직접 읽지 않았다. 위임 대기 항목 17·18은 앱의 고지 문구와 이전 계획에 근거한다
- [national-decrees] 농어촌특별세법(법률) 개정 여부와 국세기본법 시행령(납부지연가산세 이율 §27의4) 2026.12 개정 여부
- [national-decrees] 상증칙·법인세칙의 이자율(적정이자율·정기금 할인율·순손익 환원율) 2027 개정 여부(상증칙 MST 284609가 2026.3.20임만 확인)
- [national-decrees] 소득령 제36737호(2026.10.1 시행, §155① 일시적 2주택): 2027 시행분이 아니어서 본문과 코드를 대조하지 않았다
- [national-decrees] 별지 서식의 칸 단위 대조(별지 84·104, 종부 31·35)
- [national-decrees] 조특·종부 시행령에 연동되는 지방세 항목(재산세 1세대1주택 43~45% 등)은 담당 영역 밖이다
- [national-decrees] vitest·화면 실행 검증은 하지 않았다(읽기 전용, 코드 정적 확인)
- [national-decrees] 조특법 22152호 전체 신구대조(부칙의 적용례와 §30의6·§133만 본문 확인). 부동산·주식 특례 조문별 누락 여부는 법률 담당 감사와 대조해야 한다.
- [national-decrees] 상증법 타법개정 22164호(2028.3.1. 시행, MST 293625)의 개정 내용
- [national-decrees] 국세기본법 22143호(2027.1.1./4.1./6.23./2028.1.1. 시행)의 가산세·환급 관련 조문과 하위법령 위임. 국기령은 2027 시행 예정본이 없다는 것만 확인했다.
- [national-decrees] 상증령·상증칙·법인세법 시행규칙의 이자율 고시 개정 여부(조문 대조 없음)
- [national-decrees] 가업상속 납부유예 추징 화면(besshi-buppyo-7)의 2027.7.1. 상속분 처리. 당장 해당하는 위반 사례는 나올 수 없어 코드 확인을 생략했다.
- [national-decrees] 소득세법 시행령 36737호의 신구대조, 별지 서식의 칸 단위 대조
- [national-decrees] 지방세 하위법령 연동 항목(담당 영역 밖)
- [national-decrees] vitest 실행과 브라우저 화면 확인은 하지 않았다. probe는 가업승계 특례 1건만 실행했다.
- [local-decrees-procedure] 지방세특례제한법(법률)의 2026.12.31. 일몰 조문(자경농민, 농업시설, 전세사기, 미분양, 국가유공자, 창업 등 코드의 2026-12-31 상수)의 연장 여부: 담당 범위 밖이라 대조하지 않음. 별도 감사에서 확인 필요
- [local-decrees-procedure] 지방세법(법률) 신구대조가 53개 조문 중 40개에서 잘려 뒤쪽(대략 §147~160)은 개별 확인하지 않음(§151만 별도 조회)
- [local-decrees-procedure] 지방세법(법률)의 취득세·재산세 개정(§7⑯⑰, §9③, §13⑤ 단서, §15①3 합병 특례 단서, §20①, §111③, §118의2 납부유예)은 일부만 확인함. 합병 특례 단서의 화면 안내는 대조하지 않음
- [local-decrees-procedure] 지방세법 시행령 §110의2(1세대1주택 주택 수 제외) 변경은 재산세가 사용자 토글이라 자동 판정 영향 없음으로만 봤고 항목화하지 않음
- [local-decrees-procedure] 지방세법 시행령 별표, 자동차세·담배·주민세·지방소비세·지방주거복지세 조문은 앱 범위 밖으로 보고 상세 대조하지 않음
- [local-decrees-procedure] 지방세법 §103의2~§103의9 중 §103의3 외 지방소득세 조문의 개정은 개별 조회하지 않음
- [local-decrees-procedure] 부칙 조회 결과는 50,000자에서 잘려 오래된 부칙 일부는 보지 않음
- [local-decrees-procedure] 지특법 §167의2 유효기간 부칙(법률 12955호 부칙 §2)의 개정 여부 원문 재확인
- [local-decrees-procedure] 농림축산식품부장관이 고시하는 농업 외 소득 기준 금액
- [local-decrees-procedure] 브라우저 화면 확인과 테스트 실행은 하지 않음(읽기 전용 코드 대조)
- [local-decrees-procedure] 지특법 법률 12955호 부칙 §2 원문(조회 출력이 잘림): §167의2의 기한 연장 여부
- [local-decrees-procedure] 지특법(법률) 취득세·재산세 개정(생애최초 감면의 오피스텔 포함·40세 미만 300만원 한도, 전기차 감면 한도, §177② 추징 신설, 2026.12.31 일몰 조문 연장 등): 이 검증 범위 밖이며 별도 감사에서 대조 필요
- [local-decrees-procedure] 지방세법 시행령 §11의5·§18의4·§20⑦·§28의6 원문, 지특령 §13의2·§13의4·§24⑤·§39의2·§39의3 원문
- [local-decrees-procedure] 지방세법 시행규칙 §6의2(고급주택 관련)
- [local-decrees-procedure] 지방세징수법의 무개정 여부
- [local-decrees-procedure] npx tsx probe, 테스트 실행, 브라우저 확인은 하지 않았다(정적 코드 대조만)
- [critic] 2027 적용 국세청 건물 기준시가 고시와 상업용건물·오피스텔 기준시가 고시의 발령 여부와 내용
- [critic] 도시 및 주거환경정비법, 빈집 및 소규모주택 정비 특례법, 부동산 가격공시법, 농지법, 자본시장법의 2027 개정
- [critic] 민간임대주택법 법률 제21901호(2027.9.9) 타법개정
- [critic] 소득세법 시행규칙 별지 서식(국외전출세 포함)의 2027 개정
- [critic] supabase seed와 fallback 세율의 연도별 적용은 일부만 grep했고 전수 대조하지 않음
- [critic] 모든 항목은 코드 열람·grep 판정이며 테스트·probe·브라우저 실행은 하지 않음
