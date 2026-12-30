/**
 * Traditional Four Pillars (生辰八字) calculator, numeral-to-Chinese converters,
 * and pure-Chinese zero-punctuation vertical-letter interpretation engine (V2).
 */

import {
  getGanzhiPillars,
  STEM_ELEMENT,
  BRANCH_ELEMENT,
  BRANCHES
} from './ganzhiClock.js';

const CN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_COUNT = ['零', '一', '二', '三', '四', '五', '六', '七', '八'];
const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

const GENERATES = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
const RESTRAINS = { '木': '土', '土': '水', '水': '火', '火': '金', '金': '木' };

const ELEMENT_CURE = {
  '木': '调候喜木　亲草木重长远',
  '火': '调候喜火　近阳明保热忱',
  '土': '调候喜土　稳根基留余地',
  '金': '调候喜金　明条理宜果断',
  '水': '调候喜水　静阅读善变通'
};

const DAY_MASTER_TRAIT = {
  '甲': '乔木立身正直　志远重担当',
  '乙': '兰蕙外柔内韧　善借时势进',
  '丙': '旭日敞亮磊落　热忱少藏掖',
  '丁': '兰灯温润澄明　关键见定力',
  '戊': '山岳沉稳守信　厚重耐风雨',
  '己': '沃田谦和务实　细水长流旺',
  '庚': '剑锋果决刚毅　迎难敢破局',
  '辛': '璞玉敏锐自省　精琢绽光华',
  '壬': '江河胸襟开阔　应变极灵通',
  '癸': '甘露清雅慧黠　润物藏后劲'
};

const MODERN_DAY_MASTER = {
  '甲': { title: '甲木 · 参天乔木型', desc: '做事有主见、讲道义，认准目标就愿意扛责任往前冲；平时别绷太紧，学会适时借力会更轻松。' },
  '乙': { title: '乙木 · 坚韧兰蕙型', desc: '看似温和好相处，其实内心很有韧性，善看环境变化；大事不必硬碰硬，顺势而为往往最省力。' },
  '丙': { title: '丙火 · 旭日明朗型', desc: '热情直接、待人敞亮，容易带动气氛和士气；情绪来去较快，重要决定前冷静三分钟更稳妥。' },
  '丁': { title: '丁火 · 书斋兰灯型', desc: '心思细腻、观察力强，关键时刻总能给出好点子；照顾别人时，也别忘了给自己留独处充电时间。' },
  '戊': { title: '戊土 · 沉稳山岳型', desc: '踏实靠谱、重承诺，扛压能力很强，别人遇难题常听你拿主意；偶尔偏固执，遇事多留弹性更顺。' },
  '己': { title: '己土 · 沃野良田型', desc: '谦和务实、有耐心，擅长把繁琐事理得井井有条，越积累越有后劲；记得偶尔大声说出自己需求。' },
  '庚': { title: '庚金 · 百炼剑锋型', desc: '干脆利落、原则感强，讨厌拖泥带水，遇难反而更有斗志；表达时稍微柔和些，更容易让人信服。' },
  '辛': { title: '辛金 · 温润璞玉型', desc: '审美在线、重细节品质，对己要求高也善复盘精进；放松些别太苛责自己，很多事已做得很好。' },
  '壬': { title: '壬水 · 奔流江河型', desc: '脑子活、格局大，接受新事物快，适合在变化多的环境施展；把点子一件件落地，成绩会更亮眼。' },
  '癸': { title: '癸水 · 晨露甘霖型', desc: '聪明敏锐、同理心强，能察觉细微情绪，润物无声；遇事少反复内耗，先迈出第一步往往豁然开朗。' }
};

const MODERN_ELEMENT_ADVICE = {
  '木': { label: '喜补「木」气', colorHint: '幸运色：青绿 / 墨绿', tips: '多接触绿植、早起散步或规律拉伸；做事适合定长期目标、循序渐进，别把自己困在原地内耗。' },
  '火': { label: '喜补「火」气', colorHint: '幸运色：暖红 / 琥珀橙', tips: '多晒太阳、保持积极社交，想做的事大胆表达；低谷时用运动或热爱的兴趣点亮状态。' },
  '土': { label: '喜补「土」气', colorHint: '幸运色：米驼 / 暖黄', tips: '规律作息、好好吃饭，先把基础盘守稳再图进阶；重要决策多给自己留一点缓冲余地。' },
  '金': { label: '喜补「金」气', colorHint: '幸运色：月白 / 浅金', tips: '常整理桌面与待办清单，学会干脆做减法和断舍离，清晰条理会帮你省下大量精力。' },
  '水': { label: '喜补「水」气', colorHint: '幸运色：黛蓝 / 玄黑', tips: '多静心阅读、靠近水景或复盘冥想；遇卡点不妨换个思路绕道走，灵活应对反而更好。' }
};

function stripPunctuation(str) {
  return String(str ?? '')
    .replace(/[，。：；、·！？（）,.!?;:()]/g, '　')
    .replace(/　+/g, '　')
    .trim();
}

