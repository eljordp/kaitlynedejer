import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { mkdir, open, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { env } from 'node:process'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { mediaLimits } from '../src/upload-model.js'

const require = createRequire(import.meta.url)
const execute = promisify(execFile)
const photoPixels = 64_000_000
const maxSeconds = 90
const maxFps = 60
const webLong = 1280
const webShort = 720
const fit = edge => ({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })

// Do not pass arbitrary file types (including SVG or playlists) to the decoders.
async function inspectHeader(source, kind) {
  const file = await open(source, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size < 12 || info.size > mediaLimits[kind]) {
      throw new Error('Invalid upload size')
    }
    const bytes = Buffer.alloc(12)
    await file.read(bytes)
    const brand = bytes.toString('latin1', 4, 8) === 'ftyp' && bytes.toString('latin1', 8, 12)
    if (kind === 'video') {
      if (!brand || !/^(qt {2}|isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(brand)) {
        throw new Error('Expected a MOV or MP4 video')
      }
      return 'mov'
    }
    if (bytes.readUIntBE(0, 3) === 0xffd8ff) return 'jpeg'
    if (bytes.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'png'
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8) === 'WEBP') return 'webp'
    if (['heic', 'heix', 'mif1'].includes(brand)) return 'heif'
    throw new Error('Expected a JPEG, PNG, WebP or HEIC photo')
  } finally {
    await file.close()
  }
}

async function photo(source, format, imagePath) {
  let image = sharp(source, { limitInputPixels: photoPixels })
  const info = await image.metadata()
  if (info.format !== format || info.pages > 1) throw new Error('Expected a single photo')
  if (format === 'heif') {
    // The bundled libvips can inspect HEVC stills but cannot decode them. Check
    // libheif's display dimensions before allocating RGBA, including HEIF rotation.
    if (info.compression !== 'hevc') throw new Error('Expected a HEIC photo')
    const images = await require('heic-decode').all({ buffer: await readFile(source) })
    try {
      const { width, height } = images[0]
      if (!(width > 0 && height > 0 && width * height <= photoPixels)) throw new Error('Invalid photo dimensions')
      const { data } = await images[0].decode()
      image = sharp(data, { raw: { width, height, channels: 4 } })
    } finally {
      images.dispose()
    }
  } else {
    image.autoOrient()
  }
  // Sharp drops EXIF, GPS, XMP and other source metadata by default.
  const { width, height } = await image.resize(fit(1600)).flatten({ background: 'white' })
    .jpeg({ quality: 85 }).toFile(imagePath)
  return { width, height }
}

// Pin the demuxer and disallow external references. Uploaded filenames, URLs
// and metadata never supply command options or filter expressions.
const input = ['-max_alloc', '134217728', '-max_pixels', '9437184', '-threads', '2', '-max_streams', '16',
  '-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0', '-use_absolute_path', '0']
const encode = ['-nostdin', '-hide_banner', '-v', 'error', '-xerror', '-n', '-filter_threads', '1', ...input]
const strip = ['-map_metadata', '-1', '-map_metadata:s', '-1', '-map_chapters', '-1']
const mp4 = ['-write_tmcd', '0', '-movflags', '+faststart', '-f', 'mp4']
const hdrTransfers = ['arib-std-b67', 'smpte2084']
const sdrTransfers = [undefined, 'unknown', 'bt709', 'smpte170m', 'smpte240m', 'iec61966-2-1',
  'gamma22', 'gamma28', 'bt2020-10', 'bt2020-12']
const toneMap = [
  'format=gbrpf32le',
  // Convert primaries AFTER mapping light levels. Desaturating highlights here
  // turned five of six saturated HLG bars nearly white in the hosted pilot.
  'tonemap=tonemap=hable:desat=0:peak=10',
  'zscale=t=bt709:m=bt709:p=bt709:r=limited:d=ordered', 'format=yuv420p',
]

async function run(binary, args, timeout, stage) {
  try {
    const { stdout } = await execute(binary, args, {
      timeout, killSignal: 'SIGKILL', maxBuffer: 128 * 1024,
      env: { DYLD_LIBRARY_PATH: env.DYLD_LIBRARY_PATH, LC_ALL: 'C' },
    })
    return stdout
  } catch (error) {
    throw new Error(stage + (error.killed ? ' timed out' : ' failed'), { cause: error })
  }
}

function rotation(stream) {
  return stream.side_data_list?.find(side => side.rotation != null)?.rotation ?? 0
}

