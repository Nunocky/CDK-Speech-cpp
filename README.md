# EC2 Docker speech-cpp Haru 4b

Haru-4bを EC2 上の Docker で動かすための Dockerfile

## EC2 にログインして実行

```bash
# 1. EC2 にログイン（キーとホストは自分の環境に置き換え）
ssh -i ~/.ssh/<key>.pem ubuntu@<EC2_PUBLIC_IP>

# 2. リポジトリを取得
git clone <this-repo-url> EC2-docker-speech-cpp-haru-4b
cd EC2-docker-speech-cpp-haru-4b

# 3. イメージをビルド（GPU に合わせてどちらか）
docker build -f Dockerfile.cuda   -t speech-cpp:cuda   .
docker build -f Dockerfile.vulkan -t speech-cpp:vulkan .

# 4. コンテナに入る（CMD は bash。Vulkan 版は speech-cpp:vulkan に置き換え）
docker run -it --rm --gpus all -p 8080:8080 speech-cpp:cuda

# 5. コンテナ内で haru-4b を起動
speech serve --port 8080 haru-4b
```

コンテナに入らず直接起動する場合:

```bash
docker run -it --rm --gpus all -p 8080:8080 speech-cpp:cuda speech serve --port 8080 haru-4b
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
