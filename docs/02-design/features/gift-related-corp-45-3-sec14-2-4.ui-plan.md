# §45의3 일감몰아주기 — 상증령 §34의3⑭ 2호·4호 + 다층(3단계 이상) 출자구조 UI 계획서 (Plan 단계, UI 측, **개정 2판**)

> 작성: 2026-12-11 · 상증·증여 UI 시니어 · **Plan 단계 산출물 — 코드 수정·커밋 없음.**
> 개정 사유: 사용자 결정 2건(A안=⑭2·4호 과세제외를 수증자의 모든 출자관계에 적용 · 범위=다층 출자구조까지 확장)과 엔진 계획서 2판(`gift-related-corp-45-3-sec14-2-4.plan.md`, 367줄)을 반영.
> 짝 문서: 엔진 계획서 2판 — 입력 타입(`corpOwners?`·`name?`·`sec14n2/n4`)·`validateOwnershipGraph`(G-1~G-8)·echo(`sec14Items`·`sec18Classification`·알림 3종)는 그쪽이 정본이다. 이 문서는 UI 쪽 설계·제약·요청(E-n)을 다룬다.
> 검증 기준: 아래 file:line은 워크트리 `rc-sec14`(master `85590b0c9`)에서 grep/Read로 확인한 것만 적었다. 미확인은 V-n.

---

## 0. 1판 → 2판 변경 요약

| 항목 | 1판 | 2판 |
|---|---|---|
| Q-10 출자관계 단위 | 엔진 결정 대기 | **닫힘 — 수증자 단위 유지**(A안). 경로별 분해 표시 없음. `sec14ScopeInterpretationNotice` 고지만 추가 |
| 지주회사 후보(Q-3) | S1 + 「손자회사 입력 불가」 고지 | S1 유지하되 **후보 = 섹션 3 전 노드(상위 전용 노드 포함)**. 손자회사 고지·별건 분리 삭제 |
| 섹션 3 | 변경 없음 | **다층 노드 편집기로 확장**(§3): 「이 법인을 보유한 법인」 행, 「상위 전용 법인」 추가, 참조 정리 |
| 4호 가목 명부 차단(Q-6) | 보류 | **UI·⑧ 차단 없음** — 엔진이 (a)(b)를 자동 불성립 처리, UI는 결과 미적용 사유만 표시 |
| 결과 | ⑭ 카드 | ⑭ 전 호 카드 + **⑱ 분류 표** + 고지 4종 + 옛 저장 결과의 `sec18ScopeNotice` 호환 렌더 |
| ⑧ | R-6 확장 | R-5를 `validateOwnershipGraph`(G-1~G-8)로 확장 + R-6 2·4호. 오류 문구가 **사용자가 고칠 위치**를 가리킴(§5) |
| 800줄 | ⑭ 박스만 추출 | **노드 편집기·⑭ 블록·순수 함수 3개 신규 파일**(§8) |
| 채택(변경 없음) | — | Q-1 A(매출처 카드 ⑭ 박스, 1→2→3→4 순) · Q-2 M2(호별 독립) · Q-4 C2(목별 ToggleCard) · Q-5 불성립+고지 · Q-8 ⑭ 전 호 카드 · Q-9 D1 |

---

## 1. 조문·현재 화면 사실

### 1.1 조문 (상증령 시행 2026-10-01, KoreanLaw MCP verbatim — 1판 조회 + 엔진 계획서 §1)
- ⑭ 2호·4호 verbatim과 가·나·다목은 엔진 계획서 §1.1·1판 §0과 같다. 「지주회사」는 ⑩4호가 정의(독점규제 및 공정거래에 관한 법률 §2제7호), 2호 본문에는 인용이 없다.
- ② 「간접출자관계」 = 「개인과 해당 법인 사이에 주식보유를 통하여 한 개 이상의 법인(…"간접출자법인")이 개재되어 있는 경우」, 간접보유비율 = 「각 단계의 직접보유비율을 모두 곱하여」 · 둘 이상이면 「모두 합하여」. → **사슬 길이 제한이 없다**(다층 입력의 법적 근거).
- ⑱ 1호 「지배주주등이 발행주식총수등의 100분의 30 이상을 출자하고 있는 법인」 · 2호 「지배주주등 및 제1호에 해당하는 법인이 … 100분의 50 이상을 출자하고 있는 법인」 · 3호 「제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여 하나 이상의 법인이 개재되어 있는 경우에는 해당 법인」.

### 1.2 현재 화면 (실측)

| 항목 | 위치 | 사실 |
|---|---|---|
| 폼 컴포넌트 | `components/calc/deemed-gift/related-corp-form.tsx` | **675줄**. 섹션 1 sky · 2 emerald · **3 amber `{corpOptions.length > 0 && …}` :255-349** · 4 violet 매출처 :351~ · 5 §⑮ 배당공제 ToggleCard :571~ |
| 섹션 3 현재 | `:255-349` | 간접출자법인 행(`rc-int-row-N` :258) = 법인주주 select(aria `간접출자법인 N 법인주주`) · 수혜법인 직접지분 DecimalInput(placeholder `수혜법인 지분율`) · **개인소유주만**(`개인소유주 (§⑱ 자동판정 — 지배주주등 합산 30%↑)` :288, 버튼 `+ 개인소유주 추가` :336, aria `간접출자법인 N 소유주 M`, placeholder `소유 지분율`) · 추가 버튼 `rc-add-intermediary` :344 |
| 주주 변경 정리 | `:87-98` `setShareholders` | 법인주주를 개인으로 되돌리거나 삭제하면 그 주주를 가리키던 간접출자법인 행을 같은 patch에서 제거(`corpShareholderId===""`인 빈 행은 보존). **상위 전용 법인 행(주주 id 없음)을 이 필터가 그대로 두면 사라진다 — §3.4에서 수정 필요** |
| 폼 행 타입 | `deemed-form-rows.ts:189-196` `RcIntermediaryRow` | `{id, corpShareholderId, stakeInBeneficiaryPctStr, distributableProfitStr, owners[]}` — 개인 보유자만 |
| 매출처 ⑭ 박스 | `related-corp-form.tsx:485-558` | ⑭1호 select(:487-505, 옵션 = `form.rcIntermediaryCorps` → `rcShareholders.find` 이름)·⑭3호 행 목록(:507-557). 게이트 `isRelated && ⑩ 미선택` |
| ⑮2호 UI | `:624-` `form.rcIntermediaryCorps.length > 0` | 간접출자법인 행마다 «배당가능이익» + 소유주별 배당소득 — **소유주(개인) 없는 노드도 지금은 배당가능이익 칸이 뜬다**(§3.6) |
| ④ API | `lib/calc/gift-deemed-api-phase3.ts:391-402` | `rcIntermediaryCorps` → `.filter(corpShareholderId !== "")`(:391-392, RC-G) → `{corpShareholderId, stakeInBeneficiary, distributableProfit?, owners}` |
| ⑧ validate | `lib/calc/gift-deemed-validate-phase3.ts:371-434` R-5 | `hasCorpShareholder`(:374) 게이트 · RC-H(고아·법인 아님) · stake>0 · RC-L(주주현황 직접지분과 일치 — **주석에 §34의3⑱3호 다단계 때문에 칸을 없애지 않는다고 명시**) · 소유주 ≥1 · RC-3-f(법인주주별 합계) |
| 결과 | `RelatedCorpResultSection.tsx:64-79` | `sec18ScopeNotice`·`sec14ScopeNotice` amber 박스. **`additionalExclusion`/`totalExclusion` 소비처 0**(grep components → 0) — ⑭1·3호 금액도 화면에 안 보인다 |
| 기존 E2E/테스트가 기대는 문자열 | `e2e/gift-deemed-related-corp*.spec.ts`(:43-54 외) · `__tests__/components/related-corp-form-tonecard.test.tsx:60` | aria `간접출자법인 N 법인주주`·`간접출자법인 N 소유주 M`, placeholder `수혜법인 지분율`·`소유 지분율`, 버튼 텍스트 `+ 개인소유주 추가`, testid `rc-add-intermediary`·`rc-int-row-N`, 섹션 3 제목 `간접출자법인 (법인주주의 개인소유주)`(:60) — **모두 유지**(제목만 의도 갱신, 테스트 1곳 수정) |
| 포커스 | `components/providers/SelectOnFocusProvider.tsx` 존재 | 숫자 칸 별도 `onFocus` 불필요 |