async function probe(path) {
  const ffprobe = env.FFPROBE_PATH || require.resolve('@ffprobe-installer/linux-x64/ffprobe')
  const fields = 'codec_type,codec_name,codec_tag_string,profile,level,width,height,pix_fmt,sample_aspect_ratio,' +
    'color_range,color_primaries,color_transfer,color_space,bit_rate,avg_frame_rate,nb_frames,nb_read_packets,' +
    'duration,channels,sample_rate'
  const { streams, format } = JSON.parse(await run(ffprobe, [
    '-v', 'error', ...input, '-count_packets', '-show_entries',
    'format=duration:stream=' + fields + ':stream_side_data=rotation:stream_disposition=attached_pic',
    '-of', 'json', path,
  ], 12_000, 'Media inspection'))
  const video = streams.find(s => s.codec_type === 'video')
  const audio = streams.find(s => s.codec_type === 'audio')
  if (!['hevc', 'h264'].includes(video?.codec_name) || video.disposition?.attached_pic) {
    throw new Error('Expected HEVC or H.264 video')
  }
  if (!sdrTransfers.includes(video.color_transfer) && !hdrTransfers.includes(video.color_transfer)) {
    throw new Error('Expected SDR, HLG or PQ video')
  }
  const long = Math.max(video.width, video.height)
  const short = Math.min(video.width, video.height)
  if (!(short >= 2 && short <= 2160 && long <= 4096) || ![0, 90, -90, 180, -180].includes(rotation(video))) {
    throw new Error('Expected an HD or 4K video with standard rotation')
  }
  const duration = Number(format.duration)
  const length = Number(video.duration)
  if (!(duration > 0 && duration <= maxSeconds && length > 0 && length <= maxSeconds) || audio?.duration > maxSeconds) {
    throw new Error('Expected a clip up to 90 seconds')
  }
  const [frames, seconds] = String(video.avg_frame_rate).split('/').map(Number)
  const fps = frames / seconds
  const count = Math.max(Number(video.nb_frames ?? 0), Number(video.nb_read_packets))
  if (!(fps > 0 && fps <= maxFps && count > 0 && count <= Math.ceil(length * maxFps))) {
    throw new Error('Expected a video up to 60 frames per second')
  }
  if (audio && !(audio.channels > 0 && audio.channels <= 8 && audio.sample_rate <= 192000 && audio.nb_read_packets > 0)) {
    throw new Error('Invalid audio track')
  }
  return { video, audio, duration, fps, long, short }
}

function canRemux({ video, audio, fps, long, short }) {
  // Different FFprobe builds return either numeric or named codec profiles.
  return video.codec_name === 'h264' && video.codec_tag_string === 'avc1' &&
    ['Constrained Baseline', 'Baseline', 'Main', 'High', '66', '578', '77', '100'].includes(video.profile) &&
    video.level <= 41 && video.pix_fmt === 'yuv420p' && video.color_range === 'tv' &&
    [video.color_space, video.color_primaries, video.color_transfer].every(value => value === 'bt709') &&
    (!video.sample_aspect_ratio || video.sample_aspect_ratio === '1:1') && !rotation(video) &&
    long <= webLong && short <= webShort && fps <= 30 && video.bit_rate <= 4_000_000 &&
    (!audio || (audio.codec_name === 'aac' && ['LC', '1'].includes(audio.profile) &&
      audio.channels <= 2 && audio.sample_rate <= 48000 && audio.bit_rate <= 192000))
}

function transcode(video) {
  // Scale the encoded frame first, especially for 4K 10-bit recordings.
  const landscape = video.width >= video.height
  const width = Math.min(video.width, landscape ? webLong : webShort)
  const height = Math.min(video.height, landscape ? webShort : webLong)
  const box = 'scale=' + width + ':' + height + ':force_original_aspect_ratio=decrease:force_divisible_by=2'
  const filters = []
  if (hdrTransfers.includes(video.color_transfer)) {
    let linear = 'zscale=t=linear:npl=100'
    if (!video.color_primaries || video.color_primaries === 'unknown') linear += ':pin=bt2020'
    if (!video.color_space || video.color_space === 'unknown') linear += ':min=bt2020nc'
    filters.push(box + ':flags=fast_bilinear', 'format=yuv420p10le', linear, ...toneMap)
  } else {
    filters.push(box + ':out_color_matrix=bt709:out_range=tv')
  }
  const angle = rotation(video)
  if (angle === -90) filters.push('transpose=clock')
  if (angle === 90) filters.push('transpose=cclock')
  if (Math.abs(angle) === 180) filters.push('hflip', 'vflip')
  return ['-vf', filters.join(','), '-c:v', 'libx264', '-threads:v', '2', '-preset', 'veryfast',
    '-crf', '22', '-maxrate', '4M', '-bufsize', '8M', '-g', '60', '-r', '30', '-fps_mode', 'cfr',
    '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-color_range', 'tv', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
    '-c:a', 'aac', '-threads:a', '1', '-b:a', '128k', '-ac', '2', '-ar', '48000']
}

