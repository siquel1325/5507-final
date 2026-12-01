import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCount, readDetail } from './collector_helpers.mjs';
import { foods, relevance } from './annotations.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
async function load(name, fallback) {
  try { return JSON.parse(await fs.readFile(path.join(dir, name), 'utf8')); }
  catch { const raw=JSON.parse(await fs.readFile(path.join(dir,'../../数据集/01_采集原始数据.json'),'utf8')); return raw[name.replace('.json','')]; }
}
export async function initialize(tab) {
  const cards = await load('cards.json', 'checkpoint_cards.json');
  const details = await load('details.json', 'checkpoint_details.json');
  const authors = await load('authors.json', 'checkpoint_authors.json');
  const comments = await load('comments.json', 'checkpoint_comments.json');
  const state = { tab, cards, details: new Map(details.map(d => [d.note_id, d])), authors: new Map(authors.map(a => [a.author_id, a])), comments: new Map(comments.map(c => [c.note_id + '|' + c.comment_id, c])), failures: [], blocked: false };
  await save(state);
  return state;
}
export async function save(s) {
  for (const [name, rows] of [['details', [...s.details.values()]], ['authors', [...s.authors.values()]], ['comments', [...s.comments.values()]], ['failures', s.failures]]) {
    await fs.writeFile(path.join(dir, name + '.json'), JSON.stringify(rows, null, 2), 'utf8');
  }
}
export function counts(s) {
  return foods.map(food => {
    const candidates = s.cards.filter(c => c.keyword === food && parseCount(c.likes_raw) > 100);
    const opened = candidates.filter(c => s.details.get(c.note_id)?.status === 'loaded');
    const eligible = opened.filter(c => {
      const d = s.details.get(c.note_id);
      return d.type === 'normal' && parseCount(d.likes_raw) > 100 && relevance(food, d.title, d.body_raw).text_supported;
    });
    return { food, candidates: candidates.length, opened: opened.length, text_related_over100: eligible.length, remaining_to150: Math.max(0, 150 - eligible.length) };
  });
}
export async function batchDetails(s, limit = 10, milliseconds = 42000) {
  const started = Date.now();
  const byId = new Map();
  for (const food of foods) {
    const ready = s.cards.filter(c => c.keyword === food && s.details.get(c.note_id)?.status === 'loaded' && s.details.get(c.note_id)?.type === 'normal' && parseCount(s.details.get(c.note_id)?.likes_raw) > 100);
    if (ready.length >= 150) continue;
    const candidates = s.cards.filter(c => c.keyword === food && parseCount(c.likes_raw) > 100)
      .sort((a, b) => Number(relevance(food, b.title).text_supported) - Number(relevance(food, a.title).text_supported) || parseCount(b.likes_raw) - parseCount(a.likes_raw));
    for (const c of candidates) {
      const old = s.details.get(c.note_id);
      if (old?.status === 'loaded' && (parseCount(old.likes_raw) > 100 || parseCount(c.likes_raw) <= 100)) continue;
      if (old?.status === 'unavailable') continue;
      if (!byId.has(c.note_id)) byId.set(c.note_id, c);
    }
  }
  let saved = 0;
  const results = [];
  for (const c of byId.values()) {
    if (saved >= limit || Date.now() - started >= milliseconds || s.blocked) break;
    try {
      await s.tab.goto(c.source_url);
      try {
        await s.tab.playwright.locator('#noteContainer').waitFor({ state: 'attached', timeoutMs: 9000 });
        await s.tab.playwright.locator('.engage-bar .chat-wrapper .count').waitFor({ state: 'attached', timeoutMs: 8000 });
      } catch {}
      const d = await readDetail(s.tab);
      const actualId = d.url?.match(/\/(?:explore|search_result)\/([^?]+)/)?.[1];
      if (actualId && actualId !== c.note_id) throw new Error('detail_url_note_id_mismatch');
      const now = new Date().toISOString();
      s.details.set(c.note_id, { ...d, note_id: c.note_id, captured_at: now });
      for (const cm of d.comments || []) s.comments.set(c.note_id + '|' + cm.comment_id, { note_id: c.note_id, keyword: c.keyword, source_url: c.source_url, sampling_rule: '详情页初始加载评论及回复，未展开更多', captured_at: now, ...cm });
      s.blocked = d.status !== 'loaded' && /安全验证|访问频繁|300013|请完成验证|登录后/.test(d.page_text || '');
      results.push({ food: c.keyword, id: c.note_id, status: d.status, type: d.type, related: relevance(c.keyword, d.title, d.body_raw).text_supported });
      saved++;
      await save(s);
    } catch (e) {
      s.failures.push({ note_id: c.note_id, source_url: c.source_url, captured_at: new Date().toISOString(), error: String(e) });
      await save(s);
      break;
    }
  }
  return { processed: saved, details_saved: s.details.size, comments_saved: s.comments.size, blocked: s.blocked, last_results: results.slice(-3), counts: counts(s) };
}

