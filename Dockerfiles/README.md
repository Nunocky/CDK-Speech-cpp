# Speech-cpp Dockerfile

Docker で Speech.cppを 動かす

## ビルド

```bash
# ビルド (GPU に合わせてどちらか)
docker build -f Dockerfile.cuda   -t speech-cpp:cuda   .
docker build -f Dockerfile.vulkan -t speech-cpp:vulkan .

# コンテナを起動 (CUDA 版)
docker run -it --rm --gpus all -p 8080:8080 speech-cpp:cuda
speech serve --port 8080 # コンテナ内で起動

# コンテナを起動して直接実行する場合
docker run -it --rm --gpus all -p 8080:8080 speech-cpp:cuda speech serve --port 8080
```

## Vulkan 版が動かない環境

Deep Learning Base AMI (Amazon Linux 2023)・g4dn（T4）・NVIDIA ドライバ 595・NVIDIA Container Toolkit 1.20 の組み合わせでは、コンテナ内で Vulkan を初期化できません。`speech` は GPU を使わず CPU で動きます（ログに `CPU` と出ます）。この環境では CUDA 版を使ってください。CDK スタックも CUDA 版です。

- ホスト上では `vulkaninfo` で Tesla T4 が見えます。ドライバ自体は正常です
- コンテナ内では `Could not get 'vkCreateInstance' via 'vk_icdGetInstanceProcAddr' for ICD libGLX_nvidia.so.0` で失敗します
- 次の手を試しましたが、どれも効きませんでした
  - ホストの `/etc/vulkan/icd.d/nvidia_icd.json` をマウントする
  - `--device /dev/nvidia-modeset` を渡す
  - ホストの Vulkan ローダーに差し替える
  - ベースイメージを `amazonlinux:2023` に替える
- 原因は特定できていません
