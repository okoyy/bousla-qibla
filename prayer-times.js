/*
 * بوصلة القبلة (bousla-qibla) — حساب مواقيت الصلاة فلكياً دون اتصال
 * يعتمد على معادلات موقع الشمس القياسية (Julian Day / Equation of Time / Solar Declination)
 * Copyright (c) 2026 okoyy — MIT License
 */

export const CALCULATION_METHODS = Object.freeze({
  algeria: {
    label: "الجزائر (وزارة الشؤون الدينية والأوقاف)",
    fajrAngle: 18,
    ishaAngle: 17,
    ishaMinutes: null,
  },
  mwl: {
    label: "رابطة العالم الإسلامي (MWL)",
    fajrAngle: 18,
    ishaAngle: 17,
    ishaMinutes: null,
  },
  umm_al_qura: {
    label: "أم القرى (مكة المكرمة)",
    fajrAngle: 18.5,
    ishaAngle: null,
    ishaMinutes: 90,
  },
  egypt: {
    label: "الهيئة المصرية العامة للمساحة",
    fajrAngle: 19.5,
    ishaAngle: 17.5,
    ishaMinutes: null,
  },
  isna: {
    label: "أمريكا الشمالية (ISNA)",
    fajrAngle: 15,
    ishaAngle: 15,
    ishaMinutes: null,
  },
  karachi: {
    label: "جامعة العلوم الإسلامية (كراتشي)",
    fajrAngle: 18,
    ishaAngle: 18,
    ishaMinutes: null,
  },
});

export const HIGH_LATITUDE_RULES = Object.freeze({
  angle_based: "الزاوية النسبية (موصى به)",
  middle_of_night: "نصف الليل",
  one_seventh: "سُبع الليل",
  none: "دون تعديل",
});

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SUNRISE_ANGLE = 0.833; // زاوية الأفق مع الانكسار الجوي ونصف قطر الشمس

function fixAngle(a) {
  return ((a % 360) + 360) % 360;
}

function fixHour(h) {
  return ((h % 24) + 24) % 24;
}

function sinD(d) {
  return Math.sin(d * DEG2RAD);
}

function cosD(d) {
  return Math.cos(d * DEG2RAD);
}

function tanD(d) {
  return Math.tan(d * DEG2RAD);
}

function asinD(x) {
  return Math.asin(Math.max(-1, Math.min(1, x))) * RAD2DEG;
}

function acosD(x) {
  return Math.acos(Math.max(-1, Math.min(1, x))) * RAD2DEG;
}

function atan2D(y, x) {
  return Math.atan2(y, x) * RAD2DEG;
}

function acotD(x) {
  return Math.atan(1 / x) * RAD2DEG;
}

/**
 * تحويل التاريخ الميلادي (سنة، شهر 1..12، يوم 1..31) إلى الرقم اليولياني عند منتصف الليل UTC.
 */
function toJulianDate(year, month, day) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
}

/**
 * حساب ميل الشمس (Declination) ومعادلة الزمن (Equation of Time) عند رقم يولياني محدد.
 */
function sunPosition(jd) {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * sinD(g) + 0.020 * sinD(2 * g));
  const e = 23.439 - 0.00000036 * D;
  const RA = fixAngle(atan2D(cosD(e) * sinD(L), cosD(L))) / 15;
  let eqt = q / 15 - RA;
  if (eqt > 12) eqt -= 24;
  if (eqt < -12) eqt += 24;
  const decl = asinD(sinD(e) * sinD(L));
  return { decl, eqt };
}

/**
 * حساب فرق التوقيت الزمني (بالساعات) لمنطقة IANA محددة في تاريخ معين.
 */
export function getTimezoneOffsetHours(timeZone, date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = Object.fromEntries(
      formatter.formatToParts(date).map((part) => [part.type, part.value])
    );
    const hour = parts.hour === "24" ? 0 : Number(parts.hour);
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      hour,
      Number(parts.minute),
      Number(parts.second)
    );
    const roundedNow = Math.floor(date.getTime() / 1000) * 1000;
    return (asUtc - roundedNow) / 3600000;
  } catch {
    return -date.getTimezoneOffset() / 60;
  }
}