---

## 2. 확정 사항 (재논의 없음)
- 입력 위치 = 매출처 카드 ⑭ 박스 안(1→2→3→4 순) · 호별 독립 블록(M2) · 목별 사실 확인 ToggleCard `size="sm"` violet(C2) · 「적용」 토글 없음(법인 select 자체가 사실 선언) · 선언 OFF=불성립+고지(차단 아님) · D1(여지 있으면 고지 계속).
- 특수관계법인 B에 대한 보유비율 = **사용자 직접 입력 단일 비율**(직접+간접 합산). hint 문구(150자 이내): 「지주회사(간접출자법인)가 이 매출처를 직접 또는 간접으로 보유하는 주식보유비율의 합계 — 직접·간접 합산 여부에 관한 해석례는 확보하지 못했습니다(확인 필요)」.
- §45의5(특정법인) 화면은 이번에 다층 입력을 열지 않는다(`SpecificCorpIntermediaryTable.tsx` 무변경).
- 4호 가목 (a)(b)는 엔진 자동 불성립 → UI는 ⑧ 차단 없이 결과 미적용 사유만(§6).

---

## 3. 다층 법인 노드 편집기 (섹션 3 확장) — 이번 개정의 본체

### 3.1 폼 모델 (①②③) — UI가 가진 제약

엔진 노드 = `intermediaryCorps[]` 행(키 = 배열 인덱스, 참조 키 = `corpShareholderId`, 엔진 계획서 §3.1). 폼은 다음처럼 **optional 필드만** 추가한다(구 이력 호환, §7):

```ts
interface RcIntermediaryRow {             // deemed-form-rows.ts:189 (기존 필드 전부 유지)
  id: string;                              // 폼 행 키(UUID) — 참조는 이 키로 건다(§3.4)
  corpShareholderId: string;               // 직접 주주 노드: rcShareholders 행 id · 상위 전용 노드: id와 같은 값(행 생성 시 1회 설정)
  stakeInBeneficiaryPctStr: string;        // 직접 주주 노드만 입력. 상위 전용 노드는 "" 고정(④가 {0,1} 전송)
  distributableProfitStr: string;
  owners: RcIntermediaryOwnerRow[];        // 개인 보유자 (기존)
  // ── 신규(optional) ──
  upperOnly?: boolean;                     // true = 수혜법인 직접 주주가 아닌 «상위 전용 법인»
  name?: string;                           // 상위 전용 법인 표시명 (직접 주주 노드의 표시명은 rcShareholders 행 이름)
  corpOwners?: RcCorpOwnerRow[];           // 이 법인을 보유한 «법인» (상위 법인)
}
interface RcCorpOwnerRow { upperRowId: string; ratioPctStr: string }   // upperRowId = 다른 RcIntermediaryRow.id
```
- **참조 키를 `row.id`(폼 UUID)로 거는 이유**: 직접 주주 노드의 `corpShareholderId`는 사용자가 법인주주 select를 바꾸면 값이 바뀐다 → 그것으로 참조하면 바뀌는 순간 모든 참조가 고아가 된다. `row.id`는 불변. ④가 `upperRowId → 그 행의 corpShareholderId`로 번역해 엔진 `corpOwners[].corpId`를 만든다. (기존 ⑭1호 `intermediaryCorpShareholderId`는 corpShareholderId 키를 쓰므로 그대로 두되 select 옵션 value = `c.corpShareholderId`, 상위 전용 노드는 `corpShareholderId = row.id`라 같은 필드로 해소된다.)
- 신규 ⑭2·4호의 `via`도 `viaRowId`(= `RcIntermediaryRow.id`)로 건다(§3.7).
- ② initial: `makeRcIntermediaryRow`(`deemed-form-rows.ts:243`)는 변경 없음(신규 키 생략). 상위 전용 행은 새 팩토리 `makeRcUpperCorpRow(id)`: `{ …빈 행, corpShareholderId: id, upperOnly: true, name: "" }`.

### 3.2 화면 구성

```
┌ 섹션 3 [amber] 간접출자법인 (법인주주·상위 법인의 소유 구조) ─────────────┐   ← 제목 의도 갱신(테스트 1곳)
│ ※ CollapsibleHintCard(amber) 「이 화면이 판정하는 구조」(인쇄 시 자동 노출)    │
│   개인이 법인을, 법인이 다시 법인을 보유해 수혜법인에 이어지는 구조를 입력합니다.│
│   ⑱ 1·2·3호 해당 여부는 결과의 분류 표에서 확인합니다 (상증령 §34의3②·⑱).   │
│ ┌ 간접출자법인 1  [수혜법인 직접 주주] ───────────────────── 삭제 ┐              │
│ │ 법인주주 [select]          수혜법인 직접지분 [__]%                │              │
│ │ 개인 보유자 (개인 → 이 법인)                                      │              │
│ │   [개인 select] [소유 지분율 __]%  삭제     + 개인소유주 추가      │  (기존 그대로)│
│ │ 상위 법인 보유자 (법인 → 이 법인)                                 │  ★신규       │
│ │   [법인 select] [보유 지분율 __]%  삭제     + 상위 법인 보유자 추가│              │
│ │ 보유자 합계 85.00%  (개인 50% + 법인 35%)         ← 파생 표시(비차단)│              │
│ └────────────────────────────────────────────────────────────────┘              │
│ ┌ 간접출자법인 2  [상위 전용 법인] ──────────────────────── 삭제 ┐              │
│ │ 법인 이름 [____]   (수혜법인 직접지분 칸 없음)                   │  ★신규       │
│ │ 개인 보유자 … / 상위 법인 보유자 …                               │              │
│ └────────────────────────────────────────────────────────────────┘              │
│ [+ 간접출자법인 추가]  [+ 상위 법인 추가 (수혜법인 직접 주주가 아닌 법인)]          │
└──────────────────────────────────────────────────────────────────────────┘
```
- **한 목록, 두 종류**(배지로 구분): 「수혜법인 직접 주주」(기존 행 — 법인주주 select + 직접지분 칸) / 「상위 전용 법인」(이름 입력, 직접지분 칸 없음). select 후보(⑭ 블록·상위 법인 보유자)가 한 목록이라 두 목록으로 나누면 참조 정합 비용이 는다.
- **개인 보유자 vs 법인 보유자 구분**: 소제목을 분리하고(`text-caption font-medium`, 개인=`개인 보유자 (개인 → 이 법인)` · 법인=`상위 법인 보유자 (법인 → 이 법인)`), 행 앞에 종류 배지(`TONE[...].badge` — 개인=emerald 계열, 법인=violet 계열; 신규 하드코딩 금지). 법인 보유자 행의 select 옵션은 법인 이름, 개인은 개인 이름이라 오선택이 나기 어렵다.
- 버튼: `+ 개인소유주 추가`(기존 텍스트·동작 유지) · `+ 상위 법인 보유자 추가`(`data-testid="rc-int-corp-owner-add-{idx}"`) · `+ 간접출자법인 추가`(기존 `rc-add-intermediary`) · `+ 상위 법인 추가`(`data-testid="rc-add-upper-corp"`). 기존 같은 종류의 «목록 추가형 편집기 버튼»은 native button이 관례(`:340-346`, 편집기 제외 규정 — 모달 런처 아님)라 같은 스타일 유지.
- 상위 전용 행 안내 p(caption): 「수혜법인의 주주가 아니면서 다른 법인을 통해 수혜법인에 출자하는 법인입니다 — 예: 지주회사 → 자회사 → 수혜법인에서 지주회사」.
- 게이트: 섹션 3은 기존대로 `corpOptions.length > 0`(법인주주가 하나라도 있을 때) — 상위 전용 법인은 결국 수혜법인 직접 주주 법인으로 이어져야 하므로(G-4) 이 게이트가 유지된다.
- **파생 표시(useMemo, store 미러링 아님)**: 노드별 «보유자 합계 %»를 섹션 2의 `rc-shareholder-sum`과 같은 스타일로(100% 초과 시 rose). 비차단 — 관문은 ⑧ G-3. `data-testid="rc-int-holder-sum-{idx}"`.
- 법인 보유자 select **후보**(파생, useMemo): 자기 자신 제외 + **자기 하위(자기가 보유한 법인들의 전 후손) 제외** → UI 경로로는 순환(G-1)을 만들 수 없다. 이력·API로 들어온 순환은 ⑧/⑫가 막는다(안전망). 후보 표시명 = 이름 helper(§3.4).
- 한계 접근: 노드 20·경로 200 초과는 ⑧이 막지만(G-7), 추가 버튼은 노드 20개에서 비활성+사유(`disabledReason`이 아닌 인라인 p — 버튼이 ToggleCard가 아님). 경로 수는 UI에서 계산하지 않는다(엔진 공용 함수 결과를 ⑧에서만).

