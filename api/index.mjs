// Vercel serverless entry: the Express API from server/, built to server/dist by the build command.
import { createApp } from '../server/dist/app.js';
import { connectDb } from '../server/dist/db.js';

const app = createApp();
let ready; // one connection per warm instance, reused across requests

export default async function handler(req, res) {
  if (!process.env.MONGODB_URI) return res.status(500).json({ error: { code: 'NOT_CONFIGURED', message: 'MONGODB_URI is not set on the server.' } });
  ready ??= connectDb(process.env.MONGODB_URI).catch((err) => {
    ready = undefined; // let the next request retry
    throw err;
  });
  await ready;
  return app(req, res);
}
