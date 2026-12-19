package com.example.springai.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record RestaurantApiResponse(
        Results results
) {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Results(
            @JsonProperty("api_version") String apiVersion,
            @JsonProperty("results_available") Integer resultsAvailable,
            @JsonProperty("results_returned") String resultsReturned,
            @JsonProperty("results_start") Integer resultsStart,
            List<Shop> shop,
            List<ApiError> error
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ApiError(
            Integer code,
            String message
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Shop(
            String id,
            String name,
            @JsonProperty("logo_image") String logoImage,
            String address,
            String access,
            @JsonProperty("mobile_access") String mobileAccess,
            String open,
            String close,
            Double lat,
            Double lng,
            @JsonProperty("catch") String catchPhrase,
            Genre genre,
            Budget budget,
            Photo photo,
            Urls urls
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Genre(
            String code,
            String name,
            @JsonProperty("catch") String catchPhrase
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Budget(
            String code,
            String name,
            String average
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Photo(
            Pc pc
    ) {
        @JsonIgnoreProperties(ignoreUnknown = true)
        public record Pc(
                String l,
                String m,
                String s
        ) {}
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Urls(
            String pc
    ) {}
}
