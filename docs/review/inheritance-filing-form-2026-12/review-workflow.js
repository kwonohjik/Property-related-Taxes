export const meta = {
  name: 'inheritance-filing-form-review',
  description: '상속세 신고서 본체(별지 제9호서식) 코드 리뷰 — 발견 9축 → Fable 반박·법령검증·재판정 → 보충 → 통합 보고서',
  phases: [
    { title: 'Find', detail: '9개 축에서 결함 후보 찾기 (메인 모델)' },
    { title: 'Refute', detail: '축마다 재현 probe와 반박, 정상 목록 표본 반증', model: 'fable' },
    { title: 'Law', detail: '축마다 서식 원문·조문·시행본·부칙을 따로 조회', model: 'fable' },
    { title: 'Tiebreak', detail: '반박과 법령검증이 갈린 것만 재판정', model: 'fable' },
    { title: 'Critic', detail: '빠진 범위와 확인 안 된 주장 찾기 (메인 모델)' },
    { title: 'Report', detail: '통합 보고서 작성과 probe 정리 (메인 모델)' },
  ],
}

// 실행: Workflow({ scriptPath: '<이 파일>' })
// 일부 축만: args = { only: ['cells', 'payment'] }  (보충 라운드 끄기: args = { supplement: false })
const W = '<워크트리 절대경로>'
const DOC = `${W}/docs/review/inheritance-filing-form-2026-12`
const VERIFIER = 'fable' // 사용자 지시: 반박·법령검증·재판정은 Fable 고정. 발견은 model을 지정하지 않아 메인 모델을 따른다
const MAX_GAPS = 3

