---
title: "Running HY 4.1 Flash on Moore Threads S4000: Why Does 41.59 token/s Shrink to 9.30 in the Chat Box?"
published: 2026-12-26
updated: 2026-12-26
draft: false
description: "Hands-on dual-GPU testing of Tencent's HY 4.1 Flash INT4, breaking down the cost of prefill, decode, KV hits and HTTP. Then three S4000s are used to validate hand-written Triton kernels and multi-GPU scheduling. Source code and WebUI are open-sourced under MIT."
image: ""
tags: ["LLM", "模型推理", "MUSA", "性能测试", "实践记录"]
category: "AI 与模型"
comment: true
lang: "en"
unlisted: true
---

> TL;DR: Two MTT S4000s can run the full Tencent HY 4.1 Flash INT4 model, but the **41.59 token/s inside the engine is pure decode**. Add back the wait for the first token and it drops to **11.35**; over HTTP with 32 concurrent requests it's **9.30**, with a P95 time to first token of **25.63 seconds**.
>
> A hand-written Triton routing kernel is about 2× faster (151 → 80 microseconds), but a single expert computation still takes 12.74 milliseconds, so end-to-end performance barely moves. At a rental price of ¥3.72/hour, the HTTP figure works out to roughly **¥111 per million output tokens**. Code and WebUI are open-sourced under MIT.
> 中文原文：[在摩尔线程 S4000 上跑 HY 4.1 Flash](/posts/hy41-flash-musa/)

The first time I felt this service was a bit absurd was when I raised concurrency from 16 to 32.

At 16 concurrent requests, all users combined received 9.22 tokens per second. Add another 16 people and it became 9.30. The extra 0.08 token/s is practically negligible, yet the P95 wait for the first visible text jumped from **10.20 seconds to 25.63 seconds**.

Stranger still, on the same machine with the same model, the engine had just clocked 41.59 token/s. Where did those thirty-odd missing tokens go?

This post covers two rounds of tinkering together. In the first round, I ran the full main model on two 48 GB MTT S4000s and measured inference, concurrency and rental cost. In the second round, I rewrote the scheduler, kernels and WebUI, and ran kernel comparisons and scaled-down model validation on three real cards. **The new version does not yet have end-to-end benchmarks on the full model.**

