package com.example.springai.service;

import com.example.springai.config.RestaurantApiProperties;
import com.example.springai.dto.RestaurantApiRequest;
import com.example.springai.dto.RestaurantApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

@Service
@RequiredArgsConstructor
public class RestaurantService {
    private static final int MAX_COUNT = 100;
    private final RestClient restaurantRestClient;
    private final RestaurantApiProperties restaurantApiProperties;

    public RestaurantApiResponse getRestaurant(RestaurantApiRequest request) {
        int range = request.range() > 0 ? request.range() : 3;
        return restaurantRestClient.get()
                .uri(uriBuilder -> {
                    uriBuilder
                            .path("/hotpepper/gourmet/v1/")
                            .queryParam("lat", request.latitude())
                            .queryParam("lng", request.longitude())
                            .queryParam("range", range)
                            .queryParam("key", restaurantApiProperties.key())
                            .queryParam("format", restaurantApiProperties.format());
                    if (StringUtils.hasText(request.keyword())) {
                        uriBuilder.queryParam("keyword", request.keyword());
                    }
                    if (request.count() > 0) {
                        uriBuilder.queryParam("count", Math.min(request.count(), MAX_COUNT));
                    }
                    if (request.start() > 0) {
                        uriBuilder.queryParam("start", request.start());
                    }
                    return uriBuilder.build();
                })
                .retrieve()
                .body(RestaurantApiResponse.class);
    }
}
