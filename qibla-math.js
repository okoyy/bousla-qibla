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
