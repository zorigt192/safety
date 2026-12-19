/* ==========================================================================
   ARAAP UB — Mongolia Soum Air Quality Mapping System (Vanilla JavaScript)
   Dependencies: Leaflet 1.9.x (window.L) + Turf.js 7.x (window.turf)
   GeoJSON schema (geoBoundaries MNG ADM1 & ADM2):
     properties: { shapeName, shapeISO, shapeID, shapeGroup, shapeType }
   ========================================================================== */
(function (global) {
  'use strict';

  var ADM1_URL = '/data/mng-adm1.geojson';
  var ADM2_URL = '/data/mng-adm2.geojson';
  var API_AQI_URL = '/api/aqi';
  var API_AI_URL = '/api/soum-ai';
  var LOCAL_CACHE_KEY = 'araap_mng_soum_aqi_v1';
  var CACHE_TTL_MS = 10 * 60 * 1000;
  var BATCH_SIZE = 50;
  var MAX_CONCURRENCY = 2;

  var PROVINCE_MN_MAP = {
    'Arkhangai': 'Архангай',
    'Bayan-Ölgii': 'Баян-Өлгий',
    'Bayankhongor': 'Баянхонгор',
    'Bulgan': 'Булган',
    'Darkhan-Uul': 'Дархан-Уул',
    'Dornod': 'Дорнод',
    'Dornogovi': 'Дорноговь',
    'Dundgovi': 'Дундговь',
    'Govi-Altai': 'Говь-Алтай',
    'Govisumber': 'Говьсүмбэр',
    'Hovsgel': 'Хөвсгөл',
    'Khentii': 'Хэнтий',
    'Khovd': 'Ховд',
    'Orkhon': 'Орхон',
    'Selenge': 'Сэлэнгэ',
    'Sükhbaatar': 'Сүхбаатар',
    'Töv': 'Төв',
    'Ulaanbaatar': 'Улаанбаатар',
    'Uvs': 'Увс',
    'Zavkhan': 'Завхан',
    'Ömnögovi': 'Өмнөговь',
    'Övörkhangai': 'Өвөрхангай',
  };

  var BOUNDARY_CACHE_PROMISE = null;
  var ACTIVE_STATE = null;

  function formatProvinceLabel(shapeName) {
    var mn = PROVINCE_MN_MAP[shapeName];
    return mn ? mn + ' (' + shapeName + ')' : shapeName;
  }

  function getAqiStyleMeta(usAqi, available) {
    if (!available || usAqi === null || usAqi === undefined || !Number.isFinite(Number(usAqi))) {
      return {
        color: '#64748B',
        label: 'Мэдээлэл байхгүй',
        advice:
          'Энэ байршлын агаарын чанарын загварчилсан өгөгдөл одоогоор боломжгүй байна.',
      };
    }

    var v = Number(usAqi);
    if (v <= 50) {
      return {
        color: '#22C55E',
        label: 'Сайн (0–50)',
        advice: 'Агаарын чанар хэвийн. Гадаа дасгал хөдөлгөөн, алхалт хийхэд тохиромжтой.',
      };
    }
    if (v <= 100) {
      return {
        color: '#EAB308',
        label: 'Дунд зэрэг (51–100)',
        advice: 'Хэт мэдрэг хүмүүс удаан хугацааны хүнд ачааллаа бага зэрэг хянаарай.',
      };
    }
    if (v <= 150) {
      return {
        color: '#F97316',
        label: 'Мэдрэг бүлэгт муу (101–150)',
        advice: 'Хүүхэд, өндөр настан болон амьсгалын замын эмзэг бүлгийн хүмүүс гадуур удаан байхаас зайлсхийнэ үү.',
      };
    }
    if (v <= 200) {
      return {
        color: '#EF4444',
        label: 'Муу (151–200)',
        advice: 'Гадаа биеийн хүчний ачаалал багасгаж, шаардлагатай үед N95/FFP2 шүүлтүүртэй амны хаалт зүүхийг зөвлөнө.',
      };
    }
    if (v <= 300) {
      return {
        color: '#9333EA',
        label: 'Маш муу (201–300)',
        advice: 'Боломжтой бол дотор орчинд байж, цонхоо хаан, гадагш гарахдаа N95 амны хаалт заавал хэрэглэнэ үү.',
      };
    }
    return {
      color: '#7F1D1D',
      label: 'Аюултай (301–500)',
      advice: 'Эрүүл мэндэд ноцтой эрсдэлтэй түвшин. Гадаа гарахгүй байх, агаар цэвэршүүлэгч ашиглахыг зөвлөнө.',
    };
  }

  function loadBoundaryDataOnce() {
    if (BOUNDARY_CACHE_PROMISE) {
      return BOUNDARY_CACHE_PROMISE;
    }

    BOUNDARY_CACHE_PROMISE = Promise.all([
      fetch(ADM1_URL).then(function (res) {
        if (!res.ok) throw new Error('Аймгийн хилийн өгөгдөл татахад алдаа гарлаа.');
        return res.json();
      }),
      fetch(ADM2_URL).then(function (res) {
        if (!res.ok) throw new Error('Сумын хилийн өгөгдөл татахад алдаа гарлаа.');
        return res.json();
      }),
    ])
      .then(function (datasets) {
        var adm1 = datasets[0];
        var adm2 = datasets[1];
        var turf = global.turf;

        if (!turf || !adm1 || !Array.isArray(adm1.features) || !adm2 || !Array.isArray(adm2.features)) {
          throw new Error('GeoJSON эсвэл Turf.js сан бүрэн ачаалагдсангүй.');
        }

        var provinces = adm1.features.map(function (feat) {
          var name = (feat.properties && feat.properties.shapeName) || 'Unknown';
          return {
            shapeID: (feat.properties && feat.properties.shapeID) || name,
            shapeName: name,
            displayName: formatProvinceLabel(name),
            feature: feat,
          };
        });

        var soums = adm2.features.map(function (feat, idx) {
          var props = feat.properties || {};
          var shapeID = props.shapeID || 'soum-' + idx;
          var shapeName = props.shapeName || 'Тодорхойгүй сум';
          var ptFeature = turf.pointOnFeature(feat);
          var coords = (ptFeature && ptFeature.geometry && ptFeature.geometry.coordinates) || [106.917, 47.918];
          var lon = Math.round(Number(coords[0]) * 10000) / 10000;
          var lat = Math.round(Number(coords[1]) * 10000) / 10000;

          var matchedProvince = null;
          for (var i = 0; i < provinces.length; i++) {
            try {
              if (turf.booleanPointInPolygon(ptFeature, provinces[i].feature)) {
                matchedProvince = provinces[i];
                break;
              }
            } catch {
              // Ignore degenerate polygon check errors
            }
          }

          var provinceName = matchedProvince ? matchedProvince.shapeName : 'Mongolia';
          var provinceDisplay = matchedProvince ? matchedProvince.displayName : 'Монгол';

          return {
            shapeID: shapeID,
            shapeName: shapeName,
            shapeISO: props.shapeISO || '',
            provinceName: provinceName,
            provinceDisplay: provinceDisplay,
            lat: lat,
            lon: lon,
            feature: feat,
            searchKey: (shapeName + ' ' + provinceName + ' ' + provinceDisplay).toLowerCase(),
          };
        });

        provinces.sort(function (a, b) {
          return a.displayName.localeCompare(b.displayName);
        });
        soums.sort(function (a, b) {
          return a.shapeName.localeCompare(b.shapeName);
        });

        return {
          adm1: adm1,
          adm2: adm2,
          provinces: provinces,
          soums: soums,
        };
      })
      .catch(function (err) {
        BOUNDARY_CACHE_PROMISE = null;
        throw err;
      });

    return BOUNDARY_CACHE_PROMISE;
  }

  function readLocalAqiCache() {
    try {
      var raw = global.localStorage.getItem(LOCAL_CACHE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.entries) return {};
      var now = Date.now();
      var valid = {};
      var keys = Object.keys(parsed.entries);
      for (var i = 0; i < keys.length; i++) {
        var id = keys[i];
        var item = parsed.entries[id];
        if (item && item.expiresAt > now && item.reading) {
          valid[id] = item.reading;
        }
      }
      return valid;
    } catch {
      return {};
    }
  }

  function writeLocalAqiCache(aqiMap) {
    try {
      var entries = {};
      var expiresAt = Date.now() + CACHE_TTL_MS;
      var keys = Object.keys(aqiMap);
      for (var i = 0; i < keys.length; i++) {
        var id = keys[i];
        entries[id] = { reading: aqiMap[id], expiresAt: expiresAt };
      }
      global.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify({ entries: entries }));
    } catch {
      // Ignore quota errors
    }
  }

  function clearLocalAqiCache() {
    try {
      global.localStorage.removeItem(LOCAL_CACHE_KEY);
    } catch {
      // Ignore
    }
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function buildTooltipElement(soum, reading) {
    var root = createEl('div');
    root.appendChild(createEl('div', 'mng-tt-title', soum.shapeName));
    root.appendChild(createEl('div', 'mng-tt-sub', soum.provinceDisplay));

    var meta = getAqiStyleMeta(reading ? reading.usAqi : null, reading ? reading.available : false);
    var summaryText;
    if (!reading) {
      summaryText = 'Ачаалж байна…';
    } else if (!reading.available || reading.usAqi === null) {
      summaryText = 'US AQI: Мэдээлэл байхгүй';
    } else {
      summaryText =
        'US AQI: ' +
        reading.usAqi +
        ' · ' +
        meta.label +
        (reading.pm25 !== null ? ' · PM2.5: ' + reading.pm25 + ' мкг/м³' : '');
    }

    root.appendChild(createEl('div', 'mng-tt-metrics', summaryText));
    return root;
  }

  function formatTimestamp(ts) {
    if (!ts) return 'Мэдээлэл байхгүй';
    try {
      var d = new Date(ts);
      if (Number.isNaN(d.getTime())) return ts;
      return d.toLocaleString('mn-MN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return ts;
    }
  }

  function buildSelectedContextObject(state) {
    if (!state || !state.selectedSoum) return null;
    var s = state.selectedSoum;
    var r = state.aqiById[s.shapeID] || null;
    var meta = getAqiStyleMeta(r ? r.usAqi : null, r ? r.available : false);

    return {
      shapeID: s.shapeID,
      name: s.shapeName,
      province: s.provinceDisplay,
      provinceRaw: s.provinceName,
      centroid: { lat: s.lat, lon: s.lon },
      available: Boolean(r && r.available),
      usAqi: r && r.usAqi !== undefined ? r.usAqi : null,
      pm25: r && r.pm25 !== undefined ? r.pm25 : null,
      pm10: r && r.pm10 !== undefined ? r.pm10 : null,
      aqiCategory: meta.label,
      timestamp: r && r.timestamp ? r.timestamp : null,
      fetchedAt: r && r.fetchedAt ? r.fetchedAt : null,
      isEstimated: true,
      dataType: 'modelled',
      source:
        (r && r.source) || 'Open-Meteo Air Quality API (CAMS global atmospheric model)',
    };
  }

  function askSelectedSoumAI(questionText) {
    if (!ACTIVE_STATE || !ACTIVE_STATE.selectedSoum) {
      return Promise.reject(new Error('Эхлээд газрын зураг дээрээс сум эсвэл дүүрэг сонгоно уу.'));
    }
    var trimmed = typeof questionText === 'string' ? questionText.trim() : '';
    if (!trimmed) {
      return Promise.reject(new Error('Асуултаа бичнэ үү.'));
    }
    var contextData = buildSelectedContextObject(ACTIVE_STATE);
    return fetch(API_AI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: trimmed,
        soumData: contextData,
      }),
    }).then(function (res) {
      return res.json().then(function (json) {
        if (!res.ok || !json || !json.ok) {
          throw new Error((json && json.error) || 'AI хариу авахад алдаа гарлаа.');
        }
        return json;
      });
    });
  }

  function mount(containerOrId) {
    var rootEl =
      typeof containerOrId === 'string'
        ? document.getElementById(containerOrId)
        : containerOrId;

    if (!rootEl) {
      return null;
    }

    if (ACTIVE_STATE && ACTIVE_STATE.rootEl === rootEl) {
      return ACTIVE_STATE.api;
    }

    if (ACTIVE_STATE) {
      unmount();
    }

    if (!global.L || !global.turf) {
      rootEl.textContent = 'Leaflet.js эсвэл Turf.js сан ачаалагдаагүй байна.';
      return null;
    }

    rootEl.textContent = '';

    var shell = createEl('div', 'mng-aqi-shell');

    // 1. Top Filter & Control Toolbar
    var toolbar = createEl('div', 'mng-aqi-glass mng-aqi-toolbar');
    var toolbarRow = createEl('div', 'mng-aqi-toolbar-row');

    var provinceField = createEl('div', 'mng-aqi-field');
    var provinceSelect = createEl('select', 'mng-aqi-select');
    provinceSelect.setAttribute('aria-label', 'Аймаг эсвэл нийслэл сонгох');
    provinceSelect.appendChild(createEl('option', '', 'Бүх аймаг, нийслэл (22)'));
    provinceField.appendChild(provinceSelect);

    var searchField = createEl('div', 'mng-aqi-field');
    var searchInput = createEl('input', 'mng-aqi-input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Сум эсвэл дүүрэг хайх (жишээ: Bayangol, Murun, Baganuur)…';
    searchInput.setAttribute('aria-label', 'Сум эсвэл дүүрэг хайх');
    var searchDropdown = createEl('div', 'mng-search-dropdown');
    searchField.appendChild(searchInput);
    searchField.appendChild(searchDropdown);

    var actionsBox = createEl('div', 'mng-aqi-actions');
    var resetViewBtn = createEl('button', 'mng-aqi-btn', 'Монгол харах');
    resetViewBtn.type = 'button';
    var refreshBtn = createEl('button', 'mng-aqi-btn mng-aqi-btn-primary', 'Шинэчлэх');
    refreshBtn.type = 'button';
    actionsBox.appendChild(resetViewBtn);
    actionsBox.appendChild(refreshBtn);

    toolbarRow.appendChild(provinceField);
    toolbarRow.appendChild(searchField);
    toolbarRow.appendChild(actionsBox);
    toolbar.appendChild(toolbarRow);

    // Status + Progress bar
    var statusRow = createEl('div', 'mng-status-row');
    var statusText = createEl(
      'div',
      'mng-status-meta',
      'Монгол улсын 21 аймаг, Улаанбаатарын 9 дүүрэг, 330 сумын хил хязгаарыг ачаалж байна…'
    );
    var progressWrap = createEl('div', 'mng-progress-wrap');
    var progressFill = createEl('div', 'mng-progress-fill');
    progressWrap.appendChild(progressFill);
    statusRow.appendChild(statusText);
    statusRow.appendChild(progressWrap);
    toolbar.appendChild(statusRow);

    var errorBanner = createEl('div', 'mng-error-banner');
    var errorMsg = createEl('span', '');
    var retryBtn = createEl('button', 'mng-aqi-btn', 'Дахин оролдох');
    retryBtn.type = 'button';
    errorBanner.appendChild(errorMsg);
    errorBanner.appendChild(retryBtn);
    toolbar.appendChild(errorBanner);

    shell.appendChild(toolbar);

    // 2. Main Map + Inspector Grid
    var mainGrid = createEl('div', 'mng-main-grid');

    // Left: Leaflet Map Card + Legend
    var mapCard = createEl('section', 'mng-aqi-glass mng-map-card');
    var mapStage = createEl('div', 'mng-map-stage');
    var mapCanvas = createEl('div', 'mng-leaflet-canvas');
    var mapLoader = createEl('div', 'mng-map-overlay-loader');
    mapLoader.appendChild(createEl('div', 'mng-spinner'));
    var mapLoaderText = createEl('span', '', 'Засаг захиргааны хил болон Turf цэгүүдийг боловсруулж байна…');
    mapLoader.appendChild(mapLoaderText);

    mapStage.appendChild(mapCanvas);
    mapStage.appendChild(mapLoader);
    mapCard.appendChild(mapStage);

    // Exact AQI Legend
    var legendBar = createEl('div', 'mng-legend-bar');
    var legendItems = createEl('div', 'mng-legend-items');
    var legendDefs = [
      { color: '#22C55E', text: '0–50 Сайн' },
      { color: '#EAB308', text: '51–100 Дунд зэрэг' },
      { color: '#F97316', text: '101–150 Мэдрэг бүлэгт муу' },
      { color: '#EF4444', text: '151–200 Муу' },
      { color: '#9333EA', text: '201–300 Маш муу' },
      { color: '#7F1D1D', text: '301–500 Аюултай' },
      { color: '#64748B', text: 'Мэдээлэлгүй' },
    ];
    for (var l = 0; l < legendDefs.length; l++) {
      var item = createEl('span', 'mng-legend-item');
      var sw = createEl('span', 'mng-legend-swatch');
      sw.style.backgroundColor = legendDefs[l].color;
      item.appendChild(sw);
      item.appendChild(document.createTextNode(legendDefs[l].text));
      legendItems.appendChild(item);
    }
    legendBar.appendChild(legendItems);
    legendBar.appendChild(
      createEl('span', '', 'Загварчилсан тооцоолол · Open-Meteo (CAMS)')
    );
    mapCard.appendChild(legendBar);

    // Right: Selected Soum Inspector Panel
    var inspector = createEl('aside', 'mng-aqi-glass mng-inspector');

    var inspHeader = createEl('div', 'mng-inspector-header');
    var inspTitleBox = createEl('div', '');
    var inspKicker = createEl('p', 'mng-inspector-kicker', 'Сонгогдсон сум / дүүрэг');
    var inspTitle = createEl('h3', 'mng-inspector-title', 'Ачаалж байна…');
    var inspCoords = createEl('p', 'mng-inspector-coords', 'Төв цэг (Turf): —');
    inspTitleBox.appendChild(inspKicker);
    inspTitleBox.appendChild(inspTitle);
    inspTitleBox.appendChild(inspCoords);

    var inspScoreBox = createEl('div', 'mng-aqi-score-block');
    var inspScoreVal = createEl('p', 'mng-aqi-score-val', '—');
    var inspScoreLabel = createEl('p', 'mng-aqi-score-label', 'Мэдээлэлгүй');
    inspScoreBox.appendChild(inspScoreVal);
    inspScoreBox.appendChild(inspScoreLabel);

    inspHeader.appendChild(inspTitleBox);
    inspHeader.appendChild(inspScoreBox);
    inspector.appendChild(inspHeader);

    // Metrics Grid
    var metricsGrid = createEl('div', 'mng-metrics-grid');
    var pm25Cell = createEl('div', 'mng-metric-cell');
    pm25Cell.appendChild(createEl('span', 'mng-metric-label', 'PM2.5 (загвар)'));
    var pm25Val = createEl('span', 'mng-metric-value', '—');
    pm25Cell.appendChild(pm25Val);

    var pm10Cell = createEl('div', 'mng-metric-cell');
    pm10Cell.appendChild(createEl('span', 'mng-metric-label', 'PM10 (загвар)'));
    var pm10Val = createEl('span', 'mng-metric-value', '—');
    pm10Cell.appendChild(pm10Val);

    var timeCell = createEl('div', 'mng-metric-cell');
    timeCell.appendChild(createEl('span', 'mng-metric-label', 'Загварын цаг'));
    var timeVal = createEl('span', 'mng-metric-value', '—');
    timeVal.style.fontSize = '13px';
    timeCell.appendChild(timeVal);

    var sourceCell = createEl('div', 'mng-metric-cell');
    sourceCell.appendChild(createEl('span', 'mng-metric-label', 'Өгөгдлийн төрөл'));
    var sourceVal = createEl('span', 'mng-metric-value', 'Тооцоолсон');
    sourceVal.style.fontSize = '13px';
    sourceCell.appendChild(sourceVal);

    metricsGrid.appendChild(pm25Cell);
    metricsGrid.appendChild(pm10Cell);
    metricsGrid.appendChild(timeCell);
    metricsGrid.appendChild(sourceCell);
    inspector.appendChild(metricsGrid);

    var adviceText = createEl(
      'p',
      'mng-advice-text',
      'Газрын зураг дээрх аль нэг сум эсвэл дүүргийг дарж дэлгэрэнгүй мэдээлэл харна уу.'
    );
    inspector.appendChild(adviceText);

    var estimateNotice = createEl(
      'p',
      'mng-estimate-notice',
      'Анхаар: Open-Meteo Air Quality API (CAMS)-аас авсан загварчилсан тооцоолол (Estimated / Modelled) бөгөөд бодит хэмжилтийн станцын шууд заалт биш болно.'
    );
    inspector.appendChild(estimateNotice);

    // AI Q&A Integration Panel
    var aiBox = createEl('div', 'mng-ai-box');
    aiBox.appendChild(createEl('p', 'mng-ai-title', 'Сонгосон сумын агаарын чанараар AI-аас асуух'));
    var aiPrompts = createEl('div', 'mng-ai-prompts');
    var quickPrompts = [
      'Гадаа гүйх эсвэл алхахад аюулгүй юу?',
      'Амны хаалт зүүх шаардлагатай юу?',
      'Энэ сумын тоон үзүүлэлтийг тайлбарла',
    ];
    for (var q = 0; q < quickPrompts.length; q++) {
      var pBtn = createEl('button', 'mng-ai-prompt-btn', quickPrompts[q]);
      pBtn.type = 'button';
      pBtn.setAttribute('data-question', quickPrompts[q]);
      aiPrompts.appendChild(pBtn);
    }
    aiBox.appendChild(aiPrompts);

    var aiForm = createEl('form', 'mng-ai-form');
    var aiInput = createEl('input', 'mng-aqi-input');
    aiInput.type = 'text';
    aiInput.placeholder = 'Жишээ: Хүүхэд гадаа тоглож болох уу?';
    var aiSubmit = createEl('button', 'mng-aqi-btn mng-aqi-btn-primary', 'Асуух');
    aiSubmit.type = 'submit';
    aiForm.appendChild(aiInput);
    aiForm.appendChild(aiSubmit);
    aiBox.appendChild(aiForm);

    var aiAnswer = createEl('div', 'mng-ai-answer');
    aiBox.appendChild(aiAnswer);
    inspector.appendChild(aiBox);

    mainGrid.appendChild(mapCard);
    mainGrid.appendChild(inspector);
    shell.appendChild(mainGrid);
    rootEl.appendChild(shell);

    // Fix default Leaflet marker path just in case markers are rendered
    if (global.L.Icon && global.L.Icon.Default) {
      global.L.Icon.Default.mergeOptions({
        iconRetinaUrl: '/vendor/images/marker-icon-2x.png',
        iconUrl: '/vendor/images/marker-icon.png',
        shadowUrl: '/vendor/images/marker-shadow.png',
      });
    }

    var map = global.L.map(mapCanvas, {
      center: [46.8625, 103.8467],
      zoom: 5,
      minZoom: 4,
      maxZoom: 13,
      preferCanvas: true,
    });

    global.L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap &copy; CARTO · AQI: Open-Meteo',
    }).addTo(map);

    var state = {
      rootEl: rootEl,
      map: map,
      destroyed: false,
      loadingBatch: false,
      fetchToken: 0,
      provinces: [],
      soums: [],
      soumById: {},
      layersById: {},
      adm1Layer: null,
      adm2Layer: null,
      selectedProvince: 'ALL',
      selectedSoum: null,
      aqiById: readLocalAqiCache(),
      api: null,
    };

    ACTIVE_STATE = state;

    function showError(message) {
      errorMsg.textContent = message;
      errorBanner.classList.add('is-visible');
    }

    function hideError() {
      errorBanner.classList.remove('is-visible');
    }

    function computeLayerStyle(soum) {
      var reading = state.aqiById[soum.shapeID];
      var meta = getAqiStyleMeta(
        reading ? reading.usAqi : null,
        reading ? reading.available : false
      );
      var isSelected = state.selectedSoum && state.selectedSoum.shapeID === soum.shapeID;
      var inProvince =
        state.selectedProvince === 'ALL' || soum.provinceName === state.selectedProvince;

      return {
        color: isSelected ? '#F8FAFC' : 'rgba(226, 232, 240, 0.35)',
        weight: isSelected ? 2.4 : inProvince ? 0.9 : 0.4,
        opacity: inProvince ? 0.9 : 0.28,
        fillColor: meta.color,
        fillOpacity: inProvince ? (isSelected ? 0.78 : 0.56) : 0.14,
      };
    }

    function refreshAllPolygonStyles() {
      for (var i = 0; i < state.soums.length; i++) {
        var soum = state.soums[i];
        var layer = state.layersById[soum.shapeID];
        if (layer) {
          layer.setStyle(computeLayerStyle(soum));
          layer.setTooltipContent(buildTooltipElement(soum, state.aqiById[soum.shapeID] || null));
        }
      }
    }

    function renderInspector() {
      var s = state.selectedSoum;
      if (!s) return;

      var r = state.aqiById[s.shapeID] || null;
      var meta = getAqiStyleMeta(r ? r.usAqi : null, r ? r.available : false);

      inspKicker.textContent = s.provinceDisplay;
      inspTitle.textContent = s.shapeName;
      inspCoords.textContent =
        'Turf төв цэг: ' + s.lat.toFixed(4) + '°N, ' + s.lon.toFixed(4) + '°E';

      if (!r) {
        inspScoreVal.textContent = '…';
        inspScoreVal.style.color = '#94A3B8';
        inspScoreLabel.textContent = 'Ачаалж байна';
        inspScoreLabel.style.color = '#94A3B8';
        pm25Val.textContent = '…';
        pm10Val.textContent = '…';
        timeVal.textContent = 'Ачаалж байна';
        sourceVal.textContent = 'Тооцоолсон (Open-Meteo)';
        adviceText.textContent = 'Тухайн сумын агаарын чанарын загварчилсан өгөгдлийг татаж байна…';
      } else if (!r.available) {
        inspScoreVal.textContent = '—';
        inspScoreVal.style.color = meta.color;
        inspScoreLabel.textContent = 'Мэдээлэл байхгүй';
        inspScoreLabel.style.color = meta.color;
        pm25Val.textContent = 'Мэдээлэл байхгүй';
        pm10Val.textContent = 'Мэдээлэл байхгүй';
        timeVal.textContent = formatTimestamp(r.timestamp || r.fetchedAt);
        sourceVal.textContent = 'Open-Meteo (Загвар)';
        adviceText.textContent = meta.advice;
      } else {
        inspScoreVal.textContent = r.usAqi !== null ? String(r.usAqi) : '—';
        inspScoreVal.style.color = meta.color;
        inspScoreLabel.textContent = meta.label;
        inspScoreLabel.style.color = meta.color;
        pm25Val.textContent = r.pm25 !== null ? r.pm25 + ' мкг/м³' : 'Мэдээлэл байхгүй';
        pm10Val.textContent = r.pm10 !== null ? r.pm10 + ' мкг/м³' : 'Мэдээлэл байхгүй';
        timeVal.textContent = formatTimestamp(r.timestamp || r.fetchedAt);
        sourceVal.textContent = 'Open-Meteo (Загвар)';
        adviceText.textContent = meta.advice;
      }
    }

    function selectSoumById(shapeID, shouldFly) {
      var soum = state.soumById[shapeID];
      if (!soum) return;
      state.selectedSoum = soum;
      aiAnswer.classList.remove('is-visible');
      aiAnswer.textContent = '';

      refreshAllPolygonStyles();
      renderInspector();

      var layer = state.layersById[shapeID];
      if (layer) {
        layer.bringToFront();
        if (shouldFly) {
          map.fitBounds(layer.getBounds(), { padding: [38, 38], maxZoom: 10 });
        }
      }
    }

    function updateProgressUI(doneCount, totalCount) {
      var pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
      progressFill.style.width = pct + '%';

      var availableCount = 0;
      for (var i = 0; i < state.soums.length; i++) {
        var r = state.aqiById[state.soums[i].shapeID];
        if (r && r.available) availableCount++;
      }

      if (doneCount < totalCount) {
        statusText.textContent =
          'Сумдын агаарын чанар татаж байна: ' + doneCount + ' / ' + totalCount + ' (' + pct + '%)';
      } else {
        statusText.textContent =
          'Нийт ' +
          totalCount +
          ' сум/дүүрэг · Өгөгдөлтэй: ' +
          availableCount +
          ' · Загварчилсан тооцоолол (Open-Meteo)';
      }
    }

    function fetchAllSoumsAqi(forceRefresh) {
      if (state.soums.length === 0) return Promise.resolve();
      hideError();

      if (forceRefresh) {
        clearLocalAqiCache();
        state.aqiById = {};
        refreshAllPolygonStyles();
        renderInspector();
      }

      var token = ++state.fetchToken;
      state.loadingBatch = true;
      refreshBtn.disabled = true;

      // Prioritize selected soum + selected province / Ulaanbaatar first
      var orderedSoums = state.soums.slice().sort(function (a, b) {
        var scoreA =
          (state.selectedSoum && a.shapeID === state.selectedSoum.shapeID ? 3 : 0) +
          (a.provinceName === 'Ulaanbaatar' ? 2 : 0) +
          (state.selectedProvince !== 'ALL' && a.provinceName === state.selectedProvince ? 1 : 0);
        var scoreB =
          (state.selectedSoum && b.shapeID === state.selectedSoum.shapeID ? 3 : 0) +
          (b.provinceName === 'Ulaanbaatar' ? 2 : 0) +
          (state.selectedProvince !== 'ALL' && b.provinceName === state.selectedProvince ? 1 : 0);
        return scoreB - scoreA;
      });

      var missingSoums = [];
      for (var i = 0; i < orderedSoums.length; i++) {
        if (!state.aqiById[orderedSoums[i].shapeID]) {
          missingSoums.push(orderedSoums[i]);
        }
      }

      var totalCount = state.soums.length;
      var completedCount = totalCount - missingSoums.length;
      updateProgressUI(completedCount, totalCount);

      if (missingSoums.length === 0) {
        state.loadingBatch = false;
        refreshBtn.disabled = false;
        refreshAllPolygonStyles();
        renderInspector();
        return Promise.resolve();
      }

      var batches = [];
      for (var start = 0; start < missingSoums.length; start += BATCH_SIZE) {
        batches.push(missingSoums.slice(start, start + BATCH_SIZE));
      }

      var nextBatchIdx = 0;
      var hadBatchError = false;

      function sendBatchWithRetry(batch, attempt) {
        var payload = {
          points: batch.map(function (s) {
            return { id: s.shapeID, lat: s.lat, lon: s.lon };
          }),
        };

        return fetch(API_AQI_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).then(function (res) {
          if (res.status === 429 && attempt < 2) {
            var retryHeader = Number(res.headers.get('retry-after') || '4');
            var waitMs = Math.min(8000, Math.max(1500, retryHeader * 1000));
            return new Promise(function (resolve) {
              setTimeout(resolve, waitMs);
            }).then(function () {
              return sendBatchWithRetry(batch, attempt + 1);
            });
          }

          return res.json().then(function (json) {
            if (!res.ok || !json || !json.ok || !Array.isArray(json.results)) {
              throw new Error((json && json.error) || 'AQI багц татахад алдаа гарлаа.');
            }
            return json.results;
          });
        });
      }

      function worker() {
        if (state.destroyed || token !== state.fetchToken) {
          return Promise.resolve();
        }
        if (nextBatchIdx >= batches.length) {
          return Promise.resolve();
        }
        var currentBatch = batches[nextBatchIdx++];

        return sendBatchWithRetry(currentBatch, 0)
          .then(function (results) {
            if (state.destroyed || token !== state.fetchToken) return;
            for (var r = 0; r < results.length; r++) {
              var item = results[r];
              state.aqiById[item.id] = item;
              completedCount++;

              var soum = state.soumById[item.id];
              var layer = state.layersById[item.id];
              if (soum && layer) {
                layer.setStyle(computeLayerStyle(soum));
                layer.setTooltipContent(buildTooltipElement(soum, item));
              }
            }
            if (state.selectedSoum) {
              renderInspector();
            }
            updateProgressUI(Math.min(completedCount, totalCount), totalCount);
            return worker();
          })
          .catch(function (err) {
            hadBatchError = true;
            if (!state.destroyed && token === state.fetchToken) {
              showError(err.message || 'Сүлжээний алдаа гарлаа.');
            }
            return worker();
          });
      }

      var workers = [];
      var count = Math.min(MAX_CONCURRENCY, batches.length);
      for (var w = 0; w < count; w++) {
        workers.push(worker());
      }

      return Promise.all(workers).then(function () {
        if (state.destroyed || token !== state.fetchToken) return;
        state.loadingBatch = false;
        refreshBtn.disabled = false;
        writeLocalAqiCache(state.aqiById);
        if (!hadBatchError) {
          updateProgressUI(totalCount, totalCount);
        }
      });
    }

    function renderSearchDropdown(queryText) {
      var q = (queryText || '').trim().toLowerCase();
      searchDropdown.textContent = '';

      var pool = state.soums.filter(function (s) {
        var matchesProv =
          state.selectedProvince === 'ALL' || s.provinceName === state.selectedProvince;
        var matchesQuery = !q || s.searchKey.indexOf(q) !== -1;
        return matchesProv && matchesQuery;
      });

      var sliced = pool.slice(0, 40);
      if (sliced.length === 0) {
        searchDropdown.appendChild(createEl('div', 'mng-search-item', 'Тохирох сум олдсонгүй'));
        searchDropdown.classList.add('is-open');
        return;
      }

      for (var i = 0; i < sliced.length; i++) {
        (function (soum) {
          var btn = createEl('button', 'mng-search-item');
          btn.type = 'button';
          btn.appendChild(createEl('span', '', soum.shapeName));
          var r = state.aqiById[soum.shapeID];
          var sub =
            soum.provinceDisplay +
            (r && r.available && r.usAqi !== null ? ' · AQI ' + r.usAqi : '');
          btn.appendChild(createEl('span', 'mng-search-item-sub', sub));
          btn.addEventListener('click', function () {
            searchInput.value = soum.shapeName;
            searchDropdown.classList.remove('is-open');
            selectSoumById(soum.shapeID, true);
          });
          searchDropdown.appendChild(btn);
        })(sliced[i]);
      }

      searchDropdown.classList.add('is-open');
    }

    // Event Bindings
    provinceSelect.addEventListener('change', function () {
      state.selectedProvince = provinceSelect.value;
      refreshAllPolygonStyles();

      if (state.selectedProvince === 'ALL') {
        if (state.adm1Layer) {
          map.fitBounds(state.adm1Layer.getBounds(), { padding: [18, 18] });
        }
      } else {
        var matching = state.soums.filter(function (s) {
          return s.provinceName === state.selectedProvince;
        });
        if (matching.length > 0) {
          var group = global.L.featureGroup(
            matching
              .map(function (s) {
                return state.layersById[s.shapeID];
              })
              .filter(Boolean)
          );
          if (group.getLayers().length > 0) {
            map.fitBounds(group.getBounds(), { padding: [24, 24] });
          }
          selectSoumById(matching[0].shapeID, false);
        }
      }
    });

    searchInput.addEventListener('focus', function () {
      if (state.soums.length > 0) renderSearchDropdown(searchInput.value);
    });

    searchInput.addEventListener('input', function () {
      if (state.soums.length > 0) renderSearchDropdown(searchInput.value);
    });

    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var firstBtn = searchDropdown.querySelector('button.mng-search-item');
        if (firstBtn) firstBtn.click();
      } else if (e.key === 'Escape') {
        searchDropdown.classList.remove('is-open');
      }
    });

    function onDocClick(e) {
      if (!searchField.contains(e.target)) {
        searchDropdown.classList.remove('is-open');
      }
    }
    document.addEventListener('click', onDocClick);

    resetViewBtn.addEventListener('click', function () {
      provinceSelect.value = 'ALL';
      state.selectedProvince = 'ALL';
      searchInput.value = '';
      refreshAllPolygonStyles();
      if (state.adm1Layer) {
        map.fitBounds(state.adm1Layer.getBounds(), { padding: [18, 18] });
      }
    });

    refreshBtn.addEventListener('click', function () {
      fetchAllSoumsAqi(true);
    });

    retryBtn.addEventListener('click', function () {
      fetchAllSoumsAqi(false);
    });

    function runAiQuestion(qText) {
      aiInput.value = qText;
      aiSubmit.disabled = true;
      aiAnswer.textContent = 'Gemini AI сонгосон сумын өгөгдлийг шинжилж байна…';
      aiAnswer.classList.add('is-visible');

      askSelectedSoumAI(qText)
        .then(function (resp) {
          if (state.destroyed) return;
          aiAnswer.textContent = resp.answer;
        })
        .catch(function (err) {
          if (state.destroyed) return;
          aiAnswer.textContent = err.message || 'AI хариу авахад алдаа гарлаа.';
        })
        .finally(function () {
          if (!state.destroyed) aiSubmit.disabled = false;
        });
    }

    aiPrompts.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-question]');
      if (!btn) return;
      runAiQuestion(btn.getAttribute('data-question') || '');
    });

    aiForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!aiInput.value.trim()) return;
      runAiQuestion(aiInput.value.trim());
    });

    // Load Boundaries & Initialize Polygons
    loadBoundaryDataOnce()
      .then(function (data) {
        if (state.destroyed) return;

        state.provinces = data.provinces;
        state.soums = data.soums;

        for (var p = 0; p < data.provinces.length; p++) {
          var prov = data.provinces[p];
          var opt = createEl('option', '', prov.displayName);
          opt.value = prov.shapeName;
          provinceSelect.appendChild(opt);
        }

        for (var i = 0; i < data.soums.length; i++) {
          state.soumById[data.soums[i].shapeID] = data.soums[i];
        }

        // Province outer boundaries (non-interactive backdrop)
        state.adm1Layer = global.L.geoJSON(data.adm1, {
          interactive: false,
          style: {
            color: 'rgba(148, 163, 184, 0.45)',
            weight: 1.4,
            fill: false,
          },
        }).addTo(map);

        // Soums / Districts interactive layer
        state.adm2Layer = global.L.geoJSON(
          data.soums.map(function (s) {
            return s.feature;
          }),
          {
            style: function (feat) {
              var sId = feat && feat.properties && feat.properties.shapeID;
              var soum = state.soumById[sId];
              return soum
                ? computeLayerStyle(soum)
                : { color: '#475569', weight: 0.7, fillColor: '#64748B', fillOpacity: 0.3 };
            },
            onEachFeature: function (feat, layer) {
              var sId = feat && feat.properties && feat.properties.shapeID;
              var soum = state.soumById[sId];
              if (!soum) return;

              state.layersById[sId] = layer;
              layer.bindTooltip(buildTooltipElement(soum, state.aqiById[sId] || null), {
                sticky: true,
                direction: 'top',
                className: 'mng-soum-tooltip',
              });

              layer.on('mouseover', function () {
                layer.setStyle({
                  weight: 2.2,
                  color: '#38BDF8',
                  fillOpacity: 0.78,
                });
                layer.bringToFront();
              });

              layer.on('mouseout', function () {
                layer.setStyle(computeLayerStyle(soum));
              });

              layer.on('click', function () {
                selectSoumById(sId, false);
              });
            },
          }
        ).addTo(map);

        map.fitBounds(state.adm1Layer.getBounds(), { padding: [18, 18] });
        mapLoader.classList.add('is-hidden');

        // Default selection: Ulaanbaatar Su'xbaatar or first available soum
        var defaultSoum =
          state.soums.find(function (s) {
            return s.provinceName === 'Ulaanbaatar' && /su/i.test(s.shapeName);
          }) || state.soums[0];

        if (defaultSoum) {
          selectSoumById(defaultSoum.shapeID, false);
        }

        fetchAllSoumsAqi(false);
      })
      .catch(function (err) {
        if (state.destroyed) return;
        mapLoaderText.textContent = err.message || 'Газрын зургийн өгөгдөл ачаалж чадсангүй.';
        showError(err.message || 'Газрын зургийн өгөгдөл ачаалж чадсангүй.');
      });

    state.cleanup = function () {
      state.destroyed = true;
      state.fetchToken++;
      document.removeEventListener('click', onDocClick);
      try {
        map.remove();
      } catch {
        // Ignore cleanup errors
      }
      rootEl.textContent = '';
    };

    state.api = {
      refresh: function () {
        return fetchAllSoumsAqi(true);
      },
      focusSoum: function (shapeID) {
        selectSoumById(shapeID, true);
      },
      getSelectedSoumAqiContext: function () {
        return buildSelectedContextObject(state);
      },
      askSelectedSoumAI: askSelectedSoumAI,
      unmount: unmount,
    };

    return state.api;
  }

  function unmount() {
    if (!ACTIVE_STATE) return;
    ACTIVE_STATE.cleanup();
    ACTIVE_STATE = null;
  }

  global.getSelectedSoumAqiContext = function () {
    return buildSelectedContextObject(ACTIVE_STATE);
  };

  global.askSelectedSoumAI = askSelectedSoumAI;

  global.AraapMongoliaAqi = {
    mount: mount,
    unmount: unmount,
    getSelectedSoumAqiContext: global.getSelectedSoumAqiContext,
    askSelectedSoumAI: askSelectedSoumAI,
  };
})(window);
