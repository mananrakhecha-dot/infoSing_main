import api from "./client";

export interface Envelope {
  id: string;
  sender_id: string;
  sender_name: string;
  subject: string;
  message: string;
  status:
    | "DRAFT"
    | "SENT"
    | "DELIVERED"
    | "COMPLETED"
    | "DECLINED"
    | "VOIDED"
    | "TAMPERED";
  created_at: string;
  completed_at?: string;
  expires_at?: string;
  recipient_count?: number;
  signed_count?: number;
  envelope_type: "STANDARD" | "SELF_SIGN";
  void_reason?: string;
  updated_at?: string;
  recipient_names?: string;
  recipient_emails?: string;
  folder_id?: string | null;
}

export interface EnvelopeDetail extends Envelope {
  documents: EnvelopeDocument[];
  recipients: Recipient[];
  sender: { full_name: string; email: string };
}

export interface EnvelopeDocument {
  id: string;
  envelope_id: string;
  file_name: string;
  file_path: string;
  sha256_hash: string;
  page_count: number;
  document_type?: 'original' | 'certificate';
}

export interface Recipient {
  id: string;
  envelope_id: string;
  user_email: string;
  full_name: string;
  order_index: number;
  status: string;
  auth_required: "SES" | "AES";
  recipient_type: "SIGNER" | "CC";
  signed_at?: string;
  viewed_at?: string;
  last_reminded_at?: string;
  reminder_count?: number;
}

export interface SignatureField {
  id?: string;
  envelope_document_id: string;
  recipient_id: string;
  page_number: number;
  x: number;
  y: number;
  width: number;
  height: number;
  field_type: "signature" | "initials" | "date" | "text";
  preview_data?: string | null;
}

export const envelopeApi = {
  list: () => api.get<Envelope[]>("/envelopes"),
  delete: (id: string) => api.delete(`/envelopes/${id}`),
  update: (id: string, data: { subject?: string; message?: string }) =>
    api.patch(`/envelopes/${id}`, data),

  create: (formData: FormData) =>
    api.post<{ envelopeId: string; documentId: string; pageCount: number }>(
      "/envelopes",
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    ),

  get: (id: string) => api.get<EnvelopeDetail>(`/envelopes/${id}`),

  updateRecipients: (id: string, recipients: any[]) =>
    api.patch(`/envelopes/${id}/recipients`, { recipients }),

  saveFields: (id: string, fields: SignatureField[]) =>
    api.patch(`/envelopes/${id}/fields`, { fields }),

  send: (id: string, expiresAt?: string) =>
    api.post(`/envelopes/${id}/send`, expiresAt ? { expires_at: expiresAt } : {}),

  void: (id: string, reason: string) =>
    api.post(`/envelopes/${id}/void`, { reason }),

  remind: (id: string, recipientId: string) =>
    api.post(`/envelopes/${id}/recipients/${recipientId}/remind`),

  history: (id: string) => api.get(`/envelopes/${id}/history`),

  status: (id: string) => api.get(`/envelopes/${id}/status`),

  downloadUrl: (id: string) => `/api/envelopes/${id}/download`,

  downloadPdf: (id: string) => api.get(`/envelopes/${id}/download`, { responseType: 'blob' }),

  certificateUrl: (id: string) => `/api/envelopes/${id}/certificate`,

  selfSign: (formData: FormData) =>
    api.post<{ envelopeId: string }>("/envelopes/self-sign", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),

  auditExport: (id: string, format: 'pdf' | 'csv') =>
    api.get(`/envelopes/${id}/audit-export?format=${format}`, { responseType: 'blob' }),
};

export interface InboxEnvelope {
  id: string;
  subject: string;
  status: string;
  created_at: string;
  updated_at?: string;
  completed_at?: string;
  sender_name: string;
  sender_email: string;
  my_status: 'PENDING' | 'SIGNED' | 'DECLINED';
  my_signed_at?: string;
  my_viewed_at?: string;
  my_recipient_id: string;
  my_signing_token?: string;
}

export const inboxApi = {
  list: () => api.get<InboxEnvelope[]>('/envelopes/inbox'),
  pendingCount: () => api.get<{ count: number }>('/envelopes/inbox/pending-count'),
};

export const signingApi = {
  getContext: (token: string) => api.get(`/sign/${token}`),
  getDocumentUrl: (token: string) => `/api/sign/${token}/document`,
  complete: (
    token: string,
    signatureData: Record<string, string>,
  ) =>
    api.post(`/sign/${token}/complete`, {
      signature_data: signatureData,
    }),
  decline: (token: string, reason: string) =>
    api.post(`/sign/${token}/decline`, { reason }),
};

