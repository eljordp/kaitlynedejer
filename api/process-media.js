import { QueueClient } from '@vercel/queue'
import { AwaitingTransfer, processUpload } from '../server/media-worker.js'
import { mediaEnabled } from '../server/media-access.js'

// Only the queue handles conversion. No arbitrary filenames, URLs or ffmpeg
// flags can enter here. The worker also authenticates the signed job payload.
const queue = new QueueClient({ region: 'iad1' })
export default queue.handleNodeCallback(async message => {
  if (mediaEnabled()) await processUpload(message)
}, {
  visibilityTimeoutSeconds: 960,
  retry(error, metadata) {
    if (error instanceof AwaitingTransfer) return { afterSeconds: 60 }
    return metadata.deliveryCount >= 5 ? { acknowledge: true } : { afterSeconds: 30 }
  },
})
