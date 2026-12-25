export const meta = {
  name: 'inheritance-tax-credit-review',
  description: '상속세 세액공제(상증법 §28·§29·§30·§69 등) 코드 리뷰 — 발견 10축 → Fable 반박·법령검증·재판정 → 보충 → 통합 보고서',
  phases: [
    { title: 'Find', detail: '10개 축에서 결함 후보 찾기 (메인 모델)' },
    { title: 'Refute', detail: '축마다 재현 probe와 반박, 정상 목록 표본 반증', model: 'fable' },
    { title: 'Law', detail: '축마다 조문·시행본·부칙을 따로 조회', model: 'fable' },
    { title: 'Tiebreak', detail: '반박과 법령검증이 갈린 것만 재판정', model: 'fable' },
    { title: 'Critic', detail: '빠진 범위와 확인 안 된 주장 찾기 (메인 모델)' },
    { title: 'Report', detail: '통합 보고서 작성과 probe 정리 (메인 모델)' },
  ],
}

// 실행: Workflow({ scriptPath: '<이 파일>' })
// 일부 축만: args = { only: ['gift-credit', 'filing'] }  (보충 라운드 끄기: args = { supplement: false })
const W = '<저장소>/.claude/worktrees/twinkly-orbiting-eich'
const DOC = `${W}/docs/review/inheritance-tax-credit-2026-12`
const VERIFIER = 'fable' // 사용자 지시: 반박·법령검증·재판정은 Fable 고정. 발견은 model을 지정하지 않아 메인 모델을 따른다
const MAX_GAPS = 4