// leads = 준비 중 코드를 읽다가 눈에 띈 확인 과제(미판정). 발견 담당에게만 주고 검증 담당에게는 주지 않는다.
const AXES = [
  {
    key: 'form-face', title: '서식 원문 대조 — 식별정보 ①~⑰ · 체크칸 · 라벨 · 문구',
    files: 'components/calc/inheritance/filing-form-9/filing-form-9-constants.ts, FilingForm9CoverSection.tsx, lib/pdf/InheritanceFilingForm9PdfDocument.tsx, lib/calc/filing-form-9-data.ts(신고인·주소·상속원인 도출), lib/calc/heir-allocation-summary.ts(sortHeirs·RELATION_ORDER), components/calc/inheritance/steps.tsx(피상속인 입력), components/calc/inheritance/shared.ts(FormState·신고 상태)',
    law: '상증칙 별지 제9호서식 앞쪽·뒤쪽 작성방법(현행 2026.3.20.과 직전 판본), 상증법 §2 8호·§67, 상증령 §64',
    focus: '칸 번호·라벨·산식 문구가 원문과 같은지, 앱이 이미 받는 값인데 비거나 틀리게 찍히는 칸, 신고인 ①②⑤가 상속인 구성별로 누구로 정해지는지(배우자 없음·포기자·수유자·법인·대습·이름 없음), 관계 표기가 작성방법 2와 맞는지, 수기 작성 안내가 실제로 비는 칸과 같은지',
    leads: '⑩ 거주구분과 신고 구분([ ]기한 내·수정·기한 후)은 폼에 decedentType과 신고 상태가 있는데 항상 빈 체크로 그린다. 서명란의 「년 월 일」 자리에 신고기한 날짜를 찍는다. 원문의 「납부ㆍ신청 일자」 열이 화면·PDF에 없다. ⑤ 관계 라벨은 HeirRelation 7종만 있다.',
  },
  {
    key: 'cells', title: '계산 칸 ⑱~㊶ 옮겨 적기 · 합계 산식 · 표시',
    files: 'lib/calc/filing-form-9-data.ts, lib/calc/heir-allocation-summary.ts(buildSummaryTable의 row-10c·row-10d·row-12c), lib/calc/heir-allocation-summary-final-rows.ts, lib/tax-engine/inheritance-summary-reconcile.ts, lib/tax-engine/inheritance-tax.ts(STEP 7~13.5와 반환값), lib/tax-engine/types/의 InheritanceTaxResult·creditDetail, components/calc/results/shared/BesshiRow.tsx',
    law: '별지 제9호서식 작성방법 8~16. 세액공제·면제 금액 자체의 법령 판단은 세액공제 리뷰 몫',
    focus: 'BRIEF §3의 등식을 상속인·증여·유증·공제·징수유예·가산세 조합 격자에서 모두 재기, ㉕ − ㉘이 엔진 결정세액과 다른 입력, 요약값과 배부표 합이 다를 때(경고가 나오는 경우) 칸들이 서로 맞는지, 과세표준 0·과세최저한·공제가 세액보다 큰 경우의 ㉒·㉘·㊲, 특례 증여가 ㉚과 ㉛에 겹치거나 빠지는지, 0과 「—」의 구분, 음수나 NaN이 찍히는 입력',
    leads: '㉚과 ㉟는 배부표 합계에서 읽고 ㉛~㉞는 엔진 요약에서 읽는다. 엔진이 결정세액을 0으로 자르는 경우 ㉘이 ㉕보다 클 수 있는지 확인 필요. ㉒ 세율은 과세표준이 0일 때 무엇을 찍는지 확인 필요.',
  },
  {
    key: 'schedules', title: '부표 1~5 합계 ↔ 본체 칸 대조',
    files: 'lib/calc/besshi-buppyo-2-data.ts, lib/calc/deduction-besshi-data.ts(buildBuppyo3Data), lib/calc/besshi-buppyo-4-data.ts, components/calc/results/InheritanceFilingFormTable.tsx, components/calc/results/CorporateExemptionSection.tsx, lib/tax-engine/inheritance-corporate-exemption.ts(bequestExemptedPayableTotal), lib/calc/filing-form-9-data.ts, components/calc/results/BoSettlementPdfButton.tsx(부표 PDF가 있는지)',
    law: '별지 제9호서식 본체와 부표 1~5의 작성방법(어느 칸을 어디로 옮기는지)',
    focus: '같은 입력에서 부표 1 산식 [⑫ − (⑬ + ⑰ + ㉑) + ㉕]을 앱의 값으로 계산해 ⑱과 비교, 부표 2 ⑰~㉘ 상속인 합계(비상속인·영리법인 몫 포함 여부)와 ⑱의 차이가 설명되는지, 부표 3 ⑦+⑫+⑰과 실제 차감액·㉛과 ⑲, 부표 4 다.와 추정상속재산 산입액, 부표 5 ④·⑤·⑪과 유증 등 재산가액·면제세액·㊱, 사전증여 명세 합계와 과세가액 가산액. 부표 안쪽 칸의 옳고 그름은 보지 않는다',
    leads: '부표 1 서식 자체는 앱에 재현돼 있지 않고 사전증여 보조 명세만 있다. 그런데 본체 제출서류 목록에는 부표 1~5가 모두 적힌다. 채무가 상속재산을 넘을 때(없는 것으로 보는 금액)와 비거주자일 때 부표 3 합계와 실제 차감액이 같은지 확인 필요.',
  },
  {
    key: 'taxable-base', title: '⑱ 상속세과세가액 구성 · ㉑~㉓ 과세표준·세율·산출세액',
    files: 'lib/tax-engine/inheritance-tax-estate-steps.ts, lib/tax-engine/presumed-inheritance.ts, lib/tax-engine/exemption-evaluator.ts, lib/tax-engine/inheritance-legacy-cultural-nontaxable.ts, lib/tax-engine/inheritance-debt-excess.ts, lib/tax-engine/inheritance-collateral-debt.ts, lib/tax-engine/inheritance-gift-common.ts(isWithin13Cutoff·calcInheritanceGiftTax·findApplicableBracket), lib/tax-engine/inheritance-tax.ts(STEP 7·8, resolveInheritanceBrackets), lib/calc/inheritance-legacy-funeral-debt.ts, app/api/calc/inheritance/route.ts(세율 로드)',
    law: '상증법 §8~§10·§11~§17·§25①·§26과 개정 연혁·부칙(특히 제6048호 부칙 §5), 상증령 §8~§11·§13·§14, 조특법 §30의5·§30의6의 과세가액 가산 항',
    focus: '더하고 빼는 순서와 0 하한, 비과세·불산입 재산에 딸린 채무, 사전증여 가산 기간 경계일과 상속인·비상속인 구분(포기자·수유자·대습·영리법인), 특례 증여 가산, 추정상속재산의 금액 경계, 공과금·채무·장례비의 한도와 비거주자, 세율 구간 경계와 1원 단위, DB 세율과 기본 세율이 다를 때. 재산평가액·상속공제·수수료·과세최저한 계산은 제외',
    leads: '제6048호 부칙 §5의 특별 계산은 구현되지 않았고 코드 주석에만 「확인 필요」가 있다. 그 입력이 화면에서 도달하는지, 결과에 안내가 나오는지 확인 필요.',
  },
  {
    key: 'genskip-deferral', title: '㉔ 세대생략가산액 §27 · ㉗ 징수유예 §74 · 지원하지 않는 ㉖·㊳',
    files: 'lib/tax-engine/inheritance-generation-skip.ts, lib/tax-engine/inheritance-cultural-heritage-deferral.ts, lib/tax-engine/inheritance-allocation-cultural-deferral.ts, lib/calc/inheritance-legacy-generation-skip.ts, components/calc/results/GenerationSkipSurchargeBreakdownCard.tsx, components/calc/results/inheritance/CulturalHeritageDeferralCard.tsx, components/calc/inheritance/CulturalHeritageSection.tsx, components/calc/inheritance/LegacyGenerationSkipCard.tsx',
    law: '상증법 §27·§74·§72의2·§18의2⑨·§18의3⑦과 개정 연혁·부칙, 상증령 §76, 민법상 대습상속과 성년',
    focus: '할증 30%·40%의 요건(미성년·20억원 초과)과 시행일, 분자·분모의 구성(수유자·사전증여·추정상속·비과세), 대습상속 제외, 손자녀가 여럿일 때 합계, 징수유예 대상 4종의 시행일과 2022년 이전 비과세의 경계, 비율 상한, ㉗이 ㉕ − ㉘보다 클 때 ㊲, 가업·영농 사후관리나 납부유예를 쓰는 사람에게 ㉖·㊳이 0이라는 안내가 있는지',
    leads: '㊳은 0(—)으로만 찍히고 「신고서 항목 주석」의 수기 작성 안내 목록에는 ㊳과 ㉖이 들어 있지 않다.',
  },
  {
    key: 'penalty-deadline', title: '㊴㊵ 가산세 · 신고 구분 · 신고기한',
    files: 'lib/tax-engine/inheritance-gift-penalty.ts, lib/calc/inheritance-gift-filing-penalty-input.ts, lib/calc/inheritance-gift-filing-deadline.ts, lib/tax-engine/inheritance-gift-filing-era.ts, lib/tax-engine/civil-period.ts, lib/tax-engine/inheritance-tax.ts(STEP 12.6), components/calc/inheritance/shared.ts(신고 상태), components/calc/inheritance/Step4Deductions.tsx(가산세 입력), components/calc/results/inheritance/InheritanceTaxSummaryCard.tsx',
    law: '국세기본법 §47~§47의5·§48과 시행령(이자율·감면·정당한 사유), 상증법 §67·§70, 각 개정 부칙의 적용례, 민법 기간 계산, 국세기본법 §5',
    focus: '무신고·과소신고·부정행위·납부지연의 율과 기준 금액이 상속개시일·신고기한·납부일에 따라 맞는지, §47의3④의 과소신고 제외 사유, 감면율 구간 경계일, 신고 상태 3가지와 일괄공제·신고세액공제·가산세가 서로 맞물리는지, 9개월 기한이 상속인이 외국에 주소를 둔 경우를 다루는지, 2009년 전 기한, 공휴일 연장 뒤 날짜가 서식 주석과 카드에서 같은지, 납부지연 일수의 시작일·끝일',
    leads: '신고기한은 피상속인의 거주 구분(decedentType)만 본다. §67④는 상속인이 외국에 주소를 둔 경우도 9개월로 정한다. ⑦ 칸은 입력이 없어 빈 체크다.',
  },
  {
    key: 'payment', title: '㊷~㊺ 납부방법 — 연부연납 · 물납 · 분납 · 신고납부',
    files: 'lib/calc/inheritance-split-payment.ts, lib/tax-engine/credits/installment-split.ts, installment-payment.ts, installment-schedule.ts, payment-in-kind.ts, payment-in-kind-acceptance.ts, components/calc/results/InheritanceTaxResultView.tsx, components/calc/results/useInheritanceResultDerived.ts, components/calc/results/installment/, components/calc/results/payment-in-kind/, components/calc/inheritance/InstallmentInputSection.tsx, PaymentInKindInputSection.tsx, lib/calc/inheritance-validate.ts(분납 한도)',
    law: '상증법 §70·§71·§72·§73·§75(물납 관련 조문 번호는 직접 확인)와 상증령 §66~§75, 개정 부칙의 신청일·상속개시일 기준, 작성방법 17~20',
    focus: '㊷·㊸·㊹·㊺의 합이 ㊶과 맞는지와 사용자가 그 관계를 알 수 있는지, 1천만원·2천만원 경계와 1원 차이, 분납 기준에 ㊱ 면제분 납부세액이 들어가야 하는지, 연부연납·물납·분납을 함께 켠 조합, 기한 후 신고와 납부지연 상태에서의 분납·연부연납 허용, 물납 요건 3가지의 분자·분모와 충당 순서, 연부연납 대상 금액과 첫 회 금액, 분납기한 날짜',
    leads: '㊷와 ㊺는 항상 「—」다. 폼에는 연부연납 신청 여부와 연수 입력이 있는데 수기 작성 안내는 ㊷를 「이 계산기가 받지 않는 칸」으로 적는다. 분납 기준 함수는 결정세액에서 출발해 ㊱을 더하지 않는다.',
  },
  {
    key: 'output', title: '출력 경로 일치 — 화면 · 인쇄 · 개별 PDF · 통합 PDF · 과세 요약 · 이력',
    files: 'components/calc/inheritance/filing-form-9/FilingForm9CoverSection.tsx, FilingForm9PdfDownloadButton.tsx, lib/pdf/InheritanceFilingForm9PdfDocument.tsx, lib/pdf/inheritance-besshi-pages.tsx, lib/pdf/inheritance-gift-pdf-input.ts, lib/pdf/inheritance-summary-rows.ts, lib/pdf/besshi-pdf-styles.ts, lib/pdf/ResultPdfDocument.tsx, lib/print/inheritance-print-sections.ts, components/calc/results/shared/PrintSection.tsx, lib/calc/result-headline-tax.ts, components/history/HistoryDetailDrawer.tsx, components/calc/results/inheritance/InheritanceTaxSummaryCard.tsx, app/globals.css(인쇄 규칙)',
    law: '별지 제9호서식의 용지 규격(A4 1장 앞쪽)과 칸 구성. 나머지는 경로 사이 일치가 기준',
    focus: '같은 결과를 네 경로로 내보내 모든 칸 값·체크·주석이 같은지 표로 비교(화면 렌더와 PDF 요소 트리의 글자를 뽑아 비교), 인자 누락으로 빈칸이 되는 경로, 배부표가 없어서 서식이 통째로 안 나오는 입력과 그때의 안내, 접힌 상태에서 인쇄, 쪽 넘김, 원 숫자(㉑~㊺)와 한자·특수문자의 글꼴, 이력에서 다시 연 결과의 헤드라인·서식, 엔진이 바뀐 뒤 옛 이력 결과로 그릴 때',
    leads: '개별 PDF는 준비 중 probe(테스트용 글꼴)에서 2쪽으로 나왔다. 실제 글꼴 쪽수는 미실측이다. 서식 아래 PDF 주석 제목이 화면과 다른 것은 결정이다(BRIEF §5).',
  },
  {
    key: 'journey', title: '입구와 여정 — 입력 배관 · 시기 · 특수 구성 · 이력 복원',
    files: 'components/calc/InheritanceTaxForm.tsx, components/calc/InheritanceTaxFormErrors.ts, components/calc/inheritance/shared.ts, normalize-restored-form-dates.ts, components/calc/inheritance-tax-save-handler.ts, lib/calc/inheritance-api.ts, lib/calc/inheritance-validate.ts, lib/calc/inheritance-required-inputs.ts, app/api/calc/inheritance/route.ts, lib/validators/의 상속 스키마, lib/storage/(이력 저장·복원·business-key.ts), lib/stores/inheritance-summary.ts',
    law: '상증법 §67·§70의 개정 연혁, 법률 제22150호 부칙(2027.1.1.·2027.7.1.·2028.1.1.), 서식 판본별 시행일',
    focus: '신고서에 찍히는 입력(피상속인 성명·주민번호·주소, 상속인 이름·주민번호·관계, 거주 구분, 신고 상태, 분납·물납·연부연납)을 한 필드씩 폼 → 검증 → 변환 → Zod → Route → 결과뷰 → 서식까지 추적, 계산 뒤 입력을 고치고 다시 계산하지 않았을 때 서식이 새 입력과 옛 결과를 섞는지, 이력 저장 → 「수정」 복원 → 재계산에서 칸이 같은지, 사망일 1999~2028년 경계에서 서식·기한·세율, 특수 구성(상속인 없음·전원 포기·법인만·비거주자·이름 없는 상속인)',
    leads: '서식의 식별정보와 분납·물납액은 결과가 아니라 현재 폼 값에서 오고 세액은 저장된 결과에서 온다. 두 시점이 갈릴 수 있는지 확인 필요.',
  },
]

