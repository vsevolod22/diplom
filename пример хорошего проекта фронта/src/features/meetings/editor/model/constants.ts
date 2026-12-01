export const SUPPORTED_EXTENSIONS = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'mp4', 'mov', 'mkv', 'webm'];
export const ACCEPT_ATTRIBUTE = `audio/*,video/*,${SUPPORTED_EXTENSIONS.map((ext) => `.${ext}`).join(',')}`;
export const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
