package com.example.springai.service;

import com.example.springai.config.RestClientConfig;
import com.example.springai.config.RestaurantApiProperties;
import com.example.springai.dto.RestaurantApiRequest;
import com.example.springai.dto.RestaurantApiResponse;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class RestaurantServiceTest {

    @Test
    void parsesTextJavascriptJsonResponseAndSendsLngParam() throws Exception {
        AtomicReference<String> capturedQuery = new AtomicReference<>();
        String body = """
                {
                  "results": {
                    "api_version": "1.30",
                    "results_available": 1,
                    "results_returned": "1",
                    "results_start": 1,
                    "shop": [
                      {
                        "id": "J000123456",
                        "name": "テストラーメン",
                        "logo_image": "https://imgfp.hotp.jp/logo.jpg",
                        "address": "東京都千代田区丸の内1-1",
                        "access": "東京駅徒歩3分",
                        "mobile_access": "東京駅3分",
                        "open": "11:00～22:00",
                        "close": "無休",
                        "lat": 35.681236,
                        "lng": 139.767125,
                        "genre": { "code": "G013", "name": "ラーメン", "catch": "ラーメン" }
                      }
                    ]
                  }
                }
                """;

        HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
        server.createContext("/hotpepper/gourmet/v1/", exchange -> {
            capturedQuery.set(exchange.getRequestURI().getRawQuery());
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/javascript;charset=UTF-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        try {
            String baseUrl = "http://localhost:" + server.getAddress().getPort();
            RestaurantApiProperties props = new RestaurantApiProperties(baseUrl, "test-key", "json");
            RestClientConfig config = new RestClientConfig();
            RestClient client = config.restaurantRestClient(props, JsonMapper.builder().build());
            RestaurantService service = new RestaurantService(client, props);

            RestaurantApiResponse response = service.getRestaurant(RestaurantApiRequest.builder()
                    .latitude(35.681236)
                    .longitude(139.767125)
                    .range(3)
                    .keyword("ラーメン")
                    .count(100)
                    .start(101)
                    .build());

            assertNotNull(response);
            assertNotNull(response.results());
            assertEquals(1, response.results().resultsAvailable());
            assertEquals(1, response.results().shop().size());
            assertEquals("テストラーメン", response.results().shop().get(0).name());
            assertEquals(35.681236, response.results().shop().get(0).lat());
            assertEquals(139.767125, response.results().shop().get(0).lng());
            assertEquals("ラーメン", response.results().shop().get(0).genre().name());

            String query = capturedQuery.get();
            assertNotNull(query);
            org.junit.jupiter.api.Assertions.assertTrue(query.contains("lng=139.767125"), "Expected lng query param: " + query);
            org.junit.jupiter.api.Assertions.assertFalse(query.contains("long="), "Unexpected long query param: " + query);
            org.junit.jupiter.api.Assertions.assertTrue(query.contains("count=100"), "Expected count query param: " + query);
            org.junit.jupiter.api.Assertions.assertTrue(query.contains("start=101"), "Expected start query param: " + query);
        } finally {
            server.stop(0);
        }
    }
}
