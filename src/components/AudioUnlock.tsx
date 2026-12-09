"use client";
import { useEffect } from "react";
import { installAudioUnlock } from "@/lib/client";

/** iOS Safari で、AIの返事を自動再生できるよう最初のタップで音声を有効化する */
export function AudioUnlock() {
  useEffect(() => { installAudioUnlock(); }, []);
  return null;
}
