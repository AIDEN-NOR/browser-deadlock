"""Generate Ren's articulated armour. Run from repo root in background Blender."""
import bpy as b, os
from math import sin, cos, pi
from mathutils import Vector
assert b.app.background
b.ops.wm.read_factory_settings(use_empty=True)
mats=[]
for name,rgb in [('Indigo',(.055,.058,.13)),('Lacquer',(.39,.024,.054)),('Cord',(.91,.042,.065)),('Antique gold',(.94,.53,.135)),('Silk',(.126,.084,.19)),('Edge',(.87,.97,1)),('Steel',(.21,.32,.49)),('Ember',(1,.29,.075))]:
    m=b.data.materials.new(name);m.diffuse_color=(*rgb,1);m.metallic=.78 if len(mats) in (1,3,5,6) else .08;m.roughness=.32;mats.append(m)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Metallic'].default_value=m.metallic
    shader.inputs['Roughness'].default_value=m.roughness
def start():
    global vs,fs,ms
    vs=[];fs=[];ms=[]
def finish(name):
    mesh=b.data.meshes.new(name);mesh.from_pydata([(x,-z,y) for x,y,z in vs],[],fs)
    for m in mats: mesh.materials.append(m)
    for f,i in zip(mesh.polygons,ms): f.material_index=i
    mesh.update();o=b.data.objects.new(name,mesh);b.context.collection.objects.link(o)
def face(ids,m):
    fs.append(ids);ms.append(m)
def shell(x,y,z,levels,m,n=16):
    k=len(vs)
    for h,w,d in levels:
        for i in range(n):
            a=2*pi*i/n
            vs.append((x+w*cos(a),y+h,z-d*sin(a)))
    face(list(reversed(range(k,k+n))),m)
    for j in range(len(levels)-1):
        for i in range(n):
            u=k+j*n+i;v=k+j*n+(i+1)%n
            face([u,v,v+n,u+n],m)
    u=k+n*(len(levels)-1);face(list(range(u,u+n)),m)
def band(x,y,z,w,d,h,m,n=16):
    shell(x,y,z,[(-h*.5,w*.94,d*.94),(-h*.36,w,d),(h*.36,w,d),(h*.5,w*.94,d*.94)],m,n)
def rod(a,c,r,m,end=None,n=8):
    k=len(vs);a=Vector(a);c=Vector(c);w=(c-a).normalized();u=w.orthogonal().normalized();v=w.cross(u)
    for p,radius in [(a,r),(c,r if end is None else end)]:
        for i in range(n):
            t=2*pi*i/n;vs.append(tuple(p+radius*(u*cos(t)+v*sin(t))))
    for i in range(n):
        j=k+i;f=k+(i+1)%n;face([j,f,f+n,j+n],m)
    face(list(reversed(range(k,k+n))),m);face(list(range(k+n,k+n*2)),m)
start()
shell(0,0,0,[(.91,.16,.12),(1.17,.179,.13),(1.43,.26,.16),(1.54,.21,.122),(1.61,.09,.08)],0)
for j in range(6):
    y=1.15+j*.061;w=.201+j*.012
    band(0,y,0,w,.145+j*.006,.072,1)
    band(0,y-.025,0,w+.003,.148+j*.006,.011,3 if j in (0,5) else 0)
for s in (-1,1):
    for side in (-1,1):
        rod((s*.19,1.53,side*.098),(s*.102,1.16,side*.129),.021,0)
        for j in range(6):band(s*(.104+.011*j),1.17+j*.057,side*(.138+.004*j),.014,.016,.027,3,8)
    rod((0,1.36,s*.17),(0,1.36,s*.189),.089,3,n=32)
    rod((0,1.36,s*.189),(0,1.36,s*.194),.077,0,n=32)
    for j in range(6):
        a=j*pi/3;rod((0,1.36,s*.198),(.064*cos(a),1.36+.064*sin(a),s*.198),.016,3,.004)
band(0,1.078,0,.21,.154,.105,0)
for j in range(3):band(0,1.05+j*.025,0,.215,.16,.014,2)
band(0,1.08,.16,.06,.02,.067,3,8)
for j in range(3):band(0,1.538+j*.036,0,.211-.016*j,.171,.065,2 if j!=1 else 1)
finish('chest')
start()
band(0,1.721,0,.153,.143,.272,0)
for j in range(4):
    band(0,1.631+j*.051,-.063,.226-j*.012,.155,.069,1)
    band(0,1.611+j*.051,-.063,.229-j*.012,.158,.012,3 if j==0 else 0)
