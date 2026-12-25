"""The look of charts and drawings is shared with the shaping project. Only the folders and some colors are other ones."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parent / 'shaping/research'))
import figstyle  # noqa: E402

figstyle.ROOT, figstyle.FIGURES, figstyle.RESULTS = ROOT, ROOT / 'research/figures', ROOT / 'results'
from figstyle import *  # noqa: E402,F401,F403

# The swarm without a brain, and the planner that sees everything. Checked for color-blind readers on white.
SWARM, PLANNER = '#d95f02', '#5a3fd0'
# What a module does, the same colors as on the page
HEAD, MOVES, LEAVES, HELPS, COUNTS, SHAKES = '#ee7fac', '#f2a600', '#6a4ce2', '#00b894', '#257de0', '#ec4647'