export const adminApi = {
  uploadId: (file: File) => {
    const fd = new FormData();
    fd.append("id_document", file);
    return api.post("/admin/id-upload", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  listReviews: () => api.get("/admin/id-reviews"),
  imageUrl: (uploadId: string) => `/api/admin/id-reviews/${uploadId}/image`,
  approve: (uploadId: string) =>
    api.post(`/admin/id-reviews/${uploadId}/approve`),
  reject: (uploadId: string, reason: string) =>
    api.post(`/admin/id-reviews/${uploadId}/reject`, { reason }),
  listUsers: () => api.get("/admin/users"),
  deleteUser: (userId: string) => api.delete(`/admin/users/${userId}`),
};

export const verifyApi = {
  verify: (envelopeId: string) => api.get(`/verify/${envelopeId}`),
};

export interface Folder {
  id: string;
  name: string;
  color: string;
  parent_id?: string | null;
  created_at: string;
  envelope_count: number;
}

export const folderApi = {
  list: () => api.get<Folder[]>('/folders'),
  create: (name: string, color: string, parentId?: string | null) =>
    api.post<Folder>('/folders', { name, color, ...(parentId ? { parent_id: parentId } : {}) }),
  rename: (id: string, name: string, color?: string) => api.patch<Folder>(`/folders/${id}`, { name, color }),
  remove: (id: string) => api.delete(`/folders/${id}`),
  moveEnvelope: (envelopeId: string, folderId: string | null) =>
    api.patch(`/folders/move/${envelopeId}`, { folder_id: folderId }),
};

export interface BulkJob {
  id: string;
  subject_template: string;
  message_template?: string;
  document_file_name: string;
  status: "DRAFT" | "PROCESSING" | "SENT" | "COMPLETED" | "FAILED" | "CANCELLED";
  auth_required: "SES" | "AES";
  total_count: number;
  sent_count: number;
  signed_count: number;
  failed_count: number;
  page_count?: number;
  fields?: object[];
  created_at: string;
  sent_at?: string;
}

export interface BulkRecipient {
  id: string;
  email: string;
  full_name: string;
  envelope_id?: string;
  status: "QUEUED" | "SENT" | "SIGNED" | "DECLINED" | "FAILED";
  error_message?: string;
  created_at: string;
  signed_at?: string;
  viewed_at?: string;
  signing_token?: string;
  envelope_status?: string;
}

export interface BulkJobDetail extends BulkJob {
  recipients: BulkRecipient[];
}

export const bulkSendApi = {
  create: (formData: FormData) =>
    api.post<{ jobId: string; pageCount: number }>("/bulk-send", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),

  saveFields: (id: string, fields: object[]) =>
    api.patch(`/bulk-send/${id}/fields`, { fields }),

  setRecipients: (
    id: string,
    recipients: { email: string; full_name: string }[],
    authRequired: "SES" | "AES",
  ) =>
    api.patch(`/bulk-send/${id}/recipients`, {
      recipients,
      auth_required: authRequired,
    }),

  send: (id: string, shareWithTeam = false) =>
    api.post(`/bulk-send/${id}/send`, { share_with_team: shareWithTeam }),

  list: () => api.get<BulkJob[]>("/bulk-send"),

  get: (id: string) => api.get<BulkJobDetail>(`/bulk-send/${id}`),

  resendRecipient: (jobId: string, recipientId: string) =>
    api.post(`/bulk-send/${jobId}/recipients/${recipientId}/resend`),

  remindAll: (jobId: string) =>
    api.post<{ count: number }>(`/bulk-send/${jobId}/remind-all`),

  cancel: (jobId: string) => api.post(`/bulk-send/${jobId}/cancel`),
};

export const changeRequestApi = {
  submit: (token: string, data: { requested_changes: string; section_reference?: string }) =>
    api.post(`/sign/${token}/change-request`, data),
  getNotifications: () => api.get<any[]>('/change-requests'),
  getPendingCount: () => api.get<{ count: number }>('/change-requests/pending-count'),
  approve: (id: string) => api.patch(`/change-requests/${id}/approve`),
  reject: (id: string, reason: string) => api.patch(`/change-requests/${id}/reject`, { reason }),
  markRead: (id: string) => api.patch(`/change-requests/${id}/read`),
};
