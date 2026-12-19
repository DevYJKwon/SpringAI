package com.example.springai.dto;

import lombok.Builder;

@Builder
public record RestaurantApiRequest(double longitude,
                                   double latitude,
                                   int range,
                                   String keyword,
                                   int count,
                                   int start
                                ) {
}

/*
range

1: 300m
2: 500m
3: 1000m (초기값)
4: 2000m
5: 3000m

count: 1회 조회 건수 (1~100, 0이면 API 기본값 10)
start: 검색 시작 위치 (1부터, 0이면 API 기본값 1)
 */
