# Setu Guide: what we may legitimately use (datasets, small models, methods)

Research date: 28 December 2026. Scope: Sambandh's in-app relationship guide "Setu Guide" (rule-based: regular expressions, written situations, TF-IDF stage; Node.js function on Vercel, region bom1).

Legend:
- **[V]** read on the source itself on 28 Dec 2026 (fetched with curl or WebFetch; every URL is in the verification log at the end).
- **[NV]** seen only in a search-engine snippet; not confirmed on the source.
- **Est.** my own arithmetic, not a figure from any source.
- Licence readings below are a research summary, not legal advice. Confirm with counsel before anything ships.

---

## 1. Dataset licences

| Dataset | Licence (quoted) | Commercial use? | Size | Language | Fit for Setu Guide | Source URL |
|---|---|---|---|---|---|---|
| **EmpatheticDialogues** (Rashkin et al. 2019) | Repo LICENSE: "Attribution-NonCommercial 4.0 International" [V]. HF `facebook/empathetic_dialogues`: `license:cc-by-nc-4.0` [V]. **Conflict:** ParlAI task README says "This dataset has been released under the CC-BY-4.0 License" [V]. | **No.** Treat as NC until Meta resolves the conflict. | "25k conversations grounded in emotional situations" [V], 32 emotion labels [V] | English. Written by "810 US workers" on MTurk [V] | High topical fit (listener replies to feelings), but US crowd role-play | https://github.com/facebookresearch/EmpatheticDialogues |
| **GoEmotions** (Demszky et al. 2020) | Data: "All datasets in this repository are released under the CC BY 4.0 International license". Code: "All source files in this repository are released under the Apache 2.0 license" [V]. The HF card says only `apache-2.0` [V], which describes the repo, not the data. | **Yes**, with attribution | 58,009 examples; 27 emotions + Neutral; filtered split 43,410 / 5,426 / 5,427 [V] | English Reddit. Raters "were all native English speakers from India" [V] | Good taxonomy and English cue words; Reddit register. The raw files carry the Reddit username [V]. The filtered train/dev/test files hold only text, label ids and comment id [V], so use those. | https://github.com/google-research/google-research/tree/master/goemotions (licence sentence is in the repository's top-level README) |
| **DailyDialog** (Li et al. 2017) | Original page (Wayback copy, 21 Jun 2020): "The dataset is only for research purposes. Without permission, it may not be used for any commercial purposes." Also: "The original copyright of all the conversations belongs to the source owner." [V]. HF card: "licensed under CC BY-NC-SA 4.0" [V]. The live site returns HTTP 410 [V]. | **No** | 13,118 dialogues [V] | English, crawled "from various websites which serve for English learner" [V] | Low (textbook English) | https://web.archive.org/web/20200621213850/http://yanran.li/dailydialog.html |
| **MELD** (Poria et al.) | Repo LICENSE: GNU GPL v3 [V]. HF card: `gpl-3.0` [V]. | **Avoid.** The utterances and clips come "from Friends TV series" [V]. A GPL on the repo cannot clear rights in the show's dialogue (my reading). | >1,400 dialogues, 13,000 utterances; 7 emotions + sentiment [V] | English; text, audio and video | Low | https://github.com/declare-lab/MELD |
| **ESConv** (Liu et al. 2021) | LICENSE: CC BY-NC 4.0 [V]. README: "Copyright © 2021 CoAI Group, Tsinghua University. All rights reserved. Data and codes are for academic research use only." [V] | **No** | 1,300 conversations, 10 topic problems (README) [V]; 1,053 in the paper [V] | English, trained crowdworkers [V] | Very high for the *strategy framework* (§3.1); the data itself is unusable for us | https://github.com/thu-coai/Emotional-Support-Conversation |
| **PersonaChat / ConvAI2** | ParlAI `convai2` README: "License: CC 4.0 BY", and that folder's LICENSE is the CC BY 4.0 text [V]. The `personachat` folder's LICENSE_DOCUMENTATION is also the CC BY 4.0 text [V]. HF `conv_ai_2`: `license: unknown` [V]. ParlAI code is MIT [V]. | **Yes**, with attribution, per ParlAI's notices | 162,064 utterances over 10,907 dialogs; 1,155 personas [V] | English; paired MTurk workers acting assigned personas [V] | Low to medium: small talk and persona-consistency tests | https://github.com/facebookresearch/ParlAI/tree/main/parlai/tasks/convai2 |
| **MultiWOZ** | "released by Paweł Budzianowski from Cambridge Dialogue Systems Group under the MIT License" [V] | **Yes** | 10k dialogues (3,406 single-domain, 7,032 multi-domain) [V] | English; Wizard-of-Oz with turkers; tourist booking [V] | Low for content. Useful as a model for state schemas. | https://github.com/budzianowski/multiwoz |
| **SemEval-2020 Task 9 SentiMix** | Zenodo record 3974927, licence `cc-by-4.0` [V]. The task website now returns 404 [V]. | **Yes**, with attribution. The text is tweets; platform terms not checked. | Hinglish 20k (+ Spanglish ~19k); positive / negative / neutral; word-level language IDs [V] | Roman Hinglish | Medium: Hinglish sentiment and language-ID evaluation | https://zenodo.org/records/3974927 (read through the Zenodo API; the HTML page returned 403) |
| **L3Cube-HingCorpus** | "L3Cube-HingCorpus, and L3Cube-HingLID is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License" [V] | **No** | 52.93M sentences, 1.04B tokens, "scraped from Twitter" [V] | Roman Hinglish | Relevant, but NC | https://github.com/l3cube-pune/code-mixed-nlp |
| **L3Cube-HingLID** | Same sentence [V] | **No** | 31,756 / 6,420 / 6,279 samples [V] | Hinglish | Language ID; NC | same |
| HingBERT, HingBERT-LID (*models*, not data) | HF cards: `license: cc-by-4.0` [V] | Yes, with attribution | ~110M params (Est. from 438 MB fp32 file [V]) | Roman Hinglish | Possible Hinglish encoder | https://huggingface.co/l3cube-pune/hing-bert |
| **IndicCorp v2** (AI4Bharat) | "All the datasets created as part of this work will be released under a CC-0 license and all models & code will be release under an MIT license" [V] | **Yes** | 20.9B tokens, 24 languages [V]; ~301 GB on HF [V] | Hindi (Devanagari) and 23 others | Medium: Hindi frequency lists for normalisation; not chat | https://huggingface.co/datasets/ai4bharat/IndicCorpV2 |
| **IndicNLP suite corpus** (IndicCorp v1 / AI4Bharat-IndicNLP) | "IndicNLP Corpus is licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License" [V] | **No** | 12 languages; Hindi 63.1M sentences, 1.86B tokens (news) [V] | Indic | Superseded by v2 (CC0) | https://github.com/AI4Bharat/indicnlp_corpus |
| **BHAAV** (Hindi emotion) | Zenodo record 3457467, licence `cc-by-4.0` [V] | **Yes**, with attribution. Rights in the source stories not checked. | 20,304 sentences from 230 stories, 18 genres; labels anger / joy / suspense / sad / neutral [V] | Hindi (Devanagari) | Medium: Hindi emotion cue words; literary narration, not chat | https://zenodo.org/records/3457467 (read through the Zenodo API) |
| **EmoInHindi** (LREC 2022) | Request form: "This dataset is intended only for non-commercial, educational and/or research purposes only." [V] | **No** | 1,814 dialogues, 44,247 utterances, 16 labels + intensity [V] | Hindi; Wizard-of-Oz mental-health and legal counselling [V] | Topically close; unusable | https://aclanthology.org/2022.lrec-1.627/ |
| Hinglish emotion tweets (Wadhawan & Aggarwal 2021) | Repo has no licence (GitHub API `license: null`) [V] | **No** (all rights reserved by default) | ~150k tweets [NV] | Hinglish | — | https://github.com/anshulwadhawan/emotion_detection |
| **PHINC** (chat normalisation) | Authors' lab (LingoIITGN) HF card: `license: cc-by-4.0` [V] | **Yes**, with attribution | 13,738 Hinglish→English pairs, 54 annotators [V] | Roman Hinglish, English | High for normalisation tests | https://huggingface.co/datasets/LingoIITGN/PHINC |
| **Aksharantar** (transliteration) | "Manually collected data: Released under CC-BY license. Mined dataset (from Samanantar and IndicCorp): Released under CC0 license. Existing sources: Released under CC0 license." [V] | **Yes** (attribution for the manual part) | 26M pairs, 21 languages [V]; Hindi–English training set 1,299K [V] | Indic words ↔ Roman | High: lexicon of romanised Hindi variants | https://huggingface.co/datasets/ai4bharat/Aksharantar |
| **Dakshina** (transliteration) | "The dataset is licensed under CC BY-SA 4.0." [V] | **Yes**, but ShareAlike applies to adapted material | 12 South Asian languages; 25,000-word training lexicons and romanised sentences [V] | Native + Latin script | High for romanisation; share-alike obligations | https://github.com/google-research-datasets/dakshina |
| Hinglish-TOP | GitHub licence: Apache-2.0 (API) [V] | Yes | 10K human-annotated + 170K generated [V] | Hinglish commands | Low (task commands) | https://github.com/google-research-datasets/Hinglish-TOP-Dataset |
| CMU Hinglish DoG | HF tags `cc-by-sa-3.0`, `gfdl`; Licensing Information "[More Information Needed]" [V] | **Unclear** | 8,060 / 960 / 942 examples [V] | Hinglish chat about films | Relevant, but the licence is unclear | https://huggingface.co/datasets/festvox/cmu_hinglish_dog |

