"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, wsUrl } from "@/lib/api";
import { downloadJson, downloadMarkdown } from "@/lib/download";
import { buildInterviewReportMarkdown } from "@/lib/reportMarkdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/input";
import { useAudio } from "@/hooks/useAudio";
import { SessionActivity } from "@/components/interview/SessionActivity";
import { ScoreEvidence } from "@/components/interview/ScoreEvidence";
import { CameraPanel } from "@/components/interview/CameraPanel";
import { FeedbackStars } from "@/components/interview/FeedbackStars";
import { PresenceCoach } from "@/components/interview/PresenceCoach";
import { useMetrics } from "@/context/MetricsContext";
import { formatClock, trackEvent } from "@/lib/analytics";
import {
  AlertCircle, ArrowRight, Bot, Building2, CheckCircle2, Download, FileText,
  Loader2, MessageSquareText, Mic, MicOff, Printer, RefreshCw, Send, Sparkles,
  Square, Target, Volume2, VideoOff, WifiOff, Star, Dumbbell, X,
} from "lucide-react";

const teardownWs = (ws: WebSocket | null) => {
  if (!ws) return;
  ws.onclose = null;
  ws.onerror = null;
  ws.onmessage = null;
  try { ws.close(); } catch {}
};

interface SessionConnection {
  session_id: string;
  websocket_parameter: string;
  ws_token: string;
}
type ResumeResult = SessionConnection | { report: unknown };

interface Turn { role: "candidate" | "interviewer"; text: string }
interface WorkflowOption {
  workflow_id: string;
  title?: string;
  company?: string;
  questions?: unknown[];
  match?: { overall_match_percent?: number };
  created_at?: string;
}
type SessionPhase = "setup" | "connecting" | "live" | "ending" | "complete" | "interrupted" | "reconnecting";
type Intensity = "easy" | "standard" | "hard";

const PERSONAS = {
  maya: { name: "Maya", focus: "Balanced", rate: 0.98 },
  alex: { name: "Alex", focus: "Ownership and impact", rate: 1.05 },
  priya: { name: "Priya", focus: "Collaboration", rate: 0.93 },
};
type Persona = keyof typeof PERSONAS;
const PERSONA_OPTIONS = Object.keys(PERSONAS) as Persona[];

const ROUND_OPTIONS = {
  mixed: { label: "Mixed interview", focus: "A blend of role fit, project depth, and communication." },
  recruiter: { label: "Recruiter screen", focus: "Career overview, motivation, and role fit." },
  behavioral: { label: "Behavioral", focus: "Specific actions, results, and lessons from your experience." },
  technical: { label: "Technical deep dive", focus: "Implementation decisions, debugging, and verification." },
  system_design: { label: "System design", focus: "Requirements, architecture, reliability, and trade-offs." },
  hiring_manager: { label: "Hiring manager", focus: "Ownership, prioritization, collaboration, and impact." },
};
type InterviewRound = keyof typeof ROUND_OPTIONS;
const ROUND_IDS = Object.keys(ROUND_OPTIONS) as InterviewRound[];

const INTENSITY_OPTIONS: ReadonlyArray<{ id: Intensity; name: string; desc: string }> = [
  { id: "easy", name: "Easy", desc: "Softer, supportive" },
  { id: "standard", name: "Standard", desc: "Realistic" },
  { id: "hard", name: "Hard", desc: "Challenging probes" },
];