const SEV = { type: 'string', enum: ['high', 'medium', 'low'] }
const STR = { type: 'string' }
const BOOL = { type: 'boolean' }
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties) })
const arr = (items) => ({ type: 'array', items })

const FINDINGS = obj({
  findings: arr(obj({
    id: { type: 'string', description: 'FF92612-<축>-NN' },
    severity: SEV,
    title: STR,
    cells: { type: 'string', description: '관련 서식 칸 번호. 칸과 무관하면 빈 문자열' },
    location: { type: 'string', description: 'file:line, 여러 곳이면 쉼표로' },
    scenario: { type: 'string', description: '재현에 필요한 입력 전부' },
    actual: { type: 'string', description: '실측값. 못 쟀으면 「미실측」' },
    expected: { type: 'string', description: '기대값과 산식' },
    basis: { type: 'string', description: '서식 작성방법 또는 조문 원문 인용과 시행일. 둘 다 무관하면 그 이유' },
    needsLaw: { type: 'boolean', description: '성립 여부가 법령·서식 해석에 달려 있으면 true' },
    reachable: { type: 'string', description: '화면에서 도달하는 경로, 또는 어느 단계가 막는지' },
    probe: STR,
    confidence: STR,
  })),
  checkedClean: arr(obj({ claim: STR, how: STR })),
  needsConfirmation: arr(STR),
  notCovered: arr(STR),
  handoff: { type: 'array', items: STR, description: '범위 밖에서 만난 의심점 — 위치·증상·넘길 리뷰(세액공제 또는 상속공제)' },
})

