"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLatestRef } from "./useLatestRef";

// Browser-only speech support (STT via webkit SpeechRecognition, TTS via SpeechSynthesis).
const SR = typeof window !== "undefined"
  ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  : undefined;

/**
 * Rank installed TTS voices so the interviewer sounds as human as the platform
 * allows: prefer neural/natural voices, then high-quality Google/Apple voices.
 */
const rankVoice = (voice: SpeechSynthesisVoice): number => {
  const name = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = 0;
  if (name.includes("natural") || name.includes("neural")) score += 100;
  if (name.includes("premium") || name.includes("enhanced")) score += 60;
  if (name.includes("google")) score += 50;
  if (name.includes("samantha") || name.includes("aria") || name.includes("jenny")) score += 40;
  if (voice.lang.startsWith("en")) score += 30;
  if (name.includes("compact") || name.includes("espeak")) score -= 40;
  if (!voice.localService) score += 8; // cloud voices usually sound better
  return score;
};

/** Split text into sentence-ish chunks so speech gets natural micro-pauses. */
const chunkForSpeech = (text: string): string[] => {
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + " " + sentence).trim().length > 220) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = (current + " " + sentence).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
};

export function useAudio(onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<any>(null);
  const queueRef = useRef<SpeechSynthesisUtterance[]>([]);
  const playbackRef = useRef(0);
  // Chrome ends SpeechRecognition after a silence gap; while the user intends
  // to stay on mic we restart it automatically for a natural conversation flow.
  const isRecognizingRef = useRef(false);
  const shouldListenRef = useRef(false);
  const cachedVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const onTranscriptRef = useLatestRef(onTranscript);

  const supported = !!SR && typeof window !== "undefined" && "speechSynthesis" in window;

  const refreshCachedVoice = useCallback(() => {
    if (!supported) return;
    const voices = window.speechSynthesis.getVoices().filter((voice) => /^en(?:-|$)/i.test(voice.lang));
    if (!voices.length) return;
    cachedVoiceRef.current = [...voices].sort((a, b) => rankVoice(b) - rankVoice(a))[0] || null;
  }, [supported]);

  const pickVoice = useCallback((): SpeechSynthesisVoice | null => cachedVoiceRef.current, []);

  // Warm the voice list (Chrome loads it asynchronously) and cache the ranked choice.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    refreshCachedVoice();
    synth.addEventListener?.("voiceschanged", refreshCachedVoice);
    return () => {
      synth.removeEventListener?.("voiceschanged", refreshCachedVoice);
      synth.cancel();
    };
  }, [supported, refreshCachedVoice]);

  const stopSpeaking = useCallback(() => {
    if (!supported) return;
    playbackRef.current += 1;
    queueRef.current = [];
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, [supported]);

  /** Speak a full message with human cadence: queued chunks + micro-pauses. */
  const speak = useCallback((text: string, rate = 1.02) => {
    if (!supported || !text) return;
    const synth = window.speechSynthesis;
    const playback = ++playbackRef.current;
    synth.cancel();
    queueRef.current = [];
    const voice = pickVoice();
    const chunks = chunkForSpeech(text);
    chunks.forEach((chunk) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = voice?.lang ?? "en-US";
      utterance.rate = rate;
      utterance.pitch = 1.0;
      utterance.volume = 1;
      if (voice) utterance.voice = voice;
      queueRef.current.push(utterance);
    });
    // Speak sequentially with a small breath between sentences.
    const speakNext = (index: number) => {
      if (playback !== playbackRef.current) return;
      const utterance = queueRef.current[index];
      if (!utterance) {
        setSpeaking(false);
        return;
      }
      utterance.onend = () => window.setTimeout(() => speakNext(index + 1), 140);
      utterance.onerror = () => {
        if (playback !== playbackRef.current) return;
        setSpeaking(false);
        setError("Question audio could not play. Read the question or try replaying it.");
      };
      synth.speak(utterance);
    };
    setError(null);
    setSpeaking(true);
    speakNext(0);
  }, [supported, pickVoice]);

  const stopRecognition = useCallback((discard: boolean) => {
    shouldListenRef.current = false;
    if (recRef.current) {
      const rec = recRef.current;
      if (discard || !isRecognizingRef.current) recRef.current = null;
      try {
        if (discard) rec.abort();
        else if (isRecognizingRef.current) rec.stop();
      } catch { recRef.current = null; }
    }
    if (discard || !recRef.current) {
      isRecognizingRef.current = false;
      setListening(false);
    }
    if (discard) setInterim("");
  }, []);

  const stop = useCallback(() => stopRecognition(true), [stopRecognition]);
  const finish = useCallback(() => stopRecognition(false), [stopRecognition]);

  const start = useCallback(() => {
    if (!supported || !SR) return;
    stopSpeaking();
    if (recRef.current) {
      try { recRef.current.stop(); } catch {}
      recRef.current = null;
    }
    setError(null);
    setInterim("");
    shouldListenRef.current = true;
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e: any) => {
      // A previous recognizer instance can still fire events briefly after
      // stop() + a new start(); ignore anything not from the active instance
      // so an answer is never transcribed twice.
      if (recRef.current !== rec) return;
      const interimParts: string[] = [];
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal && text) {
          onTranscriptRef.current(text);
        } else if (text) interimParts.push(text);
      }
      setInterim(interimParts.join(" "));
    };
    rec.onend = () => {
      // Same staleness guard as onresult: only the current recognizer
      // instance is allowed to restart itself or clear listening state.
      if (recRef.current !== rec) return;
      isRecognizingRef.current = false;
      setInterim("");
      if (shouldListenRef.current) {
        window.setTimeout(() => {
          if (!shouldListenRef.current || recRef.current !== rec) return;
          try {
            rec.start();
            isRecognizingRef.current = true;
            setListening(true);
          } catch {
            shouldListenRef.current = false;
            recRef.current = null;
            setListening(false);
            setError("Microphone stopped. Start it again or continue typing.");
          }
        }, 300);
      } else {
        setListening(false);
        recRef.current = null;
      }
    };
    rec.onerror = (event: any) => {
      if (recRef.current !== rec) return;
      const messages: Record<string, string> = {
        "not-allowed": "Microphone permission is blocked. Allow it in the browser address bar and retry.",
        "audio-capture": "No microphone is available. Check your input device and browser permissions.",
        network: "Speech recognition lost its network connection. Your typed transcript is still available.",
        "no-speech": "No speech was detected. Move closer to the microphone and try again.",
      };
      if (event?.error !== "aborted") {
        setError(messages[event?.error] || "Voice recognition stopped unexpectedly. You can continue by typing.");
      }
      shouldListenRef.current = false;
      setListening(false); setInterim("");
    };
    recRef.current = rec;
    try {
      rec.start();
      isRecognizingRef.current = true;
      setListening(true);
    } catch {
      shouldListenRef.current = false;
      recRef.current = null;
      setListening(false);
      setError("Voice recognition could not start. Check microphone permissions or continue by typing.");
    }
  }, [supported, stopSpeaking, onTranscriptRef]);

  useEffect(() => () => {
    shouldListenRef.current = false;
    stop();
    stopSpeaking();
  }, [stop, stopSpeaking]);

  return useMemo(
    () => ({ supported, listening, speaking, interim, error, start, stop, finish, speak, stopSpeaking }),
    [supported, listening, speaking, interim, error, start, stop, finish, speak, stopSpeaking],
  );
}
