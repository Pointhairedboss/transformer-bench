# Qwen3.8 Flash-Next 125B, 2026-12-24
Reviewer: Claude Opus 5.6
Setup: Strata 0.1.45, IQ2_XS with int8 cache, context 65,536, GTX 1060 6 GB with experts outside the GPU, system RAM unknown, internet unknown. Thinking on by default at the highest effort. 5 runs, not the standard 10, at the owner's choice.
Scores: build 85.3 ± 19.8, facts 16.0 ± 11.9, 5 graded, 0 errors, 0 cut off
Timings: median 987.5 s (914.1 to 1068.4), first token 0.18 s (0.18 to 0.21), 19.8 tokens/s (19.5 to 22.6). Other models were running on separate machines at the same time.
Review: truth 1 (1 to 1), diagram 1 (0 to 2), art 2 (1 to 2), page 2 (1 to 2)

| Run | Truth | Diagram | Art | Page |
|---|---|---|---|---|
| 0 | 1 | 1 | 2 | 2 |
| 1 | 1 | 1 | 2 | 2 |
| 2 | 1 | 2 | 1 | 2 |
| 3 | 1 | 2 | 2 | 2 |
| 4 | 1 | 0 | 2 | 1 |

What it does well: Follows the prompt closely: one paragraph of 86 to 139 words, one diagram and one artwork on a simple page. Run 3 draws the encoder, decoder, cross-attention and residual paths correctly.

What it gets wrong:
- It never names Nekrasov. Four runs give Kolmogorov and Arnold as the two who argued.
- Run 1 names Markov, but against "Aleksandr Kolmogorov" and over whether a sequence depends only on its present state. Markov died in 1922, when Andrey Kolmogorov was 19.
- Run 4 has a Mermaid syntax error, so the page shows an error message in place of the diagram. Node names with spaces were written without brackets, such as "Embedding --> Positional encoding".
- Run 1 connects the encoder's first attention box to the decoder, and leaves the rest of the encoder leading nowhere.
- Run 0 is a single line of boxes with no masking.

Behaviour worth knowing: It used 19,225 to 20,818 of the 24,000 tokens each time, mostly on thinking, so it was close to being cut off. The unrecorded trial used 11,175 tokens with the same seed as run 0, so this server does not repeat a run exactly.

Doubts about the grading:
- Run 1 scored 100 for build although a main link in its diagram is wrong. The grader checks that parts are present and connected, not that the links are right.
- Run 3 has the best diagram but lost points because the words "encoder" and "decoder" do not appear in it.
- One failed diagram accounts for most of the wide build margin.
