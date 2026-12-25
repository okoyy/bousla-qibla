/*
 * بوصلة القبلة (bousla-qibla) — منطق الواجهة والحساسات
 * Copyright (c) 2026 okoyy — MIT License
 */

import {
  cardinalArabic,
  computeDistanceKm,
  computeQiblaBearing,
  normalizeAngle,
  shortestAngleDelta,
} from "./qibla-math.js";

const ALIGN_TOLERANCE_DEG = 3;
const SVG_NS = "http://www.w3.org/2000/svg";
const THEME_STORAGE_KEY = "bousla-qibla-theme";

const state = {
  lat: 36.7538,
  lng: 3.0588,
  cityLabel: "الجزائر العاصمة",
  qiblaBearing: 0,
  distanceKm: 0,
  heading: 0,
  dialRotation: 0,
  sensorActive: false,
  wasAligned: false,
};

const dom = {
  dialWrapper: document.getElementById("dial-wrapper"),
  dialRotor: document.getElementById("dial-rotor"),
  dialTicks: document.getElementById("dial-ticks"),
  dialCardinals: document.getElementById("dial-cardinals"),
  qiblaMarker: document.getElementById("qibla-marker-group"),
  alignmentBanner: document.getElementById("alignment-banner"),
  alignmentText: document.getElementById("alignment-text"),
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
  locateBtn: document.getElementById("locate-btn"),
  sensorBtn: document.getElementById("sensor-btn"),
  statusFeedback: document.getElementById("status-feedback"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  themeIconMoon: document.getElementById("theme-icon-moon"),
  themeIconSun: document.getElementById("theme-icon-sun"),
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

function updateLocationMetrics() {
  state.qiblaBearing = computeQiblaBearing(state.lat, state.lng);
  state.distanceKm = computeDistanceKm(state.lat, state.lng);

  dom.qiblaMarker.setAttribute("transform", `rotate(${state.qiblaBearing.toFixed(2)} 160 160)`);
  dom.qiblaAngleValue.textContent = `${Math.round(state.qiblaBearing)}°`;
  dom.distanceValue.innerHTML = formatDistance(state.distanceKm);
  dom.qiblaCardinalLabel.textContent = cardinalArabic(state.qiblaBearing);
  dom.currentCityLabel.textContent = `${state.cityLabel} • ${state.lat.toFixed(2)}°, ${state.lng.toFixed(2)}°`;

  updateHeadingUI(state.heading);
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

  const turnNeeded = shortestAngleDelta(normalized, state.qiblaBearing);
  const absTurn = Math.abs(turnNeeded);
  const isAligned = absTurn <= ALIGN_TOLERANCE_DEG || state.distanceKm < 0.05;

  dom.alignmentBanner.classList.toggle("is-aligned", isAligned);
  dom.dialWrapper.classList.toggle("is-aligned", isAligned);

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

  state.wasAligned = isAligned;
}

function applyCoordinates(lat, lng, label) {
  state.lat = lat;
  state.lng = lng;
  state.cityLabel = label;
  dom.latInput.value = lat.toFixed(4);
  dom.lngInput.value = lng.toFixed(4);
  updateLocationMetrics();
}

function handleOrientation(event) {
  let heading = null;
  if (typeof event.webkitCompassHeading === "number" && !Number.isNaN(event.webkitCompassHeading)) {
    heading = event.webkitCompassHeading;
  } else if (typeof event.alpha === "number" && !Number.isNaN(event.alpha)) {
    heading = normalizeAngle(360 - event.alpha);
  }

  if (heading !== null) {
    updateHeadingUI(heading);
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
    setFeedback("حساس البوصلة يعمل الآن. ضع الهاتف أفقياً وأدره برفق.", "success");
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
      applyCoordinates(latitude, longitude, "موقعك الحالي");
      setFeedback("تم تحديث اتجاه القبلة حسب موقعك الدقيق.", "success");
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

  dom.headingSlider.addEventListener("input", (event) => {
    dom.dialRotor.classList.add("is-dragging");
    updateHeadingUI(Number(event.target.value));
  });

  dom.headingSlider.addEventListener("change", () => {
    dom.dialRotor.classList.remove("is-dragging");
  });

  dom.cityPreset.addEventListener("change", (event) => {
    const [latStr, lngStr, name] = event.target.value.split(",");
    applyCoordinates(Number(latStr), Number(lngStr), name);
    setFeedback(`تم تحديث الموقع إلى ${name}.`, "success");
  });

  const handleManualCoords = () => {
    const lat = Number(dom.latInput.value);
    const lng = Number(dom.lngInput.value);
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setFeedback("أدخل إحداثيات صالحة: العرض بين -90 و90، والطول بين -180 و180.", "error");
      return;
    }
    state.lat = lat;
    state.lng = lng;
    state.cityLabel = "إحداثيات مخصصة";
    updateLocationMetrics();
    setFeedback("تم حساب القبلة للإحداثيات المدخلة.", "success");
  };

  dom.latInput.addEventListener("change", handleManualCoords);
  dom.lngInput.addEventListener("change", handleManualCoords);
  dom.locateBtn.addEventListener("click", requestGeolocation);
  dom.sensorBtn.addEventListener("click", toggleCompassSensor);
}

initTheme();
buildDialGraphics();
bindEvents();
updateLocationMetrics();