**Notes on the table**
- **What "NonCommercial" covers.** CC BY-NC 4.0 defines NonCommercial as "not primarily intended for or directed towards commercial advantage or monetary compensation" [V, from the EmpatheticDialogues LICENSE]. Internal R&D for a paid product is arguably within "commercial advantage". Do not treat NC datasets as safe even for internal tuning.
- **Platform text.** GoEmotions (Reddit), and SentiMix, PHINC and HingCorpus (tweets) carry platform-sourced text. I did not check Reddit's or X's terms. Prefer derived statistics (word lists, counts) over shipping their raw sentences.
- **Licence tags on re-uploads.** I listed the 60 most-downloaded Hugging Face datasets matching "hinglish" [V].
  - Some have no licence tag at all, for example `raj9rthakur/synthesised-conv-hinglish`.
  - Some have "synth" or "synthetic" in the name, for example `Solshine/Hindi_English_QandA_Synth_Data_For_Hinglish_Project` and `shivamgupta/hinglish-s2s-synthetic-calls`.
  - Many have permissive tags but I did not check their provenance.
  - A tag set by an uploader is not evidence of rights. Use only the official releases in the table.

---

## 2. Small open-weight models

### 2.1 Vercel limits (Fluid compute), quoted
Source: https://vercel.com/docs/functions/limitations (page "Last updated December 11, 2026") [V]
- "Maximum memory: Hobby: 2 GB, Pro and Enterprise: 4 GB". Memory table: Hobby "2 GB / 1 vCPU" (default and maximum); Pro and Enterprise default "2 GB / 1 vCPU", maximum "4 GB / 2 vCPU" [V].
- "Maximum duration: Hobby: 300s default and maximum. Pro and Enterprise: 300s default, 800s maximum, and 1800s extended maximum". The 1800 s tier is Beta [V].
- "Size (uncompressed): 250 MB, or 500 MB for Python. Large functions support up to 5 GB" (Beta). "Large functions require fluid compute with Active CPU enabled." [V]
  - The large-functions section names no plan restriction. It says "New projects are eligible for large functions by default"; existing projects opt in with the `VERCEL_SUPPORT_LARGE_FUNCTIONS` environment variable [V].
- Bundle tooling: `excludeFiles` / `includeFiles` in vercel.json; `VERCEL_ANALYZE_BUILD_OUTPUT=1` lists each function's size; "Dynamic imports with variable paths … can make the bundler include every file in a directory." [V]

Source: https://vercel.com/docs/functions/usage-and-pricing (updated 16 Dec 2026) [V]
- **Hobby** includes 4 hours of Active CPU, 360 GB-hrs of Provisioned Memory and 1 million invocations per month. "Hobby teams can't change function memory."
- **Pro** is billed on demand. Mumbai (bom1): **$0.14 per Active CPU hour** and **$0.0116 per GB-hr** [V].
- "Time spent waiting for a database query or an AI model response doesn't count toward Active CPU." [V] An in-process model, by contrast, is all Active CPU (Est.).

Source: https://vercel.com/docs/limits/fair-use-guidelines (updated 15 Dec 2026) [V]
- "Vercel can pause a Hobby team that exceeds its included usage limits." The team typically waits 30 days, and "a paused Hobby team doesn't resume on its own".
- **Risk:** if the live app is on Hobby, a CPU-heavy model could take the whole site down. I did not determine which plan Sambandh is on.

### 2.2 Can transformers.js or ONNX Runtime Node run these models?
- **transformers.js:** "Although Transformers.js was originally designed to be used in the browser, it's also able to run inference on the server." [V] It requires Node.js 20+ and "uses ONNX Runtime" [V].
- **Quantisation:** dtypes include "fp32", "fp16", 8-bit ("q8", "int8", "uint8") and 4-bit ("q4", "bnb4", "q4f16"); "q8" is the default for WASM [V].
- **Model loading:** "By default, Transformers.js uses hosted pretrained models" (README) [V].
  - The Node tutorial shows `env.localModelPath` and `env.allowRemoteModels = false` [V].
  - In a function, bundle the model and turn remote loading off, so a cold start never downloads anything (Est.).
  - Sources: https://huggingface.co/docs/transformers.js/tutorials/node, https://huggingface.co/docs/transformers.js/guides/dtypes and https://raw.githubusercontent.com/huggingface/transformers.js/main/README.md
- **ONNX Runtime Node binding:** CPU binaries ship for Windows, Linux and macOS (x64 and arm64); CUDA only on Linux x64 [V]. https://onnxruntime.ai/docs/get-started/with-javascript/node.html
- **Bundle size is the hard part:**
  - npm `onnxruntime-node` 1.31.1 unpacks to **307.6 MB**, because it carries binaries for every OS [V].
  - The Linux x64 files total **48.1 MB**: `libonnxruntime.so.1` 47.6 MB plus the 0.5 MB binding [V].
  - `@huggingface/transformers` 4.3.2 unpacks to 10.0 MB and depends on onnxruntime-node, onnxruntime-web (150.6 MB unpacked) and sharp [V].
  - A naïve install therefore exceeds 250 MB before any model is added. It must be trimmed with `excludeFiles`: drop the non-Linux ORT binaries, onnxruntime-web and sharp if unused. Then measure it (Est.).

### 2.3 Model table
Sizes are ONNX file sizes on Hugging Face [V] unless marked Est. Runtime memory is roughly file size plus KV cache plus 0.2–0.5 GB runtime overhead (Est.). Licences are quoted from the model card or licence file.

