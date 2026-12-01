import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const work=process.env.XHS_WORK_DIR || path.join(here,'运行结果');
const read=async p=>JSON.parse(await fs.readFile(path.join(work,p),'utf8'));
const raw=JSON.parse(await fs.readFile(path.join(here,'../数据集/01_采集原始数据.json'),'utf8'));
const [notes,relations,comments]=await Promise.all(['网站笔记数据.json','关键词关联与待复核.json','评论清洗数据.json'].map(read));
const cards=raw.cards;
const cm=new Map(),covers=new Map(cards.map(c=>[c.note_id,c.cover_url]));
for(const c of comments){if(!cm.has(c.note_id))cm.set(c.note_id,[]);cm.get(c.note_id).push(c);}
const groups=[...new Set(relations.map(r=>r.keyword))];
const insights=[
 {headline:'把饮品做成可以挖着吃的甜品',angle:'产品形态创新',summary:'样本出现果肉、小料和DIY吃法讨论，可从口感层次与食用方式寻找产品和选题方向。',action:'做一组“小料搭配＋食用方式”的实拍内容，说明份量和加料后的价格。',caution:'不同品牌、不同加料组合体验不同，不能把某一篇测评当成统一产品表现。',queries:['口味口感','制作方法'],evidence:['茶百道固体杨枝甘露','全网爆火🔥固体杨枝甘露千层版‼️附教程㊙️']},
 {headline:'一份小吃，也是一场到店体验',angle:'门店体验与人物传播',summary:'笔记中既有口味评价，也有排队、合影和人物故事。门店内容可以同时记录产品与服务体验。',action:'参考探店笔记，整理排队时段、购买流程和现场互动，让用户知道到店会经历什么。',caution:'人物话题带来的互动不等于鸡排的购买转化；热门事件也可能引来大量旁观讨论。',queries:['购买体验','外观拍照'],evidence:['吃鸡排忘付钱了 (*꒦ິ⌓꒦ີ)','出片了 鸡排哥']},
 {headline:'新鲜感之外，还要回答值不值',angle:'口感与价格预期',summary:'样本中可见奶香、糖壳、果酸与价格讨论。适合把新奇外观转化成清楚的口味和价格说明。',action:'用切面展示奶皮与水果搭配，明确一串价格、大小及甜度特点，尝试口味对比内容。',caution:'样本包含不同门店、价格和水果组合，不能据此得出统一售价或整体好评率。',queries:['口味口感','价格份量'],evidence:['奶皮子糖葫芦买了就是血亏','在济南！奶皮子糖葫芦，一串9.9元起！']},
 {headline:'联名的内容，不止一杯饮品',angle:'周边与参与感',summary:'现有笔记覆盖周边、杯子改造、壁纸和二次创作。联名研究需要把产品体验与收藏、创作内容分开看。',action:'参考周边展示和创意改造案例，设计一组开箱、使用或拍照内容，而不是只重复官宣。',caution:'IP内容的点赞不等于饮品销量；参考表达方式时，需尊重角色与品牌的知识产权。',queries:['联名收藏','外观拍照'],evidence:['喜茶Chiikawa联名杯子才是坠该拿的','在喜茶打工的宝宝们🍵']},
 {headline:'反差造型吸引注意，口感决定体验',angle:'跨界新品与食用体验',summary:'“喝拉面”的反差、芒果拉面的口感和联名包材共同出现。传播切入点与实际食用感受值得分开研究。',action:'做一次展示搅拌、入口和融化变化的实测，说明冷饮、热饮及食用时机的差别。',caution:'这是采集时的新品样本，观察时间较短；不能用一时互动预测长期销量。',queries:['口味口感','联名收藏'],evidence:['喜茶拉面我已严肃品鉴！','用灵感重新想象拉面']}
];
const data=notes.map(n=>{const rr=relations.filter(r=>r.note_id===n.note_id);return {id:n.note_id,title:n.title||'未提供标题',body:n.body,author:n.author_name,url:n.url,cover:covers.get(n.note_id)||'',date:n.published_raw,likes:n.likes,saves:n.collects,replies:n.comments,types:n.content_types.map(t=>t.label),topics:n.consumer_topics.map(t=>t.label),promotion:n.promotion_signals,groups:rr.map(r=>r.keyword),main:rr.some(r=>!r.status.startsWith('待复核')),comments:(cm.get(n.note_id)||[]).sort((a,b)=>(b.likes??-1)-(a.likes??-1)).slice(0,5).map(c=>({text:c.text,likes:c.likes,reply:c.is_reply})),loadedComments:(cm.get(n.note_id)||[]).length};});
const cases=groups.map((name,i)=>{const ns=data.filter(n=>n.main&&n.groups.includes(name));const topics={};for(const n of ns)for(const t of n.topics)topics[t]=(topics[t]||0)+1;return {name,index:i,count:ns.length,total:data.filter(n=>n.groups.includes(name)).length,topics:Object.entries(topics).sort((a,b)=>b[1]-a[1]),...insights[i],evidence:insights[i].evidence.map(title=>ns.find(n=>n.title===title)?.id).filter(Boolean)};});
await fs.mkdir(work,{recursive:true});
await fs.writeFile(path.join(work,'data.js'),'window.FOOD_DATA='+JSON.stringify({notes:data,cases,meta:{date:'2026-11-14',total:590,main:535,comments:6979}}).replace(/</g,'\\u003c')+';');
console.log(JSON.stringify({notes:data.length,main:data.filter(n=>n.main).length,cases:cases.map(c=>({name:c.name,count:c.count,evidence:c.evidence.length}))}));
