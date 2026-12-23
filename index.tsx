import { ChatBarButton } from "@api/ChatButtons";
import { UploadIcon } from "@components/Icons";
import definePlugin, { PluginNative } from "@utils/types";
import { DraftType, SelectedChannelStore, showToast, UploadHandler } from "@webpack/common";

import { LIMIT, MAX_INPUT, mediaKind, TARGET } from "./media";

const Native = VencordNative.pluginHelpers.AutoCompressor as PluginNative<typeof import("./native")>;
let busy = false;

async function shrinkImage(file: File) {
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image encoding unavailable.");
        let scale = Math.min(1, 8192 / Math.max(image.width, image.height));
        for (let pass = 0; pass < 6; pass++, scale *= 0.75) {
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            for (const quality of [0.92, 0.8, 0.65]) {
                const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
                if (blob?.type === "image/webp" && blob.size > 0 && blob.size <= TARGET) return blob;
            }
        }
        throw new Error("Unable to fit this image under 10 MB.");
    } finally {
        image.close();
        canvas.width = canvas.height = 0;
    }
}

async function shrink(file: File) {
    const kind = mediaKind(file);
    if (!kind) return file;
    if (file.size > MAX_INPUT) throw new Error("Files over 256 MiB need to be trimmed first.");
    showToast({ text: `Compressing ${file.name} locally…` });
    let blob: Blob;
    let extension: string;
    if (kind === "image") {
        blob = await shrinkImage(file);
        extension = "webp";
    } else {
        if (!Native?.compress) throw new Error("Restart Discord after rebuilding Vencord.");
        const result = await Native.compress(new Uint8Array(await file.arrayBuffer()));
        blob = new Blob([result.bytes], { type: result.video ? "video/mp4" : "audio/mp4" });
        extension = result.video ? "mp4" : "m4a";
    }
    if (!blob.size || blob.size >= LIMIT) throw new Error("Result exceeds the upload limit.");
    const name = file.name.replace(/\.[^.]+$/, "") + "-compressed." + extension;
    showToast({ text: `${name} • ${(blob.size / 1e6).toFixed(2)} MB`, variant: "success" });
    return new File([blob], name, { type: blob.type });
}

async function prepare(files: File[] | FileList) {
    if (busy) {
        showToast({ text: "Compression in progress. Attach these files again when it finishes.", variant: "critical" });
        return;
    }
    busy = true;
    const channel = SelectedChannelStore.getChannelId();
    try {
        const output: File[] = [];
        for (const file of Array.from(files)) {
            output.push(await shrink(file));
            if (channel !== SelectedChannelStore.getChannelId())
                throw new Error("Channel changed. Attach the files again in the intended channel.");
        }
        return output;
    } catch (error) {
        const message = error instanceof Error ? error.message : "Could not compress media.";
        showToast({ text: "Upload cancelled. " + message, variant: "critical" });
    } finally {
        busy = false;
    }
}

export default definePlugin({
    name: "AutoCompressor",
    description: "Compress oversized media locally before Discord checks the 10 MB attachment limit.",
    authors: [{ name: "niceguys72", id: 0n }],

    chatBarButton: {
        icon: UploadIcon,
        render({ channel, isMainChat, disabled, type }) {
            if (!isMainChat || disabled || !type.attachments) return null;
            return (
                <ChatBarButton tooltip="Compress and attach" onClick={() => {
                    const picker = document.createElement("input");
                    picker.type = "file";
                    picker.multiple = true;
                    picker.accept = "video/*,audio/*,image/*,.mkv,.avi";
                    picker.onchange = async () => {
                        if (!picker.files?.length || channel.id !== SelectedChannelStore.getChannelId()) return;
                        const files = await prepare(picker.files);
                        if (files?.length && channel.id === SelectedChannelStore.getChannelId())
                            await UploadHandler.promptToUpload(files, channel, DraftType.ChannelMessage);
                    };
                    picker.click();
                }}>
                    <UploadIcon height={20} width={20} />
                </ChatBarButton>
            );
        }
    },

    // Match the same upload prompt as Vencord's UploadHandler. Replace only
    // the files argument so Discord retains the channel, draft and metadata.
    patches: [{
        find: "Unexpected mismatch between files and file metadata",
        replacement: {
            match: /(?:async function(?: \i)?|async)\((\i),[^()]{1,300}\)(?:=>)?\{(?=(?:(?!async function|async\().){0,4000}Unexpected mismatch between files and file metadata)/,
            replace: "$&if($self.needsCompression($1)){if(!($1=await $self.prepare($1)))return;}"
        }
    }],

    needsCompression(files: File[] | FileList) {
        return (Array.isArray(files) || files instanceof FileList)
            && Array.from(files).some(file => file instanceof File && mediaKind(file));
    },

    prepare
});
