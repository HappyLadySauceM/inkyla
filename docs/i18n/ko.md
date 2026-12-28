# inkyla V3 · 한국어

[inkyla](../guide.md) · [백업 및 복구](../backup-restore.md) · [릴리스 노트](../releases/v3.0.0.md)

## 새 사이트 설치

V3에는 빈 데이터베이스, 새 미디어 디렉터리와 별도 버전 볼륨을 사용하세요. V2 프로그램과 데이터, 키, 설정, 라이선스는 보관하세요. 직접 가져올 수 없습니다.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

공식 템플릿을 로컬 앱 디렉터리에 풀고 동기화한 후 새 인스턴스를 만드세요. 컨테이너 포트를 공개하지 마세요. 접근을 제한하고 HTTPS 역방향 프록시를 설정한 뒤 관리 화면에서 초기 암호를 변경하세요.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## 작성과 게시

읽기 언어와 기본 언어를 선택하세요. 공개 글, 정적 페이지 또는 사이트 문구를 선택하고 번역 초안을 저장한 후 게시하세요. 원문을 내리면 모든 번역도 내려갑니다. 번역 우선, 원문 포함 또는 현재 언어만 표시할 수 있습니다.

- `/ko/posts/hello`
- `/ko/rss.xml`

Pro는 자체 모델을 사용합니다. 모듈과 언어, 한도를 설정하고 게시, 첫 방문, 단건 또는 일괄 실행을 선택하세요. 성공하면 자동 게시됩니다. 수동 수정과 충돌하면 이전 번역을 유지합니다. 재시도 전 요금을 확인하세요.

## Pro · SDK

라이선스가 있는 사이트에 로그인하고 예제와 도구를 받으세요. 가져오기 전에 브라우저에서 JSON을 검증하세요.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
