"""3D pictures for the paper on joint planning, taken from the offline simulator page."""
from figstyle import folder,ROOT
from plates import Board,Image
out=folder('paper')
def put(image,name,width):
    image.resize((width,round(width*image.height/image.width)),Image.LANCZOS).save(out/(name+'.jpg'),quality=91)
    print((out/(name+'.jpg')).relative_to(ROOT),flush=True)
with Board() as b:
    b.lab('fork',0,weights=[5,4,2,1])
    put(b.plate(27,width=3300,height=1560,wide=52,middle=[23.5,13],tilt=.9),'hero',1650)
    # The third move of the way to two rows: a corner, a slide and one more corner.
    b.show(envelope=True)
    view=dict(width=1300,height=880,wide=9.6,middle=[17.6,8.1],yaw=-.32,tilt=.86)
    for i,part in enumerate((.02,.3,.58,.97)):
        put(b.plate(19,part,**view),f'move{i}',650)
    b.show(envelope=False)
    for name,weight in (('wide',1),('medium',5),('narrow',25)):
        b.lab('fork',0,weights=[weight,4,2,1])
        at=b.do("""()=>{const f=run.frames.map((f,i)=>[i,f.p%map.W,lib.shapes[f.s].w]).filter(([,x,w])=>x<=23&&x+w>24);
            return f[Math.floor(f.length/2)][0]}""")
        put(b.plate(at,width=1600,height=1020,wide=33,middle=[23.5,13],tilt=.95),'route-'+name,800)
    b.lab('hidden',0)
    for i,at in enumerate((3,22,55,85)):
        put(b.plate(at,width=1600,height=960,wide=50,middle=[23.3,13.4],tilt=.98),f'sense{i}',800)
