"""Generate Ren's articulated armour. Run from repo root in background Blender."""
import bpy as b, os
from math import sin, cos, pi
from mathutils import Vector
assert b.app.background
b.ops.wm.read_factory_settings(use_empty=True)
mats=[]
for name,rgb in [('Indigo',(.078,.092,.146)),('Lacquer',(.325,.037,.089)),('Cord',(.78,.048,.091)),('Antique gold',(.83,.54,.24)),('Silk',(.172,.163,.241)),('Edge',(.87,.97,1)),('Steel',(.276,.318,.402)),('Ember',(1,.29,.075))]:
    m=b.data.materials.new(name);m.diffuse_color=(*rgb,1);m.metallic=.58 if len(mats) in (1,3,5,6) else .08;m.roughness=.39;mats.append(m)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Metallic'].default_value=m.metallic
    shader.inputs['Roughness'].default_value=m.roughness
surfaces=set()
def start():
    global vs,fs,ms
    vs=[];fs=[];ms=[]; surfaces.clear()
def finish(name):
    mesh=b.data.meshes.new(name);mesh.from_pydata([(x,-z,y) for x,y,z in vs],[],fs)
    for m in mats: mesh.materials.append(m)
    for f,i in zip(mesh.polygons,ms):
        f.material_index=i
        # Interpolate turned shells, preserve the chisel cuts and blade edges.
        f.use_smooth=len(f.vertices)==4 and name!='katana'
    mesh.update();o=b.data.objects.new(name,mesh);b.context.collection.objects.link(o)
def face(ids,m):
    # Blender removes duplicate polygons sharing indices on two-sided sheets.
    key=tuple(sorted(ids))
    if key in surfaces:
        k=len(vs)
        vs.extend([vs[i] for i in ids])
        ids=list(range(k,len(vs)))
    surfaces.add(key)
    fs.append(ids);ms.append(m)
def shell(x,y,z,levels,m,n=16):
    k=len(vs)
    n=round(n*2.35)
    for h,w,d in levels:
        for i in range(n):
            a=2*pi*i/n
            vs.append((x+w*cos(a),y+h+(.014*cos(a) if m==4 and .57<h<.68 else 0),z-d*sin(a)))
    face(list(reversed(range(k,k+n))),m)
    for j in range(len(levels)-1):
        for i in range(n):
            u=k+j*n+i;v=k+j*n+(i+1)%n
            face([u,v,v+n,u+n],m)
    u=k+n*(len(levels)-1);face(list(range(u,u+n)),m)
def band(x,y,z,w,d,h,m,n=16):
    shell(x,y,z,[(-h*.5,w*.94,d*.94),(-h*.36,w,d),(h*.36,w,d),(h*.5,w*.94,d*.94)],m,n)
def rod(a,c,r,m,end=None,n=8):
    n*=2
    k=len(vs);a=Vector(a);c=Vector(c);w=(c-a).normalized();u=w.orthogonal().normalized();v=w.cross(u)
    for p,radius in [(a,r),(c,r if end is None else end)]:
        for i in range(n):
            t=2*pi*i/n;vs.append(tuple(p+radius*(u*cos(t)+v*sin(t))))
    for i in range(n):
        j=k+i;f=k+(i+1)%n;face([j,f,f+n,j+n],m)
    face(list(reversed(range(k,k+n))),m);face(list(range(k+n,k+n*2)),m)

# Tapered ridged reliefs, with both faces closed for the shadow pass.
def relief(points,peak,m):
    k=len(vs); vs.extend(points);vs.append(peak)
    n=len(points)
    for i in range(n):
        face([k+i,k+(i+1)%n,k+n],m)
        face([k+n,k+(i+1)%n,k+i],m)

def seam(points,r,m):
    for a,c in zip(points,points[1:]): rod(a,c,r,m,n=5)

def fan(x,y,z,side,w,h,depth,m,trim):
    # Curved shoulder / hip lames. Each row flares away from the body.
    rows=[]
    for f in [0,.14,1]:
        rows.append([(x+side*(w*(1-.18*f)*cos(t)+.035*(1-f)),y+h*f+.038*sin(t)**2, z+depth*sin(t))
                     for t in [(i-5)*.37 for i in range(11)]])
    for j in range(2):
        for i in range(10):
            k=len(vs)
            vs.extend([rows[j][i],rows[j][i+1],rows[j+1][i+1],rows[j+1][i]])
            for order in [[0,1,2,3],[3,2,1,0]]:
                face([k+n for n in order],m if j else trim)
    for i in (2,5,8):
        a,bp=rows[1][i],rows[2][i]
        rod(a,bp,.008,2 if trim!=3 else 3,n=5)

