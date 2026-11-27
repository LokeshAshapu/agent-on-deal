'use client';

import * as React from 'react';
import { FileCheck2, FileText, Lock, UploadCloud } from 'lucide-react';
import { Button } from '../atoms/button';
import { Input, Label, Select } from '../atoms/inputs';
import { Badge } from '../atoms/primitives';

export interface UploadClientAdapter {
  post: <T = unknown>(path: string, body?: unknown) => Promise<{ data: T }>;
  get: <T = unknown>(path: string) => Promise<{ data: T }>;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'];
const MAX_SIZE_BYTES = 25 * 1024 * 1024;

export function MediaUploadDropzone({
  listingId,
  client,
  onUploaded,
}: {
  listingId: string;
  client: UploadClientAdapter;
  onUploaded?: () => void;
}) {
  const [visibility, setVisibility] = React.useState<'public' | 'private'>('public');
  const [docType, setDocType] = React.useState('OWNERSHIP_DEED');
  const [altText, setAltText] = React.useState('');
  const [isCover, setIsCover] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback({});
    if (!ALLOWED_TYPES.includes(file.type)) {
      setFeedback({ err: `Unsupported file type (${file.type || 'unknown'}). Allowed: JPG, PNG, WEBP, PDF, MP4.` });
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setFeedback({ err: 'File exceeds the 25 MB upload size limit.' });
      return;
    }

    setBusy(true);
    try {
      const presignRes = await client.post<{
        configured: boolean;
        provider: string;
        objectKey: string;
        uploadUrl: string | null;
        publicUrl: string | null;
        headers: Record<string, string>;
        message: string;
      }>(`/properties/${listingId}/media/presign`, {
        fileName: file.name,
        contentType: file.type,
        sizeBytes: file.size,
        isPrivate: visibility === 'private',
      });

      const presign = presignRes.data;
      if (!presign.configured || !presign.uploadUrl) {
        setFeedback({ err: presign.message });
        return;
      }

      const uploadResp = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: presign.headers || { 'Content-Type': file.type },
        body: file,
      });
      if (!uploadResp.ok) {
        const errBody = await uploadResp.text();
        throw new Error(`Upload failed (${uploadResp.status}): ${errBody}`);
      }

      if (visibility === 'private' || file.type === 'application/pdf') {
        await client.post(`/properties/${listingId}/documents`, {
          objectKey: presign.objectKey,
          title: altText.trim() || file.name,
          docType,
          isPrivate: visibility === 'private',
          mimeType: file.type,
          sizeBytes: file.size,
        });
        setFeedback({
          ok: `Document "${file.name}" saved securely (${visibility === 'private' ? 'protected private access' : 'public brochure'}).`,
        });
      } else {
        const mediaType = file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE';
        const resolvedUrl = presign.publicUrl || presign.uploadUrl.split('?')[0]!;
        await client.post(`/properties/${listingId}/media`, {
          objectKey: presign.objectKey,
          url: resolvedUrl,
          mediaType,
          isCover,
          altText: altText.trim() || file.name,
        });
        setFeedback({ ok: `Media "${file.name}" uploaded and attached to listing gallery.` });
      }

      setAltText('');
      onUploaded?.();
    } catch (err) {
      setFeedback({ err: err instanceof Error ? err.message : 'Unable to upload file' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-[#101010]">
          <UploadCloud className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          <span>Upload Property Photos, Brochures & Verification Docs</span>
        </div>
        <Badge tone={visibility === 'private' ? 'warning' : 'success'}>
          {visibility === 'private' ? (
            <>
              <Lock className="h-3 w-3" /> Private Document
            </>
          ) : (
            <>
              <FileCheck2 className="h-3 w-3" /> Public Gallery / Brochure
            </>
          )}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`vis-${listingId}`}>Visibility / Type</Label>
          <Select
            id={`vis-${listingId}`}
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
          >
            <option value="public">Public Listing Photo / PDF Brochure</option>
            <option value="private">Private Document (RERA / Title Deed)</option>
          </Select>
        </div>

        {visibility === 'private' ? (
          <div>
            <Label htmlFor={`doc-type-${listingId}`}>Document Category</Label>
            <Select id={`doc-type-${listingId}`} value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="OWNERSHIP_DEED">Ownership Deed / Sale Agreement</option>
              <option value="RERA_CERTIFICATE">RERA Certificate</option>
              <option value="FLOOR_PLAN">Sanctioned Floor Plan</option>
              <option value="TAX_RECEIPT">Property Tax Receipt</option>
            </Select>
          </div>
        ) : (
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 font-semibold text-[#101010] cursor-pointer">
              <input
                type="checkbox"
                checked={isCover}
                onChange={(e) => setIsCover(e.target.checked)}
                className="h-4 w-4 accent-[#DC2626]"
              />
              <span>Set as primary cover photo</span>
            </label>
          </div>
        )}

        <div>
          <Label htmlFor={`alt-${listingId}`}>Caption / Document Title</Label>
          <Input
            id={`alt-${listingId}`}
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="e.g. Living room or Title Deed"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4,image/jpeg,image/png,image/webp,application/pdf,video/mp4"
            disabled={busy}
            onChange={handleFileChange}
            className="text-xs file:mr-3 file:rounded-md file:border file:border-[#E5E5E5] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#101010] hover:file:border-[#101010] cursor-pointer"
          />
        </label>
        {busy && <span className="font-semibold text-[#525252]">Validating & uploading...</span>}
      </div>

      {feedback.ok && (
        <div className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] p-2.5 font-semibold text-[#14532D] flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0" />
          <span>{feedback.ok}</span>
        </div>
      )}
      {feedback.err && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-2.5 font-semibold text-[#991B1B]">
          {feedback.err}
        </div>
      )}
    </div>
  );
}