The code is on [GitHub](https://github.com/koharachan/hy41-flash-musa) and [ModelScope](https://www.modelscope.cn/models/koharachan123/hy41-flash-musa), released under the MIT license. Both repositories contain code only, no weights.

## First, a calculation more realistic than a benchmark

The dual-GPU machine I rented costs ¥3.72 per hour. Assuming it's always busy, how many tokens per second must the whole machine deliver to bring the rental cost down to ¥1 per million output tokens?

```text
3.72 × 1,000,000 ÷ 3,600 ÷ 1 ≈ 1,033 token/s
```

¥1 is the target price I used to back out the required throughput. Even using the most flattering number, 41.59 token/s, we're still nearly 25× away from that target. Scaling from two cards to eight multiplies both rent and throughput by four, so the price per million tokens stays exactly the same.

So this time I wanted to figure out two things. Where exactly does a request's time go? And when I write a faster kernel, how much of it can the user actually feel?

## How to fit a nearly 200 GiB model onto two cards

I used Tencent's [Hy4.1-flash-INT4](https://huggingface.co/tencent/Hy4.1-flash-INT4) in safetensors format. The main MoE expert weights stay INT4-packed and are unpacked in groups of 128 elements at compute time, with BF16 activations. Some FP8 linear layers are expanded at load time. I didn't convert the model to GGUF, nor did I modify weights in the source files.

The two cards have only 96 GiB of VRAM combined. What actually gave me a chance to run it was handling the four exceptionally large Engram lookup tables separately.

- The 42 layers are split 21 + 21 across the two cards. Each MoE layer has 512 routed experts, and each token selects 16.
- The 127 shards plus config total about 87.4 GB and go onto a 100 GiB RAM disk. The DFly draft model, unused in this round, is skipped.
- The four large tables are read by the rows the input needs, and rows that have been hit are kept locally. On the first run, loading experts, compiling kernels and fetching about 2,400 rows meant the first token took about 91 seconds.

One caveat here can't be skipped. **The offsets of remote row fetches may reveal text fragments from the input and output.** I only used public synthetic prompts for this experiment. If you deploy it yourself to handle private content, use the full local weights. The new service requires local tables by default; remote row fetching must be explicitly enabled.

There are also two kinds of cache that are easy to confuse. The Engram cache saves time accessing the large tables; the attention KV cache saves recomputation over identical prefixes. The former can be fully warm while the latter hasn't been hit even once.

## From 41.59 to 9.30, there's actually an 11.35 in between

The engine test deliberately used very short prompts. Each input is fixed at 34 tokens and generates 8 tokens, including the end token. After warm-up, each run was repeated three times and the median taken. Every column below is aggregate token/s across the whole batch.

| Batch size | Input prefill | Decode after first token | Output from submit to finish |
| ---: | ---: | ---: | ---: |
| 1 | 42.70 | 4.52 | 3.41 |
| 4 | 57.84 | 13.44 | 7.18 |
| 8 | 60.92 | 21.36 | 9.03 |
| 16 | 62.79 | 32.69 | 10.60 |
| 32 | 63.42 | 41.59 | 11.35 |

Working backwards from the last row makes it clear.

1. The 32 inputs total 1,088 tokens. At 63.42 token/s, getting the first output ready took about **17.16 seconds**.
2. Each sequence has 7 steps left, 224 tokens in total. At 41.59 token/s, that took about **5.39 seconds**.
3. A total of 256 output tokens were delivered; divided by about 22.55 seconds, that gives **11.35 token/s**.

In other words, just adding back the time spent waiting for the first token turns 41.59 into 11.35. In this short-output test, about three quarters of the time is spent before the first token appears. Even if subsequent decode took zero time, with everything else unchanged, the whole batch could only reach about 14.9 token/s of output.

This was also my most useful takeaway. Next time someone posts a decode number, I'll first ask how long the input is, how long the output is, and at what moment the clock starts.

## What happens when requests actually hit the chat API

I then ran the HTTP streaming API on the same machine. Each prompt carries a different ID, with about 40 input tokens and at most 8 output tokens. The old version waits 35 milliseconds to form a batch, and requests can only join the same batch if both input length and output limit match. Cross-request KV reuse was not enabled in this round.

| Concurrency | Successful requests | Total output token/s | First visible text P95 | Full request P95 |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 8/8 | 2.91 | 0.95 s | 2.15 s |
| 4 | 8/8 | 6.61 | 2.79 s | 4.85 s |
| 8 | 8/8 | 8.22 | 5.23 s | 7.79 s |
| 16 | 16/16 | 9.22 | 10.20 s | 13.67 s |
| 32 | 32/32 | 9.30 | 25.63 s | 27.51 s |

The first 32-way run only reached 3.29 token/s, because the service split the requests into batches of 26 and 6. On the retest it split them into 30 and 2, giving the 9.30 in the table. The IDs change input length, and batch boundaries, queuing and cache state change along with it. The sample size is very small, especially for P95; these numbers are good for locating problems, not for promising production latency.

11.35 and 9.30 used different inputs and batching, so the gap between them can't be attributed entirely to HTTP either.

If I had to chat with this old service today, I'd first cap concurrency at 4 or 8, then push it up based on how much waiting I can tolerate. For offline short tasks, I'd start testing at 16.

## So how much does a million tokens actually cost?

Still using ¥3.72 per hour for the whole machine. Each row allocates the rent for its own test period to that row's tokens alone.

| Measure | Measured token/s | ¥ / million tokens |
| --- | ---: | ---: |
| Regular input, batch 32 | 63.42 | 16.29 |
| Pure decode, batch 32 | 41.59 | 24.85 |
| Short-prefix KV reuse | 1,367.40 | 0.76 |
| Engine end-to-end output, batch 32 | 11.35 | 91.07 |
| HTTP warm-run output, 32-way | 9.30 | ~111.1 |

These five rows can't be added together. The last row allocates all the rent for the entire request to the output, even though the input took up most of that time. To compare it with an API that bills input and output separately, you need to compute the total cost for both sides on the same set of requests.

The ¥0.76 figure comes with even more caveats. I first saved a KV snapshot of 33 tokens, made a copy, then fed in 1 new token and checked that the prediction matched a full recomputation. The timing includes the copy and the new token's computation, but not the cost of building the snapshot the first time. It only answers how much work a short prefix like this can save; long documents and multi-turn chats need to be retested.

## I wrote Triton kernels — did it finally get 2× faster?

The new version ran a comparison on three S4000s. Routing adds a bias to the 512 candidate scores, selects 16 experts, and normalizes using the unbiased probabilities. On the expert side, on top of the existing single-warp projection, I added fused routing preparation and reuse of small-batch temporary buffers.

Each shape was tested for 5 rounds on each card; I took each card's median and then averaged them. Inputs and expert weights are synthetic; routing is checked against PyTorch, and experts against the previous hand-written kernel.

| Tokens per input | Routing time, µs | Expert time, ms |
| ---: | ---: | ---: |
| 1 | 151.33 → 80.01 | 0.7314 → 0.7070 |
| 8 | 158.31 → 80.22 | 3.2851 → 3.2623 |
| 34 | 164.13 → 80.36 | 12.7587 → 12.7409 |

Look at the last row. Routing really did get about twice as fast, saving roughly 84 microseconds. Right next to it, a single expert computation still takes **12.74 milliseconds**. The expert column dropped by only about 0.14%, a difference so small I wouldn't claim a consistent speedup from it.

So if you screenshot only the left column, the headline can look fantastic. Once both columns are in the same units, it's clear where the next effort should go.

## Pitfalls on three cards, and what finally got open-sourced

At one point the console clearly showed three cards running, but inside the container not even the GPU devices were mounted. After switching hosts, all three cards were recognized and the individual kernels all passed. Then, once I extended the shared prefix to multiple rows, MUSA threw "operation not permitted".

In the end I made the tensors reused across rows contiguous, did row selection based on the device each tensor lives on, and adjusted the finite-value checks. After these changes, a scaled-down 42-layer model split 14 + 14 + 14 across the cards, over two rounds of 8 HTTP requests each, matched the cache-disabled results on every single request. These changes were validated together; I haven't yet isolated which one triggered the original error.

The new version detects GPUs automatically. Three cards host one copy of the model; four cards default to two dual-card replicas; five cards are split into three plus two. The gateway tries to send requests with a common prefix to the same replica. Requests with the same input length but different output limits can now be batched together; finished rows exit, and the freed slots can take new requests. Groups of different lengths are still rotated, and long inputs can still make others wait.

![Status preview of the WebUI on the three-GPU host; the inference service was stopped when the screenshot was taken](/upload/hy41-flash-musa-webui.png)

The admin page accepts a Hugging Face URL to download, verify and switch weights, and can also use a local directory. On the client side there are six text formats: OpenAI Chat, Responses, Completions, Anthropic Messages, and Ollama Chat and Generate. For now only greedy text generation is supported; tool calling and multimodal aren't done yet.

Once you have an environment with torch_musa and the matching Triton, you can get started like this.

```bash
git clone https://github.com/koharachan/hy41-flash-musa.git
cd hy41-flash-musa
bash setup-musa.sh
bash hyctl plan --cards 3
bash hyctl webui
```

The WebUI listens on local port 6006, and the API on 8000. I recommend going through an SSH tunnel rather than exposing the unauthenticated admin page directly to the internet. The full INT4 main model is about 199.4 GiB. The three-card machine's 150 GiB RAM disk plus its 50 GiB free data disk is only barely enough combined, so always check available space before downloading. The RAM disk is wiped on shutdown.

This time the new version only validated the download pipeline; at the speed at the time, downloading the full set would have exceeded the test budget, so I stopped. Three cards can run the scaled-down model and routing is twice as fast, but between that and running the full model on three cards quickly and cheaply, there's still a real end-to-end test to be done.

Next time I'll fix the same set of requests and test three workloads separately: short Q&A, long input with short output, and a shared system prompt. What I want to know more is: **with first-token P95 capped at 3 seconds, how many requests per second can these cards still handle?** That number is closer to what I feel when I open a chat box than the maximum concurrency I can cram in.
