package com.example.springai.controller;

import com.example.springai.config.SystemPrompt;
import com.example.springai.dto.RestaurantApiRequest;
import com.example.springai.dto.RestaurantApiResponse;
import com.example.springai.dto.WeatherApiRequest;
import com.example.springai.dto.WeatherApiResponse;
import com.example.springai.service.RestaurantService;
import com.example.springai.service.WeatherService;
import com.example.springai.tool.RestaurantTools;
import com.example.springai.tool.WeatherTools;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Sinks;
import tools.jackson.databind.json.JsonMapper;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

@RestController
@RequiredArgsConstructor
public class ChatController {

    private final ChatClient chatClient;
    private final WeatherService weatherService;
    private final WeatherTools weatherTools;
    private final RestaurantTools restaurantTools;
    private final RestaurantService restaurantService;
    private final SystemPrompt systemPrompt;
    private final JsonMapper jsonMapper;


    @GetMapping("/weather")
    public WeatherApiResponse getWeather(LocalDate startDate, LocalDate endDate, double longitude, double latitude){
        return weatherService.getWeather(WeatherApiRequest.builder()
                .longitude(longitude)
                .latitude(latitude)
                .startDate(startDate)
                .endDate(endDate)
                .build());
    }

    @GetMapping("/restaurants")
    public RestaurantApiResponse getRestaurants(
            @RequestParam(required = false) String keyword,
            double longitude,
            double latitude,
            @RequestParam(defaultValue = "3") int range,
            @RequestParam(defaultValue = "0") int count,
            @RequestParam(defaultValue = "0") int start) {
        return restaurantService.getRestaurant(RestaurantApiRequest.builder()
                .keyword(keyword)
                .longitude(longitude)
                .latitude(latitude)
                .range(range)
                .count(count)
                .start(start)
                .build());
    }

    /**
     * 챗봇 응답 스트림.
     * - 기본 이벤트(message): 모델이 생성한 텍스트 조각
     * - event: restaurants: 식당 조회 툴이 실행될 때마다 조회된 식당 목록(JSON 배열) → 지도 핀 표시용
     */
    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<String>> streamQuestion(String text){
        Sinks.Many<List<RestaurantApiResponse.Shop>> restaurantSink = Sinks.many().unicast().onBackpressureBuffer();
        Consumer<List<RestaurantApiResponse.Shop>> restaurantListener = shops ->
                restaurantSink.emitNext(shops, Sinks.EmitFailureHandler.busyLooping(Duration.ofMillis(100)));

        Flux<ServerSentEvent<String>> restaurantEvents = restaurantSink.asFlux()
                .map(shops -> ServerSentEvent.builder(jsonMapper.writeValueAsString(shops))
                        .event("restaurants")
                        .build());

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
    }
}