const REFUTE = obj({
  verdicts: arr(obj({
    id: STR,
    verdict: { type: 'string', enum: ['confirmed', 'refuted', 'unverified'] },
    severity: SEV,
    reproduced: BOOL,
    evidence: { type: 'string', description: '내가 직접 잰 값과 probe 경로' },
    reason: STR,
    correction: { type: 'string', description: '원 발견에서 고칠 내용. 없으면 빈 문자열' },
  })),
  cleanSample: arr(obj({ claim: STR, holds: BOOL, evidence: STR })),
  missed: arr(obj({ title: STR, location: STR, detail: STR })),
})

const LAW = obj({
  verdicts: arr(obj({
    id: STR,
    verdict: { type: 'string', enum: ['supported', 'contradicted', 'not_applicable', 'unverified'] },
    article: { type: 'string', description: '법령명·조항호·시행일, 서식이면 서식 번호와 개정일' },
    verbatim: { type: 'string', description: '조회한 원문. 못 찾았으면 빈 문자열' },
    reason: STR,
    correction: STR,
  })),
  codeCitations: arr(obj({
    location: STR, claim: STR, ok: BOOL, article: STR, verbatim: STR, effect: { type: 'string', description: '틀렸다면 신고서 값·판정에 주는 영향' },
  })),
})