### 3.3 위젯·a11y 이름 (신규, 기존 이름은 유지)

| 요소 | aria-label / testid |
|---|---|
| 상위 법인 보유자 select | `간접출자법인 {N} 상위 법인 {M}` |
| 상위 법인 보유자 지분율 | placeholder `보유 지분율`(숫자 예시 금지), FieldCard 없이 DecimalInput(기존 소유 지분율과 동일 구조) |
| 상위 법인 보유자 삭제 | `상위 법인 {M} 삭제` |
| 상위 전용 법인 이름 | `간접출자법인 {N} 법인 이름`(`input type="text"`, placeholder `법인 이름`) |
| 상위 전용 법인 추가 | `rc-add-upper-corp` |
| 종류 배지 | `rc-int-kind-{idx}` (텍스트 「수혜법인 직접 주주」/「상위 전용 법인」) |

### 3.4 참조 정리 — 고아 참조를 만들지 않는 patch (useEffect 미러링 금지)

**원칙**: 모든 변경은 **onChange 한 번의 `set(patch)`** 에서 «행 목록 + 그 행을 가리키던 모든 참조»를 같이 바꾼다. 새 파일 `related-corp-node-ops.ts`의 **순수 함수**로 구현하고 컴포넌트는 호출만 한다(단위 테스트 용이).

| 순수 함수 | 하는 일 | 호출 지점 |
|---|---|---|
| `intermediaryLabel(row, shareholders)` | 표시명: 상위 전용 = `row.name.trim()`, 직접 주주 = 주주 행 이름, 비면 `(이름 없음)` — 내부 id 비노출 | ⑭1·2·4호 select 옵션, 법인 보유자 select, 결과 echo 요청 |
| `isGraphVisible(form)` | `form.rcShareholders.some(isCorporate)` — 섹션 3 렌더 게이트와 **같은 술어** | ⑤ 렌더·④ 전송·⑧ 검증이 모두 이 함수를 쓴다(3중 패턴) |
| `candidateHolders(rows, selfRowId)` | 법인 보유자 select 후보(자기·후손 제외) | ⑤ |
| `pruneRefs(form, nextRows)` | `nextRows`에 없는 `row.id`를 가리키는 **모든 참조**를 제거한 `{rcIntermediaryCorps, rcSalesPartners}` 반환 — ① 다른 행의 `corpOwners[].upperRowId` ② 매출처 `sec14n2/n4.viaRowId`(해당 호 객체 통째 해제) ③ 매출처 ⑭1호 `intermediaryCorpShareholderId`가 더 이상 어떤 행의 `corpShareholderId`도 아닐 때 `""` | 아래 세 변경 지점 |
| `removeIntermediaryRow(form, idx)` | 행 삭제 + `pruneRefs` | 행 삭제 버튼(`:263`) |
| `onShareholdersChange(form, nextShareholders)` | 기존 `setShareholders`(:87-98) 로직 + **상위 전용 행 보존**(`upperOnly`는 `corpIds` 필터 대상이 아님) + `pruneRefs`. 단 법인주주가 **하나도 남지 않으면**(섹션 3 게이트가 닫히면) 상위 전용 행·`corpOwners`도 같은 patch에서 비운다 — 화면에 없는 값이 ④로 가지 않게(`isGraphVisible` 술어와 일치) | `setShareholders` |

- 직접 주주 노드가 법인주주 select를 **바꿔도** 참조(`row.id` 키)는 깨지지 않는다 — 이것이 참조 키를 `row.id`로 둔 이유다. 단 ⑭1호의 `intermediaryCorpShareholderId`(corpShareholderId 키)는 기존 동작대로 바뀐다(`pruneRefs` ③이 고아를 `""`로 정리).
- 새 행·법인 보유자 행을 **추가**하는 동작은 참조를 만들지 않는다(빈 select) — 정리 불필요.
- `useEffect`로 «상위 전용 행이 도달 불가하면 자동 삭제» 같은 동기화는 하지 않는다. 도달 불가 노드(G-4)는 ⑧이 위치를 지목해 차단한다.

### 3.5 렌더·전송·검증 게이트 단일 술어 (3중 패턴)

| 층 | 술어 |
|---|---|
| ⑤ 섹션 3 렌더 | `isGraphVisible(form)` (현행 `corpOptions.length > 0`과 동치 — `related-corp-form.tsx:255`) |
| ④ 전송 | `isGraphVisible(form)`일 때만 노드 전송. 닫혀 있으면 `intermediaryCorps: []`(현행도 빈 행만 걸렀다 — 상위 전용 행이 새로 생겨서 필요) · 행 필터는 기존 `corpShareholderId !== ""` 유지(상위 전용은 항상 비어 있지 않음) |
| ⑧ R-5 | `hasCorpShareholder`(`validate-phase3.ts:374`)를 `isGraphVisible`로 대체 — 같은 함수 import |
| ⑫ | 전송 자체가 막히므로 서버는 입력 객체 정합(`validateOwnershipGraph`)만 |

### 3.6 ⑮ 배당공제 영향 (섹션 5 `:624-` )
엔진은 ⑮2호를 «수증자가 **직접 보유한 법인**(= `owners`에 수증자가 있는 노드)» 단위로 계산한다(엔진 §3.4 ⑮2호). 개인 보유자가 없는 노드(예: C — H만 보유)는 `distributableProfit`을 쓰지 않는다. → 섹션 5의 ⑮2호 목록을 **`owners.length > 0`인 노드만** 보이게 좁힌다(없는 노드에 배당가능이익을 요구하는 «쓰이지 않는 칸» 방지). ⑧ R-8(`:496-`)의 `owner.dividendIncome>0 && corpProfit<=0` 검사는 owners 루프라 변경 불요. 목록 라벨은 `intermediaryLabel`(상위 전용 노드 포함).

