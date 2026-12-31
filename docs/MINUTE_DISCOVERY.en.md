# How to read Codex reset times

**English** | [简体中文](MINUTE_DISCOVERY.md) · [Open Codex resets](https://orbit-echo.pages.dev/#codex) · [Bark setup](BARK_SETUP.en.md)

Orbit Echo follows public posts from [Tibo](https://x.com/thsottiaux) and records from [codex-reset.com](https://codex-reset.com/). It cannot read your account or verify your remaining quota. The website no longer shows or sends probability forecasts.

## Read the clock

Pick a time zone in the top bar. A timed plan starts a live countdown. **Scheduled for** gives the announced time, **Around** marks an estimate in the post, and **By** marks a deadline. A reset can happen before that deadline.

When the target passes, the site waits for evidence. Early completion, cancellation or postponement stops the countdown. Without an upcoming plan, the clock can show elapsed time since the last known reset, observation or confirmation. A publication timestamp alone cannot start that clock.

Use **Time converter** to compare cities. The site reads PT as Los Angeles local time, including daylight saving. Explicit PST and PDT use UTC−8 and UTC−7 respectively.

If Tibo only says the reset is tomorrow, the main card and share image highlight that Los Angeles calendar day in your selected time zone. The end of the window is not a promised deadline. A countdown begins when a specific time is announced.

Tibo sometimes starts early and only says so in a reply, such as "You have 10 mins". If a reset is already announced and the surrounding posts agree, the main card switches to a new countdown marked **Estimated from Tibo's reply**. It counts from the time the reply was posted. The original plan stays below it for reference. A line with minutes in it does nothing without reliable reset context. Once the estimate passes, the original plan returns and the page keeps waiting for evidence of completion.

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
- If Tibo replies "10 minutes left" at 18:30, one reminder goes out right away, whatever lead time you chose. It quotes the reply, shows when it was posted and says the time is an estimate. A later "5 minutes left" only updates the page, and the 19:45 reminder is not sent as well.

If that countdown passes without a reset and Tibo starts a new one much later, you get one more reminder. Turning off the reminder before a reset turns all of these off.

The service checks for new posts and confirmations about once a minute. The source usually needs a few more minutes to pick up a new reply. A follow-up from Tibo can clarify an earlier post. Ordinary posts stay in the feed. The service checks for duplicate confirmations and skips outdated plans. Upstream delays, rate limits, queues and network outages can delay or prevent an alert.

Open **About the data** for the last successful sync and **Alerts → Recent notifications** for the latest Bark requests. Only your iPhone can confirm delivery.
