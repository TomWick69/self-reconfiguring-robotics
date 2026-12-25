"""Set the paper and the guide with pdfLaTeX. Works from any folder.

The styles come from the shaping project, the pictures and tables from research/.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parent
temp = root / 'tmp/pdfs'
temp.mkdir(parents=True, exist_ok=True)
sources = {p.stem: p for folder in ('papers', 'guides') for p in sorted((root / folder).glob('*.tex'))}
env = {**os.environ, 'TEXINPUTS': os.pathsep.join(['.', str(here), str(root.parent / 'shaping/research'), ''])}
for name in sys.argv[1:] or sources:
    assert name in sources, f'{name} is not one of: ' + ', '.join(sources)
    source = sources[name]
    for _ in range(2):
        done = subprocess.run(['pdflatex', '-interaction=nonstopmode', '-halt-on-error', f'-output-directory={temp}', source.name],
                              cwd=source.parent, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if done.returncode:
            print(done.stdout.decode('utf8', 'replace')[-2400:])
            sys.exit(done.returncode)
    log = (temp / (name + '.log')).read_text(encoding='utf8', errors='replace')
    for line in log.splitlines():
        if any(word in line for word in ('Overfull', 'Warning', 'undefined', 'Missing character', 'MISSING')):
            print(line)
    shutil.copyfile(temp / (name + '.pdf'), source.with_suffix('.pdf'))
    print('Built', source.with_suffix('.pdf'))
