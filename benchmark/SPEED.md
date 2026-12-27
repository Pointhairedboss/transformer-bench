# How speed is counted

Added 27 December 2026 at about 4 pm, after the lock and after 7 of Flash-Next's 20 pages, whose times had been seen. No benchmark page had been hand-marked. The locked pass rules and predictions are unchanged.

Speed sits beside the correct-page score. The two are never blended into one number.

1. Main speed figure: **minutes per correct page** = total time for all pages made, failures and repairs included, divided by pages that pass all seven checks. With no correct pages it is "none", not a number.
2. Also shown: median and slowest time per page, tokens per second, tokens per page, and time for each of the three steps.
3. The overall assessment names the most accurate model, the fastest per correct page, and any model beaten on both by another one. A small accuracy gap that 20 pages cannot separate is called a tie, and speed then decides between them.
4. Hy4 and Nemotron make only 5 pages, so their minutes per correct page is marked as rough.

## What the times mean

They are for this model on this machine, not for the model alone. The machines, model compression, engines and thinking levels all differ. The report lists them, with any memory cap in force.
NemoChonk's speed depends on how much system RAM it may use (trial: about 61 tokens/s with a 30 GB cap, about 89 without). The cap used for its 20 pages is reported.
Loading time is left out. Time lost to a crash or restart is left out and reported.

## Speed targets

For each setup, the report shows how many times faster it must run to match the best minutes per correct page at its current accuracy, and whether perfect accuracy alone would be enough. Known slow spots in a setup (memory caps, experts held in system RAM, compression) are listed beside its target.
A change that only affects speed can be checked with a few same-seed pages: the answers should match. A change that can alter answers (compression, thinking level, sampling) needs the 20 pages again.