shell(0,0,0,[(1.78,.197,.19),(1.84,.182,.176),(1.9,.143,.13),(1.943,.076,.076),(1.951,.037,.037)],0,28)
band(0,1.8,.032,.217,.207,.04,3,26)
band(0,1.822,.032,.219,.209,.029,1,26)
band(0,1.955,0,.047,.047,.019,3)
for s in [-1,1]:
    for j in range(12):
        def crest(t):return (s*(.035+.257*sin(t*1.72)),1.83+.275*t**2,.212-.085*t)
        rod(crest(j/12),crest((j+1)/12),.043*(1-j/12)+.003,3,.043*(1-(j+1)/12)+.003)
    rod((s*.016,1.735,.151),(s*.124,1.769,.105),.012,7,.003)
    rod((s*.018,1.665,.17),(s*.135,1.718,.108),.041,1,.022)
    rod((s*.076,1.658,.158),(s*.083,1.704,.182),.013,5,.001)
    rod((s*.108,1.79,-.127),(s*.052,1.93,-.068),.009,3)
band(0,1.664,.123,.09,.05,.101,1,8)
rod((0,1.728,.153),(0,1.683,.186),.019,3,.025)
rod((0,1.823,.205),(0,1.823,.259),.047,3,n=6)
finish('helm')
for s,L in [(-1,'R'),(1,'L')]:
    x=s*.133
    start()
    shell(x,0,0,[(.48,.085,.085),(.69,.138,.136),(.94,.126,.118),(1.04,.098,.084)],4)
    for j in range(4):
        y=.784+j*.071
        band(x,y,0,.152-.007*j,.166-.005*j,.076,0)
        band(x,y-.025,0,.154-.007*j,.168-.005*j,.017,3 if j==0 else 1)
        for side in (-1,1):band(x,y,side*(.165-.005*j),.018,.012,.022,2)
    finish('hip'+L)
    start()
    band(x,.309,0,.077,.081,.43,0)
    band(x,.5,.041,.092,.084,.132,1,10)
    for j in range(4):band(x,.174+j*.082,0,.085,.089,.024,3 if j in [0,3] else 1)
    rod((x,.16,.08),(x,.431,.091),.024,6)
    finish('knee'+L)
    start()
    band(x,.077,.044,.088,.148,.132,0)
    band(x,.023,.044,.089,.149,.04,1)
    band(x,.105,.118,.083,.073,.047,6)
    finish('foot'+L)
    x=s*.303
    start()
    band(x,1.327,0,.083,.093,.37,4)
    for j in range(4):
        band(x,1.324+j*.063,0,.132-.008*j,.147-j*.008,.079,1,12)
        band(x,1.3+j*.063,0,.135-.008*j,.149-j*.008,.014,3,12)
        for side in [-1,1]: band(x,1.33+j*.063,.144*side,.019,.016,.021,2)
    finish('arm'+L)
    start()
    band(x,.998,0,.071,.077,.354,0)
    for j in range(4):band(x,.946+j*.056,0,.077,.081,.049,6 if j%2 else 1)
    band(x,.91,0,.078,.082,.024,3)
    band(x,.83,0,.071,.076,.146,0,10)
    finish('hand'+L)
    start()
    for j in range(9):
        z=-.174-j*.069
        rod((0,1.56,z),(0,1.56,z-.07),.033,2,.033,6)
    finish('tail'+L)
start()
rod((0,0,-.224),(0,0,.156),.025,0)
for j in range(10):rod((0,0,-.224+j*.037),(0,0,-.21+j*.037),.026,3 if j==0 else 2)
rod((0,0,.14),(0,0,.163),.092,3,n=24)
for i in range(24):
    def blade(t,y):return (0,y+.141*t*t,.16+1.17*t)
    a=i/24;c=(i+1)/24
    for y,m in [(0,6),(.021,5)]:
        rod(blade(a,y),blade(c,y),.019 if m==6 else .011,m,.002 if i==23 else None,6)
finish('katana')
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('../../outputs/Ren.blend'))
b.ops.export_scene.gltf(filepath=os.path.abspath('assets/heroes/ren.glb'),export_format='GLB',export_yup=True)
