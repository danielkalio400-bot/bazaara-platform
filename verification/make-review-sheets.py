"""Lay out exact rendered app captures for QA; never synthesizes missing UI."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import hashlib,json
root=Path(__file__).resolve().parent
manifest=json.loads((root/'visual-manifest.json').read_text())
fontpath='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
font=lambda size:ImageFont.truetype(fontpath,size)
for row in manifest:
    sheet=Image.new('RGB',(2200,2600),'#edf1f6');d=ImageDraw.Draw(sheet)
    d.text((45,25),f'{row["number"]:02} | Bazaara Drive | {row["celebration"]}',font=font(40),fill='#102b50')
    d.text((45,87),'Actual app render • Eight Drive-hosted Settings routes • Fixture-based QA',font=font(24),fill='#34475b')
    d.text((45,127),'Security opens BazID separately: ninth screen and full seasonal artwork remain incomplete.',font=font(23),fill='#9b4300')
    for j,page in enumerate(['settings','communication','calendar','language','appearance','privacy','permissions','legal']):
        path=root/'screenshots'/f'{row["number"]:02}-{row["event"]}-{page}.png'
        image=Image.open(path).convert('RGB');image.thumbnail((500,1110),Image.Resampling.LANCZOS)
        x=40+(j%4)*540;y=200+(j//4)*1190
        d.text((x,y),page.title(),font=font(26),fill='#102b50');sheet.paste(image,(x,y+48))
    target=root/row['file'];target.parent.mkdir(exist_ok=True);sheet.save(target,dpi=(240,240))
    row['sha256']=hashlib.sha256(target.read_bytes()).hexdigest()
assert len(set(row['sha256'] for row in manifest))==24
master=Image.new('RGB',(2400,2100),'#edf1f6');d=ImageDraw.Draw(master)
d.text((35,20),'Bazaara Drive | 24-event QA overview',font=font(40),fill='#102b50')
d.text((35,75),'Actual app Settings renders; rich artwork and the external Security screen are not certified.',font=font(23),fill='#9b4300')
for i,row in enumerate(manifest):
    im=Image.open(root/row['file']);im.thumbnail((365,410),Image.Resampling.LANCZOS)
    x=25+(i%6)*395;y=135+(i//6)*485;master.paste(im,(x,y))
    words=f'{i+1:02} {row["celebration"]}'.split();lines=[];line=''
    for word in words:
        if d.textlength(line+' '+word,font=font(19))>370 and line:lines.append(line);line=word
        else:line=(line+' '+word).strip()
    lines.append(line)
    d.multiline_text((x,y+413),'\n'.join(lines),font=font(19),fill='#102b50',spacing=3)
master.save(root/'MASTER_QA_OVERVIEW.png',dpi=(200,200))
(root/'visual-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False))
print('Rebuilt and hash-checked 24 distinct eight-page QA sheets and numbered overview.')
