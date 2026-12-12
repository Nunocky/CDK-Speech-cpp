# CDK（speech.cpp on EC2）

https://github.com/nyosegawa/speech.cpp

speech.cpp を g4dn.xlarge（T4）のホスト上で Vulkan 版としてビルドし（コンテナは使いません）、`speech serve --open --port 8080` を起動する CDK スタックです。

## 環境（dev / stg / prod）

環境ごとに独立したスタック `SpeechCpp-dev` / `SpeechCpp-stg` / `SpeechCpp-prod` を持ちます（3環境とも同じ構成、CLI プロファイルのアカウント/リージョンにデプロイ）。

## デプロイ / 削除

```bash
npm install
npx cdk deploy SpeechCpp-dev
npx cdk destroy SpeechCpp-dev
```

## 構成

- AMI: Deep Learning Base AMI with Single CUDA (Amazon Linux 2023)（NVIDIA ドライバ・Docker・NVIDIA Container Toolkit 入り）
- UserData で Vulkan SDK を取得 → `/opt/speech.cpp` に clone して `-DGGML_VULKAN=ON` でビルド → systemd サービス `speech-cpp` として起動
- コンテナ内では NVIDIA の Vulkan が初期化できないため、ホストで直接動かしています（`../README.md` 参照）
- UserData を変更して再デプロイするとインスタンスは作り直されます
- セキュリティグループのインバウンドはすべて閉じています。接続は SSM Session Manager 経由

初回はイメージのビルドとモデルのダウンロードで時間がかかります。

- セットアップのログ: `sudo tail -f /var/log/cloud-init-output.log`
- サーバーのログ: `sudo journalctl -u speech-cpp -f`

## ログイン / ポートフォワーディング

前提: AWS CLI と Session Manager プラグイン（Mac: `brew install --cask session-manager-plugin`）

```bash
scripts/ssm.sh dev              # シェルに接続
scripts/ssm.sh dev port         # localhost:8080 → インスタンスの 8080
scripts/ssm.sh dev port 18080   # ローカル側のポートを変える場合（API のみ。Web UI は Host チェックで 403）
```

Web UI: ポートフォワード後に http://localhost:8080/ を開く。API: `http://localhost:8080/v1/...`（OpenAI 互換のサブセット）

## speech.cpp の更新

```bash
scripts/ssm.sh dev update       # インスタンス上で git pull → 再ビルド → サービス再起動
```

`cdk deploy` では UserData が変わらないためインスタンスは更新されない。Vulkan SDK のバージョンを上げる必要がある場合は `lib/cdk-stack.ts` の `vk` を変えて deploy する（インスタンスが作り直される）。
