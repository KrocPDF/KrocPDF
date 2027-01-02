import { useState, useRef, useCallback } from 'react';
import { API_BASE_URL } from '../lib/api';

export type JobStatus = 'IDLE' | 'UPLOADING' | 'PROCESSING' | 'READY' | 'ERROR';

export function useConversion() {
  const [status, setStatus] = useState<JobStatus>('IDLE');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const cleanupSSE = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const triggerJobAndListen = async (targetJobId: string): Promise<void> => {
    try {
      setStatus('PROCESSING');
      setProgress(0);
      setMessage('Triggering conversion worker...');
      setJobId(targetJobId);

      let res: Response | null = null;
      let startAttempts = 0;
      while (startAttempts < 4) {
        startAttempts++;
        try {
          res = await fetch(`${API_BASE_URL}/api/v1/conversions/${targetJobId}/start`, {
            method: 'POST',
          });
          if (res.ok) break;
          if (startAttempts < 4) await new Promise((r) => setTimeout(r, 2000));
        } catch {
          if (startAttempts < 4) await new Promise((r) => setTimeout(r, 2000));
        }
      }

      if (!res || !res.ok) {
        throw new Error('Failed to start conversion job. Please verify backend is live.');
      }

      cleanupSSE();

      await new Promise<void>((resolve, reject) => {
        const es = new EventSource(`${API_BASE_URL}/api/v1/conversions/${targetJobId}/events`);
        eventSourceRef.current = es;

        es.addEventListener('status', (e) => {
          const data = JSON.parse(e.data);
          setProgress(data.progress);
          setMessage(data.message);
        });

        es.addEventListener('complete', (e) => {
          const data = JSON.parse(e.data);
          setProgress(100);
          setMessage('Conversion complete!');
          setDownloadUrl(data.downloadUrl || data.data?.downloadUrl);
          setStatus('READY');
          cleanupSSE();
          resolve();
        });

        es.addEventListener('error', (e: Event) => {
          let errorMsg = 'Connection to server lost or job failed.';
          try {
            if ('data' in e && typeof (e as MessageEvent).data === 'string') {
              const data = JSON.parse((e as MessageEvent).data);
              errorMsg = data.message || errorMsg;
            }
          } catch {
            // Keep generic fallback error message
          }

          setMessage(errorMsg);
          setStatus('ERROR');
          cleanupSSE();
          reject(new Error(errorMsg));
        });
      });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'An unknown error occurred';
      setStatus('ERROR');
      setMessage(errorMsg);
      throw err instanceof Error ? err : new Error(errorMsg);
    }
  };

  return {
    status,
    setStatus,
    progress,
    setProgress,
    message,
    setMessage,
    downloadUrl,
    setDownloadUrl,
    jobId,
    setJobId,
    triggerJobAndListen,
    cleanupSSE,
  };
}
