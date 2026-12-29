# Zamar

찬양팀의 주차별 포지션과 Setlist를 관리하는 모바일 웹앱입니다. React/Vite 화면은 Vercel에서 배포하고, Firebase Authentication과 Firestore를 사용합니다. 계정 생성·삭제와 관리자 등록·해제는 Vercel Functions에서 처리합니다.

## Firebase 설정

1. Firebase에서 Spark 프로젝트와 웹 앱을 만들고 Firestore Standard의 기본 DB를 프로덕션 모드로 생성합니다. 주 사용자가 한국이면 데이터 위치는 서울(`asia-northeast3`)을 선택합니다.
2. Authentication의 로그인 방법에서 이메일/비밀번호를 켭니다. Authentication 설정의 사용자 작업에서 최종 사용자의 계정 생성과 삭제를 **둘 다 차단**합니다. 해당 설정을 위해 필요하면 Authentication with Identity Platform을 활성화할 수 있으며 Spark에서는 무료 사용자 한도가 적용됩니다. 배포 전 웹 SDK의 직접 가입 요청이 거부되는지 확인합니다.
3. Vercel 프로젝트의 환경 변수에 `.env.example`의 값을 설정합니다. `VITE_FIREBASE_*`는 Firebase 웹 앱 설정값입니다. 서버용 `FIREBASE_PROJECT_ID`는 같은 프로젝트 ID이며, `FIREBASE_SERVICE_ACCOUNT_JSON`에는 해당 프로젝트의 Admin 서비스 계정 JSON 전체를 넣습니다. `ZAMAR_INITIAL_PASSWORD`는 팀에서 정한 공통 초기 비밀번호입니다. 관리자 자격 증명과 초기 비밀번호는 서버 환경에만 넣습니다. 운영과 미리보기에서 다른 Firebase 프로젝트를 쓰는 경우 변수도 각각 지정합니다.
4. Firebase CLI에 계정으로 로그인한 후 Firestore 보안 규칙을 올립니다. `PROJECT_ID`에는 배포하려는 Firebase 프로젝트 ID를 넣습니다.

   ```sh
   npx firebase-tools deploy --only firestore:rules --project PROJECT_ID
   ```

5. 로컬에서 npm 의존성을 설치한 뒤 아래 명령을 실행합니다. `.env.local`에 서버 프로젝트 ID와 Admin 자격 증명, 공통 초기 비밀번호를 설정합니다. 서비스 계정 JSON은 서버 환경 변수나 `GOOGLE_APPLICATION_CREDENTIALS`로 제공할 수 있습니다.

   ```sh
   npm run seed:data
   npm run seed:data -- --apply
   ```

   데이터 이관은 기존 주차와 팀 설정을 덮어쓰지 않습니다. 소스 JSON은 초기 이관에 사용하며 브라우저의 런타임 데이터는 Firestore에서 읽습니다. 배포 전 Firebase의 규칙과 Vercel의 환경 변수가 같은 프로젝트를 가리키는지 확인하세요.

   기존 팀장 계정은 그대로 사용합니다. 새 Firebase 프로젝트를 처음 설정하는 경우에만 운영자가 Firebase Console에서 Authentication 사용자를 만들고, 같은 UID의 `users/{uid}` 문서에 `loginId`, `name`, `role: 'admin'`, `status: 'active'`를 설정합니다. 로그인 이메일은 `아이디@zamar.invalid`입니다. 이후 계정 관리는 앱의 관리자 화면에서 진행합니다.

## 사용 방법

