import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { sdk } from '@audius/sdk';
import 'dotenv/config';

const app = express();
const PORT = process.env.PORT || 3001;

// Configure multer for file uploads (store in memory)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB limit
  },
});

// CORS configuration
const defaultAllowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://localhost:8081',
];

const envAllowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean)
  : [];

const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...envAllowedOrigins]));

const normalizedAllowedOrigins = Array.from(
  new Set(
    allowedOrigins.flatMap(origin => {
      if (origin === '*') return ['*'];
      const sanitized = origin.replace(/\/+$/, '');
      return [sanitized, `${sanitized}/`];
    })
  )
);

const corsOptions = {
  origin: (origin, callback) => {
    const allowAll = normalizedAllowedOrigins.includes('*');
    if (!origin || allowAll) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (normalizedAllowedOrigins.includes(normalizedOrigin) || normalizedAllowedOrigins.includes(`${normalizedOrigin}/`)) {
      return callback(null, true);
    }
    console.warn(`Blocked CORS origin: ${origin}`);
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions)); // handle preflight for all routes
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'echo-upload-service',
    version: '1.0.0',
  });
});

const parseCsvEnv = (value) =>
  value
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean) || [];

let audiusSdkInstance;

// Initialize Audius SDK
function initializeAudiusSdk() {
  const apiKey = process.env.AUDIUS_API_KEY;
  const apiSecret = process.env.AUDIUS_API_SECRET;

  if (!apiKey || !apiSecret) {
    console.error('❌ Missing AUDIUS_API_KEY or AUDIUS_API_SECRET');
    throw new Error('Missing Audius API credentials');
  }

  const environment = process.env.AUDIUS_ENVIRONMENT || 'production';
  console.log('✓ Audius API credentials found');
  console.log(`🌎 Audius environment: ${environment}`);
  const instance = sdk({
    apiKey,
    apiSecret,
    appName: process.env.APP_NAME || 'Echo Groove Battle',
    environment,
  });

  return instance;
}

function getAudiusSdk() {
  if (!audiusSdkInstance) {
    audiusSdkInstance = initializeAudiusSdk();
  }
  return audiusSdkInstance;
}

// Upload endpoint
app.post(
  '/upload',
  upload.fields([
    { name: 'audioFile', maxCount: 1 },
    { name: 'coverArtFile', maxCount: 1 },
  ]),
  async (req, res) => {
    const startTime = Date.now();

    try {
      console.log('📤 Upload request received');

      // Extract files and metadata
      const audioFile = req.files?.audioFile?.[0];
      const coverArtFile = req.files?.coverArtFile?.[0];
      const { userId, title, genre, description, mood, tags } = req.body;

      // Validate required fields
      if (!audioFile) {
        console.error('❌ Missing audio file');
        return res.status(400).json({ error: 'Missing audio file' });
      }

      if (!userId || !title || !genre) {
        console.error('❌ Missing required fields');
        return res.status(400).json({
          error: 'Missing required fields',
          required: ['userId', 'title', 'genre'],
          received: { userId: !!userId, title: !!title, genre: !!genre },
        });
      }

      console.log('Upload details:', {
        userId,
        title,
        genre,
        audioFileSize: `${(audioFile.size / 1024 / 1024).toFixed(2)} MB`,
        hasCoverArt: !!coverArtFile,
      });

      // Initialize SDK
      const audiusSdk = getAudiusSdk();

      // Prepare Node-friendly file objects for the Audius SDK
      const audioFileObj = {
        buffer: audioFile.buffer,
        name: audioFile.originalname,
      };

      let coverArtFileObj;
      if (coverArtFile) {
        coverArtFileObj = {
          buffer: coverArtFile.buffer,
          name: coverArtFile.originalname,
        };
      }

      // Upload to Audius
      console.log('🎵 Uploading to Audius...');
      const result = await audiusSdk.tracks.uploadTrack({
        userId,
        trackFile: audioFileObj,
        coverArtFile: coverArtFileObj,
        metadata: {
          title,
          genre,
          description: description || undefined,
          mood: mood || undefined,
          tags: tags || undefined,
        },
      });

      const uploadTime = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(`✅ Upload successful! Track ID: ${result.trackId} (${uploadTime}s)`);

      // Fetch track details
      console.log('📡 Fetching track details...');
      const { data: track } = await audiusSdk.tracks.getTrack({
        trackId: result.trackId,
      });

      res.json({
        success: true,
        trackId: result.trackId,
        track: track || null,
        uploadTime: `${uploadTime}s`,
      });
    } catch (error) {
      const uploadTime = ((Date.now() - startTime) / 1000).toFixed(2);
      console.error('❌ Upload failed:', error.message);
      console.error('Error details:', error);

      const discoveryError =
        error?.message?.includes('interceptors did not return an alternative response') ||
        error?.cause?.message?.includes('Only absolute URLs are supported');

      if (discoveryError) {
        console.error(
          '⚠️ Audius discovery node selection failed. Ensure outbound network access or set AUDIUS_DISCOVERY_NODE to a reachable discovery provider (e.g. https://discoveryprovider3.audius.co).'
        );
      }

      res.status(500).json({
        error: error.message || 'Upload failed',
        details: error.toString(),
        uploadTime: `${uploadTime}s`,
        hint: discoveryError
          ? 'Set AUDIUS_DISCOVERY_NODE to a reachable discovery URL or verify network access to Audius discovery providers.'
          : undefined,
      });
    }
  }
);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
  });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀 Echo Upload Service running on port ${PORT}`);
  console.log(`📍 Health check: http://localhost:${PORT}/health`);
  console.log(`📤 Upload endpoint: http://localhost:${PORT}/upload\n`);

  // Verify environment variables
  const hasApiKey = !!process.env.AUDIUS_API_KEY;
  const hasApiSecret = !!process.env.AUDIUS_API_SECRET;

  if (hasApiKey && hasApiSecret) {
    console.log('✓ Audius API credentials configured');
  } else {
    console.warn('⚠️  Warning: Missing Audius API credentials');
    console.warn('   Set AUDIUS_API_KEY and AUDIUS_API_SECRET environment variables');
  }

  console.log('🌐 Allowed origins:', normalizedAllowedOrigins.join(', ') || '(none)');

  console.log('');
});
