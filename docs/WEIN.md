# 교내 비교과 자료

2026년 12월 20일에 공개된 건국대학교 자료를 확인했다. 앱에서 프로그램을 찾아 신청 경로로 이동하고 본인의 진행 상황을 기록할 수 있다. 학교의 신청 완료 여부, 수료 내역과 실제 KUM 마일리지는 [위인전](https://wein.konkuk.ac.kr/)에 로그인해 확인한다. 앱은 학교 계정, 비밀번호, 세션 정보를 받지 않는다.

## 공개 자료와 범위

- [교내비교과 메뉴](https://wein.konkuk.ac.kr/redirect?url=/ptfol/imng/comprSbjtMngt/icmpNsbjtApl/genl/findTotPcondList.do)는 위인전의 공식 링크다. 로그인이 풀려 있으면 먼저 로그인 화면이 열릴 수 있다. 로그인 후 **학습관리 → 교내비교과**에서 프로그램 이름을 검색한다.
- [위인교육센터의 2026학년도 안내](https://job.konkuk.ac.kr/bbs/job/4083/1167181/artclView.do?layout=unknown)에 첨부된 [프로그램 핸드북](https://job.konkuk.ac.kr/bbs/job/4083/1205747/download.do)의 인쇄면 20~21쪽에서 41개 프로그램을 확인했다. 22~62쪽에서 운영 시기, 학년, 학과 한정 여부, 신청 방법을 확인하고 63~64쪽의 핵심역량과 마일리지 표를 대조했다. 문서의 한 화면에 두 쪽씩 배치되어 앱의 PDF 주소에는 파일 기준 페이지 번호를 붙였다. 브라우저에서 바로 내려받는 경우 프로그램의 인쇄면 번호를 사용한다.
- [취창업 공지](https://www.konkuk.ac.kr/konkuk/2240/subview.do)에서 최신 동계 회차를 확인했다. 핸드북과 겹치는 두 프로그램은 동계 공지 한 건씩만 표시했다. 별도 공지 두 건을 추가해 앱에는 연간 안내 39건과 동계 회차 4건이 있다.

| 동계 회차 | 운영 기간 | 신청 확인 |
|---|---|---|
| [eDISC 커리어로드맵 워크숍](https://www.konkuk.ac.kr/combBbs/konkuk/2/4083/1214771/view.do) | 2026.12.30. 14~17시 | 위인전에서 해당 프로그램 검색 |
| [JUNIOR ELITE](https://www.konkuk.ac.kr/combBbs/konkuk/2/4083/1213021/view.do) | 2026.12.21.~2027.01.15. | [공식 신청 폼](https://forms.gle/czzufrNkiEybmwie8)에서 회차별 확인 |
| [ELITE](https://www.konkuk.ac.kr/combBbs/konkuk/2/4083/1214029/view.do) | 2026.12.21.~2027.01.17. | [공식 신청 폼](https://forms.gle/qgu5KferNBVg2X1h7)에서 인증 조건 확인 |
| [반도체 실습](https://www.konkuk.ac.kr/combBbs/konkuk/2/4083/1214677/view.do) | 2027.01.11.~01.16. | [공식 신청 폼](https://forms.gle/SBhTPek84SMQVuw27) 2026.12.22. 오전 10시 접수 시작 |

## 해석 시 주의할 점

- 연간 계획에 포함된 프로그램도 시즌별 개설 여부와 신청 기간이 달라질 수 있다. `kind`가 `catalog`인 항목에 모집 중이라는 의미를 부여하지 않는다. 상세 회차 `notice`도 선착순·회차별 마감이 있어 `deadline`이 비었으면 신청 화면을 확인해야 한다. `startsOn`과 `endsOn`은 활동 일정이며 접수 기간과 구분한다.
- `grades`는 안내에 적힌 주요 대상 학년이다. 학생 신분, 휴학, 졸업생 참여, 인증 요건에 따라 차이가 있다. 빈 배열은 세부 학년을 표시하지 않은 경우다. `department`는 핸드북이 특정 학과 참여로 제한한 항목에만 채웠다. 학과가 주최해도 전교생 대상이면 비워 두었다.
- KUM은 핸드북과 동계 공지에서 안내한 점수 범위다. 같은 내용 중복 참여, 수료 조건, 프로그램 개편에 따라 실제 인정 점수가 달라질 수 있다. 반도체 실습과 eDISC의 인증·점수는 공지에서 확인할 수 없어 비워 두었다.
- 41번 일본어 스피치 대회는 핸드북 21쪽과 62쪽의 인증 구분이 달라 확인 필요로 표시했다. 동계 JUNIOR ELITE의 대상 학년과 ELITE의 운영 기간은 해당 회차 신청 폼과 공지를 우선했다.

## 자료 갱신

`auto/wein.py`의 `PROGRAMS`는 인쇄 자료에서 확인한 주요 항목과 앱용 짧은 소개이며, `rounds()`는 확인한 회차를 담는다. 새 학년도의 핸드북 또는 새 모집 공지가 나오면 원문을 확인해 항목과 확인일을 함께 수정한다. 자동 실행만으로 확인일을 변경하지 않는다.

```sh
python -m pip install -r auto/통합_알리미_봇/requirements.txt
python auto/wein.py --verify
python auto/pack.py
```

`--verify`는 위인전의 공개 메뉴, 핸드북 첨부 링크, 동계 공지의 게시일·신청 주소를 원문과 대조한다. 로그인을 시도하거나 신청을 제출하지 않는다. 게시판 첫 페이지에서 공지가 사라지거나 원문에 접속할 수 없으면 저장 전에 중단한다. 연결 없이 기존 검토 자료만 다시 생성할 때는 `python auto/wein.py`를 사용한다.
