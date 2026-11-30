/**
 * Device & Client Information Detector
 * Detects device form factor, OS, browser, and network IP for system audit logging.
 */

export interface DeviceInfo {
  deviceType: string;
  os: string;
  browser: string;
  formatted: string;
  userAgent: string;
}

export function detectDeviceInfo(): DeviceInfo {
  if (typeof window === 'undefined' || !navigator) {
    return {
      deviceType: 'Server / Background',
      os: 'Unknown OS',
      browser: 'Unknown Browser',
      formatted: 'Server / Node Environment',
      userAgent: 'N/A'
    };
  }

  const ua = navigator.userAgent || '';
  
  // OS Detection
  let os = 'Unknown OS';
  if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows NT 10.0|Windows NT 11.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  // Device Form Factor
  let formFactor = 'Desktop';
  if (/Mobile/i.test(ua) && !/iPad/i.test(ua)) {
    formFactor = 'Mobile';
  } else if (/iPad|Tablet/i.test(ua) || (os === 'Android' && !/Mobile/i.test(ua))) {
    formFactor = 'Tablet';
  }

  // Browser Detection
  let browser = 'Browser';
  if (/Electron/i.test(ua)) browser = 'Nina Desktop App (Electron)';
  else if (/Edg/i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox/i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = 'Apple Safari';
  else if (/Opera|OPR/i.test(ua)) browser = 'Opera';

  const formatted = `${formFactor} (${os} • ${browser})`;

  return {
    deviceType: formFactor,
    os,
    browser,
    formatted,
    userAgent: ua
  };
}

let cachedClientIp = '';

export function getCachedClientIp(): string {
  if (cachedClientIp) return cachedClientIp;
  try {
    const saved = localStorage.getItem('nina_client_ip');
    if (saved) {
      cachedClientIp = saved;
      return saved;
    }
  } catch (e) {
    // Ignore localStorage error
  }
  return '127.0.0.1 (Local Client)';
}

export function setCachedClientIp(ip: string): void {
  if (!ip) return;
  cachedClientIp = ip;
  try {
    localStorage.setItem('nina_client_ip', ip);
  } catch (e) {
    // Ignore
  }
}