// leads = 준비 중 코드를 읽다가 눈에 띈 확인 과제(미판정). 발견 담당에게만 주고 검증 담당에게는 주지 않는다.
const AXES = [
  {
    key: 'gift-credit', title: '증여세액공제 §28 요약 계산 · 조특법 특례 증여세 공제',
    files: 'lib/tax-engine/inheritance-gift-tax-credit.ts(calcGiftTaxCredit·calcInheritanceTaxCredits), lib/tax-engine/inheritance-gift-credit-heir-limit.ts, inheritance-gift-credit-proviso.ts, inheritance-gift-credit-value-ratio.ts, inheritance-prior-gift-donee-key.ts, lib/tax-engine/special-treatment-citation.ts, lib/tax-engine/inheritance-tax.ts(STEP 11~13.5), isWithin13Cutoff(inheritance-gift-common.ts)',
    law: '상증법 §13·§28과 개정 연혁(2000.12.29.·2015.12.15.·2019.12.31.)·부칙, 상증령 §20의4·§3, 조특법 §30의5·§30의6의 상속세 연결 항(시기별 항 번호), 국세기본법 §26의2',
    focus: '전단·후단 한도가 갈리는 수증자 구분(상속인·수유자·포기자·대습·비상속인·영리법인), 한 사람이 여러 번 받은 경우, 과세가액 5억원 경계, 만료 증여와 정상 증여가 섞인 경우, 특례와 일반이 섞인 경우의 순서와 상한, 과세표준이 0이거나 증여 과세표준보다 작은 경우, 배부 뒤 재계산에서 값이 바뀌는 조건',
    leads: ['calcInheritanceTaxCredits에서 remainingTax = 산출세액 + 할증 − 일반 공제 − 특례 공제가 음수가 될 수 있는 입력이 있는지, 있으면 외국납부세액공제의 Math.min이 음수를 돌려주는지'],
  },
  {
    key: 'prior-gift-tax', title: '사전증여의 증여세액·과세표준이 만들어지는 경로',
    files: 'lib/calc/prior-gift-auto-tax.ts, prior-gift-auto-tax-special.ts, prior-gift-round-tax.ts, prior-gift-manual-row-rule.ts, prior-gift-corporate-rule.ts, prior-gift-lookup-inheritance.ts, lib/tax-engine/inheritance-prior-gift-taxbase.ts, lib/tax-engine/deductions/prior-gift-window-caps.ts, components/calc/PriorGiftInput.tsx, components/calc/prior-gift/',
    law: '상증법 §28①(증여 당시의 증여세산출세액), §13·§47·§53·§53의2·§55·§56·§57·§58과 시기별 공제액·세율·부칙',
    focus: '공제할 금액이 산출세액인지 납부·결정세액인지와 화면 문구, 증여일별 세율표와 공제액, 세대생략 할증이 붙은 증여, 감정평가수수료·재해손실공제가 있던 증여, 자동값과 직접 입력의 전환, 앞 회차를 고치거나 지운 뒤 뒤 회차 값, 이력 불러오기가 채우는 값, 요약과 배부가 같은 과세표준을 쓰는지',
    leads: ['화면의 「기납부 증여세」 문구와 이력 불러오기가 §28① 괄호의 「증여세산출세액」을 가리키는지, 신고세액공제 뒤 금액을 넣게 하는지'],
  },
  {
    key: 'foreign', title: '외국납부세액공제 §29',
    files: 'lib/tax-engine/credits/foreign-tax-credit.ts, lib/tax-engine/inheritance-gift-tax-credit.ts(§29 구간), components/calc/inheritance/Step4Deductions.tsx(외국납부 블록), components/calc/InheritanceTaxForm.tsx(buildInput), lib/calc/inheritance-validate.ts(§29 검증), lib/validators/property-valuation-input.ts, 결과 카드 components/calc/TaxCreditBreakdownCard.tsx',
    law: '상증법 §29와 개정 연혁, 상증령 §21, 상증령의 외화 환산 규정, 조세조약과의 관계, 제출서류 규정, 상증법 §1·§3(과세 대상 재산의 범위)',
    focus: '비거주자 피상속인, 외국 과세표준이 국내 과세표준보다 큰 경우, 과세표준 0, 외국세액만 넣고 과세표준을 비운 경우의 고지, 국외 재산이 재산 목록에 없는데 공제만 넣은 경우, 여러 나라, 사전증여된 국외 재산, 신고세액공제 기준과의 순서',
    leads: ['calcInheritanceTaxCredits의 인자에는 피상속인 거주 구분이 없다 — 비거주자 선택 상태에서 외국납부 칸이 열리고 공제가 되는지', '화면에서 외국세액만 넣으면 공제가 0이 되는데 결과 화면이 이유를 알려 주는지'],
  },
  {
    key: 'reinherit', title: '단기재상속공제 §30',
    files: 'lib/tax-engine/credits/short-term-reinheritance.ts, components/calc/inheritance/ShortTermReinheritSection.tsx, lib/calc/inheritance-required-inputs.ts(shortTermReinheritIssue), lib/calc/inheritance-deduction-checklist.ts, components/calc/InheritanceTaxForm.tsx(buildInput), 결과 카드 components/calc/TaxCreditBreakdownCard.tsx',
    law: '상증법 §30의 2003·2016·2020년 전후 시행본과 부칙(법률 제6780호·제16846호 등), 관련 시행령, 집행기준 30-22-1, 심판례·해석례',
    focus: '재상속 기간 구간의 경계일(윤년·말일·같은 날), 시기별 재상속분 재산가액 정의, 전의 상속재산가액에 가산 증여재산이 들어가는지와 화면 안내, 1차 상속이 둘 이상인 경우, 1차에서 상속인·수유자가 아니었던 경우, 재산 가액이 줄거나 일부만 남은 경우, 일부 칸만 채웠을 때의 결과, 상한과 §28·§29의 순서',
    leads: [
      '구 §30② 단서(2019.12.25. 시행본, BRIEF §4)를 다루는 코드를 §30 관련 파일에서 찾지 못했다 — 이 단서가 있던 기간과 세액 영향',
      '현행 §30①은 전의 상속재산에 가산 증여재산을 포함한다고 적는데 화면 안내는 「1차 총상속재산(채무공제 전, 과세가액 아님)」이다',
      '1차 상속개시일만 넣거나, 1차 상속개시일과 산출세액만 넣은 경우 shortTermReinheritIssue가 무엇을 돌려주고 엔진이 얼마를 공제하는지',
    ],
  },
  {
    key: 'filing', title: '신고세액공제 §69① · 신고 상태 · 가산세와의 연결',
    files: 'lib/tax-engine/credits/filing-credit.ts, lib/tax-engine/inheritance-gift-tax-credit.ts(§69 구간), lib/tax-engine/inheritance-tax.ts(STEP 10.5~12.6), lib/tax-engine/inheritance-cultural-heritage-deferral.ts, lib/calc/inheritance-gift-filing-penalty-input.ts, lib/calc/inheritance-gift-filing-deadline.ts, lib/tax-engine/inheritance-gift-penalty.ts, components/calc/inheritance/Step4Deductions.tsx(신고 상태)',
    law: '상증법 §67·§69(현행·2028.1.1. 시행본)와 율 개정 부칙(법률 제14388호·2017.12.19. 개정), 상증령 §65의2, 국세기본법 §47의2~§48, 상증법 §70·§74',
    focus: '율이 바뀌는 상속개시일의 전날·당일, 기준에서 빼는 항목과 순서, 과소신고·수정신고에서 공제 대상이 되는 산출세액, 기한 후 신고·무신고 전환 뒤 남는 값, 연장된 신고기한·외국 주소 9개월, 징수유예가 기준보다 큰 경우, 공제 뒤 세액이 가산세·분납·연부연납 기준으로 이어지는 값',
    leads: [
      '상증령 §65의2(BRIEF §4)를 인용하는 코드가 lib·components·app에 없다 — 기한 내 신고 + 과소신고(isUnderReported·originalFiledTax) 입력에서 신고세액공제 기준이 신고한 과세표준분인지 결정된 세액 전체인지',
      'components/calc/inheritance/InheritanceReviewSummary.tsx:110은 율을 「신고세액공제 3%」로 고정해 적는다',
      '제67조제6항에 따른 재신고(2028.1.1. 시행)를 받는 입력이나 안내가 있는지',
    ],
  },
  {
    key: 'corporate', title: '영리법인 면제 §3의2② · 영리법인 사전증여 공제',
    files: 'lib/tax-engine/inheritance-corporate-exemption-step.ts, lib/tax-engine/inheritance-corporate-exemption.ts, lib/tax-engine/inheritance-allocation-corporate.ts, lib/calc/prior-gift-corporate-rule.ts, components/calc/inheritance/CorporateHeirFields.tsx, components/calc/results/CorporateExemptionSection.tsx, components/calc/results/allocation-breakdown/CorporateGiftCreditDetailCard.tsx, lib/validators/의 영리법인 규칙',
    law: '상증법 §3의2②와 구 §3의 연혁·부칙, 상증령 §3②(2026.2.27. 개정 전후)와 부칙, 집행기준 13-0-5·28-0-2, 상증칙 별지 제9호서식 부표 5와 작성방법',
    focus: '유증과 사전증여를 함께 받은 법인, 법인이 둘 이상, 증여 당시 산출세액과 한도의 비교, 지분상당액 산식과 주주 범위의 시기 구분, 면제액이 신고세액공제 기준·결정세액·배부 대상 산출세액에서 각각 한 번만 빠지는지, 비영리법인과의 구분, 과세가액 5억원 이하·만료 증여',
    leads: ['상증법 §3의2②의 2025.12.23. 개정과 상증령 §3②의 2026.2.27. 개정(BRIEF §4)에 따라 주주 범위와 산식이 상속개시일별로 갈리는지, 화면이 고를 수 있는 주주 관계가 그 범위와 맞는지'],
  },
  {
    key: 'allocation', title: '세액공제의 상속인별 배부와 요약 정합',
    files: 'lib/tax-engine/inheritance-allocation.ts, inheritance-allocation-aggregate.ts, inheritance-allocation-other-credits.ts, inheritance-allocation-filing-credit.ts, inheritance-allocation-manual-non-heir.ts, inheritance-allocation-cultural-deferral.ts, inheritance-allocation-corporate.ts, inheritance-summary-reconcile.ts, inheritance-tax.ts(STEP 13~13.5)',
    law: '상증법 §3의2①·§27·§28②·§69①, 상증령 §3①·§20의4, 집행기준 28-20의4-1·28-20의4-2, 관련 해석례',
    focus: '무작위 입력을 많이 만들어 BRIEF §3의 등식을 확인하고 깨지는 최소 입력을 찾기, 음수 몫·0원 몫, 반올림 잔차를 받는 사람의 재계산이 다른 공제에 반영되는지, 공제 네 가지가 함께 있는 경우, 배부를 두 번 돌린 결과가 안정되는지, 경고가 뜨는 조건과 문구가 맞는지, 상속인 순서를 바꿨을 때 결과',
    leads: [],
  },
  {
    key: 'plumbing', title: '입력 배관 — 폼·검증·변환·Zod·Route',
    files: 'components/calc/InheritanceTaxForm.tsx, components/calc/InheritanceTaxFormErrors.ts, components/calc/inheritance/Step4Deductions.tsx, Step4DeductionChecklist.tsx, Step4DeductionGroup.tsx, shared.ts, InheritanceReviewSummary.tsx, normalize-restored-form-dates.ts, lib/calc/inheritance-api.ts, inheritance-validate.ts, inheritance-required-inputs.ts, inheritance-deduction-checklist.ts, lib/validators/property-valuation-input.ts, lib/validators/prior-gift-schema.ts, lib/validators/inheritance-gift-required-refines.ts, app/api/calc/inheritance/route.ts, lib/stores/inheritance-summary.ts',
    law: '법령보다 단계 사이 일치가 중심. 술어 자체의 근거는 해당 조문을 확인',
    focus: '세액공제 관련 필드 전부를 표로 만들어 폼 → ⑧ → ④ → ⑫ → ⑭ → 엔진까지 한 필드씩 추적, 침묵 제거(strip)와 기본값 차이, creditInput.priorGifts와 preGiftsWithin10Years가 갈리는 입력, 체크리스트를 끈 뒤 남은 값, 0과 빈칸의 구분, 화면은 통과하고 서버가 막거나 그 반대인 조합, 날짜 문자열 비교, 사이드바·검토 요약과 결과의 어긋남',
    leads: ['Zod에서 foreignTaxPaid·foreignInheritanceTaxBase·shortTermReinheritTaxPaid에는 정수 조건이 없고 나머지 금액 칸에는 있다 — 소수가 도달하는 입력이 실제로 있는지'],
  },
  {
    key: 'display-forms', title: '결과 카드 · 산식 · 신고서식 · PDF',
    files: 'components/calc/TaxCreditBreakdownCard.tsx, components/calc/results/allocation-breakdown/, components/calc/results/HeirAllocationSummaryTable.tsx, lib/calc/heir-allocation-summary.ts, heir-allocation-summary-final-rows.ts, components/calc/results/inheritance/, components/calc/results/InheritanceFilingFormTable.tsx, lib/calc/filing-form-9-data.ts, lib/calc/besshi-buppyo-2-data.ts, components/calc/inheritance/filing-form-9/, lib/pdf/InheritanceFilingForm9PdfDocument.tsx, lib/pdf/inheritance-besshi-pages.tsx, lib/pdf/inheritance-summary-rows.ts, lib/pdf/sections/inheritance-heir-allocation-section.tsx, lib/calc/inheritance-result-warnings.ts, lib/tax-engine/legal-codes/inheritance-gift.ts(TAX_CREDIT)',
    law: '상증칙 별지 제9호서식과 부표(현행본)의 세액공제 칸·작성방법, 화면에 적힌 조문 인용 전부',
    focus: '화면 산식에 숫자를 넣으면 표시된 결과가 나오는지, 카드·집계표·서식·PDF 네 곳의 같은 공제 값이 같은지, 공제가 0원일 때 이유 표시, 한도에 걸렸을 때, 상속개시일이 옛날인데 현행 율·조문을 적는 곳, 서식 칸 번호와 공제 항목의 대응, 특례 증여세와 외국납부·단기재상속이 서식의 어느 칸에 들어가는지, 옛 이력(echo 없음)을 열었을 때, 인쇄에서 빠지는 내용',
    leads: [],
  },
  {
    key: 'entry-journey', title: '입구와 여정 — 상속개시일 연혁 · 공제 조합 · 이력 복원',
    files: '위 축들의 파일을 여정 단위로 본다. components/calc/InheritanceTaxForm.tsx, lib/tax-engine/inheritance-tax.ts, lib/calc/inheritance-split-payment.ts, lib/calc/prior-gift-lookup-inheritance.ts, components/calc/results/useInheritanceResultDerived.ts, lib/storage/',
    law: '상증법 §26·§28·§29·§30·§69의 1997년 이후 시행본과 부칙, 법률 제22150호(2027.1.1.·2027.7.1.·2028.1.1. 시행)와 부칙',
    focus: '상속개시일을 1997~2028년으로 바꿔 가며 공제별 규정이 바뀌는 날의 전날·당일을 표로 재기(엔진 상수와 부칙 대조), 비거주자·전원 포기·수유자만·영리법인만·미성년 대습 같은 특수 구성, 네 공제가 함께 걸릴 때 순서와 합계, 과세표준 0원·과세최저한, 공제 뒤 세액이 분납·연부연납·물납으로 이어지는 값, 계산 → 이력 저장 → 「수정」 복원 → 재계산에서 값이 같은지, 상속인·사전증여를 고치거나 지운 뒤 공제 입력이 남는지',
    leads: ['법률 부칙에 2000.1.1. 전 증여분을 합산할 때의 종전 세율 안분이 있고 코드 주석(inheritance-tax.ts)은 구현하지 않았다고 적는다 — 화면이 이 사실을 알리는지'],
  },
]

