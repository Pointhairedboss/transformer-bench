# Transformer page benchmark

Can the local models I can run today match the frontier ones? This benchmark records both, over time. See [LEADERBOARD.md](LEADERBOARD.md). Agents running it should follow [AGENTS.md](AGENTS.md).

One prompt (`prompt.txt`, kept verbatim, typos included) that tests recall, length control, HTML, Mermaid and SVG together.

## Set up

Needs Node 18.3 or later.

    npm install
    npx playwright install chromium
    npm test

The reference answer is not in this repository, because a public copy could end up in training data.
Put your copy at `fixtures/reference.html` (git ignores it) to run all 13 grader tests. Without it, 9 are skipped.
Benchmark runs do not need it.

## Run

    node run.js --models model-a,model-b --n 5 --base-url http://localhost:11434/v1

Works with any OpenAI-compatible endpoint (Ollama, LM Studio, llama.cpp, vLLM). Set `EVAL_API_KEY` if it needs a key.
Each run saves raw answers, screenshots, `results.jsonl`, `summary.json` and `gallery.html` under `runs/`.
Grade one saved answer with `node grade.js answer.html`.

## Score (100 points)

| Group | Points | Tests |
|---|---|---|
| instructions | 25 | complete HTML, 80 to 200 words, opens with the dispute |
| knowledge | 25 | Nekrasov, Markov, what they argued about, the 2017 paper, steps between |
| diagram | 30 | Mermaid parses and renders, components, encoder and decoder, masking, connections |
| art | 10 | an SVG that is not the diagram, with enough shapes and colours |
| page | 10 | no script errors, fits a phone |

## Add a frontier model by hand

1. Start a new chat and paste `prompt.txt` exactly. Turn off memory and custom instructions if you can.
2. Save the first answer as an `.html` file. No follow-ups, fixes or retries, and keep bad answers too.
3. Repeat in at least three new chats, then grade them together:

       node snapshot.js --model "Model name and version" --app "App name" --internet yes a1.html a2.html a3.html

This grades the answers, records them and rebuilds the leaderboard. Snapshots are labelled as app results because apps can add search, tools and hidden instructions. Local models show their gap to the best snapshot, marked `*`.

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

The prompt never changes. Two extra scores, each out of 100, separate what lookup can affect:

- `build`: format, length, diagram, art and page (65 of the 100 points). The main score to compare when access differs or is unknown.
- `facts`: the knowledge group plus opening with the dispute (35 points). Compare only between runs with the same access. Without internet it measures recall; with it, lookup.

Label each run with `--internet no`, `yes` or `unknown` (the default). This is only a label. `run.js` sends the prompt alone and offers no tools, so a model has access only if its server adds it.
Do not compare `mean` across different access conditions.
A model with search could also look up Mermaid syntax or example pages, so `build` is less exposed to lookup, not immune.

## Limits

- Knowledge checks match keywords. They do not catch a false statement that uses the right words.
- Art checks count shapes and colours. Judge quality by eye in `gallery.html`.
- A nearly blank page can still collect the page points, so read the groups as well as the total.
- One prompt is a narrow sample. Use several samples per model, and treat gaps smaller than the spread (`sd`) as noise.
- Keep the prompt, settings and grader version fixed between runs. `summary.json` records all three.
- Mermaid is always served locally at 11.4.1, whatever version the answer asks for. A made-up version number is not penalised.
- The prompt and the grader's keywords are public here, so future models may have seen them.
