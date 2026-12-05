import { FileJson, FileUp } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { parseCsv } from '../../import/csv';
import { mapDbsRows } from '../../import/dbsMap';
import { parseReceiptsJson } from '../../import/jsonImport';
import { draftsToReceipts, mergeImport, txnsToDrafts, type ImportDraft } from '../../import/importModel';
import { makeId, type Receipt } from '../../receipts/receiptsModel';
import { btnOutline, Card } from '../ui';
import { ImportReview } from '../receipts/ImportReview';

interface Props {
  /** Stored receipts, used to skip duplicates before the review opens. */
  receipts: Receipt[];
  /** Called with the reviewed new receipts once Import is pressed. The parent stores them. */
  onImport: (created: Receipt[]) => void;
}

/** Open CSV / JSON review: new rows to import plus how many duplicates were skipped. */
interface Review {
  drafts: ImportDraft[];
  skipped: number;
}

/**
 * Import CSV (DBS statement) and Import JSON (receipts export) into the receipts store. Same flow
 * as the Receipt Tracker had: parse, merge against stored receipts, review, then confirm.
 * Nothing is stored until Import is pressed in the review.
 */
export function ImportBar({ receipts, onImport }: Props) {
  const [importError, setImportError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  /** Reads the picked file's text. Null when nothing was picked or the read failed (error shown). */
  const readPicked = async (e: ChangeEvent<HTMLInputElement>): Promise<string | null> => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires onChange
    if (!file) return null;
    setImportError(null);
    try {
      return await file.text();
    } catch {
      setImportError('Could not read that file.');
      return null;
    }
  };

  /** Shared by CSV and JSON: merge against stored receipts, then open the review. */
  const startReview = (drafts: ImportDraft[], nothingFound: string) => {
    const { added, skipped } = mergeImport(receipts, drafts);
    if (added.length === 0 && skipped === 0) {
      setImportError(nothingFound);
      return;
    }
    setReview({ drafts: added, skipped });
  };

  const onCsvPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const text = await readPicked(e);
    if (text === null) return;
    const mapped = mapDbsRows(parseCsv(text));
    if (!mapped.ok) {
      setImportError(mapped.error);
      return;
    }
    startReview(txnsToDrafts(mapped.txns), 'No spending transactions found in this file.');
  };

  const onJsonPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const text = await readPicked(e);
    if (text === null) return;
    const parsed = parseReceiptsJson(text, makeId);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    startReview(parsed.drafts, 'No receipts found in this file.');
  };

  const confirmImport = (drafts: ImportDraft[]) => {
    const created = draftsToReceipts(drafts, makeId, new Set(receipts.map((r) => r.id)));
    onImport(created);
    setReview(null);
  };

  return (
    <>
      {importError && (
        <p role="alert" className="rounded-lg border border-bad/20 bg-bad-bg px-3 py-2 text-sm text-bad">
          {importError}
        </p>
      )}

      <input ref={csvInput} type="file" accept=".csv,text/csv" className="hidden" onChange={onCsvPicked} />
      <input ref={jsonInput} type="file" accept=".json,application/json" className="hidden" onChange={onJsonPicked} />

      {review ? (
        <ImportReview
          drafts={review.drafts}
          skipped={review.skipped}
          onConfirm={confirmImport}
          onCancel={() => setReview(null)}
        />
      ) : (
        <Card
          title="Import spending"
          subtitle="DBS statement (CSV) or receipts export (JSON)"
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  csvInput.current?.click();
                }}
                className={`${btnOutline} min-h-11`}
              >
                <FileUp size={16} strokeWidth={1.75} aria-hidden />
                Import CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  jsonInput.current?.click();
                }}
                className={`${btnOutline} min-h-11`}
              >
                <FileJson size={16} strokeWidth={1.75} aria-hidden />
                Import JSON
              </button>
            </div>
          }
        >
          <p className="text-sm text-slate-500">Nothing is saved until you review the rows and press Import. Duplicates are skipped.</p>
        </Card>
      )}
    </>
  );
}
