package com.example.springai.config;

import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Comparator;
import java.util.stream.Collectors;

/**
 * prompt/system/*.st 파일들을 파일명 순서(00-, 10-, 20- ...)대로 읽어
 * 하나의 시스템 프롬프트 템플릿으로 합친다.
 * 애플리케이션 시작 시 한 번만 읽으며, 파일이 없으면 즉시 실패한다.
 */
@Component
public class SystemPrompt {

    private static final String LOCATION = "classpath:/prompt/system/*.st";

    private final String template;

    public SystemPrompt(ResourcePatternResolver resolver) {
        this.template = load(resolver);
    }

    /** {today} 같은 변수가 렌더링되기 전의 합쳐진 템플릿 */
    public String template() {
        return template;
    }

    private static String load(ResourcePatternResolver resolver) {
        try {
            Resource[] parts = resolver.getResources(LOCATION);
            if (parts.length == 0) {
                throw new IllegalStateException("시스템 프롬프트 파일이 없습니다: " + LOCATION);
            }
            return Arrays.stream(parts)
                    .sorted(Comparator.comparing(Resource::getFilename))
                    .map(SystemPrompt::read)
                    .map(String::strip)
                    .collect(Collectors.joining("\n\n"));
        } catch (IOException e) {
            throw new UncheckedIOException("시스템 프롬프트를 읽을 수 없습니다: " + LOCATION, e);
        }
    }

    private static String read(Resource resource) {
        try {
            return resource.getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("프롬프트 파일을 읽을 수 없습니다: " + resource.getFilename(), e);
        }
    }
}