def badge(x,y,z,r,s):
    rod((x,y,z),(x,y,z+s*.014),r,3,n=20)
    rod((x,y,z+s*.014),(x,y,z+s*.02),r*.87,0,n=20)
    for j in range(5):
        a=j*2*pi/5
        def v(f,t):return (x+r*f*sin(t),y+r*f*cos(t),z+s*.022)
        relief([v(.13,a),v(.65,a-.46),v(.78,a-.21),v(.57,a),v(.78,a+.21),v(.65,a+.46)],(x+.46*r*sin(a),y+.46*r*cos(a),z+s*.033),3)
    rod((x,y,z+s*.02),(x,y,z+s*.034),r*.14,7,n=8)

start()
shell(0,0,0,[(.94,.185,.126),(1.11,.168,.126),(1.26,.207,.142),(1.444,.271,.16),(1.53,.237,.136),(1.61,.086,.084)],0,20)
for s in [-1,1]:
    # Pointed breastplate with overlaid chevrons, crossed straps on the back.
    for j in range(3):
        y=1.145+j*.069; w=.188+.019*j; d=.155+j*.009
        path=[(0,y,s*d),(w*.66,y+.038,s*d*.81),(w,y+.069,s*.045)]
        for a in [-1,1]:
            edge=[(x*a,h,z) for x,h,z in path]
            relief(edge+[(a*w,y+.137,s*.051),(0,y+.112,s*d)],(a*w*.55,y+.087,s*d*.97),1 if j==1 else 6)
            seam(edge,.009,3 if j==0 else 0)
    for a in [-1,1]:
        path=[(0,1.3,s*.185),(a*.155,1.369,s*.151),(a*.243,1.437,s*.081),(a*.217,1.527,s*.114),(a*.109,1.552,s*.162),(0,1.518,s*.19)]
        relief(path,(a*.103,1.44,s*.211),0)
        seam(path[:4],.011,3)
        seam([path[3],(a*.117,1.467,s*.204),(0,1.392,s*.206)],.013,1)
        for j in range(3):
            rod((a*(.17+.021*j),1.411+j*.019,s*(.16-.018*j)),(a*(.17+.021*j),1.42+j*.019,s*(.166-.018*j)),.009,3,n=6)
    badge(0,1.419,s*.203,.082,s)
band(0,1.075,0,.203,.151,.117,1)
for j in range(3):band(0,1.044+j*.029,0,.212,.16,.019,2 if j==1 else 0)
badge(0,1.078,.155,.05,1)
for s in [-1,1]:
    # Draped scarf collar.
    seam([(s*.19,1.567,-.06),(s*.14,1.56,.126),(-s*.076,1.51,.174)],.039,2)
band(0,1.572,-.023,.187,.178,.103,1)
# Empty scabbard runs behind the left hip.
for a,c,r,m in [(0,1,.038,0),(0,.075,.045,3),(.11,.18,.042,1),(.89,.94,.04,3),(.971,1,.039,3)]:
    def sc(t):return (.202+.26*t,1.071-.383*t,.141-1.11*t)
    rod(sc(a),sc(c),r,m,r*.87,10)
finish('chest')

start()
# Lacquered kabuto with fluted crown, neck guard and gilded swept blades.
shell(0,0,0,[(1.587,.061,.084),(1.67,.132,.136),(1.8,.145,.153),(1.87,.11,.13)],0)
for j in range(4):
    w=.223-.016*j
    band(0,1.635+j*.045,-.076,w,.152,.057,0)
    band(0,1.61+j*.045,-.076,w,.155,.012,3 if j==0 else 1)
shell(0,0,0,[(1.785,.177,.186),(1.829,.173,.178),(1.863,.163,.161),(1.899,.143,.143),(1.929,.112,.118),(1.949,.083,.086),(1.961,.048,.052)],0,24)
for i in range(12):
    a=pi*i/6
    seam([(w*cos(a),y,d*sin(a)) for w,y,d in [(.181,1.785,.187),(.175,1.829,.18),(.165,1.863,.164),(.146,1.899,.146),(.115,1.93,.12),(.086,1.949,.088),(.04,1.96,.045)]],.006,6 if i%3 else 3)
