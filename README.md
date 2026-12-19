# 맛집·날씨 AI 가이드 (Spring AI)

일본 여행지의 날씨와 주변 맛집을 대화로 물어보는 챗봇입니다.
LLM이 질문에 맞는 도구를 골라 실제 API 데이터를 조회해 답하고, 추천한 식당은 지도에 핀으로 표시합니다.

<!-- TODO: 시연 GIF (지도에서 위치 선택 → 질문 → 답변 스트리밍 → 식당 핀 표시) -->

## 주요 기능

- 지도에서 위치와 방문 날짜를 고른 뒤 질문하면, 그 위치와 날짜가 질문에 함께 전달됩니다.
- **날씨 도구**: Open-Meteo(일본 기상청 모델)로 일별·시간별 예보를 조회합니다.
- **식당 도구**: HotPepper Gourmet API로 반경 약 1km의 식당을 조회합니다. 한국어 검색어는 모델이 일본어로 바꿔 넣습니다 (라멘 → ラーメン).
- "내일 신주쿠에서 저녁 먹기 괜찮을까?"처럼 두 가지가 섞인 질문에는 두 도구를 모두 호출합니다.
- 답변은 SSE로 스트리밍하고, 추천 식당은 목록 패널과 지도 핀으로 보여 줍니다.

## 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 언어·프레임워크 | Java 21, Spring Boot 4.1, Spring AI 2.0 (`ChatClient`, `@Tool`) |
| LLM | OpenAI (기본), Anthropic |
| 스트리밍 | Reactor (`Flux`, `Sinks`), Server-Sent Events |
| 외부 API | Open-Meteo, HotPepper Gourmet (`RestClient`) |
| 프론트엔드 | Vanilla JS, Leaflet, OpenStreetMap |
| 테스트 | JUnit 5, JDK 내장 `HttpServer` |

## 요청 흐름

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant C as ChatController
    participant AI as ChatClient
    participant L as LLM
    participant T as RestaurantTools
    participant H as HotPepper API

    B->>C: GET /stream?text=...
    C->>AI: 시스템 프롬프트 + 도구 + 요청별 리스너
    AI->>L: 질문
    L-->>AI: searchRestaurants 호출 요청
    AI->>T: searchRestaurants(lat, lng, keyword)
    T->>H: 식당 조회
    H-->>T: 식당 목록
    T-->>C: 리스너로 식당 목록 전달
    C-->>B: restaurants 이벤트 (지도 핀용)
    T-->>AI: 도구 결과
    AI->>L: 도구 결과를 담아 다시 요청
    L-->>AI: 답변 스트림
    AI-->>C: 텍스트 조각
    C-->>B: 기본 이벤트 (답변 텍스트)
```

## 설계 포인트

### 1. 도구 결과를 답변 텍스트와 분리해 전달

지도에 핀을 찍으려면 식당 좌표가 필요합니다. 모델의 답변 텍스트에서 좌표를 뽑아내는 방식은 형식이 흔들리면 쉽게 깨집니다.

그래서 도구가 조회한 원본 데이터를 텍스트와 별도의 SSE 이벤트로 보냅니다.

- 컨트롤러는 요청마다 리스너를 만들어 `ToolContext`에 넣습니다. `ToolContext`는 모델에게 전달되지 않습니다.
- 식당 도구는 조회 결과를 모델에 반환하면서, 같은 목록을 리스너에도 넘깁니다.
- 컨트롤러는 리스너로 받은 목록을 `Sinks`에 넣어 `restaurants` 이벤트로 만들고, 모델의 텍스트 스트림과 `Flux.merge`로 합쳐 한 SSE 연결로 보냅니다.
- 텍스트 스트림이 끝나거나 클라이언트가 연결을 끊으면(`doFinally`) 싱크를 닫아 응답을 마무리합니다.

화면은 `restaurants` 이벤트가 오는 즉시 조회된 식당을 모두 핀으로 찍고, 답변이 끝나면 답변에 이름이 나온 곳만 남깁니다. 그래서 모델이 추린 3~5곳과 지도의 핀이 일치합니다. 이름이 하나도 나오지 않으면 조회된 식당을 모두 그대로 둡니다.

```java
Flux<ServerSentEvent<String>> textEvents = chatClient.prompt()
        .system(s -> s.text(systemPrompt.template())
                .param("today", LocalDate.now().toString()))
        .tools(weatherTools, restaurantTools)
        .toolContext(Map.of(RestaurantTools.RESULT_LISTENER, restaurantListener))
        .user(text)
        .stream()
        .content()
        .map(chunk -> ServerSentEvent.builder(chunk).build())
        .doFinally(signal -> restaurantSink.tryEmitComplete());

return Flux.merge(restaurantEvents, textEvents);
```

### 2. 파일 단위로 나눈 시스템 프롬프트

`prompt/system/` 아래의 `00-base.st`, `10-weather.st`, `20-restaurant.st`를 파일명 순서로 합쳐 하나의 시스템 프롬프트로 씁니다. 도구를 추가할 때는 프롬프트 파일 하나만 더하면 됩니다. 프롬프트는 기동 시 한 번만 읽고, 파일이 하나도 없으면 기동 단계에서 실패합니다.

프롬프트에 넣은 규칙의 예:

- 도구 결과에 없는 정보(가격, 영업시간 등)는 지어내지 않는다.
- 식당 검색어는 일본어로 바꿔 넣고, 결과가 없으면 더 일반적인 검색어로 한 번 더 조회한다.
- 예보가 불가능한 2주 이후 날짜는 조회하지 않고 그 사실을 안내한다.

### 3. 외부 API 응답 형식 대응

HotPepper API는 JSON 본문을 `text/javascript` 타입으로 돌려줍니다. 이 타입을 읽는 Jackson 컨버터를 식당 API 전용 `RestClient`에만 등록해, 다른 클라이언트에는 영향을 주지 않게 했습니다.

테스트는 JDK 내장 `HttpServer`로 같은 응답 형식을 흉내 내, 네트워크 없이 응답 파싱과 쿼리 파라미터(`lng`, `count`, `start`)를 검증합니다.

## API

| 메서드·경로 | 설명 |
| --- | --- |
| `GET /stream?text=` | 챗봇 답변 SSE. 기본 이벤트는 답변 텍스트 조각, `restaurants` 이벤트는 식당 목록 JSON 배열 |
| `GET /weather?latitude=&longitude=&startDate=&endDate=` | 날씨 예보 조회 |
| `GET /restaurants?latitude=&longitude=&keyword=&range=&count=&start=` | 식당 검색 |

## 실행 방법

필요한 것: JDK 21, PostgreSQL, OpenAI·Anthropic API 키, [HotPepper API 키](https://webservice.recruit.co.jp/)

1. 프로젝트 루트에 `.env` 파일을 만듭니다. `bootRun` 실행 시 이 파일의 값이 환경 변수로 들어갑니다.

   ```
   OPENAI_API_KEY=...
   ANTHROPIC_API_KEY=...
   RESTAURANT_API_KEY=...
   SPRING_DATASOURCE_PASSWORD=...
   ```

2. 실행한 뒤 `http://localhost:8080`에 접속합니다.

   ```bash
   ./gradlew bootRun
   ```

식당 서비스 테스트는 API 키나 DB 없이 실행됩니다.

```bash
./gradlew test --tests 'com.example.springai.service.RestaurantServiceTest'
```

## 한계와 다음 단계

- 요청마다 대화가 독립적이라 이전 질문을 기억하지 못합니다. → `ChatMemory` 기반 멀티턴 대화
