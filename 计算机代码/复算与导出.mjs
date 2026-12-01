import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {parseCount} from './采集与清洗模块/collector_helpers.mjs';
import {foods,relevance} from './采集与清洗模块/annotations.mjs';
import {share,plain,score,keywords} from './采集与清洗模块/field_processing.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const input=JSON.parse(await fs.readFile(path.join(here,'../数据集/01_采集原始数据.json'),'utf8'));
const dest=process.argv[2]?path.resolve(process.argv[2]):path.join(here,'../数据集');
await fs.mkdir(dest,{recursive:true});
const work=await fs.mkdtemp(path.join(os.tmpdir(),'xhs5507-'));
process.env.XHS_WORK_DIR=work;
await import('./采集与清洗模块/clean_for_site.mjs');
const read=async name=>JSON.parse(await fs.readFile(path.join(work,name),'utf8'));
const notes=await read('网站笔记数据.json'),relations=await read('关键词关联与待复核.json'),comments=await read('评论清洗数据.json');
const rm=new Map(relations.map(r=>[r.note_id,r]));
const main=id=>!rm.get(id).status.startsWith('待复核');
const cm=new Map();for(const c of comments)cm.set(c.note_id,(cm.get(c.note_id)||0)+1);
const dm=new Map(input.details.map(d=>[d.note_id,d]));
const am=new Map(input.authors.map(a=>[a.author_id,a]));
const rawcm=new Map();for(const c of input.comments){if(!rawcm.has(c.note_id))rawcm.set(c.note_id,[]);rawcm.get(c.note_id).push(c);}
const source_scores=Object.fromEntries(notes.map(n=>[n.note_id,score(dm.get(n.note_id))]));
function value(v){if(v===null||v===undefined)return '';if(typeof v==='boolean')return v?'True':'False';return String(v);}
async function csv(name,header,rows){const q=v=>'"'+value(v).replaceAll('"','""')+'"';await fs.writeFile(path.join(dest,name),'\ufeff'+[header,...rows].map(r=>r.map(q).join(',')).join('\r\n')+'\r\n','utf8');}
const nh=['笔记ID','主题','相关性规则状态','用于初步分析','人工复核状态','规则命中依据','标题原文','去话题标题','正文原文','规范化正文','去话题正文','作者昵称','作者主页链接','发布时间原文','完整发布时间','采集时间','原帖链接','点赞量','收藏量','平台显示评论量','转发量','作者粉丝数','点赞原始显示值','收藏原始显示值','评论原始显示值','转发原始显示值','话题标签','内容类型及命中依据','消费关注点及命中依据','推广线索及命中依据','缺失字段','已采评论与回复数','原表营销感评分（1-5）'];
const prose=s=>String(s||'').replace(/#[^#\n]*?\[话题\]#/g,'').replace(/#[^\s#]+/g,'');
const list=xs=>(xs||[]).map(x=>`${x.label}：${x.evidence}`).join('；');
const nrows=notes.map(n=>[n.note_id,rm.get(n.note_id).keyword,main(n.note_id)?'通过规则初判':'待复核',main(n.note_id)?'是':'否','未经逐条人工复核',rm.get(n.note_id).evidence,n.title_raw,prose(n.title),n.body_raw,n.body,n.body_for_analysis,n.author_name,n.author_url,n.published_raw,n.published_at_iso,n.captured_at,n.url,n.likes,n.collects,n.comments,n.shares,n.followers,n.counts_raw.likes,n.counts_raw.collects,n.counts_raw.comments,n.counts_raw.shares,(n.tags||[]).join('；'),list(n.content_types),list(n.consumer_topics),list(n.promotion_signals),(n.missing_fields||[]).join('；'),cm.get(n.note_id)||0,source_scores[n.note_id]]);
const ch=['评论ID','父评论ID','笔记ID','主题','所属笔记用于初步分析','评论层级','评论原文','规范化评论','评论点赞数','点赞原始显示值','评论日期原文','采集时间','采样范围'];
const crows=comments.map(c=>[c.comment_id,c.parent_comment_id,c.note_id,rm.get(c.note_id).keyword,main(c.note_id)?'是':'否',c.is_reply?'回复':'评论',c.text_raw,c.text,c.likes,c.likes_raw,c.date_raw,c.captured_at,c.sampling_rule]);
const headers=['主题','序号','标题','前端链接','作者昵称','作者主页链接','发布时间','点赞量','评论量','收藏量','转发量','作者粉丝数','文案','文案字数','带tag名称','高赞评论关键词','营销感评分（1-5）'];
const before=[];const stages=[];
for(const food of foods.slice(0,5)){
 const unique=new Map(input.cards.filter(c=>c.keyword===food).map(c=>[c.note_id,c]));
 const loaded=[...unique.values()].map(c=>({c,d:dm.get(c.note_id)})).filter(x=>x.d?.status==='loaded');
 const eligible=loaded.filter(x=>x.d.type==='normal'&&parseCount(x.d.likes_raw)>100&&relevance(food,x.d.title,x.d.body_raw).text_supported).sort((a,b)=>parseCount(b.d.likes_raw)-parseCount(a.d.likes_raw));
 const picked=eligible.slice(0,150);
 stages.push({主题:food,搜索候选:unique.size,取得详情:loaded.length,符合采集条件:eligible.length,入选:picked.length});
 picked.forEach(({c,d},i)=>{const id=d.author_url?.match(/profile\/([^?]+)/)?.[1]||'';const a=am.get(id);const f=a?.stats?.find(s=>s.label==='粉丝')?.value;before.push([food,i+1,d.title,share(c,d),d.author_name||c.author_name,d.author_url||c.author_url,d.published_at_iso?new Date(d.published_at_iso).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}):d.published_raw,parseCount(d.likes_raw),parseCount(d.comments_raw),parseCount(d.collects_raw),parseCount(d.shares_raw),f?parseCount(f):null,d.body_raw,[...plain(d.body_raw)].length,(d.tags||[]).join('；'),keywords(d.note_id,rawcm),score(d)]);});
}
const ids=new Set(notes.map(n=>n.note_id));
const rawcomments=input.comments.filter(c=>ids.has(c.note_id));
await csv('02_笔记_清洗前.csv',headers,before);
await csv('03_评论_清洗前.csv',['笔记ID','评论ID','父评论ID','是否回复','评论原文','点赞原始显示值','日期原文','采集时间','采样范围'],rawcomments.map(c=>['note_id','comment_id','parent_comment_id','is_reply','text','likes_raw','date_raw','captured_at','sampling_rule'].map(k=>c[k])));
await csv('04_笔记_清洗后.csv',nh,nrows);
await csv('05_评论_清洗后.csv',ch,crows);
await csv('06_笔记_分析样本.csv',nh,nrows.filter(r=>r[3]==='是'));
assert.equal(before.length,590);assert.equal(rawcomments.length,6979);assert.equal(nrows.length,590);assert.equal(crows.length,6979);assert.equal(nrows.filter(r=>r[3]==='是').length,535);
console.log(JSON.stringify({采集步骤:stages,清洗前笔记:before.length,清洗后笔记:nrows.length,分析笔记:535,待复核:55,清洗前评论:rawcomments.length,清洗后评论:crows.length},null,2));