const TIE = obj({
  verdicts: arr(obj({
    id: STR,
    verdict: { type: 'string', enum: ['confirmed', 'refuted', 'needs_confirmation'] },
    severity: SEV,
    reason: STR,
    evidence: STR,
  })),
})

const GAPS = obj({
  gaps: arr(obj({ key: { type: 'string', description: '영문 소문자·숫자·하이픈' }, title: STR, files: STR, law: STR, focus: STR, why: STR })),
  weakClaims: arr(obj({ id: STR, problem: STR })),
})

const REPORT = obj({
  reportPath: STR,
  confirmed: arr(obj({ no: STR, severity: SEV, title: STR, cells: STR, sourceIds: arr(STR) })),
  needsConfirmation: arr(STR),
  decisionsForUser: arr(STR),
  handoff: arr(STR),
  cleanup: { type: 'string', description: 'probe 이동·삭제 결과와 git status 요약' },
})

const common = `먼저 ${DOC}/BRIEF.md 를 끝까지 읽고 그 규칙을 지켜라. 서식 칸은 ${DOC}/FORM-9.md 를 참고한다. 작업 폴더는 ${W} 이다. 셸 명령은 이 폴더에서 실행하고, 이 폴더 밖에는 쓰지 않는다.`
const axisText = (a) => `축: ${a.key} — ${a.title}\n주요 파일: ${a.files}\n관련 법령·서식: ${a.law}\n집중할 점: ${a.focus}`
const probeDir = (key, role) => `${W}/__tests__/zz-probe-ff9/${key}-${role}/`

