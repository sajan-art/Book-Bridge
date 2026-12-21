import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, QrCode, Camera, CameraOff, ShieldCheck, AlertCircle } from 'lucide-react';

export function QrVerifyPanel({
  purpose,
  challengeMeta,
  onVerify,
  busy = false,
}) {
  const isReturn = purpose === 'return';
  const [mode, setMode] = useState('otp');
  const [otp, setOtp] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [confirmReceipt, setConfirmReceipt] = useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => () => stopCamera(), []);

  const startCameraScan = async () => {
    setError('');
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera QR scanning is unavailable in this browser. Paste the QR payload or enter the 6-digit OTP.');
      return;
    }
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setScanning(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrPayload(codes[0].rawValue);
            stopCamera();
            return;
          }
        } catch {
          // continue scanning
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      stopCamera();
      setError('Could not access camera. Paste the QR payload or type the 6-digit OTP instead.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (isReturn && !confirmReceipt) {
      setError('Please confirm physical receipt of the book before verifying the return.');
      return;
    }
    const payload =
      mode === 'otp'
        ? { otp: otp.trim(), ...(isReturn ? { confirmReceipt } : {}) }
        : { qrPayload: qrPayload.trim(), ...(isReturn ? { confirmReceipt } : {}) };

    if (mode === 'otp' && !/^\d{6}$/.test(otp.trim())) {
      setError('Enter the exact 6-digit numeric OTP.');
      return;
    }
    if (mode === 'qr' && !qrPayload.trim()) {
      setError('Scan or paste the QR verification payload.');
      return;
    }

    try {
      await onVerify(payload);
      setOtp('');
      setQrPayload('');
    } catch (err) {
      setError(err.message || 'Verification failed.');
    }
  };

  if (challengeMeta?.isLocked) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">Verification temporarily locked</p>
          <p className="mt-0.5 text-xs">
            Too many failed attempts. Ask the {isReturn ? 'borrower' : 'owner'} to regenerate a fresh QR/OTP code.
          </p>
        </div>
      </div>
    );
  }

  if (challengeMeta?.isExpired) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">Verification code expired</p>
          <p className="mt-0.5 text-xs">
            Ask the {isReturn ? 'borrower' : 'owner'} to generate a new short-lived verification code.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-cream-border bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ShieldCheck className="h-4 w-4 text-forest" />
          {isReturn ? 'Verify Book Return' : 'Verify Book Handover'}
        </div>
        <div className="flex rounded-xl border border-cream-border bg-cream/60 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('otp');
              stopCamera();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              mode === 'otp' ? 'bg-forest text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> 6-Digit OTP
          </button>
          <button
            type="button"
            onClick={() => setMode('qr')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              mode === 'qr' ? 'bg-forest text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" /> Scan / Paste QR
          </button>
        </div>
      </div>

      {mode === 'otp' ? (
        <div>
          <label className="bb-label">
            Enter 6-digit code shown by {isReturn ? 'borrower' : 'owner'}
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="e.g. 482910"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="bb-input font-mono text-lg tracking-[0.28em]"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="bb-label mb-0">QR Verification Payload</label>
            <button
              type="button"
              onClick={scanning ? stopCamera : startCameraScan}
              className="bb-btn-secondary px-3 py-1 text-xs"
            >
              {scanning ? (
                <>
                  <CameraOff className="h-3.5 w-3.5" /> Stop Camera
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" /> Scan with Camera
                </>
              )}
            </button>
          </div>
          {scanning && (
            <video
              ref={videoRef}
              className="h-48 w-full rounded-xl border border-cream-border bg-black object-cover"
              muted
              playsInline
            />
          )}
          <textarea
            rows={3}
            placeholder='{"v":1,"tx":"...","purpose":"...","tid":"...","token":"..."}'
            value={qrPayload}
            onChange={(e) => setQrPayload(e.target.value)}
            className="bb-input font-mono text-xs"
          />
        </div>
      )}

      {isReturn && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-forest/20 bg-forest-50/50 p-3 text-xs text-ink">
          <input
            type="checkbox"
            checked={confirmReceipt}
            onChange={(e) => setConfirmReceipt(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-cream-border accent-forest"
          />
          <span>
            I confirm that I have physically received and inspected the book. Completing verification
            will mark this transaction as <strong>Returned</strong> and make the book{' '}
            <strong>Available</strong> again.
          </span>
        </label>
      )}

      {challengeMeta?.attemptsRemaining !== undefined && (
        <p className="text-xs text-ink-muted">
          Attempts remaining: <strong>{challengeMeta.attemptsRemaining}</strong> of{' '}
          {challengeMeta.maxAttempts || 5}. Codes are single-use and expire automatically.
        </p>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <button type="submit" disabled={busy} className="bb-btn-primary w-full sm:w-auto">
        <ShieldCheck className="h-4 w-4" />
        {busy
          ? 'Verifying...'
          : isReturn
          ? 'Confirm Physical Receipt & Complete Return'
          : 'Verify Handover & Start Borrowing'}
      </button>
    </form>
  );
}
