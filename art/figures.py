"""Author the two starter rigs. Run from the repo with blender -b -t 4 --factory-startup -P art/figures.py."""
import bpy, bmesh, os
from math import sin, cos, pi, sqrt
from mathutils import Vector, Euler

out=os.path.abspath("public/models")
source=os.path.abspath("../Nestlings-Studio/masters")
os.makedirs(source,exist_ok=True)
os.makedirs(out,exist_ok=True)
tau=2*pi

def srgb(hexcode):
    v=[int(hexcode[i:i+2],16)/255 for i in (0,2,4)]
    return [x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in v]

def xyz(p):
    return (p[0],-p[2],p[1])

def start(name):
    global bones, vertices, faces, colors, groups, slots, indexes, asset
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bones={}; vertices=[]; faces=[]; colors=[]; groups=[]; slots=[]; indexes=[]; asset=name

def bone(name, pivot, parent=None):
    bones[name]=(pivot,parent)

# Closed surfaces lofted through elliptical sections. All dimensions in Y-up game space.
def loft(joint,sections,n=14,offset=(0,0,0),rot=(0,0,0),finish="Paint",power=1):
    if finish not in slots: slots.append(finish)
    i0=len(vertices)
    mat=Euler(rot).to_matrix()
    def soft(q): return (1 if q>=0 else -1)*abs(q)**power
    for j,row in enumerate(sections):
        y,rx,rz,x,z,col=row
        for i in range(n):
            angle=i*tau/n
            v=mat@Vector((x+soft(cos(angle))*rx,y,z+soft(sin(angle))*rz))+Vector(offset)
            vertices.append(xyz(v))
            colors.append(tuple(srgb(col))+(1,))
            groups.append(joint(v) if callable(joint) else {joint:1.})
            if j:
                a=i0+(j-1)*n+i; b=i0+(j-1)*n+(i+1)%n
                faces.append((a,a+n,b+n,b)); indexes.append(slots.index(finish))
    faces.extend([tuple(range(i0,i0+n)),tuple(reversed(range(len(vertices)-n,len(vertices))))])
    indexes.extend([slots.index(finish)]*2)

def oval(joint,pos,size,col,rot=(0,0,0),n=12,rings=8,finish="Paint",power=1):
    rows=[]
    for k in range(rings+1):
        a=(k/rings-.5)*3.08
        c=col if isinstance(col,str) else col[round(k/rings*(len(col)-1))]
        rows.append((size[1]*sin(a),size[0]*cos(a),size[2]*cos(a),0,0,c))
    loft(joint,rows,n,pos,rot,finish,power)

def tuft(joint, pos, length, w, d, lean, bend, c, rot=(0,0,0), n=10):
    loft(joint,[(length*t,w*r,d*r,lean*t*t,bend*t*t,c[round(t*(len(c)-1))]) for t,r in
                [(0,.38),(.17,.84),(.46,1),(.68,.85),(.86,.52),(.97,.18),(1,.02)]],n,pos,rot)

def limb(joint,rows,pos=(0,0,0),power=1,n=16):
    loft(joint,[(y,w,d,0,0,c) for y,w,d,c in rows],n,pos,power=power)

def export(animate=None):
    arm=bpy.data.armatures.new(asset)
    rig=bpy.data.objects.new(asset+'Rig',arm)
    scene=bpy.context.scene
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(pivot,parent) in bones.items():
        b=arm.edit_bones.new(name)
        b.head=xyz(pivot); b.tail=Vector(b.head)+Vector((0,.12,0))
        if parent: b.parent=arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh=bpy.data.meshes.new(asset+'Skin')
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(asset,mesh)
    scene.collection.objects.link(obj)
    for name in slots:
        mat=bpy.data.materials.new(name)
        mat.use_nodes=True
        tree=mat.node_tree
        paint=tree.nodes.new('ShaderNodeVertexColor');paint.layer_name="Pigment"
        shader=tree.nodes.get("Principled BSDF")
        tree.links.new(paint.outputs['Color'],shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value=.83
        mesh.materials.append(mat)
    for poly,i in zip(mesh.polygons,indexes):
        poly.material_index=i; poly.use_smooth=True
    pigment=mesh.color_attributes.new(name="Pigment",type='BYTE_COLOR',domain='POINT')
    for p,c in zip(pigment.data,colors): p.color=c
    for name in bones:
        vg=obj.vertex_groups.new(name=name)
        for i,weights in enumerate(groups):
            if name in weights and weights[name]>0: vg.add([i],weights[name],'REPLACE')
    mod=obj.modifiers.new("Rig","ARMATURE"); mod.object=rig
    if animate: animate(rig,scene)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(source,asset+".blend"))
    bpy.ops.export_scene.gltf(filepath=os.path.join(out,asset+'.glb'),export_format="GLB",
      export_animations=bool(animate),export_animation_mode='ACTIVE_ACTIONS',
      export_vertex_color='MATERIAL',export_skins=True,export_force_sampling=True)
    print(asset,len(vertices),'vertices',sum(len(f)-2 for f in faces),'triangles')

