"""Build with pdfLaTeX from either the repository root or this directory."""
from pathlib import Path
import sys,shutil,subprocess
here=Path(__file__).resolve().parent
root=here.parent
temp=root/'tmp'/'pdfs'
target=root/'output'/'pdf'
temp.mkdir(parents=True,exist_ok=True)
target.mkdir(parents=True,exist_ok=True)
papers=['paper','robot-families','spines','crossing','siphon',
        'guide','guide-1-modules','guide-2-motion','guide-3-planning','guide-4-energy','guide-5-evidence']
for file in sys.argv[1:] or papers:
    assert file in papers
    for _ in range(2):
        p=subprocess.run(['pdflatex','-interaction=nonstopmode','-halt-on-error',f'-output-directory={temp}',file+'.tex'],
                         cwd=here,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        if p.returncode:
            print(p.stdout.decode('utf8','replace')[-2400:])
            sys.exit(p.returncode)
    log=(temp/(file+'.log')).read_text(encoding='utf8',errors='replace')
    for line in log.splitlines():
        if any(v in line for v in ('Overfull','Warning','undefined','Missing character')):print(line)
    shutil.copyfile(temp/(file+'.pdf'),target/(file+'.pdf'))
    print('Built',target/(file+'.pdf'))

