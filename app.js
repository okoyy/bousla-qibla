/*
 * بوصلة القبلة (bousla-qibla) — منطق الواجهة، الشمال الحقيقي، ومواقيت الصلاة
 * Copyright (c) 2026 okoyy — MIT License
 */

import {
  applyMagneticDeclination,
  cardinalArabic,
  computeDistanceKm,
  computeQiblaBearing,
  estimateMagneticDeclination,
  normalizeAngle,
  shortestAngleDelta,
} from "./qibla-math.js";
import {
  computePrayerTimes,
  formatCountdown,
  getNextPrayer,
} from "./prayer-times.js";

const ALIGN_TOLERANCE_DEG = 3;
const SVG_NS = "http://www.w3.org/2000/svg";
const THEME_STORAGE_KEY = "bousla-qibla-theme";
const METHOD_STORAGE_KEY = "bousla-qibla-method";
const MADHHAB_STORAGE_KEY = "bousla-qibla-madhhab";
const HIGH_LAT_STORAGE_KEY = "bousla-qibla-highlat";

const state = {
  mode: "qibla", // "qibla" | "north"
  lat: 36.7538,
  lng: 3.0588,
  cityLabel: "الجزائر العاصمة",
  timeZone: "Africa/Algiers",
  tzOffsetOverride: null, // رقم مثل +1 أو -5 عند اختيار UTC يدوياً
  declination: 0,
  method: localStorage.getItem(METHOD_STORAGE_KEY) || "algeria",
  madhhab: localStorage.getItem(MADHHAB_STORAGE_KEY) || "standard",
  highLatitude: localStorage.getItem(HIGH_LAT_STORAGE_KEY) || "angle_based",
  qiblaBearing: 0,
  distanceKm: 0,
  heading: 0, // اتجاه الجهاز بالنسبة للشمال الحقيقي
  dialRotation: 0,
  sensorActive: false,
  wasAligned: false,
  prayerHours: null,
  countdownTimer: null,
};

const dom = {
  modeQiblaBtn: document.getElementById("mode-qibla-btn"),
  modeNorthBtn: document.getElementById("mode-north-btn"),
  dialWrapper: document.getElementById("dial-wrapper"),
  dialRotor: document.getElementById("dial-rotor"),
  dialTicks: document.getElementById("dial-ticks"),
  dialCardinals: document.getElementById("dial-cardinals"),
  qiblaMarker: document.getElementById("qibla-marker-group"),
  alignmentBanner: document.getElementById("alignment-banner"),
  alignmentText: document.getElementById("alignment-text"),
  primaryMetricLabel: document.getElementById("primary-metric-label"),
  qiblaAngleValue: document.getElementById("qibla-angle-value"),
  headingAngleValue: document.getElementById("heading-angle-value"),
  distanceValue: document.getElementById("distance-value"),
  qiblaCardinalLabel: document.getElementById("qibla-cardinal-label"),
  currentCityLabel: document.getElementById("current-city-label"),
  headingSlider: document.getElementById("heading-slider"),
  sliderReadout: document.getElementById("slider-readout"),
  cityPreset: document.getElementById("city-preset"),
  latInput: document.getElementById("lat-input"),
  lngInput: document.getElementById("lng-input"),
  tzSelect: document.getElementById("tz-select"),
  declinationInput: document.getElementById("declination-input"),
  declinationAutoBtn: document.getElementById("declination-auto-btn"),
  locateBtn: document.getElementById("locate-btn"),
  sensorBtn: document.getElementById("sensor-btn"),
  statusFeedback: document.getElementById("status-feedback"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  themeIconMoon: document.getElementById("theme-icon-moon"),
  themeIconSun: document.getElementById("theme-icon-sun"),
  prayerTzLabel: document.getElementById("prayer-tz-label"),
  hijriDateLabel: document.getElementById("hijri-date-label"),
  gregorianDateLabel: document.getElementById("gregorian-date-label"),
  nextPrayerName: document.getElementById("next-prayer-name"),
  nextPrayerCountdown: document.getElementById("next-prayer-countdown"),
  methodSelect: document.getElementById("method-select"),
  madhhabSelect: document.getElementById("madhhab-select"),
  highLatSelect: document.getElementById("high-lat-select"),
  highLatNote: document.getElementById("high-lat-note"),
  prayerCards: Array.from(document.querySelectorAll(".prayer-card")),
  prayerTimeEls: {
    fajr: document.getElementById("time-fajr"),
    sunrise: document.getElementById("time-sunrise"),
    dhuhr: document.getElementById("time-dhuhr"),
    asr: document.getElementById("time-asr"),
    maghrib: document.getElementById("time-maghrib"),
    isha: document.getElementById("time-isha"),
  },
};

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, String(value)));
  return el;
}

