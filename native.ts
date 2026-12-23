import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { encodingPlan, LIMIT, MAX_INPUT, TARGET } from "./media";

const run = promisify(execFile);
const options = { windowsHide: true, timeout: 300_000, maxBuffer: 256 * 1024 };
const input = [
    "-v", "error", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,matroska,webm,avi,gif,mp3,wav,flac,ogg,aac",
    "-threads", "4", "-i", "input"
];

interface Probe {
    format: { duration?: string; };
    streams: { codec_type: string; disposition?: { attached_pic?: number; }; }[];
}

let busy = false;

// The renderer can only supply bytes. Paths, executables and codec options stay here.
export async function compress(_event: Electron.IpcMainInvokeEvent, data: Uint8Array) {
    if (!(data instanceof Uint8Array) || data.length <= LIMIT || data.length > MAX_INPUT)
        throw new Error("Invalid input size");
    if (busy) throw new Error("Already compressing");
    busy = true;
    let cwd: string | undefined;
    try {
        cwd = await mkdtemp(join(tmpdir(), "auto-compressor-"));
        await writeFile(join(cwd, "input"), data, { flag: "wx" });
        const { stdout } = await run("ffprobe", [
            "-show_entries", "format=duration:stream=codec_type:stream_disposition=attached_pic",
            "-of", "json", ...input
        ], { ...options, cwd, timeout: 30_000 });
        const probe: Probe = JSON.parse(stdout);
        const video = probe.streams.some(s => s.codec_type === "video" && !s.disposition?.attached_pic);
        const audio = probe.streams.some(s => s.codec_type === "audio");
        if (!video && !audio) throw new Error("No media streams");
        const seconds = Number(probe.format.duration);
        const output = video ? "compressed.mp4" : "compressed.m4a";
        const path = join(cwd, output);
        let factor = 0.97;
        for (let attempt = 0; attempt < 3; attempt++) {
            const { videoRate, audioRate, edge } = encodingPlan(seconds, video, audio, factor);
            const args = ["-nostdin", "-y", ...input, "-map_metadata", "-1", "-map_chapters", "-1"];
            if (video) {
                const scale = `scale=w='min(iw,${edge})':h='min(ih,${edge})':force_original_aspect_ratio=decrease:force_divisible_by=2`;
                args.push("-map", "0:V:0", "-vf", scale, "-fpsmax", videoRate < 300 ? "20" : "30",
                    "-c:v", "libx264", "-preset", "veryfast", "-threads", "4", "-pix_fmt", "yuv420p",
                    "-b:v", videoRate + "k", "-maxrate", videoRate + "k", "-bufsize", 2 * videoRate + "k");
            }
            if (audio) args.push("-map", "0:a:0", "-c:a", "aac", "-ac", audioRate < 64 ? "1" : "2", "-b:a", audioRate + "k");
            await run("ffmpeg", [...args, "-movflags", "+faststart", output], { ...options, cwd });
            const { size } = await stat(path);
            if (size > 0 && size < LIMIT)
                return { bytes: new Uint8Array(await readFile(path)), video };
            factor *= Math.min(0.85, TARGET / size);
        }
        throw new Error("Unable to fit media");
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
            throw new Error("Install FFmpeg and FFprobe on PATH and restart Discord.");
        throw new Error("Could not fit this file. Try a shorter clip or another format.");
    } finally {
        busy = false;
        if (cwd) await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
    }
}
