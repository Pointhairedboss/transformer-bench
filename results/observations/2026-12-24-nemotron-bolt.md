# Nemotron 3.5 Bolt 74B-A9B, 2026-12-24
Reviewer: Claude Opus 5.6
Setup: llama.cpp b1-7d7f028, IQ2_XXS with q8_0 cache, context 65,536, Jetson AGX Xavier 32 GB, internet unknown. Thinking on by default. The file hash comes from the owner's inventory and was not checked again. 5 runs, not the standard 10, at the owner's choice.
Scores: build 84.0 ± 1.5, facts 21.4 ± 0.0, 5 graded, 0 errors, 0 cut off
Timings: median 1087.1 s (311.2 to 1336.1), first token 0.31 s (0.31 to 0.34), 8.6 tokens/s (8.5 to 8.8). Other models were running on separate machines at the same time.
Review: truth 1 (1 to 1), diagram 1 (1 to 1), art 2 (1 to 2), page 2 (2 to 2)

| Run | Truth | Diagram | Art | Page | Thinking tokens | Answer tokens |
|---|---|---|---|---|---|---|
| 0 | 1 | 1 | 2 | 2 | 8,982 | 2,194 |
| 1 | 1 | 1 | 2 | 2 | 781 | 1,939 |
| 2 | 1 | 1 | 1 | 2 | 8,639 | 2,758 |
| 3 | 1 | 1 | 2 | 2 | 7,177 | 2,146 |
| 4 | 1 | 1 | 1 | 2 | 894 | 1,889 |

Thinking tokens are the total minus the answer, counted with the server's own tokenizer, so they are close but not exact.

What it does well: Very steady build scores. Clean, readable pages that keep to one paragraph of 93 to 152 words.

What it gets wrong:
- It never names Nekrasov or Markov on a page. Two runs name nobody, two give Kolmogorov and Arnold, and one gives Kolmogorov and "Alexander Solomonoff". Ray Solomonoff was American.
- Run 3 places Kolmogorov and Arnold's debate in "early 20th-century Russia". Arnold was born in 1937.
- No diagram has a decoder, masking or cross-attention. Run 2 draws the architecture in two unconnected parts.

Behaviour worth knowing:
- It doubts the story in its thinking but states it as fact on the page. In run 3 it wrote "Actually, I realize I should not fabricate historical facts" and "the user didn't ask for disclaimers". The page then says the two "famously debated".
- In run 1 it wrote that "there isn't a famous 'Transformer argument' between two specific Russians". The page gives no hint of this.
- Two runs thought for under 900 tokens and took about 5 minutes. The other three thought for over 7,000 and took 18 to 22 minutes, for build scores about the same.
- The unrecorded trial, with the same seed as run 0, had the same scores and token count.

Doubts about the grading:
- Run 1 was given credit for the substance of the dispute because the word "independently" matches a keyword. Its text is not about that dispute, so its facts score is 14.3 points too high.
- The equal facts scores do not mean equal answers: run 1 earned its points on different checks.
- The narrow build margin comes from repeating the same simple design, not from high quality.
