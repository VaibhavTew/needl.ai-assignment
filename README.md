# Expert Mode

An independent concept prototype of ChatGPT Expert Mode: professional answers that are checked before you act on them. Pick a persona (Financial Analyst, UI/UX Designer or your own) and each answer goes through Choose → Generate → Verify → Correct → Deliver. Figures are recalculated, claims are matched to sources, one targeted revision fixes what failed, and anything that could not be checked is flagged. An answer is labelled **Verified** only when every material check passed.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The offline demo starts automatically without credentials. For a production smoke test, use `npm run build` and `npm start`.

On Windows, stop any running `npm run dev` or `npm start` for this project before reinstalling. Next.js can hold native files open in `node_modules`, causing `npm ci` to fail with `EPERM`. If that happens, stop the server with `Ctrl+C`, rerun `npm ci` to restore the dependencies, then run `npm run dev`.

### Enable private live analysis

Copy `.env.example` to `.env.local`, set `DEMO_MODE=false`, and provide your server-side `OPENAI_API_KEY` and `OPENAI_MODEL`. Use a model available to your account that supports Responses API structured outputs. `OPENAI_EVAL_MODEL` defaults to the generation model. Restart the server after editing environment variables.

For Azure OpenAI, use `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, and `AZURE_OPENAI_DEPLOYMENT` together in `.env` or `.env.local`. The app accepts the HTTPS resource root or its `/openai/v1/` URL. The model value is the Azure deployment name. Set `AZURE_OPENAI_EVAL_DEPLOYMENT` only if using a separate evaluator. Run `npm run smoke:live` to exercise live answers and checks through the workflow route with fictional documents. [Azure Responses API](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/responses)

| Variable | Purpose |
| --- | --- |
| `DEMO_MODE` | Set to `true` to force scripted demo mode. Missing live credentials also trigger the demo. |
| `OPENAI_API_KEY` | Server-side API credential. |
| `OPENAI_MODEL` | Explicit generation model ID. |
| `OPENAI_EVAL_MODEL` | Optional evaluator model ID. |
| `PRIVATE_LIVE_DEPLOYMENT` | Set to `true` on Vercel only after protecting the deployment and configuring a rate limit. This confirms the deployment setup. |

Live requests send the question, recent chat context and retrieved passages to the configured model provider. Please omit confidential material. The API calls request `store: false`. Provider data handling is governed by the provider’s policies. [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)

## Two-minute demo

1. Choose **Is this business case board-ready?** and send it. The Financial Analyst's draft says revenue grew 25% (₹100 lakh to ₹120 lakh). The calculator returns 20%, the answer is corrected and rechecked, and the review under the answer shows "Growth corrected from 25% to 20%". The payback claim has no store costs behind it, so it is shown as "Couldn't check" with the input needed, and the answer is **Not verified**.
2. Choose **Can you review a website?** and send it. The UI/UX Designer uses the fictional BrightPath brief and task observations. Every material check passes, so the answer is **Verified**.
3. Choose **Should we redesign our checkout experience?** to see the same question through General Chat, Financial Analyst (cost, break-even, every figure checked) and UI/UX Designer (friction hypotheses, accessibility, tests).
4. Expand **How this answer was checked** to follow the five steps for each answer. The right panel shows corrections, universal claim-vs-source checks, and the role rubric with a justification per score. On mobile, open **View checks** below the answer.

New chats start with Financial Analyst and have their own context and attachments. Selecting an example while a chat has content opens the example in a new chat. The sidebar keeps earlier chats available. Use **Take a tour** to replay the first-visit guide.

For your own website review, attach a PDF export or paste page content and observations. The review uses the supplied material. For an investment question, attach the company’s figures, their reporting periods, and the valuation information you want assessed.

Open the role picker and choose **Create persona** to set a name, workflow, review criteria and optional evidence terms. **Save and select** makes it active in the current chat. Use the edit button to update or delete a saved persona. Earlier answers keep the workflow and criteria they used.

The sidebar uses the OpenAI Blossom to identify the ChatGPT concept. The mark belongs to OpenAI. [OpenAI design guidelines](https://openai.com/brand/)

## Architecture

- `app/` contains the Next.js App Router page and Node.js API routes. `components/` contains the responsive workspace, Markdown chat, attachment dialog, evidence panel and comparison view. The browser keeps chats and their individual sources in tab-scoped `sessionStorage`. Replacing or deleting a source clears its stored passages and findings from that chat. Existing answer text can still contain information from that source.
- `lib/sources.ts` chunks documents by page and ranks overlapping words in the question and recent user turns. At most six passages reach a model request. Each passage has a stable document, page and chunk ID. The sample and pasted text work without PDF extraction.
- `lib/pdf.ts` uses `unpdf` in Node. Upload accepts text-readable PDF files up to 4 MB and keeps the first 30 pages or 30,000 extracted characters, with a visible truncation notice. Scans, locked files and unreadable PDFs fall back to pasted text. PDF extraction is transient on the server.
- `lib/provider.ts` uses the official OpenAI SDK Responses API and Zod structured outputs. Each call has a 12-second timeout and zero automatic retries. `lib/prompts/v4.ts` keeps generation and evaluation instructions separate. Text and PDF passages are treated as untrusted data. The app works with uploaded and pasted source material.
- The browser requests generation and review separately. Expert answers appear as soon as generation completes, with a "checking" state. If a claim fails against the evidence and has a safe correction (a recalculated figure or a verbatim source quote), `autoCorrect` in `lib/checks.ts` applies one targeted revision and the answer is rechecked once. Claims that could not be checked are never rewritten automatically; they stay visible as unresolved, with the missing input the evaluator names. A failed or incomplete review leaves the answer available and can be retried. General skips automatic review. The workflow limits each question to 4,000 characters and sends up to 12 prior messages at up to 4,000 characters each.
- `lib/checks.ts` validates source IDs and exact evidence excerpts, recomputes bounded arithmetic from identifiable operands, and applies only the specific text change the user selects. Recheck is explicit after a user edit. The comparison’s D variant applies at most one automatic revision pass. A source match establishes provenance for the passage. Entailment and domain quality still depend on the evaluator and user review.
- The offline walkthroughs use scripted answers and rubric scores for the two fictional sources. Live analysis generates fresh responses and reviews, and handles open-ended questions. The CLI comparison retains the versioned research fixtures.

## Tests and evaluation

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:ui
npm run build
npm run eval:live
```

