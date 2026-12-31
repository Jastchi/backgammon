# How the analysis engine was made

Our own small nets, taught by GNU Backgammon. It judged millions of boards on this machine; the nets learned its answers.
Nothing of GNU Backgammon is in this repository or in the app. Everything here is free and runs on a Mac.

```bash
docker build -t gnubg tools/engine && mkdir work && cd work
RUN="node --import ../app/test/resolve.mjs"                                       # in bash; run several at once
$RUN ../tools/engine/positions.mts contact 1 2000000 c1.bin                      # 12 million in all were used
$RUN ../tools/engine/positions.mts race 1 1500000 r1.bin                         # 5 million
../tools/engine/judge.sh c1.bin 0 0 99999999                                     # 0 = without looking ahead
uv venv && uv pip install torch numpy
.venv/bin/python ../tools/engine/train.py contact 256 32 40 contact.pt c*.bin    # judges the moves
.venv/bin/python ../tools/engine/train.py contact 32 8 30 quick.pt c1.bin c2.bin # picks which moves to judge
.venv/bin/python ../tools/engine/train.py race 64 16 40 race.pt r*.bin
.venv/bin/python ../tools/engine/pack.py contact.pt quick.pt race.pt > ../app/src/analysis/weights.ts
```

Then measure, and keep the new nets only if they are better:

```bash
$RUN ../tools/engine/exam.mts make && ../tools/engine/judge.sh exam.bin 2 0 99999999
$RUN ../tools/engine/exam.mts mark 2 400
```

The numbers to beat are in the skill `analysis`. The layer sizes must be multiples of 4 for the second one.

## What the reasons are based on

How much each thing on the board is worth is learned from the finished engine, so do this again after changing the nets:

```bash
$RUN ../tools/engine/reasons.mts 1 4000 d1.json                                  # five of these were used
.venv/bin/python ../tools/engine/reasons.py d*.json > ../app/src/analysis/worths.ts
```