### 3.7 ⑭ 블록(2·4호) 갱신 — 1판 대비
- via select 후보 = `rcIntermediaryCorps` **전 노드**(`corpShareholderId !== ""` 완성 행, 상위 전용 포함). 라벨 = `intermediaryLabel`. 값 = `RcIntermediaryRow.id`(`viaRowId`).
- ⑭1호 select 옵션도 같은 라벨 helper로 바꿔 **상위 전용 법인에 대한 매출**을 고를 수 있게 한다(엔진 §3.4: ⑭1호 = 매출처 노드 ∈ ⑱ 1·2·3호).
- 1판의 「수혜법인이 손자회사이면 고를 수 없다」 안내 p는 **삭제**. 2호 하위 안내는 「지주회사」 정의 인용(상증령 §34의3⑩4호) + 「지주회사가 수혜법인의 직접 주주가 아니면 섹션 3에서 «상위 법인 추가»로 입력」 한 줄.
- 2호 단서 «수증자 단위 가부»는 엔진 판정이므로 입력 칸 없음 — 결과에서 사유 표시(§6).
- 사실 확인·문구·톤 규칙은 1판 §4와 동일(아래 §3.8에 재수록).

### 3.8 ⑭ 위젯 문구 (조문 verbatim — 1판 유지, 요약)
- ⑭2호: 법인 select(`-- 해당 없음 --`) → 「그 지주회사의 특수관계법인에 대한 주식보유비율」(FieldCard unit `%`, hint = §2 문구) → ToggleCard×3(sm, violet): 「수혜법인이 지주회사의 자회사 또는 손자회사에 해당합니다」 / 「이 매출처가 그 지주회사의 다른 자회사 또는 손자회사에 해당합니다」 / 「지배주주등이 수혜법인 및 특수관계법인과 지주회사를 통하여 각각 간접출자관계에 있습니다」(description: 상증령 §34의3⑭2호 단서).
- ⑭4호: 법인 select → 「그 간접출자법인의 특수관계법인에 대한 주식보유비율」 → ToggleCard×4: 자법인 관계(「수혜법인과 이 매출처가 그 간접출자법인의 자법인에 해당합니다」) · 가·나·다목 verbatim(각 description 150자 이내 — `hint-length-policy`).
- 박스 말미 p: 「⑭1호~4호에 동시에 해당하면 더 큰 금액이 적용됩니다(상증령 §34의3⑭ 후단)」.
- ToggleCard OFF도 violet 배경 · native checkbox 금지 · `text-[Npx]` 금지 · 다크 짝 필수 · 숫자 placeholder 금지.

---

## 4. 14지점 — 화면 쪽 (grep 확인 위치)

> 비-마법사 `useState` 폼 계산기(`DeemedGiftCalculator.tsx`)라 ⑨⑩⑪(Zod enum·자산 acquisitionDate)은 해당 없음. 엔진 담당 지점은 엔진 계획서 §5.2.

| # | 지점 | 위치 | 변경 |
|---|---|---|---|
| ① | 폼 상태 | `deemed-form-rows.ts:189-196`(`RcIntermediaryRow`)·`:219-236`(`RcSalesRow`) | 노드 행: `upperOnly?`·`name?`·`corpOwners?` · 매출처 행: `sec14n2?`·`sec14n4?`(`{viaRowId, stakePctStr, facts…}` — facts 키는 엔진 `RcSec14Link` 확정 후 1:1) · 행 타입 `RcCorpOwnerRow` |
| ② | initial | `makeRcIntermediaryRow` `:243`·`makeRcSalesRow` `:247`·`deemed-form-phase3.ts:171,:397-398` | 팩토리 불변 + 신규 `makeRcUpperCorpRow` |
| ③ | normalize | **정식 normalize 없음**(`DeemedGiftCalculator.tsx:40-47` 최상위 shallow spread만) | 신규 키 전부 optional + 전 소비처 `?.`/`?? []` — **normalize 신설 안 함**(§7) |
| ④ | API 변환 | `lib/calc/gift-deemed-api-phase3.ts:391-402`(노드)·`:403-440`(매출처)·`:368`(`parseRatio`) | 노드: `isGraphVisible` 게이트 · 상위 전용 = `name`+`stakeInBeneficiary {numer:0,denom:1}` · `corpOwners` = `upperRowId`→대상 행 `corpShareholderId` 번역 + `parseRatio` · 매출처: ⑭ 게이트(`isRelated && rowTypes.length===0`, :428·:430)와 같은 술어로 `sec14n2/n4` 전송, `viaRowId`→`corpShareholderId` 번역, facts는 boolean 그대로(OFF 전송 — 차단 아님) |
| ⑤ | 위젯 | `related-corp-form.tsx`(섹션 3 `:255-349`·⑭ 박스 `:485-558`) → **새 파일 2개로 추출**(§8) | §3 |
| ⑥ | 사이드바 | `DeemedGiftCalculator.tsx:1-25` import에 sidebar 없음 | **해당 없음**(확인) |
| ⑦ | 결과 | `RelatedCorpResultSection.tsx` | §6 |
| ⑧ | validate | `gift-deemed-validate-phase3.ts:371-434`(R-5)·`:436-490`(R-6) | §5 |
| ⑫ | Zod | `lib/validators/gift-deemed-input-phase3.ts:299-352` · refine `lib/validators/gift-deemed-input.ts`(718줄) | 엔진 계획서 §5.2 ⑫ — UI 요청: **그래프 이상은 ⑧과 같은 함수 `validateOwnershipGraph`** 호출(⑧↔⑫ 격자 전수 대조 필수) |
| ⑬ | fetch body | `DeemedGiftCalculator.tsx:80` `JSON.stringify(input)` | 화이트리스트 없음 — 변경 없음(grep 확인) |
| ⑭ | Route | `app/api/calc/gift-deemed/route.ts:60-68` | 통과형 — 변경 없음(⑫에서 strip되면 엔진 미도달) |

**5단 파이프라인 grep 키워드**: `corpOwners` · `upperOnly` · `sec14n2` · `sec14n4` · `viaRowId` (+ 형제 경로 `rulingStakes`·`intermediaryCorpShareholderId`).

---

## 5. ⑧ 검증 — G-1~G-8 오류 문구 초안 + R-6

### 5.1 UI 요청 E-3 (엔진 계획서 §3.7과 합칠 것)
`validateOwnershipGraph`가 현재 `string | null`로 설계돼 있다. ⑧은 **「N번째 간접출자법인 「이름」」** 같은 화면 위치를 문구에 넣어야 하므로, 함수가 **구조화 결과**를 돌려주길 요청한다:
```ts
{ code: "G-1".."G-8"; nodeIndexes: number[]; /* 해당 노드 배열 인덱스 */ detail?: { ownerIndex?: number; sumPct?: number; individualPct?: number; corpPct?: number; count?: number; limit?: number } } | null
```
문구 조립은 **공용 포맷터 한 곳**(`formatGraphError(err, labelOf)`)이 하고 ⑧·⑫가 같이 쓴다(`labelOf(nodeIndex)` = ⑧은 `N번째 간접출자법인 「이름」`, ⑫ 서버는 `intermediaryCorps[N]`). ⑧에서 노드 인덱스 = 폼 행 인덱스(R-5의 빈 행·RC-H 검사를 먼저 통과시켜 ④의 빈 행 필터와 어긋나지 않게 한다).

