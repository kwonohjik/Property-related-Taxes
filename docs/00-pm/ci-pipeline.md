# CI·테스트 범위·머지 — 상세와 배경

> 2026-10-26 루트 `CLAUDE.md`에서 옮겨 왔다(그 파일은 매 세션 통째로 로드되므로 규칙 요약만 남겼다). **지켜야 할 규칙은 루트 `CLAUDE.md`의 「테스트」·「커밋·PR·머지」·「CI」 절**에 있고, 이 문서는 그 근거와 실측 이력이다. CI·워크플로·샤드·타임아웃·머지 절차를 바꾸거나 CI 실패를 조사할 때 먼저 읽는다.
>
> 날짜가 붙은 수치는 그 시점의 실측이다. 현행 구성(샤드 수·타임아웃)의 정본은 `.github/workflows/ci.yml`·`playwright.config.ts`·`vitest.config.ts`다.

## CI는 GitHub 호스팅 러너에서 돈다 (2026-08-04 환원 — 저장소 public 전환)

2026-07-31~08-04에는 **self-hosted(개발자 Mac)**로 돌렸다. 이유는 **비공개 저장소**의 무료 한도였다 — 월 2,000분인데 종전 CI는 `push`·`pull_request`를 **둘 다** 트리거해 변경 1건당 **2회**(각 10.4~14.4분 실측) 돌아 **약 83건**이면 소진됐고(2026-07-30 하루 9건 머지 ≈ 216분), 소진 후 실행은 3~13초 만에 거부되어(`spending limit needs to be increased`) **과금도 신호도 없는** 상태였다.

**저장소가 public이 되면서 두 전제가 동시에 뒤집혔다**:

1. **public 저장소는 호스팅 러너가 무료**다 — Actions 분을 쓰지 않으므로 한도 문제 자체가 사라졌다.
2. **public에서 self-hosted는 위험**하다 — fork PR이 개발자 Mac에서 임의 코드를 실행할 수 있다. GitHub이 명시적으로 권장하지 않는 조합이다.

부수 효과로 **Mac 전원과 무관하게 CI가 돈다**(종전에는 러너가 꺼져 있으면 체크가 큐에 대기했다). `~/actions-runner/`는 더 이상 CI 경로가 아니다 — 서비스는 중지해도 된다(`~/actions-runner/svc.sh stop`).

> ⚠️ **저장소를 다시 비공개로 되돌리면 1번 근거가 사라진다.** 그때는 사용량을 먼저 확인하고 self-hosted 복귀를 검토할 것 — `scripts/check-workflow-runner.sh`의 방향도 함께 되돌려야 한다.

**역할 분담 — pre-push와 중복되지 않게**:

| | 시점 | 내용 |
|---|---|---|
| **pre-push** | 매 푸시 (빠름) | 폰트·톤 + typecheck + **lint** + **범위 선택** 테스트 |
| **CI** | PR 1회 (철저) | fresh checkout + **`npm ci`** + typecheck + lint + **전체** 테스트(vitest 6샤드) + **E2E**(12샤드) |

### 🔴 호스팅 러너는 Mac보다 훨씬 느리다 — job 분리 + E2E 4샤딩 (2026-08-05)

