import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InterviewPanel } from "../InterviewPanel";

const requests = vi.hoisted(() => vi.fn());
const voice = vi.hoisted<{ capture: (text: string) => void }>(() => ({ capture: () => {} }));

vi.mock("@/lib/api", () => ({
  api: async (path: string, init?: RequestInit) => {
    requests(path, init?.body);
    if (path === "/workflows") return { data: [{ workflow_id: "pack", title: "Product interview" }] };
    if (path === "/interviews/retry") return { data: { improvement: "Names the verification threshold." } };
    return { data: { session_id: "session", websocket_parameter: "", ws_token: "test-token" } };
  },
  wsUrl: () => "ws://localhost/session",
}));
vi.mock("@/hooks/useAudio", () => {
  const noop = () => {};
  return {
    useAudio: (capture: (text: string) => void) => {
      voice.capture = capture;
      return { supported: true, speak: noop, stopSpeaking: noop, stop: noop, finish: noop };
    },
  };
});
vi.mock("@/components/interview/CameraPanel", () => ({ CameraPanel: () => null }));
vi.mock("@/components/interview/PresenceCoach", () => ({ PresenceCoach: () => null }));

const sockets: InterviewSocket[] = [];
class InterviewSocket {
  static OPEN = 1;
  readyState = InterviewSocket.OPEN;
  send = vi.fn();
  close = vi.fn();
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() { sockets.push(this); }
  receive(type: string, data: unknown) {
    act(() => this.onmessage?.({ data: JSON.stringify({ type, data }) }));
  }
}

it("waits for the opening question and sends one reviewed answer across multiple speech segments", async () => {
  sockets.length = 0;
  vi.stubGlobal("WebSocket", InterviewSocket);
  requests.mockClear();
  const view = render(<InterviewPanel />);
  try {
    const start = await screen.findByRole("button", { name: /enter interview studio/i });
    fireEvent.change(screen.getByLabelText("Interview round"), { target: { value: "technical" } });
    await act(async () => { fireEvent.click(start); });
    expect(JSON.parse(requests.mock.calls.find(([path]) => path === "/interviews/start")?.[1])).toMatchObject({ round_type: "technical" });
    const socket = sockets[0];
    act(() => socket.onopen?.());
    expect(screen.queryByRole("textbox", { name: "Interview answer" })).toBeNull();

    act(() => socket.onmessage?.({ data: JSON.stringify({
      type: "question",
      data: { question: "Tell me about a difficult decision." },
    }) }));
    act(() => {
      voice.capture("I compared two approaches.");
      voice.capture("Then I tested the faster one.");
    });
    const answer = screen.getByRole("textbox", { name: "Interview answer" });
    expect(answer).toHaveValue("I compared two approaches. Then I tested the faster one.");
    expect(socket.send).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect(JSON.parse(socket.send.mock.calls[1][0])).toEqual({
      type: "message",
      text: "I compared two approaches. Then I tested the faster one.",
    });
    expect(screen.getByRole("button", { name: "Send answer" })).toBeDisabled();

    act(() => socket.onmessage?.({ data: JSON.stringify({
      type: "error",
      data: { message: "The interviewer is temporarily unavailable." },
    }) }));
    expect(answer).toHaveValue("I compared two approaches. Then I tested the faster one.");
    expect(screen.getByRole("button", { name: "Send answer" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    act(() => socket.onmessage?.({ data: JSON.stringify({
      type: "message",
      data: { message: "What evidence did you collect?" },
    }) }));
    fireEvent.click(screen.getByRole("button", { name: "End and score interview" }));
    act(() => socket.onmessage?.({ data: JSON.stringify({
      type: "report",
      data: {
        round_type: "technical",
        scores: { verification: 75 },
        score_evidence: {
          verification: {
            quote: "I compared two approaches.",
            question: "Tell me about a difficult decision.",
            original_answer: "I compared two approaches. Then I tested the faster one.",
            note: "Names a test.",
            retry_focus: "Name the verification threshold.",
          },
        },
      },
    }) }));
    expect(screen.getByText("“I compared two approaches.”")).toBeVisible();
    fireEvent.click(screen.getByText("Retry this answer"));
    fireEvent.change(screen.getByLabelText("Revised answer"), { target: { value: "I compared p95 latency and required a 10% improvement." } });
    fireEvent.click(screen.getByRole("button", { name: "Compare attempts" }));
    expect(await screen.findByText("Names the verification threshold.")).toBeVisible();
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it.each([true, false])("reconciles a pending answer when reconnecting (accepted: %s)", async (accepted) => {
  sockets.length = 0;
  vi.stubGlobal("WebSocket", InterviewSocket);
  requests.mockClear();
  const view = render(<InterviewPanel />);
  try {
    const start = await screen.findByRole("button", { name: /enter interview studio/i });
    await act(async () => { fireEvent.click(start); });
    const [first] = sockets;
    first.receive("question", { question: "What did you measure?" });
    const pending = "I measured p95 latency.";
    fireEvent.change(screen.getByRole("textbox", { name: "Interview answer" }), { target: { value: pending } });
    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    act(() => first.onclose?.());

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reconnect to interview" })); });
    expect(requests).toHaveBeenCalledWith("/interviews/session/resume", undefined);
    const transcript = [{ from: "interviewer", text: "What did you measure?" }];
    if (accepted) transcript.push({ from: "candidate", text: pending }, { from: "interviewer", text: "Why p95?" });
    sockets[1].receive("resumed", { transcript, elapsed_seconds: 30 });

    expect(screen.getByRole("textbox", { name: "Interview answer" })).toHaveValue(accepted ? "" : pending);
    expect(sockets[1].send).not.toHaveBeenCalled();
    if (accepted) expect(screen.getByText("Why p95?")).toBeVisible();
    else expect(screen.getByRole("alert")).toHaveTextContent("Your last answer was not received");
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});
