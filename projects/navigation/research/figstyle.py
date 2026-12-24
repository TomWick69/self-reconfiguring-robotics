"""One look for the charts and picture strips of all papers and guides."""
import csv,json,statistics,subprocess
from collections import defaultdict
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.lines import Line2D
from matplotlib.patches import Polygon

ROOT=Path(__file__).resolve().parents[1]
# Full text width of the papers, so that type keeps its size.
WIDE=6.46
INK,MUTED,GRID,FAINT='#162f3b','#5b6f79','#e2e8e7','#b3c0c0'
# Checked for color-blind readers on white. Orange and blue are left to the
# pictures, where they mean climbing and coming down.
HUES={'triangle':'#a8326f','cube':'#b98a00','hexagon':'#0b9a78','dodecahedron':'#5a3fd0'}
UP,DOWN,LEVEL='#ff5a1f','#2f7bf6','#7f8691'
# One hue from light to dark for amounts, and the gray of walls on flat maps.
AMOUNT=LinearSegmentedColormap.from_list('amount',['#d3ebe4','#7cc4b2','#1f9277','#00513f'])
WALL,FLOOR='#c9cfd6','#f6f8f9'
NAMES={'triangle':'Triangular prism','cube':'Cube','hexagon':'Hexagonal prism',
    'dodecahedron':'Rhombic dodecahedron','octahedron':'Truncated octahedron'}
STANCES={'flat':'on a face','edge':'on an edge','edge-along':'on an edge, turned','upright':'upright',
    'blunt-turned':'on a blunt corner'}
# The first of these that is installed. They share their widths, except for the last.
FONT=next(f for f in ('Liberation Sans','Arial','Helvetica','DejaVu Sans') if f in font_manager.get_font_names())
plt.rcParams.update({'font.family':FONT,'font.size':8,
    'axes.titlesize':8.5,'axes.titleweight':'bold','axes.titlelocation':'left','axes.titlepad':7,'axes.labelsize':8,
    'text.color':INK,'axes.labelcolor':MUTED,'axes.titlecolor':INK,'axes.edgecolor':FAINT,'axes.linewidth':.6,
    'xtick.color':FAINT,'ytick.color':FAINT,'xtick.labelcolor':MUTED,'ytick.labelcolor':MUTED,
    'xtick.labelsize':7.5,'ytick.labelsize':7.5,'xtick.major.size':0,'ytick.major.size':0,'xtick.major.pad':5,'ytick.major.pad':4,
    'axes.spines.top':False,'axes.spines.right':False,'axes.spines.left':False,'axes.axisbelow':True,
    'axes.grid':True,'axes.grid.axis':'y','grid.color':GRID,'grid.linewidth':.6,
    'lines.linewidth':1.6,'lines.solid_capstyle':'round','lines.solid_joinstyle':'round',
    'legend.frameon':False,'legend.fontsize':7.5,'pdf.fonttype':42,'figure.dpi':150})

def folder(name):
    path=ROOT/'research/figures'/name
    path.mkdir(parents=True,exist_ok=True)
    return path
def save(fig,path):
    """Vector file for the paper. The clock is left out so that a rebuild gives the same bytes."""
    fig.savefig(path.with_suffix('.pdf'),metadata={'CreationDate':None},dpi=300)
    plt.close(fig)
    print(path.with_suffix('.pdf').relative_to(ROOT),flush=True)
def ask(script):
    """What a line of JavaScript prints as JSON, run in the project folder. For numbers that only the simulator knows."""
    return json.loads(subprocess.run(['node','-e',script],cwd=ROOT,capture_output=True,text=True,check=True).stdout)
def table(name,**only):
    """Rows of a results file as dictionaries, with numbers where they can be read as such."""
    def value(x):
        try:
            return float(x)
        except ValueError:
            return x or None
    with (ROOT/'results'/(name+'.csv')).open() as f:
        rows=[{k:value(v) for k,v in row.items()} for row in csv.DictReader(f)]
    return [r for r in rows if all(r[k]==v for k,v in only.items())]
def group(rows,by,y):
    """Values of y for every combination of some columns, over the rows that found a plan."""
    found=defaultdict(list)
    for r in rows:
        if r['ok'] and r[y] is not None:
            found[tuple(r[k] for k in by)].append(r[y])
    return found
def middle(rows,x,y):
    """Median of y at every x, over the rows that found a plan."""
    found=defaultdict(list)
    for r in rows:
        if r['ok'] and r[y] is not None:
            found[r[x] or 0].append(r[y])
    return [(k,statistics.median(v)) for k,v in sorted(found.items())]
def dots(ax,points,color,**more):
    """A line with round markers that stay apart from whatever they cross."""
    style=dict(color=color,marker='o',ms=5,mew=1.2,mec='white')|more
    return ax.plot(*zip(*points),**style)[0]
def spread(places,gap):
    """Move labels apart until they are at least a gap from each other, but no farther than needed."""
    order=sorted(range(len(places)),key=lambda i:places[i])
    out=[places[i] for i in order]
    for _ in range(400):
        moved=False
        for i in range(len(out)-1):
            miss=gap-(out[i+1]-out[i])
            if miss>1e-6:
                out[i]-=miss/2
                out[i+1]+=miss/2
                moved=True
        if not moved:
            break
    result=[0]*len(places)
    for k,i in enumerate(order):
        result[i]=out[k]
    return result
def ends(ax,labels,gap,reach=.045,pad=.012):
    """Name lines at their right end. A thin leader joins a label that had to move."""
    right=ax.get_xlim()[1]
    width=right-ax.get_xlim()[0]
    for (text,x,y),at in zip(labels,spread([l[2] for l in labels],gap)):
        ax.plot([x+width*.012,right+width*reach],[y,at],color=FAINT,lw=.6,clip_on=False,zorder=1)
        ax.text(right+width*(reach+pad),at,text,va='center',fontsize=7.5,clip_on=False)
def picture(ax,image,title=None,note=None):
    ax.imshow(image,interpolation='lanczos')
    bare(ax)
    if title:
        ax.set_title(title,fontsize=8,pad=3)
    if note:
        ax.text(0,-.02,note,transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
def bare(ax):
    ax.set_xticks([])
    ax.set_yticks([])
    ax.grid(False)
    for s in ax.spines.values():
        s.set_visible(False)
def keys(target,items,**where):
    """Legend with a dot for a color and a line for a stance."""
    marks=[Line2D([],[],color=c,lw=0,marker='o',ms=5.5) if s=='dot' else Line2D([],[],color=c,lw=1.6,ls=s) for _,c,s in items]
    return target.legend(marks,[t for t,_,_ in items],handletextpad=.5,columnspacing=1.6,**where)
def outline(ax,points,face,edge=INK,**more):
    ax.add_patch(Polygon(points,closed=True,facecolor=face,edgecolor=edge,**(dict(lw=.9,joinstyle='round')|more)))
