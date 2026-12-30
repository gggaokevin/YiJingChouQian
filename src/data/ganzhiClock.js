/**
 * Real-time traditional Four-Pillar Heavenly Stems & Earthly Branches (四柱干支) calculator.
 * Pure JS, zero external dependencies. Uses accurate Gregorian-to-Ganzhi math.
 */

export const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
export const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

export const STEM_ELEMENT = {
  '甲': '木', '乙': '木',
  '丙': '火', '丁': '火',
  '戊': '土', '己': '土',
  '庚': '金', '辛': '金',
  '壬': '水', '癸': '水'
};

export const BRANCH_ELEMENT = {
  '子': '水', '丑': '土', '寅': '木', '卯': '木',
  '辰': '土', '巳': '火', '午': '火', '未': '土',
  '申': '金', '酉': '金', '戌': '土', '亥': '水'
};

function mod(n, m) {
  return ((n % m) + m) % m;
}

// Approximate solar term start days (good to ±1 day for month pillar transitions)
const TERM_START_DAYS = [
  5,  // Jan: 小寒 -> 丑
  4,  // Feb: 立春 -> 寅 (new ganzhi year)
  6,  // Mar: 惊蛰 -> 卯
  5,  // Apr: 清明 -> 辰
  6,  // May: 立夏 -> 巳
  6,  // Jun: 芒种 -> 午
  7,  // Jul: 小暑 -> 未
  8,  // Aug: 立秋 -> 申
  8,  // Sep: 白露 -> 酉
  8,  // Oct: 寒露 -> 戌
  7,  // Nov: 立冬 -> 亥
  7   // Dec: 大雪 -> 子
];

export function getGanzhiPillars(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();
  const hour = date.getHours();

  // Year pillar transitions around Feb 4 (立春)
  const effectiveYear = (month < 2 || (month === 2 && day < 4)) ? year - 1 : year;
  const yearStemIdx = mod(effectiveYear - 4, 10);
  const yearBranchIdx = mod(effectiveYear - 4, 12);

  // Month pillar index (0 = 寅月 around Feb 4)
  let termMonth = month;
  if (day < TERM_START_DAYS[month - 1]) {
    termMonth -= 1;
    if (termMonth === 0) termMonth = 12;
  }
  const monthOrderFromYin = mod(termMonth - 2, 12); // Feb -> 0 (寅)
  const monthBranchIdx = mod(2 + monthOrderFromYin, 12);
  // 五虎遁月法: 甲己之年丙作首
  const yinStemStart = [2, 4, 6, 8, 0][yearStemIdx % 5];
  const monthStemIdx = mod(yinStemStart + monthOrderFromYin, 10);

  // Day pillar using UTC midnight offset from known 甲子 day (1984-02-02 was 甲子 day)
  const refUtc = Date.UTC(1984, 1, 2);
  const curUtc = Date.UTC(year, month - 1, day);
  const dayDiff = Math.round((curUtc - refUtc) / 86400000);
  let dayIdx = mod(dayDiff, 60);
  // Traditional Zi-hour rollover at 23:00
  if (hour === 23) {
    dayIdx = mod(dayIdx + 1, 60);
  }
  const dayStemIdx = dayIdx % 10;
  const dayBranchIdx = dayIdx % 12;

  // Hour pillar (五鼠遁日法: 甲己还加甲)
  const hourBranchIdx = mod(Math.floor((hour + 1) / 2), 12);
  const ziStemStart = [0, 2, 4, 6, 8][dayStemIdx % 5];
  const hourStemIdx = mod(ziStemStart + hourBranchIdx, 10);

  const yearPillar = STEMS[yearStemIdx] + BRANCHES[yearBranchIdx];
  const monthPillar = STEMS[monthStemIdx] + BRANCHES[monthBranchIdx];
  const dayPillar = STEMS[dayStemIdx] + BRANCHES[dayBranchIdx];
  const hourPillar = STEMS[hourStemIdx] + BRANCHES[hourBranchIdx];

  return {
    year: yearPillar,
    month: monthPillar,
    day: dayPillar,
    hour: hourPillar,
    dayElement: STEM_ELEMENT[STEMS[dayStemIdx]],
    formatted: `${yearPillar}年 ${monthPillar}月 ${dayPillar}日 ${hourPillar}时`,
    shortDate: `${year}年${month}月${day}日 ${String(hour).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  };
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const CN_DAY_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

function toChineseLunarDay(dayNum) {
  const n = Math.max(1, Math.min(30, dayNum));
  if (n <= 10) return `初${CN_DAY_DIGITS[n]}`;
  if (n < 20) return `十${CN_DAY_DIGITS[n - 10]}`;
  if (n === 20) return '二十';
  if (n < 30) return `廿${CN_DAY_DIGITS[n - 20]}`;
  return '三十';
}

export function getLunarDateParts(date = new Date()) {
  const pillars = getGanzhiPillars(date);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const week = WEEKDAYS[date.getDay()];

  let lunarDayLabel = '';
  try {
    const raw = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      month: 'long',
      day: 'numeric'
    }).format(date);
    const match = raw.match(/^(闰?.+?月)\s*(\d+)日?$/);
    if (match) {
      let mo = match[1];
      if (mo === '一月' || mo === '正月') mo = '正月';
      else if (mo === '十一月') mo = '冬月';
      else if (mo === '十二月') mo = '腊月';
      lunarDayLabel = `${mo}${toChineseLunarDay(parseInt(match[2], 10))}`;
    } else {
      lunarDayLabel = raw;
    }
  } catch {
    lunarDayLabel = '';
  }

  return {
    solar: `${y}年${m}月${d}日 星期${week}`,
    lunarGanzhi: `${pillars.year}年 ${pillars.month}月 ${pillars.day}日`,
    lunarDayLabel,
    pillars
  };
}
