import { config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';

if (!config.mongodbUri) {
  console.error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

await connectDb(config.mongodbUri);
createApp().listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});
