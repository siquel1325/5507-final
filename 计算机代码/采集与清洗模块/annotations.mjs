export const foods = ['固体杨枝甘露', '景德镇鸡排', '奶皮子糖葫芦', '喜茶×CHIIKAWA', '喜茶生打椰拉面', '焦糖脆皮吐司', '花生酱饼干'];
export const annotationVersion = '2026-11-14-v1';

function hit(text, pattern) { return text.match(pattern)?.[0] || ''; }
export function relevance(food, title = '', body = '') {
  const s = (title + '\n' + body).toLowerCase().replace(/\s/g, '');
  const rules = {
    '固体杨枝甘露': [/固体/, /杨枝甘露/],
    '景德镇鸡排': [/景德镇|鸡排哥/, /鸡排|鸡排哥/],
    '奶皮子糖葫芦': [/奶皮/, /糖葫芦|冰糖葫芦/],
    '喜茶×CHIIKAWA': [/喜茶|heytea/, /chiikawa|吉伊|乌萨奇|小八|吉伊卡哇/],
    '喜茶生打椰拉面': [/喜茶|heytea|生打椰/, /拉面|杯面|合味道|芒果面/],
    '焦糖脆皮吐司': [/焦糖/, /吐司|土司|多士/],
    '花生酱饼干': [/花生|julie|茱蒂丝|朱蒂丝/, /饼干|曲奇|cookie|薄脆/]
  };
  const r = rules[food];
  const matches = r.map(p => hit(s, p)).filter(Boolean);
  const confirmed = matches.length === r.length;
  const titleMatches = r.every(p => p.test(title.toLowerCase().replace(/\s/g, '')));
  return {
    text_supported: confirmed,
    relation: confirmed ? (titleMatches ? '标题直接关联' : '正文或话题关联') : '文字未确认，图片关联待复核',
    evidence: confirmed ? matches.join(' + ') : '由关键词搜索命中，正文及标题未同时命中必要词组',
    is_nearby_recipe: food === '焦糖脆皮吐司' && confirmed && !/脆皮|脆壳/.test(s)
  };
}

