"""Recompute the archived tables without modifying timing measurements."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import os
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
tables = root / 'results'
sources = ['src/engine.js', 'src/dynamics.js', 'src/challenges.js', 'src/spines.js', 'src/families.js',
           'tests/audit.js', 'tests/family-audit.js', 'research/benchmark.js', 'research/stress.js',
           'research/platforms.js', 'research/verify.py', 'research/family-study.js', 'research/spine-study.js']


def hashes():
    return {key: hashlib.sha256((root / key).read_bytes()).hexdigest() for key in sources}


def reproduce():
    if not __debug__:
        raise RuntimeError('Enable Python assertions for verification')
    before = hashes()
    with TemporaryDirectory(prefix='morph-replication-') as folder:
        destination = Path(folder)
        env = dict(os.environ, MORPH_RESULTS=folder)

        def run(script):
            subprocess.run(['node', 'research/' + script + '.js'], cwd=root, env=env, check=True)

        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(run, ['benchmark', 'stress', 'platforms', 'family-study', 'spine-study']))
        for study in ['family-study', 'spine-study']:
            csv = study + '.csv'
            if (destination / csv).read_bytes() != (tables / csv).read_bytes():
                raise ValueError('Repeat differs from archived ' + csv)
        if before != hashes():
            raise RuntimeError('Source files changed during the repeat')
        subprocess.run([sys.executable, 'research/verify.py', folder], cwd=root, check=True)
        for study in ['family-study.json', 'spine-study.json']:
            (tables / study).write_bytes((destination / study).read_bytes())
        print('Verified all repeated tables and refreshed study manifests.')


if __name__ == '__main__':
    reproduce()
