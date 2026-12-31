"""Trains a net on boards judged by GNU Backgammon.

python train.py KIND INPUT_LAYER SECOND_LAYER ROUNDS OUT.pt BOARDS...    e.g. contact 256 32 40 contact.pt c1.bin c2.bin

Inputs are in the order of feedBoard in engine.ts. Uses the graphics chip of a Mac.
"""
import glob
import sys

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

kind, wide, narrow, rounds, out, *files = sys.argv[1:]
torch.manual_seed(1)
boards, judged = [], []
for file in files:
    all_boards = np.fromfile(file, np.int8).reshape(-1, 26)
    for lab in glob.glob(f"{file}.0.*.lab"):
        y = np.fromfile(lab, np.float32).reshape(-1, 5)
        start = int(lab.split(".")[-2])
        boards.append(all_boards[start : start + len(y)])
        judged.append(y)
x = np.concatenate(boards)
win, gammon, backgammon, lost_gammon, lost_backgammon = np.concatenate(judged).T
y = np.stack([win - gammon, gammon - backgammon, backgammon, 1 - win - lost_gammon, lost_gammon - lost_backgammon, lost_backgammon], 1).clip(0, 1)
y /= y.sum(1, keepdims=True)
if kind == "race":
    # The app works these out exactly (bearoff.ts).
    own, theirs = x.clip(0), (-x).clip(0)
    exact = (own[:, 7:].sum(1) == 0) & (theirs[:, :19].sum(1) == 0) & (own.sum(1) <= 10) & (theirs.sum(1) <= 10)
    x, y = x[~exact], y[~exact]
order = np.random.default_rng(0).permutation(len(x))
x, y = torch.tensor(x[order], device="mps"), torch.tensor(y[order], device="mps")
kept_back = min(100_000, len(x) // 10)

table = torch.zeros(16, 4, device="mps")
table[1, 0] = table[2, 1] = 1
for c in range(3, 16):
    table[c, 2], table[c, 3] = 1, c - 3


def inputs(s: torch.Tensor) -> torch.Tensor:
    s = s.long()
    own, theirs = s.clamp(min=0), (-s).clamp(min=0)
    off = [(15 - side.sum(1, keepdim=True)).float() for side in (own, theirs)]
    return torch.cat([*off, table[own[:, 25:26]].flatten(1), table[own[:, 1:25]].flatten(1), table[theirs[:, 0:25]].flatten(1)], 1)


class Net(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.a, self.b, self.c = nn.Linear(202, int(wide)), nn.Linear(int(wide), int(narrow)), nn.Linear(int(narrow), 6)

    def forward(self, s: torch.Tensor) -> torch.Tensor:
        return self.c(F.relu(self.b(F.relu(self.a(inputs(s))))))


net = Net().to("mps")
worth = torch.tensor([1.0, 2, 3, -1, -2, -3], device="mps")
batch = 4096
steps = int((len(x) - kept_back) / batch * float(rounds))
optimizer = torch.optim.AdamW(net.parameters(), lr=3e-3, weight_decay=1e-5)
schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, 3e-3, total_steps=steps + 1, pct_start=0.05)
smooth = {k: v.clone() for k, v in net.state_dict().items()}
for i in range(steps):
    pick = torch.randint(kept_back, len(x), (batch,), device="mps")
    logs = F.log_softmax(net(x[pick]), 1)
    loss = -(y[pick] * logs).sum(1).mean() + 2 * (((logs.exp() - y[pick]) @ worth) ** 2).mean()
    optimizer.zero_grad(set_to_none=True)
    loss.backward()
    optimizer.step()
    schedule.step()
    if i % 5 == 0:
        with torch.no_grad():
            for k, v in net.state_dict().items():
                smooth[k].lerp_(v, 0.01)
net.load_state_dict(smooth)
with torch.no_grad():
    error = torch.cat([((F.softmax(net(x[i : i + 20_000]), 1) - y[i : i + 20_000]) @ worth) ** 2 for i in range(0, kept_back, 20_000)])
print(f"{len(x)} boards, off by {error.mean().sqrt().item():.4f} points on boards not learned from")
torch.save(smooth, out)