/**
 * الحصول على السنة والشهر واليوم المحليين في المنطقة الزمنية أو إزاحة UTC المحددة.
 */
export function getLocalDateParts(timeZone, date = new Date(), tzOffsetHours = null) {
  if (tzOffsetHours !== null && Number.isFinite(tzOffsetHours)) {
    const shifted = new Date(date.getTime() + tzOffsetHours * 3600000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
    };
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const [year, month, day] = formatter.format(date).split("-").map(Number);
    return { year, month, day };
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
    };
  }
}

function sunAngleOffsetHours(jd, lat, angle) {
  const { decl } = sunPosition(jd);
  const numerator = -sinD(angle) - sinD(lat) * sinD(decl);
  const denominator = cosD(lat) * cosD(decl);
  const cosH = numerator / denominator;
  if (cosH > 1 || cosH < -1) return null; // خطوط عرض قطبية جداً
  return acosD(cosH) / 15;
}

function computeMidDay(jd) {
  const { eqt } = sunPosition(jd);
  return fixHour(12 - eqt);
}

function computeAsrOffsetHours(jd, lat, shadowFactor) {
  const { decl } = sunPosition(jd);
  const angle = -acotD(shadowFactor + tanD(Math.abs(lat - decl)));
  return sunAngleOffsetHours(jd, lat, angle);
}

function nightPortion(angle, rule) {
  if (rule === "middle_of_night") return 0.5;
  if (rule === "one_seventh") return 1 / 7;
  if (rule === "angle_based") return angle / 60;
  return null;
}

/**
 * تحويل ساعة عشرية (مثل 13.75) إلى صيغة HH:MM (24 ساعة).
 */
