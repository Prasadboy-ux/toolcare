'use client';

import { Download, Printer, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useMemo, useSyncExternalStore } from 'react';
import { formatCalendarDate, type EquipmentStatus } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';

interface EquipmentQrLabelProps {
  equipmentId: string;
  equipmentCode: string;
  name: string;
  serialNumber: string;
  lastCalibrationDate: string | null;
  nextDueDate: string | null;
  currentStatus: EquipmentStatus;
  restrictedUse: boolean;
}

/** Build an SVG `<path>` string representing all dark modules of a QR matrix without HTML injection. */
function buildQrPath(payload: string): { size: number; path: string } {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const commands: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.modules.get(row, col)) {
        commands.push(`M${col},${row}h1v1h-1z`);
      }
    }
  }
  return { size, path: commands.join('') };
}

const subscribeNoop = () => () => {};

/**
 * ISO/IEC 17025:2017 Clause 6.4.8 identification & calibration status label with client-side vector QR.
 */
export function EquipmentQrLabel({
  equipmentId,
  equipmentCode,
  name,
  serialNumber,
  lastCalibrationDate,
  nextDueDate,
  currentStatus,
  restrictedUse,
}: EquipmentQrLabelProps) {
  const origin = useSyncExternalStore(
    subscribeNoop,
    () => window.location.origin,
    () => '',
  );

  const qrUrl = `${origin}/equipment/${equipmentId}`;
  const { size, path } = useMemo(() => buildQrPath(qrUrl), [qrUrl]);
  const totalViewBox = size + 4;

  function handleDownloadSvg() {
    const safeCode = equipmentCode.replace(/[^A-Za-z0-9_-]/g, '_');
    const svgContent = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalViewBox} ${totalViewBox}" width="240" height="240" role="img" aria-label="QR label for ${safeCode}">`,
      `<rect width="${totalViewBox}" height="${totalViewBox}" fill="#ffffff"/>`,
      `<g transform="translate(2, 2)"><path d="${path}" fill="#172033"/></g>`,
      '</svg>',
    ].join('');
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeCode}-qr-label.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-label="Equipment identification label"
      className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5 print:break-inside-avoid"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <QrCode size={18} className="text-royal-strong" aria-hidden="true" />
          <div>
            <h2 className="text-navy text-sm font-semibold">
              Equipment identification label (ISO 6.4.8)
            </h2>
            <p className="text-muted text-xs">
              Scannable asset verification tag linking directly to live calibration status.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button type="button" onClick={handleDownloadSvg} className={buttonClasses('secondary')}>
            <Download size={14} aria-hidden="true" />
            Download QR SVG
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={buttonClasses('secondary')}
          >
            <Printer size={14} aria-hidden="true" />
            Print label
          </button>
        </div>
      </div>

      <div className="border-border bg-bg/60 flex flex-wrap items-center gap-5 rounded-lg border border-dashed p-4">
        <div className="border-border shrink-0 rounded-md border bg-white p-2">
          <svg
            viewBox={`0 0 ${totalViewBox} ${totalViewBox}`}
            className="size-28"
            role="img"
            aria-label={`QR code for equipment ${equipmentCode}`}
          >
            <rect width={totalViewBox} height={totalViewBox} fill="#ffffff" />
            <g transform="translate(2, 2)">
              <path d={path} fill="#172033" />
            </g>
          </svg>
        </div>

        <dl className="grid min-w-[220px] flex-1 grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-xs">
          <dt className="text-muted">Asset ID</dt>
          <dd className="text-navy font-mono font-semibold">{equipmentCode}</dd>
          <dt className="text-muted">Instrument</dt>
          <dd className="text-navy font-medium">{name}</dd>
          <dt className="text-muted">Serial number</dt>
          <dd className="text-navy font-mono">{serialNumber}</dd>
          <dt className="text-muted">Calibrated</dt>
          <dd className="text-navy tabular-nums">
            {lastCalibrationDate ? formatCalendarDate(lastCalibrationDate) : 'Not recorded'}
          </dd>
          <dt className="text-muted">Next due</dt>
          <dd className="text-navy font-medium tabular-nums">
            {nextDueDate ? formatCalendarDate(nextDueDate) : 'Not scheduled'}
          </dd>
          <dt className="text-muted">Service status</dt>
          <dd>
            <StatusBadge status={currentStatus} restricted={restrictedUse} />
          </dd>
        </dl>
      </div>
    </section>
  );
}
