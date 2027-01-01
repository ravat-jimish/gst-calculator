import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

function configuredCloudinary() {
  const connection = process.env.CLOUDINARY_URL;
  if (!connection) throw new Error("Invoice storage is unavailable.");
  const url = new URL(connection);
  cloudinary.config({
    cloud_name: url.hostname,
    api_key: decodeURIComponent(url.username),
    api_secret: decodeURIComponent(url.password),
    secure: true,
  });
  return cloudinary;
}

export async function uploadInvoicePdf(
  id: string,
  file: File,
  bytes: Uint8Array,
) {
  const client = configuredCloudinary();
  const publicId = `gst-ledger/invoices/${id}.pdf`;
  const response = await new Promise<UploadApiResponse>((resolve, reject) => {
    const upload = client.uploader.upload_stream(
      {
        public_id: publicId,
        resource_type: "raw",
        type: "authenticated",
        overwrite: false,
        timeout: 30_000,
      },
      (error, result) => {
        if (error || !result)
          reject(new Error("Cloudinary refused the invoice upload."));
        else resolve(result);
      },
    );
    upload.on("error", reject);
    upload.end(Buffer.from(bytes));
  });
  return {
    publicId: response.public_id,
    assetId: response.asset_id,
    version: response.version,
    bytes: response.bytes,
    resourceType: "raw",
    deliveryType: "authenticated",
    filename: file.name.slice(0, 255),
  };
}

export function invoiceDownloadUrl(publicId: string) {
  return configuredCloudinary().utils.private_download_url(publicId, "", {
    resource_type: "raw",
    type: "authenticated",
    attachment: true,
    expires_at: Math.floor(Date.now() / 1000) + 60,
  });
}

export async function deleteInvoicePdf(publicId: string) {
  const result = await configuredCloudinary().uploader.destroy(publicId, {
    resource_type: "raw",
    type: "authenticated",
  });
  if (result.result !== "ok" && result.result !== "not found")
    throw new Error("Cloudinary did not confirm invoice PDF deletion.");
}
