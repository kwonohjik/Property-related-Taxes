# 다필지 모드 — 자산 카드 「④ 자본적 지출, 필요경비」 칸 숨김 — 기록

- 작성: 2026-12-23 · 상태: **구현 완료** · 검증 깊이 L2(표시·입력 경로 — 세액 불변: ④가 이미 버리던 값)
- 출발점: `parcel-expense-strip.plan.md` 리뷰 LOW-2 · 사용자 지시 「2번 브라우저 확인」 → 결함 확인 → 사용자 결정 a(숨기고 안내)

## 1. 결함

다필지(여러 필지로 나눠 계산하는 토지)여도 자산 카드 ④에 「자본적 지출액」·「양도비」 칸이 보이고, 섹션 머리에 「입력됨 ✓」까지 뜬다. 그런데 ④(`lib/calc/transfer-tax-api.ts` `expenses`·`capitalExpenditure`·`transferExpense` — `parcelModeActive`면 0/undefined)가 그 값을 버린다. ⑧도 막지 않는다 ⇒ 입력이 조용히 무시된다. 필요경비는 ③ 취득정보의 필지 카드가 받는다.

## 2. 실측 (Playwright probe · master `b393371c8` 기준 브랜치)

매매 다필지 · 필지 취득가 1억 · 양도가 5억 · 자산 칸 자본적지출 1천만 + 양도비 5백만:
- 칸 2개 노출 · 「입력됨 ✓」
- 전송 `expenses: 0` · `capitalExpenditure`·`transferExpense` 없음 · 필지 0
- 엔진 필요경비 0 · 양도차익 400,000,000(빈칸과 같음)

## 3. 수정 (사용자 결정 a)

- ⑤ `AssetSectionExpense` — `isMultiParcelLand(asset)`면 칸 대신 안내(「③ 취득정보의 필지 카드마다 입력 · 필지마다 §97②2호 단서 비교 · 이 칸은 계산에 쓰이지 않아 표시하지 않음」). 값은 지우지 않는다(다필지를 끄면 다시 쓰인다).
- 섹션 요약 `summarizeAssetSections` — 「필지 카드에서 입력」(숨은 값을 「입력됨」으로 세지 않음).
- ④는 그대로(이미 버린다) · ⑥ 사이드바는 이미 필지 칸을 읽는다(`directExpenseRaw` → `parcelExpenseSum`) · ⑧ 변경 없음.
- 범위 밖: 총 양도비(폼 상단)는 자산이 2건 이상일 때만 보인다 — 다필지 주 자산 + 함께 양도 조합에서의 배분은 미실측.

## 4. 검증

- anchor `__tests__/components/parcel-asset-expense-hidden.anchor.test.tsx`(PA-1·2) · E2E `e2e/multi-parcel-inherit-163-9.spec.ts` MPE-3(브라우저)
- 뮤테이션 2건(안내 분기 · 요약 분기) 각각 잡힘 · 관련 회귀 77파일 1,259건 통과
