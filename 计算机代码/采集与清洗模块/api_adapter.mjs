import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { foods } from './annotations.mjs';
import { parseCount } from './collector_helpers.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const read=name=>{const p=path.join(dir,name+'.json');if(fs.existsSync(p))return JSON.parse(fs.readFileSync(p,'utf8'));const raw=JSON.parse(fs.readFileSync(path.join(dir,'../../数据集/01_采集原始数据.json'),'utf8'));if(!(name in raw))throw new Error('No saved table: '+name);return raw[name];};
const write = (name, rows) => fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(rows, null, 2), 'utf8');
const mode = process.argv[2];
if (mode === 'queue') {
  const cards = read('cards'), details = new Map(read('details').map(d => [d.note_id, d]));
  let failed = []; try { failed = read('api_failures'); } catch {}
  const failedIds = new Set(failed.map(r => r.note_id));
  const queue = new Map();
  const stats = [];
  for (const food of foods) {
    const candidates = cards.filter(c => c.keyword === food && parseCount(c.likes_raw) > 100).sort((a,b)=>parseCount(b.likes_raw)-parseCount(a.likes_raw));
    const ready = candidates.filter(c => {const d=details.get(c.note_id);return d?.status==='loaded'&&d.type==='normal'&&parseCount(d.likes_raw)>100;});
    stats.push({food,ready:ready.length,candidates:candidates.length});
    if (ready.length >= 150) continue;
    for (const c of candidates) {
      const d=details.get(c.note_id);
      if (d?.status==='loaded' && parseCount(d.likes_raw)>100 || failedIds.has(c.note_id)) continue;
      queue.set(c.note_id,c);
    }
  }
  console.log(JSON.stringify({cards:queue.size,stats,queue:[...queue.values()].slice(0,5)}));
} else if (mode === 'merge') {
  const packet = JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  const details = new Map(read('details').map(d=>[d.note_id,d]));
  let failed=[];try{failed=read('api_failures');}catch{}
  for(const item of packet){
    if(item.error){failed.push({note_id:item.note_id,source_url:item.url,error:item.error,captured_at:item.captured_at});continue;}
    const n=item.note;
    if(n.noteId!==item.note_id)throw new Error('note_id mismatch');
    const old=details.get(item.note_id);
    const imageUrls=(n.imageList||[]).map(i=>i.urlDefault||i.infoList?.find(x=>x.imageScene==='WB_DFT')?.url||i.infoList?.[0]?.url).filter(Boolean);
    const aid=n.user?.userId||'';
    const au=aid?'https://www.xiaohongshu.com/user/profile/'+aid+(n.user?.xsecToken?'?xsec_token='+encodeURIComponent(n.user.xsecToken)+'&xsec_source=pc_user':''):'';
    details.set(item.note_id,{
      status:'loaded',note_id:item.note_id,url:item.url,type:n.type,title:n.title||'',body_raw:n.desc||'',
      tags:(n.tagList||[]).map(t=>'#'+t.name),published_raw:item.published_display||'',
      published_epoch_ms:n.time||null,published_at_iso:n.time?new Date(n.time).toISOString():'',
      updated_epoch_ms:n.lastUpdateTime||null,author_name:n.user?.nickname||'',author_url:au,
      image_urls:imageUrls,image_fraction:item.image_fraction||'',image_count_public:(n.imageList||[]).length,
      image_dimensions:(n.imageList||[]).map(i=>({width:i.width,height:i.height})),
      likes_raw:String(n.interactInfo?.likedCount??''),collects_raw:String(n.interactInfo?.collectedCount??''),
      comments_raw:String(n.interactInfo?.commentCount??''),shares_raw:String(n.interactInfo?.shareCount??''),
      comments:old?.comments||[],captured_at:item.captured_at,
      data_source:'小红书公开HTML内嵌业务数据；非商业投放后台',
      body_source_format:'公开note.desc原文，可能包含平台话题标记',
      comment_sampling_status:old?.comments?.length?'保留既有浏览器初始加载采样':'本次读取HTML详情，未另外加载评论正文',
      public_ip_location:n.ipLocation||'',seo_date_used:false
    });
  }
  write('details',[...details.values()]);write('api_failures',failed);
  console.log(JSON.stringify({details:details.size,api_failures:failed.length,batch:packet.length}));
}
