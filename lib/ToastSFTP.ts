import SftpClient from "ssh2-sftp-client";

export async function connectToToast() {
    const sftp = new SftpClient();

    const privateKey = Buffer.from(
        process.env.TOAST_SFTP_PRIVATE_KEY!,
        "base64"
    ).toString("utf8");

    await sftp.connect({
        host: process.env.TOAST_SFTP_HOST!,
        port: 22,
        username: process.env.TOAST_SFTP_USERNAME!,
        privateKey,
    });

    return sftp;
}