환원 직후의 **단일 job 구성은 호스팅 러너에서 한 번도 완주하지 못했다**(3전 3패, 전부 타임아웃 취소 — PR #1056·#1058·#1059). 실측 분해(run 30962559594):

| 단계 | 호스팅(ubuntu-latest) | self-hosted(Mac) |
|---|---|---|
| npm ci·typecheck·lint | 2.5분 | ~1.5분 |
| npm test (vitest) | **18.7분** | 3.1분 |
| E2E 894건 | **~29분**(2 worker) | ~5분(5 worker) |
| **합계** | **~50분** | 9~10분 |

원인은 **코어 수**다 — 호스팅 러너는 2 worker, Mac은 5 worker로 잡힌다. vitest·Playwright 둘 다 코어 수에 비례해 병렬도를 정하므로 그대로 몇 배가 된다.

⇒ **`check`(vitest)와 `e2e`를 별도 job으로 분리**하고 E2E를 **6샤드**로 나눈다(2026-08-04 4샤드로 시작 → **2026-08-08 `a8da141d`에서 6샤드** → **2026-10-21 12샤드** — 테스트가 894건에서 2574건으로 늘어 샤드당 580~982초가 됐다. 무료 플랜 동시 job 상한 20에 PR 1건이 17 job이라, PR 두 건이 동시에 돌면 일부가 대기한다). 두 job은 서로 기다리지 않는다(`needs` 없음) — public 저장소는 Actions 분이 무료라 **벽시계가 유일한 비용**이다. 샤드 리포트는 `e2e-report` job이 `merge-reports`로 HTML 하나로 합친다.

> ⚠️ **"실측 10분"은 Mac 수치였다.** PR #1059가 그 값을 호스팅 실측으로 오인해 타임아웃을 25분으로 줄였고, 결과는 **더 일찍 죽은 것뿐**이었다. `timeout-minutes`는 **호스팅 러너 실측**으로만 갱신할 것 — 러너가 다르면 다른 숫자다.
>
> ⚠️ **샤드 수를 바꾸면 `--shard=N/12`의 분모도 함께** 바꿔야 한다(`ci.yml`의 e2e matrix에 같은 경고가 있다). 어긋나면 일부 테스트가 어느 샤드에도 안 들어가 **조용히 실행되지 않는다**.

### 🚦 CI 범위 판정 — 테스트만 바꾼 PR은 job을 건너뛴다 (2026-12-06)

**문제(실측)**: 무료 플랜 동시 job 상한 20에 PR 1건이 17 job이다. 최근 성공 run 25회(2026-12-04~06)에서 job 대기 없이 돈 12회는 벽시계 **16.9~24.7분**, 다른 PR과 겹쳐 job이 1분 넘게 대기한 13회는 **27.1~48.6분**이었고 대기만 최대 **33.4분**이었다. job 소요의 88%가 테스트 본체라(run 47587743442: job 합 13,406초 중 본체 외 1,600초) 준비 단계를 줄여서는 풀리지 않는다.

**관찰**: 최근 머지 PR 120건 중 CI가 도는 119건의 **34건(29%)**이 앱 코드 없이 `__tests__/`·`e2e/`만 바꿨다(`__tests__`만 5 · `e2e`만 10 · 둘 다 19). 그 PR의 E2E·vitest 결과는 master와 같다.

**규칙**(`scripts/select-ci-scope.sh`, 판정 테스트 `scripts/select-ci-scope.test.sh` — `scope` job이 판정 전에 먼저 돌린다):

| 바뀐 파일 | vitest 6샤드 | E2E |
|---|---|---|
| `*.md`·`docs/`·`.claude/` | 영향 없음 | 영향 없음 |
| `__tests__/**` | 전체 | 영향 없음 |
| 최상위 `e2e/*.spec.ts` | 영향 없음 | 그 spec만(`e2e-changed` job 1개 · 41개 이상이면 12샤드) |
| `e2e/` 그 밖(`_helpers`·`_fixtures`·`known-failures.ts`) | 전체 | 전체 |
| 그 외 전부 · 관련 변경 없음 | 전체 | 전체 |

- 교차 의존 실측(2026-12-06 grep): vitest는 `e2e/_helpers/validation-field-jump-cases*`를 import하고(5개 테스트 파일) `playwright.config.ts`도 import한다 → 헬퍼·설정 변경은 vitest도 전체. E2E는 `__tests__`를 import하지 않는다(주석 언급만).
- **안전측 폴백**: `scope` job이 실패하면 `test`·`e2e`는 `needs.scope.result != 'success'`로 **전체**를 돈다. typecheck + lint는 판정과 무관하게 항상 돈다.
- 생략된 job은 체크에 `SKIPPED`로 남는다. 머지 판정은 「`typecheck + lint` SUCCESS + 나머지 SUCCESS/SKIPPED」다 — draft PR은 전 job이 SKIPPED라 typecheck SUCCESS 조건이 둘을 가른다.
- pre-push 판정(`select-test-scope.sh`)은 `e2e/_helpers/**`를 vitest 대상으로 본다(2026-12-06 수정 — 종전에는 `e2e/*` 전체를 vitest 무관으로 봐서 헬퍼만 바꾸면 pre-push가 vitest를 건너뛰었다). 2026-12-21부터 TS 헬퍼는 import 그래프로 고르고(graph), 그 밖의 헬퍼 파일은 전체다.

**함께 검토하고 보류한 안 — E2E 프로덕션 빌드(`next build`+`start`)**: 맥미니 실측(샤드 5/12, 2 worker, 2026-12-06 1회)에서 dev 5.9분 → prod 4.6분(**−21%**), 빌드 70초(그중 타입 검사 53초는 `check` job과 중복). 그러나 ① `next start`는 NODE_ENV=production이라 `shouldBypassRateLimit`가 항상 false(`lib/api/rate-limit.ts:117` 보안 불변식)여서 그대로는 rate limit에 걸린다 — 불변식을 바꿔야 한다. ② prod 1회에서 `e2e/mixed-use-asset-major-commercial-modal.spec.ts:36`이 flaky(드롭다운 옵션 not visible, 재시도 통과). ③ Mac 비율이라 2코어 러너 효과는 미측정. 다시 꺼낸다면 CI 실험 PR로 호스팅 러너에서 잴 것.

### 🔒 master 필수 체크 「CI 통과」 — 서버 관문 (2026-12-11)

그때까지 master에 브랜치 보호가 없어 CI는 머지를 막지 못했다(실질 관문은 pre-push뿐). 이제
**브랜치 보호의 필수 체크 하나**(`CI 통과` — `ci.yml`의 `gate` job)가 머지를 막는다.

| 설정 | 값 | 이유 |
|---|---|---|
| 필수 체크 | `CI 통과` 하나(앱 = GitHub Actions) | 개별 job을 걸면 범위 판정으로 생략된 matrix job이 `E2E (${{ matrix.shard }}/12)`처럼 펼쳐지지 않은 이름으로 남아(#4206 실측) 그 PR이 영영 대기한다. 샤드 수를 바꿀 때마다 보호 설정도 고쳐야 한다 |
| `strict`(최신 master 반영 요구) | 끔 | 켜면 master가 움직일 때마다 rebase + CI 12분 재실행 — 동시 세션이 많아 대기열만 늘어난다. 대신 머지 직전 `git grep origin/master` 재확인(memory `feedback_merge_recheck_base_moved`) |
| `enforce_admins` | 켬 | 모든 세션이 관리자 계정이라 끄면 `gh pr merge --admin`·master 직접 push로 우회된다 |
| 리뷰 요구 | 없음 | 1인 저장소 |

✅ **2026-12-11 켬** — PR #4223 실행에서 `CI 통과` 대조 로그(판정 5건 일치)와 보고 앱 `github-actions`(app_id 15368)를 실측한 뒤 설정했다.

**`gate` job이 하는 일** — 범위 판정(`scope`)이 「돌린다/생략」이라 한 것과 실제 결과를 대조한다.
판정이 돌린다인데 생략됐거나, 생략인데 돌았거나, 하나라도 실패·취소면 실패한다. `typecheck + lint`는
문서만 바꾼 PR이 아니면 반드시 `success`여야 한다. E2E 리포트 병합은 기다리지 않는다.

- ⚠️ `if: always()`여야 한다. 필수 체크 job이 **SKIPPED면 GitHub은 통과로 본다** — `!cancelled()`로 두면
  실행을 취소했을 때 SKIPPED로 남아 CI 없이 머지된다. draft PR도 같은 이유로 건너뛰지 않고 실패시킨다.
- ⚠️ **워크플로 `paths-ignore`를 없앴다.** 워크플로가 안 돌면 필수 체크가 보고되지 않아 문서만 바꾼 PR
  (최근 머지 100건 중 2건)이 「Expected — Waiting for status」로 막힌다. 그런 PR은 `scope`가
  `check=skip`으로 판정해 나머지 job을 건너뛴다(같은 범위: `*.md`·`docs/`·`.claude/`).
- ⚠️ `gate` job의 `name`을 바꾸면 보호 설정의 체크 이름도 바꿔야 한다 — 어긋나면 모든 PR이 막힌다.
- ⚠️ **`matrix-update.yml`(분기별)이 여는 PR은 CI가 안 돈다** — `GITHUB_TOKEN`으로 만든 PR은 워크플로를
  트리거하지 않는다. 그 PR은 사람이 한 번 닫았다 다시 열면(`reopened`) CI가 돈다.
- auto-merge(`gh pr merge --auto`)는 이제 「CI 통과 후 머지」로 동작한다. `scripts/ship.sh`는 필수 체크가
  있는지 먼저 확인하고 예약한다(없으면 멈춤 — 보호가 사라지면 `--auto`는 다시 즉시 머지가 된다).

```bash
# 현재 설정 보기
gh api repos/{owner}/{repo}/branches/master/protection --jq '{checks: .required_status_checks.checks, strict: .required_status_checks.strict, admins: .enforce_admins.enabled}'
# 긴급 해제(CI 장애 등) — 끝나면 반드시 다시 켠다
gh api -X DELETE repos/{owner}/{repo}/branches/master/protection
# 다시 켜기
gh api -X PUT repos/{owner}/{repo}/branches/master/protection --input - <<'EOF'
{"required_status_checks":{"strict":false,"checks":[{"context":"CI 통과","app_id":15368}]},
 "enforce_admins":true,"required_pull_request_reviews":null,"restrictions":null}
EOF
```

### 🔴 병목은 E2E가 아니라 vitest였다 — 전역 jsdom + 샤딩 부재 (2026-08-25)

E2E를 6샤드로 나눈 뒤 **임계 경로가 `check` job으로 옮겨갔다**. 실측(run 32738876959):

| job | 소요 | 내역 |
|---|---|---|
| **check** | **976초(16.3분)** | npm ci 17초 · typecheck 22초 · lint 59초 · **vitest 862초(88%)** |
| E2E 6샤드 | 261~476초 | 준비 54초 · 테스트 261~419초 |

**전체 벽시계 16.3분을 `check` job 하나가 결정**했다. 원인 둘을 실측으로 갈랐다:

1. **전역 jsdom** — `vitest.config.ts`가 `environment: "jsdom"`을 전역으로 걸어 순수 함수 엔진 테스트(`__tests__/tax-engine/`)까지 파일마다 jsdom을 세웠다. 전건 1488파일 CPU 1811초 중 **environment가 545초(30%)** 로, **실제 테스트 실행 89초의 6배**였다. `--environment=node`로 전건을 돌려 DOM이 실제로 필요한 파일을 세니 **1488 중 149건(10%)**, 그중 `.test.ts`는 **3건**뿐이었다. ⇒ `.test.tsx` = jsdom / `.test.ts` = node 분리로 **CPU −28%**(1811→1305초, 벽시계 223→160초). CI는 2 worker라 CPU가 곧 벽시계다.
2. **샤딩 부재** — E2E만 나뉘어 있었다. `--shard=N/4`가 CPU를 정확히 1/4로 가른다.

⇒ **`check`(typecheck+lint) / `test`(vitest 4샤드) / `e2e`(6샤드)** 3-job 구성.

**✅ 호스팅 러너 실측 (run 32782638501 · 32783795938 — PR #1276, 2회)**:

| job | 소요 | 내역 |
|---|---|---|
| typecheck + lint | 175초 | npm ci 27 · typecheck 38 · **lint 94** |
| test 4샤드 | 259~300초 | npm ci 23 · **vitest 253초** |
| E2E 6샤드 | 285~458초 | |
| 리포트 병합 | 45초 | |

**벽시계 976초(16.3분) → 461·504초(7.7~8.4분), 약 −50%.** 임계 경로는 예정대로 E2E로 옮겨갔다(최장 샤드 + 리포트 = 벽시계).

> ⚠️ **E2E 샤드는 run마다 285~458초로 흔들린다**(러너 인스턴스 변동 — 법제처 API 실패가 러너 인스턴스에 종속됐던 것과 같은 층위). **1회 측정으로 벽시계를 단정하지 말 것** — 첫 run의 461초만 보고 「7.7분」이라 적었다가 2차 504초로 정정했다.

> ⚠️ **「CPU ÷ 샤드 수」 추정은 과소평가한다** — 샤드당 155초로 예상했으나 실측 **253초(1.6배)** 였다. 샤딩은 테스트 실행을 나누지만 **transform·import 같은 고정비는 샤드마다 중복**된다(전건 import 1100초는 파일이 1/4이어도 공통 모듈만큼 반복된다). **샤드를 더 늘려도 이 고정비 아래로는 내려가지 않는다** — 다음 병목은 샤드 수가 아니라 고정비다.

> ✅ **샤드 커버리지를 실측 검증했다** — 4샤드 합집합 1488파일 = 디스크 1488파일, 샤드 간 중복 0, 누락 0(json 리포터로 파일 집합 대조). 실행 집합은 **구 설정과도 완전히 동일**하다(양쪽 다 1488파일·16366 passed, 차집합 0). 「조용한 미실행」 함정은 vitest 샤딩에도 그대로 적용되므로 **분모를 바꾸면 이 대조를 다시 할 것**.
>
> 🔴 **`--reporter=dot`의 요약은 파일 6개·테스트 65건을 적게 집계한다**(1488/16380을 1482/16315로 보고). 커버리지를 대조할 때 **dot 요약과 json을 섞어 비교하면 있지도 않은 누락이 만들어진다** — 이 작업 중 실제로 그렇게 오판해 「구 설정이 6파일을 빠뜨렸다」는 결론까지 갔다가 구 설정 json 실행으로 뒤집었다. 커버리지 대조는 **한 리포터로 통일**할 것.
>
> ⚠️ **부수 효과가 CI보다 클 수 있다** — 환경 분리는 로컬 `npm test`도 223→160초로 줄인다. 매 푸시 pre-push에서 체감된다.
>
> ⚠️ 컴포넌트를 렌더하는 `.test.ts`를 새로 만들면 `document is not defined`로 실패한다. 파일을 `.test.tsx`로 만들거나 `vitest.config.ts`의 `DOM_TS`에 추가할 것.
>
> 🔴 **`node` 프로젝트는 모듈 격리를 끈다**(2026-10-21 — import가 테스트 실행의 7배였다). mock·stub·가짜 타이머·store·Storage·전역 대입을 쓰는 파일(보조 파일 경유 포함)은 `vitest.config.ts`가 자동으로 `node-isolated`로 보낸다. 패턴으로 못 잡는 모듈 수준 상태가 새면 앞 파일 덕에 통과하는 거짓 초록이 될 수 있어, `vitest-isolated.yml`(주간)이 같은 파일을 `--isolate`로 다시 돌린다. 공유 쪽에서만 깨지면 `FORCE_ISOLATED`에 넣을 것.

### ⏱️ E2E 샤드가 25분 한도에 붙었다 → 35분 (2026-12-29 호스팅 실측)

`ci.yml` 완료 실행 39회(2026-12-28 09:42 ~ 12-29 07:43 UTC, 재실행 시도 포함)의 `E2E (N/12)` job 소요(시작~완료):

| 구분 | n | 중앙값 | p90 | p95 | 최대 |
|---|---|---|---|---|---|
| 통과한 샤드 | 581 | 15.8분 | 19.7분 | 20.7분 | 24.5분 |

브라우저 설치 step(통과·취소 전체 표본): 중앙값 21초 · p95 38초 · 최대 655초.

- 25분 한도에 걸려 `cancelled`가 된 샤드가 5건이다. 그중 4건은 브라우저 설치(apt)가 359~655초였다. 테스트 실패 때문이 아니었다(PR #5001의 8번 샤드는 369건 중 364건 통과 뒤 취소).
- 통과 샤드도 20분을 넘은 것이 50/581건이고, 중앙값이 11-11 실측(10.9분)에서 15.8분으로 늘었다.
- **결정**: E2E 샤드 job만 **25분 → 35분**. 타임아웃은 멈춘 잡을 끊는 장치라 정상 실행 시간은 달라지지 않는다. `test`·`e2e-changed`·나머지 job은 그대로다.
- 하루 남짓의 표본이다. 테스트가 계속 늘면 한도를 다시 올리기보다 샤드 배분을 먼저 본다.

### ⏱️ test 4샤드가 25분 한도에 붙었다 → 6샤드 (2026-12-27)

- 실측(PR #4840~#4920의 `test` job): 샤드당 13~25분. #4916(샤드 4/4)·#4918(샤드 3/4)이 「exceeded the maximum execution time of 25m0s」로 취소돼 「CI 통과」가 실패했다. 다른 샤드는 통과했고 테스트 실패는 없었다.
- **결정**: 한도 25분은 두고 **4 → 6샤드**.
- 합집합 대조: vitest의 분배 함수(`sequence.sequencer`의 `shard`)를 6개 인덱스로 불러, 합집합이 전체 테스트 파일과 같고 중복이 없음을 확인했다.
- PR 1건의 동시 job은 check 1 + test 6 + E2E 12 = 19개로 무료 플랜 상한 20에 가깝다. PR 두 건이 동시에 돌면 일부가 대기한다.

### ⏱️ test 4샤드가 15분 한도에 붙었다 → 25분 (2026-11-11 호스팅 실측)

`test` job의 `timeout-minutes: 15`는 2026-08-25 실측(259~287초 — 테스트 1482파일)에 3배 여유를 둔 값이었다. 테스트가 4,070여 파일로 늘면서 그 근거가 낡았다. 최근 CI 40회(2026-11-11 00:14~14:03 UTC, 호스팅 러너)에서 **완료된 잡만** 집계한 소요(job 시작~완료):

| job | n | p50 | p90 | p95 | 최대 | 한도 | 최대/한도 |
|---|---|---|---|---|---|---|---|
| test 4샤드 | 154 | 12.3분 | 13.9분 | 14.2분 | **15.0분** | 15분 → **25분** | **100%** → 60% |
| E2E 12샤드(통과) | 444 | 10.9분 | 12.8분 | 13.1분 | 13.8분 | 25분 | 55% |
| typecheck + lint | 38 | 4.7분 | 5.8분 | 6.2분 | 6.2분 | 10분 | 62% |
| E2E 리포트 병합(통과) | 37 | 1.5분 | 1.6분 | 1.7분 | 2.0분 | 10분 | 20% |

- test 샤드 154건이 모두 통과했지만 **최대가 한도(15.0분)와 같았다** — PR #3182 CI에서는 test 샤드 2·3이 취소(CANCELLED)돼 재실행했다(run 42841905718의 attempt 2에서 통과 — 취소된 첫 시도의 소요는 지금 조회되지 않아 **원인이 15분 한도인지는 확인하지 못했다**. 재실행에서 샤드 3은 14.4분이었다). 샤드별 중앙값은 샤드 1 12.4분 · 샤드 2 12.8분 · **샤드 3 13.2분** · 샤드 4 11.0분으로 샤드 3이 가장 높고, 최대 15.0분도 샤드 3이다. 그 샤드 3(15.0분)의 단계 분해: vitest 806초(13.4분) · npm ci 75초 · checkout·setup-node 각 6초.
- 13분을 넘은 샤드가 53/154건, 14분을 넘은 샤드가 10/154건이다. 테스트가 매일 늘어 한도 여유가 빠르게 줄고 있었다(8월 실측 4.3~5.0분 → 11월 중앙값 12.3분).
- **결정**: test만 **15분 → 25분**(p95의 약 1.8배 — E2E 샤드가 25분에 최대 13.8분인 것과 같은 수준). 나머지 job은 한도 대비 최대 62% 이하라 그대로 둔다. 타임아웃은 멈춘 잡을 끊는 장치라 한도를 올려도 정상 실행 시간은 달라지지 않는다 — 걸리는 시간이 아니라 «한도 밖으로 밀려 취소되는 위험»을 줄인다.
- 이 값은 **호스팅 러너 실측**이다(위 `⚠️ "실측 10분"은 Mac 수치였다`의 규칙). 단일 날짜 표본이라 테스트가 더 늘면(예: 2배) 다시 재야 한다.
- 후속 후보 → **샤드 3 불균형은 아래 실측 후 손대지 않기로 종결**(2026-11-12). 샤드 수를 바꾸거나 파일 분배를 조정하려면 `--shard=N/4`의 분모를 바꾸는 일이라 합집합 = 전체(누락·중복 0)를 json 리포터로 다시 대조해야 한다.

#### 샤드 3 불균형 실측 (2026-11-12, Mac 전체 1회 · 종결)

vitest 4.1.12의 샤드 배정은 «파일 경로(루트 기준, 앞에 `/` 포함)의 sha1을 정렬 → 파일 수가 같게(나머지는 앞 샤드부터 +1) 연속 구간으로 자르기»다(`node_modules/vitest/dist/chunks/coverage.DM_a_rWm.js`의 `BaseSequencer.shard`). **파일 수는 균등하지만 무게는 고려하지 않는다.** `vitest run --reporter=json` 전체 1회(4,075파일 · 49,932건 통과)의 파일별 `endTime - startTime`을 같은 규칙으로 샤드에 대입했다.

| 샤드 | 파일 | `node-isolated` | jsdom(`.tsx`) | 비싼 두 종류 합 | 테스트 수 | 파일별 실행시간 합 | CI 중앙값(11-11) |
|---|---|---|---|---|---|---|---|
| 1 | 1,019 | 214 | 255 | 469 | 11,764 | 113초 | 12.4분 |
| 2 | 1,019 | 231 | 250 | 481 | 11,759 | 112초 | 12.8분 |
| **3** | 1,019 | **249** | 252 | **501** | 13,503 | 116초 | **13.2분** |
| 4 | 1,018 | 235 | 229 | 464 | 13,228 | 108초 | 11.0분 |

- **테스트 실행시간은 균등하다** — 샤드 간 ±3.5%. 무거운 파일 한두 개가 몰린 것도 아니다(상위 20개 파일이 전체의 18.6%, 최대 15.0초 `__tests__/kiwoom/stock-master.test.ts`).
- 파일마다 모듈을 새로 불러오는 `node-isolated`와 jsdom 파일(준비 비용이 큰 종류)의 합 순위(샤드 4 < 1 < 2 < 3)가 CI 중앙값 순위와 **같다**. 샤드 3이 가장 많다.
- ⚠️ **확정하지 못했다** — 샤드가 4개뿐이라 상관만 본 것이다. `endTime - startTime`에는 파일 준비(import·transform) 시간이 들어 있지 않고, Mac 수치라 CI 시간으로 환산할 수 없다.
- **완전히 평탄해져도 최대 약 0.85분**(샤드 3 중앙값 13.2분 → 평균 약 12.35분)이고, E2E 중앙값이 10.9분이라 PR 전체 대기는 1분 안쪽으로만 달라진다. 한도를 25분으로 올려 취소 위험은 이미 없어졌다.
- **결정**: 손대지 않는다. 다시 검토한다면 ① `vitest.config.ts`에 `node-isolated`·jsdom에 가중치를 주는 커스텀 샤드 규칙(vitest 내부 클래스 상속 — 버전 업 시 깨질 수 있음), ② 샤드 5개(PR당 17 → 18 job, 무료 플랜 동시 상한 20) 중 하나이며, 어느 쪽이든 합집합 = 전체를 json 리포터로 대조한다.

### ✅ 법제처 API 의존 spec은 **fixture mock** (2026-08-06 — 원인 규명 후 해소)

`law-*.spec.ts` 16파일 **29건** 중 **5건**(POPUP-1·HTML-1·TBL-1·CITE-1·IMP-1)만 **조문 본문**을 단언한다. 나머지 24건은 다이얼로그 제목·라우팅 배너 등 **props/정규식 파생 값만** 보므로 API 없이도 통과한다 — **즉 24건 통과는 API 가용성을 증명하지 않는다**(`PLAW-2`가 실패 run에서 1.2초 통과).

**원인 규명 (48회 전수 실측)**: success **32** · failure **16** = **실패율 33%**. 상시 장애가 아니라 **러너 인스턴스에 종속된 이항(binary) 상태**다 — `31055656433`(23:14 실패)이 도는 **중에** 시작한 `31055699662`(23:15)·`31055996368`(23:20)은 **둘 다 성공**했다. ⇒ 시각·동시성·OC 키 요인이 아니다.

계기는 **`836139a1`(2026-08-04)** 이다. public 전환으로 self-hosted(**개발자 Mac = 한국 IP**) → **`ubuntu-latest`(Azure = 해외 IP)** 로 환원했고, 법제처 DRF가 Azure 대역 **일부**에서 연결되지 않는다. 전면 차단은 아니다(미국에서 `www.law.go.kr` 연결 성공). 증상은 `fetch failed` — **HTTP 레이어에 도달조차 못 한** 저수준 실패다(4xx/5xx면 `법제처 API 오류 (503)`으로 뜬다).

> ⚠️ **기각된 가설**(재검토 금지): 샤드 동시 호출(당시 4샤드 — 오진: `--workers=1`로도 실패) · IPv6(AAAA 레코드 없음) · 캐시(`.legal-cache/`는 `.gitignore:48`이라 CI엔 애초에 없다) · 해외 IP 전면차단 · 시간대.

⇒ **판별은 소요시간으로 즉시 된다** — success **2분20초~4분13초**, failure **10분18초~10분35초**(48건 예외 없음).

⇒ 5건을 `page.route` **fixture mock**으로 돌렸다(`e2e/_helpers/law-api-mock.ts`). 외부 정부 API 의존 E2E를 mock하는 것은 이 저장소의 **확립된 패턴**(14 spec)이고 `law-*`만 예외였다. 가용성 감시는 **`.github/workflows/law-api-health.yml`(주간 스케줄)** 이 이어받는다 — `LAW_E2E_LIVE=1`이 mock을 우회한다.

> 🔑 **키는 여전히 필요하다.** `/law` 페이지는 `KOREAN_LAW_OC`가 없으면 검색창을 렌더하지 않고 안내 화면을 띄운다 — mock으로 우회되지 않는 **서버 사이드 게이트**다.
> ⚠️ **fixture는 실제 응답 원문이어야 한다.** 실응답은 박스표가 개행 없이 한 줄로 붙어서 오고, 그것을 복원하는 `restoreBoxTableLines`를 지키는 것이 HTML-1의 존재 이유다. 손으로 만든 이상적인 JSON을 넣으면 **회귀 테스트가 조용히 무의미해진다**. 갱신은 `LAW_FIXTURE_CAPTURE=1`(한국 IP에서).

> 🔴 **교훈 — `continue-on-error`는 체크를 초록으로 만들지 않는다** (실측 정정 2026-08-05, 이 문제로 배운 것이라 남긴다).
> **job 레벨 플래그는 그 job의 conclusion을 `failure` 그대로 둔다**:
>
> | run | law 결과 | job conclusion |
> |---|---|---|
> | 30968955696 | 29 passed | success (실제 통과) |
> | 30974419277 | **5 failed** | **failure** ← 플래그가 있어도 빨간불 |
>
> 그때 머지가 가능했던 것은 **master에 브랜치 보호가 없기** 때문이지 플래그 덕이 아니었다.

### ⏱️ CI 테스트 타임아웃 60초 (로컬 30초) — 2코어 러너 대응

호스팅 러너는 **2 worker**(Mac 5)라 브라우저 안에서 도는 작업이 몇 배 느리다. `transfer-multi-*` 계열의 `beforeEach`(`page.evaluate` → `indexedDB.open` → Dexie 스토어 생성)가 기본 30초에 걸린다.

실측(run 30968955696 샤드 4): 실패·flaky **10건이 전부 30.1~30.4초** — "느려서 못 끝낸 것"이지 단언이 틀린 게 아니다(8~9건은 재시도로 통과).

⇒ `playwright.config.ts` `timeout: IS_CI ? 60_000 : 30_000`.

> ⚠️ 타임아웃 상향은 **단언을 약화시키지 않는다** — 틀린 결과는 60초를 줘도 틀리다. 다만 진짜 성능 회귀를 늦게 알아채게 되므로 **로컬은 30초를 유지**해 개발 중에 느려짐이 먼저 드러나게 둔다.

> 📌 종전에는 샤딩 job과 `e2e-law` job으로 나뉘어 **"두 job의 합이 전건인지"** 확인해야 했다(어긋나면 조용한 미실행). 2026-08-06에 law spec을 샤드로 되돌려 그 위험은 사라졌다 — 이제 **샤드 12개**가 전건을 나눈다.
> ```bash
> CI=1 npx playwright test --list | tail -1   # 전건 수 확인
> ```

- **lint는 pre-push로 이관했다**(실측 26초). 종전엔 lint-staged가 변경 파일만 `--fix`하고 전체 lint 관문이 CI뿐이었는데 그 CI가 상시 실패해 **실질 관문이 없었다**.
- **CI가 주는 고유 신호는 fresh `npm ci`**다 — 러너가 매번 깨끗한 환경이라 로컬 node_modules가 가리던 lockfile·의존성 문제가 드러난다. 그 신호가 유일하므로 CI는 **범위를 좁히지 않고 전체 테스트**를 돌린다(좁히면 pre-push의 재탕이 된다).
- **Node 버전은 `setup-node`로 24에 고정**한다(로컬과 메이저 일치). 명시하지 않으면 러너 기본 Node가 더 낮아 로컬에서 통과한 코드가 CI에서만 깨질 수 있다.

### 🔧 Playwright `--with-deps` 설치가 Microsoft apt 저장소 403으로 실패 (2026-11-27)

ubuntu-latest(26.04) 러너 이미지에 등록된 `packages.microsoft.com/ubuntu/26.04/prod` 저장소가 `InRelease`에 403을 반환해 `npx playwright install --with-deps chromium`의 `apt-get update`가 `exited with code: 100`으로 실패했다. 테스트는 실행되지 않고 샤드만 떨어진다(#3718 E2E 2/12, #3720 E2E 9/12 — 재실행 시 통과). 설치 직전 단계에서 그 저장소를 가리키는 `sources.list.d` 파일을 지운다(`ci.yml`·`law-api-health.yml`). Playwright 의존성 패키지는 Ubuntu 기본 저장소에서 온다.

### 🔧 `--with-deps`가 저장소 0개로 돌아 universe 글꼴을 못 찾음 (2026-12-10 — 원인 추정, 확인 필요)

`E: Unable to locate package fonts-unifont`(xfonts-cyrillic·fonts-ipafont-gothic 등) → `exited with code: 100`. 실패 샤드 로그에는 `apt-get update`의 Get/Hit 줄이 하나도 없다(「Reading package lists...」만 두 번 — 저장소 0개). #4208 E2E 12/12 · 같은 날 다른 PR 12/12, 둘 다 이미지 `20261207.23`. **같은 이미지의 다른 샤드 7개는 통과**했고 재실행도 통과 → 이미지 고정으로는 못 막는다. 처음 의심한 「Microsoft 제거 단계가 기본 저장소 파일까지 지움」은 이 샤드 대조로 **기각**.
추정: 첫 부팅 cloud-init이 apt 저장소를 다시 쓰는 중이었다 — runner-images `install-ms-repos.sh`가 첫 apt 사용 전 `timeout 120 cloud-init status --wait`를 하는 이유와 같다. 같은 대기를 넣고 지운 파일·저장소 목록을 로그에 남긴다(`ci.yml` 12샤드·`e2e-changed` · `law-api-health.yml`). **다음에 같은 오류가 나면 그 목록으로 원인을 확정**할 것.

### 🔁 Playwright 설치는 실패하면 3회 재시도 (2026-12-11 — 재발 대비)

위 두 apt 실패는 모두 「러너 한 대에서 한 번」이었고 재실행하면 통과했다. cloud-init 대기를 넣은 뒤 CI 28회 동안 재발은 0건이지만 원인이 추정이라, 일시 실패를 샤드 탈락 대신 재시도로 흡수한다. 저장소 준비와 설치를 `scripts/ci-playwright-install.sh` 하나로 합쳤다(`ci.yml` 12샤드·`e2e-changed`·`law-api-health.yml`이 같이 쓴다). 실패하면 30초 뒤 저장소 준비부터 다시 하고 최대 3회까지 한다. 재시도가 일어나면 PR에 `::warning::` 주석이 남는다. **그 주석이 보이면 같은 로그의 cloud-init 상태와 `sources.list.d` 목록으로 원인을 확정**할 것.

| 검토한 대안 | 결론 | 이유 |
|---|---|---|
| Playwright 공식 컨테이너 | 안 씀 | 설치는 샤드당 22~25초뿐인데, 컨테이너는 이미지 내려받기, `@playwright/test`와 이미지 버전 동기화, 글꼴·렌더 환경 변경(E2E 2,574건 재검증)을 함께 들여온다 |
| `ubuntu-24.04` 고정 | 안 씀 | 12-10 실패는 같은 이미지에서 샤드 하나만 났다 — 이미지를 고정해도 못 막는다 |

재시도로도 반복 실패하면(경고가 PR마다 보이면) 그때 컨테이너를 다시 검토한다.

### ⚡ 타입체크는 TypeScript 7(네이티브) — ESLint·`next build`는 TypeScript 6 (2026-12-11)

`npm run typecheck`(pre-push·CI `check`)는 `@typescript/native`(= `typescript@7.0.2`)의 `tsc`를 쓴다. `typescript`는 `@typescript/typescript6`(6.0.x) 별칭 — `eslint-config-next`의 typescript-eslint가 TS 6 컴파일러 API를 요구해서다(Next 문서 `config/eslint.md` 「With TypeScript 7」 방식 그대로).

| 구성(같은 커밋·Mac) | 시간 | 최대 RSS | 비고 |
|---|---|---|---|
| TS 5.9, 기본 힙(4GB) | 23초 후 OOM | — | 예전에는 `--max-old-space-size=8192` 필수 |
| TS 5.9 / TS 6.0.3, 힙 8GB | 32.8초 / 32.6초 | 6.4GB | |
| **TS 7.0.2** | **5.4초** | 6.9GB | Go 바이너리라 힙 한도 없음 — 메모리 자체는 줄지 않는다 |

- TS 7만 내던 오류 1건(`bundled-route.ts` `flatMap` 반환 추론)은 제네릭 명시로 해소. 일부러 넣은 오류 2건은 TS 6·7이 똑같이 잡았다.
- ⚠️ `next build`는 `typescript` 패키지(= TS 6, Node)의 `tsc6`을 돌린다 → **기본 힙이면 타입체크 단계에서 OOM**(TS 5.9 때도 같음). 그래서 `build` 스크립트에 `--max-old-space-size=8192`를 넣었다(Next가 띄우는 `tsc6` 자식 프로세스도 환경변수를 물려받는다 — 힙 8GB로 37초에 통과 실측). CI에는 `next build`가 없다.
- typescript-eslint가 TS 7을 지원하면 별칭을 걷고 `typescript@^7` 하나로 합친다.

### E2E는 CI에만 있다 (2026-08-03 추가)

**종전엔 E2E가 어느 자동 게이트에도 없었다** — pre-push도 CI도 vitest만 돌렸다. 그래서 PR#1008이 `gift-deemed-capital-increase.spec.ts`를 **조용히 무력화**시킨 것을 다음 작업에서야 발견했다(`toContainText("0")`이 substring이라 `"300,000,000"`도 통과 → 깨진 게 아니라 검증을 멈춘 것).

pre-push에는 넣지 않는다 — 매 푸시에 붙으면 개발 흐름이 끊긴다. PR 1회만, **별도 job 12샤드**로 돌린다(위 표).

두 전제가 이 게이트를 의미 있게 만든다(`playwright.config.ts`):

- **CI 포트 3199** — 호스팅 러너에서는 불필요하지만 유지한다. 로컬에서 `CI=1`로 재현할 때 3000의 dev 서버를 `reuseExistingServer`가 잡아 **PR 코드가 아니라 로컬 작업 트리**를 테스트하는 것을 막아준다. `reuseExistingServer: !CI`도 함께 건다.
- ⚠️ **호스팅 러너는 Linux**다. Mac에서 통과하던 spec이 렌더 차이로 CI에서만 실패할 수 있다 — 원인을 확인해 고칠 것(known-failures 목록에 추가는 금지).
- **`e2e/known-failures.ts`** — **현재 0건**이다(`:41` 빈 배열). 도입 시점에는 master에도 실패하는 **16건**이 있어 제외했고 — 그대로 넣으면 CI가 상시 빨간불이 되어 게이트 구실을 못 한다(lint가 상시 실패 CI에만 있어 실질 관문이 없던 것과 같은 실패) — **2026-08-03 `bb69ea58`에서 전건 해소**됐다(그중 3건은 제품/데이터 결함, 13건은 spec rot). 목록이 비어 있으므로 지금은 **제외 없이 전건이 돈다**. **목록은 줄이기만 한다** — 새 실패를 추가하는 것은 회귀를 숨기는 것이다.

**spec은 포트를 하드코딩하지 않는다** — `page.goto("/calc/...")` 상대경로로 `baseURL`을 쓴다. `http://localhost:3000` 고정 spec 1건이 CI 포트에서 전건 실패해 정정했다(`inheritance-cohabit-redev-right`).

### 법령 검증 커버리지 100%는 vitest가 지킨다 (2026-08-03)

`legal-codes/`에 새 조문을 인용하면 **`lib/legal-verification/manifest/additions-{세목}.ts`에도 등록**해야 한다. 등록하지 않으면 그 조문은 `npm run verify:legal` 대상에서 **조용히 빠져**, 개정돼도 아무도 알려주지 않는다.

이 갭은 **두 번 재발**했다(2026-06-08 4건 · 2026-08-03 9건). 둘 다 E2E가 빨개진 뒤에야 발견됐다.

⇒ `__tests__/lib/legal-verification-coverage-complete.test.ts`가 게이트다. **커버리지 계산은 순수 정적 분석**(법제처 API·`.env.local` 불필요)이라 vitest에 둘 수 있고, 그래서 **pre-push와 CI 전체 테스트 양쪽에서** 자동으로 잡힌다. 실패하면 누락 조문명을 그대로 출력한다.

키워드는 **KoreanLaw MCP로 조회한 본문의 verbatim 표현**이어야 한다(강학상 용어 금지). 등록 후 `npm run verify:legal`로 키워드가 실제 법문과 맞는지 확인한다.
- 문서 전용(`**.md`·`docs/**`·`.claude/**`)·draft PR은 건너뛴다 — **대기시간** 때문이다.
  - draft 해제 때 CI가 돌도록 `on.pull_request.types`에 `ready_for_review`를 넣어 둔다. 빠지면 기본값(opened·synchronize·reopened)만 남아 draft로 연 PR은 해제 후에도 SKIPPED 체크만 남는다(#2864 실측 — 「CI 18/18」 판정이 영영 안 나온다).

### 🔒 신규 워크플로는 `runs-on: ubuntu-latest`가 **기본**이다 (pre-push 하드블록)

**방향이 2026-08-04에 뒤집혔다.** 종전에는 GitHub 호스팅을 차단했지만(비공개 저장소 한도), 지금은 **self-hosted를 차단**한다 — public 저장소에서는 fork PR이 개발자 Mac에서 임의 코드를 실행할 수 있다. `scripts/check-workflow-runner.sh`가 `.github/workflows/**`를 검사해 **pre-push에서 차단**한다(폰트·톤 게이트와 동일 층위 — 우회 금지).

- `supabase-keepalive`(3일마다)·`matrix-update`(분기 1회)는 종전 예외였으나, 이제 전 워크플로가 호스팅이라 **예외 개념 자체가 필요 없다**. keepalive가 밀리면 Supabase가 pause되어 세율 로드가 fallback으로 떨어지므로 스케줄 유지는 여전히 중요하다.
- 저장소를 비공개로 되돌리면 이 게이트의 방향도 함께 되돌릴 것(스크립트 상단 주석에 근거를 남겼다).

## 테스트 범위 정책 (2026-07-28 — 반복 검증에 전체 실행 금지)

전체 `npm test`는 **1036파일 11628테스트 ≈ 152초**다. 작업 중 반복 실행하면 그 자체가 최대 시간 낭비다.

| 상황 | 명령 | 실측 |
|---|---|---|
| 작업 중 반복 검증 | `npx vitest run __tests__/tax-engine/{tax}/ __tests__/calc/` | ~36초 |
| 세목 단위 회귀 | `npm run test:{transfer\|acquisition\|property\|comprehensive\|inheritance\|gift}` | ~59초(transfer) |
| push 직전·PR 전 | pre-push가 자동 판정 / `npm run check:pre-pr` | ~152초 |

**pre-push는 변경 경로로 범위를 자동 판정**한다(`scripts/select-test-scope.sh` → `scripts/test-graph-closure.mjs`, 판정 회귀 테스트 `scripts/select-test-scope.test.sh`·`__tests__/scripts/test-graph-closure.test.ts`):

- `app`·`components`·`hooks`·`lib`·`__tests__`·`e2e/_helpers`의 `.ts`·`.tsx`**만** 바뀌면 → **graph**: 정적 import 그래프(TypeScript 구문 트리, `import type`·`typeof import` 제외, `import()`·`vi.mock()`·`require()` 포함)로 바뀐 파일에 (간접으로라도) 기대는 테스트 + **늘 포함**(소스를 글자로 읽거나 프로세스를 띄우는 테스트 ≈180개와 그런 헬퍼를 import하는 테스트)
- `docs/**`·`*.md`·`e2e/**`만 바뀌면 → vitest 생략(typecheck는 수행). 단 `e2e/_helpers/**`는 vitest가 import하므로 TS는 graph, 그 밖은 전체
- **전체**: `lib/tax-engine/**`(테스트 약 88%가 기대어 좁혀 얻는 것이 없다) · TS가 아닌 파일(JSON 데이터·fixture·CSS — import 그래프가 못 본다) · 설정·`scripts/**`·`package.json` · 루트 TS(`proxy.ts` 등) · setupFiles(`__tests__/setup.ts`)가 닿는 모듈 · 저장소에 그래프로 못 따라가는 import(경로를 못 푸는 상대·`@/` import, 늘 포함 밖의 `import(변수)`)가 있을 때 · 판정 불가
- 강제 전체: `FULL_TEST=1 git push`

실측(2026-12-21, 부하 11~12, 측정용 시제품 — 정규식 그래프 + 늘 포함 164개): 전체 5,816파일 1,298초 · #4530(상속 `lib/calc` 2개) 642파일 257초 · #4550(양도 `lib/calc`·`lib/api` 다수) 3,436파일 1,061초. 그래프 계산은 약 5초. `vitest related`는 같은 파일을 고르지만(#4553 133=133) 기본 힙 4GB에서 메모리 부족, 12GB에서도 그래프 만들기에만 210초라 쓰지 않는다.

종전(~2026-12-21)에는 세목 경로만 바뀌면 `npm run test:{세목}`(파일 경로 부분 문자열 필터)을 돌렸다. 파일명에 세목 낱말이 없는 테스트와 다른 세목이 import하는 모듈의 테스트를 놓쳤다(실측 누락: 양도 1,768·상속 716·증여 58·재산 20·종부 3). 세목 스크립트(`npm run test:{세목}`)는 수동 실행용으로 남았고, 2026-12-21부터 `scripts/test-tax-scope.mjs`가 「종전 경로 필터 ∪ 그 세목 화면·페이지·API(양도·취득은 `lib/calc`까지)를 import하는 테스트」를 돌린다(가드 `__tests__/scripts/test-tax-scope.test.ts`). 출발점에 `lib/calc/gift-*`·`inheritance-*`는 넣지 않는다 — 양도 화면이 함께 쓰는 파일이 섞여 증여·상속 스크립트가 거의 전체가 된다.

**판정 규칙을 넓히려면 반드시 `select-test-scope.test.sh`에 케이스를 먼저 추가**한다. 좁히기 오판정은 회귀 안전망을 뚫는 방향이라 "회귀 허용치 0" 원칙과 정면 충돌한다.

## 머지 워크플로 — `scripts/ship.sh` (수시 수정 사이클)

브랜치 → 커밋 → 푸시 → PR → **머지 예약**을 한 명령으로(2026-12-11부터 — 종전에는 즉시 머지).

```bash
scripts/ship.sh <branch> "<commit message>"   # 필수 체크 확인 → … → auto-merge 예약(CI 통과 후 GitHub이 머지)
```

- **전제**: master에서 작업 변경분을 들고 실행(자동으로 새 브랜치 분기)하거나, 이미 `<branch>`에 있는 상태.
- **게이트 둘**: 푸시 때 pre-push(typecheck + lint + 범위 선택 테스트), 머지 때 필수 체크 「CI 통과」(위 「master 필수 체크」).
- 스크립트는 머지를 기다리지 않는다. 머지 뒤 로컬 정리: `git checkout master && git pull --ff-only && git branch -d <branch>`.
- 맨 처음에 master 필수 체크에 「CI 통과」가 있는지 확인하고, 없으면 **커밋 전에** 멈춘다 — 보호가 없으면 auto-merge가 즉시 머지이기 때문이다(아래 2026-08-23 실측).
- repo 설정 `deleteBranchOnMerge: true`(원격 자동삭제) + `allowAutoMerge: true` 적용됨.

### 🔴 `--auto`는 「CI 통과 후 머지」가 아니다 — 실측 정정 (2026-08-23)

> 📌 **2026-12-11 필수 체크를 켠 뒤로는 해당하지 않는다** — 아래는 브랜치 보호가 없던 때의 기록이다.
> 보호를 다시 끄면 그대로 되살아난다.

**종전 기재는 「CI 통과 후 자동 머지(감독 불필요)」였다. 틀렸다.** GitHub의 auto-merge는
**머지를 막고 있는 것**(필수 상태 체크·필수 리뷰)이 있어야 예약된다. 이 저장소는 **master에
브랜치 보호가 없어** PR이 생성 즉시 `MERGEABLE`이 되고, 그러면 GitHub은 예약을 거부한다:

```
GraphQL: Pull request is in clean status (enablePullRequestAutoMerge)
```

⚠️ **더 위험한 것은 재시도다.** PR 체크가 돌기 시작한 뒤 `gh pr merge <n> --auto --merge`를
다시 부르면 **에러 없이 exit 0으로 즉시 머지된다**(2026-08-23 PR #1249 실측 — CI 7 job이
`pending`인 상태에서 머지됨). `autoMergeRequest`는 여전히 `null`이라 **예약 실패로 오독하기
쉽다** — 「예약이 안 걸렸으니 아직 안 머지됐겠지」가 아니라 **이미 머지된 것**이다.

⇒ **CI 통과를 기다려야 하면 `--auto`를 믿지 말고 두 단계로 나눈다**:

```bash
git push -u origin <branch> && gh pr create --fill --base master   # ship.sh 대신 수동 2단계
gh pr checks <n> --watch --fail-fast                               # green 확인 (파이프 금지)
gh pr merge <n> --merge --delete-branch                            # 확인 후 머지
```

- `--fail-fast`가 있어야 한 job 실패 시 즉시 멈춘다.
- **파이프를 걸지 말 것** — `gh pr checks --watch | tail`은 실패해도 exit 0이다
  (memory `feedback_gh_watch_pipe_exit0_false_green`).
- 🔴 **`--watch`가 체크 등록 전에 exit 0으로 빠질 수 있다** (2026-09-02 PR #1407 실측).
  PR 생성 직후 곧바로 부르면 워크플로가 아직 큐에 들어가기 전이라 감시할 대상이 없고,
  그대로 성공 종료한다. 그 시점 `statusCheckRollup`은 12건 중 11건만 잡히고 **conclusion이
  전부 빈 문자열**이었다. master에 브랜치 보호가 없어 CI가 머지를 막지 않으므로 이 판정이
  유일한 관문이다. ⇒ **exit code가 아니라 롤업의 conclusion으로 판정할 것** —
  「전건 SUCCESS」 + `headRefOid` 일치를 확인하고, pending이면 확정될 때까지 폴링한다.
- `gh pr merge --auto`를 **확인 목적으로도 부르지 말 것** — 그 호출 자체가 머지다.
- 브랜치 보호를 켜면 `--auto`가 본래 의미대로 동작한다 → 2026-12-11에 켰다(위 「master 필수 체크」).
- **lint 갭 해소(2026-07-31)**: pre-push가 이제 전체 `npm run lint`도 돌린다(26초). 종전의 "lint는 CI에서만" 갭은 없다.
- **효율**: 작은 수정 여러 개를 한 브랜치에 모아 1회 ship → CI 실행 횟수↓.
- `.claude/commands/`(로컬 개인 슬래시 커맨드)는 `.git/info/exclude`로 제외됨 → `git add -A` 오염 없음.
