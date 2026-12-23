import { QueueClient } from '@vercel/queue'
import { processUpload, retryMediaJob } from '../server/media-worker.js'
import { mediaEnabled } from '../server/media-access.js'

// Only the queue handles conversion. No arbitrary filenames, URLs or ffmpeg
// flags can enter here. The worker also authenticates the signed job payload.
const queue = new QueueClient({ region: 'iad1' })
export default queue.handleNodeCallback(async message => {
  if (mediaEnabled()) await processUpload(message)
}, {
  visibilityTimeoutSeconds: 960,
  retry: retryMediaJob,
})