def flicker_idle(rig,scene):
    scene.render.fps=24; scene.frame_start=1; scene.frame_end=97
    def pose(name,frame,rx=0,ry=0,rz=0,scale=1):
        b=rig.pose.bones[name]; b.rotation_mode='XYZ'
        b.rotation_euler=(rx,-rz,ry)
        b.scale=(1,1,scale)
        for key in ('rotation_euler','scale'): b.keyframe_insert(data_path=key, frame=frame)
    for frame in (1,13,25,37,49,61,73,85,97):
        t=(frame-1)*tau/96
        pose('Breast',frame,.035*sin(t*2),scale=1+.018*sin(t*2))
        pose('Fan',frame,.13*cos(t*2),.085*sin(t))
        pose('Plume',frame,.115*cos(t*2))
        for s,lr in ((-1,'L'),(1,'R')):
            pose('Wing'+lr,frame,-.04*sin(t*2),0,s*.065*sin(t*2))
    for f,x,y,z in [(1,0,0,0),(19,0,.13,.04),(24,-.11,.32,-.19),(40,-.11,.32,-.19),(49,.025,0,.03),(70,.05,-.24,.09),(88,-.03,-.08,.02),(97,0,0,0)]:
        pose('Face',f,x,y,z)
    for f,v in [(1,1),(15,1),(17,.055),(19,1),(65,1),(67,.055),(69,1),(97,1)]: pose('Blink',f,scale=v)
    rig.animation_data.action.name='LookAround'
    scene.frame_set(1)

start('Flicker')
bone('Breast',(0,.16,0)); bone('Face',(0,.812,.045),'Breast'); bone('Blink',(0,.977,.436),'Face')
bone('Plume',(0,1.32,.02),'Face'); bone('Fan',(0,.45,-.30),'Breast')
for s,lr in [(-1,'L'),(1,'R')]:
    bone('Wing'+lr,(s*.355,.698,.02),'Breast')
    bone('Foot'+lr,(s*.167,.135,.044),'Breast')
def neck(v):
    f=max(0,min(1,(v.y-.66)/.28))
    return {'Breast':1-f,'Face':f}
# Continuous pear silhouette, buttery face mask, tangerine mantle.
loft(neck,[(.125,.095,.108,0,-.026,'b95229'),(.16,.226,.21,0,-.04,'da6a20'),
 (.242,.342,.328,0,-.048,'ec811b'),(.388,.432,.414,0,-.046,'ff9d22'),
 (.52,.463,.43,0,-.023,'ffad23'),(.66,.45,.415,0,.016,'ffb428'),(.768,.434,.400,0,.048,'ffb528'),
 (.88,.463,.414,0,.065,'ffb431'),(1.002,.459,.405,0,.061,'ffa32c'),(1.125,.423,.378,0,.046,'ff9025'),
 (1.241,.362,.315,0,.027,'fb791b'),(1.336,.253,.235,0,0,'ff8d23'),
 (1.38,.112,.128,0,-.008,'ffad26'),(1.39,.03,.033,0,0,'ffc048')],32)
