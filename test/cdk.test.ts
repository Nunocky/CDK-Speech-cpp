import * as cdk from "aws-cdk-lib/core";
import { Match, Template } from "aws-cdk-lib/assertions";
import { CdkStack } from "../lib/cdk-stack";

test("g4dn instance, closed SG, native Vulkan build + service in user data", () => {
  const app = new cdk.App();
  const stack = new CdkStack(app, "TestStack", {
    env: { account: "123456789012", region: "us-east-1" },
  });
  const t = Template.fromStack(stack);

  t.hasResourceProperties("AWS::EC2::Instance", {
    InstanceType: "g4dn.xlarge",
    KeyName: Match.absent(),
    BlockDeviceMappings: [
      { DeviceName: "/dev/xvda", Ebs: { VolumeSize: 128, VolumeType: "gp3" } },
    ],
  });
  t.hasResourceProperties("AWS::EC2::SecurityGroup", {
    SecurityGroupIngress: Match.absent(),
    SecurityGroupEgress: [
      { CidrIp: "0.0.0.0/0", FromPort: 80, ToPort: 80, IpProtocol: "tcp" },
      { CidrIp: "0.0.0.0/0", FromPort: 443, ToPort: 443, IpProtocol: "tcp" },
    ],
  });
  const userData = JSON.stringify(t.findResources("AWS::EC2::Instance"));
  expect(userData).toContain("DGGML_VULKAN=ON");
  expect(userData).toContain("/opt/speech.cpp/build/speech serve --open --port 8080");
  expect(userData).toContain("systemctl enable --now speech-cpp");
  t.resourceCountIs("AWS::EC2::NatGateway", 0);
  t.hasResourceProperties("AWS::IAM::Role", {
    ManagedPolicyArns: [
      {
        "Fn::Join": [
          "",
          [
            "arn:",
            { Ref: "AWS::Partition" },
            ":iam::aws:policy/AmazonSSMManagedInstanceCore",
          ],
        ],
      },
    ],
  });
});
