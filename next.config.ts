import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  serverExternalPackages: [
    "ssh2",
    "ssh2-sftp-client",
  ],
};

export default nextConfig;
