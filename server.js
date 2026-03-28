require("dotenv").config();

const path = require("path");
const express = require("express");
const { S3Client, ListObjectsV2Command, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const app = express();
const port = process.env.PORT || 3000;

const REGION = process.env.AWS_REGION;
const BUCKET = process.env.S3_BUCKET;
const DEFAULT_PREFIX = normalizePrefix(process.env.S3_PREFIX || "");
const DEFAULT_LIMIT = Math.max(1, parseInt(process.env.S3_PAGE_LIMIT || "20", 10) || 20);

const URL_TTL_MS = 55 * 60 * 1000;
const urlCache = new Map();

const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
  ".heic",
  ".heif"
]);

const s3 = new S3Client({ region: REGION });

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/api/photos", async (req, res) => {
  const missing = getMissingConfig();
  if (missing.length) {
    return res.status(500).json({
      error: "Missing required configuration. Add values to .env.",
      missing
    });
  }

  const prefix = resolvePrefix(req.query.prefix);
  const limit = Math.max(
    1,
    Math.min(200, parseInt(req.query.limit, 10) || DEFAULT_LIMIT)
  );
  const continuationToken =
    typeof req.query.continuationToken === "string" && req.query.continuationToken.length > 0
      ? req.query.continuationToken
      : undefined;

  try {
    const { items: imageObjects, nextToken } = await listImagePage(
      BUCKET,
      prefix,
      limit,
      continuationToken
    );

    const items = await Promise.all(
      imageObjects.map(async (obj) => {
        const key = obj.Key;
        const name = key.split("/").pop() || key;
        const viewUrl = await getSignedUrlCached(key, false, name);
        const downloadUrl = await getSignedUrlCached(key, true, name);

        return {
          key,
          name,
          size: obj.Size || 0,
          lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
          viewUrl,
          downloadUrl
        };
      })
    );

    res.json({
      bucket: BUCKET,
      prefix,
      count: items.length,
      items,
      nextToken: nextToken || null
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Failed to list photos. Check AWS credentials, region, and bucket permissions.",
      details: error && error.message ? error.message : "Unknown error"
    });
  }
});

app.get("/api/folders", async (req, res) => {
  const missing = getMissingConfig();
  if (missing.length) {
    return res.status(500).json({
      error: "Missing required configuration. Add values to .env.",
      missing
    });
  }

  const prefix = resolvePrefix(req.query.prefix);

  try {
    const prefixes = await listFolders(BUCKET, prefix);
    const folders = prefixes
      .map((fullPrefix) => ({
        prefix: fullPrefix,
        name: fullPrefix.slice(prefix.length).replace(/\/$/, "") || fullPrefix
      }))
      .filter((folder) => folder.name);

    res.json({
      bucket: BUCKET,
      prefix,
      count: folders.length,
      folders
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Failed to list folders. Check AWS credentials, region, and bucket permissions.",
      details: error && error.message ? error.message : "Unknown error"
    });
  }
});

app.listen(port, () => {
  console.log(`Photo app running on http://localhost:${port}`);
});

function isImageKey(key) {
  const lower = key.toLowerCase();
  for (const ext of IMAGE_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function normalizePrefix(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

function resolvePrefix(requestPrefix) {
  if (typeof requestPrefix === "string" && requestPrefix.trim().length > 0) {
    return normalizePrefix(requestPrefix);
  }
  return DEFAULT_PREFIX || "";
}

function getMissingConfig() {
  const missing = [];
  if (!REGION) missing.push("AWS_REGION");
  if (!BUCKET) missing.push("S3_BUCKET");
  return missing;
}

async function listImagePage(bucket, prefix, limit, continuationToken) {
  let token = continuationToken;
  const items = [];
  let safety = 0;

  while (items.length < limit && safety < 50) {
    const response = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix || undefined,
        ContinuationToken: token,
        MaxKeys: Math.min(1000, Math.max(limit, 50))
      })
    );

    if (response.Contents) {
      for (const obj of response.Contents) {
        if (obj.Key && isImageKey(obj.Key) && (obj.Size || 0) > 0) {
          items.push(obj);
          if (items.length >= limit) break;
        }
      }
    }

    if (!response.IsTruncated) {
      token = undefined;
      break;
    }

    token = response.NextContinuationToken;
    if (!token) break;
    safety += 1;
  }

  return { items, nextToken: token };
}

async function listFolders(bucket, prefix) {
  let continuationToken;
  const prefixes = new Set();

  do {
    const response = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix || undefined,
        Delimiter: "/",
        ContinuationToken: continuationToken
      })
    );

    if (response.CommonPrefixes) {
      for (const entry of response.CommonPrefixes) {
        if (entry.Prefix) prefixes.add(entry.Prefix);
      }
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return Array.from(prefixes);
}

async function getSignedUrlCached(key, isDownload, filename) {
  const cacheKey = `${isDownload ? "d" : "v"}:${key}`;
  const cached = urlCache.get(cacheKey);
  const now = Date.now();

  if (cached && cached.expiresAt > now) {
    return cached.url;
  }

  const params = { Bucket: BUCKET, Key: key };
  if (isDownload) {
    const safeName = String(filename || key).replace(/"/g, "'");
    params.ResponseContentDisposition = `attachment; filename=\"${safeName}\"`;
  }

  const url = await getSignedUrl(s3, new GetObjectCommand(params), { expiresIn: 3600 });
  urlCache.set(cacheKey, { url, expiresAt: now + URL_TTL_MS });
  return url;
}
