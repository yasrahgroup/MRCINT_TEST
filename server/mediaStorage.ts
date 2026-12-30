import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DatabaseState } from '../shared/types.ts';
import { UPLOADS_DIR } from './store.ts';

export type MediaStorageProvider = 'cloudinary' | 's3' | 'local';

export interface MediaUploadResult {
  url: string;
  provider: MediaStorageProvider;
  storageKey?: string;
}

export function getActiveMediaProvider(): MediaStorageProvider {
  const hasCloudinary = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
  if (hasCloudinary) return 'cloudinary';

  const hasS3 = Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.S3_REGION?.trim() &&
      process.env.S3_ACCESS_KEY_ID?.trim() &&
      process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
  if (hasS3) return 's3';

  return 'local';
}

export function isDurableMediaConfigured(): boolean {
  return getActiveMediaProvider() !== 'local';
}

function cloudinaryResourceType(mimeType: string): 'image' | 'video' | 'raw' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'raw';
}

async function uploadToCloudinary(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  fetchFn: typeof fetch
): Promise<MediaUploadResult> {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  const folder = 'mrc-international';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const resourceType = cloudinaryResourceType(mimeType);

  const signaturePayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
  form.append('api_key', apiKey);
  form.append('timestamp', timestamp);
  form.append('folder', folder);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;
  const res = await fetchFn(endpoint, { method: 'POST', body: form });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as { secure_url?: string; public_id?: string };
  if (!data.secure_url) {
    throw new Error('Cloudinary upload did not return a secure URL.');
  }
  return {
    url: data.secure_url,
    provider: 'cloudinary',
    storageKey: `${resourceType}:${data.public_id || ''}`,
  };
}