export function yearToChinese(year) {
  return String(Math.floor(Number(year) || 0))
    .split('')
    .map((ch) => CN_DIGITS[Number(ch)] ?? ch)
    .join('');
}

function intToChinese1to31(n) {
  const v = Math.max(1, Math.min(31, Math.floor(Number(n) || 1)));
  if (v <= 9) return CN_DIGITS[v];
  if (v === 10) return '十';
  if (v < 20) return `十${CN_DIGITS[v - 10]}`;
  if (v === 20) return '二十';
  if (v < 30) return `二十${CN_DIGITS[v - 20]}`;
  if (v === 30) return '三十';
  return '三十一';
}

export function monthToChinese(month) {
  return intToChinese1to31(month);
}

export function dayToChinese(day) {
  return intToChinese1to31(day);
}

export function hourToBranchLabel(hour) {
  if (hour === null || hour === undefined || hour === '') return '吉';
  const h = Math.max(0, Math.min(23, Math.floor(Number(hour))));
  const idx = Math.floor((h + 1) / 2) % 12;
  return BRANCHES[idx] || '吉';
}

export function validateBirthInput({ year, month, day, hour }) {
  const yStr = String(year ?? '').trim();
  const mStr = String(month ?? '').trim();
  const dStr = String(day ?? '').trim();
  const hStr = String(hour ?? '').trim();

  if (!/^\d{4}$/.test(yStr)) {
    return { valid: false, error: '请填写四位公历年份（如 1996）' };
  }
  const y = Number(yStr);
  if (y < 1900 || y > 2100) {
    return { valid: false, error: '年份须在 1900 至 2100 之间' };
  }

  if (!/^\d{1,2}$/.test(mStr)) {
    return { valid: false, error: '请填写月份（1—12）' };
  }
  const m = Number(mStr);
  if (m < 1 || m > 12) {
    return { valid: false, error: '月份须在 1 至 12 之间' };
  }

  if (!/^\d{1,2}$/.test(dStr)) {
    return { valid: false, error: '请填写日期（1—31）' };
  }
  const d = Number(dStr);
  const probe = new Date(y, m - 1, d);
  if (
    probe.getFullYear() !== y ||
    probe.getMonth() !== m - 1 ||
    probe.getDate() !== d
  ) {
    return { valid: false, error: `${y}年${m}月无此日期，请再核对` };
  }

  let h = null;
  if (hStr !== '') {
    if (!/^\d{1,2}$/.test(hStr)) {
      return { valid: false, error: '时辰请填 0—23 点（可留空）' };
    }
    const hv = Number(hStr);
    if (hv < 0 || hv > 23) {
      return { valid: false, error: '小时须在 0 至 23 之间（可留空）' };
    }
    h = hv;
  }

  return {
    valid: true,
    error: '',
    normalized: { year: y, month: m, day: d, hour: h }
  };
}