| Model | Params | Licence (quoted / key terms) | Hindi / Hinglish, as the authors state | int8 / int4 size | Realistic in a Vercel function? |
|---|---|---|---|---|---|
| Qwen2.5-0.5B-Instruct | 0.49B [V] | `license: apache-2.0`; LICENSE is "Apache License Version 2.0" [V] | "over 29 languages, including Chinese, English, French, … Thai, Arabic, and more"; Hindi not named [V] | int8 512 MB; q4f16 483 MB [V] | Not in the standard 250 MB bundle. Memory fits; CPU decoding is billed and unmeasured. |
| Qwen2.5-1.5B-Instruct | 1.54B [V] | `apache-2.0` [V] | same [V] | int8 1,579 MB; q4f16 1,222 MB [V] | No (Hobby); marginal on Pro |
| Qwen2.5-3B-Instruct | 3.09B [V] | **Qwen Research License** [V]: "FOR NON-COMMERCIAL PURPOSES ONLY", where "'Non-Commercial' shall mean for research or evaluation purposes only"; "If you are commercially using the Materials, you shall request a license from us." Courts: "The People's Courts in Hangzhou". | same [V] | Est. int8 ~3.1 GB, int4 ~1.8 GB | No (licence and size) |
| Qwen3-0.6B | 0.6B (0.75B with embeddings) [V] | `apache-2.0` [V] | Card: "100+ languages and dialects" [V]. Blog lists Hindi among "119 languages and dialects" [V]. | int8 618 MB; q4f16 570 MB [V] | As Qwen2.5-0.5B |
| Qwen3-1.7B / Qwen3-4B | 2.03B / 4.02B [V] | `apache-2.0` [V] | same | Est. int4 ~1.2 GB / ~2.3 GB | No |
| Qwen3.5-0.8B / 2B (newer, Feb 2026) | 0.8B / 2B language model + vision encoder [V] | `apache-2.0` [V] | "201 languages and dialects"; Hindi not individually named [V] | 0.8B: decoder q4 485 MB + embeddings q4 163 MB [V]; a text-only ONNX exists [V] | As above |
| SmolLM2-135M / 360M / 1.7B-Instruct | 134.5M / 361.8M / 1.71B [V] | Apache 2.0 [V] | "primarily understand and generate content in English" [V] | 135M int8 137 MB, q4f16 118 MB; 360M int8 365 MB, q4f16 273 MB [V] | 135M fits technically; English-only, so poor fit |
| Llama 3.2 1B / 3B-Instruct | 1.23B / 3.21B [V] | **Llama 3.2 Community License** [V]:<br>• Above 700 million monthly active users you "must request a license from Meta".<br>• Must "prominently display 'Built with Llama'".<br>• A model improved with Llama that is "distributed or made available" must include "Llama" at the beginning of its name.<br>• The AUP is incorporated. Gated on HF.<br>**AUP** bans, among others [V]: "Sexual solicitation"; "unauthorized or unlicensed practice of any profession including … medical/health"; "Representing that the use of Llama 3.2 or outputs are human-generated"; "Impersonating another individual". | "Hindi … officially supported" [V]. MMLU Hindi: 33.5 (1B), 43.3 (3B) [V]. | 1B: int8 1,237 MB, q4f16 1,090 MB [V]. Meta's figures for a OnePlus 12 phone under ExecuTorch [V]: 1B SpinQuant 1,083 MB file / 1,921 MB RSS at 50.2 tok/s; 3B 2,435 MB / 3,726 MB RSS at 19.7 tok/s. | No (Hobby); 1B marginal on Pro |
| Gemma 3 1B / 4B-it | 1.0B / 4.3B [V] | **Gemma Terms of Use** ("Last modified: April 1, 2026") [V]:<br>• Users must not break the Prohibited Use Policy.<br>• "Google reserves the right to restrict (remotely or otherwise) usage".<br>• Redistribution must pass the restrictions on.<br>The terms cover the models in their Appendix (Gemma 3 and the first EmbeddingGemma among them); "For Gemma 4 terms, see the Gemma 4 license." [V]<br>The **PUP** ("Last modified: February 21, 2024") bans, among others [V]:<br>• "sexually explicit content … (e.g. sexual chatbots)";<br>• "the illegal or unlicensed practice of any vocation or profession including … legal, medical, accounting, or financial professional practices";<br>• "claiming content was created by a human … in order to deceive". | Family has "multilingual support in over 140 languages" [V]. 1B context is 32K. Global-MMLU-Lite: 34.2 (1B) vs 54.5 (4B) [V]. | 1B: int8 1,002 MB, q4f16 763 MB [V] | No (Hobby); 1B marginal on Pro |
| Gemma 4 E2B-it (newer, Mar 2026) | "2.3B effective (5.1B with embeddings)" [V] | **Apache 2.0** (card and licence page) [V] | "Out-of-the-box support for 35+ languages, pre-trained on 140+ languages" [V] | q4f16 decoder 1,520 MB + embeddings 1,591 MB [V] | No |
| Phi-3.5-mini / Phi-4-mini-instruct | 3.82B / 3.84B [V] | MIT [V] | The "Supported languages" lists do not include Hindi [V] | Phi-3.5 CPU int4 ONNX 2,728 MB [V] | No |
| Sarvam-1 | "2-billion" (2.53B in weights) [V] | **Sarvam AI Research License** [V]: grants rights "for non-commercial and research purposes only"; "Any use … for commercial purposes requires explicit written permission". The card also says it is a "text-completion model … cannot be used directly as a chat or an instruction-following model" [V]. | 10 Indic languages, including Hindi [V] | Est. int4 ~1.5 GB | No (licence) |
| Sarvam-30B / 105B (Mar 2026) | 30B / 105B [V names] | `apache-2.0` tags [V] | Indic | — | No (size) |
| AI4Bharat Airavata | 6.87B [V] | HF `license: llama2`; "a 7B OpenHathi model finetuned on IndicInstruct" [V] | Hindi, instruction-tuned [V] | Est. int4 ~4 GB | No |
| Krutrim-2-instruct | 12B [V] | **Krutrim Community License v1.0** [V]:<br>• "'Commercial Use' means any use of the Software intended for commercial advantage or monetary compensation where more than 1 million monthly active users of the Licensee use the Software".<br>• "Commercial Use is permitted only through a separate commercial license agreement".<br>• The prohibited uses include "unauthorized or unlicensed" professional practice, including "medical/health".<br>Below 1M MAU the position is unclear; ask in writing. | Indic languages, including Hindi [V] | Est. int4 ~7 GB | No |
| **multilingual-e5-small** (embeddings) | 117.7M; 384-dim [V] | MIT [V] | "supports 100 languages from xlm-roberta"; "Each input text should start with "query: " or "passage: ", even for non-English texts." [V] | int8 118 MB [V] | **Yes**, with a trimmed runtime (§2.4) |
| **paraphrase-multilingual-MiniLM-L12-v2** | 117.7M; 384-dim [V] | Apache 2.0 [V] | 50 languages including hi, mr, gu [V] | int8 118 MB [V] | **Yes** |
| LaBSE | 470.9M; 109 languages [V] | Apache 2.0 [V] | multilingual | int8 471 MB [V] | No (bundle) |
| l3cube-pune/indic-sentence-bert-nli | ~237M (Est. from 950 MB fp32 file [V]) | CC BY 4.0 [V] | MuRIL-based; English + 10 Indic languages [V] | Est. int8 ~240 MB (needs ONNX export) | Borderline |
| google/muril-base-cased (encoder) | ~238M (Est.) | Apache 2.0 [V] | "17 Indian languages and their transliterated counterparts" [V] | Est. int8 ~240 MB | Borderline |
| EmbeddingGemma-2 (created 14 Sep 2026) | 740M total: a "270M parameter text backbone" plus "selectively loadable" vision (170M) and audio (300M) encoders; 768-dim with MRL truncation; 8K context [V] | Apache 2.0 [V]. The older embeddinggemma-300m carries `license:gemma` [V]. | "understands 100+ languages" [V] | ONNX size not checked | Promising, but unmeasured |
| IndicBERT-v3-270M (encoder) | 270M [V] | Card says MIT, **but** the page's model tree lists "Base model google/gemma-3-270m" [V]. Gemma 3 is under the Gemma Terms. Those terms require distributed "Model Derivatives" to carry the §3.2 use restrictions [V]. Ask AI4Bharat. | 23 languages [V] | — | Licence unclear |
| Krutrim Vyakyarth (embeddings) | XLM-R based [V] | Krutrim Community License [V] | Indic | — | Licence issue as above |

Licence sources for the table [V]:
- Qwen2.5-3B: https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/raw/main/LICENSE
- Llama 3.2: https://raw.githubusercontent.com/meta-llama/llama-models/main/models/llama3_2/LICENSE, USE_POLICY.md and MODEL_CARD.md in the same folder
- Gemma: https://gemma.ai/resources/terms/ and https://gemma.ai/resources/prohibited-use/ (redirected from ai.google.dev)
- Sarvam-1: https://huggingface.co/sarvamai/sarvam-1/raw/main/LICENSE.md
- Krutrim-2: https://huggingface.co/krutrim-ai-labs/Krutrim-2-instruct/raw/main/LICENSE.md
- Everything else: the model card's `license:` field on Hugging Face, fetched as `/raw/main/README.md` or through the HF model API

