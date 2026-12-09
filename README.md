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