export function InterviewPanel() {
  const [workflows, setWorkflows] = useState<WorkflowOption[]>([]);
  const [workflowId, setWorkflowId] = useState("");
  const [duration, setDuration] = useState(15);
  const [persona, setPersona] = useState<Persona>("maya");
  const [round, setRound] = useState<InterviewRound>("mixed");
  const [intensity, setIntensity] = useState<Intensity>("standard");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<SessionPhase>("setup");
  const [loadingWorkflows, setLoadingWorkflows] = useState(true);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [report, setReport] = useState<any>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [audioMode, setAudioMode] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  // Generation counter: callbacks from stale sockets are ignored so a slow
  // onclose can never clobber a fresh session (state race fix).
  const generationRef = useRef(0);
  const pendingRef = useRef(false);
  const scoringRef = useRef(false);
  const submittedRef = useRef("");
  const reportRef = useRef<any>(null);
  const replyTimeoutRef = useRef<number | null>(null);
  const transcriptButtonRef = useRef<HTMLButtonElement>(null);
  const transcriptScrollRef = useRef<HTMLDivElement>(null);
  const metrics = useMetrics((state) => state.metrics);
  const resetMetrics = useMetrics((state) => state.reset);

  const connected = phase === "live" || phase === "ending";
  const selectedWorkflow = useMemo(
    () => workflows.find((workflow) => workflow.workflow_id === workflowId),
    [workflowId, workflows],
  );

  const { supported: audioSupported, listening, speaking, interim, error: audioError, start: startMic, stop: stopMic, finish: finishMic, speak, stopSpeaking } =
    useAudio((text) => {
      setInput((draft) => [draft.trimEnd(), text].filter(Boolean).join(" ").slice(0, 12000));
    });

  const clearReplyTimeout = () => {
    if (replyTimeoutRef.current !== null) {
      window.clearTimeout(replyTimeoutRef.current);
      replyTimeoutRef.current = null;
    }
  };

  const waitForResponse = (socket: WebSocket, message: string) => {
    clearReplyTimeout();
    pendingRef.current = true;
    setAwaitingReply(true);
    replyTimeoutRef.current = window.setTimeout(() => {
      if (wsRef.current !== socket) return;
      setSessionError(message);
      socket.close();
    }, 90000);
  };

  function send() {
    const text = input.trim();
    const socket = wsRef.current;
    if (!text || phase !== "live" || pendingRef.current || listening || socket?.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "message", text }));
    stopSpeaking();
    setSessionError(null);
    waitForResponse(socket, "The interviewer took too long to respond. You can export your transcript below.");
    submittedRef.current = text;
    setInput("");
  }

  useEffect(() => {
    api<{ data: WorkflowOption[] }>("/workflows")
      .then((response) => {
        const ordered = [...(response.data || [])].reverse();
        setWorkflows(ordered);
        if (ordered[0]) setWorkflowId(ordered[0].workflow_id);
      })
      .catch((error) => setSessionError(error instanceof Error ? error.message : "Prepared packs could not be loaded."))
      .finally(() => setLoadingWorkflows(false));
    return () => {
      generationRef.current += 1;
      clearReplyTimeout();
      teardownWs(wsRef.current);
      wsRef.current = null;
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    const transcript = transcriptScrollRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [turns, awaitingReply, showTranscript]);

  useEffect(() => {
    if (phase !== "live" && phase !== "ending") return;
    const timer = window.setInterval(() => setElapsedSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const begin = useCallback(async () => {
    if (!workflowId) {
      setSessionError("Create or select a prepared interview pack first.");
      return;
    }
    const generation = ++generationRef.current;
    setPhase("connecting");
    setSessionError(null);
    setReport(null);
    setSessionId(null);
    reportRef.current = null;
    clearReplyTimeout();
    setTurns([]);
    setInput("");
    setShowTranscript(false);
    setAwaitingReply(false);
    pendingRef.current = false;
    submittedRef.current = "";
    stopMic();
    setElapsedSeconds(0);
    resetMetrics();
    try {
      const response = await api<{ data: SessionConnection }>("/interviews/start", {
        method: "POST",
        body: JSON.stringify({ workflow_id: workflowId, duration, is_audio: audioMode && audioSupported, persona, intensity, round_type: round }),
      });
      if (generation !== generationRef.current) return;
      connectWs(response.data.session_id, response.data.websocket_parameter, response.data.ws_token);
    } catch (error) {
      if (generation !== generationRef.current) return;
      setPhase("setup");
      setSessionError(error instanceof Error ? error.message : "Unable to start the interview.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowId, duration, audioMode, audioSupported, persona, intensity, round, resetMetrics, stopMic]);

  const finishReport = (data: unknown) => {
    clearReplyTimeout();
    pendingRef.current = false;
    setAwaitingReply(false);
    stopMic();
    stopSpeaking();
    reportRef.current = data;
    setReport(data);
    setPhase("complete");
    trackEvent("interview_completed");
  };

  const resume = async () => {
    if (!sessionId) return;
    const generation = ++generationRef.current;
    setPhase("reconnecting");
    setSessionError(null);
    try {
      const { data } = await api<{ data: ResumeResult }>(`/interviews/${sessionId}/resume`, { method: "POST" });
      if (generation !== generationRef.current) return;
      if ("report" in data) {
        finishReport(data.report);
      } else {
        connectWs(data.session_id, data.websocket_parameter, data.ws_token, turns.length);
      }
    } catch (error) {
      if (generation !== generationRef.current) return;
      setSessionError(error instanceof Error ? error.message : "Could not reconnect. Try again shortly.");
      setPhase("interrupted");
    }
  };

  const connectWs = (sessionId: string, query: string, wsToken: string, confirmedTurns = 0) => {
    const generation = ++generationRef.current;
    const previous = wsRef.current;
    if (previous) {
      previous.onclose = null;
      previous.onerror = null;
      previous.onmessage = null;
      try { previous.close(); } catch {}
    }
    const socket = new WebSocket(wsUrl(`/ws/${sessionId}${query}`, {}));
    wsRef.current = socket;
    setSessionId(sessionId);
    waitForResponse(socket, "The interview could not connect. Try reconnecting.");

    let receivedQuestion = false;
    scoringRef.current = false;
    socket.onopen = () => {
      if (generation !== generationRef.current) return;
      // First frame is the auth handshake — token never appears in the URL.
      socket.send(JSON.stringify({ type: "auth", token: wsToken }));
    };
    socket.onmessage = (event) => {
      if (generation !== generationRef.current) return;
      let message: any;
      try {
        message = JSON.parse(event.data);
      } catch {
        setSessionError("The interviewer sent an unreadable response. Try reconnecting.");
        socket.close();
        return;
      }
      if (message.type === "resumed" && Array.isArray(message.data?.transcript)) {
        const transcript: Turn[] = message.data.transcript.map((turn: { from: Turn["role"]; text: string }) => ({
          role: turn.from, text: turn.text,
        }));
        clearReplyTimeout();
        pendingRef.current = false;
        setAwaitingReply(false);
        receivedQuestion = true;
        setTurns(transcript);
        if (typeof message.data.elapsed_seconds === "number") setElapsedSeconds(message.data.elapsed_seconds);
        setPhase("live");
        const answer = submittedRef.current;
        submittedRef.current = "";
        if (answer && transcript.length <= confirmedTurns) {
          setInput((draft) => [answer, draft].filter(Boolean).join("\n").slice(0, 12000));
          setSessionError("Your last answer was not received. Review the recovered draft and send it again.");
        } else {
          setSessionError(null);
        }
      } else if (message.type === "question" || message.type === "message") {
        const data = message.data || {};
        const text = data.message || data.question || "";
        clearReplyTimeout();
        pendingRef.current = false;
        setAwaitingReply(false);
        if (text) {
          receivedQuestion = true;
          setPhase("live");
          setSessionError(null);
          const answer = submittedRef.current;
          submittedRef.current = "";
          setTurns((current) => [
            ...current,
            ...(answer ? [{ role: "candidate" as const, text: answer }] : []),
            { role: "interviewer", text },
          ]);
          if (audioMode && audioSupported) speak(text, PERSONAS[persona].rate);
        }
      } else if (message.type === "report") {
        finishReport(message.data);
      } else if (message.type === "error") {
        clearReplyTimeout();
        pendingRef.current = false;
        setAwaitingReply(false);
        setSessionError(message.data?.message || "The interviewer could not process that answer.");
        if (!receivedQuestion || scoringRef.current) {
          socket.close();
        } else if (submittedRef.current) {
          const answer = submittedRef.current;
          submittedRef.current = "";
          setInput(answer);
        }
      }
    };
    socket.onerror = () => {
      if (generation !== generationRef.current) return;
      clearReplyTimeout();
      setAwaitingReply(false);
    };
    socket.onclose = () => {
      if (generation !== generationRef.current) return;
      clearReplyTimeout();
      pendingRef.current = false;
      setAwaitingReply(false);
      finishMic();
      stopSpeaking();
      // A close during scoring without a report means scoring never landed:
      // route to interrupted (transcript recovery) instead of a dead studio.
      setPhase((current) =>
        current === "complete" ? current : current === "ending" ? (reportRef.current ? "complete" : "interrupted") : "interrupted",
      );
    };
  };

  const end = () => {
    const socket = wsRef.current;
    if (phase !== "live" || pendingRef.current || listening || socket?.readyState !== WebSocket.OPEN) return;
    if (input.trim() && !window.confirm("End the interview without sending your current draft?")) return;
    stopMic();
    stopSpeaking();
    setPhase("ending");
    scoringRef.current = true;
    waitForResponse(socket, "Scoring took too long. You can export your transcript below.");
    socket.send(JSON.stringify({
      type: "end",
      presence: {
        handDetectionCounter: metrics.handDetectionCounter,
        handDetectionDuration: Number(metrics.handDetectionDuration.toFixed(1)),
        notFacingCounter: metrics.notFacingCounter,
        notFacingDuration: Number(metrics.notFacingDuration.toFixed(1)),
        badPostureDetectionCounter: metrics.badPostureDetectionCounter,
        badPostureDuration: Number(metrics.badPostureDuration.toFixed(1)),
        sessionDurationSeconds: elapsedSeconds,
        postureScore: metrics.postureScore,
        gazeStabilityScore: metrics.gazeStabilityScore,
        headTiltDeg: metrics.headTiltDeg,
        shoulderTiltDeg: metrics.shoulderTiltDeg,
      },
    }));
  };

  const restart = () => {
    clearReplyTimeout();
    teardownWs(wsRef.current);
    wsRef.current = null;
    generationRef.current += 1;
    pendingRef.current = false;
    stopMic();
    stopSpeaking();
    setInput("");
    setPhase("setup");
    setTurns([]);
    setReport(null);
    setSessionError(null);
    setAwaitingReply(false);
  };

  const elapsed = formatClock(elapsedSeconds);
  const answered = turns.filter((turn) => turn.role === "candidate").length;
  const sessionStatus = phase === "ending" ? "Preparing debrief"
    : awaitingReply ? "Interviewer thinking"
    : speaking ? "Interviewer speaking"
    : listening ? "Microphone on"
    : "Your turn";
  const lastInterviewerLine = useMemo(() => turns.findLast((t) => t.role === "interviewer")?.text || "", [turns]);

  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-8 md:px-6">
      <section className="motion-enter print-hide flex flex-col gap-4 pb-2 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.04em] md:text-5xl">Run a realistic interview.</h1>
          <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Practice for a role with adaptive questions, optional voice and camera feedback, and a scored debrief.</p>
        </div>
        {phase !== "live" && phase !== "ending" && (
          <div className="flex items-center gap-2 rounded-full border bg-card px-3 py-2 text-sm shadow-sm">
            <span className={`h-2 w-2 rounded-full ${phase === "connecting" ? "bg-amber-500 animate-pulse" : phase === "complete" ? "bg-emerald-500" : phase === "interrupted" ? "bg-red-500" : "bg-muted-foreground/40"}`} />
            <span className="font-medium capitalize">{phase === "setup" ? "Ready to configure" : phase === "interrupted" ? "Connection lost" : phase}</span>
          </div>
        )}
      </section>

      {(sessionError && phase !== "live" && phase !== "ending") && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{sessionError}</span></div>
      )}

      {phase === "setup" || phase === "connecting" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)]">
          <Card className="overflow-hidden">
            <CardHeader className="border-b bg-secondary/25">
              <p className="text-sm font-medium text-primary">Interview brief</p>
              <CardTitle className="text-xl">Choose your interview brief</CardTitle>
              <p className="text-sm text-muted-foreground">The interviewer uses its questions, company context, and your candidate-owned knowledge.</p>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              {loadingWorkflows ? <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading prepared packs…</div> : workflows.length ? (
                <div className="space-y-2">
                  <Label htmlFor="workflow">Prepared pack</Label>
                  <select id="workflow" value={workflowId} onChange={(event) => setWorkflowId(event.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                    {workflows.map((workflow) => <option key={workflow.workflow_id} value={workflow.workflow_id}>{workflow.company ? `${workflow.company}: ` : ""}{workflow.title || "Prepared interview"}</option>)}
                  </select>
                </div>
              ) : <div className="rounded-xl border border-dashed p-6 text-center"><FileText className="mx-auto h-6 w-6 text-muted-foreground" /><p className="mt-2 font-medium">No prepared pack yet</p><p className="mt-1 text-sm text-muted-foreground">Use Prepare first to create a grounded interview.</p><Link href="/prepare" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">Open Prepare <ArrowRight className="h-4 w-4" /></Link></div>}

              {selectedWorkflow && <div className="grid gap-3 rounded-xl border bg-secondary/20 p-4 sm:grid-cols-3"><BriefStat label="Company" value={selectedWorkflow.company || "Target role"} /><BriefStat label="Questions" value={String(selectedWorkflow.questions?.length ?? 0)} /><BriefStat label="Role match" value={selectedWorkflow.match?.overall_match_percent != null ? `${selectedWorkflow.match.overall_match_percent}%` : "Prepared"} /></div>}

              <div className="space-y-2">
                <Label htmlFor="interview-round">Interview round</Label>
                <select id="interview-round" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={round} onChange={(event) => setRound(event.target.value as InterviewRound)} aria-describedby="interview-round-focus">
                  {ROUND_IDS.map((id) => <option key={id} value={id}>{ROUND_OPTIONS[id].label}</option>)}
                </select>
                <p id="interview-round-focus" className="text-xs text-muted-foreground">{ROUND_OPTIONS[round].focus}</p>
              </div>

              <div className="space-y-2"><Label>Session length</Label><div role="radiogroup" aria-label="Session length" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[10, 15, 30, 45].map((minutes) => <button key={minutes} type="button" role="radio" aria-checked={duration === minutes} onClick={() => setDuration(minutes)} className={`min-h-11 rounded-lg border px-2 text-sm font-semibold surface-transition ${duration === minutes ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"}`}>{minutes} min</button>)}</div></div>

              <div className="space-y-2">
                <Label>Interviewer persona</Label>
                <div role="radiogroup" aria-label="Interviewer persona" className="grid grid-cols-3 gap-2">
                  {PERSONA_OPTIONS.map((id) => (
                    <button key={id} type="button" role="radio" aria-checked={persona === id} onClick={() => setPersona(id)} className={`min-h-20 rounded-xl border p-3 text-left surface-transition ${persona === id ? "border-primary bg-primary/10" : "bg-background hover:bg-accent"}`}>
                      <span className="block text-sm font-semibold">{PERSONAS[id].name}</span>
                      <span className="block text-xs text-muted-foreground">{PERSONAS[id].focus}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Intensity</Label>
                <div role="radiogroup" aria-label="Interview intensity" className="grid grid-cols-3 gap-2">
                  {INTENSITY_OPTIONS.map((option) => (
                    <button key={option.id} type="button" role="radio" aria-checked={intensity === option.id} onClick={() => setIntensity(option.id)} className={`min-h-20 rounded-xl border p-3 text-left surface-transition ${intensity === option.id ? "border-primary bg-primary/10" : "bg-background hover:bg-accent"}`}>
                      <span className="block text-sm font-semibold">{option.name}</span>
                      <span className="block text-xs text-muted-foreground">{option.desc}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Controls follow-up depth and tone — same interviewer, different pressure.</p>
              </div>

              <label className={`flex min-h-16 cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 surface-transition ${audioMode ? "border-primary/40 bg-primary/5" : "bg-background"}`}>
                <span className="flex items-center gap-3"><span className="rounded-lg bg-primary/10 p-2 text-primary"><Volume2 className="h-5 w-5" /></span><span><span className="block text-sm font-semibold">Voice interview</span><span className="block text-xs text-muted-foreground">Hear each question, then dictate, review, and send your answer.</span></span></span>
                <input type="checkbox" checked={audioMode && audioSupported} disabled={!audioSupported} onChange={(event) => setAudioMode(event.target.checked)} className="h-5 w-5 accent-primary" aria-label="Enable voice interview" />
              </label>
              {!audioSupported && <p className="text-xs text-muted-foreground">Voice input is unavailable in this browser; typed interviews still work fully.</p>}

              <Button size="lg" onClick={begin} disabled={phase === "connecting" || !workflowId} className="w-full">
                {phase === "connecting" ? <><Loader2 className="h-4 w-4 animate-spin" />Connecting securely…</> : <>Enter interview studio <ArrowRight className="h-4 w-4" /></>}
              </Button>
              {phase === "connecting" && <Button type="button" variant="ghost" onClick={restart} className="w-full">Cancel connection</Button>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><p className="text-sm font-medium text-primary">Before you begin</p><CardTitle className="text-xl">Session readiness</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Readiness icon={<Target className="h-4 w-4" />} title="Grounded questions" copy="Questions come from your selected role, resume, and current company brief." />
              <Readiness icon={<Mic className="h-4 w-4" />} title="Natural responses" copy="Speak or type in your own words; the coach can probe shallow answers." />
              <Readiness icon={<Sparkles className="h-4 w-4" />} title="Private presence feedback" copy="Posture, gaze, and gesture signals run locally in your browser." />
              <div className="rounded-xl bg-secondary/50 p-4 text-xs leading-5 text-muted-foreground">Tip: answer behavioral questions with Situation → Task → Action → Result, then add what you learned.</div>
            </CardContent>
          </Card>
        </div>
      ) : phase === "complete" && report ? (
        <ReportPanel report={report} turns={turns} metrics={metrics} onRestart={restart} sessionId={sessionId} />
      ) : phase === "interrupted" || phase === "reconnecting" ? (
        <Card className="mx-auto max-w-xl text-center">
          <CardContent className="space-y-4 py-10">
            <WifiOff className="mx-auto h-8 w-8 text-destructive" />
            <h2 className="text-xl font-semibold">The live connection dropped.</h2>
            <p className="text-sm leading-6 text-muted-foreground">Reconnect to continue the same interview. You can also export your transcript and draft before starting over.</p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {(turns.length > 0 || input.trim() || submittedRef.current) && (
                <Button variant="outline" onClick={() => downloadMarkdown("hustlrzz-interview-transcript.md", [
                  "# Interview transcript",
                  ...turns.map((turn) => `**${turn.role === "candidate" ? "You" : "Interviewer"}** — ${turn.text}`),
                  ...(submittedRef.current ? [`**Unconfirmed answer** — ${submittedRef.current}`] : []),
                  ...(input.trim() ? [`**Unsent draft** — ${input.trim()}`] : []),
                ].join("\n\n"))}><Download className="h-4 w-4" />Export transcript</Button>
              )}
              {sessionId && <Button onClick={resume} disabled={phase === "reconnecting"}><RefreshCw className="h-4 w-4" />{phase === "reconnecting" ? "Reconnecting…" : "Reconnect to interview"}</Button>}
              <Button variant="outline" onClick={begin} disabled={phase === "reconnecting"}>Start new session</Button>
              <Button variant="outline" onClick={() => { setPhase("setup"); }} disabled={phase === "reconnecting"}>Back to setup</Button>
            </div>
            {turns.length > 0 && (
              <details className="mt-4 rounded-xl border p-4 text-left">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Recovered transcript ({turns.length} turns)</summary>
                <div className="mt-3 max-h-none space-y-2 overflow-visible text-sm sm:max-h-64 sm:overflow-auto">
                  {turns.map((turn, index) => <p key={index}><span className="font-semibold">{turn.role === "candidate" ? "You" : "Interviewer"}:</span> {turn.text}</p>)}
                </div>
              </details>
            )}
          </CardContent>
        </Card>
      ) : (
        /* ------------------------------ STUDIO ------------------------------ */
        <div className="overflow-hidden bg-slate-950 rounded-2xl border">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 px-4 py-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white/65">Live interview</p>
              <h2 className="break-words text-lg font-semibold text-white">{selectedWorkflow?.title || "Role-specific practice"}</h2>
              <p className="text-xs text-white/65">{[selectedWorkflow?.company, ROUND_OPTIONS[round].label, intensity].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-white/15 px-3 py-2 font-mono text-xs tabular-nums text-white" aria-label="Elapsed and target time">
                {elapsed} / {formatClock(duration * 60)}
              </span>
              <button ref={transcriptButtonRef} type="button" onClick={() => setShowTranscript((value) => !value)} aria-controls={showTranscript ? "interview-transcript" : undefined} aria-expanded={showTranscript} className="flex min-h-11 items-center gap-2 rounded-md bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/20">
                <MessageSquareText className="h-4 w-4" /> Transcript
              </button>
            </div>
            <progress max={duration * 60} value={Math.min(elapsedSeconds, duration * 60)} aria-label="Session time used" className="h-1 w-full accent-primary" />
          </header>

          <PresenceCoach active={connected} cameraActive={connected} sessionKey={workflowId} />

          <div className="grid min-w-0 gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,20rem)]">
            <section aria-label="Interview question" className="grid min-w-0 content-start gap-4">
              {(sessionError || audioError) && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-black/30 p-3 text-sm text-amber-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{sessionError || audioError}</span></div>
              )}
              <div className="grid gap-3 rounded-xl border border-white/15 bg-black/20 p-4 sm:p-6">
                <InterviewerStage persona={PERSONAS[persona].name} status={sessionStatus} lastLine={lastInterviewerLine} />
                {audioMode && audioSupported && lastInterviewerLine && (
                  <Button type="button" variant="secondary" size="sm" className="w-fit" disabled={phase !== "live" || awaitingReply || listening} onClick={() => speaking ? stopSpeaking() : speak(lastInterviewerLine, PERSONAS[persona].rate)}>
                    <Volume2 className="h-4 w-4" />{speaking ? "Stop audio" : "Replay question"}
                  </Button>
                )}
              </div>

              <div className="rounded-xl border border-white/15 bg-black/30 p-3 sm:p-4">
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap md:gap-3">
                  {audioMode && audioSupported && (
                    <button
                      type="button"
                      onClick={() => listening ? finishMic() : startMic()}
                      disabled={phase !== "live" || awaitingReply || speaking}
                      aria-label={listening ? "Stop dictation" : "Start dictation"}
                      aria-pressed={listening}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full surface-transition disabled:opacity-50 ${listening ? "bg-emerald-600 text-white orb-listening" : "bg-white/15 text-white hover:bg-white/25"}`}
                    >
                      {listening ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                    </button>
                  )}
                  <textarea
                    rows={2}
                    value={input}
                    maxLength={12000}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        send();
                      }
                    }}
                    disabled={phase !== "live" || awaitingReply}
                    placeholder="Answer with a concrete example…"
                    aria-label="Interview answer" aria-keyshortcuts="Control+Enter Meta+Enter"
                    className="order-first min-h-12 min-w-0 basis-full resize-none sm:order-none sm:flex-1 rounded-md border border-white/15 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  />
                  <Button type="button" size="icon" onClick={() => send()} disabled={phase !== "live" || awaitingReply || listening || !input.trim()} aria-label="Send answer" className="h-12 w-12 shrink-0 rounded-full"><Send className="h-5 w-5" /></Button>
                  <Button type="button" onClick={end} disabled={phase !== "live" || awaitingReply || listening} aria-label={phase === "ending" ? "Scoring interview" : "End and score interview"} variant="destructive" className="ml-auto h-12 shrink-0 rounded-full px-4 md:px-6">
                    {phase === "ending" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                    <span>{phase === "ending" ? "Scoring…" : "End & score"}</span>
                  </Button>
                </div>
                <p role="status" className="mx-auto mt-1.5 max-w-4xl text-center text-xs text-white/75">
                  {phase === "ending" ? "Preparing your debrief…" : awaitingReply ? "Waiting for the interviewer…" : listening ? "Microphone on · Stop dictation to review and send" : audioMode && audioSupported ? "Dictate or type, then send when you’re ready." : "Type your answer, then select Send."}
                </p>
                {listening && interim && <p className="mx-auto mt-1 max-w-4xl truncate text-center text-xs text-white/70">{interim}</p>}
              </div>
            </section>

            <div className="grid min-w-0 content-start gap-4">
              <section aria-label="Candidate view" className="rounded-xl border border-white/15 bg-black/20 p-3">
                <div className="mb-3 flex items-center justify-between gap-2 text-xs text-white/75">
                  <h3 className="font-semibold text-white">Your camera</h3>
                  <span>{answered} {answered === 1 ? "answer" : "answers"} sent</span>
                </div>
                <div className="aspect-video">
                  <CameraPanel compact />
                </div>
              </section>
              {showTranscript && (
                <aside id="interview-transcript" aria-label="Live transcript" tabIndex={-1} className="flex min-w-0 flex-col rounded-xl border border-white/15 bg-black/20">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <span className="text-sm font-semibold text-white/90">Live transcript</span>
                    <button type="button" onClick={() => { setShowTranscript(false); transcriptButtonRef.current?.focus(); }} aria-label="Close transcript" className="rounded-md p-3.5 text-white/60 surface-transition hover:bg-white/10 hover:text-white">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div ref={transcriptScrollRef} className="max-h-72 space-y-3 overflow-y-auto p-4">
                    {turns.length === 0 && <p className="text-sm text-white/50">The conversation will appear here as you go.</p>}
                    {turns.map((turn, index) => (
                      <div key={`${turn.role}-${index}`} className={`flex flex-col ${turn.role === "candidate" ? "items-end" : "items-start"}`}>
                        <span className="mb-1 text-[10px] font-bold uppercase tracking-wide text-white/45">{turn.role === "candidate" ? "You" : "Interviewer"}</span>
                        <div className={`max-w-[90%] rounded-2xl px-3 py-2 text-left break-words text-sm leading-5 ${turn.role === "candidate" ? "bg-primary/80 text-white" : "bg-white/10 text-white/85"}`}>{turn.text}</div>
                      </div>
                    ))}
                    {awaitingReply && <p className="text-center text-[11px] text-white/45">…</p>}
                  </div>
                </aside>
              )}

            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function InterviewerStage({ persona, status, lastLine }: { persona: string; status: string; lastLine: string }) {
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary/20 text-white">
          <Bot aria-hidden="true" className="size-6" />
        </span>
        <div>
          <h3 className="font-semibold text-white">{persona}</h3>
          <p className="text-xs text-white/70">AI interviewer</p>
        </div>
        <span className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 sm:ml-auto">{status}</span>
      </div>
      <p aria-live="polite" className="min-w-0 break-words text-lg leading-relaxed text-white sm:text-2xl">
        {lastLine || "Waiting for the opening question…"}
      </p>
    </div>
  );
}

function BriefStat({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-sm font-semibold">{value}</p></div>;
}

function Readiness({ icon, title, copy }: { icon: React.ReactNode; title: string; copy: string }) {
  return <div className="flex gap-3"><span className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">{icon}</span><div><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 text-sm leading-6 text-muted-foreground">{copy}</p></div></div>;
}

function ReportPanel({ report, turns, metrics, onRestart, sessionId }: { report: any; turns: Turn[]; metrics: ReturnType<typeof useMetrics.getState>["metrics"]; onRestart: () => void; sessionId: string | null }) {
  const scores = Object.entries(report?.scores || {}) as [string, number][];
  const presence = [
    ["Gestures", metrics.handDetectionCounter, `${metrics.handDetectionDuration.toFixed(0)}s active`],
    ["Gaze resets", metrics.notFacingCounter, `${metrics.notFacingDuration.toFixed(0)}s away`],
    ["Posture resets", metrics.badPostureDetectionCounter, `${metrics.badPostureDuration.toFixed(0)}s adjusting`],
    ["Presence score", metrics.postureScore, `gaze stability ${metrics.gazeStabilityScore}`],
  ] as const;
  const exportData = { ...report, session_id: sessionId, transcript: turns, local_presence_metrics: metrics };
  return <div className="space-y-6 print-report">
    {report?.activity && <Card><CardContent className="p-6"><SessionActivity activity={report.activity} savedToHistory={report.saved_to_history} /></CardContent></Card>}
    <Card className="overflow-hidden"><CardContent className="grid gap-6 p-6 lg:grid-cols-[1.2fr_0.8fr]"><div><span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" />Session complete</span><h2 className="mt-4 text-3xl font-semibold tracking-tight">Your coaching debrief</h2>{ROUND_IDS.includes(report?.round_type) && <p className="mt-2 text-sm text-muted-foreground">{ROUND_OPTIONS[report.round_type as InterviewRound].label}</p>}<p className="mt-3 max-w-2xl leading-7 text-muted-foreground">{report?.summary || "Your interview has ended."}</p>{report?.verdict && <p className="mt-4 rounded-xl border bg-secondary/30 p-4 text-sm"><span className="font-semibold">Coach verdict:</span> {report.verdict}</p>}</div><div className="flex flex-col justify-end gap-2 print-hide">{sessionId && report.saved_to_history !== false && <FeedbackStars sessionId={sessionId} />}<Button onClick={() => downloadJson("hustlrzz-coaching-report.json", exportData)}><Download className="h-4 w-4" />Export full report</Button><Button variant="outline" onClick={() => downloadMarkdown("hustlrzz-interview-report.md", buildInterviewReportMarkdown(report))}><FileText className="h-4 w-4" />Export MD</Button><Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button><Button variant="outline" onClick={onRestart}><RefreshCw className="h-4 w-4" />Practice another session</Button></div></CardContent></Card>
    {report?.hiring_manager && (
      <Card className="border-primary/20 bg-primary/[0.03]">
        <CardHeader><CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" />Hiring-manager view</CardTitle><p className="text-xs text-muted-foreground">How a hiring manager would read this interview.</p></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${String(report.hiring_manager.decision).includes("hire") && !String(report.hiring_manager.decision).includes("no-hire") ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : String(report.hiring_manager.decision).includes("no-hire") ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>{report.hiring_manager.decision || "lean-no-hire"}</span>
            <span className="rounded-full bg-secondary px-2.5 py-1 text-xs">confidence {report.hiring_manager.confidence || "medium"}</span>
          </div>
          {report.hiring_manager.risk && <p className="text-sm"><span className="font-semibold">Risk if hired:</span> {report.hiring_manager.risk}</p>}
          {report.hiring_manager.bar_raiser_notes && <p className="text-sm leading-6 text-muted-foreground"><span className="font-semibold text-foreground">Bar-raiser:</span> {report.hiring_manager.bar_raiser_notes}</p>}
        </CardContent>
      </Card>
    )}
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Target className="h-5 w-5 text-primary" />Answer quality</CardTitle></CardHeader><CardContent className="space-y-4">{scores.length ? scores.map(([label, rawScore]) => { const score = Number(rawScore) || 0; return <div key={label}><div className="mb-1.5 flex justify-between text-sm"><span className="font-medium capitalize">{label.replace(/_/g, " ")}</span><span className="font-semibold">{score}/100</span></div><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(score, 100))}%` }} /></div>{report?.score_evidence?.[label] ? <ScoreEvidence evidence={report.score_evidence[label]} round={report.round_type} /> : report?.score_evidence && <p className="mt-2 text-xs text-muted-foreground">No verified excerpt for this score.</p>}</div>; }) : <p className="text-sm text-muted-foreground">No numerical scores were returned.</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2"><MessageSquareText className="h-5 w-5 text-primary" />Local presence signals</CardTitle><p className="text-xs text-muted-foreground">These measurements stayed in your browser.</p></CardHeader><CardContent className="grid grid-cols-2 gap-3">{presence.map(([label, value, detail]) => <div key={label} className="rounded-xl bg-secondary/50 p-3"><p className="text-2xl font-semibold">{value}</p><p className="mt-1 text-xs font-medium">{label}</p><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p></div>)}</CardContent></Card>
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      <FeedbackList title="What worked" items={report?.strengths || []} positive />
      <FeedbackList title="Next practice focus" items={report?.improvements || []} />
    </div>
    {(report?.star_example || report?.next_drill || (report?.delivery_notes?.length ?? 0) > 0) && (
      <div className="grid gap-6 lg:grid-cols-3">
        {report?.star_example && <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Star className="h-4 w-4 text-primary" />Strongest STAR moment</CardTitle></CardHeader><CardContent className="text-sm leading-6 text-muted-foreground">{report.star_example}</CardContent></Card>}
        {(report?.delivery_notes?.length ?? 0) > 0 && <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><VideoOff className="h-4 w-4 text-primary" />Delivery notes</CardTitle></CardHeader><CardContent><ul className="space-y-2 text-sm leading-6 text-muted-foreground">{report.delivery_notes.slice(0, 4).map((note: string, index: number) => <li key={index}>• {note}</li>)}</ul></CardContent></Card>}
        {report?.next_drill && <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Dumbbell className="h-4 w-4 text-primary" />Next drill</CardTitle></CardHeader><CardContent className="text-sm leading-6 text-muted-foreground">{report.next_drill}</CardContent></Card>}
      </div>
    )}
  </div>;
}

function FeedbackList({ title, items, positive = false }: { title: string; items: string[]; positive?: boolean }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent>{items.length ? <ul className="space-y-3">{items.slice(0, 5).map((item, index) => <li key={`${item}-${index}`} className="flex gap-3 text-sm leading-6"><span className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${positive ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-primary/10 text-primary"}`}>{index + 1}</span><span>{item}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">No additional notes were returned.</p>}</CardContent></Card>;
}
