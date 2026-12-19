"""Build the two termini and four courtyards. Run Blender -b -t 2 -P scripts/avenue.py from repo root."""
import bpy, math, struct, base64, json
from pathlib import Path
from math import sin,cos,pi
from mathutils import Vector
assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
# RGB, emission, metallic, roughness
palette=[
 (.098,.12,.17,0,.2,.6),(.27,.29,.34,0,0,.82),(.67,.42,.16,.13,.8,.29),
 (.07,.32,.32,0,.38,.43),(.12,1,.83,1,.2,.32),(.39,.085,.12,0,.32,.5),
 (1,.22,.11,1,.1,.4),(1,.69,.32,.84,.2,.38),(.055,.078,.115,.04,.32,.35),
 (.29,.15,.13,0,0,.87),(.21,.56,1,.87,.2,.35),(.77,.37,1,.92,.1,.4),
 (.76,.62,.41,0,.22,.59)]
materials=[]
for i,(r,g,b,e,m,h) in enumerate(palette):
 mat=bpy.data.materials.new(['Basalt','Granite','Brass','Verdigris','Jade','Oxblood','Vermilion','Opal','Glass','Brick','Cobalt','Amethyst','Ivory'][i])
 mat.diffuse_color=(r,g,b,1);mat.use_nodes=True
 node=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 for key,val in [('Base Color',(r,g,b,1)),('Emission Color',(r,g,b,1)),('Emission Strength',e),('Metallic',m),('Roughness',h)]:
  node.inputs[key].default_value=val
 materials.append(mat)
verts=[];faces=[];colors=[];groups=[]
def world(x,y,z):
 return (ox+cs*x+sn*z,-oz+sn*x-cs*z,y)
def prism(points,depth,mat):
 i=len(verts); n=len(points)
 verts.extend(world(*p) for p in points)
 verts.extend(world(*(Vector(p)+Vector(depth))) for p in points)
 faces.append(tuple(range(i+n-1,i-1,-1)));faces.append(tuple(range(i+n,i+2*n)))
 for k in range(n):
  a=i+k;b=i+(k+1)%n;faces.append((a,b,b+n,a+n))
 colors.extend([mat]*(n+2))
def box(x,y,z,w,h,d,m):
 prism([(x+a*w/2,y+b*h/2,z-d/2) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]],(0,0,d),m)
def bar(x,y,u,v,z,w,d,m):
 length=math.hypot(u-x,v-y);a=(y-v)*w/2/length;b=(u-x)*w/2/length
 prism([(X+k*a,Y+k*b,z-d/2) for X,Y,k in [(x,y,-1),(u,v,-1),(u,v,1),(x,y,1)]],(0,0,d),m)
def arc(x,y,z,r,w,d,m,start=0,end=2*pi,n=40,floor=False):
 for i in range(n):
  a=start+(end-start)*i/n;b=start+(end-start)*(i+1)/n
  pts=[(x+R*cos(t),y+R*sin(t),z) for R,t in [(r,a),(r,b),(r-w,b),(r-w,a)]]
  if floor:prism([(X,Z,Y) for X,Y,Z in reversed(pts)],(0,d,0),m)
  else:prism(pts,(0,0,d),m)
def finish(name,side=0):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
 ob=bpy.data.objects.new(name,mesh);scene.collection.objects.link(ob)
 for m in materials:mesh.materials.append(m)
 mesh.polygons.foreach_set('material_index',colors)
 assert len(mesh.vertices)<65536
 data=bytearray(struct.pack('<H',len(mesh.vertices)))
 for v in mesh.vertices:
  x,z,y=v.co;data.extend(struct.pack('<3h',round(x*200),round(y*200),round(-z*200)))
 for f in mesh.polygons:
  assert len(f.vertices)==4
  data.extend(struct.pack('<B4H',f.material_index,*f.vertices))
 groups.append([name,side,oz,base64.b64encode(data).decode()])
 print(name,len(faces),'quads')
 verts.clear();faces.clear();colors.clear()
def crest(y,z,r,night):
 light=4 if night else 6
 arc(0,y,z,r,r,.14,8)
 arc(0,y,z+.15,r,.12,.08,2)
 arc(0,y,z+.24,r*.89,.045,.04,light)
 if night:
  for i in range(12):
   t=i*pi/6
   bar(.68*r*cos(t),y+.68*r*sin(t),.81*r*cos(t),y+.81*r*sin(t),z+.29,.08,.08,7)
  for t,l in [(pi*.77,.48),(pi*.19,.68)]:bar(0,y,l*r*cos(t),y+l*r*sin(t),z+.32,.1,.08,4)
 else:
  for s in [-1,1]:
   for k in [-1,1]:bar(0,y+.49*r*s,.79*r*k,y,z+.31,.12,.07,7)
  arc(0,y,z+.34,r*.31,r*.31,.06,6,n=20)
  arc(0,y,z+.41,r*.13,r*.13,.04,7,n=16)