async function clip(source, dir, imagePath) {
  const src = await probe(source)
  const ffmpeg = env.FFMPEG_PATH || require.resolve('@defrex/ffmpeg-linux-x64/ffmpeg')
  const videoPath = join(dir, 'video.mp4')
  const silentPath = src.audio ? join(dir, 'silent.mp4') : videoPath
  // Drop embedded SEI (including user data) on stream copy as well as container tags.
  const copy = canRemux(src)
  const codecs = copy ? ['-c', 'copy', '-bsf:v', 'filter_units=remove_types=6'] : transcode(src.video)
  await run(ffmpeg, [...encode, '-noautorotate', '-display_rotation', '0', '-i', source,
    '-map', '0:v:0', '-map', '0:a:0?', ...strip, '-t', String(src.duration), ...codecs, ...mp4, videoPath],
    540_000, 'Video conversion')
  const { video, audio, duration, long, short } = await probe(videoPath)
  if (video.codec_name !== 'h264' || video.pix_fmt !== 'yuv420p' || rotation(video) !== 0 ||
      long > webLong || short > webShort || video.color_transfer !== 'bt709' ||
      Math.abs(duration - src.duration) > Math.max(0.15, 1 / src.fps) ||
      (src.audio && audio?.codec_name !== 'aac')) {
    throw new Error('Output video failed verification')
  }
  // The normal conversion already decoded every frame with -xerror. A remux
  // skips decoding, so check it through the end before accepting it.
  if (copy) {
    await run(ffmpeg, [...encode, '-i', videoPath, '-threads:v', '1', '-c:v', 'rawvideo',
      '-c:a', 'pcm_s16le', '-f', 'null', '-'], 90_000, 'Video verification')
  }
  if (audio) {
    await run(ffmpeg, [...encode, '-i', videoPath, '-map', '0:v:0', '-an', ...strip,
      '-c:v', 'copy', ...mp4, silentPath], 30_000, 'Silent video conversion')
    const silent = await probe(silentPath)
    if (silent.audio || silent.video.nb_read_packets !== video.nb_read_packets) {
      throw new Error('Silent video failed verification')
    }
  }
  // Extract after rotation and tone mapping so the fallback poster matches playback.
  const seek = Number(video.duration) > 0.5 && Number(video.nb_read_packets) > 1 ? '0.40' : '0'
  await run(ffmpeg, [...encode, '-ss', seek, '-i', videoPath, '-map', '0:v:0', '-an', ...strip,
    '-vf', 'scale=in_color_matrix=bt709:out_color_matrix=bt601:in_range=tv:out_range=pc,format=yuvj420p',
    '-frames:v', '1', '-threads:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-flags:v', '+bitexact',
    '-fflags', '+bitexact', '-f', 'image2pipe', imagePath], 15_000, 'Poster extraction')
  const { width, height } = await sharp(imagePath).metadata()
  if (width !== video.width || height !== video.height) throw new Error('Poster size mismatch')
  return { videoPath, silentPath, width, height, durationSeconds: duration, audio: Boolean(audio) }
}

// The caller supplies a fresh private directory and removes it in a finally block.
export async function convert(inputPath, kind, outputDir) {
  if (kind !== 'image' && kind !== 'video') throw new TypeError('Unknown media kind')
  const source = resolve(inputPath)
  const dir = resolve(outputDir)
  const format = await inspectHeader(source, kind)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const imagePath = join(dir, kind === 'image' ? 'image.jpg' : 'poster.jpg')
  const thumbPath = join(dir, 'thumb.jpg')
  const result = kind === 'image' ? await photo(source, format, imagePath) : await clip(source, dir, imagePath)
  await sharp(imagePath).resize(fit(360)).jpeg({ quality: 78 }).toFile(thumbPath)
  return { imagePath, thumbPath, ...result }
}