async function deleteFromCloudinary(storageKey: string, fetchFn: typeof fetch): Promise<void> {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) return;

  const sepIdx = storageKey.indexOf(':');
  const resourceType = sepIdx > 0 ? storageKey.slice(0, sepIdx) : 'image';
  const publicId = sepIdx > 0 ? storageKey.slice(sepIdx + 1) : storageKey;
  if (!publicId) return;

  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = crypto
    .createHash('sha1')
    .update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');

  const body = new URLSearchParams({
    public_id: publicId,
    timestamp,
    api_key: apiKey,
    signature,
  });
  await fetchFn(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${encodeURIComponent(resourceType)}/destroy`,
    { method: 'POST', body }
  ).catch(() => {});
}

function hmacSha256(key: Buffer | string, msg: string): Buffer {
  return crypto.createHmac('sha256', key).update(msg, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function buildS3SigV4Headers(params: {
  method: 'PUT' | 'DELETE';
  host: string;
  canonicalUri: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadHash: string;
  contentType?: string;
}): Record<string, string> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';

  const headerPairs: Array<[string, string]> = [
    ['host', params.host],
    ['x-amz-content-sha256', params.payloadHash],
    ['x-amz-date', amzDate],
  ];
  if (params.contentType) {
    headerPairs.push(['content-type', params.contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');
  const canonicalRequest = [
    params.method,
    params.canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    params.payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const headers: Record<string, string> = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-content-sha256': params.payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headers['Content-Type'] = params.contentType;
  }
  return headers;
}

async function uploadToS3(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  fetchFn: typeof fetch
): Promise<MediaUploadResult> {
  const bucket = (process.env.S3_BUCKET || '').trim();
  const region = (process.env.S3_REGION || '').trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim();
  const safeKey = `mrc-media/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${safeKey.split('/').map(encodeURIComponent).join('/')}`;
  const payloadHash = sha256Hex(buffer);

  const headers = buildS3SigV4Headers({
    method: 'PUT',
    host,
    canonicalUri,
    region,
    accessKeyId,
    secretAccessKey,
    payloadHash,
    contentType: mimeType,
  });

  const url = `https://${host}${canonicalUri}`;
  const res = await fetchFn(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`S3 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return {
    url,
    provider: 's3',
    storageKey: safeKey,
  };
}

async function deleteFromS3(storageKey: string, fetchFn: typeof fetch): Promise<void> {
  const bucket = (process.env.S3_BUCKET || '').trim();
  const region = (process.env.S3_REGION || '').trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim();
  if (!bucket || !region || !accessKeyId || !secretAccessKey || !storageKey) return;

  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${storageKey.split('/').map(encodeURIComponent).join('/')}`;
  const headers = buildS3SigV4Headers({
    method: 'DELETE',
    host,
    canonicalUri,
    region,
    accessKeyId,
    secretAccessKey,
    payloadHash: sha256Hex(''),
  });
  await fetchFn(`https://${host}${canonicalUri}`, { method: 'DELETE', headers }).catch(() => {});
}

export async function uploadMediaAsset(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  ext: string,
  options?: { isServerless?: boolean; fetchFn?: typeof fetch }
): Promise<MediaUploadResult> {
  const provider = getActiveMediaProvider();
  const fetchFn = options?.fetchFn || fetch;

  if (provider === 'cloudinary') {
    return uploadToCloudinary(buffer, fileName, mimeType, fetchFn);
  }
  if (provider === 's3') {
    return uploadToS3(buffer, fileName, mimeType, fetchFn);
  }

  // On serverless without durable cloud storage, refuse fake durable persistence
  if (options?.isServerless) {
    throw new Error(
      'Durable media storage is not configured. Set Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) or S3 (S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) environment variables, or add an external HTTPS media URL.'
    );
  }

  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.writeFileSync(targetPath, buffer);
  return {
    url: `/uploads/${storedName}`,
    provider: 'local',
    storageKey: storedName,
  };
}

export async function deleteStoredMediaObject(
  asset: { url: string; storageProvider?: string; storageKey?: string },
  fetchFn: typeof fetch = fetch
): Promise<void> {
  if (asset.storageProvider === 'cloudinary' && asset.storageKey) {
    await deleteFromCloudinary(asset.storageKey, fetchFn);
    return;
  }
  if (asset.storageProvider === 's3' && asset.storageKey) {
    await deleteFromS3(asset.storageKey, fetchFn);
    return;
  }
  if (asset.url.startsWith('/uploads/')) {
    const fileName = path.basename(asset.url);
    const resolved = path.resolve(UPLOADS_DIR, fileName);
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  }
}

export function findMediaAssetReferences(
  state: DatabaseState,
  targetUrl: string
): Array<{ type: string; id: string; label: string }> {
  const url = targetUrl.trim();
  if (!url) return [];
  const refs: Array<{ type: string; id: string; label: string }> = [];

  for (const cat of state.categories) {
    if (cat.imageUrl === url) refs.push({ type: 'Category', id: cat.id, label: cat.name });
  }
  for (const prod of state.products) {
    if (
      prod.imageUrl === url ||
      prod.gallery.includes(url) ||
      prod.documents.some((d) => d.url === url)
    ) {
      refs.push({ type: 'Product', id: prod.id, label: prod.name });
    }
  }
  for (const srv of state.services) {
    if (srv.imageUrl === url) refs.push({ type: 'Service', id: srv.id, label: srv.title });
  }
  for (const slide of state.banners) {
    if (slide.desktopImageUrl === url || slide.mobileImageUrl === url || slide.videoUrl === url || slide.videoPosterUrl === url) {
      refs.push({ type: 'Banner', id: slide.id, label: slide.headline });
    }
  }
  for (const page of state.pages) {
    if (page.sections.some((s) => s.imageUrl === url)) {
      refs.push({ type: 'Page', id: page.id, label: page.name });
    }
  }
  if (state.theme.logoImageUrl === url) {
    refs.push({ type: 'Theme', id: 'theme', label: 'Brand Logo' });
  }
  return refs;
}
