import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, statfs, truncate, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { arch, env, platform } from 'node:process'
import test from 'node:test'
import sharp from 'sharp'
import { convert } from '../server/media-convert.js'

const marker = 'private-fixture-comment'
const require = createRequire(import.meta.url)
const native = platform === 'linux' && arch === 'x64'
const ffmpeg = env.FFMPEG_PATH || (native && require.resolve('@defrex/ffmpeg-linux-x64/ffmpeg'))
const ffprobe = env.FFPROBE_PATH || (native && require.resolve('@ffprobe-installer/linux-x64/ffprobe'))
const videoTest = ffmpeg && ffprobe ? test : test.skip
const free = async () => {
  const { bavail, bsize } = await statfs(tmpdir())
  return bavail * bsize
}

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'media-convert-'))
  t.after(async () => {
    const before = await free()
    await rm(dir, { force: true, recursive: true })
    t.diagnostic('Removed generated fixtures. Free byte change ' + ((await free()) - before))
  })
  return dir
}

const photo = (width, height) => sharp({ create: { width, height, channels: 3, background: '#eb5072' } })
async function checkJpeg(file, width, height) {
  const info = await sharp(file).metadata()
  assert.deepEqual([info.format, info.width, info.height], ['jpeg', width, height])
  assert.ok(!info.exif && !info.xmp && !info.iptc && !info.orientation)
  assert.ok(!(await readFile(file)).includes(marker))
}

test('sniff photos, apply EXIF before resizing and remove tags from both JPEGs', async t => {
  const dir = await scratch(t)
  const source = join(dir, 'upload.mov')
  for (const format of ['jpeg', 'webp', 'png']) {
    const large = format === 'jpeg'
    const bytes = await photo(large ? 2000 : 200, large ? 1500 : 150)
      .withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Artist: marker } })[format]().toBuffer()
    assert.ok(bytes.includes(marker))
    await writeFile(source, bytes)
    const out = await convert(source, 'image', join(dir, format))
    assert.deepEqual([out.width, out.height], large ? [1200, 1600] : [150, 200])
    await checkJpeg(out.imagePath, out.width, out.height)
    await checkJpeg(out.thumbPath, large ? 270 : 150, large ? 360 : 200)
    await assert.rejects(convert(source, 'video', dir), /MOV or MP4/)
  }
})

test('HEIC display rotation is applied exactly once', { skip: platform !== 'darwin' }, async t => {
  const dir = await scratch(t)
  const source = join(dir, 'upload.heic')
  const jpeg = join(dir, 'fixture.jpg')
  await photo(480, 320).withMetadata({ orientation: 6 }).jpeg().toFile(jpeg)
  execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', jpeg, '--out', source])
  const out = await convert(source, 'image', dir)
  await checkJpeg(out.imagePath, 320, 480)
  await checkJpeg(out.thumbPath, 240, 360)
})

test('reject unknown kinds, disguised files, truncated photos and excessive byte counts', async t => {
  const dir = await scratch(t)
  const source = join(dir, 'bad.jpg')
  await writeFile(source, '#EXTM3U\nhttps://example.invalid/clip.mp4')
  for (const kind of ['image', 'video', 'other']) await assert.rejects(convert(source, kind, dir))
  await writeFile(source, (await photo(96, 96).jpeg().toBuffer()).subarray(0, 128))
  await assert.rejects(convert(source, 'image', dir))
  const huge = await photo(96, 96).jpeg().toBuffer()
  const dimensions = huge.indexOf(Buffer.from([0xff, 0xc0])) + 5
  huge.writeUInt16BE(9000, dimensions)
  huge.writeUInt16BE(8000, dimensions + 2)
  await writeFile(source, huge)
  await assert.rejects(convert(source, 'image', dir), /pixel limit/i)
  for (const [kind, bytes] of [['image', 30_000_001], ['video', 250_000_001]]) {
    await truncate(source, bytes)
    await assert.rejects(convert(source, kind, dir), /size/)
  }
})

function run(args, input) {
  return execFileSync(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-xerror',
    '-threads', '1', '-filter_threads', '1', ...args], { input, maxBuffer: 16 * 1024 * 1024 })
}
const inspect = file => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', file])).streams
const pixels = file => run(['-i', file, '-frames:v', '1', '-threads:v', '1',
  '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', '-f', 'image2pipe', '-'])
const bands = [[1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]]

// A repeated generated PNG works with the small macOS FFmpeg build, which has no testsrc2.
async function fixture(dir, { width = 384, height = 216, hdr, rotate = false, audio = false, fps = 30, count = 6 } = {}) {
  const raw = join(dir, 'raw.mp4')
  const source = join(dir, 'upload')
  const row = Buffer.from(Array.from({ length: width }, (_, x) =>
    bands[Math.floor(x * bands.length / width)].map(v => v * 255)).flat())
  const png = await sharp(Buffer.concat(Array(height).fill(row)), { raw: { width, height, channels: 3 } }).png().toBuffer()
  // Set the bitstream tags explicitly. Some builds ignore container-only color options.
  const transfer = hdr === 'arib-std-b67' ? 18 : 16
  const codec = hdr
    ? ['-c:v', 'libx265', '-x265-params', 'pools=1:frame-threads=1:log-level=error:colorprim=9:colormatrix=9:transfer=' + transfer,
      '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-colorspace', 'bt2020nc', '-color_trc', hdr]
    : ['-c:v', 'libx264', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
      '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
  run(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    ...(audio ? ['-f', 'lavfi', '-i', 'sine=duration=' + count / fps, '-c:a', 'aac'] : []),
    ...codec, '-threads:v', '1', '-preset', 'ultrafast', raw], Buffer.concat(Array(count).fill(png)))
  run([...(rotate ? ['-display_rotation', '-90'] : []), '-i', raw, '-c', 'copy',
    '-metadata', 'title=' + marker, '-metadata:s:v:0', 'handler_name=' + marker, '-f', 'mov', source])
  assert.ok((await readFile(source)).includes(marker))
  assert.equal(inspect(source)[0].color_transfer, hdr || 'bt709')
  return source
}

