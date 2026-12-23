# AutoCompressor for Vencord

Attach a video, audio file or image in Discord Desktop. If a supported file is larger than 10,000,000 bytes, AutoCompressor tries to make a smaller copy on your computer before Discord checks the attachment size. Review the attachment and send it as usual.

## Using it

1. Enable **AutoCompressor** under **User Settings → Vencord → Plugins**. Restart Discord if prompted.
2. Attach a file as usual. Stay in the same chat while the compression notification is visible.
3. Check the filename and size in the notification. A 33 MB clip named `demo.mov` becomes `demo-compressed.mp4`. The original stays on disk.
4. If Discord shows its size prompt immediately, dismiss it and use the **Compress and attach** upload icon in the main chat bar. This opens a file picker and compresses before calling the attachment prompt.

The automatic hook depends on Discord's internal upload prompt. Some upload paths may skip it. The plugin leaves Discord's normal limits and permissions in place.

## Install on Windows

Use a [Vencord source installation](https://docs.vencord.dev/installing/) with Git, Node.js and the pnpm version specified by your Vencord checkout. FFmpeg with libx264 and AAC support and FFprobe must be on PATH for video and audio. If missing, run `winget install --id Gyan.FFmpeg --exact` and reopen PowerShell. Check both commands with `ffmpeg -version` and `ffprobe -version`.

For an existing source installation in Documents, paste this block into PowerShell. Adjust the first path if needed.

```powershell
& {
    $ErrorActionPreference = "Stop"
    $vencordDir = Join-Path $env:USERPROFILE "Documents\Vencord"
    $pluginDir = Join-Path $vencordDir "src\userplugins\autoCompressor.desktop"
    Set-Location -LiteralPath $vencordDir
    if (!(Test-Path -LiteralPath "src\webpack")) { throw "Check the Vencord source path." }
    if (!(Test-Path -LiteralPath $pluginDir)) {
        git clone https://github.com/niceguys72/discord-auto-compressor.git $pluginDir
        if ($LASTEXITCODE) { throw "Clone failed." }
    }
    if (!(Test-Path -LiteralPath (Join-Path $pluginDir ".git"))) { throw "Check the plugin folder." }
    git -C $pluginDir pull --ff-only
    if ($LASTEXITCODE) { throw "Plugin update failed." }
    pnpm install --frozen-lockfile
    if ($LASTEXITCODE) { throw "Dependency installation failed." }
    pnpm build
    if ($LASTEXITCODE) { throw "Build failed." }
    pnpm inject
}
```

Select your Discord installation and patch it. Fully quit Discord from the system tray, then reopen it to load the native helper. Enable the plugin as described above.

## Update or repair

If a Discord or Vencord update removed the plugin, rerun the same block. It reuses the existing checkout and pulls the latest plugin code. Keep the folder name `autoCompressor.desktop`. If the custom build is already patched, a rebuild and full Discord restart usually suffice.

## Limits and formats

- The target is 9.5 MB per file. The plugin checks actual bytes and retries oversized video or audio up to twice. Output must be below 10 MB. The input cap is 256 MiB per supported file.
- Common MP4, MOV, MKV, WebM, AVI and GIF inputs become H.264 MP4 with AAC when audio is present. GIFs become videos. Only the first video and audio tracks are kept. Longer clips may have lower resolution, frame rate and sound quality.
- Audio such as WAV, MP3, Ogg and FLAC becomes AAC in M4A. PNG, JPEG, BMP and WebP images become WebP. Animated PNG and WebP may lose animation.
- Files within the limit and unrecognized types pass through unchanged. A failed conversion cancels that batch. Try a shorter clip, a different format or fewer files. Discord may also enforce a combined upload limit.
- Conversion runs locally. Video and audio use temporary files that the plugin removes after processing. Large files can use substantial RAM and CPU. No external compression service or API key is required.