### 5.2 G-1~G-8 문구 (조문 표현 사용 · 고칠 위치 지목)

| 코드 | 상황 | 문구 초안 |
|---|---|---|
| G-1 | 순환(자기 참조 포함) | `{N번째 간접출자법인 「A」}와 {「B」}가 서로를 보유하는 순환 구조입니다 — 상증령 §34의3②의 간접출자관계는 「개인과 해당 법인 사이에」 법인이 개재되는 한 방향 구조여야 합니다. 「A」의 「상위 법인 보유자」에서 「B」를 지우거나 지분율을 확인하세요` |
| G-2 | 상위 법인 보유자가 가리키는 법인이 목록에 없음(삭제됨) | `{N번째 간접출자법인 「A」}의 {M}번째 상위 법인 보유자가 가리키는 법인이 간접출자법인 목록에 없습니다 — 다시 선택하거나 그 행을 삭제하세요` |
| G-3 | 보유자 합계 > 100% | `{N번째 간접출자법인 「A」}의 보유자 합계가 100%를 넘습니다 (현재 {sum}% = 개인 {ind}% + 상위 법인 {corp}%) — 개인 보유자·상위 법인 보유자의 지분율을 확인하세요` |
| G-4 | 수혜법인에 이어지지 않음 | `{N번째 간접출자법인 「A」}은 수혜법인으로 이어지지 않습니다 — 수혜법인 직접지분이 없고 이 법인이 보유한 법인도 없습니다. 상증령 §34의3⑱3호는 「제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여」 이어지는 법인만 대상입니다 — 이 법인이 보유하는 법인의 「상위 법인 보유자」에 이 법인을 추가하거나 행을 삭제하세요` |
| G-5 | 보유자 없음 | `{N번째 간접출자법인 「A」}의 보유자(개인 또는 상위 법인)를 추가하세요` — 기존 R-5 「개인 소유주를 추가하세요」(:429)를 대체(법인 보유자만 있는 노드는 통과) |
| G-6 | 직접 주주 노드 지분 불일치(기존 RC-L) / 상위 전용 노드 규칙 | 기존 RC-L 문구 유지(:421-424). 상위 전용: `{N번째 간접출자법인}의 법인 이름을 입력하세요`(이름 필수). 「직접지분이 있는 상위 전용」은 UI에서 칸이 없어 발생하지 않음(⑫만) |
| G-7 | 경로·노드 상한 | `간접출자관계 경로가 {limit}개를 넘습니다 (현재 {count}개) — 같은 보유자를 한 행으로 합치거나 구조를 줄여 입력하세요` · `간접출자법인이 {limit}개를 넘습니다` |
| G-8 | 같은 법인 중복 행(기존 RC-3-f) | 기존 문구 유지(`:441-457`) |

- 검사 순서(⑧ R-5): ① `isGraphVisible` 게이트 → ② 행 단위(RC-H·stake>0·RC-L·보유자 ≥1·이름 필수) → ③ 법인주주별 합계(RC-3-f) → ④ `validateOwnershipGraph`(G-1~G-4·G-7). 앞 단계가 위치를 지목한 메시지를 먼저 낸다.

### 5.3 R-6 ⑭ 2·4호 (게이트 `row.isRelated && rowTypes.length === 0` — ④·⑤와 동일, `validate-phase3.ts:481`)
| 조건 | 문구 |
|---|---|
| `viaRowId`가 `rcIntermediaryCorps`(완성 행)에 없음 | `N번째 매출처 ⑭2호: 선택한 지주회사가 간접출자법인 목록에 없습니다 — 다시 선택하세요` (4호는 「간접출자법인」) |
| 보유비율 ≤ 0 | `… 지주회사의 특수관계법인에 대한 주식보유비율을 입력하세요 (상증령 §34의3⑭2호)` |
| 보유비율 > 100 | `… 주식보유비율은 100%를 넘을 수 없습니다` (신규에만 — 기존 ⑭3호 상한 비대칭은 V-6) |
| via == 이 매출처 자신(⑭1호 선택과 같은 법인) | `… 이 매출처 자신을 지주회사로 고를 수 없습니다` |
| 사실 확인 OFF | **차단 아님**(엔진 불성립 + `sec14UnconfirmedNotice`) |
| 4호 가목 (a)(b) | **UI/⑧ 차단 없음**(엔진 자동 불성립, 결과 미적용 사유) |

---

## 6. 결과 화면 (⑦)

### 6.1 구성 (`RelatedCorpResultSection.tsx` 303줄 → 새 파일 분리)
순서 = 계산 순서(수혜법인 → ⑱ 분류 → ⑭ → 수증자별):
1. 기존 고지 박스(era·`sec18ScopeNotice`(옛 저장 결과용 렌더 유지, 신규 결과엔 없음 — 엔진이 필드만 deprecated 존치)·`sec14ScopeNotice`).
2. 신규 고지 박스 3종(amber, 기존 박스 클래스 재사용): `sec14UnconfirmedNotice` · `sec14ScopeInterpretationNotice` · `sec14GroupNotApplied`(형식은 엔진 types 확정 후 — V-7).
3. 기존 「수혜법인 단위 과세요건」 카드.
4. **신규 ⑱ 분류 표**(`rc-sec18-classification`) — 노드가 1개 이상일 때만.
5. 기존 수증자별 증여의제이익 표(열 추가 금지 — BFM-1 인쇄 잘림 교훈).
6. **신규 ⑭ 카드**(`rc-sec14-detail`) — `sec14Items`가 있을 때만(⑭1·3호 포함, 현재 미표시 결함까지 메움).
7. 기존 보유비율 raw 카드 · 안내.

### 6.2 ⑱ 분류 표 초안
`sec18Classification` echo(UI 요청 E-4: `{ corpName; clause: 1 | 2 | 3 | null; basisPct?: string; reason: string; counted: boolean }[]`, 표시명만 — id 금지). 열: 법인 | 분류 | 판정 근거 | 간접보유 반영.

| 법인 | 분류 | 판정 근거(풀어쓰기) | 반영 |
|---|---|---|---|
| H | ⑱1호 | 지배주주등이 H를 출자한 비율 합계 70.00% — 100분의 30 이상 | 반영 |
| C | ⑱2호 | 지배주주등 및 제1호 법인(H)이 C를 출자한 비율 합계 100.00% — 100분의 50 이상 | 반영 |
| Z | 해당 없음 | 지배주주등 합계 20.00%(100분의 30 미만)이고 제1호·제2호 법인과 수혜법인 사이에 개재되지 않음 | **제외**(간접보유비율에 넣지 않음) |

- 비율 칸 `font-mono tabular-nums whitespace-nowrap text-right`, 근거 열은 줄바꿈 허용(`print:overflow-visible`). 「제외」는 amber 보조 문구 — 사용자가 왜 간접분이 빠졌는지 보게 한다(옛 `sec18ScopeNotice`의 대체물).
- 카드 톤: 기존 결과 카드 관례(`border-amber-200 bg-amber-50/40 dark:bg-amber-950/40`).