/**
 * رسم تدريجات البوصلة (72 تدريجة كل 5°) والجهات الأصلية بالعربية.
 */
function buildDialGraphics() {
  const cx = 160;
  const cy = 160;

  for (let deg = 0; deg < 360; deg += 5) {
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 30 === 0;
    const rad = ((deg - 90) * Math.PI) / 180;
    const outerR = 144;
    const innerR = isCardinal ? 127 : isMajor ? 131 : 138;

    const line = createSvgElement("line", {
      x1: (cx + Math.cos(rad) * innerR).toFixed(2),
      y1: (cy + Math.sin(rad) * innerR).toFixed(2),
      x2: (cx + Math.cos(rad) * outerR).toFixed(2),
      y2: (cy + Math.sin(rad) * outerR).toFixed(2),
      stroke: isCardinal ? "var(--emerald)" : isMajor ? "var(--tick-major)" : "var(--tick-minor)",
      "stroke-width": isCardinal ? 2.6 : isMajor ? 1.8 : 1,
      "stroke-linecap": "round",
    });
    dom.dialTicks.appendChild(line);

    if (isMajor && !isCardinal) {
      const labelR = 117;
      const text = createSvgElement("text", {
        x: (cx + Math.cos(rad) * labelR).toFixed(2),
        y: (cy + Math.sin(rad) * labelR + 3.5).toFixed(2),
        "text-anchor": "middle",
        fill: "var(--text-muted)",
        "font-size": "10",
        "font-family": "IBM Plex Mono, monospace",
      });
      text.textContent = String(deg);
      dom.dialTicks.appendChild(text);
    }
  }

  const cardinals = [
    { deg: 0, label: "ش", accent: true },
    { deg: 90, label: "ق", accent: false },
    { deg: 180, label: "ج", accent: false },
    { deg: 270, label: "غ", accent: false },
  ];

  cardinals.forEach(({ deg, label, accent }) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    const labelR = 112;
    const text = createSvgElement("text", {
      x: (cx + Math.cos(rad) * labelR).toFixed(2),
      y: (cy + Math.sin(rad) * labelR + 6).toFixed(2),
      "text-anchor": "middle",
      fill: accent ? "var(--emerald)" : "var(--text)",
      "font-size": accent ? "18" : "15",
      "font-weight": "700",
      "font-family": "Tajawal, system-ui, sans-serif",
    });
    text.textContent = label;
    dom.dialCardinals.appendChild(text);
  });
}

function setSensorButtonLabel(label) {
  const icon = dom.sensorBtn.querySelector("svg");
  dom.sensorBtn.textContent = "";
  if (icon) dom.sensorBtn.appendChild(icon);
  dom.sensorBtn.appendChild(document.createTextNode(` ${label}`));
}

function setFeedback(message, kind = "") {
  dom.statusFeedback.textContent = message;
  dom.statusFeedback.className = "feedback-line" + (kind ? ` is-${kind}` : "");
}

function formatDistance(km) {
  if (km < 1) {
    return `${Math.round(km * 1000)}<span class="metric-unit">م</span>`;
  }
  return `${Math.round(km).toLocaleString("en-US")}<span class="metric-unit">كم</span>`;
}

function formatDeclination(deg) {
  const sign = deg > 0 ? "+" : "";
  return `${sign}${deg.toFixed(1)}°`;
}

