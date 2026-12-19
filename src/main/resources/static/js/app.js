(() => {
    'use strict';

    const DEFAULT_LOCATION = {
        lat: 35.681236,
        lng: 139.767125,
        name: '도쿄역'
    };

    const state = {
        lat: DEFAULT_LOCATION.lat,
        lng: DEFAULT_LOCATION.lng,
        placeName: DEFAULT_LOCATION.name,
        visitDate: getLocalTodayString(),
        isStreaming: false
    };

    // DOM Elements
    const visitDateInput = document.getElementById('visitDateInput');
    const presetChips = document.querySelectorAll('.preset-chip');

    const searchResultsPanel = document.getElementById('searchResultsPanel');
    const searchPanelTitle = document.getElementById('searchPanelTitle');
    const searchPanelBody = document.getElementById('searchPanelBody');
    const closeSearchPanelBtn = document.getElementById('closeSearchPanelBtn');
    const nearbySearchBtn = document.getElementById('nearbySearchBtn');
    const mapHud = document.querySelector('.map-hud');

    const selectedPlaceLabel = document.getElementById('selectedPlaceLabel');
    const latDisplay = document.getElementById('latDisplay');
    const lngDisplay = document.getElementById('lngDisplay');
    const copyCoordsBtn = document.getElementById('copyCoordsBtn');

    const weatherDateBadge = document.getElementById('weatherDateBadge');
    const weatherBody = document.getElementById('weatherBody');

    const chatSidebar = document.getElementById('chatSidebar');
    const openMobileChatBtn = document.getElementById('openMobileChatBtn');
    const closeMobileChatBtn = document.getElementById('closeMobileChatBtn');
    const clearChatBtn = document.getElementById('clearChatBtn');
    const includeContextCheckbox = document.getElementById('includeContextCheckbox');
    const ctxCoordChip = document.getElementById('ctxCoordChip');
    const ctxDateChip = document.getElementById('ctxDateChip');

    const messagesEl = document.getElementById('messages');
    const emptyStateEl = document.getElementById('emptyState');
    const chatForm = document.getElementById('chatForm');
    const promptInput = document.getElementById('promptInput');
    const sendBtn = document.getElementById('sendBtn');

    let map;
    let mainMarker;
    let restaurantLayer;
    let weatherAbortController = null;
    let chatAbortController = null;
    let weatherDebounceTimer = null;
    let nearbySearching = false;

    // HotPepper range 코드별 검색 반경(m)
    const HOTPEPPER_RANGES = [
        { code: 1, meters: 300 },
        { code: 2, meters: 500 },
        { code: 3, meters: 1000 },
        { code: 4, meters: 2000 },
        { code: 5, meters: 3000 }
    ];
    const HOTPEPPER_PAGE_SIZE = 100; // API 1회 최대 조회 건수
    const NEARBY_MAX_PAGES = 3;      // 화면 채우기용 최대 페이지 수 (최대 300건)

    function getLocalTodayString() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function formatCoord(value) {
        return Number(value).toFixed(6);
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function initMap() {
        map = L.map('map', {
            center: [state.lat, state.lng],
            zoom: 13,
            zoomControl: false
        });

        L.control.zoom({ position: 'topright' }).addTo(map);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        mainMarker = L.marker([state.lat, state.lng], {
            draggable: true
        }).addTo(map);

        restaurantLayer = L.layerGroup().addTo(map);

        updateMarkerPopup();

        map.on('click', (e) => {
            clearActivePreset();
            setCoordinates(e.latlng.lat, e.latlng.lng, '선택한 좌표', false);
        });

        mainMarker.on('dragend', () => {
            const pos = mainMarker.getLatLng();
            clearActivePreset();
            setCoordinates(pos.lat, pos.lng, '선택한 좌표', false);
        });
    }

    function updateMarkerPopup() {
        if (!mainMarker) return;
        mainMarker.bindPopup(
            `<strong>${escapeHtml(state.placeName)}</strong><br>` +
            `위도: ${formatCoord(state.lat)}<br>` +
            `경도: ${formatCoord(state.lng)}`
        );
    }

    function clearActivePreset() {
        presetChips.forEach((chip) => chip.classList.remove('active'));
    }

    function setCoordinates(lat, lng, placeName = '선택한 좌표', recenter = true) {
        state.lat = Number(lat);
        state.lng = Number(lng);
        state.placeName = placeName;

        if (mainMarker) {
            mainMarker.setLatLng([state.lat, state.lng]);
            updateMarkerPopup();
        }
        if (recenter && map) {
            map.flyTo([state.lat, state.lng], 13, { duration: 0.5 });
        }

        syncHudAndContext();
        scheduleWeatherFetch();
    }

    function syncHudAndContext() {
        const latStr = formatCoord(state.lat);
        const lngStr = formatCoord(state.lng);

        selectedPlaceLabel.textContent = state.placeName;
        latDisplay.textContent = latStr;
        lngDisplay.textContent = lngStr;
        weatherDateBadge.textContent = state.visitDate || '-';

        ctxCoordChip.textContent = `📍 ${Number(state.lat).toFixed(4)}, ${Number(state.lng).toFixed(4)}`;
        ctxDateChip.textContent = `📅 ${state.visitDate || '미선택'}`;
    }

    function scheduleWeatherFetch() {
        clearTimeout(weatherDebounceTimer);
        weatherDebounceTimer = setTimeout(fetchWeatherPreview, 200);
    }

    function describeWmoCode(code) {
        if (code === 0) return { emoji: '☀️', label: '맑음' };
        if (code === 1) return { emoji: '🌤️', label: '대체로 맑음' };
        if (code === 2) return { emoji: '⛅', label: '구름 조금' };
        if (code === 3) return { emoji: '☁️', label: '흐림' };
        if (code === 45 || code === 48) return { emoji: '🌫️', label: '안개' };
        if (code >= 51 && code <= 57) return { emoji: '🌦️', label: '이슬비' };
        if (code >= 61 && code <= 67) return { emoji: '🌧️', label: '비' };
        if (code >= 71 && code <= 77) return { emoji: '❄️', label: '눈' };
        if (code >= 80 && code <= 82) return { emoji: '🌦️', label: '소나기' };
        if (code === 85 || code === 86) return { emoji: '🌨️', label: '눈 소나기' };
        if (code >= 95) return { emoji: '⛈️', label: '뇌우' };
        return { emoji: '🌡️', label: '날씨 정보' };
    }

    async function fetchWeatherPreview() {
        if (!state.visitDate) {
            weatherBody.innerHTML = '<span class="weather-muted">날짜를 선택해 주세요.</span>';
            return;
        }

        if (weatherAbortController) {
            weatherAbortController.abort();
        }
        weatherAbortController = new AbortController();

        weatherBody.innerHTML = '<span class="weather-muted">날씨 정보를 불러오는 중...</span>';

        const params = new URLSearchParams({
            startDate: state.visitDate,
            endDate: state.visitDate,
            latitude: formatCoord(state.lat),
            longitude: formatCoord(state.lng)
        });

        try {
            const res = await fetch(`/weather?${params.toString()}`, {
                signal: weatherAbortController.signal
            });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }

            const data = await res.json();
            const daily = data?.daily;
            if (!daily || !daily.time || daily.time.length === 0) {
                weatherBody.innerHTML = '<span class="weather-muted">해당 날짜의 날씨 데이터가 없습니다.</span>';
                return;
            }

            const code = daily.weather_code?.[0];
            const tMax = daily.temperature_2m_max?.[0];
            const tMin = daily.temperature_2m_min?.[0];
            const rain = daily.rain_sum?.[0] ?? 0;
            const snow = daily.snowfall_sum?.[0] ?? 0;
            const info = describeWmoCode(code);

            const precipParts = [];
            if (rain > 0) precipParts.push(`강수 ${rain}mm`);
            if (snow > 0) precipParts.push(`적설 ${snow}cm`);
            const precipText = precipParts.length > 0 ? precipParts.join(' · ') : '강수 없음';

            weatherBody.innerHTML = `
                <div class="weather-summary">
                    <span class="weather-emoji">${info.emoji}</span>
                    <div>
                        <div class="weather-temp">${info.label} · ${tMin ?? '-'}° / ${tMax ?? '-'}°C</div>
                        <div class="weather-meta">${escapeHtml(precipText)} (${escapeHtml(data.timezone || 'auto')})</div>
                    </div>
                </div>
            `;
        } catch (err) {
            if (err.name === 'AbortError') return;
            weatherBody.innerHTML =
                '<span class="weather-muted">선택한 날짜의 예보를 조회할 수 없습니다. (오늘 기준 예보 가능 범위 확인)</span>';
        }
    }

    function safeUrl(url) {
        return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
    }

    function buildRestaurantPopup(shop) {
        const name = shop.name || '이름 없음';
        const genre = shop.genre?.name || (typeof shop.genre === 'string' ? shop.genre : '');
        const budget = shop.budget?.average || shop.budget?.name || '';
        const link = safeUrl(shop.urls?.pc);
        const lines = [
            `<strong>${escapeHtml(name)}</strong>`,
            [genre, budget].filter(Boolean).map(escapeHtml).join(' · '),
            shop.access ? `🚉 ${escapeHtml(shop.access)}` : '',
            shop.open ? `🕒 ${escapeHtml(shop.open)}` : (shop.address ? escapeHtml(shop.address) : ''),
            link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">HotPepper에서 보기 ↗</a>` : ''
        ].filter(Boolean);
        return `<div class="restaurant-popup">${lines.join('<br>')}</div>`;
    }

    /**
     * 식당 목록을 패널에 그리고 지도에 핀을 찍는다.
     * @param {Array} items 식당 배열 (HotPepper shop 형식)
     * @param {{summary?: string}} options
     */
    function renderRestaurantResults(items, options = {}) {
        restaurantLayer?.clearLayers();

        if (!items || items.length === 0) {
            const summary = options.summary ? `<p class="restaurant-summary">${escapeHtml(options.summary)}</p>` : '';
            searchPanelBody.innerHTML = `${summary}<p class="weather-muted">조건에 맞는 식당이 없습니다.</p>`;
            return;
        }

        const ul = document.createElement('ul');
        ul.className = 'restaurant-list';

        items.forEach((shop) => {
            const name = shop.name || '이름 없음';
            const address = shop.address || shop.vicinity || '';
            const genre = shop.genre?.name || (typeof shop.genre === 'string' ? shop.genre : '');
            const budget = shop.budget?.average || '';
            const thumb = safeUrl(shop.photo?.pc?.s || shop.logo_image);
            const shopLat = Number(shop.lat ?? shop.latitude);
            const shopLng = Number(shop.lng ?? shop.longitude);

            const li = document.createElement('li');
            li.className = 'restaurant-item';
            li.innerHTML = `
                ${thumb ? `<img class="restaurant-thumb" src="${escapeHtml(thumb)}" alt="" loading="lazy">` : ''}
                <div class="restaurant-info">
                    <h3>${escapeHtml(name)}</h3>
                    <p>${escapeHtml([genre, budget].filter(Boolean).join(' · '))}</p>
                    <p>${escapeHtml(shop.access || address)}</p>
                </div>
            `;

            if (Number.isFinite(shopLat) && Number.isFinite(shopLng)) {
                const pin = L.circleMarker([shopLat, shopLng], {
                    radius: 7,
                    color: '#e11d48',
                    fillColor: '#fb7185',
                    fillOpacity: 0.9,
                    weight: 2
                }).addTo(restaurantLayer);
                pin.bindPopup(buildRestaurantPopup(shop));
                pin.on('popupopen', () => {
                    ul.querySelectorAll('.restaurant-item.active').forEach((el) => el.classList.remove('active'));
                    li.classList.add('active');
                    li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                });

                li.addEventListener('click', () => {
                    // 줌 레벨은 유지한 채 해당 식당으로 이동 (선택 좌표·날씨도 식당 위치로 갱신)
                    setCoordinates(shopLat, shopLng, name, false);
                    map.panTo([shopLat, shopLng]);
                    pin.openPopup();
                });
            }

            ul.appendChild(li);
        });

        searchPanelBody.innerHTML = '';
        if (options.summary) {
            const summaryEl = document.createElement('p');
            summaryEl.className = 'restaurant-summary';
            summaryEl.textContent = options.summary;
            searchPanelBody.appendChild(summaryEl);
        }
        searchPanelBody.appendChild(ul);
    }

    async function fetchRestaurantPage(params) {
        const res = await fetch(`/restaurants?${new URLSearchParams(params).toString()}`);
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const payload = await res.json();
        const apiErrors = payload?.results?.error;
        if (Array.isArray(apiErrors) && apiErrors.length > 0) {
            throw new Error(apiErrors.map((e) => e.message || e.code).join(', '));
        }
        return payload?.results ?? {};
    }

    /**
     * 선택 좌표를 기준으로 현재 지도 화면을 덮는 반경의 음식점을 조회해
     * 화면 안에 들어오는 곳만 목록·지도에 표시한다.
     */
    async function searchNearbyRestaurants() {
        if (nearbySearching || !map) return;

        const bounds = map.getBounds();
        let origin = L.latLng(state.lat, state.lng);

        // 선택 좌표가 화면 밖이면 지도 중심을 기준점으로 사용
        if (!bounds.contains(origin)) {
            origin = map.getCenter();
            clearActivePreset();
            setCoordinates(origin.lat, origin.lng, '지도 중심', false);
        }

        // 기준점에서 화면 네 모서리까지 중 가장 먼 거리 → 화면 전체를 덮는 최소 range 선택
        const maxDistance = Math.max(
            ...[bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthWest(), bounds.getSouthEast()]
                .map((corner) => map.distance(origin, corner))
        );
        const range = HOTPEPPER_RANGES.find((r) => r.meters >= maxDistance)
            ?? HOTPEPPER_RANGES[HOTPEPPER_RANGES.length - 1];
        const screenTooWide = maxDistance > range.meters;

        nearbySearching = true;
        nearbySearchBtn.disabled = true;
        nearbySearchBtn.classList.add('loading');

        searchPanelTitle.textContent = '현재 화면 주변 음식점';
        searchResultsPanel.classList.remove('hidden');
        searchPanelBody.innerHTML = '<p class="weather-muted">현재 화면 범위의 음식점을 조회하는 중...</p>';
        restaurantLayer?.clearLayers();

        const baseParams = {
            latitude: formatCoord(origin.lat),
            longitude: formatCoord(origin.lng),
            range: String(range.code),
            count: String(HOTPEPPER_PAGE_SIZE)
        };

        try {
            const first = await fetchRestaurantPage({ ...baseParams, start: '1' });
            const available = Number(first.results_available) || 0;
            const pageCount = Math.min(Math.ceil(available / HOTPEPPER_PAGE_SIZE), NEARBY_MAX_PAGES);

            const restPages = await Promise.all(
                Array.from({ length: Math.max(pageCount - 1, 0) }, (_, i) =>
                    fetchRestaurantPage({ ...baseParams, start: String((i + 1) * HOTPEPPER_PAGE_SIZE + 1) })
                        .catch(() => ({ shop: [] }))
                )
            );

            const seen = new Set();
            const inView = [first, ...restPages]
                .flatMap((page) => page.shop ?? [])
                .filter((shop) => {
                    if (!shop || seen.has(shop.id)) return false;
                    seen.add(shop.id);
                    const lat = Number(shop.lat);
                    const lng = Number(shop.lng);
                    return Number.isFinite(lat) && Number.isFinite(lng) && bounds.contains([lat, lng]);
                })
                .sort((a, b) => map.distance(origin, [a.lat, a.lng]) - map.distance(origin, [b.lat, b.lng]));

            const fetched = seen.size;
            let summary = `반경 ${range.meters >= 1000 ? `${range.meters / 1000}km` : `${range.meters}m`} 내 ${available}곳 중 `
                + `${fetched}곳 조회 · 화면 안 ${inView.length}곳`;
            if (screenTooWide) {
                summary += ' (화면이 넓어 반경 3km까지만 조회됩니다. 지도를 확대해 보세요)';
            } else if (available > fetched) {
                summary += ' (결과가 많아 일부만 표시됩니다. 지도를 확대하면 더 정확해요)';
            }

            renderRestaurantResults(inView, { summary });
        } catch (err) {
            searchPanelBody.innerHTML = `<p class="weather-muted">음식점 조회에 실패했습니다: ${escapeHtml(err.message || err)}</p>`;
        } finally {
            nearbySearching = false;
            nearbySearchBtn.disabled = false;
            nearbySearchBtn.classList.remove('loading');
        }
    }

    /** 하단 중앙 버튼이 좌측 하단 HUD·모바일 FAB와 겹치면 그 위로 올린다. */
    function updateNearbyBtnPosition() {
        if (!nearbySearchBtn) return;
        const stageRect = nearbySearchBtn.parentElement.getBoundingClientRect();
        const btnRect = nearbySearchBtn.getBoundingClientRect();
        const obstacles = [...(mapHud ? mapHud.children : []), openMobileChatBtn];

        let bottom = 24;
        obstacles.forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return; // display:none
            const overlapsX = r.left < btnRect.right + 8 && r.right > btnRect.left - 8;
            if (overlapsX) {
                bottom = Math.max(bottom, stageRect.bottom - r.top + 12);
            }
        });
        nearbySearchBtn.style.setProperty('--nearby-btn-bottom', `${Math.round(bottom)}px`);
    }

    /** 공백을 제거해 비교 (모델이 띄어쓰기를 바꿔 쓰는 경우 대비) */
    function normalizeName(name) {
        return String(name || '').replace(/[\s\u3000]+/g, '');
    }

    /** 답변 텍스트에 이름이 등장한 식당만 고른다 */
    function filterMentionedShops(shops, answerText) {
        const answer = normalizeName(answerText);
        if (!answer) return [];
        return shops.filter((shop) => {
            const name = normalizeName(shop.name);
            return name.length > 0 && answer.includes(name);
        });
    }

    /** 챗봇이 받은 식당을 패널·지도에 표시하고, 핀이 모두 보이도록 지도를 맞춘다 */
    function showChatRestaurants(shops, summary) {
        searchPanelTitle.textContent = '챗봇 추천 식당';
        searchResultsPanel.classList.remove('hidden');
        renderRestaurantResults(shops, { summary });

        const points = shops
            .map((shop) => [Number(shop.lat), Number(shop.lng)])
            .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
        if (points.length > 0 && map) {
            map.fitBounds(L.latLngBounds(points), { padding: [60, 60], maxZoom: 17 });
        }
    }

    // Chat helpers
    function autoResize() {
        promptInput.style.height = 'auto';
        promptInput.style.height = Math.min(promptInput.scrollHeight, 130) + 'px';
    }

    function setChatLoading(loading) {
        state.isStreaming = loading;
        if (loading) {
            sendBtn.textContent = '중지';
            sendBtn.classList.add('stop');
            sendBtn.type = 'button';
            sendBtn.onclick = () => chatAbortController?.abort();
        } else {
            sendBtn.textContent = '전송';
            sendBtn.classList.remove('stop');
            sendBtn.type = 'submit';
            sendBtn.onclick = null;
        }
    }

    function appendMessage(role, text = '', isError = false) {
        emptyStateEl.style.display = 'none';

        const wrapper = document.createElement('div');
        wrapper.className = `message ${role}` + (isError ? ' error' : '');

        const roleLabel = document.createElement('div');
        roleLabel.className = 'message-role';
        roleLabel.textContent = role === 'user' ? '나' : 'AI';

        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        bubble.textContent = text;

        wrapper.appendChild(roleLabel);
        wrapper.appendChild(bubble);
        messagesEl.appendChild(wrapper);
        scrollToBottom();

        return { wrapper, bubble };
    }

    function scrollToBottom() {
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function buildPromptPayload(userText) {
        if (!includeContextCheckbox.checked) {
            return userText;
        }

        const contextParts = [
            `위치: ${state.placeName} (위도 ${formatCoord(state.lat)}, 경도 ${formatCoord(state.lng)})`,
            `방문 날짜: ${state.visitDate || '미지정'}`
        ];

        return `[지도 선택 정보 - ${contextParts.join(' / ')}]\n${userText}`;
    }

    async function submitChatMessage() {
        const userText = promptInput.value.trim();
        if (!userText || state.isStreaming) return;

        promptInput.value = '';
        autoResize();

        appendMessage('user', userText);
        const { wrapper, bubble } = appendMessage('assistant', '');

        const cursor = document.createElement('span');
        cursor.className = 'cursor';
        bubble.appendChild(cursor);

        chatAbortController = new AbortController();
        setChatLoading(true);

        const chatShops = new Map(); // id → shop (툴이 여러 번 호출돼도 중복 제거)
        const onRestaurants = (shops) => {
            shops.forEach((shop) => shop?.id && chatShops.set(shop.id, shop));
            showChatRestaurants([...chatShops.values()], '챗봇이 조회한 식당을 지도에 표시했습니다. 답변이 끝나면 추천된 곳만 남깁니다.');
        };

        try {
            const payload = buildPromptPayload(userText);
            const answer = await fetchStream(payload, bubble, cursor, chatAbortController.signal, onRestaurants);
            if (chatShops.size > 0) {
                const all = [...chatShops.values()];
                const mentioned = filterMentionedShops(all, answer);
                if (mentioned.length > 0) {
                    showChatRestaurants(mentioned, `챗봇이 추천한 ${mentioned.length}곳 (조회 ${all.length}곳 중)`);
                } else {
                    showChatRestaurants(all, `챗봇이 조회한 ${all.length}곳`);
                }
            }
        } catch (err) {
            if (err.name === 'AbortError') {
                if (!bubble.textContent.trim()) {
                    bubble.textContent = '(응답이 중지되었습니다)';
                }
            } else {
                wrapper.classList.add('error');
                bubble.textContent = `오류가 발생했습니다: ${err.message}`;
            }
        } finally {
            cursor.remove();
            chatAbortController = null;
            setChatLoading(false);
            promptInput.focus();
        }
    }

    /**
     * SSE 이벤트 블록 하나를 파싱한다. 반환: { event, data } (data 라인이 없으면 null)
     */
    function parseSseEvent(rawEvent) {
        let event = 'message';
        const dataLines = [];
        rawEvent.split('\n').forEach((line) => {
            if (line.startsWith('event:')) {
                event = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5));
            }
        });
        return dataLines.length > 0 ? { event, data: dataLines.join('\n') } : null;
    }

    /**
     * @param {(shops: Array) => void} onRestaurants 식당 조회 툴 결과 이벤트 콜백
     * @returns {Promise<string>} 누적된 응답 텍스트
     */
    async function fetchStream(text, bubble, cursor, signal, onRestaurants) {
        const url = `/stream?text=${encodeURIComponent(text)}`;
        const response = await fetch(url, {
            method: 'GET',
            headers: { 'Accept': 'text/event-stream' },
            signal
        });

        if (!response.ok) {
            const errorBody = await response.text().catch(() => '');
            throw new Error(`HTTP ${response.status} ${errorBody}`.trim());
        }

        if (!response.body) {
            throw new Error('응답 스트림을 읽을 수 없습니다.');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let accumulated = '';

        const updateText = (chunk) => {
            if (!chunk) return;
            accumulated += chunk;
            bubble.textContent = accumulated;
            bubble.appendChild(cursor);
            scrollToBottom();
        };

        const handleEvent = (rawEvent) => {
            const parsed = parseSseEvent(rawEvent);
            if (!parsed) return false;
            if (parsed.event === 'restaurants') {
                try {
                    const shops = JSON.parse(parsed.data);
                    if (Array.isArray(shops)) onRestaurants?.(shops);
                } catch (_err) {
                    // 지도 표시용 부가 데이터이므로 파싱 실패는 무시
                }
            } else {
                updateText(parsed.data);
            }
            return true;
        };

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

            let boundary;
            while ((boundary = buffer.indexOf('\n\n')) !== -1) {
                const rawEvent = buffer.slice(0, boundary);
                buffer = buffer.slice(boundary + 2);
                handleEvent(rawEvent);
            }
        }

        buffer += decoder.decode().replace(/\r\n/g, '\n');
        if (buffer.trim() && !handleEvent(buffer) && !accumulated) {
            updateText(buffer);
        }

        if (!accumulated) {
            bubble.textContent = '(빈 응답)';
        }
        return accumulated;
    }

    function bindEvents() {
        visitDateInput.value = state.visitDate;
        visitDateInput.addEventListener('change', () => {
            state.visitDate = visitDateInput.value;
            syncHudAndContext();
            scheduleWeatherFetch();
        });

        nearbySearchBtn.addEventListener('click', searchNearbyRestaurants);

        window.addEventListener('resize', updateNearbyBtnPosition);
        if (window.ResizeObserver && mapHud) {
            new ResizeObserver(updateNearbyBtnPosition).observe(mapHud);
        }

        closeSearchPanelBtn.addEventListener('click', () => {
            searchResultsPanel.classList.add('hidden');
        });

        presetChips.forEach((chip) => {
            chip.addEventListener('click', () => {
                clearActivePreset();
                chip.classList.add('active');
                setCoordinates(chip.dataset.lat, chip.dataset.lng, chip.dataset.name, true);
            });
        });

        copyCoordsBtn.addEventListener('click', async () => {
            const coords = `${formatCoord(state.lat)}, ${formatCoord(state.lng)}`;
            try {
                await navigator.clipboard.writeText(coords);
                const prev = copyCoordsBtn.textContent;
                copyCoordsBtn.textContent = '복사됨';
                setTimeout(() => {
                    copyCoordsBtn.textContent = prev;
                }, 1200);
            } catch (_err) {
                copyCoordsBtn.textContent = '실패';
            }
        });

        openMobileChatBtn.addEventListener('click', () => {
            chatSidebar.classList.add('open');
        });

        closeMobileChatBtn.addEventListener('click', () => {
            chatSidebar.classList.remove('open');
        });

        clearChatBtn.addEventListener('click', () => {
            if (chatAbortController) {
                chatAbortController.abort();
            }
            messagesEl.innerHTML = '';
            messagesEl.appendChild(emptyStateEl);
            emptyStateEl.style.display = '';
        });

        document.querySelectorAll('.suggestion-chip').forEach((chip) => {
            chip.addEventListener('click', () => {
                promptInput.value = chip.textContent;
                autoResize();
                submitChatMessage();
            });
        });

        promptInput.addEventListener('input', autoResize);
        promptInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                submitChatMessage();
            }
        });

        chatForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (state.isStreaming) {
                chatAbortController?.abort();
                return;
            }
            submitChatMessage();
        });
    }

    // Bootstrap
    bindEvents();
    initMap();
    syncHudAndContext();
    fetchWeatherPreview();
    updateNearbyBtnPosition();
})();
