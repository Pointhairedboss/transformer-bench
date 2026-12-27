# Rules, written before the 20-page test

Score: correct, readable pages out of the pages made. A page passes only if all seven checks hold.

1. Encoder: self-attention, then feed-forward.
2. Decoder: masked self-attention, then cross-attention, then feed-forward.
3. Cross-attention: queries from the decoder's masked part, keys and values from the encoder's final output.
4. All five parts have an arrow from the part's own input into its add and normalise step.
5. Both stacks are shown as repeated 6 (or N) times, and the repeat covers the whole layer and nothing else.
6. Embedding plus positional encoding on both inputs; decoder output to linear to softmax; no invented or wrong wiring.
7. Diagram text at least 8 px high in the finished page at a 1280 px wide window (`diagram_text_px`).

## Borderline cases, decided in advance from the trial

Pass: an outer box named "6 identical layers" also holds the inputs, but an inner box covers exactly the layer; a repeated correct arrow; one box for "embedding plus positional encoding".
Fail: embedding runs through positional encoding and is never shown as added; layer details not joined to the stack; repeat counts that contradict each other; a dead-end box.
Any other close call is listed in the report with the reason.

## Running

- Every page counts. A page cut off by the token limit fails.
- A page lost to a crash, stop or network fault is made again with its own seed, and reported.
- One repair of a diagram that does not draw is part of the method. Repaired pages are counted.
- Marking: diagrams from all models shuffled, names removed, marked before the key is opened. The marker is Claude, who also wrote these rules. A person can check a sample.
- History and art are reported separately and do not change the score.
