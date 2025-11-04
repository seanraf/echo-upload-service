# Echo Upload Service

Express.js microservice for uploading tracks to Audius using the @audius/sdk. Deployed on Fly.io.

## Features

- ✅ Track upload to Audius with metadata
- ✅ Cover art upload support
- ✅ CORS configured for frontend
- ✅ Health check endpoint
- ✅ Production-ready error handling
- ✅ Automatic scaling on Fly.io

## Local Development

### Prerequisites

- Node.js 18+
- npm or yarn
- Audius API key and secret

### Setup

1. Install dependencies:
```bash
cd upload-service
npm install
```

2. Create `.env` file:
```bash
cp .env.example .env
```

3. Add your Audius API credentials to `.env`:
```
AUDIUS_API_KEY=your_key_here
AUDIUS_API_SECRET=your_secret_here
```

4. Start the development server:
```bash
npm run dev
```

The service will be available at `http://localhost:3001`.

### Test the Service

```bash
# Health check
curl http://localhost:3001/health

# Upload test (requires FormData with files)
# Use Postman or similar tool to test file uploads
```

## Deploy to Fly.io

### Prerequisites

- [Fly.io account](https://fly.io/app/sign-up) (free tier available)
- [Fly CLI installed](https://fly.io/docs/hands-on/install-flyctl/)

### Deployment Steps

1. **Login to Fly.io:**
```bash
fly auth login
```

2. **Launch the app** (first time only):
```bash
cd upload-service
fly launch --no-deploy

# Follow the prompts:
# - Accept the detected NodeJS runtime (buildpacks)
# - Choose app name: echo-upload-service (or custom)
# - Choose region: iad (US East) or closest to you
```

If you previously generated a launch manifest for a Docker app, overwrite it so it matches the NodeJS plan:

```bash
fly launch --no-deploy --overwrite
```

3. **Set environment secrets:**
```bash
fly secrets set AUDIUS_API_KEY=your_key_here
fly secrets set AUDIUS_API_SECRET=your_secret_here
fly secrets set ALLOWED_ORIGINS=https://your-frontend.vercel.app,http://localhost:8080
```

4. **Deploy:**
```bash
fly deploy
```

5. **Check status:**
```bash
fly status
fly logs
```

Your upload service will be available at: `https://echo-upload-service.fly.dev`

### Fly.io Commands

```bash
# View logs
fly logs

# SSH into the container
fly ssh console

# Scale instances
fly scale count 2

# Check resource usage
fly dashboard
```

## API Endpoints

### `GET /health`

Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2025-01-02T12:34:56.789Z",
  "service": "echo-upload-service",
  "version": "1.0.0"
}
```

### `POST /upload`

Upload a track to Audius.

**Content-Type:** `multipart/form-data`

**Form Fields:**
- `audioFile` (file, required): MP3 audio file (max 100MB)
- `coverArtFile` (file, optional): Cover art image
- `userId` (string, required): Audius user ID
- `title` (string, required): Track title
- `genre` (string, required): Track genre
- `description` (string, optional): Track description
- `mood` (string, optional): Track mood
- `tags` (string, optional): Comma-separated tags

**Success Response (200):**
```json
{
  "success": true,
  "trackId": "abc123",
  "track": { ...track details... },
  "uploadTime": "12.34s"
}
```

**Error Response (400/500):**
```json
{
  "error": "Missing required fields",
  "details": "...",
  "uploadTime": "2.34s"
}
```

## Frontend Integration

Update your frontend to call the Fly.io endpoint:

```typescript
// src/hooks/api/useAudiusUpload.ts
const UPLOAD_URL = import.meta.env.VITE_UPLOAD_SERVICE_URL || 'https://echo-upload-service.fly.dev';

const formData = new FormData();
formData.append('audioFile', audioFile);
// ... other fields

const response = await fetch(`${UPLOAD_URL}/upload`, {
  method: 'POST',
  body: formData,
});

const result = await response.json();
```

Add to your frontend `.env`:
```
VITE_UPLOAD_SERVICE_URL=https://echo-upload-service.fly.dev
```

## Cost

- **Free Tier**: 3 shared VMs, 3GB storage (sufficient for prototyping)
- **Auto-scaling**: Scales to zero when not in use (saves resources)
- **Production**: ~$5-10/month for moderate usage

## Migration to AWS + Flight Control

When ready to migrate to AWS (Phase 2):

1. This service is designed to be Lambda-compatible
2. Convert Express routes to Lambda handler
3. Deploy via Flight Control
4. Update frontend URL to API Gateway endpoint

See `/docs/AWS_MIGRATION.md` for detailed migration guide (to be created).

## Troubleshooting

### Upload fails with "Missing Audius API credentials"

**Solution:** Set secrets on Fly.io:
```bash
fly secrets set AUDIUS_API_KEY=your_key
fly secrets set AUDIUS_API_SECRET=your_secret
```

### CORS errors from frontend

**Solution:** Add your frontend origin to ALLOWED_ORIGINS:
```bash
fly secrets set ALLOWED_ORIGINS=https://your-app.vercel.app,http://localhost:8080
```

### Service not responding / 504 errors

**Solution:** Check logs and restart:
```bash
fly logs
fly apps restart echo-upload-service
```

### File too large errors

- Max file size: 100 MB
- Ensure audio file is under this limit
- Use MP3 format for best compatibility

## Support

For issues related to:
- **Fly.io deployment**: https://fly.io/docs
- **Audius SDK**: https://docs.audius.org/developers/sdk
- **This service**: Create an issue in the repo
