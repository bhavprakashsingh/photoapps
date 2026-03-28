# Deploy Guide (Docker)

This app can be deployed anywhere Docker runs (VM, ECS, Docker Desktop, etc.).

## 1. Prepare environment

Create `.env`:

```bash
copy .env.example .env
```

Fill in your AWS settings:

- `AWS_REGION`
- `S3_BUCKET`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- Optional `S3_PREFIX`
- Optional `S3_PAGE_LIMIT`

## 2. Build and run

```bash
docker build -t s3-photo-viewer .

docker run --env-file .env -p 5000:5000 s3-photo-viewer
```

## 3. Docker Compose

```bash
docker compose up --build -d
```

The app will be available on `http://<server-ip>:5000`.

## 4. Security notes

- Do not commit `.env` with real credentials.
- Consider using IAM roles on AWS instead of static keys.
- Keep the bucket permissions scoped to read-only (`s3:ListBucket`, `s3:GetObject`).
