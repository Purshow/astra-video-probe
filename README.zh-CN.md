<h1 align="center">GPT-6.3 Astra 如何压缩视频？</h1>

<p align="center">
  <a href="https://www.lmms-lab.com/posts/openai-visual-token-compression/"><strong>LMMs-Lab 原文 ↗</strong></a> &nbsp;·&nbsp;
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>
<p align="center">
  <a href="#压缩算法">压缩算法</a> &nbsp;·&nbsp;
  <a href="#关键实验">关键实验</a> &nbsp;·&nbsp;
  <a href="#数据集">数据集</a> &nbsp;·&nbsp;
  <a href="#复现实验">复现实验</a>
</p>

## 概述

我们用同一张 512 × 512 的灰图做了[一段八帧视频](assets/clips/still.mp4)，发给 Astra 两次。只把 `compression` 从 `0` 改成 `0.05`，输入从 **3,008 个 token 降到 1,788 个**，省下的 **1,220 个 token** 占整次请求的 **40.6%**。

我们做了几组模拟视频，分别改变帧的顺序、像素的位置和压缩阈值。从每次输入用量的变化来看，**Astra 会将相邻两帧配成一对，在第二帧中跳过与第一帧相似的 32 × 32 像素块**。有了这个猜想，我们还可以预测哪些变化容易被 Astra 忽略。

<p align="center">
  <a href="assets/clips/trace5.mp4"><img src="assets/pairing.svg" width="720" alt="八帧画面中，第 1、8 帧落单。第 2、3 帧配对省 74 个 token，第 4、5 帧省 8 个，第 6、7 帧省 37 个。"></a>
</p>

在[这段 256 × 256 的视频](assets/clips/trace5.mp4)里，相邻两帧完全相同的只有第 2、3 帧。按我们的猜想，第 4、5 帧和第 6、7 帧也能配成对，因为画面都有一部分没变。蓝色括号标出的三对预计能省 **74 + 8 + 37 = 119 个 token**。实测输入从 **1,160 降到 1,041**，恰好相差 119。

## 压缩算法

接口只给出整次请求的输入用量。具体哪两帧配对、第二帧保留哪些格子，是我们根据实验推测出来的。

1. **比较相邻帧。** 从第 1、2 帧开始。若两帧宽高相同，就按 32 × 32 像素划分网格。右侧和底部不足一格的部分补零。
2. **选出要保留的格子。** 对两帧中位置相同的格子，分别计算红、绿、蓝三个通道的结构相似度（SSIM）。用 1 减去三者的平均值，得到差异 `D = 1 − (SSIM_R + SSIM_G + SSIM_B) / 3`。第二帧保留所有 `D > q` 的格子，另加左上和右下两格。除非特别说明，实验中取 `q = 0.05`。设为 `0` 即关闭压缩。
3. **只要能省，就配对。** 第一帧完整保留。如果第二帧至少能省去一格，两帧就配成一对，接着看后面两帧。如果一格也省不了，或两帧尺寸不同，就只往后移一帧，拿第二帧和第三帧比。

实验中，每多保留 5 格，输入就多 6 个 token。再逐格测，发现随格数 k 变化的这部分用量符合 **T(k) = ⌊1.2k⌋**。设整帧有 N 格，第二帧去重后保留 m 格，那么这一对就能省下 **T(N) − T(m)** 个 token。

回到开头的灰图。512 × 512 的画面有 256 格，两帧完全相同时，第二帧只保留两个角。每对省 307 − 2 = 305 个 token，八帧配成四对，正好省下 **1,220 个 token**。

<details>
<summary><strong>伪代码</strong></summary>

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

## 关键实验

### 哪两帧能配成一对？

我们准备了两张深灰图（A）和两张浅灰图（B），每张 256 × 256 像素。三次实验只改顺序。

| 输入视频 | 推测的配对 | 输入 token |
|:---|:---|---:|
| [ABAB](assets/clips/v_ABAB.mp4) | 无 | 820 |
| [ABBA](assets/clips/v_ABBA.mp4) | 第 2、3 帧 | 746 |
| [AABB](assets/clips/v_AABB.mp4) | 第 1、2 帧和第 3、4 帧 | 672 |

每多一对相邻的相同帧，就省 74 个 token。ABBA 中只有两个 B 挨在一起，说明配对可以从第 2 帧开始。

如果第 2 帧和前后都能配对呢？我们做了[一段三帧视频](assets/clips/triple_mid.mp4)，前两帧配对只能省 1 个 token，后两帧配对能省 74 个。实测输入从 **735 降到 734**。Astra 选了能配对的前两帧。

### 第二帧保留哪些格子？

- **位置。** 同样改亮 256 个像素，[集中在左上角](assets/clips/pack512.mp4)用了 807 个 token，[每隔 32 像素放一个点](assets/clips/disperse512.mp4)却用了 1,112 个。接着把九个亮点从[格线交点](assets/clips/shift4_30.mp4)挪到[格子内部](assets/clips/shift4_32.mp4)。按 32 × 32 像素分格，亮点覆盖的范围从 36 格缩到 9 格，用量也从 617 降到 586。
- **阈值。** [这两帧彩色纹理](assets/clips/val_00.mp4)算出来的差异 D 约为 0.0752695。把阈值从略低于 D 的 0.0750195 调到略高于 D 的 0.0755195，输入从 652 降到 578 个 token。我们共测了 12 组纹理，阈值越过各自的 D 时，每组都少了 74 个 token。
- **两个角。** [只改左上和右下](assets/clips/one_diag.mp4)，和完全不改一样，都用 576 个 token。[改右上和左下](assets/clips/one_otherdiag.mp4)，就要 578 个。由此我们推测，左上和右下两格无论有没有变化都会保留。

