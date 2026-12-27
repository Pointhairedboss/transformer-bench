# Parts of the original Transformer

Covers: transformer architecture, transformer model, transformer diagram
For: build

- The Transformer has an encoder and a decoder. Each is a stack of 6 identical layers.
- The encoder input is the input embedding added to a positional encoding.
- Each encoder layer has two parts in order: multi-head self-attention, then a feed-forward network.
- The decoder input is the output so far, shifted right, as an embedding added to a positional encoding.
- Each decoder layer has three parts in order: masked multi-head self-attention, then cross-attention, then a feed-forward network.
- In cross-attention the queries come from the decoder's masked self-attention, and the keys and values come from the output of the last encoder layer.
- Every one of these parts has a residual connection around it: the part's input is added to its output, and the sum goes through layer normalisation.
- The output of the last decoder layer goes through a linear layer and then softmax, which gives the probability of each possible next token.
- The embedding and positional encoding happen once, before the first layer, so draw them outside the repeated box.

## Sources

- Vaswani et al., "Attention Is All You Need", 2017, section 3 and figure 1: https://arxiv.org/abs/1706.03762
