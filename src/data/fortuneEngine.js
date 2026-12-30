/**
 * Three-Talent (天·地·人) Fortune Synthesis Engine.
 * Combines the 3 selected Jiazi sticks with live Four-Pillar Ganzhi elements.
 */

const GENERATES = {
  '木': '火',
  '火': '土',
  '土': '金',
  '金': '水',
  '水': '木'
};

const CONTROLS = {
  '木': '土',
  '土': '水',
  '水': '火',
  '火': '金',
  '金': '木'
};

export function elementRelation(a, b) {
  if (a === b) return { type: 'same', label: '平稳同频', short: '节奏一致、比较稳妥', scoreDelta: 2 };
  if (GENERATES[a] === b) return { type: 'gen', label: '前顺后旺', short: '前面能给后面加力', scoreDelta: 5 };
  if (GENERATES[b] === a) return { type: 'gen_rev', label: '后劲回补', short: '越往后越有支撑', scoreDelta: 3 };
  if (CONTROLS[a] === b) return { type: 'ctrl', label: '略有拉扯', short: '需要平衡取舍', scoreDelta: -3 };
  return { type: 'ctrl_rev', label: '先磨后顺', short: '前面费力后面好转', scoreDelta: -4 };
}

const TOPIC_TITLES = {
  overall: '综合运势',
  career: '事业工作',
  wealth: '财运收支',
  love: '感情人际',
  health: '身心健康'
};

function getAdviceText(stick, topicKey, stageIdx) {
  const val = stick.advice[topicKey];
  if (Array.isArray(val)) return val[stageIdx] || val[0] || '';
  return val || '';
}

export function synthesizeReading(sticks, pillars) {
  // Ordered as 起因开局 (first) -> 现状过程 (second) -> 趋势结果 (third)
  const roles = [
    { key: 'heaven', name: '初签 · 起因开局', desc: '看开头与大环境' },
    { key: 'earth', name: '中签 · 现状过程', desc: '看当下与变化' },
    { key: 'human', name: '末签 · 趋势结果', desc: '看走向与归宿' }
  ];

  const [s1, s2, s3] = sticks;
  const rel12 = elementRelation(s1.element, s2.element);
  const rel23 = elementRelation(s2.element, s3.element);
  const dayRel = elementRelation(pillars.dayElement, s3.element);

  // Weighted average emphasizing outcome (末签) + five-element harmony
  const baseScore = s1.gradeScore * 0.25 + s2.gradeScore * 0.30 + s3.gradeScore * 0.45;
  const finalScore = Math.max(20, Math.min(99, Math.round(
    baseScore + rel12.scoreDelta * 0.6 + rel23.scoreDelta * 0.8 + dayRel.scoreDelta * 0.5
  )));

  let overallGrade = '中平';
  let overallBadge = '平';
  let summaryPrefix = '好坏参半，稳着做、说话留分寸会更顺。';
  if (finalScore >= 86) {
    overallGrade = '上上大吉';
    overallBadge = '大吉';
    summaryPrefix = '整体运势很顺，思路和时机都站在你这边，放心推进就好。';
  } else if (finalScore >= 75) {
    overallGrade = '上吉';
    overallBadge = '吉';
    summaryPrefix = '大方向向好，按节奏一步步做，很容易看到好结果。';
  } else if (finalScore >= 64) {
    overallGrade = '中吉';
    overallBadge = '小吉';
    summaryPrefix = '状态正在慢慢变好，顺势微调一下会更稳妥。';
  } else if (finalScore >= 50) {
    overallGrade = '中平';
    overallBadge = '平';
    summaryPrefix = '好坏参半，别太冲动，先把当下事情做扎实。';
  } else if (finalScore >= 38) {
    overallGrade = '中下';
    overallBadge = '慎';
    summaryPrefix = '最近阻力稍微多点，先放慢脚步、积蓄力量更聪明。';
  } else {
    overallGrade = '下下';
    overallBadge = '守';
    summaryPrefix = '暂时不太顺，别逆着势头硬扛，守好现有东西等转机。';
  }

  const dayHintMap = {
    same: '比较契合，发挥稳定',
    gen: '有加持，适合主动推进',
    gen_rev: '消耗稍多，注意留力',
    ctrl: '容易有拉扯，稳着处理',
    ctrl_rev: '有点压力，放平心态'
  };
  const dayHint = dayHintMap[dayRel.type] || '影响平和';

  const elementAnalysis = `五行走势：${s1.element} → ${s2.element}（${rel12.label}，${rel12.short}）→ ${s3.element}（${rel23.label}，${rel23.short}）；今日五行属「${pillars.dayElement}」，对结果${dayHint}。`;

  const byTopicStructured = (topic) => {
    const k = ['overall', 'career', 'wealth', 'love', 'health'].includes(topic) ? topic : 'overall';
    return {
      topic: k,
      topicTitle: TOPIC_TITLES[k],
      summary: summaryPrefix,
      stages: [
        { label: '开局', stick: `${s1.ganzhi}·${s1.hexagram}`, text: getAdviceText(s1, k, 0) },
        { label: '过程', stick: `${s2.ganzhi}·${s2.hexagram}`, text: getAdviceText(s2, k, 1) },
        { label: '结果', stick: `${s3.ganzhi}·${s3.hexagram}`, text: getAdviceText(s3, k, 2) }
      ]
    };
  };

  return {
    id: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: Date.now(),
    pillars,
    sticks: sticks.map((s, idx) => ({ ...s, role: roles[idx] })),
    overallGrade,
    overallBadge,
    finalScore,
    summaryPrefix,
    elementAnalysis,
    relations: { rel12, rel23, dayRel },
    byTopicStructured,
    byTopic(topic) {
      const data = byTopicStructured(topic);
      return `${data.summary} ${data.stages.map((st) => `${st.label}：${st.text}`).join(' ')}`;
    }
  };
}
