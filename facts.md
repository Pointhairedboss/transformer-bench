# Fact sheet

Given to the model when it writes the paragraph of an assembled page. Only the "Facts" section is sent. Changing it changes the test, so bump the version in `assemble.js`.

## Facts

- In 1902 the Moscow mathematician Pavel Nekrasov claimed that the law of large numbers holds only for independent events. He tied this to the religious doctrine of free will.
- Andrey Markov, of St Petersburg, disagreed. In 1906 he proved that the law can also hold for events that depend on one another, using what are now called Markov chains.
- In 1913 Markov applied his chains to language, analysing 20,000 letters of Pushkin's Eugene Onegin.
- In 1948 Claude Shannon used Markov chains to approximate English text, predicting each letter or word from the ones before it.
- Recurrent neural networks later processed text one step at a time, carrying a memory forward.
- In 2014 Dzmitry Bahdanau, Kyunghyun Cho and Yoshua Bengio added attention to a recurrent translation model, so it could look back at the most relevant words of the source sentence.
- In 2017 Ashish Vaswani and colleagues, mostly at Google, published "Attention Is All You Need". Their Transformer dropped recurrence and relied on attention.
- The dispute is an early root of modelling sequences with probability. It did not lead directly to the Transformer.

## Sources

- Nekrasov and Markov: E. Seneta, "Markov and the Birth of Chain Dependence Theory", International Statistical Review, 1996; E. Seneta, "Statistical Regularity and Free Will: L.A.J. Quetelet and P.A. Nekrasov", International Statistical Review 71(2), 2003, https://projecteuclid.org/euclid.isr/1069172302
- Eugene Onegin: B. Hayes, "First Links in the Markov Chain", American Scientist, 2013, https://www.americanscientist.org/node/3483
- Shannon: https://spectrum.ieee.org/andrey-markov-and-claude-shannon-built-the-first-language-generation-models
- Attention, 2014: https://arxiv.org/abs/1409.0473
- Transformer, 2017: https://arxiv.org/abs/1706.03762

Historians do not fully agree on how literally Nekrasov made the claim about independence. Markov read him that way.
