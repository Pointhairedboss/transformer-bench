# Baseline results, 27 December 2026

20 pages from each of three setups. The diagrams were shuffled and marked with the model names hidden.

| | NemoChonk 95B, high | Flash-Next 125B, medium | Qwen3.8 27B, medium |
|---|---|---|---|
| **Correct and readable** | **18 of 20** | 13 of 20 | 11 of 20 |
| Likely range (95%) | 14 to 19 | 9 to 16 | 7 to 15 |
| Predicted beforehand | 17 to 20 | 13 to 18 | 8 to 12 |
| Total time | 80 min | 192 min | 47 min |
| **Minutes per correct page** | **4.5** | 14.8 | **4.3** |
| Median and slowest page | 4.0 and 5.6 min | 9.7 and 13.0 min | 2.3 and 4.6 min |
| Tokens per second | 75 | 23 | 110 |
| Diagrams repaired | 0 | 0 | 1 |
| If every close call fails / passes | 16 / 18 | 11 / 16 | 11 / 11 |

- NemoChonk is confirmed as the baseline by the rule set beforehand: at least 17, and at least 5 more than the 27B.
- Chance of a gap this big between equal setups (Fisher's exact test, two-sided, not corrected for making three comparisons): NemoChonk and the 27B 0.03, NemoChonk and Flash-Next 0.13, Flash-Next and the 27B 0.75.
- To match the 27B's minutes per correct page at its present accuracy, Flash-Next would have to run about 3.4 times faster. Perfect accuracy alone would only bring it to 9.6 minutes.

## What went wrong

| Fault | NemoChonk | Flash-Next | 27B |
|---|---|---|---|
| Embedding step drawn inside the part that repeats 6 times | 2 | 4 | 4 |
| Residual arrows missing | 0 | 0 | 3 |
| Other wrong or stray wiring | 0 | 3 | 1 |
| Text too small to read | 0 | 0 | 1 |

None of the ten embedding faults had a separate "layer input" box, and no diagram with one had that fault. Asking for one is an untested idea, found by looking at these results.

## What the models were asked

Three fresh chats per page, no system prompt. The exact text is in `assemble.js`.

1. **Paragraph:** "Write one paragraph of no more than 200 words explaining the history of the transformer architecture, with the historic argument between two Russian mathematicians as its starting point. Use only the facts below. Return only the paragraph." Followed by the facts in `facts.md`.
2. **Diagram:** "Draw the original transformer architecture, encoder and decoder, as a Mermaid flowchart. Do not start a label with a list marker such as "+", "-" or "1.", because Mermaid cannot show it. Lay it out from top to bottom, starting with "flowchart TB". Follow the facts below. Return only the Mermaid code." Followed by the facts in `benchmark/diagram-facts.md`.
3. **Art:** "Create one SVG vector image that expresses the idea of the transformer as a work of art, not as a technical diagram. The idea: every word in a sentence looks at every other word at once. Return only the SVG code."

## Help the models had

- The task was split into three, and the facts were supplied.
- Three lines exist because of faults seen in earlier trials: the list-marker warning, the top-to-bottom layout, and the last fact (draw the embedding outside the repeated box).
- One chance to repair a diagram that does not draw, with Mermaid's own error message. Used once in 60.
- A script joins the parts into a fixed page. It never corrects what a model wrote.

## Setups

| | Sampling and source | Ran on |
|---|---|---|
| NemoChonk Nano 95B A7B, Strata "Ultra" file | temperature 1.0, top_p 1.0, min_p 0.005, [Mistral](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview) | Strata engine 0.1.96, RTX 3090 24 GB, model's system RAM limited to 33 GB |
| Qwen3.8 Flash-Next 125B, IQ2_XS | temperature 1.0, top_p 0.95, top_k 20, [Qwen](https://huggingface.co/Qwen/Qwen3.8-Flash-Next) | Strata, GTX 1060 6 GB, system RAM unknown |
| Qwen3.8 27B, Q4/Q5 mix | temperature 1.0, top_p 0.95, top_k 20, [Qwen](https://huggingface.co/Qwen/Qwen3.8-27B) | NInfer 0.18.0, RTX 3090 24 GB |

Card versions and line numbers are in `benchmark/settings.json`. Both Qwen models default to xhigh thinking; medium was our choice.

## What could have skewed this

- **The prompts were tuned on the 27B**, in earlier trials with other seeds.
- **One marker, Claude, who also wrote the rules.** The names were hidden, but a model's style can still be recognised.
- **One ruling was made while marking**, with the names still hidden: a box that only names a point, such as "output of last layer", may sit inside the repeated part. It passed two NemoChonk pages and one Flash-Next page.
- **Two slower models were dropped.** Hy4 and Nemotron were to make 5 pages each and be marked with the rest. The test was closed first, so their predictions in `PREDICTIONS.md` were never tested.
- **The speed rules were written after the lock**, when 7 of Flash-Next's page times were known. No page had been marked.
- **Two marks from the Flash-Next trials were wrong**, found later by the automatic check: medium got 3 of 5 trial diagrams right, not 4, and xhigh got 1 of 5, not 2. The older figures still stand in `PREDICTIONS.md` and `settings.json`, which are kept as written.
- **Different machines, engines and compression.** This compares setups, not models in general.
- **Not reviewed:** the art, and the history beyond a keyword check.

## The automatic check

`check-diagram.js` was written after the marking, using these 60 diagrams, so agreeing with all 60 proves little. On 75 older diagrams it had never seen, which were marked by hand without hiding the names, it agreed on 66 (88%). It passed 3 the marker had failed and failed 6 the marker had passed. In two of those six the marker was wrong.

It was then corrected using those misses. It now agrees on 72 of the 75, but that is no longer a fair test.
Known gap: it can pass a diagram whose repeat counts contradict each other.

## The data

`pages.jsonl` has one line per page: model, seed, verdict, reason, text size, timings, the paragraph and the diagram code. They are the models' own words, errors included.