function formatUtcLabel(offsetHours) {
  const sign = offsetHours >= 0 ? "+" : "-";
  const abs = Math.abs(offsetHours);
  const hh = Math.floor(abs);
  const mm = Math.round((abs - hh) * 60);
  return mm === 0 ? `UTC${sign}${hh}` : `UTC${sign}${hh}:${String(mm).padStart(2, "0")}`;
}

function updateModeUI() {
  const isNorth = state.mode === "north";
  dom.modeQiblaBtn.classList.toggle("is-active", !isNorth);
  dom.modeQiblaBtn.setAttribute("aria-selected", String(!isNorth));
  dom.modeNorthBtn.classList.toggle("is-active", isNorth);
  dom.modeNorthBtn.setAttribute("aria-selected", String(isNorth));
  dom.dialWrapper.classList.toggle("is-true-north", isNorth);

  if (isNorth) {
    dom.primaryMetricLabel.textContent = "الانحراف المغناطيسي";
    dom.qiblaAngleValue.textContent = formatDeclination(state.declination);
    dom.qiblaCardinalLabel.textContent = `الاتجاه الحالي: ${cardinalArabic(state.heading)}`;
  } else {
    dom.primaryMetricLabel.textContent = "زاوية القبلة";
    dom.qiblaAngleValue.textContent = `${Math.round(state.qiblaBearing)}°`;
    dom.qiblaCardinalLabel.textContent = cardinalArabic(state.qiblaBearing);
  }

  state.wasAligned = false;
  updateHeadingUI(state.heading);
}