band(0,1.96,0,.054,.054,.033,3)
for s in [-1,1]:
    def flank(pts):return [(s*x,y,z) for x,y,z in pts]
    # Visor, glowing eye slit, angular cheekbone and ivory tusk.
    relief(flank([(0,1.768,.199),(.148,1.786,.138),(.207,1.818,.235),(0,1.797,.235)]),(s*.09,1.808,.239),1)
    seam(flank([(0,1.768,.205),(.124,1.79,.171),(.207,1.818,.235)]),.009,3)
    relief(flank([(.011,1.724,.165),(.119,1.765,.128),(.092,1.729,.147),(.038,1.715,.167)]),(s*.056,1.733,.171),7)
    relief(flank([(.015,1.71,.167),(.14,1.741,.117),(.129,1.663,.115),(.053,1.605,.144),(.008,1.622,.181)]),(s*.093,1.69,.184),1)
    seam(flank([(.023,1.684,.187),(.087,1.704,.178),(.144,1.735,.122)]),.008,3)
    rod((s*.062,1.631,.164),(s*.081,1.699,.208),.016,5,.001)
    for j in range(3):
        rod((s*(.014+.014*j),1.658,.185),(s*(.014+.014*j),1.632,.181),.006,3,.002,n=5)
    for j in range(3):
        a=.15+j*.034
        relief(flank([(.113,1.812-j*.043,.085),(a+.107,1.862-j*.05,.01),(.185,1.7-j*.042,-.06),(.126,1.662,.074)]),(s*.194,1.76-j*.044,.102),6 if j==0 else 0)
    # Forged crescent tapers to a knife edge, with a bright inner bevel.
    for i in range(14):
        def horn(t,f):
            return (s*(.014+.334*sin(t*1.435)-.06*(1-t)*f),1.82+.31*t*t+.076*(1-t)*f,.233-.146*t*t+.025*sin(f*pi))
        for f,h,m in [(0,.25,1),(.25,.78,3),(.78,1,5)]:
            k=len(vs);vs.extend([horn(i/14,f),horn((i+1)/14,f),horn((i+1)/14,h),horn(i/14,h)])
            face([k,k+1,k+2,k+3],m);face([k+3,k+2,k+1,k],m)
    badge(.171*s,1.744,.098,.033,1)
relief([(-.028,1.725,.17),(0,1.744,.17),(.028,1.725,.17),(0,1.67,.19)],(0,1.69,.218),3)
badge(0,1.853,.239,.045,1)
# Wind-swept ivory horsehair plume visible from the gameplay camera.
for i in range(13):
    f=i/12-.5
    seam([(0,1.943,-.039),(.12*f,1.993,-.154),(.214*f,1.924,-.272)],.023,4 if i%3==0 else 6)
    rod((.214*f,1.924,-.272),(.24*f+.047,1.665+.14*abs(f)+.043*sin(i*8),-.326-.05*cos(i)),.025,5 if i%3==1 else 6,.001,5)
finish('helm')

