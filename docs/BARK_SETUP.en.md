# Connect Bark on iPhone

**English** | [简体中文](BARK_SETUP.md) · [Orbit Echo](../README.md)

Bark can notify your iPhone even after you close the page and turn off your computer. You can subscribe to AI updates, Codex resets or both. Each section has its own settings.

## 1. Prepare Bark

Install Bark from the App Store link in the [official Bark project](https://github.com/Finb/Bark). Open it and allow notifications. In **Settings → Notifications → Bark**, enable **Lock Screen**.

Copy your push address from Bark. Orbit Echo supports the default `api.day.app` service. Keep the address private and out of screenshots.

## 2. Choose what to receive

Open **Alerts** or **Subscribe** as shown below. Paste your address, choose your alerts and language, then select **Connect and save**. New subscriptions skip past announcements.

### [Codex resets](https://orbit-echo.pages.dev/#codex) → Alerts

| Option | What it does |
| --- | --- |
| **Codex resets** | Sends separate updates for a public plan and evidence of completion, including early completion. |
| **Before a reset** | Pick **10** (default), **15**, **30** or **60 minutes**, or **Off**. A plan announced inside that window doubles as the reminder. Early completion or cancellation stops pending reminders. |
| **Codex cards** / **Claude cards** | Enable either, both or neither. Both are off by default. These alerts cover public offers of reset credits. Check your usage page for eligibility, credits and expiry. |

To receive only card offers, clear **Codex resets** and select the cards you want. A post covering both a global reset and a Codex card can reach either group of subscribers. Website subscriptions no longer send Codex forecasts.

### [AI updates](https://orbit-echo.pages.dev/) → Subscribe

Select providers and categories. **AI discoveries** covers research across institutions and can be selected on its own. The **Daily brief** and its past editions are web-only.

## 3. Test the Lock Screen

Select **Send test** once and lock your iPhone. In the Codex alert panel, open **Recent notifications → Refresh** to see up to five recent records. **Queued** means the test is waiting. **Accepted by Bark** means the service accepted the request. Check your phone to verify delivery.

If the notification is missing, check your connection, Bark permissions, Focus and Scheduled Summary. Allow 10 minutes between tests. Each subscription allows up to 20 send attempts per UTC day, including tests and retries.

## Change or stop alerts

- Return to **Alerts** or **Manage** and choose **Save settings**. To pause Codex and card alerts, clear all three checkboxes and save.
- Unsubscribe and confirm to remove the device address for that section. The other subscription continues. An alert already in transit may still arrive.
- Changing browsers or clearing site data leaves subscriptions active. Reconnecting with the same address saves the selected settings and transfers control to this browser.

**Page alerts** check for reset posts only while the page runs. Reloading or closing it stops them. The [personal GitHub notifier](GITHUB_BARK.en.md) runs separately with its own settings. Enabling both Bark routes for the same events can produce duplicates.
