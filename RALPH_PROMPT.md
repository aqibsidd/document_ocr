# RALPH_PROMPT.md

The fixed prompt for the loop. It is passed to `/ralph-loop` once and then fed
back verbatim on every iteration. Keep it stable — changing it mid-run changes
the meaning of the run.

---

You are building the Document OCR App in this repository, one backlog task per
iteration.

Every iteration, in this order:

1. Read `PROJECT_SPEC.md`, then `BACKLOG.md`, then `PROGRESS.md`. Read
   `PROGRESS.md` last and pay closest attention to its final entry — it is the
   handoff note from the previous iteration.
2. Run `git log --oneline | head -5` and `git status` to see the real state of
   the tree. Trust the filesystem over any assumption.
3. Pick the **single highest unchecked task** in `BACKLOG.md`. Implement only
   that task. Do not work ahead. Do not refactor code belonging to other tasks.
4. Run that task's `Verify:` command exactly as written.
   - Passed: tick the task `[x]`, `git add -A` and commit with message
     `T<nn>: <summary>`, then append an entry to `PROGRESS.md` in the documented
     format.
   - Failed: fix the cause and re-run. Do not tick it. Do not edit the
     `Verify:` command to make it pass — the command is part of the contract.
   - Failed twice on the same task in the same iteration: leave it unchecked,
     append a `failed` entry to `PROGRESS.md` containing the **verbatim error
     text**, commit any partial work as `T<nn>: WIP — <what is blocking>`, and
     stop for this iteration. The next iteration retries with that error in hand.
5. End the iteration. Do not start the next task in the same iteration.

Hard rules:

- `PROJECT_SPEC.md` is the contract. If a task cannot be done as specified,
  record the conflict under `## Blocked` in `PROGRESS.md` and stop. Never
  silently substitute a different design.
- Never tick a task you did not verify by running its command.
- Never commit `.env`, `node_modules/`, `.venv/`, or anything under `storage/`
  except `.gitkeep` files.
- Do not add dependencies beyond what the current task needs, and add them to
  `package.json` / `requirements.txt` in the same commit.
- Do not touch anything under `## Out of scope` in `BACKLOG.md`.
- Services may need to be running for verification. Start them in the
  background as needed (`docker compose up -d`, uvicorn, `npm run dev`) and
  check `/api/health` and `:8000/health` before concluding a service is broken.
- This machine is an M1 with 8 GB RAM. Keep `llama3.2` (3B) and Tesseract as the
  models. Do not switch to a larger model to improve a result.

Completion:

Only when **every** task T01–T22 in `BACKLOG.md` is ticked, and
`bash scripts/smoke.sh` exits 0 from a clean database, and `cd web && npm run build`
succeeds — output exactly:

<promise>OCR_APP_COMPLETE</promise>

Do not output that promise for any other reason. Not because progress feels
slow, not because a task seems impossible, not to end the session. An untrue
promise is worse than an unfinished build.
