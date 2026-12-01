from pathlib import Path
from collections import Counter
import csv, json, sys, re
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent.parent
DATA=ROOT/'数据集'
OUT=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parent/'运行结果'
OUT.mkdir(parents=True,exist_ok=True)
def load(name):
    with (DATA/name).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
notes=load('04_笔记_清洗后.csv');comments=load('05_评论_清洗后.csv')
rels=[{'keyword':n['主题'],'status':n['相关性规则状态']} for n in notes]
groups=list(dict.fromkeys(n['主题'] for n in notes))
topics=Counter()
for n in notes:
    if n['用于初步分析']=='是':
        for label in n['消费关注点及命中依据'].split('；'):
            if label:topics[label.split('：',1)[0]]+=1
summary={'笔记':len(notes),'规则通过':sum(n['用于初步分析']=='是' for n in notes),'待复核':sum(n['用于初步分析']=='否' for n in notes),'评论与回复':len(comments),'有评论的笔记':len({c['笔记ID'] for c in comments}),'关注点命中篇数':dict(topics)}
raw=json.loads((DATA/'01_采集原始数据.json').read_text(encoding='utf-8'))
dm={d['note_id']:d for d in raw['details']}
rules=[['固体','杨枝甘露'],['景德镇|鸡排哥','鸡排|鸡排哥'],['奶皮','糖葫芦|冰糖葫芦'],['喜茶|heytea','chiikawa|吉伊|乌萨奇|小八|吉伊卡哇'],['喜茶|heytea|生打椰','拉面|杯面|合味道|芒果面']]
def number(s):
    m=re.search(r'([\d.]+)\s*(万|千|[wWkK])?',str(s or '').replace(',',''))
    return float(m[1])*{'万':10000,'千':1000,'w':10000,'W':10000,'k':1000,'K':1000}.get(m[2],1) if m else None
stages=[]
for group,patterns in zip(groups,rules):
    candidates={c['note_id']:c for c in raw['cards'] if c['keyword']==group}
    loaded=[dm[i] for i in candidates if i in dm and dm[i].get('status')=='loaded']
    eligible=[d for d in loaded if d.get('type')=='normal' and (number(d.get('likes_raw')) or 0)>100 and all(re.search(p,re.sub(r'\s','',(d.get('title','')+'\n'+d.get('body_raw','')).lower())) for p in patterns)]
    stages.append([len(candidates),len(loaded),len(eligible),min(150,len(eligible))])
collection_counts=[sum(s[i] for s in stages) for i in range(4)]
before_notes=load('02_笔记_清洗前.csv');before_comments=load('03_评论_清洗前.csv')
summary['采集步骤']=dict(zip(groups,stages))
(OUT/'统计结果.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
fontpath='C:/Windows/Fonts/msyh.ttc'
font=ImageFont.truetype(fontpath,27)
small=ImageFont.truetype(fontpath,23)
def chart(name,labels,vals,second=None,unit='数量'):
    im=Image.new('RGB',(1500,520),'white'); draw=ImageDraw.Draw(im)
    left=450; right=1280; maximum=max(vals)
    draw.text((left,5),unit,font=small,fill='#52616B')
    for i,(label,v) in enumerate(zip(labels,vals)):
        y=65+i*76
        draw.text((left-20,y+7),label,font=font,fill='#26343D',anchor='ra')
        end=left+(right-left)*v/maximum
        if second is None:
            draw.rectangle((left,y,end,y+38),fill='#235F7B' if i else '#91AAB8')
            txt=f'{v:,}'
        else:
            review=second[i]; mid=left+(right-left)*(v-review)/maximum
            draw.rectangle((left,y,mid,y+38),fill='#235F7B')
            draw.rectangle((mid,y,end,y+38),fill='#C79547')
            txt=f'{v-review} + {review} = {v}'
        draw.text((end+14,y+3),txt,font=small,fill='#26343D')
    if second is not None:
        draw.text((450,465),'蓝色：通过规则初判    橙色：待复核',font=small,fill='#52616B')
    im.save(OUT/name)
chart('collection.png',['搜索候选（关联记录）','已取得详情（关联记录）','符合采集条件（关联记录）','采集整理表（唯一笔记）'],collection_counts,unit='数量（篇 / 条）')
im=Image.new('RGB',(1500,530),'white'); draw=ImageDraw.Draw(im)
for start,title,labels,vals in [(0,'笔记（篇）',['清洗前','清洗后保留','可初步分析','待复核'],[len(before_notes),len(notes),summary['规则通过'],summary['待复核']]),(770,'同一590篇下的评论与回复（条）',['清洗前','清洗后'],[len(before_comments),len(comments)])]:
    draw.text((start+50,0),title,font=font,fill='#26343D')
    for i,(label,v) in enumerate(zip(labels,vals)):
        y=80+i*85; x=start+200; end=x+380*v/max(vals)
        draw.text((x-18,y+6),label,font=small,fill='#26343D',anchor='ra')
        draw.rectangle((x,y,end,y+40),fill=['#91AAB8','#235F7B','#3C907C','#C79547'][i])
        draw.text((end+14,y+5),f'{v:,}',font=small,fill='#26343D')
im.save(OUT/'cleaning.png')
totals=[sum(r['keyword']==g for r in rels) for g in groups]
reviews=[sum(r['keyword']==g and r['status'].startswith('待复核') for r in rels) for g in groups]
chart('themes.png',groups,totals,reviews,'笔记数量（篇）')

print(json.dumps(summary,ensure_ascii=False,indent=2))