Context for Hinglish:
- No generative model card I read claims romanised Hinglish.
- Only MuRIL (transliterated text) and L3Cube's HingBERT (Roman Hinglish) target it.
- CC-100, "an attempt to recreate the dataset used for training XLM-R", includes "hi_rom Hindi Romanized (129M)" [V]. Models built on XLM-R may have seen some romanised Hindi; this must be measured.

### 2.4 Verdict for the existing Vercel function
- **Embedding or encoder model: realistic.**
  - Contents: e5-small or MiniLM-L12-v2 int8 (118 MB) + Linux x64 ORT (48 MB) + transformers.js (10 MB) ≈ 176 MB, plus tokenizer files (not measured) (Est.). That is under 250 MB.
  - Condition: the other platforms' binaries, onnxruntime-web and sharp must be excluded. Confirm with `VERCEL_ANALYZE_BUILD_OUTPUT=1`.
  - Use: semantic matching of written situations, alongside TF-IDF.
  - Cost: per-request CPU time is unmeasured. Measure it before enabling, because on Hobby it counts against the 4 CPU-hour allowance.
- SmolLM2-135M would also fit (137 MB int8), but its card says it is English-first. It is not useful for Hindi.
- **Generative small LLM: not realistic for production on Vercel now.** Reasons:
  - The smallest multilingual ONNX files are 480–650 MB [V], above the 250 MB bundle limit. They need large functions (Beta) or a download at cold start.
  - Decoding is CPU-bound on 1–2 vCPU, and no throughput figure for Vercel exists in what I read.
  - On Pro every CPU-second is billed. Example, assuming 8 CPU-seconds per reply (Est.):
    - CPU: ~$0.31 per 1,000 replies at $0.14/CPU-h.
    - Memory: ~$0.05 per 1,000 for 2 GB held for 8 s at $0.0116/GB-h.
    - On Hobby, 4 CPU-hours a month covers only ~1,800 such replies. Past that, the team can be paused (§2.1).
  - No source shows 0.5–0.8B models handle Hindi/Hinglish emotional support well.

---

## 3. Methods literature

**3.1 ESConv strategies.** Liu et al. 2021, "Towards Emotional Support Dialog Systems", ACL. https://arxiv.org/abs/2106.01144 [V]
- The framework is grounded on Hill's Helping Skills Theory. It has three stages, "Exploration, Comforting and Action", which "can be flexibly adjusted" [V].
- Hill's "insight" stage was adapted to comforting, because insight "usually requires re-interpreting users' behaviors and feelings, which is both difficult and risky for the supporters without sufficient support experience" [V].
- "Some of the described skills are not appropriate in a dialog system setting without professional supervision and experience." The authors give "challenging" as an example, noting "Such skills usually require professional experience" [V].
- The eight strategies are defined in the appendix [V]:
  - Question: "Open-ended questions are best".
  - Restatement or Paraphrasing.
  - Reflection of Feelings.
  - Self-disclosure.
  - Affirmation and Reassurance.
  - Providing Suggestions: "be careful to not overstep and tell them what to do".
  - Information.
  - Others.
- The framework aims at peer-style support "rather than merely professional counseling" [V].
- *Take now:* encode the three stages and eight strategies as the guide's deterministic reply policy and stage tracker, written from the paper's definitions without using the NC data. Drop self-disclosure, since a bot has no experiences to share.

**3.2 EmpatheticDialogues.** Rashkin et al. 2019, ACL. https://arxiv.org/abs/1811.00207 [V]
- About 25k dialogues, each grounded in a situation prompted by one of 32 emotion labels [V].
- Human raters scored responses on a 1–5 Likert scale for "Empathy/Sympathy: did the responses show understanding of the feelings of the person talking about their experience?", Relevance and Fluency [V].
- *Take now:* adopt the situation-plus-emotion structure for our own written situations, and reuse its three rating questions in our human evaluation.

**3.3 GoEmotions taxonomy.** Demszky et al. 2020, ACL. https://arxiv.org/abs/2005.00547 [V]
- 27 fine-grained emotions plus Neutral. The best BERT model's average F1 was ".46 … leaving much room for improvement" [V].
- The repo ships mappings to Ekman's six emotions and to positive / negative / ambiguous [V].
- *Take now:* use the 27+1 labels internally, collapsed to Ekman-6 or 3-way sentiment where rules are thin. Derive English cue words offline under CC BY 4.0 with attribution.

