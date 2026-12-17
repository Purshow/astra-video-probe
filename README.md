<h1 align="center">How Does GPT-6.3 Astra Compress Video?</h1>

<p align="center">
  <a href="https://www.lmms-lab.com/posts/openai-visual-token-compression/"><strong>LMMs-Lab Blog ↗</strong></a> &nbsp;·&nbsp;
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>
<p align="center">
  <a href="#compression-algorithm">Algorithm</a> ·
  <a href="#key-experiments">Experiments</a> ·
  <a href="#dataset">Data</a> ·
  <a href="#reproduction">Reproduce</a>
</p>

## Overview

We sent Astra [eight identical gray frames](assets/clips/still.mp4), each 512 × 512 pixels. Switching `compression` from `0` to `0.05` cut the input from **3,008 to 1,788 tokens**. That’s a saving of **1,220 tokens**, or **40.6%** of the entire request.

We varied the order of the frames, the positions of individual pixels and the compression threshold. The token counts suggest that **Astra pairs adjacent frames and skips similar 32 × 32 patches in the second frame**. We then used the same rule to predict which changes Astra might miss.

<p align="center">
  <a href="assets/clips/trace5.mp4"><img src="assets/pairing.svg" width="720" alt="Eight frames. Pairing frames 2 and 3 saves 74 tokens, 4 and 5 saves 8, and 6 and 7 saves 37. Frames 1 and 8 stand alone."></a>
</p>

In [this 256 × 256 clip](assets/clips/trace5.mp4), only frames 2 and 3 are identical neighbors. Our rule also pairs 4–5 and 6–7 because part of each image stays the same. The three pairs in blue save **74 + 8 + 37 = 119 tokens**, matching the drop from **1,160 to 1,041** reported by the API.

## Compression Algorithm

We inferred the following algorithm from API measurements. The API reports a total for each request, so the pairings and patch positions are predictions.

1. **Compare neighbors.** Start with the first two frames. If their dimensions match, divide each into 32 × 32 pixel patches. Pad the right and bottom edges with zeros as needed.
2. **Select patches.** For each corresponding patch, compute structural similarity (SSIM) separately for red, green and blue. Let `D = 1 − (SSIM_R + SSIM_G + SSIM_B) / 3`. Keep patches in the second frame where `D > q`, plus its top-left and bottom-right patches. We used `q = 0.05` unless otherwise noted. Setting `q = 0` disables compression.
3. **Take the first pair that saves tokens.** Keep the first frame in full. If the second frame can drop at least one patch, advance by two frames. Otherwise, advance by one and try again. Frames of different sizes cannot pair.

Every five additional patches cost six tokens. The counts between those steps fit **T(k) = ⌊1.2k⌋**, the variable cost of keeping k patches. For a frame with N patches and m distinct patches retained, the predicted saving is **T(N) − T(m)**.

A 512 × 512 frame has 256 patches. When the next frame is identical, only the two corners remain. Each pair saves 307 − 2 = 305 tokens. Four pairs account for all **1,220 tokens** saved in the opening example.

<details>
<summary><strong>Pseudocode</strong></summary>

```text
T(k) = floor(6 * k / 5)
i = 0
saved = 0
while i < len(frames):
    if q > 0 and i + 1 < len(frames) and same_size(frames[i], frames[i + 1]):
        A, B = split_into_32px_patches(frames[i], frames[i + 1])
        changed = {p for p in A.positions if D(A[p], B[p]) > q}
        kept = changed ∪ {top_left, bottom_right}
        if len(kept) < len(A):
            saved += T(len(A)) - T(len(kept))
            i += 2
            continue
    i += 1
return saved
```

</details>

## Key Experiments

### Which frames pair up?

We used two dark gray frames (A) and two light gray frames (B), each 256 × 256 pixels. Only the order changed.

| Clip | Predicted pairs | Input tokens |
|:---|:---|---:|
| [ABAB](assets/clips/v_ABAB.mp4) | None | 820 |
| [ABBA](assets/clips/v_ABBA.mp4) | 2–3 | 746 |
| [AABB](assets/clips/v_AABB.mp4) | 1–2 and 3–4 | 672 |

Each adjacent match saved 74 tokens. In ABBA, the only match starts at frame 2. In a [three-frame test](assets/clips/triple_mid.mp4), pairing frames 1–2 would save just one token, while 2–3 would save 74. The count fell from **735 to 734**, consistent with taking the first eligible pair.

### Which patches survive?

- **Location.** Brightening 256 pixels [in one corner](assets/clips/pack512.mp4) cost 807 tokens. [Spacing them 32 pixels apart](assets/clips/disperse512.mp4) cost 1,112. Moving nine dots from [grid intersections](assets/clips/shift4_30.mp4) to [inside the cells](assets/clips/shift4_32.mp4) reduced the number of 32 × 32 patches they touched from 36 to 9. The count fell from 617 to 586.
- **Threshold.** For [this pair of textures](assets/clips/val_00.mp4), we calculated D ≈ 0.0752695. Raising the threshold from 0.0750195 to 0.0755195 took the count from 652 to 578. We saw the same 74-token drop as we crossed the predicted threshold for each of 12 textures.
- **Corners.** Changing just the [top-left and bottom-right patches](assets/clips/one_diag.mp4) cost 576 tokens, exactly as much as leaving the image unchanged. Changing the [other two corners](assets/clips/one_otherdiag.mp4) cost 578. That suggests the top-left and bottom-right patches count even when they are unchanged.