const findPrompt = (a) => `${common}

너는 상속세 신고서 본체 리뷰의 발견 담당이다. 다른 담당자들이 다른 축을 동시에 본다.
${axisText(a)}
${a.leads ? `준비 중 눈에 띈 과제(판정하지 않았다. 결함이 아닐 수 있고, 이것만 보면 안 된다): ${a.leads}\n` : ''}
할 일
1. 주요 파일을 처음부터 끝까지 읽고 호출처와 소비처를 grep으로 따라간다. 목록에 없는 파일도 필요하면 읽는다.
2. 이 축에서 값이 갈리는 조건을 표로 만들고, 칸마다 기대값을 서식 작성방법과 법령 원문에서 세운 뒤 probe로 잰다. probe 폴더: ${probeDir(a.key, 'find')}
3. 틀린 칸은 화면에서 도달하는지까지 확인한다.
4. 보고 전에 BRIEF §0 범위와 §5 결정, 기존 anchor 테스트를 대조해 이미 정한 동작인지 확인한다. 범위 밖이면 handoff에만 적는다.
5. 같은 내용을 ${DOC}/findings-${a.key}.md 에 쓴다(발견, 점검했으나 정상, 확인 필요, 보지 못한 것, 넘길 것).

발견 번호는 FF92612-${a.key}-01부터 붙인다. checkedClean에는 실제로 확인한 것만 넣는다. 뒤 단계가 그중 일부를 골라 반증한다.`

const refutePrompt = (a, f) => `${common}

너는 반박 담당이다. 아래 발견이 틀렸다는 것을 보이려고 해라. 발견 담당의 설명과 probe를 믿지 말고 직접 확인한다.
${axisText(a)}

발견마다
1. 인용한 file:line을 열어 실제 코드가 그런지 본다.
2. 직접 새 probe를 짜서 재현한다. 폴더: ${probeDir(a.key, 'refute')} 시료와 기대값도 스스로 세운다. 발견 담당의 probe를 그대로 다시 돌린 것은 재현으로 치지 않는다.
3. 반증 경로를 모두 본다: 앞 단계가 막아 도달하지 않음, 다른 곳에서 보정됨, 의도된 설계(BRIEF §5·코드 주석·anchor 테스트), 이미 고지된 불확실성, 범위 밖(BRIEF §0), 시료나 기대 산식의 오류.
4. 판정: 재현됐고 반증이 모두 실패하면 confirmed, 반증이 성립하면 refuted, 어느 쪽도 증명하지 못하면 unverified. 심각도는 BRIEF §6으로 다시 매긴다.
발견마다 판정을 하나씩 반드시 낸다.

이어서 「점검했으나 정상」 목록에서 신고서의 세액·납부할 금액에 영향이 큰 것부터 최대 6개를 골라 반례를 찾고 cleanSample에 적는다. 그 과정에서 새 결함을 찾으면 missed에 적는다.

발견:
${JSON.stringify(f.findings)}

점검했으나 정상:
${JSON.stringify(f.checkedClean)}`

const lawPrompt = (a, f) => `${common}

너는 법령검증 담당이다. 코드가 아니라 서식과 법령 원문이 판단 기준이다. BRIEF §4대로 KoreanLaw MCP를 불러 직접 조회한다. FORM-9.md와 발견에 적힌 인용문도 원문과 한 글자씩 대조한다.
${axisText(a)}

1. 발견마다: 기대값의 근거가 되는 서식 작성방법과 조문을 그 시나리오의 기준일(상속개시일, 신고일, 신청일 가운데 부칙이 정한 것) 시행본으로 조회하고, 위임이 있으면 시행령·시행규칙까지 따라가고, 부칙의 적용례·경과조치를 확인한다. 원문이 발견을 뒷받침하면 supported, 원문과 어긋나면 contradicted, 법령·서식과 무관한 배관·표시 결함이면 not_applicable, 원문을 확인하지 못했거나 문언이 갈리면 unverified. 조문만으로 갈리면 해석례·판례도 찾는다.
2. codeCitations: 주요 파일의 주석·상수·화면 문구에 적힌 법령·서식 주장(금액, 율, 기간, 시행일, 조·항·호, 칸 번호) 가운데 신고서 값에 영향이 큰 것부터 최대 15개를 골라 원문과 대조한다. 발견 목록에 없는 것을 우선한다. 세액공제·상속공제 계산에 관한 주장은 다른 리뷰 몫이라 고르지 않는다.
발견마다 판정을 하나씩 반드시 낸다. 조회하지 못한 것을 기억으로 채우지 않는다.
계산이 필요하면 ${probeDir(a.key, 'law')} 에 probe를 짜도 된다.

발견:
${JSON.stringify(f.findings)}`