oval(neck,(0,.585,.278),(.329,.365,.182),['ff9d31','ffcf54','ffe694','ffdc69'],n=24,rings=14)
for s,lr in [(-1,'L'),(1,'R')]:
    oval('Face',(s*.159,.936,.326),(.247,.22,.162),['ffb035','ffcf56','ffe183','ffd653'],(0,s*.38,0),n=22,rings=13)
    # Eyeliner, warm iris, pupil and double catch lights.
    for x,y,z,w,h,d,c,finish in [
        (.231,.986,.458,.104,.127,.036,'753324','Paint'),
        (.232,.98,.465,.096,.115,.042,'fff0bf','Paint'),
        (.228,.988,.473,.089,.108,.046,'ffffff','Iris'+lr),
        (.226,1.005,.486,.074,.086,.046,'291930','Paint'),
        (.209,1.05,.528,.024,.025,.012,'fffdea','Shine'),
        (.257,.957,.52,.012,.012,.009,'fff2bf','Shine')]:
        oval('Blink',(s*x,y,z),(w,h,d),c,(0,.46*s,0),16,9,finish)
    oval('Face',(s*.302,.868,.433),(.061,.025,.015),'ff9053',(0,s*.57,-s*.12))
    for j in range(2):
        tuft('Face',(s*(.35+.023*j),.825+.07*j,.145),.163,.068,.074,0,-.09,['ffbd35','ffde73'],(0,0,-s*(1.88-.24*j)))
    # Each wing has an articulated shoulder, three flights and two coverts.
    oval('Wing'+lr,(s*.412,.577,-.114),(.118,.218,.294),['bc4321','f97719','ff9f2b'],(-.51,0,0),n=16)
    for j in range(3):
        tuft('Wing'+lr,(s*.425,.51+.086*j,-.04),.49+.043*j,.078,.096,s*.058,-.095,
            ['e55817','f97914','ffb32a','ffe46e'],(-2.04+.2*j,0,0))
    for j in range(2):
        tuft('Wing'+lr,(s*.48,.64+.089*j,.019),.29,.072,.088,s*.027,-.012,['ff902a','ffa52f','ffd441'],(-2.26+.15*j,0,0))
    oval('Foot'+lr,(s*.167,.129,.022),(.046,.114,.044),'80322a')
    for k in [-1,0,1]:
        oval('Foot'+lr,(s*.167+k*.038,.042,.106),(.032,.034,.108-.018*abs(k)),'9e4526',(0,k*.39,0),10,6)
    tuft('Plume',(s*.105,1.241,.03),.302,.121,.104,s*.122,-.067,
        ['ee5618','ff8029','ffd65c','ffef96'],(-.74,0,0),14)
for i in range(-2,3):
    tuft('Fan',(.08*i,.38,-.26),.76-abs(i)*.065,.123,.092,.074*i,.24,
        ['de5416','ff8620','ffbe22','ffeb76'],(-1.42+abs(i)*.1,0,0),14)
tuft('Plume',(0,1.23,.084),.401,.168,.126,.041,-.195,['e95713','ff8a22','ffb32c','ffe778'],(-.37,0,0),18)
oval('Face',(0,.874,.50),(.089,.068,.088),'581d1c',n=14)
loft('Face',[(.877,.097,.098,0,.536,'963919'),(.909,.088,.082,0,.532,'e56920'),(.958,.025,.035,0,.493,'ffad38')],14)
for i in [-1,0,1]:
    tuft('Breast',(.076*i,.744,.419),.108-.022*abs(i),.062,.032,.019*i,.023,['ffed96','ffce51'],(pi,0,0))
export(flicker_idle)

start("Scout")
bone("Spine",(0,.87,0))
bone("Skull",(0,1.413,0),"Spine")
bone("Pack",(.087,1.22,-.16),"Spine")
bone("Scarf",(-.12,1.412,-.165),"Spine")
bone("Hips",(0,.87,0))
bone("Tailcoat",(0,.924,-.128),"Hips")
bone("Ponytail",(0,1.8,-.17),"Skull")
gold='ffcb69'; cream='ffeed5'; ink='24223b'; tan='94512d'; red='d93432'; sky='51c6bb'
boot='512b37'; teal='157179'; navy='163550'; skin='ffd4b3'; hair='ffda91'
limb('Spine',[(.86,.192,.13,navy),(.95,.157,.115,navy),(1.05,.153,.11,teal),(1.22,.198,.142,teal),
 (1.32,.215,.136,'218986'),(1.364,.195,.114,'29978b'),(1.39,.085,.079,sky)],n=24)