for s,L in [(-1,'R'),(1,'L')]:
    x=s*.133
    start()
    shell(x,0,0,[(.472,.074,.074),(.557,.11,.102),(.577,.123,.119),(.595,.118,.115),(.623,.144,.146),(.646,.133,.132),(.672,.141,.139),(.779,.132,.11),(.94,.11,.12),(1.024,.091,.11)],4)
    for i in range(9):
        a=i*pi*2/9
        rod((x+.145*cos(a),.62,.142*sin(a)),(x+.086*cos(a+.2),.517,.09*sin(a+.2)),.019,0,.005,n=5)
    for j in range(4):
        fan(x,.691+j*.084,0,s,.204-.037*j,.117,.18-.014*j,1 if j==2 else 0,3 if j==0 else 6)
    for a in [-1,1]:
        path=[(s*.018,1.034,.137*a),(s*.166,1.036,.14*a),(s*.227,.76,.179*a),(s*.097,.672,.192*a),(s*.041,.703,.19*a)]
        relief(path,(x,.863,.211*a),1)
        seam(path[1:],.008,3)
        for j in range(3):
            seam([(s*.046,.772+j*.071,a*.197),(s*.116,.742+j*.072,a*.21),(s*(.22-.016*j),.806+j*.066,a*.181)],.012,0)
    finish('hip'+L)
    start()
    shell(x,0,0,[(.11,.062,.066),(.255,.071,.074),(.397,.098,.103),(.43,.088,.097),(.475,.097,.104),(.511,.093,.104),(.544,.075,.078)],0)
    for j in range(3):band(x,.184+j*.105,0,.075+j*.014,.084+j*.012,.029,1)
    for a in [-1,1]:
        path=[(x,.114,.079),(x+a*.074,.218,.042),(x+a*.083,.455,.079),(x,.422,.112)]
        relief(path,(x+a*.03,.336,.111),6)
        seam(path[:3],.006,3)
    relief([(x-.094,.503,.072),(x,.594,.095),(x+.094,.503,.072),(x,.41,.122)],(x,.509,.158),1)
    rod((x,.175,.094),(x,.523,.155),.009,3,.014)
    finish('knee'+L)
    start()
    shell(x,0,.049,[(.009,.081,.153),(.048,.089,.153),(.092,.082,.14),(.151,.073,.064)],0)
    band(x,.023,.049,.09,.157,.028,1)
    for j in range(3):band(x,.069+j*.019,.144-.025*j,.079,.063,.029,6 if j==0 else 0)
    band(x,.151,0,.083,.087,.021,3)
    finish('foot'+L)
    x=s*.303
    start()
    shell(x,0,0,[(1.097,.068,.071),(1.16,.093,.091),(1.205,.09,.091),(1.229,.101,.099),(1.248,.092,.096),(1.286,.106,.114),(1.416,.119,.132),(1.51,.112,.127),(1.566,.08,.086)],4)
    finish('arm'+L)
    start()
    for j in range(4):
        fan(x,1.241+j*.087,0,s,.185-.029*j+.022*s,.115,.184-.009*j,1 if j==2 else 0,3 if j in [0,3] else 6)
    for a in [-1,1]:
        seam([(x-s*.06,1.52,a*.11),(x+s*.011,1.563,a*.149),(x+s*.171,1.617,a*.09)],.018,3)
        badge(x+s*.014,1.439,a*.163,.052,a)
    if s>0:
        for i in range(6):
            rod((x+.059,1.558,-.12+i*.045),(x+.23,1.479+.09*sin(i*.55),-.143+i*.055),.049,6 if i%2 else 4,.003,6)
    finish('pauldron'+L)
    start()
    shell(x,0,0,[(.855,.055,.06),(.915,.059,.067),(1.053,.09,.091),(1.155,.069,.077)],0)
    for a in [-1,1]:
        path=[(x,.898,.06*a),(x+s*.075,.954,.05*a),(x+s*.099,1.167,.06*a),(x-s*.04,1.073,.081*a)]
        relief(path,(x+s*.046,1.04,.096*a),6)
        seam(path,.009,3)
    for j in range(3):band(x,.887+j*.02,0,.068,.073,.014,1 if j else 3)
    finish('hand'+L)
    start()
    shell(x,0,0,[(.791,.034,.052),(.819,.046,.059),(.854,.044,.055),(.891,.036,.035)],0)
    seam([(x-.034*s,.86,.021),(x-.048*s,.827,.048),(x-.017*s,.802,.053)],.017,4)
    finish('palm'+L)
    start()
    for j in range(4):
        z=.042-j*.026
        tip=.781+(.006,0,.002,.013)[j]
        rod((x+s*.035,.835,z),(x+s*.046,tip,z),.014,6,.012)
        rod((x+s*.046,tip,z),(x+s*.012,tip-.008,z),.013,0,.011)
        rod((x+s*.012,tip-.008,z),(x-.016*s,tip+.006,z),.011,0,.009)
        shell(x+s*.046,tip,z,[(-.012,.006,.006),(0,.014,.014),(.012,.006,.006)],6,8)
    finish('grip'+L)
    start()
    # Broad woven pennants, uneven hems and a contrasting edge yarn.
    for i in range(15):
        def ribbon(t,u):
            return (.025*sin(8*t)+u*.067*(1+.35*t),1.565+u*.026+.053*sin(t*6+s),-.15-(.81+.16*s)*t+.12*t**6*(abs(u)+.4*sin(11*u)))
        for j in range(8):
            k=len(vs); vs.extend(ribbon(t,u) for t,u in [(i/15,j/4-1),(i/15,(j+1)/4-1),((i+1)/15,(j+1)/4-1),((i+1)/15,j/4-1)])
            m=3 if i==12 else 1 if j in [0,7] else 2
            face([k,k+1,k+2,k+3],m);face([k+3,k+2,k+1,k],m)
    finish('tail'+L)
start()
rod((0,0,-.224),(0,0,.156),.025,0)
for j in range(10):rod((0,0,-.224+j*.037),(0,0,-.21+j*.037),.026,3 if j==0 else 2)
rod((0,0,.14),(0,0,.163),.086,3,n=12)
rod((0,0,.163),(0,0,.176),.068,0,n=12)
rod((0,0,.176),(0,0,.226),.035,3)
for i in range(25):
    def blade(t,u):
        return (.014*(1-abs(u)),.134*t*t+.036*u*(1-.24*t)*(1-t**34),.211+1.141*t)
    for j in range(4):
        k=len(vs)
        for t,u in [(i/25,j/2-1),(i/25,(j+1)/2-1),((i+1)/25,(j+1)/2-1),((i+1)/25,j/2-1)]:
            vs.append(blade(t,u))
        m=[0,6,6,5][j]
        face([k,k+1,k+2,k+3],m);face([k+3,k+2,k+1,k],m)
finish('katana')
import sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from cavity import bake
for obj in b.context.scene.objects:
    if obj.type=='MESH':
        bake(obj.data)
if os.getenv('REN_BLEND'):
    b.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['REN_BLEND']))
b.ops.export_scene.gltf(filepath=os.path.abspath('assets/heroes/ren.near.glb'),export_format='GLB',export_yup=True,export_attributes=True)