const tiePrompt = (a, items) => `${common}

너는 재판정 담당이다. 아래 항목은 반박 담당과 법령검증 담당의 결론이 갈렸거나 한쪽이 확인하지 못했다. 양쪽 근거를 읽고 갈린 지점을 특정한 뒤, 그 지점을 코드·probe(${probeDir(a.key, 'tie')})·서식과 법령 원문으로 직접 확인해 결론을 낸다. 확인되지 않으면 needs_confirmation으로 두고 무엇을 확인해야 하는지 적는다.
${axisText(a)}

항목:
${JSON.stringify(items)}`

// 누락된 판정은 반박이 아니라 「미검증」으로 남긴다.
const byId = (r) => new Map(((r && r.verdicts) || []).map((v) => [v.id, v]))
function needsTie(r, l) {
  if (!r || !l) return true
  if (r.verdict === 'unverified' || l.verdict === 'unverified') return true
  if (r.verdict === 'confirmed' && l.verdict === 'contradicted') return true
  return r.verdict === 'refuted' && l.verdict === 'supported'
}
function decide(r, l, t) {
  if (t) return t.verdict === 'needs_confirmation' ? '확인 필요' : t.verdict === 'confirmed' ? '확정' : '기각'
  if (needsTie(r, l)) return '미검증'
  return r.verdict === 'confirmed' ? '확정' : '기각'
}

async function verify(axis, found) {
  const [refute, law] = await parallel([
    () => agent(refutePrompt(axis, found), { label: `refute:${axis.key}`, phase: 'Refute', model: VERIFIER, schema: REFUTE }),
    () => agent(lawPrompt(axis, found), { label: `law:${axis.key}`, phase: 'Law', model: VERIFIER, schema: LAW }),
  ])
  const R = byId(refute), L = byId(law)
  const split = found.findings.filter((f) => needsTie(R.get(f.id), L.get(f.id)))
  let tie = null
  if (split.length) {
    const items = split.map((f) => ({ finding: f, refute: R.get(f.id) || '판정 없음', law: L.get(f.id) || '판정 없음' }))
    tie = await agent(tiePrompt(axis, items), { label: `tie:${axis.key}`, phase: 'Tiebreak', model: VERIFIER, schema: TIE }).catch(() => null)
  }
  const T = byId(tie)
  const merged = found.findings.map((f) => {
    const r = R.get(f.id), l = L.get(f.id), t = T.get(f.id)
    return { ...f, axis: axis.key, refute: r || null, law: l || null, tiebreak: t || null, status: decide(r, l, t) }
  })
  const failedRoles = [!refute && 'refute', !law && 'law', split.length && !tie && 'tiebreak'].filter(Boolean)
  const count = (s) => merged.filter((m) => m.status === s).length
  log(`${axis.key}: 발견 ${merged.length} → 확정 ${count('확정')} · 기각 ${count('기각')} · 확인 필요 ${count('확인 필요')} · 미검증 ${count('미검증')}${failedRoles.length ? ` · 끝나지 않은 역할 ${failedRoles.join(', ')}` : ''}`)
  return {
    axis: axis.key, title: axis.title, findings: merged,
    checkedClean: found.checkedClean, needsConfirmation: found.needsConfirmation, notCovered: found.notCovered, handoff: found.handoff,
    cleanSample: (refute && refute.cleanSample) || [], missed: (refute && refute.missed) || [],
    badCitations: ((law && law.codeCitations) || []).filter((c) => !c.ok),
    failedRoles,
  }
}

const review = (axes) => pipeline(
  axes,
  (a) => agent(findPrompt(a), { label: `find:${a.key}`, phase: 'Find', schema: FINDINGS }),
  (found, a) => {
    if (!found) throw new Error(`find:${a.key} 결과 없음`)
    return verify(a, found)
  },
)

const opts = args && typeof args === 'object' ? args : {}
const only = Array.isArray(opts.only) ? opts.only : null
const unknown = (only || []).filter((k) => !AXES.some((a) => a.key === k))
if (unknown.length) throw new Error(`없는 축: ${unknown.join(', ')}`)
const axes = only ? AXES.filter((a) => only.includes(a.key)) : AXES
if (only) log(`일부 축만 실행: ${axes.map((a) => a.key).join(', ')} — 나머지 ${AXES.length - axes.length}개 축은 보지 않는다`)
const reportFile = only ? `report-${axes.map((a) => a.key).join('-')}.md` : 'report.md'

const first = await review(axes)
const done = first.filter(Boolean)
const failedAxes = axes.filter((_, i) => !first[i]).map((a) => a.key)
if (failedAxes.length) log(`끝나지 않은 축: ${failedAxes.join(', ')}`)
if (!done.length) return { error: '끝난 축이 없다', failedAxes }