limb('Spine',[(1.344,.081,.08,skin),(1.52,.078,.081,skin)])
limb('Hips',[(.753,.204,.141,ink),(.86,.198,.136,navy),(.944,.166,.117,navy)])
limb('Hips',[(.863,.213,.148,gold),(.872,.208,.148,boot),(.93,.186,.137,boot),(.936,.185,.137,gold)])
limb('Spine',[(1.266,.23,.156,gold),(1.279,.232,.158,navy),(1.355,.244,.152,navy),(1.4,.124,.107,sky)])
limb('Spine',[(1.351,.171,.155,'8d1f37'),(1.371,.217,.164,'cc2b35'),(1.422,.19,.167,'fc5431'),(1.478,.146,.136,'ff8449')])
oval('Spine',(.0,1.327,.165),(.049,.052,.02),gold)
oval('Spine',(.0,1.327,.18),(.032,.038,.019),sky)
for s,lr in [(-1,"L"),(1,"R")]:
    bone('Shoulder'+lr,(s*.228,1.297,0),'Spine')
    bone('Elbow'+lr,(s*.266,1.025,0),'Shoulder'+lr)
    bone('Thigh'+lr,(s*.106,.81,0),'Hips')
    bone('Knee'+lr,(s*.106,.449,.013),'Thigh'+lr)
    bone('Boot'+lr,(s*.106,.102,0),'Knee'+lr)
    limb('Thigh'+lr,[(.412,.066,.078,ink),(.491,.073,.086,'353451'),(.69,.093,.109,'453451'),(.808,.097,.109,'31263e')],(s*.106,0,0))
    limb('Knee'+lr,[(.075,.061,.075,boot),(.155,.069,.076,boot),(.264,.081,.083,tan),(.338,.084,.095,boot),(.349,.09,.098,gold),(.361,.09,.099,tan),(.398,.088,.099,boot),(.406,.086,.094,gold),(.415,.07,.078,ink),(.48,.067,.079,ink)],(s*.106,0,0))
    loft('Boot'+lr,[(.005,.08,.132,0,.048,'251e30'),(.033,.081,.138,0,.047,ink),(.046,.082,.137,0,.046,'d98a49'),(.053,.081,.135,0,.044,boot),(.081,.077,.129,0,.044,tan),(.119,.065,.09,0,.012,boot),(.17,.061,.075,0,0,boot)],14,(s*.106,0,0),power=.77)
    limb('Shoulder'+lr,[(.998,.062,.063,navy),(1.102,.061,.064,navy),(1.152,.085,.086,gold),(1.166,.086,.088,'f6e1c5'),(1.228,.092,.093,cream),(1.3,.093,.097,cream),(1.353,.059,.064,cream)],(s*.25,0,0))
    limb('Elbow'+lr,[(.793,.06,.065,boot),(.827,.079,.07,gold),(.846,.074,.07,boot),(.91,.069,.075,tan),(.964,.076,.079,boot),(.98,.077,.08,gold),(.994,.067,.075,navy),(1.07,.061,.066,navy)],(s*.267,0,0))
    oval('Elbow'+lr,(s*.273,.773,.01),(.055,.085,.064),boot)
    oval('Elbow'+lr,(s*.246,.788,.06),(.032,.054,.03),tan)
    oval('Elbow'+lr,(s*.34,.89,0),(.02,.038,.038),sky,finish='Shine')
    # Split lined jacket panels with a gold embroidered border.
    loft('Tailcoat',[(.49,.018,.023,.15*s,-.235,gold),(.536,.081,.038,.147*s,-.212,gold),
      (.555,.092,.039,.142*s,-.204,sky),(.582,.104,.04,.13*s,-.2,teal),
      (.73,.116,.054,.118*s,-.147,navy),(.906,.086,.053,.088*s,-.103,teal)],12)
    for j in range(2):
        oval('Tailcoat',(s*(.15-.019*j),.6+.058*j,-.247+.021*j),(.011,.019,.006),gold,(0,0,.18*s),8,5)
    oval('Spine',(s*.149,1.2,-.115),(.023,.191,.029),tan,(0,0,-s*.16))
