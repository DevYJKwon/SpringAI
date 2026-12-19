package com.example.springai.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "restaurant.api")
public record RestaurantApiProperties(String baseUrl,
                                      String key,
                                      String format) {
}