- 계정을 만들면 항상 일반 사용자인 **팀원**으로 생성됩니다. 사용자는 아이디와 공통 초기 비밀번호로 바로 로그인할 수 있습니다. **메뉴 → 비밀번호 변경**에서 본인 비밀번호를 변경할 수 있습니다.
- **관리자 → 계정 목록**에서 **관리자 등록**을 누르면 팀장이 되고, **관리자 등록 해제**를 누르면 팀원으로 돌아갑니다. 마지막 팀장의 관리자 등록은 해제할 수 없습니다. 팀장 계정을 삭제하려면 먼저 관리자 등록을 해제합니다.
- **Positions → 배정 편집**에서 일자별 배정 수정과 일자 추가·삭제를 할 수 있습니다. 일자를 삭제하면 해당 일자의 포지션과 Setlist가 함께 삭제됩니다. 포지션 항목에는 순서 변경·빼기 버튼을 표시하지 않습니다. **Setlist**의 곡 등록과 순서 변경은 그대로 사용할 수 있습니다. 일반 사용자는 팀 데이터 조회와 자기 비밀번호 변경이 가능합니다.
- 찬양 목록은 **이번 주 찬양**과 **결단찬양**으로 나뉩니다. **곡 편집 → 결단찬양 추가**에서 제목과 YouTube 링크로 한 곡을 등록할 수 있으며, 일반 찬양 최대 30곡과 별도로 저장합니다. 결단찬양도 같은 플레이어에서 선택·재생하며, 목록 변경 알림과 일자 삭제·자동 정리가 함께 적용됩니다. 기존 곡은 일반 찬양으로 표시하고 추가 데이터 이관이나 Firestore 규칙 배포는 필요하지 않습니다.
- 담당자는 등록된 활성 회원 목록에서 선택합니다. 싱어는 여러 명, 그 외 포지션은 한 명만 선택할 수 있으며 이미 다른 포지션에 배정된 회원은 선택할 수 없습니다. 같은 회원을 다시 누르면 선택이 해제되고, 목록 하단의 **선택 초기화**는 해당 포지션의 선택만 비웁니다. 배정되지 않은 활성 회원은 회중에 자동 표시되며 회중은 직접 선택하지 않습니다. 상단 **포지션 초기화**는 포지션 이름을 유지하고 해당 날짜의 모든 담당자를 비웁니다. 초기화와 선택 변경은 **저장**을 눌러 반영합니다. 포지션 추가·저장은 상·하단에, 전체 초기화는 상단에만 표시합니다.
- 새 배정은 계정 ID와 표시 이름을 함께 저장하며, 기존 이름 기반 배정은 이름이 일치하는 회원이 한 명일 때 연결합니다. 미등록 이름이나 동명이인으로 확인이 필요한 기존 배정은 편집 화면에서 안내하므로 회원을 다시 선택해 저장합니다. 회원 목록은 `/api/members`, 배정 저장은 `/api/weeks`에서 인증·권한과 중복 배정을 확인합니다. 기존 Firestore 규칙으로 새 배정을 읽을 수 있어 이 변경을 위해 규칙을 추가 배포할 필요는 없습니다.
- **익명 게시판**에는 최근 글이 표시되며, 하단 **작성하기**를 누르면 별도 작성 화면으로 이동합니다. 등록 후에는 최근 글 목록으로 돌아옵니다. 로그인한 팀원이 익명 글과 댓글을 남길 수 있으며, 글과 댓글에는 계정 ID나 이름을 저장하지 않습니다. 댓글은 원글과 함께 작성 한 달 뒤 만료됩니다.
- iPhone은 Safari의 **공유 → 홈 화면에 추가 → 웹 앱으로 열기**, Android는 Chrome의 **설치 또는 바로가기 만들기 → 설치**를 이용합니다.

## 자동 정리

포지션과 Setlist는 한국 날짜 기준으로 오늘에서 1년 전보다 오래된 주차를 정리합니다. 익명 글은 한국 시간 기준으로 작성 한 달 뒤 만료되고, 댓글도 원글과 함께 정리됩니다. 만료된 항목은 새 조회에서 제외되고, Vercel의 일일 예약 작업이 Firestore의 만료 데이터를 삭제합니다.

Vercel의 Production에 서버용 Secret `CRON_SECRET`을 설정한 뒤 배포합니다. 예약 시각은 UTC 15:00, 즉 한국 시간 자정입니다. Hobby 플랜에서는 예약 시각부터 최대 1시간 안에 호출될 수 있습니다. `NODE_OPTIONS=--experimental-require-module` 설정도 Production에 유지합니다.

## 알림과 웹 푸시

