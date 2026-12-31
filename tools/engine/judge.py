"""Runs inside GNU Backgammon (see README.md): judges boards made by positions.mts or exam.mts."""
import os
import time
from array import array

import gnubg

name, plies, start, end = os.environ["FILE"], int(os.environ["PLIES"]), int(os.environ["START"]), int(os.environ["END"])
boards = array("b")
boards.frombytes(open(f"/w/{name}", "rb").read())
end = min(end, len(boards) // 26)
money = gnubg.cubeinfo(1, -1, 0, 0, (0, 0))
context = gnubg.evalcontext(0, plies, 1, 0, 0.0)
points = range(1, 26)
out = array("f")
began = time.time()
for i in range(start, end):
    s = boards[26 * i : 26 * i + 26]
    theirs = tuple([-s[25 - p] if s[25 - p] < 0 else 0 for p in points])
    mine = tuple([s[p] if s[p] > 0 else 0 for p in points])
    # Win, gammon, backgammon, lost gammon, lost backgammon; each contains the ones after it.
    out.extend(gnubg.evaluate((theirs, mine), money, context)[:5])
open(f"/w/{name}.{plies}.{start}.lab", "wb").write(out.tobytes())
print("judged", end - start, "boards,", round((end - start) / (time.time() - began)), "per second")