### 6.3 ⑭ 전 호 카드 초안 (Q-10 닫힘 — 수증자 단위 1줄 합산, 경로별 분해 없음)
```
수증자 갑
  매출처 「D법인」 매출액 6,000,000,000원 × 지주회사 「H」의 특수관계법인에 대한 주식보유비율 40.00%
      = 과세제외 2,400,000,000원 — 상증령 §34의3⑭2호 (⑭3호 1,800,000,000원과 동시에 해당하여 더 큰 금액 적용)
  매출처 「E법인」 … ⑭4호 …
  미적용: ⑭2호 — 이 수증자는 지주회사 「H」를 통한 출자관계가 없습니다 (상증령 §34의3⑭2호 단서)
  이 수증자의 과세제외매출액 = 공통 과세제외매출액(§⑩) A + 출자관계별 추가 과세제외매출액(§⑭) B = C
  과세매출비율 = 1 − (C ÷ 총매출액)
```
- 미적용 사유 열거는 엔진 `candidates[].notApplied`(엔진 §3.8): 요건 미확인 · 이 수증자 출자관계 아님(2호 단서) · ⑱ 간접출자법인 아님 · 신고시기(영 제30391호 부칙 제6조) · 지배주주등이 수혜법인 주식 직접 보유(4호 가목) · 다른 ⑱ 법인이 수혜법인 주식 보유(4호 가목) · 보유비율 미입력 — 문구는 그대로 한 줄 안내.
- 변수 약어·`floor()` 금지, 숫자 옆 변수명 라벨.

### 6.4 고지 문구 (엔진이 생성, UI는 렌더 — 문구 요건)
- `sec14ScopeNotice`(좁힘 존치): 「상증령 §34의3⑭ 2호(지주회사의 다른 자회사 또는 손자회사와의 거래)·4호(간접출자법인의 다른 자법인과의 거래)에 해당하는지 매출처 카드에서 확인하세요. 해당 법인을 선택하지 않은 특수관계법인 매출처 N곳은 두 호의 과세제외매출액을 반영하지 않았습니다.」 — 「손자회사 입력 불가」 문구는 **삭제**(이제 입력 가능). 기존 테스트가 기대는 토큰 「§34의3⑭」「2호」「4호」「곳」 유지(`__tests__/tax-engine/gift-deemed/related-corp-exclusion-sales.test.ts:302-305` · `e2e/gift-deemed-related-corp.spec.ts:95-96` — 「1곳」 단언은 엔진 문구에 맞춰 같은 PR에서 정합).
- `sec14UnconfirmedNotice`: 「⑭2호/⑭4호의 요건 확인이 끝나지 않은 매출처 N곳은 해당 호를 적용하지 않고 계산했습니다 — 요건을 확인한 뒤 체크하면 과세제외매출액이 늘어 증여의제이익이 줄 수 있습니다.」
- `sec14ScopeInterpretationNotice`(2·4호가 하나라도 적용됐을 때): 「상증령 §34의3⑭ 2호·4호의 과세제외매출액은 해당 수증자의 모든 출자관계(직접·간접)에 적용해 계산했습니다. 「출자관계별로」의 적용 범위와 「주식보유비율」의 직접·간접 합산 여부에 관한 해석례를 확보하지 못했으므로 확인이 필요합니다.」 (`data-testid="rc-sec14-interp-notice"`)

### 6.5 UI가 엔진에 요청하는 echo (엔진 계획서 §3.8과 합칠 것)
- E-1 `sec14Items`(엔진 §3.8에 반영됨 — 표시명·호별 후보·미적용 사유 확인 요청) · **E-4 `sec18Classification` 필드**(위 §6.2 형태, 표시명·근거 비율 문자열·반영 여부) · E-5 `sec14GroupNotApplied`의 타입(문자열 vs 구조) 명시.

---

## 7. 이력 호환 (구 이력 복원 시 화면이 그대로 열리는가)

| 경로 | 동작 | 확인 방법 |
|---|---|---|
| 이력 재개 `history-resume-entry.ts:169` → `DeemedGiftCalculator.tsx:40-47` | `{...INITIAL_DEEMED, ...parsed}` 최상위 shallow — 행 내부는 그대로 | — |
| 구 노드 행(`upperOnly`·`name`·`corpOwners` 없음) | 전부 optional: `upperOnly`=undefined → 「수혜법인 직접 주주」 배지, `corpOwners ?? []` → 법인 보유자 목록 빈 상태, 편집기·⑧·④ 동작 불변. 경로 = 깊이-1 그래프라 엔진 결과도 동일(엔진 §3.1 하위 호환) | **구 이력 렌더 테스트**(T-7) + **④ 출력 불변 테스트**: 기존 폼 fixture를 신/구 `buildDeemedGiftInput`에 태워 `corpOwners`·`name`·`sec14n2/n4` 키가 **아예 없음**(undefined 속성도 직렬화되지 않음)과 나머지 byte 동일을 단언 |
| 구 매출처 행(`sec14n2/n4` 없음) | ⑭ 블록 법인 select 기본 「해당 없음」, ④ 미전송 | T-7 |
| 구 저장 결과(`sec18ScopeNotice` 있음, `sec18Classification` 없음) | 분류 표는 `sec18Classification`이 없으면 렌더하지 않고, 옛 notice는 기존 박스로 렌더 — 옛 결과 화면 불변 | 결과 컴포넌트 테스트 |
| 신 이력을 구 코드가 열 때 | 대상 아님(전방 호환은 범위 밖) | — |

`normalize` 신설은 하지 않는다 — 신규 키가 전부 optional이라 «없음=기본»이 의미상 동일하다(필요 시 `?.`만).

---

## 8. 800줄 착지안

| 파일 | 현재 | 착지 예상 | 비고 |
|---|---|---|---|
| `related-corp-form.tsx` | 675 | **≈ 530** | 섹션 3(:255-349, 약 95줄)·⑭ 박스(:485-558, 약 74줄) 제거, 호출 약 14줄, `setShareholders`→`onShareholdersChange` 호출 변경 |
| **신규** `related-corp-corp-nodes.tsx` | — | **≈ 340** | 섹션 3 노드 편집기(기존 행 ≈ 95 + 법인 보유자 ≈ 90 + 상위 전용 행·배지·합계 ≈ 100 + props/import ≈ 55) |
| **신규** `related-corp-sec14-block.tsx` | — | **≈ 270** | ⑭1·3호 이관 ≈ 75 + 2·4호 ≈ 165 + props ≈ 30 |
| **신규** `related-corp-node-ops.ts` | — | **≈ 130** | 순수 함수 6개(§3.4) — 로직 파일 |
| `deemed-form-rows.ts` | 269 | ≈ 300 | 타입 3개 + 팩토리 1 |
| `gift-deemed-api-phase3.ts` | 521 | ≈ 585 | |
| `gift-deemed-validate-phase3.ts` | 554 | ≈ 640 | 그래프 문구 조립은 공용 포맷터(엔진 측 신규 파일)에 둔다. 그래도 R-5·R-6 확장이 +≈85면 ≈ 640 — ≤700 |
| `gift-deemed-input-phase3.ts`(Zod) | 400 | ≈ 450 | |
| `gift-deemed-input.ts` | 718 | **≥ 750 위험** → refine 신규 파일로 분리(엔진 §7과 동일) | 기회주의적 분리 |
| `RelatedCorpResultSection.tsx` | 303 | **≈ 335** | 고지 박스 3종·분기만 남김 |
| **신규** `RelatedCorpSec14Cards.tsx` | — | **≈ 220** | ⑱ 분류 표(≈ 90) + ⑭ 카드(≈ 130) |
| `DeemedGiftResultView.tsx` | 738 | 무변경 | 위험구간이나 건드리지 않음 |

전 파일 ≤ 700 착지. 700 초과 예상 파일은 `gift-deemed-input.ts`(분리 필요)뿐이다.

---

## 9. 테스트·E2E·수동 확인 계획