# Saddle leather pack, top roll, piping and enamel compass.
for y,w,h,d,z,c in [(1.071,.166,.156,.081,-.196,boot),(1.073,.156,.147,.083,-.205,tan),
                     (1.151,.168,.088,.057,-.248,'683734'),(1.17,.162,.087,.052,-.257,'b36634')]:
    oval('Pack',(.03,y,z),(w,h,d),c,power=.42)
for x in [-.066,.126]:
    oval('Pack',(x,1.076,-.283),(.018,.127,.018),'4c2830',power=.6)
    oval('Pack',(x,1.089,-.3),(.023,.019,.006),gold,power=.45)
for d,z,c in [(.051,-.307,gold),(.042,-.314,navy)]:
    oval('Pack',(.03,1.153,z),(d,d,.013),c,n=16)
for s in [-1,1]:
    oval('Pack',(.03,1.153,-.33),(.007,.034,.008),cream,(0,0,.68*s))
# Trailing scarf ribbons swept left in the wind.
for i in (0,1):
    tuft('Scarf',(-.111,1.403,-.127),.59-.175*i,.061,.018,-.146+.12*i,.22,
         ['b61d30','f64029','ff6736','ffb94c'],(pi+.34,-.34,.29),12)
# Soft jaw, ears, lashes and shaded irises.
loft('Skull',[(1.427,.05,.053,0,.085,'df9067'),(1.467,.123,.125,0,.048,skin),
 (1.554,.185,.175,0,.016,'ffdcbe'),(1.662,.193,.183,0,.01,skin),
 (1.746,.166,.16,0,0,'ffbd92'),(1.814,.071,.072,0,0,skin)],28,power=.89)
for s in [-1,1]:
    oval('Skull',(s*.183,1.565,-.004),(.036,.056,.029),skin)
    oval('Skull',(s*.193,1.497,-.004),(.013,.032,.015),gold)
    for x,y,z,w,h,d,c in [(.082,1.595,.181,.047,.041,.008,'321d32'),(.08,1.588,.184,.045,.037,.008,'fff6e8'),
        (.078,1.59,.189,.026,.037,.009,'167b85'),(.078,1.6,.194,.017,.026,.008,'232036'),(.068,1.614,.202,.008,.009,.005,'fffefa')]:
        oval('Skull',(x*s,y,z),(w,h,d),c,(0,s*.28,s*.12))
    oval('Skull',(s*.085,1.648,.174),(.043,.007,.008),'893831',(0,s*.28,s*.12))
    oval('Skull',(s*.112,1.545,.168),(.03,.009,.004),'fb9678',(0,s*.38,0))
oval('Skull',(0,1.539,.19),(.011,.014,.012),skin)
oval('Skull',(0,1.503,.176),(.03,.004,.007),'ac523f')
# Layered gold hair. Roots overlap the crown, ends lift away from the cheeks.
oval('Skull',(0,1.714,-.034),(.22,.173,.213),['ac5b34','ed963e',hair],n=24,rings=12)
for i in range(18):
    a=(i+.2)*tau/18
    side=sin(a); front=cos(a)
    length=(.209+.024*sin(i*12.2)) if front>.48 else .317+.059*cos(i*4.17)
    tuft('Skull',(.154*side,1.819,.143*front-.011),length,.075,.065,
        .035*side+.028*sin(i),-.057*front+.024,['f4b559','ffe292',hair,'e69546','cd7039'],(pi+.077*front,0,.076*side),12)
for s in [-1,1]:
    tuft('Skull',(.165*s,1.73,.09),.35,.045,.053,.018*s,-.056,['ffcf6a','faaf50','f99438'],(pi,0,0))
    tuft('Ponytail',(.022*s,1.79,-.168),.325+.05*s,.073,.078,.087*s,.093,['ee9239',hair,'ffc258'],(pi+.76,0,0))
    tuft('Skull',(.036*s,1.823,-.152),.134,.054,.027,.087*s,.017,[red,'ff6838'],(.74,0,0))
oval('Skull',(0,1.826,-.188),(.074,.05,.049),red)
oval('Skull',(0,1.82,-.235),(.023,.023,.008),gold)
tuft('Skull',(-.035,1.828,0),.135,.027,.024,.109,-.035,['eb983b',hair],(.47,0,0))
export()
