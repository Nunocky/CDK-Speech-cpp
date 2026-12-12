import * as cdk from "aws-cdk-lib/core";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { Construct } from "constructs";

export class CdkStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [
        { name: "Public", subnetType: ec2.SubnetType.PUBLIC },
      ],
    });

    // No ingress: reach the server (port 8080) via SSM port forwarding (scripts/ssm.sh <stage> port).
    const sg = new ec2.SecurityGroup(this, "Sg", {
      vpc,
      allowAllOutbound: false,
    });
    sg.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), "HTTP");
    sg.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), "HTTPS");

    // Build speech.cpp with Vulkan directly on the host and run `speech serve` as a systemd service.
    // No container: inside Docker the NVIDIA Vulkan ICD fails to init on this AMI (see ../README.md), the host works.
    const vk = "1.3.296.0";
    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      "set -euxo pipefail",
      // No weak deps: they pull in mesa-vulkan-drivers (llvmpipe), which ggml could pick instead of the T4.
      "dnf install -y --setopt=install_weak_deps=False gcc-c++ libstdc++-static make cmake git xz vulkan-loader",
      `mkdir -p /opt/vulkan && curl -fsSL https://sdk.lunarg.com/sdk/download/${vk}/linux/vulkansdk-linux-x86_64-${vk}.tar.xz | tar -xJ -C /opt/vulkan`,
      // Only for the build (headers + glslc); setup-env.sh is not `set -u` safe, so set the two vars it would.
      `export VULKAN_SDK=/opt/vulkan/${vk}/x86_64 PATH=/opt/vulkan/${vk}/x86_64/bin:$PATH`,
      "git clone --recursive https://github.com/nyosegawa/speech.cpp.git /opt/speech.cpp",
      "cmake -S /opt/speech.cpp -B /opt/speech.cpp/build -DCMAKE_BUILD_TYPE=Release -DGGML_VULKAN=ON -DBUILD_SHARED_LIBS=OFF",
      'cmake --build /opt/speech.cpp/build -j"$(nproc)"',
      `cat > /etc/systemd/system/speech-cpp.service <<'EOF'
[Unit]
Description=speech.cpp (Vulkan)
After=network-online.target
Wants=network-online.target

[Service]
# Model cache lives under $HOME.
Environment=HOME=/root
WorkingDirectory=/opt/speech.cpp
ExecStart=/opt/speech.cpp/build/speech serve --open --port 8080
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF`,
      "systemctl daemon-reload",
      "systemctl enable --now speech-cpp",
    );

    const instance = new ec2.Instance(this, "Instance", {
      userData,
      userDataCausesReplacement: true, // user data only runs on first boot
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: sg,
      ssmSessionPermissions: true, // AmazonSSMManagedInstanceCore for Session Manager
      instanceType: new ec2.InstanceType("g4dn.xlarge"), // T4
      // DLAMI ships the NVIDIA driver (with its Vulkan ICD).
      machineImage: ec2.MachineImage.lookup({
        name: "Deep Learning Base AMI with Single CUDA (Amazon Linux 2023) *",
        owners: ["amazon"],
        filters: { architecture: ["x86_64"] },
      }),
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          // Vulkan SDK + build + model; 64GB (as for Irodori) is tight.
          volume: ec2.BlockDeviceVolume.ebs(128, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
            encrypted: true,
          }),
        },
      ],
    });

    new cdk.CfnOutput(this, "PublicIp", { value: instance.instancePublicIp });
    new cdk.CfnOutput(this, "InstanceId", { value: instance.instanceId });
  }
}