**3.4 Lexical normalisation of noisy text.**
- **Han & Baldwin 2011** (ACL; https://aclanthology.org/P11-1038/ [V]; abstract read via OpenAlex [V]): "Our method uses a classifier to detect ill-formed words, and generates correction candidates based on morphophonemic similarity. Both word similarity and context are then exploited to select the most probable correction candidate for the word. The proposed method doesn't require any annotations".
- **MoNoise** (van der Goot & van Noord 2017; https://arxiv.org/abs/1710.03476 [V]): modular candidate generation (spelling correction, word embeddings, a "static lookup list") with a random-forest ranker.
- **MultiLexNorm** (W-NUT 2021; https://aclanthology.org/2021.wnut-1.55/ [V]): a 12-language benchmark (site) or "13 language variants" (paper). Its code-switched pairs are Indonesian-English and Turkish-German; there is no Hindi [V].
- *Take now:* a JS normaliser with three steps: lookup table, then candidate generation by edit distance and phonetic folding, then ranking by frequency. Seed it from Aksharantar (CC BY / CC0) and IndicCorp v2 (CC0), and check it against PHINC.

**3.5 Code-mixed benchmarks.**
- **GLUECoS** (Khanuja et al. 2020; https://arxiv.org/abs/2004.12376 [V]): English-Hindi and English-Spanish tasks: language identification, POS, NER, sentiment, QA and NLI. Multilingual models "fine-tuned on code-switched data perform best".
- **LinCE** (Aguilar et al. 2020; https://arxiv.org/abs/2005.04322 [V]): ten corpora over four language pairs including Hindi-English; tasks are LID, NER, POS and sentiment.
- *Take now:* report all accuracy figures separately for English, Devanagari Hindi and Roman Hinglish, and include a word-level language-ID step in our test design.

**3.6 Dialogue state tracking.** Jacqmin et al. 2022, "Do you follow me?", SIGDIAL. https://arxiv.org/abs/2207.14627 [V]
- DST tracks "the user's needs at each turn according to the conversation history". It "directly informs the downstream dialogue policy". Generalisability is "still underexplored" [V].
- *Take now:* replace implicit regex memory with an explicit per-conversation state. Slots: topic, emotion, ESConv stage, safety flags, the user's goal, and whose view each statement reflects. Test each slot's update on fixed transcripts.

**3.7 Active listening and MI's OARS.**
- **Rogers & Farson** ("Active Listening", University of Chicago Industrial Relations Center, 1957). The excerpt is hosted by Gordon Training International (https://www.gordontraining.com/free-workplace-articles/active-listening/ [V]).
  - It names three practices: "Listen for Total Meaning", "Respond to Feelings", "Note All Cues".
  - It advises testing understanding "by reflecting in your own words what the speaker seems to mean by his words and actions". It adds that "you never really understand until you can communicate this understanding to the others satisfaction" [V].
- **OARS** (ISSUP page, "Adapted from handouts by David Rosengren and from Miller & Rollnick, Motivational Interviewing, 2nd Edition, 2002"; https://www.issup.net/knowledge-share/resources/2019-10/motivational-interviewing-open-questions-affirmation-reflective [V]):
  - Open questions "invite others to 'tell their story'".
  - Affirmations "must be genuine".
  - Reflective listening is "a primary skill".
  - Summaries are "special applications of reflective listening", useful "at transition points".
- I could not open SAMHSA TIP 35 on NCBI, because of a reCAPTCHA wall.
- *Take now:* make rules for every reply:
  - reflect or restate before any suggestion;
  - prefer open questions;
  - give a summary at topic changes or every few turns;
  - make affirmations specific, never generic praise.

**3.8 Theory-of-mind evaluation.**
- **Sap et al. 2022**, "Neural Theory-of-Mind?", EMNLP (https://arxiv.org/abs/2210.13312 [V]): GPT-3 reached "55% and 60%" on SocialIQa and ToMi. An updated version, marked "extension not peer reviewed", adds that "even GPT-4 performs only 60% accuracy on the ToMi questions related to mental states and realities" [V].
- **ToMi** (Le, Boureau & Nickel 2019, EMNLP; https://aclanthology.org/D19-1598/ [V]): earlier benchmarks "can be solved without theory of mind due to dataset biases".
- *Take now:* add tests where the user reports what a partner or parent believes or knows. The guide must keep the two perspectives separate (for example, never "you feel X" when the user said "she thinks X"). Even large models are weak at this, so rules and state must carry it.

**3.9 Evaluating empathetic responses.**
- **Liu et al. 2016**, "How NOT To Evaluate Your Dialogue System", EMNLP (https://arxiv.org/abs/1603.08023 [V]): machine-translation metrics such as BLEU "correlate very weakly with human judgements in the non-technical Twitter domain, and not at all in the technical Ubuntu domain".
- **ACUTE-Eval** (Li, Weston & Roller 2019; https://arxiv.org/abs/1909.03087 [V]): single-turn pairwise tests and multi-turn Likert scores "both have serious flaws". It proposes comparing two full dialogues pairwise with optimised questions.
- **ConvAI2** (Dinan et al. 2019; https://arxiv.org/abs/1902.00098 [V]): systems "must go beyond single word metrics like perplexity" [V].
- *Take now:* use blind human ratings with ED's three questions plus pairwise A/B comparisons of full transcripts by staff or native speakers, sliced by language. Use automatic metrics only as regression alarms.

**3.10 Active learning.** Settles 2009, "Active Learning Literature Survey", UW–Madison CS Tech. Report 1648. https://minds.wisconsin.edu/handle/1793/60660 [V]
- "a machine learning algorithm can achieve greater accuracy with fewer labeled training instances if it is allowed to choose the training data from which is learns" [V].
- Dialogue example: Hancock et al. 2019 (https://arxiv.org/abs/1901.05415 [V]). Their bot "estimates user satisfaction" and "asks for feedback" when it believes it erred. It does learn from conversation logs, which our policy forbids.
- *Take now:* uncertainty sampling without chat text:
  - log only the matched rule ID, the confidence score and opt-in feedback;
  - staff review the least-confident *categories* and write new situations for them.

**3.11 Preference learning.** Ouyang et al. 2022, "Training language models to follow instructions with human feedback". https://arxiv.org/abs/2203.02155 [V]
- Labeler rankings of outputs train a model with RLHF. "In human evaluations on our prompt distribution, outputs from the 1.3B parameter InstructGPT model are preferred to outputs from the 175B GPT-3, despite having 100x fewer parameters" [V].
- *Take now:* collect consented thumbs or A/B choices between alternative templates for the same situation, storing template IDs and no text. Pick winners per situation with a simple bandit; this is preference learning without a model.

**3.12 Catastrophic forgetting.** Kirkpatrick et al. 2017, "Overcoming catastrophic forgetting in neural networks" (PNAS, DOI 10.1073/pnas.1611835114). https://arxiv.org/abs/1612.00796 [V]; the PNAS page returned 403.
- EWC "remembers old tasks by selectively slowing down learning on the weights important for those tasks" [V].
- *Take now:* the rule-system analogue is a frozen golden test set and a release gate. A new rule may not lower the pass rate on situations already handled, and the high-stakes safety cases get the strictest protection.

---

## 4. Recommendations

### (a) Dataset use classes
- **May use commercially, for training or evaluation, with attribution and a NOTICE file:**
  - GoEmotions (CC BY 4.0 data)
  - PersonaChat / ConvAI2 (CC BY 4.0 per ParlAI)
  - MultiWOZ (MIT)
  - SentiMix (CC BY 4.0)
  - IndicCorp v2 (CC0)
  - BHAAV (CC BY 4.0)
  - PHINC (CC BY 4.0)
  - Aksharantar (CC BY / CC0)
  - Dakshina (CC BY-SA 4.0: keep derived tables separate and accept share-alike)
  - Hinglish-TOP (Apache 2.0)
  - HingBERT models (CC BY 4.0)
  
  For the platform-sourced sets, ship derived statistics, not raw posts.
- **Research reading only. Do not train, tune or benchmark anything that ships:**
  - EmpatheticDialogues (NC; conflicting ParlAI note)
  - ESConv (NC, "academic research use only")
  - DailyDialog (research only)
  - L3Cube-HingCorpus and HingLID (NC-SA)
  - IndicNLP corpus v1 (NC-SA)
  - EmoInHindi (NC)
  
  Their published taxonomies and strategy definitions can guide our own writing; that is my reading, so confirm with counsel. The owner may ask the authors for commercial permission.
- **Not at all, unless clarified in writing:**
  - MELD (TV-series content)
  - the Wadhawan & Aggarwal Hinglish emotion set (no licence)
  - CMU Hinglish DoG (unclear licence)
  - community re-uploads whose only licence signal is a tag

### (b) Model path in three steps
1. **In-process encoder on the existing function, no provider.**
   - What: multilingual-e5-small (MIT) or paraphrase-multilingual-MiniLM-L12-v2 (Apache 2.0), int8, through transformers.js with a local model path and a Linux-only ORT. It does semantic retrieval of situations next to TF-IDF.
   - Owner provides: approval of ~176 MB bundle growth (Est.) and of small Active-CPU use. On Pro that is billed at $0.14/CPU-h in bom1; on Hobby it counts against 4 CPU-h a month.
   - Before enabling: a recorded latency and CPU benchmark, plus a kill-switch flag. No new account and no new vendor.
   - Plan check: if the project is on Hobby, going over the included usage can pause the team (§2.1). Moving to Pro would be a new cost and needs the owner's approval.
2. **Self-hosted small generator outside Vercel, if ever.**
   - What: candidates are Qwen3 / Qwen3.5 (Apache 2.0) or Gemma 4 E2B/E4B (Apache 2.0).
     - The Qwen3 blog lists Hindi among its 119 languages.
     - Llama 3.2 is the only commercially usable small model here whose card calls Hindi "officially supported", but it brings "Built with Llama" and AUP duties.
     - The rule layer chooses the strategy; the model only phrases within it.
   - Excluded on licence grounds:
     - Qwen2.5-3B (Qwen Research License, non-commercial)
     - Sarvam-1 (research only)
     - Krutrim (separate commercial licence above 1M MAU; ask in writing)
     - IndicBERT-v3 (Gemma lineage unresolved)
   - Owner provides:
     - an India-region compute account and a fixed monthly budget (get quotes; not researched here);
     - written approval of the licence terms;
     - a privacy decision: no chat text stored, no training on chats;
     - sign-off on the human-rated evaluation (§3.9) before any user sees output.
3. **Managed inference provider, only if step 2 fails the evaluation.**
   - Owner provides:
     - explicit activation, which current policy forbids;
     - a contract or data-processing terms covering no training on our data, retention and region;
     - a hard spend cap with alerts;
     - user-facing disclosure;
     - legal review under India's privacy law.
   - No provider pricing or terms were researched here.

### (c) Zero-cost work inside the existing Node service today
Pure JS. Any offline preparation runs on a developer machine.
1. **Hinglish normaliser:** lookup, candidates, then ranking (§3.4), seeded from Aksharantar (CC BY/CC0) and IndicCorp v2 frequencies (CC0) and tested on PHINC. Add script detection (Devanagari / Roman / mixed) from Unicode ranges.
2. **Character 3–5-gram TF-IDF** alongside word TF-IDF, to absorb romanisation variants. This is a design suggestion, not a sourced claim.
3. **Emotion layer:** GoEmotions labels with its Ekman and sentiment mappings. English cue words from GoEmotions (CC BY) and Hindi cue words from BHAAV (CC BY), with attribution.
4. **Reply policy:** the ESConv stages and strategies, OARS and Rogers–Farson rules (§3.1, §3.7). Keep the ESConv boundary: no "challenging" or quasi-therapy. The Llama, Gemma and Krutrim policies all forbid unlicensed medical practice, so any future model layer has the same boundary.
5. **Explicit state tracker** (§3.6), with separate slots for the user's and the partner's beliefs (§3.8).
6. **Evaluation set** written by staff plus licensed public examples (GoEmotions, SentiMix, BHAAV, PHINC, PersonaChat), never private chats. Use ED-style 1–5 ratings and pairwise comparisons, reported per language slice.
7. **Privacy-safe learning loop:** log rule IDs, confidence and opt-in thumbs only (§3.10–3.11).
8. **Golden-set release gate** against regressions (§3.12).

---

## 5. Verification log
Generated from the fetch log. Status is the final HTTP status after redirects; "→" shows the final URL when it differs.
- Zenodo HTML pages returned 403, a bot wall; the Zenodo API record JSON was used instead.
- NCBI returned 200 with a reCAPTCHA page and no content.
- The two PDFs fetched by WebFetch could not be text-extracted; facts came from OpenAlex and UW MINDS instead.

All fetches ran on 28 Dec 2026 between 08:38 and 09:02 UTC with curl, using a generic browser User-Agent. Entries: 252 curl fetches + 3 WebFetch calls.

- 200 · https://github.com/facebookresearch/EmpatheticDialogues
- 200 · https://raw.githubusercontent.com/facebookresearch/EmpatheticDialogues/HEAD/LICENSE
- 200 · https://raw.githubusercontent.com/facebookresearch/EmpatheticDialogues/HEAD/README.md
- 200 · https://arxiv.org/abs/1811.00207
- 200 · https://raw.githubusercontent.com/google-research/google-research/master/goemotions/README.md
- 200 · https://raw.githubusercontent.com/google-research/google-research/master/LICENSE
- 200 · https://huggingface.co/datasets/google-research-datasets/go_emotions/raw/main/README.md
- 200 · https://arxiv.org/abs/2005.00547
- 410 · http://yanran.li/dailydialog → https://ww38.yanran.li/dailydialog (domain now parked; used the Wayback copy (dd_wb))
- 200 · https://aclanthology.org/I17-1099/
- 200 · https://raw.githubusercontent.com/declare-lab/MELD/master/README.md
- 200 · https://raw.githubusercontent.com/declare-lab/MELD/master/LICENSE
- 200 · https://affective-meld.github.io/
- 200 · https://raw.githubusercontent.com/thu-coai/Emotional-Support-Conversation/main/README.md
- 200 · https://raw.githubusercontent.com/thu-coai/Emotional-Support-Conversation/main/LICENSE
- 200 · https://arxiv.org/abs/2106.01144
- 200 · https://raw.githubusercontent.com/budzianowski/multiwoz/master/README.md
- 200 · https://raw.githubusercontent.com/budzianowski/multiwoz/master/LICENSE
- 200 · https://arxiv.org/abs/1810.00278
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/LICENSE
- 200 · https://arxiv.org/abs/1801.07243
- 200 · https://arxiv.org/abs/1902.00098
- 200 · https://raw.githubusercontent.com/google-research/google-research/master/README.md
- 404 · https://raw.githubusercontent.com/google-research/google-research/master/goemotions/data/README.md
- 200 · https://research.google/blog/goemotions-a-dataset-for-fine-grained-emotion-classification/
- 404 · https://api.github.com/repos/DeepPavlov/convai/license → https://api.github.com/repositories/87054901/license (no licence file GitHub recognises)
- 200 · https://raw.githubusercontent.com/DeepPavlov/convai/master/README.md
- 200 · https://huggingface.co/api/datasets?search=conv_ai&limit=20
- 200 · https://huggingface.co/api/datasets?search=persona_chat&limit=20
- 200 · https://huggingface.co/api/datasets?search=daily_dialog&limit=20
- 200 · https://arxiv.org/abs/1710.03957
- 503 · http://archive.org/wayback/available?url=yanran.li/dailydialog.html (Wayback availability API unavailable; snapshot fetched directly (dd_wb))
- 404 · https://ritual-uh.github.io/sentimix2020/ (task site gone)
- 200 · https://arxiv.org/abs/2008.04277
- 200 · https://huggingface.co/api/datasets?search=sentimix&limit=20
- 200 · https://raw.githubusercontent.com/l3cube-pune/code-mixed-nlp/main/README.md
- 404 · https://api.github.com/repos/l3cube-pune/code-mixed-nlp/license (repo has no licence file GitHub recognises; licence sentence read in README)
- 200 · https://huggingface.co/l3cube-pune/hing-bert/raw/main/README.md
- 200 · https://huggingface.co/l3cube-pune/hing-bert-lid/raw/main/README.md
- 200 · https://arxiv.org/abs/2204.08398
- 200 · https://raw.githubusercontent.com/AI4Bharat/IndicBERT/main/README.md
- 200 · https://api.github.com/repos/AI4Bharat/IndicBERT/license
- 200 · https://indicnlp.ai4bharat.org/
- 200 · https://arxiv.org/abs/2212.05409
- 200 · https://huggingface.co/datasets/ai4bharat/Aksharantar/raw/main/README.md
- 200 · https://raw.githubusercontent.com/AI4Bharat/IndicXlit/master/README.md
- 200 · https://arxiv.org/abs/2205.03018
- 200 · https://raw.githubusercontent.com/google-research-datasets/dakshina/master/README.md
- 404 · https://api.github.com/repos/google-research-datasets/dakshina/license (no licence file GitHub recognises; licence sentence read in README)
- 200 · https://zenodo.org/api/records/3457467
- 403 · https://zenodo.org/records/3457467 → https://zenodo.org/.within.website/?redir=%2Frecords%2F3457467 (Zenodo bot wall; the API record (bhaav_zen_api) was read)
- 200 · https://arxiv.org/abs/1910.04073
- 200 · https://zenodo.org/api/records/3974927
- 403 · https://zenodo.org/records/3974927 → https://zenodo.org/.within.website/?redir=%2Frecords%2F3974927 (Zenodo bot wall; the API record (sentimix_zen_api) was read)
- 200 · https://aclanthology.org/2022.lrec-1.627/
- 200 · https://forms.gle/gPt1KcBTybQHwJza9 → https://docs.google.com/forms/d/e/1FAIpQLSfFTjDP1GbuEG0LBz6rbhHX5kWH9rhL6WUlxc-T4-I5kHlJjg/viewform?usp=send_form
- 200 · https://huggingface.co/datasets/li2017dailydialog/daily_dialog/raw/main/README.md
- 200 · https://huggingface.co/datasets/convai-challenge/conv_ai_2/raw/main/README.md
- 200 · https://huggingface.co/api/datasets/ai4bharat/IndicCorpV2
- 200 · https://huggingface.co/datasets/ai4bharat/IndicCorpV2/raw/main/README.md
- 200 · https://indicnlp.ai4bharat.org/home/
- 200 · https://raw.githubusercontent.com/AI4Bharat/indicnlp_corpus/master/README.md
- 404 · https://raw.githubusercontent.com/AI4Bharat/indic-bert/master/README.md
- 200 · https://huggingface.co/datasets/RTT1/SentiMix/raw/main/README.md
- 200 · https://huggingface.co/api/datasets?search=hinglish&limit=60&sort=downloads
- 200 · https://huggingface.co/api/datasets?search=hindi%20emotion&limit=40&sort=downloads
- 200 · https://huggingface.co/api/datasets?search=hindi_emotion&limit=40&sort=downloads
- 200 · https://huggingface.co/api/datasets?search=phinc&limit=20
- 200 · https://raw.githubusercontent.com/google-research-datasets/Hinglish-TOP-Dataset/main/README.md
- 404 · https://indicnlp.ai4bharat.org/indiccorp/
- 200 · https://huggingface.co/datasets/LingoIITGN/PHINC/raw/main/README.md
- 200 · https://huggingface.co/datasets/festvox/cmu_hinglish_dog/raw/main/README.md
- 404 · https://raw.githubusercontent.com/google-research-datasets/Hinglish-TOP-Dataset/main/LICENSE (no LICENSE file at that path; GitHub API reports Apache-2.0)
- 200 · https://api.github.com/repos/anshulwadhawan/emotion_detection
- 200 · https://raw.githubusercontent.com/anshulwadhawan/emotion_detection/HEAD/README.md
- 200 · https://api.github.com/repos/google-research-datasets/Hinglish-TOP-Dataset
- 200 · https://arxiv.org/abs/2102.09943
- 200 · https://api.github.com/repos/facebookresearch/ParlAI/contents/parlai/tasks/personachat
- 200 · https://api.github.com/repos/facebookresearch/ParlAI/contents/parlai/tasks/convai2
- 200 · https://parl.ai/docs/tasks.html
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/personachat/LICENSE_DOCUMENTATION
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/personachat/README.md
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/convai2/LICENSE
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/convai2/README.md
- 200 · https://api.github.com/repos/facebookresearch/ParlAI/contents/parlai/tasks/empathetic_dialogues
- 200 · https://api.github.com/repos/facebookresearch/ParlAI/contents/parlai/tasks/dailydialog
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/empathetic_dialogues/LICENSE_DOCUMENTATION
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/empathetic_dialogues/README.md
- 200 · https://raw.githubusercontent.com/facebookresearch/ParlAI/main/parlai/tasks/dailydialog/README.md
- 200 · https://huggingface.co/api/datasets/facebook/empathetic_dialogues
- 200 · https://huggingface.co/api/datasets?search=empathetic_dialogues&limit=10&sort=downloads
- 200 (download for listing) · https://dl.fbaipublicfiles.com/parlai/empatheticdialogues/empatheticdialogues.tar.gz (archive downloaded only to list its files (test/train/valid CSV, no licence file))
- 200 · https://ar5iv.labs.arxiv.org/html/1801.07243
- 200 · https://ar5iv.labs.arxiv.org/html/1811.00207
- 200 · https://ar5iv.labs.arxiv.org/html/2106.01144
- 200 · https://ar5iv.labs.arxiv.org/html/1710.03957
- 200 · https://web.archive.org/web/2020/http://yanran.li/dailydialog.html → https://web.archive.org/web/20200621213850/http://yanran.li/dailydialog.html
- 200 · https://huggingface.co/api/models/Qwen/Qwen2.5-0.5B-Instruct
- 200 · https://huggingface.co/api/models/Qwen/Qwen2.5-1.5B-Instruct
- 200 · https://huggingface.co/api/models/Qwen/Qwen2.5-3B-Instruct
- 200 · https://huggingface.co/api/models/Qwen/Qwen3-0.6B
- 200 · https://huggingface.co/api/models/Qwen/Qwen3-1.7B
- 200 · https://huggingface.co/api/models/Qwen/Qwen3-4B
- 200 · https://huggingface.co/api/models/Qwen/Qwen3-4B-Instruct-2507
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM2-135M-Instruct
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM2-360M-Instruct
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM2-1.7B-Instruct
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM3-3B
- 200 · https://huggingface.co/api/models/meta-llama/Llama-3.2-1B-Instruct
- 200 · https://huggingface.co/api/models/meta-llama/Llama-3.2-3B-Instruct
- 200 · https://huggingface.co/api/models/google/gemma-3-1b-it
- 200 · https://huggingface.co/api/models/google/gemma-3-4b-it
- 200 · https://huggingface.co/api/models/google/gemma-3-270m-it
- 200 · https://huggingface.co/api/models/microsoft/Phi-3.5-mini-instruct
- 200 · https://huggingface.co/api/models/microsoft/Phi-4-mini-instruct
- 200 · https://huggingface.co/api/models/sarvamai/sarvam-1
- 200 · https://huggingface.co/api/models/ai4bharat/Airavata
- 200 · https://huggingface.co/api/models/krutrim-ai-labs/Krutrim-2-instruct
- 200 · https://huggingface.co/api/models/intfloat/multilingual-e5-small
- 200 · https://huggingface.co/api/models/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
- 200 · https://huggingface.co/api/models/sentence-transformers/LaBSE
- 200 · https://huggingface.co/api/models/l3cube-pune/indic-sentence-bert-nli
- 200 · https://huggingface.co/api/models/google/muril-base-cased
- 200 · https://huggingface.co/api/models?author=Qwen&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=google&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=meta-llama&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=microsoft&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=HuggingFaceTB&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=sarvamai&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=ai4bharat&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=krutrim-ai-labs&sort=createdAt&direction=-1&limit=40
- 200 · https://huggingface.co/api/models?author=Qwen&search=Qwen3.5&limit=60
- 200 · https://huggingface.co/api/models?author=Qwen&search=Qwen3.6&limit=60
- 200 · https://huggingface.co/api/models?author=Qwen&search=Qwen3.8&limit=60
- 200 · https://huggingface.co/api/models?author=Qwen&search=Qwen4&limit=60
- 200 · https://huggingface.co/api/models?author=google&search=gemma-4&limit=80
- 200 · https://huggingface.co/api/models?author=google&search=embeddinggemma&limit=20
- 200 · https://huggingface.co/api/models?author=microsoft&search=Phi-&sort=createdAt&direction=-1&limit=30
- 200 · https://huggingface.co/api/models?author=HuggingFaceTB&search=SmolLM&sort=createdAt&direction=-1&limit=30
- 200 · https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/raw/main/README.md
- 200 · https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/raw/main/README.md
- 200 · https://huggingface.co/Qwen/Qwen3-0.6B/raw/main/README.md
- 200 · https://huggingface.co/Qwen/Qwen3.5-0.8B/raw/main/README.md
- 200 · https://huggingface.co/Qwen/Qwen3.5-2B/raw/main/README.md
- 200 · https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct/raw/main/README.md
- 200 · https://huggingface.co/HuggingFaceTB/SmolLM3-3B/raw/main/README.md
- 401 · https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct/raw/main/README.md (gated on HF; Meta's GitHub copies were read instead)
- 401 · https://huggingface.co/google/gemma-3-1b-it/raw/main/README.md (gated on HF; Google's Gemma 3 model card page was read instead)
- 200 · https://huggingface.co/google/gemma-4-E2B-it/raw/main/README.md
- 200 · https://huggingface.co/google/embeddinggemma-2/raw/main/README.md
- 200 · https://huggingface.co/microsoft/Phi-3.5-mini-instruct/raw/main/README.md
- 200 · https://huggingface.co/microsoft/Phi-4-mini-instruct/raw/main/README.md
- 200 · https://huggingface.co/microsoft/Aion-1.0-Instruct-2.3B/raw/main/README.md
- 200 · https://huggingface.co/sarvamai/sarvam-1/raw/main/README.md
- 200 · https://huggingface.co/sarvamai/prism/raw/main/README.md
- 401 · https://huggingface.co/ai4bharat/Airavata/raw/main/README.md (gated raw file; the HTML model page was read instead)
- 401 · https://huggingface.co/ai4bharat/IndicBERT-v3-270M/raw/main/README.md (gated raw file; the HTML model page was read instead)
- 200 · https://huggingface.co/krutrim-ai-labs/Krutrim-2-instruct/raw/main/README.md
- 200 · https://huggingface.co/krutrim-ai-labs/Vyakyarth/raw/main/README.md
- 200 · https://huggingface.co/intfloat/multilingual-e5-small/raw/main/README.md
- 200 · https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/raw/main/README.md
- 200 · https://huggingface.co/sentence-transformers/LaBSE/raw/main/README.md
- 200 · https://huggingface.co/l3cube-pune/indic-sentence-bert-nli/raw/main/README.md
- 200 · https://huggingface.co/google/muril-base-cased/raw/main/README.md
- 200 · https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/raw/main/LICENSE
- 200 · https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/raw/main/LICENSE
- 200 · https://huggingface.co/krutrim-ai-labs/Krutrim-2-instruct/raw/main/LICENSE.md
- 200 · https://huggingface.co/microsoft/Phi-4-mini-instruct/raw/main/LICENSE
- 200 · https://huggingface.co/sarvamai/sarvam-1/raw/main/LICENSE.md
- 200 · https://ai.google.dev/gemma/docs/gemma_4_license → https://gemma.ai/resources/apache-2/
- 200 · https://ai.google.dev/gemma/terms → https://gemma.ai/resources/terms/
- 200 · https://ai.google.dev/gemma/prohibited_use_policy → https://gemma.ai/resources/prohibited-use/
- 200 · https://ai.google.dev/gemma/docs/core/model_card_3 → https://gemma.ai/models/gemma-3/
- 200 · https://www.llama.com/llama3_2/license/ → https://dev.meta.ai/llama/llama3_2/license
- 200 · https://www.llama.com/llama3_2/use-policy/ → https://dev.meta.ai/llama/llama3_2/use-policy
- 200 · https://raw.githubusercontent.com/meta-llama/llama-models/main/models/llama3_2/LICENSE
- 200 · https://raw.githubusercontent.com/meta-llama/llama-models/main/models/llama3_2/USE_POLICY.md
- 200 · https://raw.githubusercontent.com/meta-llama/llama-models/main/models/llama3_2/MODEL_CARD.md
- 200 · https://huggingface.co/ai4bharat/Airavata
- 200 · https://huggingface.co/ai4bharat/IndicBERT-v3-270M
- 200 · https://qwenlm.github.io/blog/qwen3/
- 200 · https://vercel.com/docs/functions/limitations
- 200 · https://vercel.com/docs/functions/configuring-functions/duration
- 200 · https://vercel.com/docs/functions/configuring-functions/memory
- 200 · https://vercel.com/docs/limits
- 200 · https://vercel.com/docs/fluid-compute
- 200 · https://vercel.com/docs/limits/fair-use-guidelines
- 200 · https://vercel.com/docs/plans/hobby
- 200 · https://vercel.com/docs/functions/configuring-functions/region
- 200 · https://vercel.com/llms.txt
- 200 · https://vercel.com/docs/functions/usage-and-pricing
- 200 · https://huggingface.co/docs/transformers.js/index
- 200 · https://huggingface.co/docs/transformers.js/tutorials/node
- 200 · https://huggingface.co/docs/transformers.js/guides/dtypes
- 200 · https://raw.githubusercontent.com/huggingface/transformers.js/main/README.md
- 200 · https://onnxruntime.ai/docs/get-started/with-javascript/node.html
- 200 · https://onnxruntime.ai/docs/get-started/with-javascript/
- 200 · https://registry.npmjs.org/onnxruntime-node/latest
- 200 · https://registry.npmjs.org/@huggingface/transformers/latest
- 200 · https://registry.npmjs.org/onnxruntime-web/latest
- 200 · https://registry.npmjs.org/onnxruntime-common/latest
- 200 · https://huggingface.co/api/models/onnx-community/Qwen2.5-0.5B-Instruct/tree/main/onnx
- 200 · https://huggingface.co/api/models/onnx-community/Qwen3-0.6B-ONNX/tree/main/onnx
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM2-135M-Instruct/tree/main/onnx
- 200 · https://huggingface.co/api/models/HuggingFaceTB/SmolLM2-360M-Instruct/tree/main/onnx
- 200 · https://huggingface.co/api/models/onnx-community/Llama-3.2-1B-Instruct/tree/main/onnx → https://huggingface.co/api/models/onnx-community/Llama-3.2-1B-Instruct-ONNX/tree/main/onnx
- 200 · https://huggingface.co/api/models/onnx-community/gemma-3-1b-it-ONNX/tree/main/onnx
- 200 · https://huggingface.co/api/models/Xenova/multilingual-e5-small/tree/main/onnx
- 200 · https://huggingface.co/api/models/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/main/onnx
- 200 · https://huggingface.co/api/models/Xenova/LaBSE/tree/main/onnx
- 200 · https://huggingface.co/api/models?author=onnx-community&search=Qwen3.5&limit=20
- 200 · https://huggingface.co/api/models?author=onnx-community&search=gemma-4&limit=20
- 200 · https://huggingface.co/api/models?author=onnx-community&search=Qwen2.5-1.5B&limit=20
- 200 · https://huggingface.co/api/models/onnx-community/Qwen2.5-1.5B-Instruct/tree/main/onnx
- 200 · https://huggingface.co/api/models/onnx-community/Qwen3.5-0.8B-ONNX/tree/main/onnx
- 200 · https://huggingface.co/api/models/onnx-community/gemma-4-E2B-it-ONNX/tree/main/onnx
- 200 · https://huggingface.co/api/models/microsoft/Phi-3.5-mini-instruct-onnx/tree/main/cpu_and_mobile/cpu-int4-awq-block-128-acc-level-4
- 200 · https://aclanthology.org/P11-1038/
- 200 · https://arxiv.org/abs/1710.03476
- 200 · https://aclanthology.org/2021.wnut-1.55/
- 200 · https://arxiv.org/abs/2004.12376
- 200 · https://arxiv.org/abs/2005.04322
- 200 · https://arxiv.org/abs/2207.14627
- 200 · https://arxiv.org/abs/2210.13312
- 200 · https://aclanthology.org/D19-1598/
- 200 · https://arxiv.org/abs/1603.08023
- 200 · https://arxiv.org/abs/1909.03087
- 200 · https://burrsettles.com/pub/settles.activelearning.pdf (PDF; text could not be extracted; abstract taken from MINDS)
- 200 · https://arxiv.org/abs/2203.02155
- 200 · https://arxiv.org/abs/1901.05415
- 200 · https://arxiv.org/abs/1612.00796
- 403 · https://www.pnas.org/doi/10.1073/pnas.1611835114 (publisher blocks automated fetches; used arXiv (DOI listed there))
- 200 · https://www.ncbi.nlm.nih.gov/books/NBK571068/ (200, but the body was a reCAPTCHA page with no content; not used)
- 200 (pdf) · https://aclanthology.org/P11-1038.pdf (PDF; text could not be extracted; abstract taken from OpenAlex)
- 429 · https://api.semanticscholar.org/graph/v1/paper/ACL:P11-1038?fields=title,abstract,authors,venue,year (rate-limited; used OpenAlex instead)
- 200 · https://minds.wisconsin.edu/handle/1793/60660 → https://minds.wisc.edu/items/37538f44-36ae-413e-8967-e6c831e17a8e
- 404 · https://api.semanticscholar.org/graph/v1/search?query=Active+Learning+Literature+Survey+Settles&fields=title,abstract,authors,venue,year,publicationVenue&limit=3 (used the UW-Madison MINDS record instead)
- 200 · https://api.openalex.org/works?search=Lexical%20Normalisation%20of%20Short%20Text%20Messages%20Makn%20Sens%20a%20twitter&per-page=3
- 200 · https://www.gordontraining.com/free-workplace-articles/active-listening/
- 202 · https://health.tas.gov.au/node/3126 → https://www.health.tas.gov.au/node/3126 (202 with an empty body; not used)
- 200 · https://www.issup.net/node/5871 → https://www.issup.net/knowledge-share/resources/2019-10/motivational-interviewing-open-questions-affirmation-reflective
- 200 · https://raw.githubusercontent.com/google-research/google-research/master/goemotions/data/ekman_mapping.json
- 200 · https://raw.githubusercontent.com/google-research/google-research/master/goemotions/data/sentiment_mapping.json
- 200 · https://huggingface.co/datasets/declare-lab/MELD/raw/main/README.md
- 200 · https://noisy-text.github.io/2021/multi-lexnorm.html
- 200 · https://unpkg.com/onnxruntime-node@1.31.1/?meta
- 200 · https://unpkg.com/onnxruntime-web@1.31.1/dist/?meta
- 200 · https://data.statmt.org/cc-100/
- 200 · https://huggingface.co/api/datasets/ai4bharat/IndicSentiment
- 200 · https://huggingface.co/api/models/l3cube-pune/indic-sentence-bert-nli/tree/main
- 200 · https://huggingface.co/api/models/google/muril-base-cased/tree/main
- 200 · https://huggingface.co/api/models/l3cube-pune/hing-bert/tree/main

WebFetch calls (same day):
- 200 (binary PDF, unreadable) · https://aclanthology.org/P11-1038.pdf
- 200 (binary PDF, unreadable apart from the section outline) · https://burrsettles.com/pub/settles.activelearning.pdf
- 200 (reCAPTCHA page, no content) · https://www.ncbi.nlm.nih.gov/books/NBK571068/

Web searches were used only to locate pages: BHAAV, SentiMix, EmoInHindi, Wadhawan & Aggarwal, PersonaChat licence, Rogers & Farson, OARS. The only claim resting on a search snippet alone is marked [NV]: the Wadhawan dataset size.
