# Hustlrzz Interview Reliability Report

## Hosted knowledge base

On 28 November 2026, the hosted API's [readiness endpoint](https://hustlrzz-api.onrender.com/ready) returned HTTP 503 with `db_ready: false`. Live knowledge indexing and retrieval remain unverified. The readiness endpoint checks that Supabase can serve a database request. It does not test Gemini embeddings or the vector search function.

The app supports user-scoped source indexing and semantic search. During an interview, it attempts to retrieve up to three chunks for each answer. If retrieval fails or exceeds three seconds, the interview continues using the prepared pack. The updated Knowledge screen checks both retrieval configuration and database reachability before displaying availability.

## Interview recovery

| Event | Interview behavior | What the user can do |
| --- | --- | --- |
| Connection drops before an answer is sent | The draft stays in the open browser tab. | Reconnect and send it when ready. |
| Connection drops after Send | The server returns its transcript on reconnect. If it accepted the answer, the transcript includes the answer and follow-up. | Review and resend the recovered draft if the answer was unconfirmed. |
| AI reply times out or the provider is unavailable | The answer stays available as a draft and the debrief counts the processing error. | Review and retry the answer. |
| Connection drops during scoring | Scoring continues after the server receives End. The completed report is available on reconnect while retained by the server. | Reconnect. If scoring is still in progress, retry shortly. |
| Database write fails | The debrief remains available in the browser and shows that saving to practice history failed. | Export JSON, Markdown or a PDF. The JSON includes the transcript. |
| Recovery window expires or the server restarts | The open tab retains its visible transcript and draft. Active session state lives in API memory. | Export the transcript and start a new interview. |

Reconnect requires the original browser tab and the same API process. The default recovery window is one hour after the socket closes. Durable recovery across a refresh, device change, or restart requires server-side checkpoints in shared storage and a way to select an unfinished session.

## Debrief and exports

The debrief, JSON export, and Markdown export show confirmed answers, reconnects, and answer-processing errors. For each confirmed answer, activity distinguishes knowledge supplied to the interviewer, no context returned, and retrieval unavailable. This measures whether context reached the interviewer. It does not prove that the model cited or relied on it in its reply. Scoring and history-save failures are visible in the debrief and exports.

## Verification tracker

| Check | Status |
| --- | --- |
| Reconnect restores the transcript and saves one final report | Local integration test |
| Reconnect restores a pending draft or preserves the accepted answer without resending | Local UI tests |
| Another account cannot resume the session | Local integration test |
| Knowledge availability reflects a failed database probe | Local integration test |
| Hosted indexing and vector search against a signed-in test account | Pending healthy Supabase and an authenticated smoke test |
| Recovery across an API restart or browser refresh | Pending durable checkpoints |
| Hosted rollout | Local changes only |

For the hosted smoke test, confirm `/ready` returns HTTP 200. Sign in to a test account, add a sample source with a distinctive phrase, and verify that semantic search returns that source. Run an interview using the phrase in an answer. Drop the network once before a reply and once during scoring. Reconnect, confirm each accepted answer appears once, and check the final report and history.