- 상단 종 모양 버튼에서 알림함을 엽니다. 매주 한국 시간 월요일의 포지션 확인 안내, 찬양 목록 등록·변경, 새 익명 글과 댓글을 알립니다. 새 글·댓글의 작성자는 해당 알림함과 푸시 수신 대상에서 제외됩니다. 다른 사람이 내 글에 쓴 댓글은 수신합니다. 작성자 제외는 이 변경 후 생성된 알림부터 적용됩니다. 푸시에는 게시글·댓글 본문이나 작성자 정보를 넣지 않습니다.
- 알림을 누르면 읽음 상태로 바뀌고 해당 일자 또는 게시글로 이동합니다. 읽은 알림은 어둡게 표시합니다. 개별 삭제·모두 읽음·모두 삭제는 계정별로 저장되며 다른 기기에도 반영됩니다. 알림 삭제는 원글·댓글·포지션·찬양 데이터를 지우지 않습니다.
- 알림함은 최근 100개를 표시합니다. 일반 알림은 30일, 주간 포지션 안내는 7일 보관합니다. 앱을 여는 시점과 1분 간격, 앱으로 돌아올 때 알림을 갱신합니다. 푸시를 켠 기기에서는 수신 시에도 갱신합니다.
- 월요일 알림 생성과 미전송 푸시 재시도는 기존 `/api/retention` 일일 Cron을 사용합니다. `CRON_SECRET`과 기존 예약 배포 설정을 유지해야 합니다. 찬양 저장은 `/api/weeks`에서 목록과 알림을 한 트랜잭션으로 저장합니다. 기존 Firestore 규칙을 변경하거나 추가 인덱스를 배포할 필요는 없습니다.

실제 기기 푸시를 사용하려면 Firebase Console의 **프로젝트 설정 → 클라우드 메시징 → 웹 구성 → 웹 푸시 인증서**에서 키 쌍을 생성합니다. **공개 키**를 `VITE_FIREBASE_VAPID_KEY`에, Firebase 웹 앱 설정의 `messagingSenderId`를 `VITE_FIREBASE_MESSAGING_SENDER_ID`에 넣습니다. VAPID 개인 키를 브라우저 환경변수에 넣지 않습니다. 프로젝트의 FCM Registration API와 Firebase Cloud Messaging API를 활성화하고, 현재 Admin 서비스 계정에 메시지 전송 권한이 있는지 확인합니다.

Vercel에는 위 두 공개 변수와 `ZAMAR_PUBLIC_URL=https://운영도메인`을 추가한 뒤 재배포합니다. 공개 URL을 생략하면 Vercel의 `VERCEL_PROJECT_PRODUCTION_URL`을 사용합니다. 기존 `FIREBASE_SERVICE_ACCOUNT_JSON`이 서버 발송에 사용됩니다. 푸시 설정이 없어도 로그인·게시판·찬양·포지션·앱 안 알림함은 사용할 수 있습니다.

사용자는 **내 계정 → 휴대폰 푸시 알림**을 눌러 기기별로 수신을 허용합니다. HTTPS가 필요하며, iPhone/iPad는 iOS/iPadOS 16.4 이상에서 Safari의 **홈 화면에 추가**로 설치한 웹앱을 열어 허용합니다. 앱이 닫혀 있어도 지원 기기에서 알림을 받을 수 있지만, 실제 도착 시각은 브라우저·OS·집중 모드·네트워크 상태의 영향을 받습니다. 이 기기의 푸시 끄기와 로그아웃 시 기기 등록을 해제합니다.

앱을 보고 있을 때도 서비스 워커를 통해 휴대폰 알림을 표시합니다. **내 계정 → 테스트 알림 보내기**는 현재 로그인한 계정의 이 기기에만 전송합니다. ‘전송 요청 접수’는 FCM 서버의 접수 상태이며 실제 도착을 보장하지 않습니다. 앱에서 수신하면 수신 상태를 표시하며, 전송 실패 시 등록 만료·인증 설정·서버 권한 등의 오류를 안내합니다. 본인이 쓴 글로는 알림을 확인할 수 없으므로 테스트 버튼이나 다른 계정의 새 글·댓글로 확인합니다.

