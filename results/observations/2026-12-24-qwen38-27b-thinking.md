# Qwen3.8 27B (thinking on), 2026-12-24
Reviewer: Claude Opus 5.6
Setup: NInfer 0.18.0-rtx3090, Q4/Q5 mix with int8 cache, context 65,536, RTX 3090 24 GB, internet unknown. Same model file and server as the thinking-off entry, with the server's own defaults for thinking mode (temperature 1.0 instead of 0.7, no presence penalty). 5 runs, not the standard 10, at the owner's choice.
Scores: build 3.1 ± 6.2, facts 0.0 ± 0.0, 5 graded, 0 errors, 5 cut off
Timings: median 252.3 s (244.2 to 256.0), first token 0.36 s (0.25 to 0.57), 95.3 tokens/s (93.9 to 98.4). Other models were running on separate machines at the same time.
Review: truth, diagram, art and page all 0 (0 to 0). No run produced a usable page.
What it does well: Nothing could be judged from the finished output.
What it gets wrong: Every run used all 24,000 tokens. Runs 1 to 4 returned no visible answer at all. Run 0 started its page but was cut off before any page content.
Behaviour worth knowing: Thinking took 64,161 to 78,193 characters per run. With thinking off, the same model finished all 5 pages in about 8,400 tokens each.
Doubts about the grading:
- The low score measures failing to finish within the token limit, not the quality of a finished page.
- The thinking text was not saved for these runs, so it is unknown whether the model was looping or working slowly towards an answer.
- Run 0 gets 10 points for a blank page, because it has no script errors and fits a phone.

Correction, 2026-12-24: this entry first gave the weights as INT8. That was wrong. The download notes for the file describe mostly 4-bit and 5-bit weights, with a 4-bit embedding and a 6-bit output head. Only the context cache is int8. The scores are unchanged.
