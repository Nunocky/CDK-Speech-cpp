#!/usr/bin/env bash
# Connect to the stage's instance via SSM Session Manager.
# Usage:
#   scripts/ssm.sh [dev|stg|prod]                    # shell
#   scripts/ssm.sh [dev|stg|prod] port [local-port]  # forward localhost:<local-port> (default 8080) -> instance:8080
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
  *) echo "usage: $0 [dev|stg|prod] [shell|port [local-port]]" >&2; exit 1 ;;
esac
