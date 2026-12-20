# 맞춤 알림 운영 가이드

앱이 읽는 공개 데이터는 `data/feed.json`이다. 개인의 학과·나이를 이 파일에 쓰지 않는다. 앱에서 선택한 학과와 나이는 브라우저에 남고 화면의 필터가 공개 목록에 적용된다. 별도 전송 채널을 등록할 필요가 없다.

## 실행

저장소 최상위에서 Python 3.10 이상으로 실행한다. 처음 한 번 `lxml`을 설치한다.

```sh
python -m pip install -r auto/통합_알리미_봇/requirements.txt
python auto/통합_알리미_봇/main_bot.py --all-departments --no-ai
python auto/pack.py
```

두 번째 명령은 전체 학과 공지를 수집한다. 마지막 명령은 파일로 직접 열 때 사용하는 앱 내장 데이터를 갱신한다. 학과 옵션 없이 실행하면 학교 공지·공모전·모집·정책만 다시 만들므로 배포용 갱신에는 `--all-departments`를 유지한다.

개인 실험에서는 아래처럼 학과 하나를 선택한다.

```sh
python auto/통합_알리미_봇/main_bot.py --department 사회환경공학부 --age 23 --age-type full --no-ai
```

기본 출력은 Git에서 제외된 `auto/통합_알리미_봇/.cache/feed.json`이다. `--output`으로 다른 경로를 지정할 수 있다. 개인 실험의 결과는 공유 배포본에 포함하지 않는다. `--age-type full`은 만 나이, `year`는 연나이다. 공개 피드에는 불특정 학부생 대상 점수가 들어가고, 개인 실행에는 `data/majors.json`의 전공 키워드와 나이 정보가 반영된다. 전공 무관 공모전은 열어 두고 학과 전용 게시물만 소속에 따라 제한한다.

## 출처와 수집 범위

| 구분 | 원문 | 가져오는 정보 |
|---|---|---|
| 공모전 | [링커리어 공모전](https://linkareer.com/list/contest), [건국대 eCampus](https://ecampus.konkuk.ac.kr/ilos/community/notice_list_form.acl) | 공개 공모전 목록 최대 20건과 eCampus 공모전 |
| 모집 | [인턴](https://linkareer.com/list/intern), [대외활동](https://linkareer.com/list/activity) | 각 15건, 주최처와 확인 가능한 마감일 |
| 학교 | [건국대 학사](https://www.konkuk.ac.kr/konkuk/2238/subview.do) 등 9개 게시판, eCampus | 학사·장학·취창업·국제·학생·일반·산학·채용·에너지 절약 각 8건, eCampus 최대 20건 |
| 학과 | [학과별 게시판 목록](../data/dept_urls.json) | 공식 게시판별 최근 5건, 단과대·공유전공 공동 공지 구분 |
| 정책 | [서울시 청년몽땅정보통](https://youth.seoul.go.kr/mainA.do) | 서울시의 최근 청년정책 공지. 모든 중앙정부 정책이나 타 지자체 사업은 포함하지 않는다. |

마감일이 지나면 목록에서 제외한다. 마감일이 확인되지 않은 게시물은 등록 180일이 지나면 제외한다. 채용 시 마감 등의 공고는 임의로 마감일을 붙이지 않는다. 모집 기간, 나이 기준일, 제대군인 등 예외 사항, 재학·휴학 구분, 거주지와 지원 자격은 반드시 원문에서 확인한다. 나이만 주어져서 생일에 따라 결과가 갈리는 경우에는 표시를 유지한다.

첫 페이지와 원문 일부만 수집한다. 본문이 이미지이거나 연령 범위가 여러 개라면 자동으로 조건을 확정하지 않는다. `--details 5`는 공모전·모집 및 단일 학과 게시판의 상세 확인 대상을 각 5건으로 늘린다. 활동이 없는 학과에는 임의의 게시물을 만들지 않는다.

## OpenAI로 요약하기

로컬 셸 또는 작업 실행 환경의 비밀 변수에 `OPENAI_API_KEY`를 설정한 다음 `--no-ai`를 뺀다. 기본 모델은 `gpt-4.1-mini`이며 `OPENAI_MODEL`로 변경한다. API 요청은 사용량에 따라 비용이 발생할 수 있다.

```sh
python auto/통합_알리미_봇/main_bot.py --department 경영학과 --age 22 --age-type year --ai-limit 5
```

공지 제목과 본문 일부, 주최처, 확인한 기한과 연령 조건, 선택한 학과·나이·전공 키워드를 [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)에 전달한다. 공개 일괄 실행에는 개인 프로필을 전달하지 않는다. 개인 실행에서는 프로필이 바뀔 수 있어 점수와 요약을 다시 요청한다. 공개 실행은 같은 제목과 기한의 기존 AI 요약을 재사용한다.

한 번에 기본 최대 12건을 유형별로 돌아가며 처리한다. `--ai-limit`으로 횟수를 바꿀 수 있다. 새 응답은 세 줄 요약, 0~100의 정수 점수, 1~5개 키워드만 반영한다. AI가 제시한 날짜나 주소로 원문 필드를 덮어쓰지 않는다. 키가 없거나 한도를 넘긴 나머지는 제목·일정·지원 조건을 규칙으로 정리한다. API가 실패하면 해당 실행에서는 추가 호출을 멈추고 나머지 피드는 계속 만든다.

## 피드와 장애 처리

- `updatedAt`은 한국 시간 기준 마지막 갱신 시각이다. `items`의 각 항목은 링크에서 만든 안정적인 `id`와 `type`, `title`, `url`, `source`, `boardUrl`, `score`, `tags`, `summary`, `summaryMode`를 갖는다.
- `type`은 `contest`, `recruit`, `school`, `department`, `policy` 중 하나다. `summaryMode`는 `rules` 또는 `openai`다. 점수는 탐색 우선순위로만 사용한다.
- 확인한 경우에만 `publishedAt`, `deadline`, `ageType`, `ageMin`, `ageMax`, `ageAsOf`, `ageException`을 제공한다. 학과 게시판의 `departments`는 그 게시판을 공유하는 학과 목록이다.
- `errors`는 해당 실행에서 실패한 출처와 오류 유형이다. 공개 게시판 일부를 읽지 못하면 직전 게시물에 `stale: true`를 붙여 유지한다. 모든 수집이 실패하면 기존 파일을 덮어쓰지 않는다.
- 공개 피드를 만들 때는 저장소 루트에서 `python -m unittest discover -s auto/통합_알리미_봇/tests -v`로 나이 경계, 공유 게시판, 수집 실패, AI 결과 검증을 네트워크 요청 없이 확인할 수 있다.

원본 저장소에서 `backup-all-bots` 브랜치나 기존 `auto/` 파일을 찾을 수 없어 이 폴더는 독립적으로 작성했다. 알림은 앱 내 JSON 피드로 제공하며 개인 메신저나 이메일에 자동 발송하지 않는다.
