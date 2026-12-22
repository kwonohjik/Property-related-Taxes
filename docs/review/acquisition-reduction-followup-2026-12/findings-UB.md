# UB 축 — 사업용 3건(§58의2·§58의3·§80) 화면·API·⑧·PDF 발견

- 기준: 워크트리 master d38e3df36 · 대상 커밋 557331bec·c91cbe1e2(화면) + 23de77d81(Zod 컴패니언)
- probe: `__tests__/zz-probe-acqrv2/UB/ub-probe.test.ts` → 출력 `evidence/UB/ub-probe.txt`
- 법령 조회(KoreanLaw MCP): 지특칙 §8(2026.1.1. 시행본) · 지특령 §29의2(2026.12.3. 시행본) · 지특칙 §3의2 · 산집법 §28의5

## UB-01 (medium) §80 건축물 취득 — 규칙 §8②4호 단서 「정당한 사유」 칸이 화면에 없어 감면 불성립

- 위치: `lib/calc/acquisition-business-reduction-fields.ts:169`(`justCause: on && isLand`) · `components/calc/acquisition/Step5FactoryRelocation.tsx:163` · `lib/calc/acquisition-tax-api-business-reduction.ts:82-85`
- 법령: 지특칙 §8②4호(2026.1.1. 시행본) 「토지를 취득하였을 때에는 그 취득일부터 6개월 이내에 공장용 건축물 공사를 시작하여야 하며, 건축물을 취득하거나 토지와 건축물을 동시에 취득하였을 때에는 그 취득일부터 6개월 이내에 사업을 시작할 것. 다만, 정당한 사유가 있을 때에는 6개월 이내에 공장용 건축물 공사를 시작하지 아니하거나 사업을 시작하지 아니할 수 있다.」 — 단서가 건축물(사업 미시작)에도 걸린다.
- 시나리오(probe P1): 법인 건축물 매매 8억 · 잔금 2026-06-01 · 이전지 사업 시작 2027-03-01(6개월 기한 2026-12-01 넘음) · 폼 `factoryRelocJustCause=true`
  - 실제: `factoryRelocFlags().justCause=false` → 칸 숨음 · ④ body에 `factoryRelocJustCause` 없음 · ⑧ null · 엔진 불성립 「건축물 취득일(2026-06-01)부터 6개월 기한(2026-12-01) 안에 이전지 사업을 시작하지 않았습니다」 · 감면 0 · 총액 36,800,000
  - 엔진에 `factoryRelocJustCause=true`를 직접 넣으면: 성립 · 감면 27,200,000(= 32,000,000 × 85%) + 「정당한 사유 … 확인 필요」 고지
  - 기대: 건축물에도 정당한 사유 확인 칸을 보이고(엔진은 이미 건축물 단서를 지원 — `acquisition-factory-reloc-reduction.ts:97`), ④가 싣는다.
- 계획 관계: D-8a는 「정당한 사유가 있으면 4호 기한을 면제」(토지 한정 아님)이고 엔진도 물건 무관하게 구현. 화면만 토지로 좁혔다(§7 「(토지면) 착공일, 정당한 사유」 서술의 괄호 범위가 모호). 법문 단서는 건축물을 포함하므로 의도된 제한으로 볼 근거가 없다.

## UB-02 (low) c91cbe1e2 저장본 이상값 차단 누락 — 목록 밖 enum 4칸·형식 밖 날짜 7칸이 ⑧ 통과 → ⑫ 400

- 위치: `lib/calc/acquisition-tax-validate-business-reduction.ts:28,45-47,50,68-74,77` · `components/calc/acquisition/normalize-business-reductions.ts:18`(문자열 보존)
- 시나리오(probe P2, `normalizeAcquisitionForm` 복원 경로): `knowledgeCenterPurpose="foo"`·`startupKind="foo"`·`startupIndustry="foo"`·`factoryRelocValueBasis="foo"`·`knowledgeCenterApprovalDate="2026/03/01"`·`startupDate="20220301"`·`ventureConfirmDate="abc"`·`factoryRelocOldOperationStartDate="2015.03.01"`·`factoryRelocOldClosedDate="2027-3-31"` 9건 모두 ⑧=null → ④가 그대로 싣고 → Zod `INVALID_INPUT` 400(enum 「Invalid option」 / 날짜 「YYYY-MM-DD 형식이어야 합니다」).
- 기대: ⑧이 enum은 목록 포함 여부(형제 `acquisition-tax-validate-local-reduction.ts:30` `HOUSEHOLDS.includes` 선례), 날짜는 형식·달력(`isRealIsoDate`)으로 먼저 막는다. 화면 `DateInput`은 완성 형식 또는 ""만 내므로 화면 입력으로는 생기지 않고 저장본에서만 생긴다(RA-3 문자열 보존).
- 계획 관계: 계획 §13 「저장본 이상값 3건을 ⑧에서 막도록 고쳤다」 — 같은 부류의 나머지 칸이 빠졌다.

