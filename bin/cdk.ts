#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { CdkStack } from '../lib/cdk-stack';

const app = new cdk.App();

// One stack per stage: `npx cdk deploy SpeechCpp-dev` etc. Stages share no resources.
// All stages currently deploy to the account/region of the current CLI profile.
for (const stage of ['dev', 'stg', 'prod']) {
  new CdkStack(app, `SpeechCpp-${stage}`, {
    env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
  });
}
