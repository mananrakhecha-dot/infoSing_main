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
  recipient_count?: number;
  signed_count?: number;
  envelope_type: "STANDARD" | "SELF_SIGN";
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

  send: (id: string) => api.post(`/envelopes/${id}/send`),

  void: (id: string, reason: string) =>
    api.post(`/envelopes/${id}/void`, { reason }),

  remind: (id: string, recipientId: string) =>
    api.post(`/envelopes/${id}/recipients/${recipientId}/remind`),

  history: (id: string) => api.get(`/envelopes/${id}/history`),

  status: (id: string) => api.get(`/envelopes/${id}/status`),

  downloadUrl: (id: string) => `/api/envelopes/${id}/download`,

  certificateUrl: (id: string) => `/api/envelopes/${id}/certificate`,

  selfSign: (formData: FormData) =>
    api.post<{ envelopeId: string }>("/envelopes/self-sign", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),

  auditExport: (id: string, format: 'pdf' | 'csv') =>
    api.get(`/envelopes/${id}/audit-export?format=${format}`, { responseType: 'blob' }),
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