## UB-03 (low) §80 이전 후 합계가 이번 취득 과세표준과 모순돼도 ⑧·엔진 통과 — 초과액 0으로 조용히 계산

- 위치: `lib/calc/acquisition-tax-validate-business-reduction.ts:76-82` · 화면 안내 `Step5FactoryRelocation.tsx:226-228`(표시만)
- 시나리오(probe P7): 법인 토지 12억 매매 · 초과액 「예」 · 이전 전 18억 · 이전 후 토지 합계 0 · 건축물 20억 → ⑧ null · 엔진 excess=0 · 감면 40,800,000(초과액 없는 C1과 같음) · 고지 없음.
  - 이번 취득(토지 12억)을 포함해야 하는 토지 합계가 0이라 규칙 §8④ 비율(토지분 0/20)이 0이 된다. 같은 입력을 토지 12억·건축물 8억으로 정합하게 넣은 C3(P6)은 초과액 1.2억 · 감면 36,720,000 — 차이 4,080,000원.
  - 「예」라고 답했는데 계산 초과액이 0인 경우에도 고지가 없다.
- 기대: 1단계로 과세표준을 알 수 있을 때(`formKnownEngineTaxBase`) 이번 쪽 합계 < 과세표준이면 ⑧ 차단, 또는 엔진 고지.
- 계획 관계: 계획 §7 「이번 취득분은 1단계 값을 읽기 전용으로 보여 준다(§73 echo 패턴)」 — 검증 여부는 결정 없음. 사용자 입력 모순이라 low.

## UB-04 (low) 표시 문구 3건

- (a) §80 초과액 「아니오」 응답 → 엔진 고지가 「초과액 칸 … 을 입력하지 않아 초과액 없음으로 계산했습니다」(probe P4). 사용자는 「아니오」로 답했으므로 문구가 사실과 다르다. `acquisition-factory-reloc-reduction.ts:179-181`(④가 「아니오」면 네 칸을 빼는 설계 — 계획 §13).
- (b) 결과 카드·PDF 경로 라벨 `founder: "설립자(§58의2①) — 신축·증축하여 취득"` (`BusinessReductionDetailCards.tsx:19` · `acquisition-business-reduction-section.tsx:16`)이 설립자 토지 매매(Q-8)에도 그대로 나온다(probe P5 path=founder · 토지 5억 매매).
- (c) 지식산업센터 카드 설명·도움말(`Step5KnowledgeCenter.tsx:45,53`)은 ① 설립자 35%만 적고, 엔진이 적용하는 2017년 취득 ① 50%(부칙 제14477호 제10조)를 적지 않는다. 결과 카드 감면율은 엔진 값이라 맞다.

## UB-05 (low) 계획 §7 설립자 확인 칸 「산집법 설립」이 화면·엔진 모두에 없다

- 위치: `components/calc/acquisition/Step5KnowledgeCenter.tsx:85-140`(설립자 칸: 용도·사업시설용·중소기업 대상·소재지·설립승인일뿐) · 엔진 `acquisition-knowledge-center-reduction.ts:54-91`
- 법령: 지특법 §58의2①(2026.6.2. 시행본) 「「산업집적활성화 및 공장설립에 관한 법률」 제28조의2에 따라 지식산업센터를 설립하는 자에 대해서는」
- 시나리오(코드 대조 · 미실측): 법인 건축물 신축 + 카드 켬 + 용도·사업시설용 선택만으로 ① 성립. 설립승인(§28의2) 여부를 묻는 칸이 없다 — 2026.1.1. 이후 수도권에서만 설립승인일을 받는다.
- 계획 관계: 계획 §7-1 「설립자: 확인 칸: 산집법 설립, 사업시설용」 · D-8 「사용자 단정 사실은 개별 확인 칸」. 카드 토글 자체가 지식산업센터 설립을 전제하므로 세액 영향은 사용자 단정에 달려 low.
