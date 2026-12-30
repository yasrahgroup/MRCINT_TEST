import React, { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Paperclip, Upload, X } from 'lucide-react';

export interface PendingAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

interface AttachmentUploaderProps {
  value: PendingAttachment[];
  onChange: (next: PendingAttachment[]) => void;
  id?: string;
  label?: string;
  helperText?: string;
  maxFiles?: number;
  maxFileBytes?: number;
}

const ACCEPTED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.png', '.jpg', '.jpeg', '.webp'];
const DEFAULT_MAX_FILES = 5;
const DEFAULT_MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_TOTAL_BYTES = 3 * 1024 * 1024; // 3 MB combined (~4 MB base64 JSON, safely under Vercel's 4.5 MB request limit)

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export const AttachmentUploader: React.FC<AttachmentUploaderProps> = ({
  value,
  onChange,
  id = 'form-attachments',
  label = 'Attachments (optional)',
  helperText = 'PDF, Word, Excel, CSV, TXT, or images (JPG, PNG, WebP) · Up to 5 files, 3 MB total.',
  maxFiles = DEFAULT_MAX_FILES,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const processFiles = async (fileList: FileList | File[]) => {
    setError(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const currentTotal = value.reduce((sum, f) => sum + f.sizeBytes, 0);
    let runningTotal = currentTotal;
    const nextList = [...value];
    const errors: string[] = [];

    for (const file of incoming) {
      if (nextList.length >= maxFiles) {
        errors.push(`Maximum ${maxFiles} files allowed.`);
        break;
      }
      const ext = getExtension(file.name);
      if (!ACCEPTED_EXTENSIONS.includes(ext)) {
        errors.push(`"${file.name}" is not a supported file type.`);
        continue;
      }
      if (file.size === 0) {
        errors.push(`"${file.name}" is empty.`);
        continue;
      }
      if (file.size > maxFileBytes) {
        errors.push(`"${file.name}" exceeds the ${Math.round(maxFileBytes / (1024 * 1024))} MB limit.`);
        continue;
      }
      if (runningTotal + file.size > MAX_TOTAL_BYTES) {
        errors.push(`Combined attachments cannot exceed ${Math.round(MAX_TOTAL_BYTES / (1024 * 1024))} MB.`);
        break;
      }
      if (nextList.some((f) => f.fileName === file.name && f.sizeBytes === file.size)) {
        continue;
      }
      try {
        const dataBase64 = await readAsDataUrl(file);
        runningTotal += file.size;
        nextList.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          dataBase64,
        });
      } catch {
        errors.push(`Could not read "${file.name}".`);
      }
    }

    onChange(nextList);
    if (errors.length > 0) setError(errors[0]);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleRemove = (targetId: string) => {
    setError(null);
    onChange(value.filter((f) => f.id !== targetId));
  };

  const isImage = (mime: string, name: string) =>
    mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#182230]">
          <Paperclip className="w-3.5 h-3.5 text-[#1A4378]" />
          <span>{label}</span>
        </label>
        {value.length > 0 && (
          <span className="text-[11px] font-medium text-[#657283] tabular-nums">
            {value.length} / {maxFiles} attached
          </span>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void processFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-[8px] border border-dashed px-4 py-4 transition-colors ${
          dragging
            ? 'border-[#1A4378] bg-[#EDF2F8]/70'
            : 'border-[#CBD5E1] bg-[#FAFBFC] hover:border-[#1A4378]/50 hover:bg-[#F4F7FA]'
        }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS.join(',')}
          onChange={(e) => {
            if (e.target.files) void processFiles(e.target.files);
          }}
          className="sr-only"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[7px] bg-[#FFFFFF] border border-[#DCE3EC] text-[#1A4378] flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#182230]">
                Drag &amp; drop files here, or{' '}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="font-semibold text-[#1A4378] underline decoration-[#1A4378]/50 underline-offset-2 hover:text-[#143560] cursor-pointer"
                >
                  browse
                </button>
              </p>
              <p className="text-xs text-[#657283] mt-0.5 leading-relaxed">{helperText}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={value.length >= maxFiles}
            onClick={() => inputRef.current?.click()}
            className="btn-secondary !min-h-[36px] !py-1.5 !px-3.5 !text-xs shrink-0 self-start sm:self-center"
          >
            Add Files
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B2312F]">
          {error}
        </p>
      )}

      {value.length > 0 && (
        <ul className="space-y-2 pt-0.5">
          {value.map((file) => (
            <li
              key={file.id}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-[7px] bg-[#FFFFFF] border border-[#DCE3EC]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded bg-[#F2F5F8] text-[#1A4378] flex items-center justify-center shrink-0">
                  {isImage(file.mimeType, file.fileName) ? (
                    <ImageIcon className="w-3.5 h-3.5" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#182230] truncate">{file.fileName}</p>
                  <p className="text-[11px] text-[#657283] tabular-nums">{formatSize(file.sizeBytes)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(file.id)}
                aria-label={`Remove ${file.fileName}`}
                className="w-7 h-7 rounded inline-flex items-center justify-center text-[#657283] hover:text-[#C93E3C] hover:bg-[#FBF1F0] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
