/*
 * بوصلة القبلة (bousla-qibla) — الحسابات الفلكية لاتجاه القبلة والمسافة
 * Copyright (c) 2026 okoyy — MIT License
 */

export const KAABA_COORDS = Object.freeze({
  lat: 21.422487,
  lng: 39.826206,
});

const EARTH_RADIUS_KM = 6371.0088;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * تطبيع أي زاوية لتصبح ضمن النطاق [0, 360)
 */
export function normalizeAngle(deg) {
  const result = deg % 360;
  return result < 0 ? result + 360 : result;
}

/**
 * حساب أقصر فرق زاوي موجّه بين زاويتين ضمن النطاق (-180, 180]
 * قيمة موجبة تعني الالتفاف يميناً (مع عقارب الساعة).
 */
export function shortestAngleDelta(fromDeg, toDeg) {
  let delta = normalizeAngle(toDeg - fromDeg);
  if (delta > 180) delta -= 360;
  return delta;
}

/**
 * حساب اتجاه القبلة بالدرجات من الشمال الحقيقي (0° شمال، 90° شرق، 180° جنوب، 270° غرب)
 * باستخدام معادلة المسار الأعظم (Great-Circle Initial Bearing).
 */
export function computeQiblaBearing(lat, lng) {
  const phi1 = toRadians(lat);
  const phi2 = toRadians(KAABA_COORDS.lat);
  const deltaLambda = toRadians(KAABA_COORDS.lng - lng);

  const y = Math.sin(deltaLambda);
  const x = Math.cos(phi1) * Math.tan(phi2) - Math.sin(phi1) * Math.cos(deltaLambda);

  return normalizeAngle(toDegrees(Math.atan2(y, x)));
}

/**
 * حساب المسافة التقريبية بالكيلومتر إلى الكعبة المشرفة باستخدام معادلة Haversine.
 */
export function computeDistanceKm(lat, lng) {
  const phi1 = toRadians(lat);
  const phi2 = toRadians(KAABA_COORDS.lat);
  const dPhi = toRadians(KAABA_COORDS.lat - lat);
  const dLambda = toRadians(KAABA_COORDS.lng - lng);

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * تحويل الزاوية إلى اسم الاتجاه الجغرافي بالعربية.
 */
export function cardinalArabic(deg) {
  const directions = [
    "الشمال",
    "شمال شرق",
    "الشرق",
    "جنوب شرق",
    "الجنوب",
    "جنوب غرب",
    "الغرب",
    "شمال غرب",
  ];
  const index = Math.round(normalizeAngle(deg) / 45) % 8;
  return directions[index];
}

// موقع القطب المغناطيسي الشمالي الحقيقي التقريبي (WMM 2025–2026)
const MAGNETIC_NORTH_POLE = Object.freeze({
  lat: 85.8,
  lng: 138.0,
});

// قيم مرجعية تقريبية للانحراف المغناطيسي (موجب = شرقاً، سالب = غرباً) لمدن شمال أفريقيا والشرق الأوسط
const DECLINATION_ANCHORS = [
  { lat: 36.7538, lng: 3.0588, decl: 2.5 },   // الجزائر العاصمة
  { lat: 35.6971, lng: -0.6308, decl: 1.3 },  // وهران
  { lat: 36.3650, lng: 6.6147, decl: 3.4 },   // قسنطينة
  { lat: 33.8070, lng: 2.8651, decl: 2.1 },   // الأغواط
  { lat: 22.7850, lng: 5.5228, decl: 1.8 },   // تمنراست
  { lat: 36.8065, lng: 10.1815, decl: 4.1 },  // تونس
  { lat: 33.5731, lng: -7.5898, decl: -0.9 }, // الدار البيضاء
  { lat: 30.0444, lng: 31.2357, decl: 4.9 },  // القاهرة
  { lat: 24.7136, lng: 46.6753, decl: 3.1 },  // الرياض
  { lat: 24.4672, lng: 39.6111, decl: 3.8 },  // المدينة المنورة
  { lat: 31.9539, lng: 35.9106, decl: 4.9 },  // عمّان
  { lat: 21.4225, lng: 39.8262, decl: 3.7 },  // مكة المكرمة
];

/**
 * تقدير تقريبي للانحراف المغناطيسي بالدرجات (موجب = شرقاً، سالب = غرباً).
 * يستخدم أقرب نقطة مرجعية إذا كانت ضمن 1.5°، وإلا يحسب الاتجاه نحو القطب المغناطيسي الشمالي.
 * يمكن للمستخدم تعديل القيمة يدوياً لدقة أعلى حسب خرائط NOAA/WMM.
 */
export function estimateMagneticDeclination(lat, lng) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const anchor of DECLINATION_ANCHORS) {
    const dLat = anchor.lat - lat;
    const dLng = anchor.lng - lng;
    const dist = Math.hypot(dLat, dLng);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = anchor;
    }
  }
  if (nearest && nearestDist <= 1.5) {
    return nearest.decl;
  }

  const phi1 = toRadians(lat);
  const phi2 = toRadians(MAGNETIC_NORTH_POLE.lat);
  const deltaLambda = toRadians(MAGNETIC_NORTH_POLE.lng - lng);

  const y = Math.sin(deltaLambda);
  const x = Math.cos(phi1) * Math.tan(phi2) - Math.sin(phi1) * Math.cos(deltaLambda);
  let decl = toDegrees(Math.atan2(y, x));
  if (decl > 180) decl -= 360;
  if (decl < -180) decl += 360;
  return Math.round(decl * 10) / 10;
}

/**
 * تحويل اتجاه الشمال المغناطيسي إلى الشمال الحقيقي عبر إضافة زاوية الانحراف المغناطيسي.
 */
export function applyMagneticDeclination(magneticHeadingDeg, declinationDeg) {
  return normalizeAngle(magneticHeadingDeg + declinationDeg);
}

