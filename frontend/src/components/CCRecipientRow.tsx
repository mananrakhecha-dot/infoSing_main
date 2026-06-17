import React from "react";
import type { Recipient } from "../api/envelopes";

export function CCRecipientRow({ recipient }: { recipient: Recipient }) {
  return (
    <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-gray-50 border border-gray-100">
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
          <span className="text-[10px] font-semibold text-gray-500">CC</span>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-700">{recipient.full_name}</p>
          <p className="text-xs text-gray-400">{recipient.user_email}</p>
        </div>
      </div>
      <span className="text-xs text-gray-400 italic">Receives completed doc</span>
    </div>
  );
}
