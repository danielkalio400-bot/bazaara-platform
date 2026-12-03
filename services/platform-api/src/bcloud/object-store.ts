import { S3Client, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AppError } from "../errors.js";
import type { Readable } from "node:stream";

let client: S3Client | null = null;
function connection() {
  const bucket = process.env.BCLOUD_S3_BUCKET;
  const key = process.env.BCLOUD_S3_ACCESS_KEY_ID;
  const secret = process.env.BCLOUD_S3_SECRET_ACCESS_KEY;
  if (!bucket || !key || !secret) {
    throw new AppError("STORAGE_UNAVAILABLE", "BCloud object storage has not been configured", 503);
  }
  if (!client) {
    client = new S3Client({
      region: process.env.BCLOUD_S3_REGION ?? "auto",
      ...(process.env.BCLOUD_S3_ENDPOINT ? { endpoint: process.env.BCLOUD_S3_ENDPOINT } : {}),
      forcePathStyle: process.env.BCLOUD_S3_FORCE_PATH_STYLE === "true",
      requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: key, secretAccessKey: secret },
    });
  }
  return { client, bucket };
}
export function storageIsConfigured() {
  return Boolean(process.env.BCLOUD_S3_BUCKET && process.env.BCLOUD_S3_ACCESS_KEY_ID && process.env.BCLOUD_S3_SECRET_ACCESS_KEY);
}
export async function signUpload(key: string, contentType: string) {
  const {client,bucket} = connection();
  return getSignedUrl(client, new PutObjectCommand({Bucket: bucket,Key:key,ContentType:contentType}), { expiresIn: 15 * 60 });
}
export async function verifyUpload(key: string, storedBucket?: string) {
  const {client,bucket} = connection();
  return client.send(new HeadObjectCommand({ Bucket: storedBucket ?? bucket, Key: key }));
}
export async function signDownload(key: string, fileName: string, storedBucket?: string) {
  const {client,bucket} = connection();
  // Do not use user-supplied path separators or quotes in response header.
  const safeName = fileName.replace(/[\r\n"\\/]/g, "_").slice(0, 200);
  return getSignedUrl(client, new GetObjectCommand({Bucket:storedBucket ?? bucket,Key:key,
    ResponseContentDisposition: `attachment; filename="${safeName}"`}), { expiresIn: 60 });
}
export async function deleteStoredObject(key: string, storedBucket?: string) {
  const {client,bucket} = connection();
  await client.send(new DeleteObjectCommand({Bucket:storedBucket ?? bucket,Key:key}));
}

/** Only the server can write this key; recovery ciphertext has no reusable public PUT URL. */
export async function storeEncryptedObject(key: string, body: Readable, bytes: number, sha256: string) {
  const { client, bucket } = connection();
  await client.send(new PutObjectCommand({
    Bucket: bucket, Key: key, Body: body, ContentType: 'application/octet-stream',
    ContentLength: bytes, Metadata: { sha256 },
  }));
  return bucket;
}

export async function readStoredObject(key: string, storedBucket: string) {
  const { client } = connection();
  return client.send(new GetObjectCommand({ Bucket: storedBucket, Key: key }));
}