export function analyzeBaZi({ year, month, day, hour = null, gender = 'qian' }) {
  const hourKnown = hour !== null && hour !== undefined && hour !== '';
  const dateObj = new Date(year, month - 1, day, hourKnown ? Number(hour) : 12, 0);
  const pillars = getGanzhiPillars(dateObj);

  const isFemale = gender === 'kun';
  const genderLabel = isFemale ? '坤造' : '乾造';
  const genderRaw = isFemale ? '女' : '男';

  const yearBranch = pillars.year[1];
  const zodiacIdx = BRANCHES.indexOf(yearBranch);
  const zodiac = ZODIAC[zodiacIdx >= 0 ? zodiacIdx : 0];

  const dayMaster = pillars.day[0];
  const dayMasterElement = STEM_ELEMENT[dayMaster] || '土';
  const monthBranch = pillars.month[1];
  const monthElement = BRANCH_ELEMENT[monthBranch] || '土';

  // Count Five Elements across the 8 characters (or 6 if hour unknown)
  const counts = { '金': 0, '木': 0, '水': 0, '火': 0, '土': 0 };
  const activePillars = hourKnown
    ? [pillars.year, pillars.month, pillars.day, pillars.hour]
    : [pillars.year, pillars.month, pillars.day];

  for (const p of activePillars) {
    const se = STEM_ELEMENT[p[0]];
    const be = BRANCH_ELEMENT[p[1]];
    if (se) counts[se] += 1;
    if (be) counts[be] += 1;
  }

  const order = ['金', '木', '水', '火', '土'];
  const sortedAsc = [...order].sort((a, b) => counts[a] - counts[b]);
  const sortedDesc = [...order].sort((a, b) => counts[b] - counts[a]);
  const strongest = sortedDesc[0];
  const weakest = sortedAsc[0];
  const missing = order.filter((e) => counts[e] === 0);

  let seasonNote = '气势中和顺时进';
  let seasonModern = '出生时节与你本命气场相对平和，没有明显冲突，顺着自己的节奏稳步推进就好。';
  if (monthElement === dayMasterElement) {
    seasonNote = '月令得气底蕴足';
    seasonModern = '出生月份正好旺你的本命五行，说明你天生底气足、内心有主心骨，适合主动把握机会。';
  } else if (GENERATES[monthElement] === dayMasterElement) {
    seasonNote = '月令相生贵人佳';
    seasonModern = '出生月份在滋养你的本命五行，通常意味着关键时刻容易遇到帮手或好环境，后劲很长。';
  } else if (GENERATES[dayMasterElement] === monthElement) {
    seasonNote = '泄秀生才宜蓄力';
    seasonModern = '出生月份容易激发你的表达欲与创造力，点子多、才华外显，平时注意劳逸结合别透支。';
  } else if (RESTRAINS[monthElement] === dayMasterElement) {
    seasonNote = '历练成器宜守静';
    seasonModern = '出生月份对本命五行带有一定约束与磨砺，属于越打磨越发光的类型，急不得、稳着来。';
  } else if (RESTRAINS[dayMasterElement] === monthElement) {
    seasonNote = '善拓进取稳节奏';
    seasonModern = '出生月份激发了你的行动力与掌控欲，做事干劲足，只要注意节奏、别贪多求快就能多出成果。';
  }

  const cnCount = (el) => CN_COUNT[counts[el]] ?? '零';
  const favorable = missing.length > 0 ? missing[0] : weakest;
  const trait = DAY_MASTER_TRAIT[dayMaster] || '性情平和　行事有章法';
  const cure = ELEMENT_CURE[favorable] || '顺应四时　张弛有度';

  const dmModern = MODERN_DAY_MASTER[dayMaster] || {
    title: `${dayMaster}${dayMasterElement} · 平和自洽型`,
    desc: '你性情平稳、行事有自己的节奏，既能独立思考，也懂得照顾身边人的感受。'
  };
  const adviceModern = MODERN_ELEMENT_ADVICE[favorable] || {
    label: `喜补「${favorable}」气`,
    colorHint: '幸运色：自然大地色',
    tips: '顺应四季变化调整作息，张弛有度最能聚气生财。'
  };
  const elementsDesc = missing.length > 0
    ? `五行以「${strongest}」气最旺，暂缺「${missing.join('、')}」——这只是先天偏向，并非不好，日常多补一点「${favorable}」气即可平衡。`
    : `五行金木水火土五项齐全，整体均衡！其中「${strongest}」偏旺、「${weakest}」稍弱，适当向「${favorable}」倾斜会更顺畅。`;

  const modernReading = {
    subtitle: `${year}年${month}月${day}日 ${hourKnown ? `${hour}时（${hourToBranchLabel(hour)}时）` : '时辰未填'} · ${genderLabel}（${isFemale ? '女' : '男'}） · 属${zodiac}`,
    pillarsBadge: [
      { label: '年柱', gz: pillars.year },
      { label: '月柱', gz: pillars.month },
      { label: '日柱（本命）', gz: pillars.day, highlight: true },
      { label: '时柱', gz: hourKnown ? pillars.hour : '未填' }
    ],
    personalityTitle: dmModern.title,
    personalityDesc: dmModern.desc,
    elementsDesc,
    seasonDesc: seasonModern,
    adviceLabel: adviceModern.label,
    adviceColor: adviceModern.colorHint,
    adviceTips: adviceModern.tips
  };

  const pillarsCol = `四柱　${pillars.year}　${pillars.month}　${pillars.day}　${hourKnown ? pillars.hour : '吉时'}`;
  const profileCol = `${genderLabel}属${zodiac}　日主${dayMaster}${dayMasterElement}　${hourKnown ? '八字已全' : '时柱待补'}`;
  const elementSummaryCol = `金${cnCount('金')}木${cnCount('木')}水${cnCount('水')}火${cnCount('火')}土${cnCount('土')}　${missing.length > 0 ? '局中缺' + missing.join('') : '五行俱全'}`;
  const seasonCol = `${seasonNote}　${strongest}旺${weakest}轻`;

  // 7 clean vertical columns (Col 3..9), 100% pure Chinese characters, ZERO punctuation
  const readingColumns = [
    pillarsCol,
    profileCol,
    elementSummaryCol,
    trait,
    seasonCol,
    cure,
    '静室推演　唯供参详'
  ].map(stripPunctuation);

  return {
    pillars,
    genderLabel,
    genderRaw,
    zodiac,
    dayMaster,
    dayMasterElement,
    counts,
    strongest,
    weakest,
    missing,
    favorable,
    hourKnown,
    cnDate: {
      yearRaw: String(year),
      yearCn: yearToChinese(year),
      monthRaw: String(month),
      monthCn: monthToChinese(month),
      dayRaw: String(day),
      dayCn: dayToChinese(day),
      hourRaw: hourKnown ? String(hour) : '吉',
      hourCn: hourToBranchLabel(hour),
      genderRaw,
      genderCn: genderLabel
    },
    readingColumns,
    modernReading,
    sealText: '知命顺遂'
  };
}
