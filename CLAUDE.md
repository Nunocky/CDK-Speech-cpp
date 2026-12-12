# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 概要

[speech.cpp](https://github.com/nyosegawa/speech.cpp) を EC2 g4dn.xlarge（Tesla T4）上で動かす AWS CDK（TypeScript）プロジェクト。ドキュメントとコミットメッセージは日本語。

## コマンド

```bash
npm install
npm run build                 # tsc
npm test                      # jest（test/cdk.test.ts のスナップショットではなくアサーション）
npx jest -t '<テスト名>'       # 単一テスト
npx cdk synth SpeechCpp-dev
npx cdk deploy SpeechCpp-dev  # stg / prod も同様
npx cdk destroy SpeechCpp-dev
scripts/ssm.sh dev [port [local-port]|update]  # SSM でシェル接続 / 8080 をポートフォワード / speech.cpp を pull・再ビルド・再起動
```

`cdk.context.json` に AMI lookup の結果がキャッシュされている。AMI を更新したいときはこのエントリを消して synth する。

## 構成

- `bin/cdk.ts`: `dev` / `stg` / `prod` の 3 スタック（`SpeechCpp-<stage>`）を同一の `CdkStack` から生成。リソースは共有せず、すべて CLI プロファイルのアカウント/リージョンにデプロイ。ステージ間の差分は今のところ無い。
- `lib/cdk-stack.ts`: 1 ファイルで完結。パブリックサブネットのみの VPC（NAT なし）、インバウンド全閉・アウトバウンドは 80/443 のみの SG、DLAMI（Deep Learning Base AMI with Single CUDA, AL2023）の g4dn.xlarge、128GB gp3。
- 接続は SSM Session Manager のみ。`scripts/ssm.sh` はスタック出力 `InstanceId` を参照するので、この出力名を変えるとスクリプトが壊れる。
- UserData がセットアップ本体: Vulkan SDK を `/opt/vulkan` に展開 → `/opt/speech.cpp` に clone → `-DGGML_VULKAN=ON` でビルド → systemd サービス `speech-cpp`（`speech serve --open --port 8080`）。`userDataCausesReplacement: true` なので UserData を変えると再デプロイでインスタンスが作り直される。
- `test/cdk.test.ts` は UserData の文字列（`DGGML_VULKAN=ON`、ExecStart、`systemctl enable`）や SG ルールを直接検査している。UserData を変更したらテストも合わせる。
- `Dockerfiles/`: CDK とは独立した CUDA 版 / Vulkan 版の Dockerfile と手順。CDK からは使っていない。

## 設計上の制約（変更前に読むこと）

- **Vulkan はコンテナ内で動かない**: この AMI + NVIDIA Container Toolkit では、コンテナ内で NVIDIA Vulkan ICD の初期化に失敗し CPU にフォールバックする（詳細は `Dockerfiles/README.md`）。そのためホスト上で直接ビルド・実行している。
- `dnf install` の `--setopt=install_weak_deps=False` は外さない。weak deps で mesa-vulkan-drivers（llvmpipe）が入り、ggml が T4 ではなくそちらを選ぶ恐れがある。
- Vulkan SDK の `setup-env.sh` は `set -u` で落ちるため、`VULKAN_SDK` と `PATH` を手動で export している。
- Web UI はホストヘッダを検査するため、ローカル側ポートを 8080 以外にすると 403（API は動く）。

## 確認用ログ（インスタンス上）

- セットアップ: `sudo tail -f /var/log/cloud-init-output.log`
- サーバー: `sudo journalctl -u speech-cpp -f`
