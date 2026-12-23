export const LIMIT = 10_000_000;
export const TARGET = 9_500_000;
export const MAX_INPUT = 256 * 1024 * 1024;

export function mediaKind(file: File) {
    if (file.size <= LIMIT) return;
    if (/\.(mp4|mov|m4v|webm|mkv|avi|gif)$/i.test(file.name) || /^video\//.test(file.type) || file.type === "image/gif") return "video";
    if (/\.(mp3|wav|flac|m4a|ogg|opus|aac)$/i.test(file.name) || /^audio\//.test(file.type)) return "audio";
    if (/\.(png|jpe?g|bmp|webp)$/i.test(file.name) || /^image\/(png|jpeg|bmp|webp)$/.test(file.type)) return "image";
}

export function encodingPlan(seconds: number, video: boolean, audio: boolean, factor: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("Missing media duration");
    const budget = Math.floor(TARGET * 8 * factor / seconds / 1000);
    const audioRate = !audio ? 0 : video ? (budget >= 500 ? 96 : 48) : Math.min(192, budget);
    const videoRate = video ? Math.min(20000, budget - audioRate) : 0;
    if (video ? videoRate < 60 : audioRate < 24) throw new Error("Clip too long");
    const edge = videoRate >= 4000 ? 1920 : videoRate >= 1600 ? 1280 : videoRate >= 700 ? 960 : videoRate >= 300 ? 640 : 426;
    return { audioRate, videoRate, edge };
}