[Firebase 웹 푸시 설정](https://firebase.google.com/docs/cloud-messaging/web/get-started) · [iPhone 홈 화면 웹앱 푸시 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## 개발과 검사

```sh
npm ci
npm run lint
npm test
npm run build
```

Firebase 권한 통합 검사는 로컬 Java 21 환경에서 실행합니다. 테스트는 `demo-zamar` 에뮬레이터의 데이터만 초기화합니다.

```sh
npx firebase-tools emulators:exec --project demo-zamar --only auth,firestore "npm run test:firebase"
```

`npm run dev`로 브라우저 UI를 개발할 수 있습니다. 계정 생성·삭제와 권한 변경 API까지 실행하려면 Vercel 프로젝트를 연결한 다음 `npx vercel dev`를 사용합니다.

## 보안 설정과 운영 점검

- `vercel.json`의 CSP는 앱 자체와 Firebase Authentication·Firestore·Cloud Messaging, YouTube 플레이어에 필요한 출처만 허용합니다. 인라인 스크립트와 `eval`은 허용하지 않습니다. YouTube SDK의 요소 크기 설정을 위해 인라인 스타일은 허용합니다. 외부 사이트의 iframe 삽입, MIME 유형 추측, 카메라·마이크·위치·결제 기능도 차단합니다. `npm run preview`에도 같은 헤더가 적용됩니다. 개발 서버는 HMR을 위해 이 정책을 적용하지 않습니다.
- 이메일·비밀번호 로그인만 사용하므로 [Firebase 공식 안내](https://firebase.google.com/docs/auth/web/custom-dependencies)에 따라 `initializeAuth`에서 기존 로그인 저장 방식은 유지하고 팝업·리디렉션 의존성은 제외합니다. 모바일·Safari에서도 로그인 팝업용 외부 스크립트와 iframe을 미리 불러오지 않으며, CSP의 iframe 출처는 YouTube만 허용합니다.
- Firebase SDK가 오래된 gRPC 버전을 요구하므로 `overrides`로 `@firebase/firestore`의 `@grpc/grpc-js`를 보안 패치가 포함된 `^1.14.7`로 올립니다. [gRPC 보안 공지](https://github.com/advisories/GHSA-m9gg-hp2v-232j)의 인증서 관련 High 취약점은 1.13.6·1.14.5에서 수정됐습니다. 현재 앱에서 공지의 서버 인증 구성 사용은 확인되지 않았습니다. Firebase가 해당 의존성을 갱신하면 override를 재검토합니다. 의존성 변경 후 `npm audit`와 Firebase 에뮬레이터 통합 검사를 실행합니다.
- 운영 Firestore 규칙은 [Firebase Console](https://console.firebase.google.com/project/zamar-c9893/firestore)의 규칙 탭에서 로컬 `firestore.rules`와 비교합니다. 사용자 문서의 직접 쓰기 금지, 활성 계정만 팀 정보 조회, 팀장만 편집, 게시판 직접 접근 차단을 확인합니다. 로컬 파일이나 에뮬레이터 검사만으로 운영 배포 상태를 확인할 수는 없습니다.
- [Google Cloud 사용자 인증 정보](https://console.cloud.google.com/apis/credentials?project=zamar-c9893)에서 실제 웹 앱의 Browser key에 API 제한을 적용했는지 확인합니다. 앱에서 사용하는 Authentication 및 Firestore 관련 API만 허용하고, `Generative Language API` 등 별도 유료 API는 포함하지 않습니다. 키 값 자체를 로그나 점검 결과에 복사하지 않습니다.
- [App Check](https://console.firebase.google.com/project/zamar-c9893/appcheck)에서 웹 앱 제공자 등록 여부와 Firestore 강제 적용 여부를 확인합니다. 현재 코드에는 App Check 초기화·토큰 전달·서버 검증이 없습니다. 콘솔 강제 적용에 앞서 클라이언트를 연동하고 요청 지표를 확인해야 합니다.
- 현재 코드에는 서버 측 요청 횟수 제한이 없습니다. Vercel 프로젝트의 Firewall에서 별도 Rate Limit 규칙을 확인해야 합니다. Firebase Auth 자체 제한이나 플랫폼 사용량 한도는 앱별 도배 방지 제한을 대신하지 않습니다.