for side in [-1,1]:
 night=side<0; stone,light=(3,4) if night else (5,6)
 ox,oz,cs,sn=0,side*90,-side,0
 # Stepped terminal with recessed doors, fluted pylons and illuminated dial.
 box(0,8,-2,27,16,4,0)
 for k in range(4):box(0,16+k*2,-2,15-k*3,4,4.4,stone)
 for i in range(-10,11):
  h=4+7*(1-abs(i)/11)
  box(i*.64,14+h/2,.32,.32,h,.4,2 if i%2 else 1)
  box(i*.64,14+h/2,.55,.09,h-.25,.08,light)
 for i in range(-5,6):
  box(i*1.1,4,.2,1.04,8,.35,8)
  box(i*1.1,4,.41,.075,8,.09,2)
  box(i*1.1,6.4,.48,.8,2.4,.08,7)
 for y in [1,4.7,7.8,8.2]:box(0,y,.5,13,.13,.22,2)
 arc(0,8,.6,6.6,.64,.65,1,0,pi)
 arc(0,8,1.3,6.3,.09,.08,light,0,pi)
 crest(10.8,1.45,3.55,night)
 for s in [-1,1]:
  for j in range(3):
   x=s*(7+j*2.15);h=17+(-1 if night else 1)*j*1.65
   box(x,h/2,.9,2,h,2.2,stone)
   for y in [.6,2,h-1,h]:box(x,y,1,2.22,.42,2.5,2)
   for dx in [-.58,0,.58]:box(x+dx,h/2,2.04,.14,h-4,.14,light if not dx else 2)
   box(x,h+1.4,1,.3,2.6,.3,7)
 # Passage and luminous pavement inlays at the actual spawn.
 z=22
 for r,w,m in [(5.6,.13,2),(5.27,.064,light),(4.55,.09,2),(2.7,.06,light)]:
  arc(0,z,.029,r,w,.012,m,n=56,floor=True)
 for i in range(24):
  t=i*pi/12
  arc(0,z,.03,5.08,.38,.014,light if i%3==0 else 2,t-.02,t+.02,1,True)
 for s in [-1,1]:
  for k in range(3):
   x=s*(11.9+k*.46)
   box(x,5,30,.46,10,2.12,stone)
   box(x,5,31.1,.135,9,.12,light if k==1 else 2)
   box(x,5,28.9,.135,9,.12,light if k==1 else 2)
  for y in [1,8.5,10]:box(12*s,y,30,1.7,.34,2.6,2)
  for k in range(6):
   box(s*(3.25+k*1.53),11.2,30,1.44,2.7-.35*k,1.6,stone)
  for f in [-1,1]:
   for k in range(3):bar(s*2,11.3+k*.43,s*11.8,10+k*.28,30+f*1.15,.12,.15,2 if k!=1 else light)
  for k in range(6):box(s*6.35,.04,19+k*1.9,.105,.025,1.4,light)
 box(0,11.2,30,5.4,3.25,2,0)
 crest(11.9,31.1,2.13,night)
 # Rear face seen on leaving the spawn.
 cs=-cs;oz-=side*60
 crest(11.9,31.1,2.13,night)
 oz=side*90
 finish('Meridian Station' if night else 'The Red Exchange')
