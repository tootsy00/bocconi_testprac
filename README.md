# Bocconi Test Trainer

A lightweight local practice app for the **Bocconi Online Test** (bachelor admission). It has timed practice and exam modes, a stats dashboard, and an AI coach that also writes new questions, via OpenRouter.

## Run it (one command)

Needs [Node.js](https://nodejs.org) 18 or newer (`node -v` to check). There are no `npm install` steps and no dependencies.

```bash
git clone https://github.com/tootsy00/bocconi_testprac.git && cd bocconi_testprac && node server.js
```

If the app is still on its feature branch (PR not merged yet), clone that branch instead:

```bash
git clone -b cursor/bocconi-trainer-app-2859 https://github.com/tootsy00/bocconi_testprac.git && cd bocconi_testprac && node server.js
```

Then open **http://localhost:3456**. On first launch, paste an OpenRouter API key on the Settings screen. The default model is GLM 5.3 (`z-ai/glm-5.3`); Kimi K3 (`moonshotai/kimi-k3`) or any other OpenRouter model ID can be picked there. Without a key, the built-in bank of 82 questions still works, but the coach and question generator are off.

Port busy? `PORT=4000 node server.js`. To update later: `git pull`, then restart.

## What's inside

- **Practice mode**: rapid fire, 90 s per question, with instant right/wrong feedback and the explanation. Live stats show accuracy, speed, a time bank against the real pace, and a full-test equivalent score. The coach opens only when you click it: a hint before you answer (no spoilers) or an explanation after. It nudges you when you keep missing a topic and offers to generate a drill.
- **Exam mode**: 10/20/30/40/50 questions at 90 s each, mirroring the real rules. Questions come 3 per screen, and once you click Next you **can't go back**. There is a summary page, then submit, with automatic submission when time runs out, and Bocconi marking. The coach stays hidden until you submit, then gives an automatic debrief.
- **Dashboard**: predicted real-test score, accuracy and time per section and per topic, the trend chart and session history, plus a live coach insight with a readiness verdict.
- **AI question sets**: a full 50-question mock with the real section mix, "drill my weak spots", "drill my mistakes", or custom sets by section, topic and difficulty. The coach can also propose a drill, which appears as a button. If an AI question looks wrong, use "Report broken question" and it is removed from your bank and stats.
- **Memory**: everything is saved to `data/db.json`, which git ignores. That includes answers, sessions, AI questions and short coach notes from each debrief, so the coach knows your history across restarts.

Your API key stays in your browser's local storage. The local server only forwards it to OpenRouter, and it is never written to the repo.

## Test format used (official, unibocconi.it, 2026/27–2027/28)

| | |
|---|---|
| Questions / time | 50 multiple-choice in **75 minutes** (90 s per question) |
| Sections | Mathematics 24, Reading comprehension 11, Numerical reasoning 6, Critical thinking 9, mixed in order |
| Navigation | 3 questions per screen; after **Next** you can never return |
| Scoring | +1 right, 0 blank, −0.2 wrong (−0.33 on 3-option critical-thinking items) |
| Minimum | 17/50 including penalties to be considered |
| Allowed | no calculator; pen and 2 blank A4 sheets |
