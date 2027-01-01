// API Base URL with fallback to Docker compose port 3001, stripping trailing slashes
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
export const getApiUrl = () => API_BASE_URL;

// Android APK download URL: hosted on GitHub Releases to avoid bloating the git repo and static server
export const ANDROID_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL ||
  'https://github.com/KrocPDF/KrocPDF/releases/download/v2.0.1/KROC_APK.apk';
