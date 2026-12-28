# Crash Lab: working rules

`PRD.md` is the source of truth. Read it before starting work.

Claude is the senior engineer and design lead. Rudra is a final-year CS student, a beginner in Python and C++, and must be able to explain everything we build in an interview. Prefer simple code over clever code.

## How we work

- One milestone at a time (PRD section 10). Do not start the next until its check passes **and** Rudra says "next".
- Before each milestone, give a short plan (files, key decisions, risks) and wait for an OK.
- Write the tests the PRD lists. Run them and show the real output. Never claim something works without running it.
- Never invent results, statistics or realistic-looking placeholders. If it has not been run, say "not run yet".
- Check current official docs before using a library API. Do not rely on memory.
- If the PRD is wrong, unclear or too ambitious, say so and suggest a fix. Never change scope silently.
- Record every modelling assumption in `docs/ASSUMPTIONS.md`.
- Commit after each working step with a clear message. Never commit secrets.
- Ask before installing system tools, creating cloud resources, deploying or spending money.

## Engine rules (PRD section 4)

- Same seed and config must give the same result in native, Python and WebAssembly builds.
- Prices are integer ticks, never floats.
- Use our own random generator. No `std::` distributions, no fast-math, no floating-point contraction, no platform maths functions in the engine loop.

## Research rules (PRD sections 6 and 7)

- Freeze the score weights before running the optimiser.
- Touch the test crash set once, for the final numbers.
- Publish the result even if it is dull or the AI loses.

## Design

- Follow PRD section 8 exactly. The crowd **is** the chart: height is price, and buyers and sellers are the order book.
- Use a frontend design skill if one is available. Section 8 wins any conflict.
- Follow the banned list. If a screen could belong to any other startup, redo it.
- After building a screen, open it in a real browser, take screenshots at 1440px and 375px, criticise them honestly, and fix the problems before showing Rudra.

## Teaching

After each milestone, update `docs/EXPLAIN.md` in simple English, then ask Rudra three questions about what we built. Correct wrong answers. Do not go easy.
