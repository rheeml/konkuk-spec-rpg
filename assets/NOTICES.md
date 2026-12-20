# 쿠 일러스트와 3D 모델

- 원본은 팀이 제공한 건국대학교 `쿠 '응용형' 다운로드.zip`이다. `assets/ku.js`에 단과대학 1~13번과 성장기 1~5번 PNG의 투명 여백을 잘라 낸 WebP 축소본을 담았다. 파일로 열어도 별도 서버 요청 없이 캐릭터 패치와 도감, WebGL 대체 화면에 사용한다.
- 1~12번은 해당 단과대학이다. KU혁신공유대학 명의의 그림은 원본에 없어 태블릿을 든 13번 디자인대학 그림을 참고 이미지로 사용한다. 전용 XR 장비는 3D에서 만든다.
- `js/avatar.js`의 입체 캐릭터와 성장 단계별 장비는 이 앱에서 원본을 참고해 구현한 자체 해석이다. 대학에서 배포한 공식 3D 모델은 아니다. 원본 그림은 건국대학교의 캐릭터 자산이며 Three.js의 MIT 라이선스 적용 대상에 포함되지 않는다.
- `assets/three.min.js`는 [Three.js r160](https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js) 원본이다. 저작권 및 이용 조건은 [three.LICENSE.txt](three.LICENSE.txt)를 따른다.