### 哪些变化容易被忽略？

对于同一段视频，我们只切换压缩开关，问题保持不变。前两组各测了 12 个位置，后两组则各用一段固定的视频重复提问。

| 问题 | 关闭压缩 · `0` | 开启压缩 · `0.05` |
|:---|:---:|:---:|
| [对齐网格的浅灰方块](assets/clips/edge_9_TL_aligned.mp4)在哪个象限？ | 答对 11/12 | 答对 0/12 |
| 把方块[向右、向下各挪一像素](assets/clips/edge_9_TL_shift.mp4)呢？ | 答对 12/12 | 答对 12/12 |
| [黄色方块](assets/clips/flash3_off.mp4)只在第 3 帧出现。第 4 帧还有吗？ | 5 次都答没有 | 5 次都答有 |
| [黑白条纹上](assets/clips/dots_stripe_off.mp4)多了 9 个红点。第 2 帧能数到几个？ | 3 次都答 9 | 3 次都答 0 |

## 数据集

从[帧与请求对照表](downloads/frame-manifest.csv)可以找到 **383 条请求**对应的 **156 张原始 PNG** 和 **138 段 MP4 预览**。我们通过 `video_read` 把 PNG 交给模型。按像素复算时请用原图，MP4 供预览，每秒 2 帧。

| 对照表字段 | 用法 |
|:---|:---|
| `label`、`request_sha256` | 在[完整调用表](downloads/astra-calls.csv)中筛选 `status=200`，再核对这两个字段。 |
| `png_1` … `png_10` | 跳过空列，按顺序从 [assets/frames/](assets/frames/) 读取原图。 |
| `preview` | 在 [assets/clips/](assets/clips/) 找到同名视频。 |
| `compression`、`input_tokens`、`answer` | 查看压缩阈值、整次请求的输入用量和模型原始回答。 |

比如，`val_00_lo` 和 `val_00_hi` 用的是同两张 PNG。对比这两行的阈值和输入用量，就能核对上面的纹理实验。[逐条预测](downloads/astra-checks.csv)和[复测提问与回答](downloads/astra-observations.csv)中有重复测试，也有多组实验共用同一条基准请求。

## 复现实验

**离线复算无需 API 密钥。** 在 macOS 或 Linux 上，进入仓库根目录后运行以下命令。我们测试时用的是 Python 3.9.6、NumPy 2.0.2 和 Pillow 11.3.0。

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install numpy Pillow
python3 downloads/replay_strategy.py
```

[复算脚本](downloads/replay_strategy.py)直接读取[实验数据包](downloads/astra-reproduce.zip)。用关闭压缩时的实测用量减去预计节省量，就得到开启压缩后的预测值。脚本会打印预测值和实测值，并把帧配对和保留的格子写入 `downloads/steps.json`。

<details>
<summary><strong>复算三个样例，或换成自己的视频帧</strong></summary>

在仓库根目录运行下面的示例。替换实验名，就能查看对照表中的其他请求。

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

| 视频 | 预测配对（从第 1 帧起） | 预计节省的 token |
|:---|:---|---:|
| [`v_ABBA`](assets/clips/v_ABBA.mp4) | 2–3 | 74 |
| [`mosaic3_on`](assets/clips/mosaic3.mp4) | 1–2 | 14 |
| [`trace5_on`](assets/clips/trace5.mp4) | 2–3、4–5、6–7 | 119 |

换成自己的视频时，把每帧转成形状为 `(高度, 宽度, 3)`、取值为 0 到 255 的 RGB 数组，按时间顺序放进列表，传给 `plan(frames, q=0.05)`。最后一步的 `saved` 就是整段视频预计省下的 token 数。

</details>

<details>
<summary><strong>核对请求哈希和输入用量</strong></summary>

```sh
python3 -m zipfile -e downloads/astra-reproduce.zip .
python3 astra-reproduce/check.py
```

预期输出为 `hashes 389 measurements 223 mismatches 0`。脚本核对了 389 条成功复测请求的哈希，其中 223 条有对应的基准用量，预测节省量与实测值全部一致。

如需重新调用模型，参见 `astra-reproduce/README.md`。这一步需要 OpenRouter 密钥并会产生费用。

</details>

<details>
<summary><strong>在本地阅读交互文章</strong></summary>

保留根目录的 `index.html` 及同级的 `assets/` 和 `downloads/`，在仓库根目录启动本地服务。

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

打开[中文版](http://127.0.0.1:8000/?lang=cn)，也可以直接跳到[帧配对](http://127.0.0.1:8000/?lang=cn#time)、[每格 1.2 个 token 的推导](http://127.0.0.1:8000/?lang=cn#token-count)、[八帧视频逐步复算](http://127.0.0.1:8000/?lang=cn#walkthrough)或[压缩的局限](http://127.0.0.1:8000/?lang=cn#discussion)。点击页眉的 **EN** 可切换到英文。

</details>