function updateDatesUI() {
  const now = new Date();
  const dateObj =
    state.tzOffsetOverride !== null
      ? new Date(now.getTime() + state.tzOffsetOverride * 3600000)
      : now;
  const tzOpt = state.tzOffsetOverride !== null ? "UTC" : state.timeZone;

  try {
    dom.gregorianDateLabel.textContent = new Intl.DateTimeFormat("ar", {
      timeZone: tzOpt,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dateObj);
  } catch {
    dom.gregorianDateLabel.textContent = now.toLocaleDateString("ar");
  }

  try {
    dom.hijriDateLabel.textContent = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
      timeZone: tzOpt,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dateObj);
  } catch {
    try {
      dom.hijriDateLabel.textContent = new Intl.DateTimeFormat("ar-u-ca-islamic", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(dateObj);
    } catch {
      dom.hijriDateLabel.textContent = "التقويم الهجري";
    }
  }
}

function updatePrayerTimesUI() {
  const result = computePrayerTimes({
    lat: state.lat,
    lng: state.lng,
    date: new Date(),
    timeZone: state.timeZone,
    tzOffsetHours: state.tzOffsetOverride,
    method: state.method,
    madhhab: state.madhhab,
    highLatitude: state.highLatitude,
  });

  state.prayerHours = result.hours;
  const utcTag = formatUtcLabel(result.tzOffset);
  dom.prayerTzLabel.textContent =
    state.tzOffsetOverride !== null ? `${utcTag} (يدوي)` : `${state.timeZone} (${utcTag})`;

  Object.entries(result.formatted).forEach(([key, val]) => {
    if (dom.prayerTimeEls[key]) dom.prayerTimeEls[key].textContent = val;
  });

  if (result.highLatApplied) {
    dom.highLatNote.textContent =
      "تم تطبيق قاعدة خطوط العرض العليا تلقائياً لتقدير وقت الفجر/العشاء في هذا التاريخ.";
    dom.highLatNote.className = "feedback-line is-success";
  } else {
    dom.highLatNote.textContent = "";
    dom.highLatNote.className = "feedback-line";
  }

  updateDatesUI();
  updateCountdownUI();
}

function updateCountdownUI() {
  if (!state.prayerHours) return;
  const next = getNextPrayer(state.prayerHours, new Date(), state.timeZone, state.tzOffsetOverride);
  const tomorrowTag = next.isTomorrow ? " (غداً)" : "";
  dom.nextPrayerName.textContent = `${next.label}${tomorrowTag} • ${next.timeFormatted}`;
  dom.nextPrayerCountdown.textContent = formatCountdown(next.remainingSeconds);

  dom.prayerCards.forEach((card) => {
    card.classList.toggle("is-next", card.dataset.prayer === next.key);
  });
}

function updateLocationMetrics() {
  state.qiblaBearing = computeQiblaBearing(state.lat, state.lng);
  state.distanceKm = computeDistanceKm(state.lat, state.lng);

  dom.qiblaMarker.setAttribute("transform", `rotate(${state.qiblaBearing.toFixed(2)} 160 160)`);
  dom.distanceValue.innerHTML = formatDistance(state.distanceKm);
  dom.currentCityLabel.textContent = `${state.cityLabel} • ${state.lat.toFixed(2)}°, ${state.lng.toFixed(2)}°`;

  updateModeUI();
  updatePrayerTimesUI();
}

/**
 * تحديث دوران القرص باستخدام أقصر فرق زاوي لمنع الالتفاف المفاجئ بين 359° و 0°.
 */
function updateHeadingUI(newHeading) {
  const normalized = normalizeAngle(newHeading);
  state.heading = normalized;

  const targetRotation = -normalized;
  const delta = shortestAngleDelta(normalizeAngle(state.dialRotation), normalizeAngle(targetRotation));
  state.dialRotation += delta;

  dom.dialRotor.style.transform = `rotate(${state.dialRotation.toFixed(2)}deg)`;
  dom.headingAngleValue.textContent = `${Math.round(normalized)}°`;
  dom.sliderReadout.textContent = `${Math.round(normalized)}°`;
  dom.headingSlider.value = String(Math.round(normalized));

  const targetAngle = state.mode === "north" ? 0 : state.qiblaBearing;
  const turnNeeded = shortestAngleDelta(normalized, targetAngle);
  const absTurn = Math.abs(turnNeeded);
  const isAligned =
    absTurn <= ALIGN_TOLERANCE_DEG || (state.mode === "qibla" && state.distanceKm < 0.05);

  dom.alignmentBanner.classList.toggle("is-aligned", isAligned);
  dom.dialWrapper.classList.toggle("is-aligned", isAligned);

  if (state.mode === "north") {
    dom.qiblaCardinalLabel.textContent = `الاتجاه الحالي: ${cardinalArabic(normalized)}`;
    if (isAligned) {
      dom.alignmentText.textContent = "متجه نحو الشمال الحقيقي الآن ✓";
      if (!state.wasAligned && typeof navigator.vibrate === "function" && state.sensorActive) {
        navigator.vibrate(40);
      }
    } else if (turnNeeded > 0) {
      dom.alignmentText.textContent = `أدر ${Math.round(absTurn)}° إلى اليمين نحو الشمال`;
    } else {
      dom.alignmentText.textContent = `أدر ${Math.round(absTurn)}° إلى اليسار نحو الشمال`;
    }
  } else {
    if (state.distanceKm < 0.05) {
      dom.alignmentText.textContent = "أنت في محيط الكعبة المشرفة";
    } else if (isAligned) {
      dom.alignmentText.textContent = "أنت باتجاه القبلة الآن ✓";
      if (!state.wasAligned && typeof navigator.vibrate === "function" && state.sensorActive) {
        navigator.vibrate(40);
      }
    } else if (turnNeeded > 0) {
      dom.alignmentText.textContent = `أدر ${Math.round(absTurn)}° إلى اليمين`;
    } else {
      dom.alignmentText.textContent = `أدر ${Math.round(absTurn)}° إلى اليسار`;
    }
  }

  state.wasAligned = isAligned;
}

function setAutoDeclination() {
  const est = estimateMagneticDeclination(state.lat, state.lng);
  state.declination = est;
  dom.declinationInput.value = est.toFixed(1);
  if (state.mode === "north") {
    dom.qiblaAngleValue.textContent = formatDeclination(state.declination);
  }
}

function applyCoordinates(lat, lng, label, timeZone = null, resetTzOverride = true) {
  state.lat = lat;
  state.lng = lng;
  state.cityLabel = label;
  state.timeZone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (resetTzOverride) {
    state.tzOffsetOverride = null;
    if (dom.tzSelect) dom.tzSelect.value = "auto";
  }
  dom.latInput.value = lat.toFixed(4);
  dom.lngInput.value = lng.toFixed(4);
  setAutoDeclination();
  updateLocationMetrics();
}

function handleOrientation(event) {
  let magneticHeading = null;
  if (typeof event.webkitCompassHeading === "number" && !Number.isNaN(event.webkitCompassHeading)) {
    magneticHeading = event.webkitCompassHeading;
  } else if (typeof event.alpha === "number" && !Number.isNaN(event.alpha)) {
    magneticHeading = normalizeAngle(360 - event.alpha);
  }

  if (magneticHeading !== null) {
    const trueHeading = applyMagneticDeclination(magneticHeading, state.declination);
    updateHeadingUI(trueHeading);
  }
}

async function toggleCompassSensor() {
  if (state.sensorActive) {
    window.removeEventListener("deviceorientationabsolute", handleOrientation);
    window.removeEventListener("deviceorientation", handleOrientation);
    state.sensorActive = false;
    dom.sensorBtn.classList.remove("is-active");
    setSensorButtonLabel("تفعيل حساس البوصلة");
    setFeedback("تم إيقاف حساس البوصلة. يمكنك التحريك يدوياً.");
    return;
  }

  if (!("DeviceOrientationEvent" in window)) {
    setFeedback("متصفحك لا يدعم حساس البوصلة. استخدم شريط التدوير اليدوي بالأسفل.", "error");
    return;
  }

  try {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const response = await DeviceOrientationEvent.requestPermission();
      if (response !== "granted") {
        setFeedback("تم رفض إذن الوصول إلى حساس الحركة.", "error");
        return;
      }
    }

    const eventName = "ondeviceorientationabsolute" in window
      ? "deviceorientationabsolute"
      : "deviceorientation";
    window.addEventListener(eventName, handleOrientation, true);
    state.sensorActive = true;
    dom.sensorBtn.classList.add("is-active");
    setSensorButtonLabel("إيقاف حساس البوصلة");
    setFeedback(
      `حساس البوصلة يعمل الآن مع تصحيح انحراف مغناطيسي ${formatDeclination(state.declination)}.`,
      "success"
    );
  } catch {
    setFeedback("تعذّر تفعيل حساس البوصلة على هذا الجهاز.", "error");
  }
}

