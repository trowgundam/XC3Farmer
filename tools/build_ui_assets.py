"""Convert inspected UI assets into web assets. Runs only against the local dump."""
from pathlib import Path
from PIL import Image
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
import struct, json, shutil, hashlib
root=Path(__file__).resolve().parents[1]/'Non-Git Resources'
out=root.parent/'XC3Farmer/wwwroot/ui';out.mkdir(exist_ok=True)
r=root/'ui-assets-decoded/menu/image'
provenance={}
def copy(name, dest=None):
 p=r/(name+'.png');d=out/(dest or p.name);shutil.copyfile(p,d);provenance[d.name]={'source':f'/menu/image/{name.rsplit(".",1)[0]}.wilay','imageIndex':int(name.rsplit('.',1)[1]),'sha256':hashlib.sha256(d.read_bytes()).hexdigest()}
for n in ['common_window_p','common_window_p2']:
 for i in range(9):copy(f'{n}.{i}')
for n in ['common_line09.0','icon_role.0','icon_role2.0','icon_gemlv.0','mnu137_gemcursor.0','mnu137_gemcursor_active.0','mnu_601_bg_all.0','common_check.1']:
 copy(n)
for i in range(3):copy(f'common_flame_craft.{i}')
# The rarity atlas stores gold and purple glows in 48px-wide tiles.
# Keep each tile's alpha gradient and base color, omitting its pale highlight.
# Repeating this strip across a row avoids stretching rounded corners.
rarity_atlas = Image.open(r/'icon_rarity.0.png').convert('RGBA')
for name, x in [('rare', 72), ('legendary', 120)]:
 filename = f'rarity-{name}.png'
 strip = rarity_atlas.crop((x, 0, x+1, 21))
 color = rarity_atlas.getpixel((x, 8))[:3]
 alpha = strip.getchannel('A')
 strip = Image.new('RGBA', strip.size, (*color, 0))
 strip.putalpha(alpha)
 strip.save(out/filename)
 provenance[filename] = {'source':'/menu/image/icon_rarity.wilay', 'imageIndex':0, 'crop':[x,0,x+1,21], 'colorSample':[x,8], 'conversion':'Original alpha gradient with the tile base color throughout, omitting the pale highlight.', 'sha256':hashlib.sha256((out/filename).read_bytes()).hexdigest()}
# Preserve the exported nine-slice edge/corner arrangement for CSS border-image.
for name,filename in [('common_window_p','window-fill.png'),('common_window_p2','window-frame.png')]:
 images=[Image.open(r/f'{name}.{i}.png').convert('RGBA') for i in range(9)]
 corner_w,corner_h=images[5].size
 canvas=Image.new('RGBA',(corner_w*2+80,corner_h*2+80))
 width,height=canvas.size
 for i,x,y,w,h in [(4,corner_w,corner_h,80,80),(0,corner_w,0,80,corner_h),(1,corner_w,height-corner_h,80,corner_h),(2,0,corner_h,corner_w,80),(3,width-corner_w,corner_h,corner_w,80),(5,0,0,corner_w,corner_h),(6,0,height-corner_h,corner_w,corner_h),(7,width-corner_w,0,corner_w,corner_h),(8,width-corner_w,height-corner_h,corner_w,corner_h)]:
  canvas.paste(images[i].resize((w,h),Image.Resampling.NEAREST),(x,y))
 canvas.save(out/filename)
 provenance[filename]={'source':f'/menu/image/{name}.wilay','conversion':'Nine-slice assembly','sha256':hashlib.sha256((out/filename).read_bytes()).hexdigest()}

