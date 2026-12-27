# Transformer page benchmark

How good a page can a local model build, and how long does each good one take?

The model makes one web page about the transformer in three separate steps: a paragraph on its history, a diagram of the architecture, and a piece of art. The score is how many of 20 pages have a **correct and readable diagram**, and how many minutes each correct page cost.

## Baseline, 27 December 2026

| Setup | Correct and readable | Minutes per correct page | Hardware |
|---|---|---|---|
| NemoChonk 95B, high | **18 of 20** | 4.5 | RTX 3090 24 GB, 64 GB RAM |
| Qwen3.8 Flash-Next 125B, medium | 13 of 20 | 14.8 | GTX 1060 6 GB, system RAM unknown |
| Qwen3.8 27B, medium | 11 of 20 | 4.3 | RTX 3090 24 GB, 64 GB RAM |

NemoChonk's lead over the 27B is probably real (p = 0.03). The other gaps could be chance. Prompts, settings, faults and everything that could have skewed this: [benchmark/baseline/RESULTS.md](benchmark/baseline/RESULTS.md). An [example page](benchmark/baseline/example-page.png) by NemoChonk.

## Test a model

Needs Node 18.3 or later, and any OpenAI-compatible server that reports token use (llama.cpp, vLLM, Ollama, LM Studio). Set `EVAL_API_KEY` if it needs a key.

    npm install
    npx playwright install chromium
    npm test

    node bench.js run --model MODEL-ID --name my-run --base-url http://localhost:8080/v1 --extra '{"temperature":1.0,"top_p":0.95}'

This makes 20 pages with the locked prompts and seeds, marks the diagrams, and compares the result with the baseline. For `--extra`, use the sampling settings the model's maker recommends and note where you found them. To repeat a baseline model, use `--like nemochonk` (or `flash-next`, `qwen38-27b`) instead.

Try `--n 1` under another name first, to catch a broken setup cheaply. Pages, diagrams and thinking are saved in `runs/NAME`, which git ignores.

## Test a change to a setup

1. Write down what you expect before you run it.
2. Change one thing.
3. If it should only affect speed (memory limits, offloading), run a few pages: the same seeds should give the same diagrams. If it can change the answers (compression, thinking level, sampling, prompts), run all 20.
4. `node bench.js check runs/NAME` marks a run again and shows the comparison.

This test is nearly too easy for NemoChonk. At 18 of 20 it can show that a change made things worse or faster, but not reliably that it made them more accurate.

## Mark by hand

The automatic check agreed with marks made by hand on 66 of 75 diagrams it had never seen. Use it to work quickly, and mark by hand before you publish or decide something that matters:

    node bench.js blind runs/marking runs/A runs/B     # shuffled, names hidden
    node bench.js score runs/marking                   # after you fill in marks.txt

The seven checks and the rules for close calls are in [benchmark/RULES.md](benchmark/RULES.md). `node check-diagram.js FILE.txt` checks a single Mermaid file.

## What is here

| | |
|---|---|
| `bench.js` | the benchmark: run, check, blind, score |
| `benchmark/` | the locked test: rules, facts given to the model, settings with sources, predictions, how speed is counted |
| `benchmark/baseline/pages.jsonl` | all 60 baseline pages: diagram, paragraph, verdict, reason and timings. Also useful for testing another checker |
| `check-diagram.js` | the automatic diagram check |
| `assemble.js`, `facts.md`, `grade.js` | make and render the pages. Locked |
| [ONE-SHOT.md](ONE-SHOT.md) | the older test: one prompt, one answer, no help |

## Limits

- It measures one task. A good score means a model can follow a fact sheet into a correct diagram, not that it is good in general.
- The facts are given to the model, so this does not test what it remembers.
- History and art do not count towards the score. `grade.js` checks the history by keyword only.
- `bench.js run` refuses to start if a locked file has changed. To change the test, make a new version with its own baseline.
- A step that takes over 60 minutes is stopped and the page is lost. Very slow setups will hit this.
- Times only compare on the same hardware. This repository is public, so future models may have seen the task.