for i,(side,oz,name) in enumerate([(1,-40,'Orchid Arcade'),(-1,-12,'Brass Foundry'),(1,16,'Blue Line'),(-1,44,'Lantern Court')]):
 ox,cs,sn=side*23,0,-side
 accent=[11,7,10,4][i];wall=[5,9,3,1][i]
 box(0,-.12,5,13.8,.24,10.2,1)
 box(0,7,-.3,14,14,.7,wall)
 for s in [-1,1]:
  box(6.39*s,6.6,5,.9,13.2,10,wall)
  for a in range(4):
   z=1.5+a*2.35
   box(5.89*s,2.1,z,.17,4.2,2,8)
   box(5.77*s,2.9,z,.1,1.9,1.65,7 if (a+i)%3 else accent)
   box(5.69*s,2.9,z,.12,2,.07,0)
   box(5.78*s,2.2,z+1,.4,4.4,.31,2)
  for y in [4.5,4.8,9.3]:box(s*5.87,y,5,.65,.14,10,2)
  box(s*5.94,1.97,10.4,.85,3.94,.85,0)
  box(s*5.94,1.97,10.87,.13,3.4,.11,accent)
  for k in range(6):box(s*(4.8-k*.25),.016,6+k*.5,.08,.024,.44,2)
 for j in range(-4,5):
  x=j*1.24
  box(x,2.4,.16,1.17,4.8,.22,8)
  box(x,2.65,.3,.98,2.8,.14,7 if abs(j)>1 else 0)
  box(x,2.65,.4,.06,2.8,.1,2)
  for k in range(2):
   box(x,7.85+k*3.4,.18,.84,2.05,.26,7 if (j+k+i)%3==0 else 8)
  box(x,5.25,.84,1.22,.25,1.68,wall if j%2 else 12)
  box(x,5.08,1.64,1.22,.35,.13,wall if j%2 else 12)
 for y in [4.65,6,9.4,12.9]:box(0,y,.25,12,.2,.6,2)
 for k in range(3):
  arc(0,4,10.1+k*.11,6.4-k*.18,.15,.13,accent if k==1 else 2,0,pi,n=24)
 for j in range(17):
  x=j*.63-5.04;y=6.9+.045*x*x
  box(x,y,4.6,.19,.32,.19,accent if j%2 else 7)
  if j:bar(x-.63,6.9+.045*(x-.63)**2,x,y,4.6,.05,.05,0)
 # Monumental Roman district numbers above the shop awnings.
 box(0,7.75,.65,6,2.8,.3,0)
 for y in [6.45,9.05]:box(0,y,.88,6,.085,.12,2)
 for k in range(min(i+1,3) if i<3 else 1):
  box((k-i/2)*.69,7.75,.94,.18,1.76,.12,accent)
 if i==3:
  for s in [-1,1]:bar(.38,6.9,.38+s*.63,8.6,.94,.18,.12,accent)
 # District emblems, each with a distinct silhouette at street level.
 if i==0:
  for k in range(8):
   t=k*pi/4
   arc(.98*cos(t),7.8+.98*sin(t),10.55,.46,.075,.09,accent,n=16)
  arc(0,7.8,10.6,.47,.47,.07,7,n=16)
  for s in [-1,1]:
   for k in range(4):
    x=s*(4.4-k*.55)
    box(x,5.1,10.2,.39,1.9+.6*k,.38,5)
    box(x,5.1,10.43,.07,1.85+.6*k,.1,accent)
 elif i==1:
  for x,y,r in [(0,7.8,1.23),(-2.1,7,.82),(2.1,7,.82)]:
   arc(x,y,10.55,r,.23,.15,2,n=28)
   arc(x,y,10.57,r*.38,.12,.19,7,n=16)
   for k in range(12):
    a=k*pi/6
    bar(x+r*.96*cos(a),y+r*.96*sin(a),x+r*1.17*cos(a),y+r*1.17*sin(a),10.63,.19,.16,2)
    if k%2:bar(x+r*.35*cos(a),y+r*.35*sin(a),x+r*.9*cos(a),y+r*.9*sin(a),10.63,.13,.16,2)
  for s in [-1,1]:
   for k in range(3):box(5.5*s,1.5+k*.41,5,.24,.25,9,2)
 elif i==2:
  arc(0,7.6,10.55,1.42,.26,.15,accent)
  box(0,7.6,10.71,4.2,.6,.21,0)
  for x in [-1,0,1]:box(x,7.6,10.84,.64,.12,.08,7)
  for s in [-1,1]:
   for x in [2.4,2.7]:box(s*x,.022,5,.085,.025,9.85,2)
  for z in range(1,11):box(0,.01,z,6,.02,.15,0)
 else:
  for j in range(7):
   x=(j-3)*1.12;y=5.1+(.5 if j%2 else 0)
   box(x,y+1.35,8,.045,2.7,.045,2)
   for k in range(4):
    box(x,y+k*.23,8,.58,.22,.59,accent if j%2 else 7)
   for h in [-.15,.84]:box(x,y+h,8,.45,.12,.45,2)
  for z in [2,6,9]:
   for y in [4.25,4.48]:box(0,y,z,11.8,.14,.22,5)
 finish(name,side)
out=Path('visuals/avenue-meshes.js')
out.write_text('// Generated by scripts/avenue.py in Blender.\nwindow.CAVisuals.avenueData='+json.dumps([palette,groups],separators=(',',':'))+';\n')
bpy.ops.wm.save_as_mainfile(filepath=str(Path('../../outputs/Avenue.blend').resolve()),compress=True)
