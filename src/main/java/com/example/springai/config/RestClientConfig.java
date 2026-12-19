package com.example.springai.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.util.List;

@Configuration
public class RestClientConfig {

    @Bean
    public RestClient weatherRestClient(WeatherApiProperties weatherApiProperties) {
        return RestClient.builder()
                .baseUrl(weatherApiProperties.baseUrl())
                .build();
    }

    @Bean
    public RestClient restaurantRestClient(RestaurantApiProperties restaurantApiProperties, JsonMapper jsonMapper) {
        JacksonJsonHttpMessageConverter converter = new JacksonJsonHttpMessageConverter(jsonMapper);
        converter.setSupportedMediaTypes(List.of(
                MediaType.APPLICATION_JSON,
                new MediaType("text", "javascript", StandardCharsets.UTF_8),
                MediaType.parseMediaType("text/javascript")
        ));

        return RestClient.builder()
                .baseUrl(restaurantApiProperties.baseUrl())
                .configureMessageConverters(configurer ->
                        configurer.registerDefaults().withJsonConverter(converter))
                .build();
    }
}