async function checkVideo(out, width, height, audio) {
  assert.deepEqual([out.width, out.height, out.audio], [width, height, audio])
  assert.equal(out.silentPath === out.videoPath, !audio)
  assert.ok(out.durationSeconds > 0 && out.durationSeconds <= 90)
  for (const path of new Set([out.videoPath, out.silentPath])) {
    const bytes = await readFile(path)
    assert.ok(bytes.indexOf('moov') > 0 && bytes.indexOf('moov') < bytes.indexOf('mdat'))
    assert.ok(!bytes.includes(marker))
    const streams = inspect(path)
    assert.deepEqual(streams.map(s => s.codec_name), audio && path === out.videoPath ? ['h264', 'aac'] : ['h264'])
    const [v] = streams
    assert.deepEqual([v.width, v.height, v.pix_fmt, v.color_primaries, v.color_transfer, v.color_space],
      [width, height, 'yuv420p', 'bt709', 'bt709', 'bt709'])
    const [frames, seconds] = v.avg_frame_rate.split('/').map(Number)
    assert.ok(frames / seconds <= 30)
    assert.ok(!v.side_data_list?.some(side => side.rotation))
    run(['-i', path, '-threads:v', '1', '-c:v', 'rawvideo', '-c:a', 'pcm_s16le', '-f', 'null', '-'])
  }
  if (audio) {
    const wav = run(['-i', out.videoPath, '-vn', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', '-'])
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 128, Math.floor((wav.length - 128) / 2))
    assert.ok(samples.some(sample => Math.abs(sample) > 500))
  }
  await checkJpeg(out.imagePath, width, height)
  const scale = Math.min(1, 360 / Math.max(width, height))
  await checkJpeg(out.thumbPath, Math.round(width * scale), Math.round(height * scale))
}

videoTest('short rotated SDR clip stays small and silent, with a frame-zero poster', async t => {
  const dir = await scratch(t)
  const source = await fixture(dir, { rotate: true, count: 1 })
  await checkVideo(await convert(source, 'video', dir), 216, 384, false)
})

videoTest('fit 60 fps landscape video into the web playback bounds', async t => {
  const dir = await scratch(t)
  const source = await fixture(dir, { width: 1440, height: 900, fps: 60 })
  await checkVideo(await convert(source, 'video', dir), 1152, 720, false)
})

videoTest('an unsupported codec inside a real MOV is rejected before conversion', async t => {
  const dir = await scratch(t)
  const source = join(dir, 'upload')
  run(['-f', 'lavfi', '-i', 'nullsrc=s=96x64:d=0.2', '-c:v', 'mjpeg', '-threads:v', '1', '-f', 'mov', source])
  await assert.rejects(convert(source, 'video', dir), /HEVC or H.264/)
})

videoTest('compatible H.264 and AAC are remuxed without a lossy video pass', async t => {
  const dir = await scratch(t)
  const source = await fixture(dir, { audio: true })
  const out = await convert(source, 'video', dir)
  await checkVideo(out, 384, 216, true)
  const bitstream = file => run(['-i', file, '-an', '-c:v', 'copy',
    '-bsf:v', 'filter_units=remove_types=6,h264_mp4toannexb', '-f', 'h264', '-'])
  assert.ok(bitstream(source).equals(bitstream(out.videoPath)))
})

for (const hdr of ['arib-std-b67', 'smpte2084']) {
  videoTest(hdr + ' HEVC produces rotated SDR, AAC, a silent loop and matching JPEGs', async t => {
    const dir = await scratch(t)
    const source = await fixture(dir, { hdr, rotate: true, audio: true, count: 18 })
    const out = await convert(source, 'video', dir)
    await checkVideo(out, 216, 384, true)
    if (hdr !== 'arib-std-b67') return
    for (const path of [out.videoPath, out.silentPath, out.imagePath, out.thumbPath]) {
      const frame = pixels(path)
      const [{ width, height }] = inspect(path)
      bands.forEach((expected, i) => {
        const y = Math.floor((i + 0.5) * height / bands.length)
        const offset = (y * width + Math.floor(width / 2)) * 3
        const rgb = [...frame.subarray(offset, offset + 3)]
        assert.ok(expected.every((high, c) => high ? rgb[c] > 155 : rgb[c] < 110), 'Band ' + i + ' RGB ' + rgb)
      })
    }
  })
}

videoTest('reject excessive duration, frame rate and dimensions from the actual video', async t => {
  for (const [opts, error] of [[{ fps: '1/46', count: 2 }, /90 seconds/], [{ fps: 120 }, /60 frames/],
    [{ width: 4200, height: 64 }, /4K/]]) {
    const dir = await scratch(t)
    const source = await fixture(dir, opts)
    await assert.rejects(convert(source, 'video', dir), error)
  }
})