# Recover outlines from the supplied font's signed distance field.
b=(root/'ui-assets-raw/menu/font/ascii.wifnt').read_bytes()
glyph_offset=struct.unpack_from('<I',b,12)[0];settings_offset=struct.unpack_from('<I',b,44)[0]
width,height,area_w,area_h,cols,rows=struct.unpack_from('<6I',b,settings_offset)
records=[struct.unpack_from('<HBB',b,glyph_offset+i*4) for i in range((settings_offset-glyph_offset)//4)]
atlas=Image.open(root/'ui-assets-decoded/menu/font/ascii.png').convert('L');aw,ah=area_w+1,area_h+1

font=FontBuilder(1000,isTTF=True);glyphs={'.notdef':TTGlyphPen(None).glyph()};metrics={'.notdef':(500,0)};cmap={}
for i,(cp,left,gwidth) in enumerate(records):
 if cp<32 or cp>65535:continue
 x=(i%cols)*aw;y=(i//cols)*ah
 im=atlas.crop((x,y,x+aw,y+ah)).resize((aw*4,ah*4),Image.Resampling.BICUBIC)
 mask=im.point(lambda p:255 if p>=120 else 0)
 bbox=mask.getbbox();pen=TTGlyphPen(None)
 if bbox:
  xmin,ymin,xmax,ymax=bbox
  # Trace the union boundary so small text has no internal contour seams.
  edges={}
  def on(xx,yy):return 0<=xx<im.width and 0<=yy<im.height and mask.getpixel((xx,yy))
  def edge(a,b):edges.setdefault(a,[]).append(b)
  for yy in range(ymin,ymax):
   for xx in range(xmin,xmax):
    if not on(xx,yy):continue
    if not on(xx,yy-1):edge((xx,yy),(xx+1,yy))
    if not on(xx+1,yy):edge((xx+1,yy),(xx+1,yy+1))
    if not on(xx,yy+1):edge((xx+1,yy+1),(xx,yy+1))
    if not on(xx-1,yy):edge((xx,yy+1),(xx,yy))
  while edges:
   start=next(iter(edges));current=start;previous=None;points=[]
   while True:
    points.append(current);candidates=edges[current]
    if len(candidates)>1 and previous is not None:
     dx,dy=current[0]-previous[0],current[1]-previous[1]
     order=[(-dy,dx),(dx,dy),(dy,-dx),(-dx,-dy)]
     nxt=min(candidates,key=lambda v:order.index((v[0]-current[0],v[1]-current[1])))
    else:nxt=candidates[0]
    candidates.remove(nxt)
    if not candidates:del edges[current]
    previous,current=current,nxt
    if current==start:break
   simple=[]
   for j,p in enumerate(points):
    a,c=points[j-1],points[(j+1)%len(points)]
    if (p[0]-a[0])*(c[1]-p[1])!=(p[1]-a[1])*(c[0]-p[0]):simple.append(p)
   pts=[(round((xx-xmin+4)*1000/112),round((128-yy)*1000/112)) for xx,yy in reversed(simple)]
   pen.moveTo(pts[0])
   for p in pts[1:]:pen.lineTo(p)
   pen.closePath()
  advance=round((xmax-xmin+12)*1000/112)
 else:advance=round(8*1000/28)
 name=f'uni{cp:04X}';cmap[cp]=name;glyphs[name]=pen.glyph();metrics[name]=(advance,round(1000/28))
font.setupGlyphOrder(list(glyphs));font.setupCharacterMap(cmap);font.setupGlyf(glyphs);font.setupHorizontalMetrics(metrics);font.setupHorizontalHeader(ascent=1000,descent=-300,lineGap=0);font.setupNameTable({'familyName':'Aionios UI','styleName':'Regular','uniqueFontIdentifier':'XC3Farmer distance-field reconstruction','fullName':'Aionios UI','psName':'AioniosUI'});font.setupOS2(sTypoAscender=1000,sTypoDescender=-300,usWinAscent=1100,usWinDescent=400);font.setupPost();font.setupMaxp();font.font['head'].created=2082844800; font.font['head'].modified=2082844800; font.font.recalcTimestamp=False; font.font.flavor='woff2';font.save(out/'aionios-ui.woff2')
provenance['aionios-ui.woff2']={'source':'/menu/font/ascii.wifnt','conversion':'Outlines from a 4x distance-field mask at level 120. 173 supplied Latin glyphs.','sha256':hashlib.sha256((out/'aionios-ui.woff2').read_bytes()).hexdigest()}
(out/'provenance.json').write_text(json.dumps(provenance,indent=2)+'\n')
print(len(provenance),'web assets written')
