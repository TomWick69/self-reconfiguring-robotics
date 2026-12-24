"""Set papers and guides with pdfLaTeX. Works from any folder.

The shared styles and all pictures are found in research/ through TEXINPUTS.
"""
from pathlib import Path
import os,sys,shutil,subprocess
here=Path(__file__).resolve().parent
root=here.parent
temp=root/'tmp'/'pdfs'
temp.mkdir(parents=True,exist_ok=True)
sources={p.stem:p for folder in ('papers','guides') for p in sorted((root/folder).glob('*.tex'))
         if '\\documentclass' in p.read_text(encoding='utf8')}
env={**os.environ,'TEXINPUTS':os.pathsep.join(['.',str(here),''])}
for name in sys.argv[1:] or sources:
    assert name in sources,f'{name} is not one of: '+', '.join(sources)
    source=sources[name]
    for _ in range(2):
        p=subprocess.run(['pdflatex','-interaction=nonstopmode','-halt-on-error',f'-output-directory={temp}',source.name],
                         cwd=source.parent,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        if p.returncode:
            print(p.stdout.decode('utf8','replace')[-2400:])
            sys.exit(p.returncode)
    log=(temp/(name+'.log')).read_text(encoding='utf8',errors='replace')
    for line in log.splitlines():
        if any(v in line for v in ('Overfull','Warning','undefined','Missing character')):print(line)
    shutil.copyfile(temp/(name+'.pdf'),source.with_suffix('.pdf'))
    print('Built',source.with_suffix('.pdf'))