### 9.1 컴포넌트 (jsdom, `.test.tsx`)
- **T-1** ⑭ 게이트: ⑩ 호 선택/비특수관계에서 2·4호 블록 미렌더, 특수관계+⑩ 없음에서만 렌더.
- **T-2** via select 후보 = 완성 노드 전부(상위 전용 포함), 표시명 = 이름(id 노출 없음), ⑭1호 select도 상위 전용 노드 포함.
- **T-3** 노드 편집기: 종류 배지 2종 · 「+ 상위 법인 추가」로 상위 전용 행 생성(이름 칸 있고 직접지분 칸 **없음**) · 법인 보유자 select 후보에서 자기·후손 제외 · 보유자 합계 배지(100% 초과 시 rose).
- **T-4** 순수 함수 `related-corp-node-ops`(node 테스트 `.test.ts`): ① 행 삭제 → 다른 행 `corpOwners` 참조·매출처 `sec14n2/n4`·⑭1호 참조가 **같은 반환값에서** 제거 ② 법인주주를 개인으로 되돌려도 **상위 전용 행 보존**(법인주주 ≥1 남을 때) ③ 법인주주가 0이 되면 상위 전용·`corpOwners` 비움 ④ 직접 주주 노드의 법인주주 select를 바꿔도 `corpOwners` 참조 보존 ⑤ 후보 계산(후손 제외) ⑥ `isGraphVisible`==섹션 3 렌더 술어.
- **T-5** ToggleCard OFF도 violet 배경 · 정적 게이트(`hint-length-policy`·`check-font-sizes`·`check-dark-pairs`·`check-tone-classes`) 통과.
- **T-6** 특수관계→비특수관계 되돌리면 `sec14n2/n4`도 비움(`related-corp-sales-toggle-cleanup.test.tsx` UX-0 확장 + 긍정 짝 UX-0b).
- **T-7** 구 이력 호환: 신규 키 없는 노드·매출처 행으로 `RelatedCorpFields` 렌더 → 오류 없이 열림, 법인 보유자 목록 빈 상태, ④ 출력에 신규 키 없음.
- **T-8** 결과 컴포넌트: ⑱ 분류 표(3행: 1호·2호·제외) · ⑭ 카드 산식 문구·미적용 사유 · 고지 3종 · 옛 결과(`sec18ScopeNotice`만 있음) 렌더 불변.
- 수정되는 기존 테스트: `related-corp-form-tonecard.test.tsx:60`(섹션 3 제목 문자열).

### 9.2 파이프라인 (node) — `__tests__/calc/gift-deemed-rc-*` 관례
- **P-1** ④: `isGraphVisible` 닫힘이면 `intermediaryCorps: []` · 상위 전용 = `name`+`{0,1}` · `corpOwners` 번역(`upperRowId`→`corpShareholderId`) · ⑭ 게이트 밖에서 `sec14n2/n4` 미전송 · facts OFF도 전송.
- **P-2** ⑧ 격자: G-1~G-8 각 문구(위치 지목 토큰 포함) + 통과 짝(깊이-1 구 입력, 법인 보유자만 있는 노드, 손자회사형) + R-6 사유.
- **P-3** ⑧↔⑫ 정합 격자: {그래프 이상 8종} × {gate on/off} — 공용 함수라 같은 결과, ⑫ 신규 필드 **strip 탐지 anchor**.
- **P-4** 뮤테이션 probe: `isGraphVisible` 게이트 제거 · `pruneRefs` 한 갈래 제거 · 상위 전용 행 필터 누락 · 후손 제외 제거 시 위 테스트가 실패하는지.

### 9.3 E2E (Playwright, `e2e/CLAUDE.md` 규칙: testid·`getByLabel exact`, 임의 포트)
- **E-1 (신규, 손자회사형 full-flow 1건)** `e2e/gift-deemed-related-corp-multilayer-sec14.spec.ts` — 입력은 엔진 계획서 **C-15**(갑→H 50%·을→H 20%, H→C 100%, C→A 60%, B=H의 다른 자회사 H→B 40%, 매출 B 7,000,000,000 · 비특수 3,000,000,000): 주주 4행(갑 self 0%·을 relative 0%·C 법인 60%·병 other 40%) → 「+ 상위 법인 추가」 H(이름) + 개인 보유자 갑 50·을 20 → 「+ 간접출자법인 추가」 C(법인주주 select, 직접지분 60, 「+ 상위 법인 보유자 추가」 H 100%) → 매출처 B ⑭2호 via H·보유비율 40·사실 확인 3칸 ON → 계산 → 결과: ⑱ 분류 표(H=⑱1호, C=⑱2호) · ⑭ 카드 산식·금액 · **갑 19,200,000 · 을 1,920,000 · 합 21,120,000**(엔진 anchor와 동일 값 인용) · `rc-sec14-interp-notice` 표시. 사실 확인 1칸 OFF → `rc-sec14-unconfirmed-notice` + 가산 없음(합 70,400,000).
- **E-2** 순환/그래프 오류: C의 보유자에 H를 넣고 H의 보유자에 C를 시도 → 후보에 없음(UI 방지) 확인 · 합계 100% 초과 → 계산 클릭 시 ⑧ 위치 지목 문구.
- **E-3** 노드 삭제 정리: H 삭제 → C의 보유 행 사라지고 B의 ⑭2호 via가 「해당 없음」으로 복귀.
- **E-4** 회귀: 기존 `gift-deemed-related-corp.spec.ts`(:43-54 aria·placeholder·버튼 텍스트)·textbook-p3·q12 무변경 통과.

### 9.4 브라우저 수동 확인 (Do 단계, 미수행 — 지금은 Plan)
1. `/calc/gift-deemed` → 일감몰아주기 모달: 섹션 3에 두 종류 행·배지·두 개 추가 버튼 노출, 법인주주 없으면 섹션 3 숨김.
2. 손자회사형 입력(E-1 시나리오) → Network 탭 request body에 `corpOwners`·`name`·`stakeInBeneficiary {numer:0,denom:1}`·`sec14n2`·facts가 실리는지, 구 폼(상위 법인 없음)이면 이 키들이 **없는지**.
3. 삭제 정리: H 삭제 → C의 보유 행·B의 ⑭2호 via 해제 확인(console 경고 없음, 「Maximum update depth」 없음).
4. 모달 스크롤 길이·모바일 폭·다크 모드·인쇄 미리보기(⑱ 표·⑭ 카드가 A4 안에서 잘리지 않는지, `print:overflow-visible`).
5. 구 이력 재개(상위 법인 없던 이력) → 화면이 그대로 열리고 계산 결과가 이전과 같은지.
6. 결과 「이 금액으로 증여세 계산하기」 이관(선택 수증자 `subtotal`)이 변함없이 동작하는지.

---

## 10. 사용자 결정 필요 (Q-n) / 기본값(D-n) / 엔진 요청(E-n) / 미검증(V-n)

### Q-n — **사용자에게 꼭 물어야 할 것: 없음**
엔진 계획서의 Q-1(B 보유비율 직접 입력)·Q-2(§45의5 제외)는 조정자가 기본값으로 확정했고, UI 1판 Q-1~Q-10은 모두 닫혔다. 아래는 UI가 택한 기본값이라 뒤집고 싶을 때만 알려 주면 된다.