Playwright can also use an installed Edge by setting `PLAYWRIGHT_CHANNEL=msedge`. On PowerShell, run `$env:PLAYWRIGHT_CHANNEL='msedge'; npm run test:ui`. The browser suite starts a dedicated offline server on port 3100.

The comparison runs A (general), B (simple role prompt), C (structured lens), and D (Expert Mode: C reused with evaluation and the same single targeted revision pass the chat uses). All use the same question, document, lexical retrieval and rubric. D’s latency and usage include the shared generation stage once, plus its own checks and any recheck. Offline comparison shows scripted outputs and measured execution latency. Token usage is N/A in demo mode. A is a prototype baseline.

`npm run eval:live` loads `.env` and `.env.local`, evaluates 18 versioned, synthetic cases, and writes CSV and JSON under `eval-results/`. The run records prompt and dataset hashes, timestamps, model IDs returned by the provider, failures, token counts and latency. Check the files before sharing because live exports contain answer and source text. Pricing is unconfigured. The runner exports paired responses from B and D for blind assessment. Keep the separate `-blind-key.json` private until reviewers finish.

To recover an interrupted run, use `npm run eval:live -- --retry-from eval-results/live-<timestamp>.json`. The runner repeats all four workflows for any case with a failure, an incomplete review, or a workflow that exceeded 45 seconds. It writes a fresh set of merged results with the rerun case IDs and retains the original files.

For each blinded response, use the intended role, prior chat, question and source text to score both fields independently. For role fit, assign 0 for no relevant role-specific judgment, 1 for partial application, or 2 for a clear and appropriate application. For task completion, assign 0 if the request was unanswered or materially wrong, 1 if it was partly answered, or 2 if it was answered accurately and completely given the evidence.

| Measure | Denominator |
| --- | --- |
| Claim classification accuracy | Reference targets matched by a claim in a completed evaluation. The harness also reports matched targets divided by all eligible targets. |
| Supported-claim precision | Matched claims labeled supported, with false support counted separately. Unlabelled claims are counted separately. |
| Citation correctness | Matched targets with an expected excerpt. The quote must contain the expected text and exist in its cited source. |
| Arithmetic accuracy | Matched targets with an expected deterministic result. Missing calculations count as errors for matched targets. |
| Persona relevance and task completion | Human-reviewed responses. The live CLI reports N/A until scored independently. Model rubric results appear in per-response records as supplementary judgments. |
| Latency and usage | Delivered workflows for mean and median latency, and stages returning usage for tokens. Unmeasured denominators report N/A. |

Target matching uses fixture-specific patterns and can miss paraphrases or wrongly match a qualifier. Inspect the raw results before interpreting differences. The fixture expectations and offline assertions are synthetic and have no independent human-verification claim. Live results require a real run.

## Deploy to Vercel

1. Put this project in a Git repository and import it into Vercel. Select the Next.js default build settings and Node.js 22 or newer. [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
2. Set `DEMO_MODE=true` for the public demo. Deploy and smoke-test the Northstar walkthrough.
3. For a private live deployment, first enable Deployment Protection across the intended URLs and configure rate limiting on `/api/workflow` and `/api/document`. Verify those rules against the deployment before setting the live model and server-side credentials and `PRIVATE_LIVE_DEPLOYMENT=true`. The flag does not configure the gate or rate limit itself. [Deployment Protection](https://vercel.com/docs/deployment-protection) · [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