const SEV = { type: 'string', enum: ['high', 'medium', 'low'] }
const STR = { type: 'string' }
const BOOL = { type: 'boolean' }
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties) })
const arr = (items) => ({ type: 'array', items })

const FINDINGS = obj({
  findings: arr(obj({
    id: { type: 'string', description: 'CRD2612-<축>-NN' },
    severity: SEV,
    title: STR,
    location: { type: 'string', description: 'file:line, 여러 곳이면 쉼표로' },
    scenario: { type: 'string', description: '재현에 필요한 입력 전부' },
    actual: { type: 'string', description: '실측값. 못 쟀으면 「미실측」' },
    expected: { type: 'string', description: '기대값과 산식' },
    lawBasis: { type: 'string', description: '조회한 원문 인용과 시행일. 법령과 무관하면 그 이유' },
    needsLaw: { type: 'boolean', description: '성립 여부가 법령 해석에 달려 있으면 true' },
    reachable: { type: 'string', description: '화면에서 도달하는 경로, 또는 어느 단계가 막는지' },
    probe: STR,
    confidence: STR,
  })),
  leadResults: arr(obj({ lead: STR, result: { type: 'string', description: '결함이면 발견 번호, 아니면 확인한 내용' } })),
  checkedClean: arr(obj({ claim: STR, how: STR })),
  needsConfirmation: arr(STR),
  notCovered: arr(STR),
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
    article: { type: 'string', description: '법령명·조항호·시행일' },
    verbatim: { type: 'string', description: '조회한 원문. 못 찾았으면 빈 문자열' },
    reason: STR,
    correction: STR,
  })),
  codeCitations: arr(obj({
    location: STR, claim: STR, ok: BOOL, article: STR, verbatim: STR, effect: { type: 'string', description: '틀렸다면 세액·판정 영향' },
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
  confirmed: arr(obj({ no: STR, severity: SEV, title: STR, sourceIds: arr(STR) })),
  needsConfirmation: arr(STR),
  decisionsForUser: arr(STR),
  cleanup: { type: 'string', description: 'probe 이동·삭제 결과와 git status 요약' },
})

const common = `먼저 ${DOC}/BRIEF.md 를 끝까지 읽고 그 규칙을 지켜라. 작업 폴더는 ${W} 이다. 셸 명령은 이 폴더에서 실행하고, 이 폴더 밖에는 쓰지 않는다.`
const axisText = (a) => `축: ${a.key} — ${a.title}\n주요 파일: ${a.files}\n관련 법령: ${a.law}\n집중할 점: ${a.focus}`
const probeDir = (key, role) => `${W}/__tests__/zz-probe-crd/${key}-${role}/`
const leadText = (a) => (a.leads && a.leads.length)
  ? `\n준비 단계에서 눈에 띈 확인 과제(판정 안 됨 — 결함이라고 전제하지 말고 하나씩 재서 leadResults에 결과를 적는다. 이것만 보고 끝내지 않는다):\n${a.leads.map((l) => `- ${l}`).join('\n')}\n`
  : ''

const findPrompt = (a) => `${common}

너는 상속세 세액공제 코드 리뷰의 발견 담당이다. 다른 담당자들이 다른 축을 동시에 본다(${AXES.filter((x) => x.key !== a.key).map((x) => x.title).join(' / ')}). 다른 축의 결함을 보게 되면 적되, 맡은 축을 먼저 끝낸다.
${axisText(a)}
${leadText(a)}
할 일
1. 주요 파일을 처음부터 끝까지 읽고 호출처와 소비처를 grep으로 따라간다. 목록에 없는 파일도 필요하면 읽는다.
2. 이 축에서 갈리는 조건(상속개시일·증여일·상속인 구성·금액 경계·신고 상태·토글)을 표로 만들고, 칸마다 기대값을 법령 원문에서 세운 뒤 probe로 잰다. probe 폴더: ${probeDir(a.key, 'find')}
3. 틀린 칸은 화면에서 도달하는지까지 확인한다.
4. 보고 전에 BRIEF §5와 기존 anchor 테스트를 대조해 이미 정한 동작인지 확인한다.
5. 같은 내용을 ${DOC}/findings-${a.key}.md 에 쓴다(발견, 점검했으나 정상, 확인 필요, 보지 못한 것).

발견 번호는 CRD2612-${a.key}-01부터 붙인다. checkedClean에는 실제로 확인한 것만 넣는다. 뒤 단계가 그중 일부를 골라 반증한다. 확인 과제가 없으면 leadResults는 빈 배열로 둔다.`

const refutePrompt = (a, f) => `${common}

너는 반박 담당이다. 아래 발견이 틀렸다는 것을 보이려고 해라. 발견 담당의 설명과 probe를 믿지 말고 직접 확인한다.
${axisText(a)}

발견마다
1. 인용한 file:line을 열어 실제 코드가 그런지 본다.
2. 직접 새 probe를 짜서 재현한다. 폴더: ${probeDir(a.key, 'refute')} 시료와 기대값도 스스로 세운다. 발견 담당의 probe를 그대로 다시 돌린 것은 재현으로 치지 않는다.
3. 반증 경로를 모두 본다: 앞 단계가 막아 도달하지 않음, 뒤 단계(배부 뒤 재계산·정합)에서 보정됨, 의도된 설계(BRIEF §5·코드 주석·anchor 테스트), 이미 고지된 불확실성, 시료나 기대 산식의 오류.
4. 판정: 재현됐고 반증이 모두 실패하면 confirmed, 반증이 성립하면 refuted, 어느 쪽도 증명하지 못하면 unverified. 심각도는 BRIEF §6으로 다시 매긴다.
발견마다 판정을 하나씩 반드시 낸다.

이어서 「점검했으나 정상」 목록에서 세액에 영향이 큰 것부터 최대 6개를 골라 반례를 찾고 cleanSample에 적는다. 그 과정에서 새 결함을 찾으면 missed에 적는다.

발견:
${JSON.stringify(f.findings)}

점검했으나 정상:
${JSON.stringify(f.checkedClean)}`

const lawPrompt = (a, f) => `${common}

너는 법령검증 담당이다. 코드가 아니라 법령 원문이 판단 기준이다. BRIEF §4대로 KoreanLaw MCP를 불러 직접 조회한다. 발견에 적힌 인용문도 원문과 한 글자씩 대조한다.
${axisText(a)}

1. 발견마다: 기대값의 근거 조문을 그 시나리오의 상속개시일(증여세는 증여일) 기준 시행본으로 조회하고, 위임이 있으면 시행령·시행규칙까지 따라가고, 부칙의 적용례·경과조치를 확인한다. 원문이 발견을 뒷받침하면 supported, 원문과 어긋나면 contradicted, 법령과 무관한 배관·표시 결함이면 not_applicable, 원문을 확인하지 못했거나 문언이 갈리면 unverified. 조문만으로 갈리면 해석례·판례도 찾는다.
2. codeCitations: 주요 파일의 주석·상수·화면 문구에 적힌 법령 주장(금액, 율, 기간, 시행일, 조·항·호) 가운데 세액에 영향이 큰 것부터 최대 15개를 골라 원문과 대조한다. 발견 목록에 없는 것을 우선한다.
발견마다 판정을 하나씩 반드시 낸다. 조회하지 못한 것을 기억으로 채우지 않는다.
계산이 필요하면 ${probeDir(a.key, 'law')} 에 probe를 짜도 된다.

발견:
${JSON.stringify(f.findings)}`

const tiePrompt = (a, items) => `${common}

너는 재판정 담당이다. 아래 항목은 반박 담당과 법령검증 담당의 결론이 갈렸거나 한쪽이 확인하지 못했다. 양쪽 근거를 읽고 갈린 지점을 특정한 뒤, 그 지점을 코드·probe(${probeDir(a.key, 'tie')})·법령 원문으로 직접 확인해 결론을 낸다. 확인되지 않으면 needs_confirmation으로 두고 무엇을 확인해야 하는지 적는다.
${axisText(a)}

항목:
${JSON.stringify(items)}`

// 누락된 판정은 반박이 아니라 「미검증」으로 남긴다.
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
const byId = (r) => new Map(((r && r.verdicts) || []).map((v) => [v.id, v]))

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
    const r = R.get(f.id) || null, l = L.get(f.id) || null, t = T.get(f.id) || null
    return { ...f, axis: axis.key, refute: r, law: l, tiebreak: t, status: decide(r, l, t) }
  })
  const count = (s) => merged.filter((m) => m.status === s).length
  log(`${axis.key}: 발견 ${merged.length} → 확정 ${count('확정')} · 기각 ${count('기각')} · 확인 필요 ${count('확인 필요')} · 미검증 ${count('미검증')}`)
  return {
    axis: axis.key, title: axis.title, findings: merged,
    leadResults: found.leadResults, checkedClean: found.checkedClean,
    needsConfirmation: found.needsConfirmation, notCovered: found.notCovered,
    cleanSample: (refute && refute.cleanSample) || [], missed: (refute && refute.missed) || [],
    badCitations: ((law && law.codeCitations) || []).filter((c) => !c.ok),
    failedRoles: [!refute && 'refute', !law && 'law', split.length && !tie && 'tiebreak'].filter(Boolean),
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

const first = await review(axes)
const done = first.filter(Boolean)
const failedAxes = axes.filter((_, i) => !first[i]).map((a) => a.key)
if (failedAxes.length) log(`끝나지 않은 축: ${failedAxes.join(', ')}`)
if (!done.length) return { error: '끝난 축이 없다', failedAxes }

phase('Critic')
const critic = await agent(`${common}

너는 빠진 것을 찾는 담당이다. 아래는 상속세 세액공제 리뷰 1차 결과다. 결함을 새로 찾는 것이 아니라 이 리뷰가 보지 못한 곳을 찾는다.
- 축 사이 경계(공제 여러 개가 함께 걸리는 경우, 요약 → 배부 → 서식·분납으로 이어지는 곳), notCovered, 근거 없이 정상이라고 한 항목, 반박 담당의 missed, 법령검증 담당이 찾은 틀린 인용(badCitations), 끝나지 않은 축을 본다.
- 보충 조사가 필요한 것을 중요한 순서로 최대 ${MAX_GAPS}개 gaps에 낸다. missed와 세액에 영향이 있는 badCitations는 우선 포함한다. 각 gap에는 볼 파일·법령·집중할 점을 적는다. 필요 없으면 빈 배열로 둔다.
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
// 축을 나눠 여러 번 돌려도 앞 보고서를 덮어쓰지 않는다
const reportName = only ? `report-${only.join('-')}.md` : 'report.md'
const payload = {
  results: [...done, ...extra.filter(Boolean)],
  failedAxes, failedGaps,
  skippedAxes: AXES.filter((a) => !axes.includes(a)).map((a) => a.key),
  skippedGaps: allGaps.slice(gaps.length),
  weakClaims: (critic && critic.weakClaims) || [],
  criticRan: Boolean(critic),
}
const report = await agent(`${common}

너는 통합 보고서 담당이다. ${DOC}/${reportName} 를 쓴다. 형식은 ${W}/docs/review/one-house-exemption-2026-12-22/report.md 를 따른다(기준 커밋·방법·한눈에 보기 표·항목별 위치/재현표/법령 근거/수정 방향·사용자 결정이 필요한 것·보지 못한 것).

규칙
- status가 「확정」인 것만 결함으로 센다. 「미검증」과 「확인 필요」는 따로 모으고 결함 수에 넣지 않는다. 「기각」은 번호와 이유 한 줄만 적는다.
- 같은 원인은 하나로 합치고 원래 번호를 모두 적는다. 최종 번호는 N-01부터 심각도 순으로 붙인다.
- 반박 담당이 고친 내용(correction)과 다시 매긴 심각도, 재판정 결과를 반영한다. weakClaims에 오른 항목은 근거를 직접 다시 확인한 뒤 싣는다.
- 위치(file:line)는 적기 전에 열어 확인한다. 실측하지 않은 값은 「미실측」이라고 적는다.
- 수정 방향은 BRIEF §5의 결정과 맞는지 대조한다. 코드를 고치지 않는다.
- 끝나지 않은 축·역할(failedAxes·failedGaps·failedRoles), 건너뛴 축과 보충 후보를 「보지 못한 것」에 빠짐없이 적는다.

보고서를 쓴 뒤 정리: ${W}/__tests__/zz-probe-crd/ 아래 probe를 ${DOC}/evidence/<축>-<역할>/ 로 옮기면서 이름 끝에 .txt를 붙이고, zz-probe-crd 폴더를 지운다. git status --short 로 운영 코드 변경이 없는지 확인한다. 변경이 있으면 되돌리지 말고 cleanup에 그대로 적는다. 커밋하지 않는다.

자료:
${JSON.stringify(payload)}`, { label: 'report', phase: 'Report', schema: REPORT })

return report || { error: '보고서 단계 실패 — 아래 자료로 다시 쓴다', payload }