export async function batchAuthors(s, limit = 12, milliseconds = 42000) {
  const start = Date.now();
  const queue = new Map();
  for (const d of s.details.values()) {
    const id = d.author_url?.match(/profile\/([^?]+)/)?.[1];
    if (id && !s.authors.has(id)) queue.set(id, { author_id: id, author_url: d.author_url });
  }
  let saved = 0;
  for (const a of queue.values()) {
    if (saved >= limit || Date.now() - start >= milliseconds || s.blocked) break;
    try {
      await s.tab.goto(a.author_url);
      try { await s.tab.playwright.locator('#userPageContainer .user-interactions').waitFor({ state: 'attached', timeoutMs: 9000 }); } catch {}
      const d = await s.tab.playwright.evaluate(() => ({
        url: location.href, name: document.querySelector('#userPageContainer .user-name')?.textContent || '',
        stats: Array.from(document.querySelectorAll('#userPageContainer .user-interactions .clickable')).map(e => ({ label: e.querySelector('.shows')?.textContent || '', value: e.querySelector('.count')?.textContent || '' })),
        verification: document.querySelector('#userPageContainer .verify-icon use')?.getAttribute('href') || ''
      }));
      s.authors.set(a.author_id, { ...a, ...d, captured_at: new Date().toISOString(), status: d.stats.length ? 'loaded' : 'unavailable' });
      saved++;
      await save(s);
    } catch (e) { s.failures.push({ author_id: a.author_id, error: String(e), captured_at: new Date().toISOString() }); await save(s); break; }
  }
  return { saved, authors_saved: s.authors.size, pending_authors: queue.size - saved };
}

export async function batchParallel(s, tabs, limit = 45, milliseconds = 46000) {
  const start = Date.now(), queue = new Map();
  for (const food of foods) {
    const candidates = s.cards.filter(c=>c.keyword===food && parseCount(c.likes_raw)>100).sort((a,b)=>parseCount(b.likes_raw)-parseCount(a.likes_raw));
    const ready = candidates.filter(c=>{const d=s.details.get(c.note_id);return d?.status==='loaded'&&d.type==='normal'&&parseCount(d.likes_raw)>100;});
    if(ready.length>=150)continue;
    for(const c of candidates){const d=s.details.get(c.note_id);if(d?.status==='loaded'||d?.status==='unavailable')continue;queue.set(c.note_id,c);}
  }
  const work=[...queue.values()].slice(0,limit);let cursor=0,processed=0;
  await Promise.all(tabs.map(async tab=>{
    while(cursor<work.length && Date.now()-start<milliseconds && !s.blocked){
      const c=work[cursor++];
      try{
        await tab.goto(c.source_url);
        try{await tab.playwright.locator('#noteContainer').waitFor({state:'attached',timeoutMs:9000});await tab.playwright.locator('.engage-bar .chat-wrapper .count').waitFor({state:'attached',timeoutMs:8000});}catch{}
        const d=await readDetail(tab), now=new Date().toISOString();
        const actual=d.url?.match(/\/(?:explore|search_result)\/([^?]+)/)?.[1];
        if(actual && actual!==c.note_id)throw new Error('note_id_mismatch');
        s.details.set(c.note_id,{...d,note_id:c.note_id,captured_at:now});
        for(const cm of d.comments||[])s.comments.set(c.note_id+'|'+cm.comment_id,{note_id:c.note_id,keyword:c.keyword,source_url:c.source_url,sampling_rule:'详情页初始加载评论及回复；未展开更多',captured_at:now,...cm});
        if(d.status!=='loaded' && /安全验证|访问频繁|300013|请完成验证/.test(d.page_text||''))s.blocked=true;
        processed++;
      }catch(e){s.failures.push({note_id:c.note_id,error:String(e),captured_at:new Date().toISOString()});break;}
    }
  }));
  await save(s);
  return {processed,total:s.details.size,blocked:s.blocked,counts:counts(s)};
}
