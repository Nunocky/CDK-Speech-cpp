#!/usr/bin/env bash
# Connect to the stage's instance via SSM Session Manager.
# Usage:
#   scripts/ssm.sh [dev|stg|prod]                    # shell
#   scripts/ssm.sh [dev|stg|prod] port [local-port]  # forward localhost:<local-port> (default 8080) -> instance:8080
#   scripts/ssm.sh [dev|stg|prod] update             # git pull, rebuild and restart speech.cpp on the instance
set -euo pipefail

stage="${1:-dev}"
cmd="${2:-shell}"

id=$(aws cloudformation describe-stacks --stack-name "SpeechCpp-$stage" \
  --query "Stacks[0].Outputs[?OutputKey=='InstanceId'].OutputValue" --output text)

case "$cmd" in
  shell) exec aws ssm start-session --target "$id" ;;
  port)
    exec aws ssm start-session --target "$id" --document-name AWS-StartPortForwardingSession \
      --parameters "{\"portNumber\":[\"8080\"],\"localPortNumber\":[\"${3:-8080}\"]}" ;;
  update)
    # Same build env as UserData; the SDK dir is found on the instance so the version lives only in cdk-stack.ts.
    script='set -eux; sdk=$(ls -d /opt/vulkan/*/x86_64 | sort -V | tail -1); export VULKAN_SDK=$sdk PATH=$sdk/bin:$PATH; cd /opt/speech.cpp; git pull --recurse-submodules; git submodule update --init --recursive; cmake --build build -j$(nproc); systemctl restart speech-cpp; git log -1 --oneline'
    cid=$(aws ssm send-command --instance-ids "$id" --document-name AWS-RunShellScript \
      --parameters "{\"commands\":[\"$script\"],\"executionTimeout\":[\"3600\"]}" \
      --query Command.CommandId --output text)
    echo "command $cid: building on $id (logs on the instance too: journalctl -u speech-cpp)"
    # `aws ssm wait command-executed` gives up after ~100s, too short for a rebuild.
    while :; do
      status=$(aws ssm get-command-invocation --command-id "$cid" --instance-id "$id" --query Status --output text 2>/dev/null || echo Pending)
      case "$status" in Pending|InProgress|Delayed) sleep 10 ;; *) break ;; esac
    done
    aws ssm get-command-invocation --command-id "$cid" --instance-id "$id" \
      --query '[StandardOutputContent,StandardErrorContent]' --output text | tail -n 40
    echo "status: $status"
    [ "$status" = Success ] ;;
  *) echo "usage: $0 [dev|stg|prod] [shell|port [local-port]|update]" >&2; exit 1 ;;
esac
