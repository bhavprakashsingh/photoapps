# S3 Photo Viewer

A small Express app that lists images from an S3 bucket, shows them in a grid, and provides download links.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env`:

```bash
copy .env.example .env
```

Fill in:

- `AWS_REGION`
- `S3_BUCKET`
- Optional `S3_PREFIX` (folder inside the bucket)
- Optional `S3_PAGE_LIMIT` (default 20)

3. Make sure your AWS credentials are available via environment variables or your AWS shared config.

## Run

```bash
npm start
```

Open `http://localhost:5000`.

## Docker

```bash
docker build -t s3-photo-viewer .

docker run --env-file .env -p 5000:5000 s3-photo-viewer
```

Or use Docker Compose:

```bash
docker compose up --build
```

## Required S3 permissions

- `s3:ListBucket` on the bucket
- `s3:GetObject` on the bucket objects
