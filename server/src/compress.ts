import { mkdtemp, writeFile, readFile, rm, stat } from 'fs/promises';
import { dirname } from 'path';
import { tmpdir } from 'os';
import { join } from 'path';
import { spawn } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';

export interface CompressedFile {
  buffer: Buffer;
  mime: string;
  name: string;
}

function replaceExt(name: string, ext: string): string {
  const base = (name || 'file').replace(/\.[^./\\]+$/, '');
  return `${base || 'file'}.${ext}`;
}

function extForMime(mime: string, fallbackName: string): string {
  const map: Record<string, string> = {
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogv', 'video/quicktime': 'mov',
    'video/x-msvideo': 'avi', 'video/x-matroska': 'mkv', 'video/3gpp': '3gp', 'video/mp2t': 'ts',
    'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg',
    'audio/aac': 'aac', 'audio/x-m4a': 'm4a', 'audio/mp4': 'm4a', 'audio/flac': 'flac',
    'audio/webm': 'weba',
  };
  const fromName = /\.[a-z0-9]{2,5}$/i.exec(fallbackName || '');
  return map[mime] || (fromName ? fromName[0].slice(1).toLowerCase() : 'bin');
}

async function runFfmpeg(args: string[], onProgress?: (ratio: number) => void): Promise<void> {
  if (!ffmpegPath) throw new Error('ffmpeg is not available');
  await new Promise<void>((resolve, reject) => {
    const base = ['-hide_banner', '-y'];
    if (onProgress) base.push('-nostats', '-progress', 'pipe:1', '-loglevel', 'info');
    else base.push('-loglevel', 'error');
    const proc = spawn(ffmpegPath as string, [...base, ...args], {
      stdio: ['ignore', onProgress ? 'pipe' : 'ignore', 'pipe'],
    });
    let stderr = '';
    let durationSec = 0;
    if (proc.stderr) {
      proc.stderr.on('data', (d: Buffer) => {
        stderr += d.toString();
        if (stderr.length > 4000) stderr = stderr.slice(-4000);
        if (onProgress && !durationSec) {
          const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
          if (m) durationSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]);
        }
      });
    }
    if (onProgress && proc.stdout) {
      let outBuf = '';
      let lastAt = 0;
      proc.stdout.on('data', (d: Buffer) => {
        outBuf += d.toString();
        const lines = outBuf.split('\n');
        outBuf = lines.pop() || '';
        for (const line of lines) {
          const m = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
          if (m && durationSec > 0) {
            const ratio = Math.min(1, Math.max(0, Number(m[1]) / 1e6 / durationSec));
            const now = Date.now();
            if (now - lastAt > 250) {
              lastAt = now;
              try {
                onProgress(ratio);
              } catch {
                // ignore progress errors
              }
            }
          }
        }
      });
    }
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('ffmpeg timed out'));
    }, 10 * 60 * 1000);
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-300)}`));
    });
  });
}

async function compressWithFfmpeg(
  input: Buffer,
  inputExt: string,
  outputExt: string,
  args: string[],
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'echoza-compress-'));
  try {
    const inPath = join(dir, `in.${inputExt}`);
    const outPath = join(dir, `out.${outputExt}`);
    await writeFile(inPath, input);
    await runFfmpeg(['-i', inPath, ...args, outPath]);
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function compressVideo(input: Buffer, mime: string, name: string): Promise<CompressedFile | null> {
  const out = await compressWithFfmpeg(input, extForMime(mime, name), 'mp4', [
    '-map', '0:v:0', '-map', '0:a?', '-sn', '-dn',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '24',
    '-vf', "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', '-map_metadata', '-1',
  ]);
  if (!out.length || out.length >= input.length) return null;
  return { buffer: out, mime: 'video/mp4', name: replaceExt(name, 'mp4') };
}

async function compressAudio(input: Buffer, mime: string, name: string): Promise<CompressedFile | null> {
  const out = await compressWithFfmpeg(input, extForMime(mime, name), 'm4a', [
    '-vn', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', '-map_metadata', '-1',
  ]);
  if (!out.length || out.length >= input.length) return null;
  return { buffer: out, mime: 'audio/mp4', name: replaceExt(name, 'm4a') };
}

async function compressImage(input: Buffer, mime: string, name: string): Promise<CompressedFile | null> {
  if (mime === 'image/svg+xml') return null;
  const animated = mime === 'image/gif';
  let pipeline = sharp(input, { animated, failOn: 'none' }).rotate().resize({
    width: 2000,
    height: 2000,
    fit: 'inside',
    withoutEnlargement: true,
  });
  let outMime = mime;
  let outExt = extForMime(mime, name);
  switch (mime) {
    case 'image/jpeg':
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
      outExt = 'jpg';
      break;
    case 'image/png':
      pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: false });
      outExt = 'png';
      break;
    case 'image/webp':
      pipeline = pipeline.webp({ quality: 80, effort: 5 });
      outExt = 'webp';
      break;
    case 'image/avif':
      pipeline = pipeline.avif({ quality: 50, effort: 4 });
      outExt = 'avif';
      break;
    case 'image/gif':
      pipeline = pipeline.gif({ effort: 7 });
      outExt = 'gif';
      break;
    case 'image/bmp':
      pipeline = pipeline.jpeg({ quality: 85, mozjpeg: true });
      outMime = 'image/jpeg';
      outExt = 'jpg';
      break;
    default:
      return null;
  }
  const out = await pipeline.toBuffer();
  if (!out.length || out.length >= input.length) return null;
  return { buffer: out, mime: outMime, name: replaceExt(name, outExt) };
}

// Compresses a file before it goes to R2. Returns the original file when compression
// is not possible or does not make it smaller.
export async function compressForR2(
  buffer: Buffer,
  mime: string,
  name: string,
): Promise<CompressedFile> {
  const original: CompressedFile = { buffer, mime, name };
  const lowerMime = (mime || '').toLowerCase();
  try {
    let result: CompressedFile | null = null;
    if (lowerMime.startsWith('video/')) {
      result = await compressVideo(buffer, lowerMime, name);
    } else if (lowerMime.startsWith('audio/')) {
      result = await compressAudio(buffer, lowerMime, name);
    } else if (lowerMime.startsWith('image/')) {
      result = await compressImage(buffer, lowerMime, name);
    }
    if (result) {
      const saved = Math.round((1 - result.buffer.length / buffer.length) * 100);
      console.log(`[compress] ${name}: ${buffer.length} -> ${result.buffer.length} bytes (-${saved}%)`);
      return result;
    }
  } catch (err: any) {
    console.warn(`[compress] ${name}: skipped (${err?.message || err})`);
  }
  return original;
}

export interface CompressedFileOnDisk {
  path: string;
  size: number;
  mime: string;
  name: string;
}

// File-based version for streamed uploads: keeps large files off the Node heap.
export async function compressForR2File(
  inputPath: string,
  inputSize: number,
  mime: string,
  name: string,
  onProgress?: (percent: number) => void,
): Promise<CompressedFileOnDisk> {
  const original: CompressedFileOnDisk = { path: inputPath, size: inputSize, mime, name };
  const lowerMime = (mime || '').toLowerCase();
  const outDir = dirname(inputPath);
  try {
    let outPath: string | null = null;
    let outMime = lowerMime;
    let outName = name;
    if (lowerMime.startsWith('video/') || lowerMime.startsWith('audio/')) {
      const isVideo = lowerMime.startsWith('video/');
      const outExt = isVideo ? 'mp4' : 'm4a';
      const candidate = join(outDir, `compressed.${outExt}`);
      const args = isVideo
        ? [
            '-map', '0:v:0', '-map', '0:a?', '-sn', '-dn',
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '24',
            '-vf', "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
            '-c:a', 'aac', '-b:a', '128k',
            '-movflags', '+faststart', '-map_metadata', '-1',
          ]
        : ['-vn', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-map_metadata', '-1'];
      const report = onProgress
        ? (ratio: number) => {
            try {
              onProgress(Math.min(99, Math.round(ratio * 100)));
            } catch {
              // ignore progress errors
            }
          }
        : undefined;
      await runFfmpeg(['-i', inputPath, ...args, candidate], report);
      outPath = candidate;
      outMime = isVideo ? 'video/mp4' : 'audio/mp4';
      outName = replaceExt(name, outExt);
    } else if (lowerMime.startsWith('image/') && lowerMime !== 'image/svg+xml') {
      try {
        onProgress?.(10);
      } catch {
        // ignore
      }
      const candidate = join(outDir, 'compressed.img');
      const animated = lowerMime === 'image/gif';
      let pipeline = sharp(inputPath, { animated, failOn: 'none' }).rotate().resize({
        width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true,
      });
      let outExt = extForMime(lowerMime, name);
      switch (lowerMime) {
        case 'image/jpeg': pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true }); outExt = 'jpg'; break;
        case 'image/png': pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }); outExt = 'png'; break;
        case 'image/webp': pipeline = pipeline.webp({ quality: 80, effort: 5 }); outExt = 'webp'; break;
        case 'image/avif': pipeline = pipeline.avif({ quality: 50, effort: 4 }); outExt = 'avif'; break;
        case 'image/gif': pipeline = pipeline.gif({ effort: 7 }); outExt = 'gif'; break;
        case 'image/bmp': pipeline = pipeline.jpeg({ quality: 85, mozjpeg: true }); outMime = 'image/jpeg'; outExt = 'jpg'; break;
        default: pipeline = null as any;
      }
      if (pipeline) {
        try {
          onProgress?.(30);
        } catch {
          // ignore
        }
        await pipeline.toFile(candidate);
        try {
          onProgress?.(99);
        } catch {
          // ignore
        }
        outPath = candidate;
        outName = replaceExt(name, outExt);
      }
    }
    if (outPath) {
      const st = await stat(outPath);
      if (st.size > 0 && st.size < inputSize) {
        const saved = Math.round((1 - st.size / inputSize) * 100);
        console.log(`[compress] ${name}: ${inputSize} -> ${st.size} bytes (-${saved}%)`);
        return { path: outPath, size: st.size, mime: outMime, name: outName };
      }
      await rm(outPath, { force: true }).catch(() => {});
    }
  } catch (err: any) {
    console.warn(`[compress] ${name}: skipped (${err?.message || err})`);
  }
  return original;
}
