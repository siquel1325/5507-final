import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {foods,relevance} from './annotations.mjs';
import {parseCount} from './collector_helpers.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const out=process.env.XHS_WORK_DIR || path.resolve(root,'../运行结果');
await fs.mkdir(out,{recursive:true});
const raw=JSON.parse(await fs.readFile(path.resolve(root,'../../数据集/01_采集原始数据.json'),'utf8'));
const read=async n=>raw[n];
const [cards,details,authors,comments]=await Promise.all(['cards','details','authors','comments'].map(read));
const dm=new Map(details.map(d=>[d.note_id,d])),am=new Map(authors.map(a=>[a.author_id,a]));
const normalize=s=>String(s||'').normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\u200B\uFEFF]/g,'').replace(/[ \t]+/g,' ').trim();
const prose=s=>normalize(s).replace(/#[^#\n]*?\[话题\]#/g,'').replace(/#[^\s#]+/g,'');
const typeRules=[['测评对比',/测评|评测|实测|对比|试吃|打分/],['教程复刻',/教程|配方|做法|复刻|食谱|自制/],['探店攻略',/探店|打卡|攻略|点单|排队|营业时间|路线/],['联名周边',/联名|周边|徽章|冰箱贴|杯套|贴纸/],['资讯讨论',/官宣|上新|新品|爆火原因|传播|新闻|舆论/],['求助提问',/求助|求问|好吃吗|好喝吗|怎么买|哪里买|求推荐/]];
const concernRules=[['口味口感',/口感|味道|好吃|难吃|好喝|难喝|太甜|太腻|酥脆/],['价格份量',/价格|性价比|太贵|便宜|份量|分量|到手价|\d+元/],['外观拍照',/颜值|出片|拍照|好看|造型|外观/],['购买体验',/排队|缺货|售罄|补货|下单|购买|服务态度/],['联名收藏',/联名|周边|收藏价值|徽章|冰箱贴|杯套/],['制作方法',/教程|配方|做法|复刻|自制|制作步骤/]];
const matches=(text,rules)=>rules.flatMap(([label,re])=>{const m=text.match(re);return m?[{label,evidence:m[0]}]:[];});
const records=new Map(),relations=[],stats=[];
for(const food of foods.slice(0,5)){
  // Reproduce the existing workbook's cohort. Cleaning does not broaden sampling.
  const unique=new Map(cards.filter(c=>c.keyword===food).map(c=>[c.note_id,c]));
  const picked=[...unique.values()].map(c=>({c,d:dm.get(c.note_id)})).filter(x=>x.d?.status==='loaded'&&x.d.type==='normal'&&parseCount(x.d.likes_raw)>100&&relevance(food,x.d.title,x.d.body_raw).text_supported).sort((a,b)=>parseCount(b.d.likes_raw)-parseCount(a.d.likes_raw)).slice(0,150);
  for(const {c,d} of picked){
    const text=prose(d.title)+'\n'+prose(d.body_raw);
    const supported=relevance(food,prose(d.title),prose(d.body_raw)).text_supported;
    relations.push({note_id:d.note_id,keyword:food,status:supported?'正文直接关联（规则初判）':'待复核：关联可能仅在话题标签',evidence:relevance(food,prose(d.title),prose(d.body_raw)).evidence,reviewed:false});
    if(records.has(d.note_id))continue;
    const a=am.get(d.author_url?.match(/profile\/([^?]+)/)?.[1]);
    const commercialText=text.replace(/(?:无|没|非|不是|拒绝|不接|没有|并非)\s*(?:任何)?\s*(?:广告|推广|商业合作)/g,'');
    const promotion=matches(commercialText,[['合作自述线索',/品牌合作|商业合作|付费合作|广告合作|受邀探店|赞助内容/],['导购导流线索',/购买链接|商品链接|小黄车|购物车|私信.{0,8}(购买|下单|咨询)|代购|接单/],['促销线索',/优惠券|领券|折扣|满减|买一送一|限时|团购/]]);
    if((a?.verification||'').includes('#company'))promotion.push({label:'主页企业认证线索',evidence:'采集的主页认证字段含 #company；不等于本篇广告'});
    let url=c.source_url||d.url;
    try{const old=new URL(url),u=new URL('https://www.xiaohongshu.com/discovery/item/'+d.note_id);for(const [k,v] of Object.entries({source:'webshare',xhsshare:'pc_web'}))u.searchParams.set(k,v);if(old.searchParams.get('xsec_token'))u.searchParams.set('xsec_token',old.searchParams.get('xsec_token'));url=u.toString();}catch{}
    const counts={likes:parseCount(d.likes_raw),collects:parseCount(d.collects_raw),comments:parseCount(d.comments_raw),shares:parseCount(d.shares_raw),followers:parseCount(a?.stats?.find(s=>s.label==='粉丝')?.value)};
    records.set(d.note_id,{note_id:d.note_id,title:normalize(d.title),body:normalize(d.body_raw),body_for_analysis:prose(d.body_raw),title_raw:d.title||'',body_raw:d.body_raw||'',url,author_name:d.author_name||c.author_name,author_url:d.author_url||c.author_url,published_at_iso:d.published_at_iso||null,published_raw:d.published_raw||'',captured_at:d.captured_at||null,tags:d.tags||[],...counts,counts_raw:{likes:d.likes_raw,collects:d.collects_raw,comments:d.comments_raw,shares:d.shares_raw},content_types:matches(text,typeRules),consumer_topics:matches(text,concernRules),promotion_signals:promotion,missing_fields:[...(!d.title?['标题']:[]),...(!d.body_raw?['正文']:[]),...Object.entries(counts).filter(([,v])=>v===null).map(([k])=>k)],annotation_status:'规则初标，未经逐条人工复核',reviewed:false});
  }
  stats.push({keyword:food,input:picked.length,review:relations.filter(r=>r.keyword===food&&r.status.startsWith('待复核')).length});
}
const ids=new Set(records.keys()),cm=new Map();let commentDuplicates=0;
for(const c of comments){if(!ids.has(c.note_id))continue;const key=c.comment_id?c.note_id+':'+c.comment_id:JSON.stringify([c.note_id,c.parent_comment_id,c.text,c.date_raw]);if(cm.has(key)){commentDuplicates++;continue;}cm.set(key,{note_id:c.note_id,comment_id:c.comment_id||null,parent_comment_id:c.parent_comment_id||null,is_reply:c.is_reply,text_raw:c.text,text:normalize(c.text),likes:parseCount(c.likes_raw),likes_raw:c.likes_raw,date_raw:c.date_raw,captured_at:c.captured_at,sampling_rule:c.sampling_rule||'详情页初始加载评论及回复，未展开更多'});}
assert.equal(relations.length,590,'Existing workbook cohort changed');
assert.equal(new Set(relations.map(r=>r.keyword+':'+r.note_id)).size,relations.length);
assert([...records.values()].every(r=>r.body_raw===(dm.get(r.note_id).body_raw||'')));
assert([...cm.values()].every(c=>ids.has(c.note_id)));
const summary={version:'2026-11-14-site-clean-v1',source:'五关键词16字段表的同一筛选口径；从原始JSON重建',group_records:relations.length,unique_notes:records.size,cross_group_duplicates:relations.length-records.size,excluded:0,review_relations:relations.filter(r=>r.status.startsWith('待复核')).length,unique_comments:cm.size,duplicate_comment_records_removed:commentDuplicates,groups:stats,checks:'通过：590条口径一致、组内ID唯一、原文保留、评论可关联',limitations:['规则初标并非人工审核结论；不确定关联暂不进入正式主题统计','不计算广告概率、好评率、销量或转化率','沿用大于100赞采样，不代表全平台；组间样本量不可用于热度排名','评论只覆盖已加载内容，点赞缺失不当成0；本轮未联网核验链接']};
for(const [name,value] of Object.entries({'网站笔记数据.json':[...records.values()],'关键词关联与待复核.json':relations,'评论清洗数据.json':[...cm.values()],'清洗统计.json':summary}))await fs.writeFile(path.join(out,name),JSON.stringify(value,null,2),'utf8');
const report=`# 网站数据清洗结果\n\n目标：让餐饮商家查询热点案例、消费者关注点和内容参考。\n\n本轮完成自动基础清洗和规则初标，尚未逐条人工复核。原始表格、原始JSON均未修改。\n\n## 规则\n\n1. 不设字数、图片数量、粉丝数限制；推广内容保留。\n2. 笔记按ID去重；跨关键词关系单独保存，网站全站统计按唯一笔记计数。\n3. 标题正文统一空白和换行，保存原文；仅分析文本去话题标签。\n4. 相关性：去掉话题标签后仍命中必要词组，标为正文直接关联（规则初判）；否则待复核。关键词出现不保证主题以该产品为主。\n5. 内容类型、消费关注点、推广线索均为多选规则标签，每个标签保留命中文字，不强行判断情绪或广告真实性。\n6. 缺失留空，不能当0；保留原日期和采集时间，不推算相对日期。\n7. 评论按笔记ID及评论ID去重，保留回复关系和原文，暂不打正负面分。\n\n## 数量\n\n|关键词|原组记录|待复核|\n|---|---:|---:|\n${stats.map(s=>`|${s.keyword}|${s.input}|${s.review}|`).join('\n')}\n\n共${relations.length}条关键词关联，${records.size}篇唯一笔记；明确排除0条；${summary.review_relations}条关联待复核。评论保留${cm.size}条，合并重复记录${commentDuplicates}条。\n\n## 网站使用方式\n\n网站笔记数据.json：按note_id唯一的笔记及初步标签。\n关键词关联与待复核.json：各案例与笔记的对应关系，可筛选待复核。\n评论清洗数据.json：评论原文与回复关系，供后续案例分析使用。\n\n暂时用正文直接关联的内容做案例探索；正式发布分析前复核代表笔记与所用结论。待复核内容暂不计入结论统计。没有命中标签代表规则未识别，不代表没有该特征。\n\n${summary.limitations.map(s=>'- '+s).join('\n')}\n\n校验：${summary.checks}。\n`;
await fs.writeFile(path.join(out,'清洗说明.md'),report,'utf8');
console.log(JSON.stringify(summary,null,2));
