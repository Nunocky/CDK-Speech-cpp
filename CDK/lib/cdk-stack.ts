import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';

export class CdkStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [{ name: 'Public', subnetType: ec2.SubnetType.PUBLIC }],
    });

    // No ingress: reach the server (port 8080) via SSM port forwarding (scripts/ssm.sh <stage> port).
    const sg = new ec2.SecurityGroup(this, 'Sg', { vpc, allowAllOutbound: false });
    sg.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP');
    sg.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS');

    // Build ../Dockerfile.vulkan on the instance and run `speech serve haru-4b` as a systemd service.
    // The Dockerfile is embedded in user data, so no git clone is needed.
    // ponytail: the model is re-downloaded whenever the container is recreated; mount a volume for its cache if that hurts.
    const dockerfile = fs.readFileSync(path.join(__dirname, '../../Dockerfile.vulkan'), 'utf8');
    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      'set -euxo pipefail',
      'mkdir -p /opt/speech-cpp',
      `cat > /opt/speech-cpp/Dockerfile <<'EOF'\n${dockerfile}\nEOF`,
      'systemctl enable --now docker',
      'docker build -t speech-cpp:vulkan /opt/speech-cpp',
      `cat > /etc/systemd/system/speech-cpp.service <<'EOF'
[Unit]
Description=speech.cpp haru-4b server
After=docker.service
Requires=docker.service

[Service]
ExecStartPre=-/usr/bin/docker rm -f speech-cpp
# --gpus alone exposes only compute/utility; Vulkan needs the graphics capability (ICD + libGLX_nvidia).
ExecStart=/usr/bin/docker run --rm --name speech-cpp --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -p 8080:8080 speech-cpp:vulkan speech serve --port 8080 haru-4b
ExecStop=/usr/bin/docker stop speech-cpp
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF`,
      'systemctl daemon-reload',
      'systemctl enable --now speech-cpp',
    );

    const instance = new ec2.Instance(this, 'Instance', {
      userData,
      userDataCausesReplacement: true, // user data only runs on first boot
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: sg,
      ssmSessionPermissions: true, // AmazonSSMManagedInstanceCore for Session Manager
      instanceType: new ec2.InstanceType('g4dn.xlarge'), // T4
      // DLAMI ships the NVIDIA driver, Docker and the NVIDIA Container Toolkit (`--gpus all`).
      machineImage: ec2.MachineImage.lookup({
        name: 'Deep Learning Base AMI with Single CUDA (Amazon Linux 2023) *',
        owners: ['amazon'],
        filters: { architecture: ['x86_64'] },
      }),
      blockDevices: [{
        deviceName: '/dev/xvda',
        // Vulkan SDK + build + model; 64GB (as for Irodori) is tight.
        volume: ec2.BlockDeviceVolume.ebs(128, { volumeType: ec2.EbsDeviceVolumeType.GP3, encrypted: true }),
      }],
    });

    new cdk.CfnOutput(this, 'PublicIp', { value: instance.instancePublicIp });
    new cdk.CfnOutput(this, 'InstanceId', { value: instance.instanceId });
  }
}
