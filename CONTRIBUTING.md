# 2인 공동제작 협업 규칙 (충돌 방지 가이드)

## 파일 소유권 (동시 수정 충돌 방지)
| 담당자 | 담당 파일 / 폴더 | 주요 역할 |
|---|---|---|
| **팀원 A (메인 개발)** | `index.html`, `README.md` | 단일 HTML 웹앱 UI/로직 개발, 데이터 병합, GitHub Pages 배포 |
| **팀원 B (데이터·기획·QA)** | `data/friend_presets.json`, `docs/*` | 타 학과 요람·공고 샘플 데이터 추가, 모바일 QA, 공모전 15p PDF 초안·시연 시나리오 |

> **핵심 규칙**: 팀원 B는 `index.html`을 직접 수정하지 않고 `data/`와 `docs/`만 수정합니다. 이렇게 하면 두 사람이 동시에 작업하고 푸시해도 **Git 충돌(Conflict)이 0%**입니다!

## 작업 루틴
```bash
git pull origin main
# (내 담당 파일만 수정)
git add .
git commit -m "docs/data: 작업 내용 요약"
git push origin main
```

## 모바일 실시간 확인 링크 (GitHub Pages)
- https://rheeml.github.io/konkuk-spec-rpg/
