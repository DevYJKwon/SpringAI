package com.example.springai.tool;

import com.example.springai.dto.RestaurantApiRequest;
import com.example.springai.dto.RestaurantApiResponse;
import com.example.springai.service.RestaurantService;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.function.Consumer;

@Component
@RequiredArgsConstructor
public class RestaurantTools {

    /**
     * ToolContext 키: 조회된 식당 목록을 받을 {@code Consumer<List<RestaurantApiResponse.Shop>>}.
     * 요청마다 컨트롤러가 넣어 주며, 지도에 핀을 찍기 위해 프론트로 전달하는 용도다.
     * 모델에게는 전달되지 않는다.
     */
    public static final String RESULT_LISTENER = "restaurantResultListener";

    private final RestaurantService restaurantService;

    @Tool(description = "일본 내 위도·경도 주변(반경 약 1km)의 식당 목록을 HotPepper에서 조회합니다. "
            + "일본 이외 지역은 결과가 없습니다. 결과는 일본어로 반환됩니다.")
    public RestaurantApiResponse searchRestaurants(
            @ToolParam(description = "위도 (예: 도쿄역 35.6812)") double latitude,
            @ToolParam(description = "경도 (예: 도쿄역 139.7671)") double longitude,
            @ToolParam(description = "일본어 검색어 (예: ラーメン, 寿司, 焼肉). 특정 메뉴·종류가 없으면 생략",
                    required = false) String keyword,
            ToolContext toolContext
    ) {
        RestaurantApiResponse response = restaurantService.getRestaurant(RestaurantApiRequest.builder()
                .latitude(latitude)
                .longitude(longitude)
                .keyword(keyword)
                .build());
        publishResult(toolContext, response);
        return response;
    }

    @SuppressWarnings("unchecked")
    private void publishResult(ToolContext toolContext, RestaurantApiResponse response) {
        if (toolContext == null || response == null || response.results() == null) {
            return;
        }
        List<RestaurantApiResponse.Shop> shops = response.results().shop();
        if (shops == null || shops.isEmpty()) {
            return;
        }
        if (toolContext.getContext().get(RESULT_LISTENER) instanceof Consumer<?> listener) {
            ((Consumer<List<RestaurantApiResponse.Shop>>) listener).accept(shops);
        }
    }
}
