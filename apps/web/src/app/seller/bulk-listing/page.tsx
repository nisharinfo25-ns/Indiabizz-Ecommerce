'use client';

import { useEffect, useState } from 'react';
import {
  isSafeImageArchivePath,
  matchBulkImagesForRow,
  validateBulkListingRows,
  type BulkRowValidationError,
  type ValidatedBulkProductRow,
} from '@indiabizz/business-logic';
import type { BulkImportJob } from '@indiabizz/shared-types';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Image as ImageIcon,
  Play,
  RefreshCw,
} from 'lucide-react';

interface StagedImage {
  name: string;
  file: File;
  previewUrl: string;
}

export default function SellerBulkListingPage() {
  const [fileName, setFileName] = useState('');
  const [validRows, setValidRows] = useState<ValidatedBulkProductRow[]>([]);
  const [errors, setErrors] = useState<BulkRowValidationError[]>([]);
  const [duplicateSkus, setDuplicateSkus] = useState<string[]>([]);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [manualImageMap, setManualImageMap] = useState<Record<string, string>>({});
  const [importMode, setImportMode] = useState<'CREATE_ONLY' | 'UPDATE_BY_SKU' | 'CREATE_AND_UPDATE'>('CREATE_ONLY');
  const [publishMode, setPublishMode] = useState<'PUBLISH' | 'DRAFT'>('PUBLISH');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [resultSummary, setResultSummary] = useState<{ succeeded: number; failed: number; errors: Array<{ rowNumber: number; sku: string; message: string }> } | null>(null);
  const [jobs, setJobs] = useState<BulkImportJob[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadJobs() {
    try {
      const res = await fetch('/api/seller/bulk-import');
      if (res.ok) {
        const j = await res.json();
        setJobs(j.jobs ?? []);
      }
    } catch {
      // ignore if job table not yet migrated
    }
  }

  useEffect(() => {
    void loadJobs();
  }, []);

  async function handleSheetUpload(file: File) {
    setErrorMsg(null);
    setResultSummary(null);
    setFileName(file.name);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) throw new Error('Spreadsheet contains no sheets.');
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet]!, { defval: '' });
      if (rawRows.length === 0) throw new Error('No product rows found in spreadsheet.');
      const parsed = validateBulkListingRows(rawRows);
      setValidRows(parsed.validRows);
      setErrors(parsed.errors);
      setDuplicateSkus(parsed.duplicateSkus);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Unable to parse spreadsheet.');
    }
  }

  async function handleImageFiles(files: File[]) {
    setErrorMsg(null);
    const added: StagedImage[] = [];
    for (const f of files) {
      if (f.name.toLowerCase().endsWith('.zip')) {
        const JSZip = (await import('jszip')).default;
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        let entryCount = 0;
        for (const [entryName, entry] of Object.entries(zip.files)) {
          if (entry.dir) continue;
          entryCount++;
          if (entryCount > 2000) throw new Error('ZIP contains too many files (limit 2,000).');
          const safe = isSafeImageArchivePath(entryName);
          if (!safe.safe) continue;
          const blob = await entry.async('blob');
          if (blob.size > 5 * 1024 * 1024) continue;
          const ext = safe.basename.toLowerCase().endsWith('.png')
            ? 'image/png'
            : safe.basename.toLowerCase().endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
          const imgFile = new File([blob], safe.basename, { type: ext });
          added.push({ name: safe.basename, file: imgFile, previewUrl: URL.createObjectURL(imgFile) });
        }
      } else if (/\.(jpe?g|png|webp)$/i.test(f.name) && f.size <= 5 * 1024 * 1024) {
        added.push({ name: f.name, file: f, previewUrl: URL.createObjectURL(f) });
      }
    }
    setStagedImages((prev) => {
      const byName = new Map(prev.map((p) => [p.name.toLowerCase(), p]));
      for (const a of added) byName.set(a.name.toLowerCase(), a);
      return Array.from(byName.values());
    });
  }

  const imageNames = stagedImages.map((i) => i.name);
  const imageMatchPreview = validRows.map((row) => {
    const auto = matchBulkImagesForRow(row, imageNames);
    const manualName = manualImageMap[row.variantSku];
    const mainMatch = manualName || auto.mainMatch;
    return { row, mainMatch, additionalMatches: auto.additionalMatches };
  });

  const imagesMatchedCount = imageMatchPreview.filter((m) => Boolean(m.mainMatch)).length;
  const imagesMissingCount = validRows.length - imagesMatchedCount;
  const matchedImageNames = new Set(
    imageMatchPreview.flatMap((m) => [m.mainMatch, ...m.additionalMatches].filter((x): x is string => Boolean(x)))
  );
  const unmatchedImages = stagedImages.filter((i) => !matchedImageNames.has(i.name));

  async function downloadFailedRows(format: 'csv' | 'xlsx') {
    const list = resultSummary?.errors.length ? resultSummary.errors : errors;
    if (list.length === 0) return;
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(
      list.map((e) => ({ Row: e.rowNumber, SKU: e.sku, Error: e.message }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'FailedRows');
    XLSX.writeFile(wb, `indiabizz-failed-rows.${format}`);
  }

  async function runBulkImport(rowsToProcess = validRows) {
    if (rowsToProcess.length === 0) return;
    if (importMode !== 'CREATE_ONLY' && !confirmOverwrite) {
      setErrorMsg('Please confirm that existing SKU records may be updated.');
      return;
    }

    setErrorMsg(null);
    setImporting(true);
    setProgressPct(5);
    setProgressText('Initializing persisted import job...');

    try {
      const initRes = await fetch('/api/seller/bulk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init_job',
          fileName: fileName || 'bulk-upload.xlsx',
          importMode,
          publishMode,
          totalRecords: rowsToProcess.length,
          validRecords: rowsToProcess.length,
          invalidRecords: errors.length,
          imagesMatched: imagesMatchedCount,
          imagesMissing: imagesMissingCount,
        }),
      });
      const initJson = await initRes.json();
      const jobId = initJson.job?.id ?? null;

      // Upload matched images first in small concurrent batches
      const uploadedByFilename = new Map<string, { storagePath: string; publicUrl: string }>();
      const neededFiles = stagedImages.filter((img) => matchedImageNames.has(img.name));
      for (let i = 0; i < neededFiles.length; i++) {
        const img = neededFiles[i]!;
        setProgressText(`Uploading image ${i + 1}/${neededFiles.length}: ${img.name}`);
        const fd = new FormData();
        fd.append('bucket', 'product-images');
        fd.append('file', img.file);
        const upRes = await fetch('/api/uploads/public', { method: 'POST', body: fd });
        const upJson = await upRes.json();
        if (upRes.ok && upJson.publicUrl) {
          uploadedByFilename.set(img.name, { storagePath: upJson.path, publicUrl: upJson.publicUrl });
        }
        setProgressPct(10 + Math.round(((i + 1) / Math.max(1, neededFiles.length)) * 30));
      }

      // Process rows in manageable 25-row chunks
      const chunkSize = 25;
      let totalSucc = 0;
      let totalFail = 0;
      const chunkErrors: Array<{ rowNumber: number; sku: string; message: string }> = [];

      for (let start = 0; start < rowsToProcess.length; start += chunkSize) {
        const slice = rowsToProcess.slice(start, start + chunkSize);
        setProgressText(`Importing products ${start + 1} to ${Math.min(start + chunkSize, rowsToProcess.length)} of ${rowsToProcess.length}...`);

        const enriched = slice.map((r) => {
          const match = imageMatchPreview.find((m) => m.row.variantSku === r.variantSku);
          const imgs: Array<{ storagePath: string; publicUrl: string; isPrimary: boolean }> = [];
          if (match?.mainMatch && uploadedByFilename.has(match.mainMatch)) {
            imgs.push({ ...uploadedByFilename.get(match.mainMatch)!, isPrimary: true });
          }
          for (const addName of match?.additionalMatches ?? []) {
            if (uploadedByFilename.has(addName)) {
              imgs.push({ ...uploadedByFilename.get(addName)!, isPrimary: false });
            }
          }
          return { ...r, uploadedImages: imgs };
        });

        const res = await fetch('/api/seller/bulk-import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'process_chunk',
            jobId,
            importMode,
            publishMode,
            rows: enriched,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Chunk import failed.');
        totalSucc += json.succeeded;
        totalFail += json.failed;
        chunkErrors.push(...(json.errors ?? []));

        setProgressPct(40 + Math.round(((start + slice.length) / rowsToProcess.length) * 60));
      }

      setResultSummary({ succeeded: totalSucc, failed: totalFail, errors: chunkErrors });
      setProgressText('Bulk import finished.');
      await loadJobs();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Bulk Product Listing</h1>
          <p className="text-xs text-ibz-muted">
            Import hundreds or thousands of products via Excel/CSV with automatic SKU image &amp; ZIP matching.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/seller/bulk-import?template=xlsx" className="inline-flex items-center gap-1.5 rounded-lg bg-ibz-gold px-3 py-2 text-xs font-semibold text-black">
            <Download className="h-3.5 w-3.5" /> Excel Template
          </a>
          <a href="/api/seller/bulk-import?template=csv" className="inline-flex items-center gap-1.5 rounded-lg border border-ibz-gold px-3 py-2 text-xs font-semibold text-ibz-gold">
            <Download className="h-3.5 w-3.5" /> CSV Template
          </a>
          <a href="/api/seller/bulk-import?export=xlsx" className="inline-flex items-center gap-1.5 rounded-lg border border-ibz-border px-3 py-2 text-xs text-white hover:border-ibz-gold">
            Export Catalog (.xlsx)
          </a>
        </div>
      </div>

      {/* Upload Dropzones */}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-ibz-gold/50 bg-ibz-card p-6 text-center hover:border-ibz-gold">
          <FileSpreadsheet className="h-8 w-8 text-ibz-gold" />
          <p className="mt-2 text-sm font-semibold text-white">1. Upload Excel (.xlsx/.xls) or CSV File</p>
          <p className="mt-1 text-xs text-ibz-muted">{fileName ? `Loaded: ${fileName}` : '20-column INDIABIZZ catalog sheet'}</p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSheetUpload(f);
            }}
          />
        </label>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-ibz-border bg-ibz-card p-6 text-center hover:border-ibz-gold">
          <FolderArchive className="h-8 w-8 text-ibz-gold" />
          <p className="mt-2 text-sm font-semibold text-white">2. Upload Product Images or ZIP Archive</p>
          <p className="mt-1 text-xs text-ibz-muted">
            Supports IND001.jpg, IND001_1.jpg naming ({stagedImages.length} images staged)
          </p>
          <input
            type="file"
            multiple
            accept=".zip,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length) void handleImageFiles(files);
            }}
          />
        </label>
      </div>

      {/* Preview Counters */}
      {(validRows.length > 0 || errors.length > 0) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ['Total Records', validRows.length + errors.length],
            ['Valid Records', validRows.length],
            ['Invalid Records', errors.length],
            ['Duplicate SKUs', duplicateSkus.length],
            ['Images Matched', `${imagesMatchedCount} / ${validRows.length}`],
          ].map(([label, val]) => (
            <div key={String(label)} className="rounded-xl border border-ibz-border bg-ibz-card p-3.5">
              <p className="text-[11px] text-ibz-muted">{label}</p>
              <p className="mt-1 text-lg font-bold text-white">{val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Manual Image Mapping for Unmatched Images */}
      {unmatchedImages.length > 0 && validRows.length > 0 && (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ibz-gold">
            <ImageIcon className="h-4 w-4" /> Unmatched Images ({unmatchedImages.length}) — Assign to SKU
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unmatchedImages.slice(0, 12).map((img) => (
              <div key={img.name} className="flex items-center gap-2 rounded-lg border border-ibz-border bg-ibz-secondary p-2">
                <img src={img.previewUrl} alt={img.name} className="h-10 w-10 rounded object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] text-white">{img.name}</p>
                  <select
                    onChange={(e) => {
                      if (e.target.value) setManualImageMap((m) => ({ ...m, [e.target.value]: img.name }));
                    }}
                    className="mt-1 w-full rounded border border-ibz-border bg-ibz-card px-1.5 py-0.5 text-[11px] text-white"
                  >
                    <option value="">Assign to SKU...</option>
                    {validRows.map((r) => (
                      <option key={r.variantSku} value={r.variantSku}>{r.variantSku} — {r.productName}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Row Validation Errors */}
      {errors.length > 0 && (
        <div className="rounded-xl border border-ibz-warning/50 bg-ibz-warning/10 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-amber-200">
              <AlertTriangle className="h-4 w-4" /> {errors.length} Invalid Row(s) Found
            </span>
            <button type="button" onClick={() => void downloadFailedRows('csv')} className="text-xs text-ibz-gold underline">
              Download Invalid Rows CSV
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto text-[11px] text-amber-100 space-y-1">
            {errors.slice(0, 50).map((e) => (
              <p key={`${e.rowNumber}-${e.sku}`}>Row {e.rowNumber} ({e.sku}): {e.message}</p>
            ))}
          </div>
        </div>
      )}

      {/* Import Options & Run Button */}
      {validRows.length > 0 && (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-ibz-muted">Duplicate SKU Handling Mode</label>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as typeof importMode)}
                className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
              >
                <option value="CREATE_ONLY">Create New Products Only</option>
                <option value="UPDATE_BY_SKU">Update Existing Products by SKU</option>
                <option value="CREATE_AND_UPDATE">Create and Update Products</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-ibz-muted">Target Status</label>
              <select
                value={publishMode}
                onChange={(e) => setPublishMode(e.target.value as typeof publishMode)}
                className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
              >
                <option value="PUBLISH">Publish Immediately</option>
                <option value="DRAFT">Save as Draft</option>
              </select>
            </div>
          </div>

          {importMode !== 'CREATE_ONLY' && (
            <label className="flex items-center gap-2 text-xs text-amber-200">
              <input type="checkbox" checked={confirmOverwrite} onChange={(e) => setConfirmOverwrite(e.target.checked)} className="accent-ibz-gold" />
              I confirm updating existing product records matching these SKUs.
            </label>
          )}

          {importing && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded bg-ibz-secondary">
                <div className="h-full bg-ibz-gold transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <p className="text-xs text-ibz-muted">{progressText} ({progressPct}%)</p>
            </div>
          )}

          {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}

          <button
            type="button"
            disabled={importing}
            onClick={() => void runBulkImport(validRows)}
            className="inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {importing ? 'Importing Products...' : `Import ${validRows.length} Valid Products`}
          </button>
        </div>
      )}

      {resultSummary && (
        <div className="rounded-xl border border-ibz-success/40 bg-ibz-card p-5 space-y-2">
          <p className="flex items-center gap-2 text-sm font-bold text-ibz-success">
            <CheckCircle2 className="h-4 w-4" /> Import Complete: {resultSummary.succeeded} Succeeded, {resultSummary.failed} Failed
          </p>
          {resultSummary.errors.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-1">
              <button type="button" onClick={() => void downloadFailedRows('xlsx')} className="text-xs text-ibz-gold underline">
                Download Failed Records (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => {
                  const failedSkus = new Set(resultSummary.errors.map((e) => e.sku));
                  void runBulkImport(validRows.filter((r) => failedSkus.has(r.variantSku)));
                }}
                className="inline-flex items-center gap-1 text-xs text-white underline"
              >
                <RefreshCw className="h-3 w-3" /> Retry Failed Imports
              </button>
            </div>
          )}
        </div>
      )}

      {/* Import History */}
      <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
        <h2 className="text-base font-bold text-white">Bulk Import History</h2>
        <div className="mt-3 divide-y divide-ibz-border text-xs">
          {jobs.length === 0 ? (
            <p className="py-3 text-ibz-muted">No previous bulk import jobs recorded yet.</p>
          ) : (
            jobs.map((j) => (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-semibold text-white">{j.file_name}</span>{' '}
                  <span className="text-ibz-muted">({j.import_mode})</span>
                </div>
                <div className="text-ibz-muted">
                  <strong className="text-ibz-success">{j.succeeded_records} ok</strong> /{' '}
                  <strong className="text-red-400">{j.failed_records} failed</strong> &bull; {j.status}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