function requestGeolocation() {
  if (!("geolocation" in navigator)) {
    setFeedback("متصفحك لا يدعم تحديد الموقع الجغرافي.", "error");
    return;
  }

  dom.locateBtn.disabled = true;
  setFeedback("جارٍ جلب موقعك الحالي...");

  navigator.geolocation.getCurrentPosition(
    (position) => {
      dom.locateBtn.disabled = false;
      const { latitude, longitude } = position.coords;
      applyCoordinates(
        latitude,
        longitude,
        "موقعك الحالي",
        Intl.DateTimeFormat().resolvedOptions().timeZone
      );
      setFeedback("تم تحديث القبلة والشمال الحقيقي ومواقيت الصلاة حسب موقعك.", "success");
    },
    (error) => {
      dom.locateBtn.disabled = false;
      if (error.code === error.PERMISSION_DENIED) {
        setFeedback("تم رفض إذن الموقع. اختر مدينتك من القائمة أو أدخل الإحداثيات.", "error");
      } else {
        setFeedback("تعذّر تحديد الموقع حالياً. تأكد من تفعيل GPS.", "error");
      }
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  dom.themeIconMoon.hidden = isDark;
  dom.themeIconSun.hidden = !isDark;
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark" || saved === "light") {
    applyTheme(saved);
    return;
  }
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light");
}

function bindEvents() {
  dom.themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_STORAGE_KEY, next);
    applyTheme(next);
  });

  dom.modeQiblaBtn.addEventListener("click", () => {
    state.mode = "qibla";
    updateModeUI();
  });

  dom.modeNorthBtn.addEventListener("click", () => {
    state.mode = "north";
    updateModeUI();
  });

  dom.headingSlider.addEventListener("input", (event) => {
    dom.dialRotor.classList.add("is-dragging");
    updateHeadingUI(Number(event.target.value));
  });

  dom.headingSlider.addEventListener("change", () => {
    dom.dialRotor.classList.remove("is-dragging");
  });

  dom.cityPreset.addEventListener("change", (event) => {
    const [latStr, lngStr, name, tz] = event.target.value.split(",");
    applyCoordinates(Number(latStr), Number(lngStr), name, tz, true);
    setFeedback(`تم تحديث الموقع والمواقيت إلى ${name}.`, "success");
  });

  const handleManualCoords = () => {
    const lat = Number(dom.latInput.value);
    const lng = Number(dom.lngInput.value);
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setFeedback("أدخل إحداثيات صالحة: العرض بين -90 و90، والطول بين -180 و180.", "error");
      return;
    }
    applyCoordinates(
      lat,
      lng,
      "إحداثيات مخصصة",
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      false
    );
    setFeedback("تم حساب القبلة والمواقيت للإحداثيات المدخلة.", "success");
  };

  dom.latInput.addEventListener("change", handleManualCoords);
  dom.lngInput.addEventListener("change", handleManualCoords);

  if (dom.tzSelect) {
    dom.tzSelect.addEventListener("change", () => {
      const v = dom.tzSelect.value;
      state.tzOffsetOverride = v === "auto" ? null : Number(v);
      updatePrayerTimesUI();
      setFeedback(
        state.tzOffsetOverride === null
          ? "تمت العودة إلى المنطقة الزمنية التلقائية."
          : `تم ضبط فرق التوقيت يدوياً على ${formatUtcLabel(state.tzOffsetOverride)}.`,
        "success"
      );
    });
  }

  dom.declinationInput.addEventListener("change", () => {
    const val = Number(dom.declinationInput.value);
    if (Number.isNaN(val) || val < -45 || val > 45) {
      setFeedback("أدخل زاوية انحراف بين -45° و +45°.", "error");
      return;
    }
    state.declination = val;
    if (state.mode === "north") {
      dom.qiblaAngleValue.textContent = formatDeclination(state.declination);
    }
    setFeedback(`تم ضبط الانحراف المغناطيسي على ${formatDeclination(val)}.`, "success");
  });

  dom.declinationAutoBtn.addEventListener("click", () => {
    setAutoDeclination();
    setFeedback(`تم حساب تقدير الانحراف المغناطيسي التقريبي: ${formatDeclination(state.declination)}.`, "success");
  });

  dom.methodSelect.value = state.method;
  dom.madhhabSelect.value = state.madhhab;
  if (dom.highLatSelect) dom.highLatSelect.value = state.highLatitude;

  dom.methodSelect.addEventListener("change", () => {
    state.method = dom.methodSelect.value;
    localStorage.setItem(METHOD_STORAGE_KEY, state.method);
    updatePrayerTimesUI();
  });

  dom.madhhabSelect.addEventListener("change", () => {
    state.madhhab = dom.madhhabSelect.value;
    localStorage.setItem(MADHHAB_STORAGE_KEY, state.madhhab);
    updatePrayerTimesUI();
  });

  if (dom.highLatSelect) {
    dom.highLatSelect.addEventListener("change", () => {
      state.highLatitude = dom.highLatSelect.value;
      localStorage.setItem(HIGH_LAT_STORAGE_KEY, state.highLatitude);
      updatePrayerTimesUI();
    });
  }

  dom.locateBtn.addEventListener("click", requestGeolocation);
  dom.sensorBtn.addEventListener("click", toggleCompassSensor);
}

initTheme();
buildDialGraphics();
bindEvents();
setAutoDeclination();
updateLocationMetrics();

state.countdownTimer = window.setInterval(updateCountdownUI, 1000);