export function formatHoursHHMM(hours) {
  if (hours === null || !Number.isFinite(hours)) return "--:--";
  const totalMinutes = Math.round(fixHour(hours) * 60) % 1440;
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * حساب مواقيت الصلاة اليومية بالصيغة العشرية (ساعات محلية) مع دعم قواعد خطوط العرض العليا.
 */
export function computePrayerTimes({
  lat,
  lng,
  date = new Date(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  tzOffsetHours = null,
  method = "algeria",
  madhhab = "standard",
  highLatitude = "angle_based",
}) {
  const cfg = CALCULATION_METHODS[method] || CALCULATION_METHODS.algeria;
  const shadowFactor = madhhab === "hanafi" ? 2 : 1;
  const tzOffset = tzOffsetHours !== null ? tzOffsetHours : getTimezoneOffsetHours(timeZone, date);
  const { year, month, day } = getLocalDateParts(timeZone, date, tzOffsetHours);

  // الرقم اليولياني مضبوط تقريباً على خط الطول
  const jDate = toJulianDate(year, month, day) - lng / (15 * 24);
  const shift = tzOffset - lng / 15;

  const dhuhrSolar = computeMidDay(jDate + 0.5);
  const fajrDelta = sunAngleOffsetHours(jDate + 0.25, lat, cfg.fajrAngle);
  const sunriseDelta = sunAngleOffsetHours(jDate + 0.25, lat, SUNRISE_ANGLE);
  const asrDelta = computeAsrOffsetHours(jDate + 0.625, lat, shadowFactor);
  const sunsetDelta = sunAngleOffsetHours(jDate + 0.75, lat, SUNRISE_ANGLE);

  const dhuhr = dhuhrSolar + shift;
  let fajr = fajrDelta !== null ? dhuhrSolar - fajrDelta + shift : null;
  const sunrise = sunriseDelta !== null ? dhuhrSolar - sunriseDelta + shift : null;
  const asr = asrDelta !== null ? dhuhrSolar + asrDelta + shift : null;
  const maghrib = sunsetDelta !== null ? dhuhrSolar + sunsetDelta + shift : null;

  let isha = null;
  if (cfg.ishaMinutes !== null && maghrib !== null) {
    isha = maghrib + cfg.ishaMinutes / 60;
  } else if (cfg.ishaAngle !== null) {
    const ishaDelta = sunAngleOffsetHours(jDate + 0.8, lat, cfg.ishaAngle);
    isha = ishaDelta !== null ? dhuhrSolar + ishaDelta + shift : null;
  }

  let highLatApplied = false;
  // تطبيق قاعدة خطوط العرض العليا عندما يطول الشفق أو لا يغيب صيفاً
  if (highLatitude !== "none" && sunrise !== null && maghrib !== null) {
    const nightDuration = fixHour(sunrise - maghrib);

    const fajrPortion = nightPortion(cfg.fajrAngle, highLatitude);
    if (fajrPortion !== null) {
      const fajrMaxDiff = fajrPortion * nightDuration;
      if (fajr === null || fixHour(sunrise - fajr) > fajrMaxDiff) {
        fajr = sunrise - fajrMaxDiff;
        highLatApplied = true;
      }
    }

    if (cfg.ishaMinutes === null && cfg.ishaAngle !== null) {
      const ishaPortion = nightPortion(cfg.ishaAngle, highLatitude);
      if (ishaPortion !== null) {
        const ishaMaxDiff = ishaPortion * nightDuration;
        if (isha === null || fixHour(isha - maghrib) > ishaMaxDiff) {
          isha = maghrib + ishaMaxDiff;
          highLatApplied = true;
        }
      }
    }
  }

  return {
    method,
    madhhab,
    highLatitude,
    highLatApplied,
    tzOffset,
    timeZone,
    hours: {
      fajr: fajr !== null ? fixHour(fajr) : null,
      sunrise: sunrise !== null ? fixHour(sunrise) : null,
      dhuhr: fixHour(dhuhr),
      asr: asr !== null ? fixHour(asr) : null,
      maghrib: maghrib !== null ? fixHour(maghrib) : null,
      isha: isha !== null ? fixHour(isha) : null,
    },
    formatted: {
      fajr: formatHoursHHMM(fajr),
      sunrise: formatHoursHHMM(sunrise),
      dhuhr: formatHoursHHMM(dhuhr),
      asr: formatHoursHHMM(asr),
      maghrib: formatHoursHHMM(maghrib),
      isha: formatHoursHHMM(isha),
    },
  };
}

/**
 * تحديد الصلاة القادمة والوقت المتبقي لها بالثواني بناءً على الساعة المحلية أو إزاحة UTC.
 */
export function getNextPrayer(
  prayerHours,
  now = new Date(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  tzOffsetHours = null
) {
  const order = [
    { key: "fajr", label: "الفجر" },
    { key: "sunrise", label: "الشروق" },
    { key: "dhuhr", label: "الظهر" },
    { key: "asr", label: "العصر" },
    { key: "maghrib", label: "المغرب" },
    { key: "isha", label: "العشاء" },
  ];

  let nowHours = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  if (tzOffsetHours !== null && Number.isFinite(tzOffsetHours)) {
    const shifted = new Date(now.getTime() + tzOffsetHours * 3600000);
    nowHours =
      shifted.getUTCHours() + shifted.getUTCMinutes() / 60 + shifted.getUTCSeconds() / 3600;
  } else {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
          .formatToParts(now)
          .map((p) => [p.type, p.value])
      );
      const h = parts.hour === "24" ? 0 : Number(parts.hour);
      nowHours = h + Number(parts.minute) / 60 + Number(parts.second) / 3600;
    } catch {
      // fallback إلى توقيت الجهاز
    }
  }

  for (const item of order) {
    const t = prayerHours[item.key];
    if (t !== null && t > nowHours) {
      return {
        ...item,
        timeFormatted: formatHoursHHMM(t),
        remainingSeconds: Math.max(0, Math.round((t - nowHours) * 3600)),
        isTomorrow: false,
      };
    }
  }

  const fajr = prayerHours.fajr ?? 5;
  return {
    key: "fajr",
    label: "الفجر",
    timeFormatted: formatHoursHHMM(fajr),
    remainingSeconds: Math.max(0, Math.round((24 - nowHours + fajr) * 3600)),
    isTomorrow: true,
  };
}

export function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