phase('Critic')
const critic = await agent(`${common}

너는 빠진 것을 찾는 담당이다. 아래는 상속세 신고서 본체 리뷰 1차 결과다. 결함을 새로 찾는 것이 아니라 이 리뷰가 보지 못한 곳을 찾는다.
- 본체 칸 ①~㊺를 하나씩 짚어, 어느 축도 값의 원천까지 확인하지 않은 칸을 먼저 찾는다. 이어서 축 사이 경계, notCovered, 근거 없이 정상이라고 한 항목, 반박 담당의 missed, 법령검증 담당이 찾은 틀린 인용(badCitations)을 본다.
- 보충 조사가 필요한 것을 중요한 순서로 최대 ${MAX_GAPS}개 gaps에 낸다. missed와 신고서 값에 영향이 있는 badCitations는 우선 포함한다. 각 gap에는 볼 파일·법령·집중할 점을 적는다. BRIEF §0에서 다른 리뷰 몫인 것은 넣지 않는다. 필요 없으면 빈 배열로 둔다.
- 근거가 약한 확정 항목은 weakClaims에 적는다.

결과:
${JSON.stringify({ done, failedAxes })}`, { label: 'critic', phase: 'Critic', schema: GAPS })

let extra = []
const allGaps = (critic && critic.gaps) || []
const gaps = opts.supplement === false ? [] : allGaps.slice(0, MAX_GAPS).map((g, i) => ({ ...g, key: `gap${i + 1}-${g.key}` }))
if (allGaps.length > gaps.length) log(`보충 후보 ${allGaps.length}개 중 ${gaps.length}개만 조사한다. 제외: ${allGaps.slice(gaps.length).map((g) => g.title).join(' / ')}`)
if (gaps.length) extra = await review(gaps)
const failedGaps = gaps.filter((_, i) => !extra[i]).map((g) => g.title)

phase('Report')
const payload = {
  results: [...done, ...extra.filter(Boolean)],
  failedAxes, failedGaps,
  skippedAxes: AXES.filter((a) => !axes.includes(a)).map((a) => a.key),
  skippedGaps: allGaps.slice(gaps.length),
  weakClaims: (critic && critic.weakClaims) || [],
  criticRan: Boolean(critic),
}
const report = await agent(`${common}

너는 통합 보고서 담당이다. ${DOC}/${reportFile} 를 쓴다. 형식은 ${W}/docs/review/one-house-exemption-2026-12-22/report.md 를 따른다(기준 커밋·방법·한눈에 보기 표·항목별 위치/재현표/근거/수정 방향·사용자 결정이 필요한 것·보지 못한 것). 여기에 「서식 칸별 점검표」(①~㊺마다 확인함·결함·확인 필요·보지 못함)를 더한다.

규칙
- status가 「확정」인 것만 결함으로 센다. 「미검증」과 「확인 필요」는 따로 모으고 결함 수에 넣지 않는다. 「기각」은 번호와 이유 한 줄만 적는다.
- 같은 원인은 하나로 합치고 원래 번호를 모두 적는다. 최종 번호는 N-01부터 심각도 순으로 붙인다.
- 반박 담당이 고친 내용(correction)과 다시 매긴 심각도, 재판정 결과를 반영한다. weakClaims에 오른 항목은 근거를 직접 다시 확인한 뒤 싣는다.
- 위치(file:line)는 적기 전에 열어 확인한다. 실측하지 않은 값은 「미실측」이라고 적는다.
- 수정 방향은 BRIEF §5의 결정과 맞는지 대조한다. 코드를 고치지 않는다.
- handoff는 세액공제 리뷰로 넘길 것과 상속공제 리뷰로 넘길 것으로 나눠 적는다. 결함 수에 넣지 않는다.
- 끝나지 않은 축·역할(failedAxes·failedGaps·failedRoles), 건너뛴 축과 보충 후보를 「보지 못한 것」에 빠짐없이 적는다.

보고서를 쓴 뒤 정리: ${W}/__tests__/zz-probe-ff9/ 아래 probe를 ${DOC}/evidence/<축>-<역할>/ 로 옮기면서 이름 끝에 .txt를 붙이고, zz-probe-ff9 폴더를 지운다. git status --short 로 운영 코드 변경이 없는지 확인한다. 변경이 있으면 되돌리지 말고 cleanup에 그대로 적는다. 커밋하지 않는다.

자료:
${JSON.stringify(payload)}`, { label: 'report', phase: 'Report', schema: REPORT })

return report || { error: '보고서 단계 실패 — 아래 자료로 다시 쓴다', payload }