| D | UI 기본값 | 뒤집을 때의 영향 |
|---|---|---|
| D-1 | 섹션 3은 **한 목록 + 종류 배지**(직접 주주 / 상위 전용) | 두 목록 분리 시 select 후보·참조 정합 코드가 늘어남 |
| D-2 | 참조 키 = **폼 `row.id`**(법인 보유자·⑭2·4호 via), ④가 `corpShareholderId`로 번역 | `corpShareholderId` 키로 바꾸면 법인주주 select 변경 시 참조 고아 발생 |
| D-3 | 법인 보유자 후보에서 **자기·후손 제외**(UI에서 순환 불가) | 제외 안 하면 순환이 G-1(⑧)에서만 잡힘 |
| D-4 | 보유자 합계 배지는 **비차단 파생 표시**, 관문은 ⑧ G-3 | 실시간 차단은 입력 중 오류 노출 소음 |
| D-5 | ⑭1호 고아 참조도 `pruneRefs`가 같이 정리 | 기존 동작(엔진이 무시)과 달리 `""`로 바뀌는 작은 동작 변경 |
| D-6 | ⑮2호 목록은 `owners.length>0` 노드만 | 전 노드 표시 시 쓰이지 않는 배당가능이익 칸 |
| D-7 | `sec18ScopeNotice`는 옛 저장 결과용 **렌더 유지** | 렌더 삭제 시 옛 이력 결과에서 고지 소실 |
| D-8 | 섹션 3 제목을 「간접출자법인 (법인주주·상위 법인의 소유 구조)」로 갱신, 기존 aria·placeholder·버튼 텍스트·testid는 **유지** | 제목 유지 시 테스트 수정 불요하나 의미 불일치 |

### E-n — 엔진 계획서에 요청(합칠 것)
- **E-1** `sec14Items`(표시명·호별 후보·미적용 사유) — 반영됨(엔진 §3.8), 필드 정확한 이름 확정 요청.
- **E-2** 수증자별 2호 단서·4호 경유 가부를 엔진이 `owners`/그래프에서 도출(입력 칸 없음) — 반영됨(엔진 §3.5).
- **E-3** `validateOwnershipGraph` 반환을 **구조화**(`code`·`nodeIndexes`·`detail`) + 공용 포맷터(§5.1).
- **E-4** `sec18Classification` echo 필드(§6.2) · **E-5** `sec14GroupNotApplied` 타입.
- **E-6** `RcSec14Link`의 facts 키 이름(2호 3개·4호 4개)과 `via` 필드명 확정 → UI 폼 `facts` 키 1:1.
- **E-7** `sec18Classification`·`sec14Items`·알림 문자열은 **표시명만**(내부 id 금지, `feedback_no_internal_id_in_result`).

### V-n — 미검증
| V | 내용 | 확인 |
|---|---|---|
| V-1 | 2호 단서 «간접출자관계»가 ⑱을 요구하지 않는다는 엔진 읽기(엔진 V-12) · ⑱ 경로 필터 «경로상 모든 법인 ⑱»(엔진 V-11) — UI는 결과 사유 표시만 | 엔진·해석례(해석례 없음) |
| V-2 | 4호 가목 «보유» 직·간접 범위(엔진은 직접 보유를 자동 불성립) | 해석례 확인 필요 |
| V-3 | `hint-length-policy` 150자 가드 — 가·나·다목 verbatim description·B 보유비율 hint | 작성 시 `npx vitest run __tests__/components/hint-length-policy.test.ts` |
| V-4 | 결과 섹션이 `ToneCard` 대신 직접 className을 쓰는 관례(`RelatedCorpResultSection.tsx:64-79,92`)를 새 카드도 따를지 | 결과뷰 규칙 재확인 |
| V-5 | 새 결과 카드가 «계산 결과 선택 출력»(8 결과뷰 공통화) 선택 단위에 포함되는지 | `DeemedGiftResultView` 선택 출력 훅 grep |
| V-6 | 기존 ⑭3호 보유비율 상한(>100%) 미검증 — 신규에만 두면 형제 경로 비대칭 | 별건 판단 |
| V-7 | `sec14GroupNotApplied` 형식(엔진 types) — 렌더 방식이 문자열/구조에 따라 갈림 | 엔진 확정 후 |
| V-8 | 노드 20·경로 200 상한이 실무 구조에 충분한지(엔진 V-15) — UI는 20개에서 추가 버튼 비활성 | 엔진 확정값 인용 |
| V-9 | `DeemedDetailModal` 안 스크롤·모바일에서 노드 편집기가 길어지는 정도 | 브라우저 수동 확인 |
| V-10 | 후손 제외 후보 계산이 노드 20개·경로 다수에서 렌더 비용 문제 없는지(useMemo, 매 렌더 DFS) | 수동·프로파일 확인 |
| V-11 | 주식양도세 `DeemedProfit453Card`와 이 화면 사이 값 연결 경로 없음(양도세 의제취득 인터페이스 영향 없음 판단의 근거) | grep 재확인 |
| V-12 | 엔진 계획서 §1 법령 인용 중 시행본 개별 대조 미완 항목(엔진 V-4·V-5) — UI 문구는 현행(2026-10-01) 본문 verbatim만 사용 | 엔진 시니어 |

---

## 11. Do 단계 체크리스트 (UI)
- [ ] ①②③ optional 필드 + 구 이력 anchor · ④ `isGraphVisible` 게이트·번역·⑭ 게이트 · ⑤ 새 파일 2개 추출(섹션 3·⑭ 박스) + `related-corp-node-ops.ts` · ⑥ 해당 없음 · ⑦ ⑱ 분류 표·⑭ 카드·고지 · ⑧ G-1~G-8·R-6 · ⑫ 공용 함수 호출(⑧↔⑫ 격자) · ⑬⑭ grep 자가점검
- [ ] 3대 정책 자가 점검: `useEffect → store` 미러링 없음(참조 정리·후보·합계는 onChange 순수 함수·useMemo) · 자동 안분 fallback 없음(미입력=차단, 선언 OFF=불성립) · ⑧ 동기화(④·⑤·⑧ 모두 `isGraphVisible`·같은 ⑭ 게이트 술어, ⑫는 공용 `validateOwnershipGraph`)
- [ ] `npx tsc --noEmit` 0건 · `npx vitest run __tests__/tax-engine/gift-deemed/ __tests__/calc/ __tests__/components/` · `npm run test:gift`
- [ ] 브라우저 수동 확인(§9.4) 또는 미수행 명시 · `ui-engine-sync-checker` 호출

---

## 12. 구현 기록 (Do 단계, 2026-12-11) — 계획서와의 차이

- **`pruneRefs`는 `upperRowId === ""`(방금 추가해 아직 법인을 고르지 않은 상위 법인 보유자 행)를 보존한다** — §3.4 초안은 «목록에 없는 id 전부 제거»였는데, 그러면 「+ 상위 법인 보유자 추가」를 누르는 즉시 빈 행이 지워진다(컴포넌트 테스트가 잡았다). ⑧이 「선택하세요」로 막는다.
- **미확인(선언 OFF)은 `sec14GroupNotApplied` 목록에 오르지 않는다** — 엔진은 그것을 `sec14UnconfirmedNotice`와 ⑭ 카드의 호별 «미적용 — 요건 미확인» 줄로만 낸다(엔진 계획서 §11). UI는 두 곳을 그린다.
- **⑮2호 배당 목록은 `owners.length > 0`인 노드만**(§3.6) — 노드 라벨에 표시명을 덧붙였다.
- **과세매출비율 표기는 `Frac`(세로 분수)** — 리터럴 `÷` 금지 게이트(`literal-division-render.test.ts`)에 맞췄다.
- 새 파일: `related-corp-node-ops.ts`(순수 함수 + 엔진 게이트 re-export)·`related-corp-corp-nodes.tsx`(섹션 3)·`related-corp-sec14-block.tsx`(⑭ 박스)·`related-corp-form-styles.ts`(공용 상수)·`RelatedCorpSec14Cards.tsx`(⑱ 분류 표·⑭ 카드·고지). 엔진·④⑧⑫ 파일은 건드리지 않았다.
