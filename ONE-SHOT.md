# The one-shot test

The original way to use this repository: `prompt.txt` alone, one answer, no help. It is kept for quick, unassisted comparisons. For choosing between setups, use the 20-page benchmark in [README.md](README.md). Results are in [LEADERBOARD.md](LEADERBOARD.md), and the two tests are never ranked together.

## Run

    node run.js --models model-a,model-b --n 5 --base-url http://localhost:11434/v1

Works with any OpenAI-compatible endpoint (Ollama, LM Studio, llama.cpp, vLLM). Set `EVAL_API_KEY` if it needs a key.
Each run saves raw answers, screenshots, `results.jsonl`, `summary.json` and `gallery.html` under `runs/`.
Grade one saved answer with `node grade.js answer.html`.
Score a saved run again after the grader changes, without running a model: `node run.js --regrade runs/OLD --out runs/NEW`.

## Score

Each part is out of 100. They are never added together, so a diagram typo costs the diagram and nothing else.

| Part | Tests |
|---|---|
| history | names Nekrasov and Markov, opens with their dispute, says what it was about, the 2017 paper, steps between |
| diagram | Mermaid renders, every label is readable, components, encoder and decoder, masking, and whether the arrows make sense |
| page | complete HTML, one paragraph of at most 200 words, art present, no script errors, fits a phone |

Two things a script cannot judge are marked by hand from 0 to 3: whether the history is **true**, and how well the **art** expresses the idea. Mark art with the model names hidden. Put marks in `review.json` in the run's folder before recording it: `{"<answer name>": {"truth": 1, "art": 2}}`.

The arrow checks ask four questions: is the diagram in one piece, does the input reach the output, does attention lead to feed-forward, and does the end of the encoder feed cross-attention?

## Add a frontier model by hand

1. Start a new chat and paste `prompt.txt` exactly. Turn off memory and custom instructions if you can.
2. Save the first answer as an `.html` file. No follow-ups, fixes or retries, and keep bad answers too.
3. Repeat in at least three new chats, then grade them together:

       node snapshot.js --model "Model name and version" --app "App name" --internet yes a1.html a2.html a3.html

This grades the answers, records them and rebuilds the leaderboard. Snapshots are labelled as app results because apps can add search, tools and hidden instructions.

## Standard settings

These are the defaults in `run.js`. Change one and the result goes in a different table.

| Setting | Standard | Why |
|---|---|---|
| Prompt | `prompt.txt` alone, no system prompt | Same task for everyone |
| Output limit | 24,000 tokens, thinking included | Room to think and still finish the page. Running out is a result, shown as "Cut off" |
| Context window | 32,768 tokens or more | Must hold the prompt and the whole output |
| Sampling | The server's own defaults for the model | One forced temperature suits some models and harms others |
| Thinking | The model's default | Another mode is a separate entry, such as "Model (thinking off)" |
| Runs | 10 | Needed to tell models apart |

Context cache: its size only matters if it is too small for the window above. Compressing it (such as `q8_0` or `q4_0`) can change answers, so record it with the quantisation, such as `--quant "Q4_K_M, q8 cache"`. Reusing a cached prompt changes only the time to first token, and the prompt is short.

Scores can be compared across machines. Speeds can be compared only on the same hardware and server.

## Record and compare

    node records.js add runs/<run> --kind local --quant Q4_K_M --hardware "RTX 4090"
    node records.js compare --current old-model --candidate new-model

`add` appends to `results/records.jsonl` and rebuilds the leaderboard. It leaves out server addresses. The model name, hardware and other details you pass become public once pushed.

`compare` needs at least 10 runs of each model with identical settings. It exits 0 to upgrade, 10 to keep the current model, 11 when the evidence is unclear and 2 when the two cannot be compared. It never deploys anything.
One prompt is not enough reason to replace a model. Treat an upgrade result as a pass into wider private tests, not as the final say.

Some hosted models reject a set temperature. The standard settings leave it out.

## Internet access

The prompt never changes. Lookup mostly affects `history`, so compare that part only between runs with the same access. Without internet it measures recall; with it, lookup.

Label each run with `--internet no`, `yes` or `unknown` (the default). This is only a label. `run.js` sends the prompt alone and offers no tools, so a model has access only if its server adds it.
A model with search could also look up Mermaid syntax or example pages, so the other parts are less exposed to lookup, not immune.

## Limits

- History checks match keywords. A page that invents a dispute, or says there was none, still earns points for the 2017 paper and the steps before it. Read it beside the truth mark.
- Arrow checks find boxes by their labels, so an unusual label can be missed.
- One prompt is a narrow sample. Use several samples per model, and treat gaps smaller than the spread (`sd`) as noise.
- Keep the prompt, settings and grader version fixed between runs. `summary.json` records all three.
- Mermaid is always served locally at 11.4.1, whatever version the answer asks for. A made-up version number is not penalised.
- The prompt and the grader's keywords are public here, so future models may have seen them.
