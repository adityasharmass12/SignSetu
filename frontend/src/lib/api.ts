import type { AxiosRequestConfig } from "axios";
import axios from "axios";
import React from "react";
import { buildApiUrl, resolveApiConfig } from "./apiConfig";

const API_CONFIG = resolveApiConfig(import.meta.env.VITE_API_URL, import.meta.env.DEV);
const API_BASE_URL = API_CONFIG.baseUrl;
export const BACKEND_ENABLED = API_CONFIG.enabled;

export const api = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 10000,
  withCredentials: false,
});

/**
 * Generic quiet-fetch wrapper.
 * Returns the data on success, or null on any error (network, 4xx, 5xx, or disabled).
 * Never throws; caller must check for null.
 */
async function quietFetch<T>(config: AxiosRequestConfig): Promise<T | null> {
  if (!BACKEND_ENABLED) return null;
  try {
    const res = await api.request<T>(config);
    return res.data;
  } catch {
    return null;
  }
}

export interface Session {
  id: string;
  created_at: string;
}

export interface Prediction {
  id: string;
  session_id: string;
  label: string;
  confidence: number;
  created_at: string;
}

export interface Feedback {
  prediction: string | null;
  predicted_label: string;
  correct_label: string;
  created_at: string;
}

export interface Sample {
  id: number;
  label: string;
  session_name: string;
  n_hands: number;
  features: number[];
  source: string;
  created_at: string;
}

export type BackendStatus = "online" | "offline" | "checking";

export function useBackendStatus() {
  const [status, setStatus] = React.useState<BackendStatus>(
    BACKEND_ENABLED ? "checking" : "offline"
  );

  const probe = React.useCallback(async (): Promise<BackendStatus> => {
    if (!BACKEND_ENABLED || document.hidden) return "offline";
    try {
      const res = await fetch(buildApiUrl(API_BASE_URL, "/api/health/"), {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      return res.ok ? "online" : "offline";
    } catch {
      return "offline";
    }
  }, []);

  const checkStatus = React.useCallback(async () => {
    const next = await probe();
    setStatus(next);
  }, [probe]);

  React.useEffect(() => {
    if (!BACKEND_ENABLED) return;
    let active = true;

    const runCheck = async () => {
      const next = await probe();
      if (active) setStatus(next);
    };

    const initialTimer = window.setTimeout(() => {
      void runCheck();
    }, 0);
    const interval = window.setInterval(() => {
      void runCheck();
    }, 15000);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [probe]);

  return { status, checkStatus };
}

// ----- API Endpoints -----

export async function apiCreateSession(): Promise<Session | null> {
  const data = await quietFetch<Session>({ method: "POST", url: "/api/sessions/" });
  return data ?? null;
}

export async function apiLogPrediction(sessionId: string, label: string, confidence: number): Promise<Prediction | null> {
  const data = await quietFetch<Prediction>({
    method: "POST",
    url: "/api/predictions/",
    data: { session: sessionId, label, confidence },
  });
  return data ?? null;
}

export async function apiSubmitFeedback(predictionId: string, predictedLabel: string, correctLabel: string): Promise<Feedback | null> {
  const data = await quietFetch<Feedback>({
    method: "POST",
    url: "/api/feedback/",
    data: { prediction: predictionId, predicted_label: predictedLabel, correct_label: correctLabel },
  });
  return data ?? null;
}

export async function apiCollectSample(sample: Omit<Sample, "id" | "created_at">): Promise<Sample | null> {
  const data = await quietFetch<Sample>({
    method: "POST",
    url: "/api/samples/",
    data: sample,
  });
  return data ?? null;
}

export async function apiCollectSamplesBulk(samples: Omit<Sample, "id" | "created_at">[]): Promise<{ created: number } | null> {
  const data = await quietFetch<{ created: number }>({
    method: "POST",
    url: "/api/samples/",
    data: samples,
  });
  return data ?? null;
}

export async function apiExportSamplesCSV(): Promise<string | null> {
  if (!BACKEND_ENABLED) return null;
  try {
    const res = await api.get<string>("/api/samples/export/", {
      responseType: "text",
    });
    return res.data;
  } catch {
    return null;
  }
}

export async function apiDeleteLastSamples(
  limit = 50,
  sessionName?: string
): Promise<{ deleted: number } | null> {
  const data = await quietFetch<{ deleted: number }>({
    method: "DELETE",
    url: "/api/samples/delete-last/",
    params: sessionName ? { limit, session_name: sessionName } : { limit },
  });
  return data ?? null;
}

export interface SequencePayload {
  word: string;
  session_name: string;
  n_frames: number;
  frame_dim: number;
  frames: number[][];
}

export async function apiCollectSequencesBulk(
  takes: SequencePayload[]
): Promise<{ created: number } | null> {
  const data = await quietFetch<{ created: number }>({
    method: "POST",
    url: "/api/sequences/",
    data: takes,
  });
  return data ?? null;
}

export async function apiExportSequencesCSV(): Promise<string | null> {
  if (!BACKEND_ENABLED) return null;
  try {
    const res = await api.get<string>("/api/sequences/export/", {
      responseType: "text",
    });
    return res.data;
  } catch {
    return null;
  }
}

export async function apiDeleteLastSequences(
  limit = 1,
  sessionName?: string
): Promise<{ deleted: number } | null> {
  const data = await quietFetch<{ deleted: number }>({
    method: "DELETE",
    url: "/api/sequences/delete-last/",
    params: sessionName ? { limit, session_name: sessionName } : { limit },
  });
  return data ?? null;
}

export interface ApiStats {
  total_sessions: number;
  total_committed_letters: number;
  average_confidence: number;
  most_used_letters: Array<{ label: string; count: number }>;
  per_letter_error_rate: Array<{ label: string; error_rate: number; total_predictions: number; feedback_count: number }>;
  feedback_count: number;
  sample_counts_per_label: Array<{ label: string; count: number }>;
}

export async function apiGetStats(): Promise<ApiStats | null> {
  const data = await quietFetch<ApiStats>({ method: "GET", url: "/api/stats/" });
  return data ?? null;
}

export interface MostUsedLetter {
  label: string;
  count: number;
}

export interface PerLetterErrorRate {
  label: string;
  error_rate: number;
  total_predictions: number;
  feedback_count: number;
}
