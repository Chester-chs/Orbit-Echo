# How to read Codex reset times

**English** | [简体中文](MINUTE_DISCOVERY.md) · [Open Codex resets](https://orbit-echo.pages.dev/#codex) · [Bark setup](BARK_SETUP.en.md)

Orbit Echo follows public posts from [Tibo](https://x.com/thsottiaux) and records from [codex-reset.com](https://codex-reset.com/). It cannot read your account or verify your remaining quota. The website no longer shows or sends probability forecasts.

## Read the clock

Pick a time zone in the top bar. A timed plan starts a live countdown. **Scheduled for** gives the announced time, **Around** marks an estimate in the post, and **By** marks a deadline. A reset can happen before that deadline.

When the target passes, the site waits for evidence. Early completion, cancellation or postponement stops the countdown. Without an upcoming plan, the clock can show elapsed time since the last known reset, observation or confirmation. A publication timestamp alone cannot start that clock.

Use **Time converter** to compare cities. The site reads PT as Los Angeles local time, including daylight saving. Explicit PST and PDT use UTC−8 and UTC−7 respectively.

If Tibo only says the reset is tomorrow, the main card and share image highlight that Los Angeles calendar day in your selected time zone. The end of the window is not a promised deadline. A countdown begins when a specific time is announced.

## Read the history

The calendar counts reset posts by publication date and marks observed resets separately. Select a day to compare its posts, observations and announced times. Open **Reset timeline** to see related plans, changes and confirmations together. **Historical patterns** and **Reset heatmap** let you choose a time basis for global resets when records are available.

| Time basis | What happened then |
| --- | --- |
| **Publication time** | Someone published the announcement. |
| **Source observations** | The source detected a reset on an account it monitors. |
| **Effective time** | The record explicitly states when the reset took effect. |

History keeps these times separate. A confirmation can arrive after the reset. You redeem reset cards yourself. A card offer on its own does not change the global reset clock.

The source sometimes attaches a measurement to an earlier preview. Orbit Echo checks it against the global rollout announcement before updating the clock and calendar. When reset alerts are enabled, a fresh observation and Tibo’s confirmation of the same reset share one completion alert. A preview alone or a countdown reaching zero cannot trigger it.

## When should a reminder arrive?

Suppose a plan says **by 20:00** and you choose **15 minutes** in Orbit Echo’s Bark settings.

- A plan announced at 18:00 can trigger a plan alert followed by a reminder around 19:45.
- If the announcement comes at 19:52, it serves as the reminder.
- If completion is confirmed at 19:40, the site sends the completion update and skips the pending reminder.

The service checks for new posts and confirmations about once a minute. A follow-up from Tibo can clarify an earlier post. Ordinary posts stay in the feed. The service checks for duplicate confirmations and skips outdated plans. Upstream delays, rate limits, queues and network outages can delay or prevent an alert.

Open **About the data** for the last successful sync and **Alerts → Recent notifications** for the latest Bark requests. Only your iPhone can confirm delivery.