### What can compression miss?

For each input, we asked the same question with compression off and on. For the first two rows we tested 12 positions per condition. For the last two we repeated each question on a fixed clip.

| Question | Off · `0` | On · `0.05` |
|:---|:---:|:---:|
| Which quadrant contains the [grid-aligned square](assets/clips/edge_9_TL_aligned.mp4)? | 11/12 correct | 0/12 correct |
| What if we [shift it one pixel right and down](assets/clips/edge_9_TL_shift.mp4)? | 12/12 correct | 12/12 correct |
| A [yellow square](assets/clips/flash3_off.mp4) appears only in frame 3. Is it in frame 4? | 5/5 said no | 5/5 said yes |
| How many [red dots on the stripes](assets/clips/dots_stripe_off.mp4) are in frame 2? | 3/3 said 9 | 3/3 said 0 |

## Dataset

Start with the [frame manifest](downloads/frame-manifest.csv). It maps **383 requests** to **156 distinct input PNGs** and **138 MP4 previews**. We supplied the PNGs through `video_read`. Use those files for pixel comparisons and the 2 fps MP4s for playback.

| Manifest fields | Where to look |
|:---|:---|
| `label`, `request_sha256` | Match both fields in the [call log](downloads/astra-calls.csv) after filtering for `status=200`. |
| `png_1` … `png_10` | Read the nonempty filenames in order from [assets/frames/](assets/frames/). |
| `preview` | Find the corresponding video in [assets/clips/](assets/clips/). |
| `compression`, `input_tokens`, `answer` | Check the threshold, total request length and original reply. |

For example, `val_00_lo` and `val_00_hi` share the same two PNGs. Compare their thresholds and token counts to reproduce the texture experiment above. The [individual predictions](downloads/astra-checks.csv) and [follow-up prompts and answers](downloads/astra-observations.csv) include repeated trials and shared baselines.

## Reproduction

**The checks run offline without an API key.** From the repository root on macOS or Linux, run the following commands. We tested with Python 3.9.6, NumPy 2.0.2 and Pillow 11.3.0.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install numpy Pillow
python3 downloads/replay_strategy.py
```

The [replay script](downloads/replay_strategy.py) reads the [experiment archive](downloads/astra-reproduce.zip) directly. It subtracts the predicted savings from each measured uncompressed baseline, prints the predicted and observed counts, and writes the pairs and retained patches to `downloads/steps.json`.

<details>
<summary><strong>Try three clips or supply your own frames</strong></summary>

Run this example from the repository root. Change the labels to inspect other requests in the manifest.

```python
import csv
from pathlib import Path

import numpy as np
from PIL import Image
from downloads.replay_strategy import plan

with open("downloads/frame-manifest.csv", encoding="utf-8-sig", newline="") as f:
    rows = {r["label"]: r for r in csv.DictReader(f)}

for label in ("v_ABBA", "mosaic3_on", "trace5_on"):
    row = rows[label]
    names = [row[f"png_{i}"] for i in range(1, 11)]
    frames = [
        np.asarray(Image.open(Path("assets/frames") / name).convert("RGB"))
        for name in names if name
    ]
    steps = plan(frames, q=float(row["compression"]))
    pairs = [(s["first"], s["second"]) for s in steps if s["take"] == 2]
    print(label, pairs, steps[-1]["saved"])
```

| Clip | Predicted pairs (1-based) | Tokens saved |
|:---|:---|---:|
| [`v_ABBA`](assets/clips/v_ABBA.mp4) | 2–3 | 74 |
| [`mosaic3_on`](assets/clips/mosaic3.mp4) | 1–2 | 14 |
| [`trace5_on`](assets/clips/trace5.mp4) | 2–3, 4–5, 6–7 | 119 |

For your own clip, pass a list of RGB arrays to `plan(frames, q=0.05)` in chronological order. Each array has shape `(height, width, 3)` and values from 0 to 255. The final step’s `saved` field gives the total predicted savings.

</details>

<details>
<summary><strong>Verify request hashes and token counts</strong></summary>

```sh
python3 -m zipfile -e downloads/astra-reproduce.zip .
python3 astra-reproduce/check.py
```

Expected output is `hashes 389 measurements 223 mismatches 0`. The checker verifies 389 successful follow-up requests and compares predicted savings with measurements for the 223 cases with a matching baseline.

For new API calls, see `astra-reproduce/README.en.md`. Those calls require an OpenRouter key and incur charges.

</details>

<details>
<summary><strong>View the interactive article locally</strong></summary>

Keep `index.html`, `assets/` and `downloads/` together. From the repository root, start a local server.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open the [English edition](http://127.0.0.1:8000/?lang=en) or jump to [frame pairing](http://127.0.0.1:8000/?lang=en#time), [the 1.2 multiplier](http://127.0.0.1:8000/?lang=en#token-count), [the eight-frame walkthrough](http://127.0.0.1:8000/?lang=en#walkthrough) or [failure cases](http://127.0.0.1:8000/?lang=en#discussion). Select **CN** in the header to read in Chinese.

</details>
